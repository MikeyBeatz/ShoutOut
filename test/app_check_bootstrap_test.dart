import 'dart:convert';
import 'dart:io';

import 'package:firebase_core_platform_interface/firebase_core_platform_interface.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/app_check_bootstrap.dart';
import 'package:shoutout/app_locale.dart';
import 'package:shoutout/main.dart' show AppCheckStartupFailure;

const _type = 'FlutterFire-$defaultFirebaseAppName-recaptchaType';
const _key = 'FlutterFire-$defaultFirebaseAppName-recaptchaSiteKey';
const _public = 'synthetic-enterprise-site-key';

void main() {
  test('only repair missing or stale default provider settings', () {
    for (final previous in [
      <String, String>{},
      {_type: 'enterprise'},
      {_key: _public},
      {_type: 'recaptcha-v3', _key: 'old'},
      {_type: 'debug', _key: 'old'},
      {_type: 'enterprise', _key: _public},
    ]) {
      const unrelated = {
        'FlutterFire-other-recaptchaSiteKey': 'other',
        'firebase:authUser:synthetic:[DEFAULT]': 'untouched',
      };
      final settings = {...previous, ...unrelated};
      final writes = <String>[];
      final ok = prepareAppCheckProvider(
        _public,
        read: (key) => settings[key],
        write: (key, value) {
          writes.add(key);
          settings[key] = value;
        },
      );
      expect(ok, isTrue);
      expect(writes, [
        if (previous[_type] != 'enterprise') _type,
        if (previous[_key] != _public) _key,
      ]);
      expect(settings, {...unrelated, _type: 'enterprise', _key: _public});
    }
  });

  test('refuse to start Auth on blocked, discarded or partial writes', () {
    for (final fault in ['read', 'write', 'discard', 'partial']) {
      final settings = <String, String>{};
      expect(
        prepareAppCheckProvider(
          _public,
          read: (key) {
            if (fault == 'read') throw StateError('blocked');
            return settings[key];
          },
          write: (key, value) {
            if (fault == 'write') throw StateError('quota');
            if (fault == 'partial' && key == _type) settings[key] = value;
          },
        ),
        isFalse,
      );
    }
  });

  test(
    'prepare before initialization, without an unprotected fallback',
    () async {
      for (final scenario in ['ok', 'blocked', 'late failure', 'off']) {
        final calls = <String>[];
        final result = await startWithAppCheck(
          protectedSiteKey: scenario == 'off' ? null : _public,
          prepare: (key) {
            calls.add(key);
            return scenario != 'blocked';
          },
          initialize: () async {
            calls.add('initialize');
            if (scenario == 'late failure') throw StateError('read-only');
          },
        );
        expect(result, scenario == 'ok' || scenario == 'off');
        expect(calls, [
          if (scenario != 'off') _public,
          if (scenario != 'blocked') 'initialize',
        ]);
      }
      await expectLater(
        startWithAppCheck(
          protectedSiteKey: null,
          prepare: (_) => fail('disabled'),
          initialize: () async => throw StateError('unrelated'),
        ),
        throwsStateError,
      );
    },
  );

  testWidgets('blocked storage offers localized retry without Firebase', (
    tester,
  ) async {
    final previous = appLocale.value;
    addTearDown(() => appLocale.value = previous);
    appLocale.value = const Locale('en');
    await tester.pumpWidget(const AppCheckStartupFailure());
    await tester.pumpAndSettle();
    expect(find.text('Try again'), findsOneWidget);
    expect(find.byType(FilledButton), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('locked FlutterFire rehydrates this provider before Auth', () {
    // Fail on SDK contract changes so we can remove or adapt the bridge.
    final config = File('.dart_tool/package_config.json');
    final packages = jsonDecode(config.readAsStringSync())['packages'] as List;
    String source(String name, String path) {
      final package = packages.singleWhere((entry) => entry['name'] == name);
      final root = config.absolute.uri.resolve('${package['rootUri']}/');
      final lib = root.resolve(package['packageUri'] as String);
      return File.fromUri(lib.resolve(path)).readAsStringSync();
    }

    final plugin = source(
      'firebase_app_check_web',
      'firebase_app_check_web.dart',
    );
    expect(plugin, contains("recaptchaTypeEnterprise = 'enterprise'"));
    expect(plugin, contains(r'FlutterFire-$appName-recaptchaType'));
    expect(plugin, contains(r'FlutterFire-$appName-recaptchaSiteKey'));
    expect(
      plugin,
      contains(RegExp(r'localStorage\s*\.getItem\(_sessionKeyRecaptchaType\(')),
    );
    expect(
      plugin,
      contains(
        RegExp(r'localStorage\s*\.getItem\(_sessionKeyRecaptchaSiteKey\('),
      ),
    );
    final core = source('firebase_core_web', 'src/firebase_core_web.dart');
    final first = core.indexOf('await appCheckEnsureInitialized(app!)');
    expect(first, greaterThan(0));
    expect(
      core.indexOf('return ensureInitializedFunction(app)'),
      greaterThan(first),
    );
  });
}
