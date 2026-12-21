import 'dart:io';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/dialog_feedback.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/nickname_gateway.dart';
import 'package:shoutout/read_tracking_controller.dart';
import 'package:shoutout/read_tracking_widgets.dart';

Widget _app(
  Widget home, {
  Locale locale = const Locale('cs'),
  Brightness brightness = Brightness.light,
  double scale = 1,
  ReadSessions? sessions,
}) => MaterialApp(
  theme: ThemeData(brightness: brightness),
  locale: locale,
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: appLocalizationDelegates,
  builder: (context, child) {
    final host = AppFeedbackHost(child: child!);
    return MediaQuery(
      data: MediaQuery.of(
        context,
      ).copyWith(textScaler: TextScaler.linear(scale)),
      child: sessions == null
          ? host
          : ReadTrackingRoot(sessions: sessions, child: host),
    );
  },
  home: Scaffold(body: home),
);

void _phone(WidgetTester tester) {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(360, 640);
  addTearDown(tester.view.reset);
}

Widget _shippedPage(ThemeMode mode) => Builder(
  builder: (context) {
    final locales =
        const ShoutOutApp().build(context) as ValueListenableBuilder<Locale?>;
    final themes =
        locales.builder(context, const Locale('cs'), locales.child)
            as ValueListenableBuilder<ThemeMode>;
    final actual = themes.builder(context, mode, themes.child) as MaterialApp;
    return MaterialApp(
      theme: actual.theme,
      darkTheme: actual.darkTheme,
      themeMode: mode,
      builder: actual.builder,
      locale: const Locale('cs'),
      supportedLocales: actual.supportedLocales,
      localizationsDelegates: actual.localizationsDelegates,
      home: const Scaffold(body: Text('page')),
    );
  },
);

