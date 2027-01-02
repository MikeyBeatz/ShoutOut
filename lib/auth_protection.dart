import 'dart:async';
import 'dart:convert';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'web_environment.dart';

/// Local preparation only. Does not enable server-side CAPTCHA or App Check.
const _diagnosticAuthProtectionClient = bool.fromEnvironment(
  'SHOUTOUT_AUTH_PROTECTION_CLIENT',
  defaultValue: false,
);

bool get useAuthProtectionClient {
  const raw = String.fromEnvironment('SHOUTOUT_CONFIG');
  // An isolated test may opt in without a web config. A configured build always
  // uses its validated, fingerprinted profile, including when a stray define is set.
  return raw.isEmpty
      ? _diagnosticAuthProtectionClient
      : WebEnvironment.current.registrationProtectionClient;
}

const authThrottledMessage =
    'Příliš mnoho pokusů. Počkej chvíli a zkus to znovu.';
const authVerificationMessage =
    'Bezpečnostní ověření se nepodařilo. Zkus to později.';
const authNetworkMessage =
    'Připojení k ověřovací službě selhalo. Zkontroluj internet.';
const authPendingMessage =
    'Předchozí požadavek se ještě zpracovává. Počkej prosím.';
const authRegistrationUnknownMessage =
    'Výsledek registrace zatím není potvrzený. Zkontroluj přihlášení nebo obnov heslo.';
const authRegistrationLimitedMessage =
    'Vytváření účtů je dočasně omezené. Zkus to později.';
const authRegistrationUnavailableMessage =
    'Registrace je dočasně nedostupná. Zkus to později.';

const _guardOpaque = (format: 'opaque', reason: null);
const _guardEndpoint =
    'https://europe-west3-shoutout-dev-46c81.cloudfunctions.net/registrationCreateGuardDev';
// Keep in sync with registrationGuardWireMessage('limited'). Only this exact
// public value can identify an intentional 403. A bare HTTP status cannot.
const _guardLimited =
    '{"kind":"shoutout-registration-guard","version":1,"reason":"limited"}';
const _cloudDenial =
    'HTTP Cloud Function returned an error. Code: 403, Status: "PERMISSION_DENIED", Message: ';
const _cloudEnvelope = 'HTTP Cloud Function returned an error: ';

bool _guardHttpEndpoint(String text) {
  final uri = Uri.tryParse(text);
  if (uri == null ||
      uri.userInfo.isNotEmpty ||
      uri.hasQuery ||
      uri.hasFragment) {
    return false;
  }
  if (text == _guardEndpoint) return true;
  // The actual SDK/Auth-emulator contract test uses one loopback callback.
  // This is not a general HTTP URL or alternate production host allowance.
  return uri.scheme == 'http' &&
      uri.host == '127.0.0.1' &&
      uri.hasPort &&
      uri.port > 0 &&
      uri.port <= 65535 &&
      text == 'http://127.0.0.1:${uri.port}/guard';
}

