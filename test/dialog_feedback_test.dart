import 'dart:io';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_gate.dart' show ContentRestrictionBanner;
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

Widget _shippedPage(
  ThemeMode mode, {
  Widget home = const Scaffold(body: Text('page')),
  Locale locale = const Locale('cs'),
}) => Builder(
  builder: (context) {
    final locales =
        const ShoutOutView().build(context) as ValueListenableBuilder<Locale?>;
    final themes =
        locales.builder(context, locale, locales.child)
            as ValueListenableBuilder<ThemeMode>;
    final actual = themes.builder(context, mode, themes.child) as MaterialApp;
    return MaterialApp(
      theme: actual.theme,
      darkTheme: actual.darkTheme,
      themeMode: mode,
      builder: actual.builder,
      locale: locale,
      supportedLocales: actual.supportedLocales,
      localizationsDelegates: actual.localizationsDelegates,
      home: home,
    );
  },
);

Color _renderedColor(WidgetTester tester, Finder text) {
  final rich = find.descendant(of: text, matching: find.byType(RichText));
  return tester.widget<RichText>(rich).text.style!.color!;
}

double _contrast(Color a, Color b) {
  final first = a.computeLuminance() + .05;
  final second = b.computeLuminance() + .05;
  return first > second ? first / second : second / first;
}

