import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/business_registration.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/legal.dart';

void main() {
  for (final locale in AppLocalizations.supportedLocales) {
    testWidgets('draft contacts stay intact in ${locale.languageCode}', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);

      Future<void> show(Widget home) async {
        await tester.pumpWidget(
          MaterialApp(
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: appLocalizationDelegates,
            locale: locale,
            home: home,
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          Localizations.localeOf(tester.element(find.byType(Scaffold))),
          locale,
        );
      }

      for (final type in LegalDocumentType.values) {
        await show(LegalDocumentPage(type: type));
        final contact = find.textContaining('@');
        expect(contact, findsOneWidget, reason: type.name);
        final body = tester.widget<Text>(contact).data!;
        expect(businessSupportEmail.allMatches(body), hasLength(1));
        expect('@'.allMatches(body), hasLength(1));
      }

      await show(
        Scaffold(
          body: Builder(
            builder: (context) => Column(
              children: [
                SelectableText(businessSupportMessage(context)),
                Text(businessSupportMessage(context, saveFailed: true)),
              ],
            ),
          ),
        ),
      );
      final help = tester
          .widget<SelectableText>(find.byType(SelectableText))
          .data!;
      final error = tester.widget<Text>(find.byType(Text)).data!;
      expect(help, isNot(error));
      for (final message in [help, error]) {
        expect(message, endsWith(' $businessSupportEmail'));
        expect('@'.allMatches(message), hasLength(1));
        if (locale.languageCode != 'cs') {
          expect(message, isNot(startsWith('V případě potíží')));
          expect(message, isNot(startsWith('Žádost se nepodařilo uložit')));
        }
      }
    });
  }
}