({String format, String? reason}) _registrationGuardParse(
  String code,
  String? technicalMessage,
) {
  if (technicalMessage == null) return (format: 'absent', reason: null);
  if (technicalMessage.length > 1024) {
    return (format: 'oversized', reason: null);
  }
  if (!['internal-error', 'auth/internal-error'].contains(code)) {
    return _guardOpaque;
  }
  var raw = technicalMessage;
  const prefix = 'Firebase: ';
  const suffix = ' (auth/internal-error).';
  if (raw.startsWith(prefix) && raw.endsWith(suffix)) {
    raw = raw.substring(prefix.length, raw.length - suffix.length);
  }
  // Identity Platform can quote the function message as text instead of
  // forwarding the emulator's URL wrapper. Match the entire response.
  if (raw.startsWith(_cloudDenial)) {
    final quoted = raw.substring(_cloudDenial.length);
    if (quoted == jsonEncode(_guardLimited) || quoted == '"$_guardLimited"') {
      return (format: 'cloud-message', reason: 'limited');
    }
    return _guardOpaque;
  }
  try {
    var format = 'raw-marker';
    int? httpStatus;
    const httpPrefix = '((HTTP request to ';
    const httpSeparator = ' returned HTTP error ';
    final cloudEnvelope = raw.startsWith(_cloudEnvelope);
    if (cloudEnvelope) {
      raw = raw.substring(_cloudEnvelope.length);
      format = 'cloud-envelope';
    } else if (raw.startsWith(httpPrefix)) {
      if (!raw.endsWith('))')) return _guardOpaque;
      final separator = raw.indexOf(httpSeparator, httpPrefix.length);
      if (separator < 0 ||
          !_guardHttpEndpoint(raw.substring(httpPrefix.length, separator))) {
        return _guardOpaque;
      }
      final response = raw.substring(
        separator + httpSeparator.length,
        raw.length - 2,
      );
      if (response.startsWith('403: ')) {
        httpStatus = 403;
      } else if (response.startsWith('429: ')) {
        httpStatus = 429;
      } else if (response.startsWith('503: ')) {
        httpStatus = 503;
      } else {
        return _guardOpaque;
      }
      raw = response.substring(5);
      format = 'http-wrapper';
    }
    var value = jsonDecode(raw);
    String? status;
    if (value is Map && value.length == 1 && value['error'] is Map) {
      final error = value['error'] as Map;
      final hasCloudCode = cloudEnvelope && error.containsKey('code');
      if (error.length != (hasCloudCode ? 3 : 2) ||
          error['message'] is! String ||
          error['status'] is! String ||
          (hasCloudCode && error['code'] != 403)) {
        return _guardOpaque;
      }
      status = error['status'] as String;
      if (httpStatus == null && !cloudEnvelope) format = 'error-envelope';
      if (status == 'PERMISSION_DENIED' || httpStatus == 403 || cloudEnvelope) {
        if (status != 'PERMISSION_DENIED' ||
            (httpStatus != null && httpStatus != 403) ||
            error['message'] != _guardLimited) {
          return _guardOpaque;
        }
        return (format: format, reason: 'limited');
      }
      value = jsonDecode(error['message'] as String);
    } else if (httpStatus != null || cloudEnvelope) {
      return _guardOpaque;
    }
    if (value is! Map ||
        value.length != 3 ||
        value['kind'] != 'shoutout-registration-guard' ||
        value['version'] is! int ||
        value['version'] != 1) {
      return _guardOpaque;
    }
    final reason = switch (value['reason']) {
      'limited'
          when (status == null || status == 'RESOURCE_EXHAUSTED') &&
              (httpStatus == null || httpStatus == 429) =>
        'limited',
      'unavailable'
          when (status == null || status == 'UNAVAILABLE') &&
              (httpStatus == null || httpStatus == 503) =>
        'unavailable',
      _ => null,
    };
    return reason == null ? _guardOpaque : (format: format, reason: reason);
  } on FormatException {
    return _guardOpaque;
  }
}

/// Accept only our bounded, versioned marker and the exact supported envelopes.
String? registrationGuardMessage(String code, String? technicalMessage) =>
    switch (_registrationGuardParse(code, technicalMessage).reason) {
      'limited' => authRegistrationLimitedMessage,
      'unavailable' => authRegistrationUnavailableMessage,
      _ => null,
    };

/// Console diagnostics must never expose an unrecognized SDK code.
String? authDiagnosticCode(String code) {
  const knownCodes = {
    'error-code:-47',
    'internal-error',
    'unknown',
    'too-many-requests',
    'quota-exceeded',
    'network-request-failed',
    'captcha-check-failed',
    'missing-recaptcha-token',
    'invalid-recaptcha-token',
    'invalid-recaptcha-action',
    'recaptcha-not-enabled',
    'missing-client-type',
    'missing-recaptcha-version',
    'invalid-recaptcha-version',
    'invalid-app-credential',
    'missing-app-credential',
    'app-not-authorized',
    'app-check-token-invalid',
    'app-check-token-expired',
    'email-already-in-use',
    'invalid-email',
    'weak-password',
    'invalid-credential',
    'wrong-password',
    'user-not-found',
    'user-disabled',
    'operation-not-allowed',
  };
  final normalized = code.length > 64
      ? 'other'
      : code.startsWith('auth/')
      ? code.substring(5)
      : code;
  return knownCodes.contains(normalized) ? normalized : null;
}

