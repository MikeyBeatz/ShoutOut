import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_protection.dart';

void main() {
  test('the production parser consumes the actual local SDK capture', () {
    const path = String.fromEnvironment('REGISTRATION_GUARD_SDK_CAPTURE');
    expect(
      path,
      isNotEmpty,
      reason: 'The real SDK runner must provide its capture.',
    );
    final file = File(path);
    expect(file.isAbsolute, isTrue);
    expect(file.existsSync(), isTrue);
    expect(file.lengthSync(), lessThanOrEqualTo(128 * 1024));
    final capture = jsonDecode(file.readAsStringSync()) as Map;
    expect(capture.keys.toSet(), {
      'version',
      'sdk',
      'projectId',
      'externalRequests',
      'cases',
    });
    expect(capture['version'], 2);
    expect(capture['sdk'], '12.19.0');
    expect(capture['projectId'], 'demo-registration-guard-errors');
    expect(capture['externalRequests'], 0);
    final cases = capture['cases'] as List;
    expect(cases, isNotEmpty);
    const acceptedFormats = {
      'limited-http403': 'http-wrapper',
      'limited-http429': 'http-wrapper',
      'unavailable-http503': 'http-wrapper',
      'auth-denial': 'error-envelope',
      'auth-cloud-message': 'cloud-message',
      'auth-cloud-envelope': 'cloud-envelope',
    };
    const otherSdkCodes = {
      'auth-opaque-503': 'auth/error-code:-47',
      'auth-other-503': 'auth/error-code:-48',
      'auth-bare-403': 'auth/permission-denied',
      'auth-bare-429': 'auth/resource-exhausted',
    };
    final names = <String>{};
    for (final raw in cases) {
      final entry = raw as Map;
      expect(entry.keys.toSet(), {
        'name',
        'code',
        'message',
        'expected',
        'callbackCount',
        'signUpCount',
        'lookupCount',
      });
      final name = entry['name'] as String;
      expect(name, isNotEmpty);
      expect(names.add(name), isTrue);
      expect(entry['callbackCount'], name.startsWith('auth-') ? 0 : 1);
      expect(entry['signUpCount'], 1, reason: name);
      expect(entry['lookupCount'], name == 'emulator-allowed' ? 1 : 0);
      if (name == 'emulator-allowed') {
        expect(entry['expected'], 'success');
        expect(entry['code'], isNull);
        expect(entry['message'], isNull);
        continue;
      }
      final sdkCode = entry['code'] as String;
      expect(sdkCode, otherSdkCodes[name] ?? 'auth/internal-error');
      final technical = entry['message'] as String;
      final expectedReason = !acceptedFormats.containsKey(name)
          ? null
          : name == 'unavailable-http503'
          ? 'unavailable'
          : 'limited';
      expect(entry['expected'], expectedReason, reason: name);
      final expectedMessage = switch (expectedReason) {
        'limited' => authRegistrationLimitedMessage,
        'unavailable' => authRegistrationUnavailableMessage,
        _ => null,
      };
      expect(
        registrationGuardMessage(sdkCode, technical),
        expectedMessage,
        reason: name,
      );
      // Mirror firebase_auth_web 6.2.5 web_utils.dart, including the actual
      // error code in the suffix. This is a transform, not a FlutterFire call.
      final code = sdkCode.replaceFirst('auth/', '');
      final normalized = technical
          .replaceFirst(' ($sdkCode).', '')
          .replaceFirst('Firebase: ', '');
      final opaque = name == 'auth-opaque-503';
      if (opaque) {
        expect(code, 'error-code:-47');
        expect(normalized, 'Error');
        expect(
          authProtectionMessage(code, technicalMessage: normalized),
          isNull,
        );
      }
      expect(
        registrationGuardMessage(code, normalized),
        expectedMessage,
        reason: name,
      );
      expect(
        authProtectionMessage(
          code,
          registration: true,
          technicalMessage: normalized,
        ),
        opaque ? authRegistrationUnavailableMessage : expectedMessage,
        reason: name,
      );
      final diagnostic = registrationGuardDiagnosticSummary(code, normalized);
      expect(diagnostic['reason'], expectedReason ?? 'none', reason: name);
      expect(
        diagnostic['format'],
        acceptedFormats[name] ?? 'opaque',
        reason: name,
      );
    }
    expect(
      names,
      containsAll([
        ...acceptedFormats.keys,
        ...otherSdkCodes.keys,
        'http403-conflicting-status',
        'http403-conflicting-reason',
        'http429-conflicting-denial',
        'http403-foreign-marker',
        'http403-without-marker',
        'auth-cloud-message-conflicting-status',
        'auth-cloud-envelope-conflicting-code',
        'auth-cloud-message-foreign',
        'auth-cloud-envelope-foreign',
        'emulator-allowed',
      ]),
    );
  });
}
