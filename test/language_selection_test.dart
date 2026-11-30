import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:country_picker/country_picker.dart';
import 'package:shoutout/l10n/vietnamese_countries.dart';
import 'package:shoutout/app_locale.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/additional_translations.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/help_content.dart';
import 'package:shoutout/content_lifecycle_policy.dart';
import 'package:shoutout/archive_identity_disclosure.dart';
import 'package:shoutout/l10n/legal_additional.dart';
import 'package:shoutout/l10n/esperanto_countries.dart';
import 'package:shoutout/main.dart' show localizedDurationLabel;

Widget localized(
  Widget child,
  Locale locale, {
  Brightness brightness = Brightness.light,
}) => MaterialApp(
  locale: locale,
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: appLocalizationDelegates,
  theme: ThemeData(brightness: brightness),
  home: child,
);

void main() {
  test('catalog and picker expose exactly the same ten languages', () {
    expect(languageNames.keys.toSet(), {
      'cs',
      'en',
      'de',
      'pl',
      'sk',
      'uk',
      'vi',
      'it',
      'fr',
      'eo',
    });
    expect(
      AppLocalizations.supportedLocales.map((v) => v.languageCode).toSet(),
      languageNames.keys.toSet(),
    );
  });
  test('Esperanto names cover the country picker provider identifiers', () {
    expect(
      CountryService()
          .getAll()
          .where((c) => !esperantoCountries.containsKey(c.countryCode))
          .map((c) => c.countryCode),
      isEmpty,
    );
  });
  test(
    'Vietnamese names cover provider identifiers without English fallback',
    () {
      expect(
        CountryService()
            .getAll()
            .where((c) => !vietnameseCountries.containsKey(c.countryCode))
            .map((c) => c.countryCode),
        isEmpty,
      );
      expect(vietnameseCountries['CZ'], 'Séc');
      expect(vietnameseCountries['DE'], 'Đức');
      expect(cldrCountryDataLicense, contains('UNICODE LICENSE V3'));
    },
  );
  test(
    'a device choice survives restart and sign-out and wins over profile defaults',
    () async {
      String? saved;
      final controller = AppLocaleController(
        read: () async => saved,
        write: (value) async {
          saved = value;
        },
      );
      await controller.restore();
      controller.useProfile('de');
      expect(controller.value, const Locale('de'));
      await controller.select('fr');
      controller.signedOut();
      controller.useProfile('cs');
      expect(controller.value, const Locale('fr'));
      final restarted = AppLocaleController(
        read: () async => saved,
        write: (_) async {},
      );
      await restarted.restore();
      restarted.useProfile('it');
      expect(restarted.value, const Locale('fr'));
      controller.dispose();
      restarted.dispose();
    },
  );
  test(
    'no device override preserves account defaults and ignores invalid data',
    () async {
      final controller = AppLocaleController(
        read: () async => 'unknown',
        write: (_) async {},
      );
      await controller.restore();
      expect(controller.value, isNull);
      for (final invalid in [null, 42, [], 'zz']) {
        controller.useProfile(invalid);
        expect(controller.value, isNull);
      }
      controller.useProfile('eo');
      expect(controller.value, const Locale('eo'));
      controller.signedOut();
      expect(controller.value, isNull);
      await expectLater(controller.select('unknown'), throwsArgumentError);
      controller.dispose();
    },
  );
  test('a delayed restore cannot overwrite a newer explicit choice', () async {
    final read = Completer<String?>();
    final controller = AppLocaleController(
      read: () => read.future,
      write: (_) async {},
    );
    final restore = controller.restore();
    await controller.select('it');
    read.complete('cs');
    await restore;
    expect(controller.value, const Locale('it'));
    controller.dispose();
  });
  test(
    'rapid choices serialize persistence and a failed write does not poison the queue',
    () async {
      final gate = Completer<void>();
      final writes = <String>[];
      final controller = AppLocaleController(
        read: () async => null,
        write: (s) async {
          writes.add(s);
          if (s == 'it') {
            await gate.future;
            throw StateError('blocked');
          }
        },
      );
      final first = controller.select('it'), last = controller.select('eo');
      expect(controller.value, const Locale('eo'));
      gate.complete();
      expect(await first, false);
      expect(await last, true);
      expect(writes, ['it', 'eo']);
      controller.dispose();
    },
  );
  test('blocked local storage keeps language selection usable', () async {
    final controller = AppLocaleController(
      read: () async => throw StateError('blocked'),
      write: (_) async => throw StateError('blocked'),
    );
    await controller.restore();
    expect(await controller.select('fr'), false);
    expect(controller.value, const Locale('fr'));
    controller.dispose();
  });

  for (final code in languageNames.keys) {
    testWidgets('loads all delegates without errors in $code', (tester) async {
      late BuildContext context;
      await tester.pumpWidget(
        localized(
          Builder(
            builder: (c) {
              context = c;
              return const Scaffold(body: Text('ShoutOut'));
            },
          ),
          Locale(code),
        ),
      );
      await tester.pumpAndSettle();
      expect(AppLocalizations.of(context), isNotNull);
      expect(MaterialLocalizations.of(context).cancelButtonLabel, isNotEmpty);
      expect(CupertinoLocalizations.of(context).cancelButtonLabel, isNotEmpty);
      expect(WidgetsLocalizations.of(context).textDirection, TextDirection.ltr);
      if (code == 'eo') {
        expect(
          CountryLocalizations.of(context)!.countryName(countryCode: 'CZ'),
          'Ĉeĥio',
        );
      }
      expect(tester.takeException(), isNull);
    });
  }
  for (final code in ['it', 'fr', 'eo']) {
    testWidgets(
      'new $code catalog, placeholders, help and legal disclosures stay translated',
      (tester) async {
        late BuildContext context;
        await tester.pumpWidget(
          localized(
            Builder(
              builder: (c) {
                context = c;
                return const Scaffold();
              },
            ),
            Locale(code),
          ),
        );
        await tester.pumpAndSettle();
        for (final e in additionalTranslations.entries) {
          final translated = additionalTranslation(code, e.key)!;
          expect(translated.trim(), isNotEmpty, reason: '$code ${e.key}');
          final placeholders = RegExp(r'\{\w+\}');
          expect(
            placeholders.allMatches(translated).map((m) => m[0]).toSet(),
            placeholders.allMatches(e.key).map((m) => m[0]).toSet(),
            reason: e.key,
          );
        }
        expect(tr(context, 'Přihlášení'), isNot('Přihlášení'));
        final days = {
          'it': ['1 giorno', '2 giorni'],
          'fr': ['1 jour', '2 jours'],
          'eo': ['1 tago', '2 tagoj'],
        }[code]!;
        expect(
          localizedDurationLabel(context, const Duration(days: 1)),
          days[0],
        );
        expect(
          localizedDurationLabel(context, const Duration(days: 2)),
          days[1],
        );
        expect(
          tr(context, 'Odeslat senior moderátorovi'),
          isNot('Odeslat senior moderátorovi'),
        );
        expect(helpTopics(context).length, 8);
        expect(helpTopics(context).first.title, isNot('Poloha a soukromí'));
        expect(additionalTerms[code]!.length, 5);
        expect(additionalPrivacy[code]!.length, 4);
        expect(contentLifecyclePrivacyBody(code), contains('60'));
        expect(contentLifecyclePrivacyBody(code), contains('7'));
        expect(
          archiveIdentityDisclosure(code),
          isNot(archiveIdentityDisclosure('cs')),
        );
        final value = 'Český uživatelský text {value1}';
        expect(
          trArgs(context, 'Autor: {value0}', {'value0': value}),
          endsWith(value),
        );
      },
    );

    for (final brightness in Brightness.values) {
      testWidgets(
        'sign-in keeps typed credentials and registration mode during $code switch, $brightness',
        (tester) async {
          tester.view.physicalSize = const Size(360, 900);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          final controller = AppLocaleController(
            read: () async => null,
            write: (_) async {},
          );
          await tester.pumpWidget(
            ValueListenableBuilder<Locale?>(
              valueListenable: controller,
              builder: (_, locale, _) => localized(
                SignInPage(localeController: controller),
                locale ?? const Locale('cs'),
                brightness: brightness,
              ),
            ),
          );
          await tester.pumpAndSettle();
          await tester.enterText(
            find.byType(TextFormField).at(0),
            'fixture@example.invalid',
          );
          await tester.enterText(
            find.byType(TextFormField).at(1),
            'local-only-password',
          );
          final register = find.text('Vytvořit nový účet');
          await tester.ensureVisible(register);
          await tester.tap(register);
          await tester.pumpAndSettle();
          expect(find.byType(TextFormField), findsNWidgets(3));
          await tester.enterText(
            find.byType(TextFormField).at(2),
            'local-only-password',
          );
          final button = find.byKey(const ValueKey('language-picker'));
          await tester.ensureVisible(button);
          await tester.tap(button);
          await tester.pumpAndSettle();
          final choice = find.byKey(ValueKey('language-$code'));
          await tester.scrollUntilVisible(
            choice,
            220,
            scrollable: find.byType(Scrollable).last,
          );
          await tester.pumpAndSettle();
          await tester.tap(choice);
          await tester.pumpAndSettle();
          expect(controller.value, Locale(code));
          expect(find.byType(TextFormField), findsNWidgets(3));
          final fields = tester
              .widgetList<TextFormField>(find.byType(TextFormField))
              .toList();
          expect(fields[0].controller!.text, 'fixture@example.invalid');
          expect(fields[1].controller!.text, 'local-only-password');
          expect(fields[2].controller!.text, 'local-only-password');
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox());
          controller.dispose();
        },
      );
    }
  }

  testWidgets('Esperanto calendar, parsing, 24-hour clock and plural counts', (
    tester,
  ) async {
    late BuildContext context;
    await tester.pumpWidget(
      localized(
        Builder(
          builder: (c) {
            context = c;
            return const Scaffold();
          },
        ),
        const Locale('eo'),
      ),
    );
    await tester.pumpAndSettle();
    final material = MaterialLocalizations.of(context);
    expect(material.formatMonthYear(DateTime(2026, 8, 1)), 'aŭgusto 2026');
    expect(material.formatCompactDate(DateTime(2026, 11, 30)), '30/11/2026');
    expect(material.parseCompactDate('31/02/2026'), isNull);
    expect(material.parseCompactDate('29/02/2028'), DateTime(2028, 2, 29));
    expect(
      material.formatTimeOfDay(const TimeOfDay(hour: 17, minute: 4)),
      '17:04',
    );
    expect(material.selectedRowCountTitle(1), '1 ero elektita');
    expect(material.selectedRowCountTitle(2), '2 eroj elektitaj');
    expect(material.firstDayOfWeekIndex, 1);
    expect(CupertinoLocalizations.of(context).datePickerMonth(8), 'aŭgusto');
  });
}