/// Pure DEV diagnostics. Only fixed labels leave this boundary, never any
/// substring of a provider message, URL, contact, token or unknown SDK code.
Map<String, Object> registrationGuardDiagnosticSummary(
  String code,
  String? technicalMessage,
) {
  final result = _registrationGuardParse(code, technicalMessage);
  return {
    'version': 1,
    'code': authDiagnosticCode(code) ?? 'other',
    'format': result.format,
    'reason': result.reason ?? 'none',
  };
}

/// Only classified technical failures; never include email, password or tokens.
String? authProtectionMessage(
  String code, {
  bool registration = false,
  String? technicalMessage,
}) =>
    registrationGuardMessage(code, technicalMessage) ??
    switch (code.startsWith('auth/') ? code.substring(5) : code) {
      // DEV accounts:signUp returned an opaque 503. This carries no proof
      // of a guard decision. Keep other Auth flows and unknown codes intact.
      'error-code:-47' when registration => authRegistrationUnavailableMessage,
      'too-many-requests' || 'quota-exceeded' => authThrottledMessage,
      'captcha-check-failed' ||
      'missing-recaptcha-token' ||
      'invalid-recaptcha-token' ||
      'invalid-recaptcha-action' ||
      'recaptcha-not-enabled' ||
      'missing-client-type' ||
      'missing-recaptcha-version' ||
      'invalid-recaptcha-version' ||
      'invalid-app-credential' ||
      'missing-app-credential' ||
      'app-not-authorized' ||
      'app-check-token-invalid' ||
      'app-check-token-expired' => authVerificationMessage,
      'network-request-failed' =>
        registration ? authRegistrationUnknownMessage : authNetworkMessage,
      _ => null,
    };

/// Only failed password verification can implicate the current password.
/// A later update or deletion can still be rejected by App Check.
String? accountAuthFailureMessage(
  FirebaseAuthException error, {
  required bool checkingPassword,
}) {
  final code = error.code;
  return authProtectionMessage(code) ??
      switch (code.startsWith('auth/') ? code.substring(5) : code) {
        'invalid-credential' ||
        'wrong-password' when checkingPassword => 'Heslo není správné.',
        _ => null,
      };
}

class AuthActionPending implements Exception {
  const AuthActionPending();
}

// Both routes share the lock, so navigation cannot bypass a running SDK call.
final authProtectionActions = AuthActionRunner();

// Configuration belongs to the default Auth instance, not a particular user.
// Never queue a submission or hold the form lock while it loads.
final _registrationPreload = RegistrationPreload();

void preloadRegistrationConfig() {
  if (!kIsWeb ||
      const String.fromEnvironment('SHOUTOUT_CONFIG').isEmpty ||
      !WebEnvironment.current.registrationRecaptchaPreload) {
    return;
  }
  unawaited(
    _registrationPreload.start(
      () => FirebaseAuth.instance.initializeRecaptchaConfig(),
    ),
  );
}

class RegistrationPreload {
  Future<void>? _load;

  Future<void> start(Future<void> Function() initialize) {
    // Keep a successful load across routes. On failure, a later screen can
    // try again. The SDK still owns verification and its normal fallback.
    return _load ??= Future<void>.sync(initialize).catchError((Object _) {
      _load = null;
    });
  }
}

/// A timeout ends waiting, not the SDK action. Hold the lock until it settles.
/// The caller owns its scope and must snapshot form values before starting.
class AuthActionRunner {
  bool _pending = false;
  bool get pending => _pending;

  Future<T> run<T>(
    Future<T> Function() action, {
    Duration timeout = const Duration(seconds: 20),
  }) async {
    if (_pending) throw const AuthActionPending();
    _pending = true;
    final operation = Future<T>.sync(action);
    // Handle late errors too, without turning a failed request into success.
    unawaited(
      operation.then<void>(
        (_) => _pending = false,
        onError: (Object _, StackTrace _) => _pending = false,
      ),
    );
    return operation.timeout(timeout);
  }
}
