import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_entry.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/loading_logo.dart';

void main() {
  testWidgets(
    'content loading scales down and never announces an account check',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Center(
            child: SizedBox(width: 200, height: 48, child: ContentLoading()),
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 10));
      final fitted = find.descendant(
        of: find.byType(ContentLoading),
        matching: find.byType(FittedBox),
      );
      expect(tester.getSize(fitted), const Size.square(48));
      expect(find.bySemanticsLabel('Loading…'), findsOneWidget);
      expect(find.byType(Text), findsNothing);
      expect(find.byType(TextButton), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets('successive account checks keep the logo in motion', (
    tester,
  ) async {
    Widget view(String check) =>
        MaterialApp(home: AccountLoadingPage(key: ValueKey(check)));
    final ring = find.descendant(
      of: find.byType(LoadingLogo),
      matching: find.byType(RotationTransition),
    );
    double phase() => tester.widget<RotationTransition>(ring).turns.value;

    await tester.pumpWidget(view('profile'));
    await tester.pump(const Duration(milliseconds: 650));
    final previous = phase();
    expect(previous, isNonZero);
    await tester.pumpWidget(view('role'));
    expect(phase(), closeTo(previous, 0.0001));
    await tester.pump(const Duration(milliseconds: 260));
    expect(phase(), closeTo((previous + 0.1) % 1, 0.0001));
    expect(find.byType(TextButton), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('the mark moves and reduced motion stops both animations', (
    tester,
  ) async {
    Widget view(bool reduce) => MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(disableAnimations: reduce),
        child: const AccountLoadingPage(),
      ),
    );
    final ring = find.descendant(
      of: find.byType(LoadingLogo),
      matching: find.byType(RotationTransition),
    );
    final mark = find
        .ancestor(of: find.byType(Image), matching: find.byType(Transform))
        .first;
    double phase() => tester.widget<RotationTransition>(ring).turns.value;
    double angle() => tester.widget<Transform>(mark).transform.entry(1, 0);

    await tester.pumpWidget(view(false));
    final initial = phase();
    final start = angle();
    await tester.pump(const Duration(milliseconds: 650));
    expect(phase(), isNot(initial));
    expect(angle(), isNot(start));
    await tester.pumpWidget(view(true));
    await tester.pumpAndSettle();
    expect(phase(), 0);
    expect(angle(), 0);
    await tester.pump(const Duration(seconds: 1));
    expect(phase(), 0);
    expect(tester.binding.hasScheduledFrame, isFalse);
    await tester.pumpWidget(view(false));
    await tester.pump(const Duration(milliseconds: 200));
    expect(phase(), isNonZero);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 10));
    expect(tester.takeException(), isNull);
  });

  for (final brightness in Brightness.values) {
    testWidgets('mobile loading and status in every language, $brightness', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 420);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final messages = <String>{};
      for (final locale in AppLocalizations.supportedLocales) {
        await tester.pumpWidget(
          MaterialApp(
            locale: locale,
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: appLocalizationDelegates,
            theme: ThemeData(brightness: brightness),
            home: MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(2)),
              child: AccountLoadingPage(key: ValueKey(locale)),
            ),
          ),
        );
        await tester.pump();
        await tester.pump();
        final logo = find.byType(LoadingLogo);
        final context = tester.element(logo);
        final loading = tr(context, 'Načítání…');
        final checking = tr(context, 'Ověřujeme účet…');
        messages.add(checking);
        final position = tester.getCenter(logo);
        expect(find.bySemanticsLabel(loading), findsOneWidget);
        expect(find.byType(TextButton), findsNothing);
        expect(find.text(checking).hitTestable(), findsNothing);
        await tester.pump(const Duration(seconds: 3));
        expect(find.bySemanticsLabel(checking), findsOneWidget);
        expect(find.text(checking).hitTestable(), findsOneWidget);
        expect(tester.getCenter(logo), position);
        expect(find.byType(TextButton), findsNothing);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      }
      expect(messages, hasLength(10));
    });
  }
}
