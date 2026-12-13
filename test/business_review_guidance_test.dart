import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/business_registration.dart';
import 'package:shoutout/business_review_dialog.dart';
import 'package:shoutout/business_review_guidance.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/business_text.dart';
import 'package:shoutout/l10n/delegates.dart';

const applicationInfo =
    'Žádost posoudí administrátor. Stav a případný důvod rozhodnutí uvidíš v aplikaci.';
const profileInfo =
    'Oficiální název, zemi a registrační číslo může opravit administrátor.';

void main() {
  setUpAll(() async {
    await (FontLoader('Roboto')..addFont(
          File(
            'test/fixtures/fonts/Roboto-Regular.ttf',
          ).readAsBytes().then(ByteData.sublistView),
        ))
        .load();
    await (FontLoader(
      'Urbanist',
    )..addFont(rootBundle.load('assets/fonts/Urbanist-Medium.ttf'))).load();
    await (FontLoader(
      'MaterialIcons',
    )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
  });

  Widget app(Locale locale, Brightness brightness, Widget home) => MaterialApp(
    key: ValueKey('$locale-$brightness'),
    locale: locale,
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: appLocalizationDelegates,
    theme: ThemeData(brightness: brightness),
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(
        context,
      ).copyWith(textScaler: const TextScaler.linear(2)),
      child: child!,
    ),
    home: home,
  );

  testWidgets('registration shows the actual review channel in ten languages', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final translations = <String, Set<String>>{};
    for (final locale in AppLocalizations.supportedLocales) {
      for (final brightness in Brightness.values) {
        late String message;
        await tester.pumpWidget(
          app(
            locale,
            brightness,
            Builder(
              builder: (context) {
                message = businessTr(context, applicationInfo);
                for (final key in [
                  applicationInfo,
                  profileInfo,
                  'Pokyny k posouzení',
                  ...businessReviewGuidanceMessages,
                ]) {
                  final translated = businessTr(context, key);
                  expect(translated, isNotEmpty);
                  if (locale.languageCode != 'cs') {
                    expect(translated, isNot(key));
                  }
                  translations
                      .putIfAbsent(key, () => <String>{})
                      .add(translated);
                }
                return const BusinessRegistrationPage();
              },
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text(message));
        expect(find.text(message).hitTestable(), findsOneWidget);
        expect(tester.takeException(), isNull, reason: '$locale-$brightness');
      }
    }
    for (final values in translations.values) {
      expect(values.length, AppLocalizations.supportedLocales.length);
    }
  });

  testWidgets(
    'expanded guidance remains readable without changing a decision',
    (tester) async {
      tester.view.physicalSize = const Size(320, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      for (final locale in AppLocalizations.supportedLocales) {
        for (final brightness in Brightness.values) {
          var submissions = 0;
          late String guidanceTitle, lastInstruction;
          await tester.pumpWidget(
            app(
              locale,
              brightness,
              Builder(
                builder: (context) {
                  guidanceTitle = businessTr(context, 'Pokyny k posouzení');
                  lastInstruction = businessTr(
                    context,
                    businessReviewGuidanceMessages.last,
                  );
                  return Scaffold(
                    body: TextButton(
                      onPressed: () => showDialog<void>(
                        context: context,
                        builder: (_) => BusinessReviewDialog(
                          applicationId: 'local-guidance-test',
                          companyName: 'Synthetic Business',
                          decisions: const ['reject'],
                          isCurrent: () => true,
                          hasPending: () => false,
                          submit: (decision, reason) async {
                            expect(decision, 'reject');
                            expect(reason, 'Correct the incomplete details');
                            submissions++;
                          },
                        ),
                      ),
                      child: const Text('Open local review'),
                    ),
                  );
                },
              ),
            ),
          );
          await tester.pumpAndSettle();
          await tester.tap(find.text('Open local review'));
          await tester.pumpAndSettle();
          expect(find.text(lastInstruction), findsNothing);
          await tester.ensureVisible(find.byType(TextField));
          await tester.enterText(
            find.byType(TextField),
            'Correct the incomplete details',
          );
          await tester.ensureVisible(find.text(guidanceTitle));
          await tester.tap(find.text(guidanceTitle));
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.text(lastInstruction));
          expect(find.text(lastInstruction).hitTestable(), findsOneWidget);
          await tester.ensureVisible(find.byType(FilledButton));
          await tester.tap(find.byType(FilledButton));
          await tester.pumpAndSettle();
          expect(submissions, 1);
          expect(find.byType(BusinessReviewDialog), findsNothing);
          expect(tester.takeException(), isNull, reason: '$locale-$brightness');
        }
      }
    },
  );
}
