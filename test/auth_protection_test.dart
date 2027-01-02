import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_protection.dart';
import 'package:shoutout/l10n/auth_protection_translations.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';

const guardEndpoint =
    'https://europe-west3-shoutout-dev-46c81.cloudfunctions.net/registrationCreateGuardDev';

Map<String, Object> guardMarker(String reason) => {
  'kind': 'shoutout-registration-guard',
  'version': 1,
  'reason': reason,
};

String guardEnvelope(String reason, String status) => jsonEncode({
  'error': {'message': jsonEncode(guardMarker(reason)), 'status': status},
});

String guardHttpWrapper(
  String body, {
  String endpoint = guardEndpoint,
  int status = 429,
}) => '((HTTP request to $endpoint returned HTTP error $status: $body))';

void main() {
  test('verification diagnostics accept only exact Auth labels', () {
    expect(authDiagnosticCode('auth/too-many-requests'), 'too-many-requests');
    expect(
      authDiagnosticCode('network-request-failed'),
      'network-request-failed',
    );
    for (final code in [
      'syntheticUserId123',
      'auth/private@example.test',
      'auth/invalid-email ',
      'internal-error\n',
      'auth/auth/internal-error',
    ]) {
      expect(authDiagnosticCode(code), isNull);
    }
  });
  test(
    'personal and business share a load without blocking a submit',
    () async {
      final preload = RegistrationPreload();
      final pending = Completer<void>();
      var loads = 0, submissions = 0;
      Future<void> initialize() {
        loads++;
        return pending.future;
      }

      final first = preload.start(initialize);
      expect(preload.start(initialize), same(first));
      await AuthActionRunner().run(() async => submissions++);
      expect(submissions, 1);
      pending.complete();
      await first;
      await preload.start(initialize);
      expect(loads, 1);
      expect(submissions, 1);
    },
  );

  test(
    'preload errors never replay a request and allow a later screen to load',
    () async {
      final preload = RegistrationPreload();
      var attempts = 0;
      await preload.start(() {
        attempts++;
        throw StateError('sync');
      });
      final late = Completer<void>();
      final load = preload.start(() {
        attempts++;
        return late.future;
      });
      late.completeError(StateError('async'));
      await load;
      expect(attempts, 2);
      await preload.start(() async {
        attempts++;
      });
      expect(attempts, 3);
    },
  );

  test('guard rejection matches the exact real SDK wire fixtures', () {
    final fixtures =
        jsonDecode(
              File(
                'test/fixtures/registration_guard_wire.json',
              ).readAsStringSync(),
            )
            as List;
    for (final fixture in fixtures) {
      expect(
        authProtectionMessage(
          fixture['code'] as String,
          technicalMessage: fixture['message'] as String,
        ),
        fixture['reason'] == 'limited'
            ? authRegistrationLimitedMessage
            : authRegistrationUnavailableMessage,
      );
      // firebase_auth_web strips this exact SDK framing before exposing it.
      final normalized = (fixture['message'] as String)
          .replaceFirst(' (auth/internal-error).', '')
          .replaceFirst('Firebase: ', '');
      expect(
        authProtectionMessage('internal-error', technicalMessage: normalized),
        fixture['reason'] == 'limited'
            ? authRegistrationLimitedMessage
            : authRegistrationUnavailableMessage,
      );
    }
  });

  test(
    'unknown, oversized and contradictory guard envelopes remain opaque',
    () {
      final payload = {
        'kind': 'shoutout-registration-guard',
        'version': 1,
        'reason': 'limited',
      };
      for (final message in [
        'registration-throttled',
        'Some error ${jsonEncode(payload)}',
        jsonEncode({...payload, 'version': 2}),
        jsonEncode({...payload, 'version': 1.0}),
        jsonEncode({...payload, 'reason': 'other'}),
        jsonEncode({...payload, 'email': 'private@example.test'}),
        jsonEncode({
          'error': {'status': 'UNAVAILABLE', 'message': jsonEncode(payload)},
        }),
        jsonEncode({
          'error': {
            'status': 'RESOURCE_EXHAUSTED',
            'message': jsonEncode(payload),
            'details': 'private',
          },
        }),
        jsonEncode({
          'error': {'status': 'RESOURCE_EXHAUSTED', 'message': 42},
        }),
        'x' * 1025,
        '[',
      ]) {
        expect(registrationGuardMessage('internal-error', message), isNull);
      }
      expect(
        registrationGuardMessage('network-request-failed', jsonEncode(payload)),
        isNull,
      );
      expect(registrationGuardMessage('internal-error', null), isNull);
    },
  );
  test(
    'supported SDK HTTP wrappers preserve exact reason/status and Flutter framing',
    () {
      for (final (reason, httpStatus, status, message) in [
        ('limited', 403, 'PERMISSION_DENIED', authRegistrationLimitedMessage),
        ('limited', 429, 'RESOURCE_EXHAUSTED', authRegistrationLimitedMessage),
        ('unavailable', 503, 'UNAVAILABLE', authRegistrationUnavailableMessage),
      ]) {
        for (final endpoint in [
          guardEndpoint,
          'http://127.0.0.1:32123/guard',
        ]) {
          final raw = guardHttpWrapper(
            guardEnvelope(reason, status),
            endpoint: endpoint,
            status: httpStatus,
          );
          for (final code in ['internal-error', 'auth/internal-error']) {
            for (final technical in [
              raw,
              'Firebase: $raw (auth/internal-error).',
            ]) {
              expect(registrationGuardMessage(code, technical), message);
              expect(registrationGuardDiagnosticSummary(code, technical), {
                'version': 1,
                'code': 'internal-error',
                'format': 'http-wrapper',
                'reason': reason,
              });
            }
          }
        }
      }
    },
  );

  test('cloud denial requires our exact bounded marker and matching status', () {
    final marker = jsonEncode(guardMarker('limited'));
    const header =
        'HTTP Cloud Function returned an error. Code: 403, Status: "PERMISSION_DENIED", Message: ';
    const envelope = 'HTTP Cloud Function returned an error: ';
    final body = {
      'code': 403,
      'message': marker,
      'status': 'PERMISSION_DENIED',
    };
    String wrapped(Map<String, Object> fields) =>
        envelope + jsonEncode({'error': fields});
    for (final (raw, format) in [
      (header + jsonEncode(marker), 'cloud-message'),
      ('$header"$marker"', 'cloud-message'),
      (wrapped(body), 'cloud-envelope'),
      (
        envelope + guardEnvelope('limited', 'PERMISSION_DENIED'),
        'cloud-envelope',
      ),
      (guardEnvelope('limited', 'PERMISSION_DENIED'), 'error-envelope'),
    ]) {
      for (final technical in [raw, 'Firebase: $raw (auth/internal-error).']) {
        expect(
          authProtectionMessage(
            'internal-error',
            registration: true,
            technicalMessage: technical,
          ),
          authRegistrationLimitedMessage,
        );
        expect(
          registrationGuardDiagnosticSummary(
            'internal-error',
            technical,
          )['format'],
          format,
        );
        for (final unrelated in [
          'permission-denied',
          'auth/unknown',
          '403',
          'error-code:-47',
        ]) {
          expect(registrationGuardMessage(unrelated, technical), isNull);
        }
      }
    }
    final quoted = header + jsonEncode(marker);
    for (final invalid in [
      quoted.replaceFirst('403', '429'),
      quoted.replaceFirst('PERMISSION_DENIED', 'UNAVAILABLE'),
      '$quoted trailing',
      'prefix $quoted',
      header + marker,
      header + jsonEncode('another service'),
      quoted.replaceFirst('limited', 'unavailable'),
      quoted.replaceFirst('guard', 'foreign'),
      quoted.replaceFirst('version', 'unknown'),
      wrapped({...body, 'status': 'UNAVAILABLE'}),
      wrapped({...body, 'status': 'RESOURCE_EXHAUSTED'}),
      wrapped({...body, 'code': 429}),
      wrapped({...body, 'code': '403'}),
      wrapped({
        ...body,
        'message': jsonEncode({...guardMarker('limited'), 'extra': true}),
      }),
      wrapped({...body, 'details': 'other'}),
      envelope + marker,
      '$envelope{}',
      envelope + jsonEncode({'error': body, 'other': 1}),
    ]) {
      expect(
        registrationGuardMessage('internal-error', invalid),
        isNull,
        reason: invalid,
      );
    }
  });

  test('opaque signUp failure is unavailable only during registration', () {
    for (final code in ['auth/error-code:-47', 'error-code:-47']) {
      for (final message in [
        null,
        'Error',
        'Firebase: Error (auth/error-code:-47).',
        guardEnvelope('limited', 'PERMISSION_DENIED'),
      ]) {
        expect(
          authProtectionMessage(
            code,
            registration: true,
            technicalMessage: message,
          ),
          authRegistrationUnavailableMessage,
        );
        expect(authProtectionMessage(code, technicalMessage: message), isNull);
        expect(
          registrationGuardDiagnosticSummary(code, message)['reason'],
          'none',
        );
      }
    }
    for (final code in [
      '47',
      '403',
      '429',
      '503',
      'internal-error',
      'error-code:-471',
      'error-code:-47 extra',
      'permission-denied',
      'backendError',
    ]) {
      expect(
        authProtectionMessage(
          code,
          registration: true,
          technicalMessage: 'Error code: 47',
        ),
        isNull,
      );
    }
  });

  test(
    'foreign URLs, ambiguous prefixes and malformed HTTP wrappers stay opaque',
    () {
      final body = guardEnvelope('limited', 'RESOURCE_EXHAUSTED');
      final valid = guardHttpWrapper(body);
      for (final endpoint in [
        'https://foreign.example.test/registrationCreateGuardDev',
        '$guardEndpoint/other',
        '$guardEndpoint?key=private',
        '$guardEndpoint#private',
        guardEndpoint.replaceFirst('https://', 'http://'),
        guardEndpoint.replaceFirst('https://', 'https://private:secret@'),
        'http://localhost:32123/guard',
        'https://127.0.0.1:32123/guard',
        'http://127.0.0.1/guard',
        'http://127.0.0.1:0/guard',
        'http://127.0.0.1:65536/guard',
        'http://127.0.0.1:bad/guard',
        'http://127.0.0.1:0321/guard',
        'http://127.0.0.1:32123/guard?private',
        'http://127.0.0.1:32123/guard#private',
        'http://private:secret@127.0.0.1:32123/guard',
        'http://127.0.0.1:32123/%67uard',
        'http://127.0.0.1:32123/guard/',
      ]) {
        final raw = guardHttpWrapper(body, endpoint: endpoint);
        expect(registrationGuardMessage('internal-error', raw), isNull);
        expect(
          registrationGuardDiagnosticSummary('internal-error', raw)['format'],
          'opaque',
        );
      }
      for (final technical in [
        'Some error $valid',
        '$valid ignored',
        valid.replaceFirst('((HTTP request to ', '((Http request to '),
        valid.replaceFirst(' returned HTTP error ', ' returned HTTP error  '),
        valid.substring(0, valid.length - 1),
        '$valid)',
        'Firebase: $valid',
        '$valid (auth/internal-error).',
        guardHttpWrapper(body, status: 400),
        guardHttpWrapper(body, status: 500),
        guardHttpWrapper('{'),
        guardHttpWrapper('[]'),
        guardHttpWrapper(jsonEncode(guardMarker('limited'))),
      ]) {
        expect(registrationGuardMessage('internal-error', technical), isNull);
      }
    },
  );

  test('HTTP, error status, marker version and reason must all agree', () {
    for (final (httpStatus, status, marker) in [
      (429, 'UNAVAILABLE', guardMarker('limited')),
      (403, 'PERMISSION_DENIED', {...guardMarker('limited'), 'version': 1.0}),
      (403, 'PERMISSION_DENIED', guardMarker('unavailable')),
      (403, 'RESOURCE_EXHAUSTED', guardMarker('limited')),
      (429, 'PERMISSION_DENIED', guardMarker('limited')),
      (503, 'PERMISSION_DENIED', guardMarker('limited')),
      (503, 'RESOURCE_EXHAUSTED', guardMarker('limited')),
      (429, 'UNAVAILABLE', guardMarker('unavailable')),
      (503, 'RESOURCE_EXHAUSTED', guardMarker('unavailable')),
      (429, 'RESOURCE_EXHAUSTED', {...guardMarker('limited'), 'version': 2}),
      (429, 'RESOURCE_EXHAUSTED', {...guardMarker('limited'), 'version': 1.0}),
      (
        429,
        'RESOURCE_EXHAUSTED',
        {...guardMarker('limited'), 'kind': 'foreign'},
      ),
      (429, 'RESOURCE_EXHAUSTED', guardMarker('unknown')),
      (
        429,
        'RESOURCE_EXHAUSTED',
        {...guardMarker('limited'), 'token': 'private'},
      ),
    ]) {
      final raw = guardHttpWrapper(
        jsonEncode({
          'error': {'message': jsonEncode(marker), 'status': status},
        }),
        status: httpStatus,
      );
      expect(registrationGuardMessage('internal-error', raw), isNull);
    }
    for (final value in [
      {
        'error': {
          'message': jsonEncode(guardMarker('limited')),
          'status': 'RESOURCE_EXHAUSTED',
          'details': 'private',
        },
      },
      {
        'error': {
          'message': jsonEncode(guardMarker('limited')),
          'status': 'RESOURCE_EXHAUSTED',
        },
        'extra': true,
      },
      {
        'error': {
          'message': guardMarker('limited'),
          'status': 'RESOURCE_EXHAUSTED',
        },
      },
      {
        'error': {'message': jsonEncode(guardMarker('limited')), 'status': 429},
      },
    ]) {
      expect(
        registrationGuardMessage(
          'internal-error',
          guardHttpWrapper(jsonEncode(value)),
        ),
        isNull,
      );
    }
    final raw = guardHttpWrapper(
      guardEnvelope('limited', 'RESOURCE_EXHAUSTED'),
    );
    final boundary =
        '${raw.substring(0, raw.length - 2)}${' ' * (1024 - raw.length)}))';
    expect(boundary.length, 1024);
    expect(
      registrationGuardMessage('internal-error', boundary),
      authRegistrationLimitedMessage,
    );
    expect(registrationGuardMessage('internal-error', '$boundary '), isNull);
    expect(registrationGuardMessage('network-request-failed', raw), isNull);
  });

  test(
    'DEV summary uses only fixed fields and whitelisted codes, never provider data',
    () {
      const secret =
          'private@example.test password-secret eyJhbGci-sensitive-token';
      final valid = guardHttpWrapper(
        guardEnvelope('limited', 'RESOURCE_EXHAUSTED'),
      );
      for (final (code, technical, expectedCode, expectedFormat) in [
        ('auth/internal-error', valid, 'internal-error', 'http-wrapper'),
        (
          'internal-error',
          jsonEncode(guardMarker('limited')),
          'internal-error',
          'raw-marker',
        ),
        (
          'internal-error',
          guardEnvelope('unavailable', 'UNAVAILABLE'),
          'internal-error',
          'error-envelope',
        ),
        ('network-request-failed', secret, 'network-request-failed', 'opaque'),
        ('auth/unknown', secret, 'unknown', 'opaque'),
        (secret, secret, 'other', 'opaque'),
        ('auth/$secret', secret, 'other', 'opaque'),
        ('internal-error\n$secret', secret, 'other', 'opaque'),
        ('internal-error', '$valid $secret', 'internal-error', 'opaque'),
        ('internal-error', null, 'internal-error', 'absent'),
        ('internal-error', secret * 100, 'internal-error', 'oversized'),
      ]) {
        final summary = registrationGuardDiagnosticSummary(code, technical);
        expect(summary.keys.toSet(), {'version', 'code', 'format', 'reason'});
        expect(summary['version'], 1);
        expect(summary['code'], expectedCode);
        expect(summary['format'], expectedFormat);
        final output = jsonEncode(summary);
        for (final forbidden in [
          secret,
          'private@',
          'password-secret',
          'eyJ',
          'http://',
          'https://',
          '127.0.0.1',
          'shoutout-dev-46c81',
        ]) {
          expect(output, isNot(contains(forbidden)));
        }
        if (['opaque', 'absent', 'oversized'].contains(expectedFormat)) {
          expect(summary['reason'], 'none');
        }
      }
    },
  );

  test('technical errors are classified without exposing identity', () {
    expect(
      authProtectionMessage('auth/too-many-requests'),
      authThrottledMessage,
    );
    for (final code in [
      'captcha-check-failed',
      'missing-recaptcha-token',
      'invalid-recaptcha-token',
      'invalid-app-credential',
      'app-check-token-invalid',
    ]) {
      expect(authProtectionMessage(code), authVerificationMessage);
    }
    expect(authProtectionMessage('network-request-failed'), authNetworkMessage);
    expect(
      authProtectionMessage('network-request-failed', registration: true),
      authRegistrationUnknownMessage,
    );
    for (final code in [
      'user-not-found',
      'wrong-password',
      'invalid-credential',
      'email-already-in-use',
      'something unknown',
    ]) {
      expect(authProtectionMessage(code), isNull);
    }
  });

  test('timeout keeps one request in flight and never retries', () async {
    final runner = AuthActionRunner();
    final pending = Completer<String>();
    var calls = 0;
    Future<String> create() {
      calls++;
      return pending.future;
    }

    await expectLater(
      runner.run(create, timeout: Duration.zero),
      throwsA(isA<TimeoutException>()),
    );
    expect(runner.pending, isTrue);
    await expectLater(runner.run(create), throwsA(isA<AuthActionPending>()));
    expect(calls, 1);
    pending.complete('account-created');
    await Future<void>.delayed(Duration.zero);
    expect(runner.pending, isFalse);
    expect(calls, 1);
  });

  test(
    'late failure is consumed, releases lock and allows explicit retry',
    () async {
      final runner = AuthActionRunner();
      final pending = Completer<void>();
      await expectLater(
        runner.run(() => pending.future, timeout: Duration.zero),
        throwsA(isA<TimeoutException>()),
      );
      pending.completeError(StateError('connection lost'));
      await Future<void>.delayed(Duration.zero);
      expect(runner.pending, isFalse);
      expect(await runner.run(() async => 42), 42);
    },
  );

  test('Business continuation survives waiting timeout exactly once', () async {
    final runner = AuthActionRunner();
    final credential = Completer<String>();
    final writes = <String>[];
    final captured = {'company': 'original'};
    final draft = Map.of(captured);
    final operation = runner.run(() async {
      final uid = await credential.future;
      writes.add('$uid:${draft['company']}');
    }, timeout: Duration.zero);
    await expectLater(operation, throwsA(isA<TimeoutException>()));
    captured['company'] = 'edited-after-timeout';
    credential.complete('original-account');
    await Future<void>.delayed(Duration.zero);
    expect(writes, ['original-account:original']);
    expect(runner.pending, isFalse);
  });

  test(
    'separate page/session does not inherit another pending attempt',
    () async {
      final first = AuthActionRunner(), second = AuthActionRunner();
      final pending = Completer<void>();
      await expectLater(
        first.run(() => pending.future, timeout: Duration.zero),
        throwsA(isA<TimeoutException>()),
      );
      expect(await second.run(() async => 'other-user'), 'other-user');
      pending.complete();
    },
  );

  test('synchronous errors release lock and are propagated', () async {
    final runner = AuthActionRunner();
    await expectLater(
      runner.run<void>(() => throw StateError('failed')),
      throwsStateError,
    );
    expect(runner.pending, isFalse);
  });

  for (final locale in AppLocalizations.supportedLocales) {
    for (final brightness in Brightness.values) {
      testWidgets(
        'Auth errors ${locale.languageCode} $brightness at 320px/2x',
        (tester) async {
          tester.view.physicalSize = const Size(320, 720);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          await tester.pumpWidget(
            MaterialApp(
              locale: locale,
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: appLocalizationDelegates,
              theme: ThemeData(brightness: brightness),
              builder: (_, child) => MediaQuery(
                data: const MediaQueryData(textScaler: TextScaler.linear(2)),
                child: child!,
              ),
              home: Scaffold(
                body: SingleChildScrollView(
                  child: Builder(
                    builder: (context) => Column(
                      children: [
                        for (final key in authProtectionTranslations.keys)
                          Text(tr(context, key)),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          for (final key in authProtectionTranslations.keys) {
            final translated =
                authProtectionTranslation(locale.languageCode, key) ?? key;
            expect(find.text(translated), findsOneWidget);
            expect(translated == key, locale.languageCode == 'cs');
          }
        },
      );
    }
  }
}
