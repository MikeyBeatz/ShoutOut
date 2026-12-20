import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/business_registration.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';

void main() {
  for (final mode in ['login', 'register', 'business']) {
    testWidgets(
      '$mode preserves the password, caret and autofill hint when toggled',
      (tester) async {
        await tester.pumpWidget(
          MaterialApp(
            locale: const Locale('cs'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: appLocalizationDelegates,
            home: mode == 'business'
                ? const BusinessRegistrationPage()
                : const SignInPage(),
          ),
        );
        await tester.pumpAndSettle();
        if (mode == 'register') {
          final register = find.text('Vytvořit nový účet');
          await tester.ensureVisible(register);
          await tester.tap(register);
          await tester.pumpAndSettle();
        }
        final hint = mode == 'login'
            ? AutofillHints.password
            : AutofillHints.newPassword;
        final fields = find.byWidgetPredicate(
          (w) => w is TextField && (w.autofillHints?.contains(hint) ?? false),
        );
        final count = mode == 'login' ? 1 : 2;
        expect(fields, findsNWidgets(count));
        for (var index = 0; index < count; index++) {
          final field = fields.at(index);
          final button = find.descendant(
            of: field,
            matching: find.byType(IconButton),
          );
          await Scrollable.ensureVisible(tester.element(field), alignment: .5);
          await tester.pumpAndSettle();
          await tester.enterText(field, 'local-only-password');
          const caret = TextSelection.collapsed(offset: 3);
          final controller = tester.widget<TextField>(field).controller!;
          controller.selection = caret;
          await tester.pumpAndSettle();
          for (final hidden in [false, true]) {
            await tester.tap(button);
            await tester.pumpAndSettle();
            final widget = tester.widget<TextField>(field);
            expect(widget.obscureText, hidden);
            expect(widget.focusNode!.hasPrimaryFocus, isTrue);
            expect(widget.controller!.text, 'local-only-password');
            expect(widget.controller!.selection, caret);
            expect(widget.autofillHints, [hint]);
            expect(tester.takeException(), isNull);
          }
        }
      },
    );
  }
}
