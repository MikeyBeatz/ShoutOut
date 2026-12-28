import 'dart:ui' show Tristate;

import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/main.dart';

import 'localization_layout_audit_test.dart' as fixture;

// Use the shipped themes, rather than a generated test-only colour scheme.
Widget app(
  WidgetBuilder scene,
  Locale locale,
  Brightness brightness,
  double scale,
) => Builder(
  builder: (context) {
    final locales =
        const ShoutOutView().build(context) as ValueListenableBuilder<Locale?>;
    final modes =
        locales.builder(context, locale, locales.child)
            as ValueListenableBuilder<ThemeMode>;
    final mode = brightness == Brightness.dark
        ? ThemeMode.dark
        : ThemeMode.light;
    final actual = modes.builder(context, mode, modes.child) as MaterialApp;
    return MaterialApp(
      theme: actual.theme,
      darkTheme: actual.darkTheme,
      themeMode: mode,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: appLocalizationDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(
          context,
        ).copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: Builder(builder: scene),
    );
  },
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
    await (FontLoader(
      'Urbanist',
    )..addFont(rootBundle.load('assets/fonts/Urbanist-Medium.ttf'))).load();
    await (FontLoader(
      'MaterialIcons',
    )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets(
    'phone profile grid grows for long labels after changing the language',
    (tester) async {
      addTearDown(tester.view.reset);
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(320, 568);
      final roles = Stream.value(AccountRole.administrator).asBroadcastStream();
      for (final scale in [1.0, 1.3, 2.0]) {
        for (final locale in AppLocalizations.supportedLocales) {
          await tester.pumpWidget(
            app(
              (_) => Scaffold(
                body: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: ProfileTileGrid(userId: 'fixture', roleStream: roles),
                ),
              ),
              locale,
              Brightness.light,
              scale,
            ),
          );
          await tester.pumpAndSettle();
          final tile = find.widgetWithIcon(
            ProfileActionTile,
            Icons.admin_panel_settings_outlined,
          );
          expect(tile, findsOneWidget);
          final context = tester.element(tile);
          expect(
            tester.widget<ProfileActionTile>(tile).title,
            tr(context, 'Moderace'),
          );
          await tester.ensureVisible(tile);
          await tester.pumpAndSettle();
          expect(tile.hitTestable(), findsOneWidget);
          final tiles = find.byType(ProfileActionTile);
          final firstRow = tiles.evaluate().where(
            (e) =>
                tester.getTopLeft(find.byWidget(e.widget)).dy ==
                tester.getTopLeft(tiles.first).dy,
          );
          expect(firstRow.length, scale > 1.3 ? 2 : 3);
          expect(
            tester.takeException(),
            isNull,
            reason: '${locale.languageCode}/$scale',
          );
        }
      }
    },
  );

  testWidgets(
    'phone controls keep 48px targets in ten languages and both themes',
    (tester) async {
      final semantics = tester.ensureSemantics();
      addTearDown(tester.view.reset);
      tester.view.devicePixelRatio = 1;
      try {
        for (final width in [320.0, 390.0]) {
          tester.view.physicalSize = Size(width, 844);
          for (final scale in [1.0, 2.0]) {
            for (final locale in AppLocalizations.supportedLocales) {
              for (final brightness in Brightness.values) {
                for (final scene in ['feed-empty', 'card', 'private-reply']) {
                  final reason =
                      '$scene/${locale.languageCode}/${brightness.name}/$width/$scale';
                  await tester.pumpWidget(
                    app(fixture.scenes[scene]!, locale, brightness, scale),
                  );
                  await tester.pumpAndSettle();
                  expect(tester.takeException(), isNull, reason: reason);
                  expect(
                    await androidTapTargetGuideline.evaluate(tester),
                    isNotNull,
                  );
                  final result = await androidTapTargetGuideline.evaluate(
                    tester,
                  );
                  expect(
                    result.passed,
                    isTrue,
                    reason: '$reason: ${result.reason}',
                  );
                  await tester.pumpWidget(const SizedBox());
                }
              }
            }
          }
        }
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'reaction announces action, count, selection and uncertain result',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        for (final locale in AppLocalizations.supportedLocales) {
          late BuildContext context;
          await tester.pumpWidget(
            app(
              (c) {
                context = c;
                return Scaffold(
                  body: ReactionButton(
                    icon: Icons.thumb_up_outlined,
                    label: tr(c, 'Líbí se mi'),
                    value: 12,
                    selected: true,
                    pending: true,
                    uncertain: true,
                    onPressed: null,
                  ),
                );
              },
              locale,
              Brightness.light,
              1,
            ),
          );
          await tester.pump();
          final data = tester
              .getSemantics(find.byType(ReactionButton))
              .getSemanticsData();
          expect(data.label, tr(context, 'Líbí se mi'));
          expect(data.value, '12, ${tr(context, 'Čeká na potvrzení')}');
          expect(data.flagsCollection.isButton, isTrue);
          expect(data.flagsCollection.isSelected, Tristate.isTrue);
          expect(data.flagsCollection.isEnabled, Tristate.isFalse);
          if (locale.languageCode != 'cs') {
            expect(data.label, isNot('Líbí se mi'));
          }
        }
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'reaction supports Tab, Enter and Space without duplicate actions',
    (tester) async {
      var actions = 0;
      await tester.pumpWidget(
        app(
          (c) => Scaffold(
            body: ReactionButton(
              icon: Icons.thumb_up_outlined,
              label: tr(c, 'Líbí se mi'),
              value: 0,
              onPressed: () => actions++,
            ),
          ),
          const Locale('cs'),
          Brightness.light,
          1,
        ),
      );
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump();
      expect(actions, 1);
      await tester.sendKeyEvent(LogicalKeyboardKey.space);
      await tester.pump();
      expect(actions, 2);
    },
  );

  testWidgets('feed filter opens with the keyboard and announces its purpose', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    try {
      await tester.pumpWidget(
        app(
          fixture.scenes['feed-empty']!,
          const Locale('cs'),
          Brightness.light,
          1,
        ),
      );
      await tester.pumpAndSettle();
      final filter = find.byType(DropdownButton<FeedOrder>);
      expect(
        tester.getSemantics(filter).getSemanticsData().label,
        contains('Řazení'),
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(
        Navigator.of(tester.element(find.byType(FeedPage))).canPop(),
        isTrue,
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(
        Navigator.of(tester.element(find.byType(FeedPage))).canPop(),
        isFalse,
      );
    } finally {
      semantics.dispose();
    }
  });

  testWidgets('shipped secondary text and profile metadata meet 4.5:1', (
    tester,
  ) async {
    for (final brightness in Brightness.values) {
      await tester.pumpWidget(
        app(fixture.scenes['profile-user']!, const Locale('cs'), brightness, 1),
      );
      await tester.pumpAndSettle();
      final colors = Theme.of(
        tester.element(find.byType(Scaffold)),
      ).colorScheme;
      double contrast(Color a, Color b) {
        final x = a.computeLuminance(), y = b.computeLuminance();
        return x > y ? (x + .05) / (y + .05) : (y + .05) / (x + .05);
      }

      expect(
        contrast(colors.onSurfaceVariant, colors.surface),
        greaterThanOrEqualTo(4.5),
      );
      final metadata = find.text('Datum založení profilu není dostupné');
      final foreground = tester.widget<Text>(metadata).style!.color!;
      final header = find
          .ancestor(
            of: metadata,
            matching: find.byWidgetPredicate(
              (w) =>
                  w is DecoratedBox &&
                  w.decoration is BoxDecoration &&
                  (w.decoration as BoxDecoration).gradient is LinearGradient,
            ),
          )
          .first;
      final gradient =
          (tester.widget<DecoratedBox>(header).decoration as BoxDecoration)
                  .gradient!
              as LinearGradient;
      final bounds = tester.getRect(header),
          textBounds = tester.getRect(metadata);
      for (final y in [textBounds.top, textBounds.bottom]) {
        final fraction = ((y - bounds.top) / bounds.height).clamp(0.0, 1.0);
        final stops = gradient.stops!;
        final segment = fraction <= stops[1] ? 0 : 1;
        final background = Color.lerp(
          gradient.colors[segment],
          gradient.colors[segment + 1],
          (fraction - stops[segment]) / (stops[segment + 1] - stops[segment]),
        )!;
        expect(
          contrast(Color.alphaBlend(foreground, background), background),
          greaterThanOrEqualTo(4.5),
        );
      }
    }
  });
}
