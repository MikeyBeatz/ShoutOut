import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/app_locale.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/language_picker.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    await (FontLoader('Roboto')..addFont(
          File(
            'test/fixtures/fonts/Roboto-Regular.ttf',
          ).readAsBytes().then((b) => ByteData.sublistView(b)),
        ))
        .load();
    await (FontLoader(
      'Urbanist',
    )..addFont(rootBundle.load('assets/fonts/Urbanist-Medium.ttf'))).load();
    await (FontLoader(
      'MaterialIcons',
    )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
  });
  testWidgets('keyboard and focused labels all ten languages', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);
    final original = FlutterError.onError,
        rows = <Map<String, Object?>>[],
        errors = <String>[];
    try {
      for (final locale in AppLocalizations.supportedLocales) {
        for (final scale in [1.0, 2.0]) {
          for (final scene in ['password', 'registration', 'language-picker']) {
            tester.view.viewInsets = const FakeViewPadding(bottom: 300);
            errors.clear();
            FlutterError.onError = (d) => errors.add(d.toString());
            late BuildContext sceneContext;
            final controller = AppLocaleController(
              read: () async => null,
              write: (_) async {},
            );
            await tester.pumpWidget(
              MaterialApp(
                locale: locale,
                localizationsDelegates: appLocalizationDelegates,
                supportedLocales: AppLocalizations.supportedLocales,
                builder: (c, ch) => MediaQuery(
                  data: MediaQuery.of(
                    c,
                  ).copyWith(textScaler: TextScaler.linear(scale)),
                  child: ch!,
                ),
                home: Builder(
                  builder: (c) {
                    sceneContext = c;
                    return scene == 'password'
                        ? const Scaffold(
                            body: Center(child: ChangePasswordDialog()),
                          )
                        : SignInPage(localeController: controller);
                  },
                ),
              ),
            );
            await tester.pumpAndSettle();
            if (scene == 'password') {
              final labels = ['Aktuální heslo', 'Nové heslo', 'Potvrď heslo'];
              final fields = find.byType(TextField);
              for (var index = 0; index < labels.length; index++) {
                final label = tester.getRect(
                  find.text(tr(sceneContext, labels[index])),
                );
                final field = tester.getRect(fields.at(index));
                if (label.bottom > field.top) {
                  errors.add('Password label overlaps its input: $index');
                }
                if (index > 0 &&
                    tester.getRect(fields.at(index - 1)).bottom > label.top) {
                  errors.add(
                    'Password label overlaps preceding field/helper: $index',
                  );
                }
              }
              await tester.ensureVisible(fields.last);
              await tester.pumpAndSettle();
              final lastField = tester.getRect(fields.last);
              if (lastField.top < 0 || lastField.bottom > 340.5) {
                errors.add(
                  'Last password input cannot be scrolled above the keyboard',
                );
              }
            }
            if (scene == 'registration') {
              await tester.ensureVisible(
                find.text(tr(sceneContext, 'Vytvořit nový účet')),
              );
              await tester.tap(
                find.text(tr(sceneContext, 'Vytvořit nový účet')),
              );
              await tester.pumpAndSettle();
            }
            if (scene == 'language-picker') {
              final future = showLanguagePicker(sceneContext);
              await tester.pumpAndSettle();
              await tester.scrollUntilVisible(
                find.byKey(const ValueKey('language-eo')),
                200,
                scrollable: find.byType(Scrollable).last,
              );
              await tester.pumpAndSettle();
              final rect = tester.getRect(
                find.byKey(const ValueKey('language-eo')),
              );
              if (rect.bottom > 340.5) {
                errors.add(
                  'language-eo extends behind the keyboard: bottom=${rect.bottom} available=340',
                );
              }
              Navigator.of(
                tester.element(find.byKey(const ValueKey('language-eo'))),
              ).pop();
              await tester.pumpAndSettle();
              await future;
            }
            rows.add({
              'language': locale.languageCode,
              'scene': scene,
              'scale': scale,
              'errors': List.of(errors),
            });
            await tester.pumpWidget(const SizedBox());
            await tester.pumpAndSettle();
            controller.dispose();
          }
        }
      }
    } finally {
      FlutterError.onError = original;
    }
    await tester.runAsync(() async {
      await File(
        'build/keyboard-audit.json',
      ).writeAsString(const JsonEncoder.withIndent('  ').convert(rows));
    });
    debugPrint(
      jsonEncode({
        'cases': rows.length,
        'failedCases': rows
            .where((r) => (r['errors'] as List).isNotEmpty)
            .length,
      }),
    );
    expect(
      rows
          .where((r) => (r['errors'] as List).isNotEmpty)
          .map((r) => "${r['language']}-${r['scale']}-${r['scene']}"),
      isEmpty,
      reason: 'See build/keyboard-audit.json.',
    );
  });
}
