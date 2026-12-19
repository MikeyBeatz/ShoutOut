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
    expect(capture['version'], 1);
    expect(capture['sdk'], '12.19.0');
    expect(capture['projectId'], 'demo-registration-guard-errors');
    expect(capture['externalRequests'], 0);
    final cases = capture['cases'] as List;
    expect(cases, isNotEmpty);
    final observed = <String?>{};
    final names = <String>{};
    for (final raw in cases) {
      final entry = raw as Map;
      expect(entry.keys.toSet(), {
        'name',
        'code',
        'message',
        'expected',
        'callbackCount',
      });
      final name = entry['name'] as String;
      expect(name, isNotEmpty);
      expect(names.add(name), isTrue);
      expect(entry['callbackCount'], 1);
      expect(entry['code'], 'auth/internal-error');
      final technical = entry['message'] as String;
      final expectedReason = entry['expected'] as String?;
      expect(['limited', 'unavailable', null], contains(expectedReason));
      observed.add(expectedReason);
      final expectedMessage = switch (expectedReason) {
        'limited' => authRegistrationLimitedMessage,
        'unavailable' => authRegistrationUnavailableMessage,
        _ => null,
      };
      expect(
        registrationGuardMessage(entry['code'] as String, technical),
        expectedMessage,
        reason: name,
      );
      // firebase_auth_web exposes this same SDK error after stripping framing.
      final normalized = technical
          .replaceFirst(' (auth/internal-error).', '')
          .replaceFirst('Firebase: ', '');
      expect(
        registrationGuardMessage('internal-error', normalized),
        expectedMessage,
        reason: name,
      );
      expect(
        authProtectionMessage(
          'internal-error',
          registration: true,
          technicalMessage: normalized,
        ),
        expectedMessage,
        reason: name,
      );
      expect(
        registrationGuardDiagnosticSummary(
          'internal-error',
          normalized,
        )['reason'],
        expectedReason ?? 'none',
        reason: name,
      );
    }
    expect(observed, containsAll(<String?>['limited', 'unavailable', null]));
  });
}
