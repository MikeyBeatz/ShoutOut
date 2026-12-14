import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_protection.dart';
import 'package:shoutout/l10n/auth_protection_translations.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';

void main() {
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
