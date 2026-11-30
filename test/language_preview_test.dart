import 'dart:io';
import 'dart:convert';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/app_locale.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';

Future<void> capture(WidgetTester tester, GlobalKey key, String name) async {
  final directory = Platform.environment['LANGUAGE_RENDER_DIR'];
  if (directory == null) return;
  await tester.runAsync(() async {
    final boundary =
        key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage();
    try {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      await Directory(directory).create(recursive: true);
      await File(
        '$directory/$name.png',
      ).writeAsBytes(bytes!.buffer.asUint8List());
    } finally {
      image.dispose();
    }
  });
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    final config = File('.dart_tool/package_config.json').absolute;
    final packages =
        jsonDecode(await config.readAsString()) as Map<String, dynamic>;
    final flutter =
        (packages['packages'] as List).singleWhere(
              (p) => p['name'] == 'flutter',
            )
            as Map;
    final directory = config.uri.resolve('${flutter['rootUri']}/');
    final font =
        Platform.environment['LANGUAGE_ROBOTO_FONT'] ??
        File.fromUri(
          directory.resolve(
            '../../bin/cache/artifacts/material_fonts/roboto-regular.ttf',
          ),
        ).path;
    await (FontLoader('Roboto')..addFont(
          File(font).readAsBytes().then((b) => ByteData.sublistView(b)),
        ))
        .load();
    await (FontLoader(
      'MaterialIcons',
    )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
    await (FontLoader(
      'Urbanist',
    )..addFont(rootBundle.load('assets/fonts/Urbanist-Medium.ttf'))).load();
  });
  for (final code in ['it', 'fr', 'eo']) {
    for (final brightness in Brightness.values) {
      for (final width in [320.0, 840.0]) {
        testWidgets(
          '$code ${brightness.name} width$width: login and language list fit',
          (tester) async {
            tester.view.physicalSize = Size(width, 900);
            tester.view.devicePixelRatio = 1;
            addTearDown(tester.view.resetPhysicalSize);
            addTearDown(tester.view.resetDevicePixelRatio);
            final controller = AppLocaleController(
              read: () async => null,
              write: (_) async {},
            );
            await controller.select(code);
            final key = GlobalKey();
            await tester.pumpWidget(
              RepaintBoundary(
                key: key,
                child: ValueListenableBuilder<Locale?>(
                  valueListenable: controller,
                  builder: (_, locale, _) => MaterialApp(
                    debugShowCheckedModeBanner: false,
                    locale: locale,
                    supportedLocales: AppLocalizations.supportedLocales,
                    localizationsDelegates: appLocalizationDelegates,
                    theme: ThemeData(
                      useMaterial3: true,
                      fontFamily: 'Roboto',
                      colorScheme: ColorScheme.fromSeed(
                        seedColor: const Color(0xff0a6371),
                        brightness: brightness,
                      ),
                    ),
                    home: SignInPage(localeController: controller),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(find.text(languageNames[code]!), findsOneWidget);
            expect(tester.takeException(), isNull);
            await capture(
              tester,
              key,
              '$code-${brightness.name}-${width.toInt()}-login',
            );
            await tester.tap(find.byKey(const ValueKey('language-picker')));
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull);
            await capture(
              tester,
              key,
              '$code-${brightness.name}-${width.toInt()}-languages',
            );
            final last = find.byKey(const ValueKey('language-eo'));
            await tester.scrollUntilVisible(
              last,
              200,
              scrollable: find.byType(Scrollable).last,
            );
            await tester.pumpAndSettle();
            expect(last, findsOneWidget);
            expect(tester.takeException(), isNull);
            await tester.pumpWidget(const SizedBox());
            controller.dispose();
          },
        );
      }
    }
  }
}
