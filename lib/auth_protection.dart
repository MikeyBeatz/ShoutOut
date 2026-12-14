import 'dart:async';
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

/// Only classified technical failures; never include email, password or tokens.
String? authProtectionMessage(String code, {bool registration = false}) =>
    switch (code.startsWith('auth/') ? code.substring(5) : code) {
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

class AuthActionPending implements Exception {
  const AuthActionPending();
}

// Both routes share the lock, so navigation cannot bypass a running SDK call.
final authProtectionActions = AuthActionRunner();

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