Widget _restrictedPage(
  ThemeMode mode,
  Locale locale,
  String reason, {
  double scale = 1,
}) => _shippedPage(
  mode,
  locale: locale,
  home: Builder(
    builder: (context) => MediaQuery(
      data: MediaQuery.of(
        context,
      ).copyWith(textScaler: TextScaler.linear(scale)),
      child: Column(
        children: [
          ContentRestrictionBanner(
            expiry: DateTime(2026, 12, 31),
            reason: reason,
          ),
          const Expanded(
            child: Scaffold(body: Center(child: Text('feed'))),
          ),
        ],
      ),
    ),
  ),
);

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

  testWidgets('a long restriction reason scrolls without hiding the feed', (
    tester,
  ) async {
    _phone(tester);
    tester.view.physicalSize = const Size(320, 568);
    final reason = 'test ' * 99 + 'final';
    final messages = <String>{};
    for (final mode in [ThemeMode.light, ThemeMode.dark]) {
      for (final locale in AppLocalizations.supportedLocales) {
        await tester.pumpWidget(
          _restrictedPage(mode, locale, reason, scale: 2),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull, reason: locale.languageCode);
        final message = tester.widget<Text>(find.textContaining('final')).data!;
        expect(message, contains(reason));
        expect(message, isNot(contains('{value')));
        final date = MaterialLocalizations.of(
          tester.element(find.byType(ContentRestrictionBanner)),
        ).formatMediumDate(DateTime(2026, 12, 31));
        expect(message, contains(date));
        messages.add(message.replaceFirst(date, '').split(reason).first);
        expect(find.text('feed').hitTestable(), findsOneWidget);
        final scroll = find.descendant(
          of: find.byType(ContentRestrictionBanner),
          matching: find.byType(Scrollable),
        );
        final position = tester.state<ScrollableState>(scroll).position;
        expect(position.maxScrollExtent, greaterThan(0));
        position.jumpTo(position.maxScrollExtent);
        await tester.pumpAndSettle();
        expect(
          tester.getBottomLeft(find.textContaining('final')).dy,
          lessThanOrEqualTo(tester.getBottomLeft(scroll).dy),
        );
      }
    }
    expect(messages, hasLength(AppLocalizations.supportedLocales.length));
    await tester.pumpWidget(_shippedPage(ThemeMode.light));
    await tester.pumpAndSettle();
    expect(find.byType(ContentRestrictionBanner), findsNothing);
    expect(find.text('page'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets(
      'restriction banner contrasts with its actual surface ($brightness)',
      (tester) async {
        _phone(tester);
        final mode = brightness == Brightness.dark
            ? ThemeMode.dark
            : ThemeMode.light;
        await tester.pumpWidget(
          _restrictedPage(mode, const Locale('cs'), 'Test reason'),
        );
        await tester.pumpAndSettle();
        final banner = find.byType(ContentRestrictionBanner);
        final context = tester.element(banner);
        final colors = Theme.of(context).colorScheme;
        expect(colors.brightness, brightness);
        final material = find.descendant(
          of: banner,
          matching: find.byType(Material),
        );
        final background = tester.widget<Material>(material).color!;
        final message = find.textContaining('Test reason');
        final rendered = tester
            .widget<RichText>(
              find.descendant(of: message, matching: find.byType(RichText)),
            )
            .text
            .style!;
        expect(
          _contrast(rendered.color!, background),
          greaterThanOrEqualTo(4.5),
        );
        expect(rendered.color, colors.onSurface);
        expect(
          rendered.fontWeight!.value,
          greaterThanOrEqualTo(FontWeight.w600.value),
        );
        final icon = tester.widget<Icon>(find.byIcon(Icons.edit_off_outlined));
        expect(icon.color, colors.error);
        expect(_contrast(icon.color!, background), greaterThanOrEqualTo(3));
        expect(
          tester.widget<Text>(message).data,
          contains(
            MaterialLocalizations.of(
              context,
            ).formatMediumDate(DateTime(2026, 12, 31)),
          ),
        );
        expect(tester.takeException(), isNull);
      },
    );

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
        expect(_renderedColor(tester, banner), colors.onPrimaryContainer);
        expect(_renderedColor(tester, banner), isNot(colors.error));
        expect(
          tester
              .element(banner)
              .findAncestorWidgetOfExactType<Material>()!
              .color,
          colors.primaryContainer,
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

  testWidgets('ten identical notices share the first timeout without a queue', (
    tester,
  ) async {
    await tester.pumpWidget(_shippedPage(ThemeMode.light));
    await tester.pumpAndSettle();
    final messenger = ScaffoldMessenger.of(tester.element(find.text('page')));
    final closed = <SnackBarClosedReason>[];
    void notify(String message) {
      messenger
          .showSnackBar(
            SnackBar(
              content: Text(message),
              duration: const Duration(seconds: 2),
            ),
          )
          .closed
          .then(closed.add);
    }

    for (var i = 0; i < 5; i++) {
      notify('Unavailable');
    }
    await tester.pumpAndSettle();
    await tester.pump(const Duration(milliseconds: 1500));
    for (var i = 0; i < 5; i++) {
      notify('Unavailable');
    }
    await tester.pump();
    expect(find.text('Unavailable'), findsOneWidget);
    expect(closed, isEmpty);
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pumpAndSettle();
    expect(find.byType(SnackBar), findsNothing);
    expect(closed, List.filled(10, SnackBarClosedReason.timeout));
  });

  testWidgets('a visible notice follows the shipped light and dark palettes', (
    tester,
  ) async {
    await tester.pumpWidget(_shippedPage(ThemeMode.light));
    await tester.pumpAndSettle();
    final page = find.text('page');
    final messenger = ScaffoldMessenger.of(tester.element(page));
    messenger.showSnackBar(
      SnackBar(
        content: const Text('Connection failed'),
        action: SnackBarAction(label: 'Retry', onPressed: () {}),
        showCloseIcon: true,
      ),
    );
    await tester.pumpAndSettle();
    void checkPalette(Brightness brightness) {
      final colors = Theme.of(tester.element(page)).colorScheme;
      expect(colors.brightness, brightness);
      final notice = find.text('Connection failed');
      expect(
        tester.element(notice).findAncestorWidgetOfExactType<Material>()!.color,
        colors.primaryContainer,
      );
      expect(_renderedColor(tester, notice), colors.onPrimaryContainer);
      expect(
        _renderedColor(tester, find.text('Retry')),
        colors.onPrimaryContainer,
      );
      expect(
        tester
            .widget<IconButton>(find.widgetWithIcon(IconButton, Icons.close))
            .color,
        colors.onPrimaryContainer,
      );
    }

    checkPalette(Brightness.light);
    await tester.pumpWidget(_shippedPage(ThemeMode.dark));
    await tester.pumpAndSettle();
    checkPalette(Brightness.dark);
    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle();
    expect(find.byType(SnackBar), findsNothing);
  });

  testWidgets(
    'rapid replacements complete all controllers and release read tracking',
    (tester) async {
      final sessions = ReadSessions()..configure('dev');
      addTearDown(sessions.dispose);
      await tester.pumpWidget(_app(const Text('page'), sessions: sessions));
      await tester.pumpAndSettle();
      final messenger = ScaffoldMessenger.of(tester.element(find.text('page')));
      final closed = <int>[];
      void notify(int id, String message) {
        messenger
            .showSnackBar(SnackBar(content: Text(message)))
            .closed
            .then((_) => closed.add(id));
      }

      notify(1, 'A');
      notify(2, 'B');
      notify(3, 'A');
      await tester.pumpAndSettle();
      expect(closed, [1, 2]);
      expect(find.text('A'), findsOneWidget);
      expect(find.text('B'), findsNothing);
      expect(readVisibility.overlays, 1);
      // Old closed callbacks must not clear the latest 'A' or its timer.
      notify(4, 'A');
      await tester.pump();
      expect(closed, [1, 2]);
      expect(readVisibility.overlays, 1);
      notify(5, 'C');
      await tester.pump();
      expect(find.text('C'), findsOneWidget);
      expect(closed, [1, 2, 3, 4]);
      expect(readVisibility.overlays, 1);
      notify(6, 'D');
      await tester.pumpAndSettle();
      expect(find.byType(SnackBar), findsOneWidget);
      expect(find.text('D'), findsOneWidget);
      expect(closed, [1, 2, 3, 4, 5]);
      expect(readVisibility.overlays, 1);
      messenger.removeCurrentSnackBar();
      notify(7, 'D');
      await tester.pumpAndSettle();
      expect(find.text('D'), findsOneWidget);
      expect(closed, [1, 2, 3, 4, 5, 6]);
      expect(readVisibility.overlays, 1);
      messenger.hideCurrentSnackBar();
      await tester.pumpAndSettle();
      expect(closed, [1, 2, 3, 4, 5, 6, 7]);
      expect(readVisibility.overlays, 0);
      expect(find.byType(SnackBar), findsNothing);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('only the most recent action runs when both labels match', (
    tester,
  ) async {
    await tester.pumpWidget(_shippedPage(ThemeMode.light));
    await tester.pumpAndSettle();
    final messenger = ScaffoldMessenger.of(tester.element(find.text('page')));
    final calls = <int>[];
    void offer(int id) => messenger.showSnackBar(
      SnackBar(
        content: const Text('Save failed'),
        action: SnackBarAction(label: 'Retry', onPressed: () => calls.add(id)),
        showCloseIcon: true,
      ),
    );

    offer(1);
    await tester.pumpAndSettle();
    offer(2);
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 6));
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(calls, [2]);
    expect(find.byType(SnackBar), findsNothing);
  });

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