Color _renderedColor(WidgetTester tester, Finder text) {
  final rich = find.descendant(of: text, matching: find.byType(RichText));
  return tester.widget<RichText>(rich).text.style!.color!;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    await (FontLoader('Roboto')..addFont(
          File(
            'test/fixtures/fonts/Roboto-Regular.ttf',
          ).readAsBytes().then((b) => ByteData.sublistView(b)),
        ))
        .load();
  });

  for (final brightness in Brightness.values) {
    testWidgets(
      'nickname validation stays red without recoloring notices ($brightness)',
      (tester) async {
        _phone(tester);
        final dark = brightness == Brightness.dark;
        await tester.pumpWidget(
          _shippedPage(dark ? ThemeMode.dark : ThemeMode.light),
        );
        await tester.pumpAndSettle();
        final page = tester.element(find.text('page'));
        final colors = Theme.of(page).colorScheme;
        expect(colors.brightness, brightness);
        expect(
          colors.error,
          dark ? const Color(0xFFFF7078) : const Color(0xFFC11224),
        );
        expect(
          colors.errorContainer,
          dark ? const Color(0xFFFFB4AB) : const Color(0xFFB3261E),
        );
        showDialog<void>(
          context: page,
          builder: (_) => ChangeNicknameDialog(
            currentNickname: 'MeBefore',
            userId: 'owner',
            gateway: NicknameGateway(
              currentUserId: () => 'owner',
              issuedAt: (_) async => DateTime.utc(2026, 12, 21),
              send: (_) async => fail('Invalid nickname must stay local'),
            ),
          ),
        );
        await tester.pumpAndSettle();
        tester.view.viewInsets = const FakeViewPadding(bottom: 280);
        final field = find.byType(TextField);
        final warning = find.textContaining('Použij 3–24 znaků');
        await tester.enterText(field, 'x');
        await tester.pumpAndSettle();
        expect(_renderedColor(tester, warning), colors.error);
        expect(
          tester.widget<Icon>(find.byIcon(Icons.cancel)).color,
          colors.error,
        );
        await tester.tap(find.byType(FilledButton));
        await tester.pumpAndSettle();
        expect(find.byType(DialogFailure), findsOneWidget);
        expect(_renderedColor(tester, warning), colors.error);
        final background = tester
            .element(warning)
            .findAncestorWidgetOfExactType<Material>()!
            .color!;
        final textLuminance = colors.error.computeLuminance();
        final bgLuminance = background.computeLuminance();
        final ratio = (textLuminance + 0.05) / (bgLuminance + 0.05);
        expect(ratio > 1 ? ratio : 1 / ratio, greaterThanOrEqualTo(4.5));
        await tester.enterText(field, 'xx');
        await tester.pumpAndSettle();
        expect(find.byType(DialogFailure), findsNothing);
        expect(_renderedColor(tester, warning), colors.error);
        await tester.enterText(field, 'xxx');
        await tester.pumpAndSettle();
        expect(warning, findsNothing);
        await tester.tap(find.text('Zrušit'));
        await tester.pumpAndSettle();
        ScaffoldMessenger.of(
          page,
        ).showSnackBar(const SnackBar(content: Text('notice')));
        await tester.pumpAndSettle();
        final banner = find.text('notice');
        expect(_renderedColor(tester, banner), colors.onInverseSurface);
        expect(_renderedColor(tester, banner), isNot(colors.error));
        expect(
          tester
              .element(banner)
              .findAncestorWidgetOfExactType<Material>()!
              .color,
          colors.inverseSurface,
        );
      },
    );

    testWidgets(
      'rename collision stays in front and can be corrected ($brightness)',
      (tester) async {
        _phone(tester);
        final calls = <String>[];
        final gateway = NicknameGateway(
          currentUserId: () => 'owner',
          issuedAt: (_) async => DateTime.utc(2026, 12, 21),
          send: (p) async {
            final name = p['nickname'] as String;
            calls.add(name);
            if (name == 'Taken') {
              throw FirebaseFunctionsException(
                code: 'already-exists',
                message: 'nickname-taken',
              );
            }
            return {
              'nickname': name,
              'nicknameLower': name.toLowerCase(),
              'mode': 'rename',
              'normalizationVersion': nicknameNormalizationVersion,
            };
          },
        );
        for (final locale in AppLocalizations.supportedLocales) {
          tester.view.resetViewInsets();
          await tester.pumpWidget(
            _app(
              const Text('profile'),
              locale: locale,
              brightness: brightness,
              scale: 1.4,
            ),
          );
          await tester.pumpAndSettle();
          final context = tester.element(find.text('profile'));
          showDialog<void>(
            context: context,
            builder: (_) => ChangeNicknameDialog(
              currentNickname: 'MeBefore',
              userId: 'owner',
              gateway: gateway,
            ),
          );
          await tester.pumpAndSettle();
          tester.view.viewInsets = const FakeViewPadding(bottom: 280);
          await tester.pumpAndSettle();
          await tester.enterText(find.byType(TextField), 'Taken');
          await tester.pumpAndSettle();
          await tester.tap(find.byType(FilledButton));
          await tester.pumpAndSettle();
          final error = find.byType(DialogFailure);
          expect(
            find.descendant(of: find.byType(AlertDialog), matching: error),
            findsOneWidget,
          );
          expect(find.byType(SnackBar), findsNothing);
          expect(tester.getRect(error).bottom, lessThanOrEqualTo(360));
          expect(
            error.hitTestable(),
            findsOneWidget,
            reason: locale.toString(),
          );
          expect(
            tester
                .widget<Semantics>(
                  find
                      .descendant(of: error, matching: find.byType(Semantics))
                      .first,
                )
                .properties
                .liveRegion,
            isTrue,
          );
          if (locale.languageCode == 'cs') {
            expect(find.text('Tato přezdívka už je obsazená.'), findsOneWidget);
          }
          await tester.pump(const Duration(seconds: 6));
          expect(error, findsOneWidget);
          await tester.enterText(find.byType(TextField), 'NewName');
          await tester.pumpAndSettle();
          expect(error, findsNothing);
          await tester.tap(find.byType(FilledButton));
          await tester.pumpAndSettle();
          expect(find.byType(AlertDialog), findsNothing);
          expect(tester.takeException(), isNull);
          expect(calls, ['Taken', 'NewName']);
          calls.clear();
        }
      },
    );
  }

  testWidgets(
    'shipped layout keeps an existing notice above a new modal, then releases taps',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1100, 800);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(_shippedPage(ThemeMode.light));
      await tester.pumpAndSettle();
      final page = tester.element(find.text('page'));
      ScaffoldMessenger.of(page).showSnackBar(
        const SnackBar(content: Text('saved'), duration: Duration(seconds: 2)),
      );
      await tester.pumpAndSettle();
      showDialog<void>(
        context: page,
        builder: (_) => const AlertDialog(content: Text('still here')),
      );
      await tester.pumpAndSettle();
      expect(find.text('saved').hitTestable(), findsOneWidget);
      expect(tester.getSize(find.byType(SnackBar)).width, 840);
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
      expect(find.byType(SnackBar), findsNothing);
      expect(find.text('still here'), findsOneWidget);
      await tester.tapAt(const Offset(550, 783));
      await tester.pumpAndSettle();
      expect(find.text('still here'), findsNothing);
    },
  );

  for (final sheet in [false, true]) {
    testWidgets(
      'notification action above ${sheet ? "sheet" : "dialog"} and keyboard',
      (tester) async {
        _phone(tester);
        final sessions = ReadSessions()..configure('dev');
        await tester.pumpWidget(_app(const Text('page'), sessions: sessions));
        await tester.pumpAndSettle();
        final page = tester.element(find.text('page'));
        final messenger = ScaffoldMessenger.of(page);
        var actions = 0;
        void notify() => messenger.showSnackBar(
          SnackBar(
            content: const Text('notice'),
            showCloseIcon: true,
            action: SnackBarAction(label: 'Act', onPressed: () => actions++),
          ),
        );
        if (sheet) {
          showModalBottomSheet<void>(
            context: page,
            builder: (_) => const SizedBox(height: 200, child: Text('sheet')),
          );
        } else {
          showDialog<void>(
            context: page,
            builder: (_) => const AlertDialog(content: Text('dialog')),
          );
        }
        await tester.pumpAndSettle();
        tester.view.viewInsets = const FakeViewPadding(bottom: 264);
        await tester.pumpAndSettle();
        final navigator = tester.element(find.byType(Navigator));
        expect(MediaQuery.viewInsetsOf(navigator).bottom, 264);
        // The inner page Scaffold must resize for the keyboard exactly once.
        expect(tester.getSize(find.byType(Scaffold).last).height, 640);
        expect(tester.getSize(find.byType(Navigator)).height, 640);
        notify();
        await tester.pumpAndSettle();
        expect(readVisibility.overlays, 1);
        expect(find.text('notice'), findsOneWidget);
        expect(
          tester.getBottomLeft(find.byType(SnackBar)).dy,
          lessThanOrEqualTo(376),
        );
        await tester.tap(find.text('Act'));
        await tester.pumpAndSettle();
        expect(actions, 1);
        expect(readVisibility.overlays, 0);
        expect(find.text(sheet ? 'sheet' : 'dialog'), findsOneWidget);
        notify();
        await tester.pumpAndSettle();
        tester.view.resetViewInsets();
        await tester.pumpAndSettle();
        await tester.tap(find.byIcon(Icons.close));
        await tester.pumpAndSettle();
        expect(actions, 1);
        expect(readVisibility.overlays, 0);
        expect(find.byType(SnackBar), findsNothing);
        expect(find.text(sheet ? 'sheet' : 'dialog'), findsOneWidget);
        Navigator.of(page).pop();
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        sessions.dispose();
      },
    );
  }
}
