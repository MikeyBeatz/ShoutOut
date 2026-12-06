import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_distance.dart';
import 'package:shoutout/feed_distance_setting.dart';
import 'package:shoutout/geography.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart';

void main() {
  test('legacy defaults and allowed integer distances', () {
    expect(feedMaximumDistance(null), 50);
    for (final km in feedDistanceOptions) {
      expect(feedMaximumDistance(km), km);
    }
    for (final invalid in [0, -1, 2, 51, 3.5, '5', true, {}, []]) {
      expect(feedMaximumDistance(invalid), 50);
    }
    expect(promotionMaximumDistance(50), 20);
    expect(promotionMaximumDistance(3), 3);
  });
  test(
    'promotion route filter is conservative at cell, radius, polar and date-line boundaries',
    () {
      for (final lat in [-89.99, -50.0, 0.0, 50.53, 89.99]) {
        for (final lon in [-179.999, 14.13, 179.999]) {
          for (final precision in [1, 5, 7, 9, 12]) {
            expect(
              promotionCellMayIntersect(
                encodeGeohash(lat, lon, precision: precision),
                lat,
                lon,
                1,
              ),
              isTrue,
            );
          }
        }
      }
      expect(
        promotionCellMayIntersect(encodeGeohash(50.53, 14.13), 50.53, 14.13, 1),
        isTrue,
      );
      expect(
        promotionCellMayIntersect(encodeGeohash(50.63, 14.13), 50.53, 14.13, 1),
        isFalse,
      );
      expect(
        promotionCellMayIntersect(
          encodeGeohash(50.63, 14.13),
          50.53,
          14.13,
          20,
        ),
        isTrue,
      );
      expect(promotionCellMayIntersect('invalid!', 50.53, 14.13, 50), isFalse);
      expect(promotionCellMayIntersect('', 50.53, 14.13, 50), isFalse);
      expect(
        promotionCellMayIntersect(encodeGeohash(0, -179.999), 0, 179.999, 1),
        isTrue,
      );
    },
  );
  testWidgets(
    'confirmed profile retires old requests and preserves no cached account limit',
    (tester) async {
      final starts = <int>[], disposals = <int>[], tabs = <int>[];
      final choices = <FeedDistanceViewChoice?>[];
      ValueChanged<int>? oldRemember;
      var session = 0;
      Widget view(String uid, int maximum, bool confirmed) => MaterialApp(
        home: FeedDistanceBoundary(
          userId: uid,
          maximumKm: maximum,
          confirmed: confirmed,
          child: _SessionProbe(
            onStart: (c) {
              tabs.add(FeedDistanceScope.tab(c));
              choices.add(FeedDistanceScope.choice(c));
              if (FeedDistanceScope.isReady(c)) {
                starts.add(FeedDistanceScope.read(c));
                if (FeedDistanceScope.read(c) == 5) {
                  FeedDistanceScope.rememberTab(c, 3);
                  FeedDistanceScope.rememberChoice(
                    c,
                    const FeedDistanceViewChoice('popular', 'Dotaz'),
                  );
                  oldRemember = c
                      .getInheritedWidgetOfExactType<FeedDistanceScope>()!
                      .onTabChanged;
                }
              }
              return session++;
            },
            onDispose: disposals.add,
          ),
        ),
      );
      await tester.pumpWidget(
        view('A', 50, false),
      ); // Old cached default must not load a feed.
      expect(starts, isEmpty);
      await tester.pumpWidget(view('A', 5, true));
      expect(starts, [5]);
      await tester.pumpWidget(view('A', 1, false)); // Unconfirmed local write.
      expect(starts, [5]);
      await tester.pumpWidget(view('A', 1, true));
      expect(starts, [5, 1]);
      expect(disposals, [0, 1]);
      await tester.pumpWidget(view('B', 1, false));
      oldRemember!(2);
      expect(starts, [5, 1]);
      await tester.pumpWidget(view('B', 50, true));
      expect(starts, [5, 1, 50]);
      expect(tabs, [0, 0, 3, 0, 0]);
      expect(choices[2]?.category, 'Dotaz');
      expect(choices[2]?.order, 'popular');
      expect(choices.last, isNull);
      await tester.pumpWidget(
        view('B', 50, true),
      ); // Ordinary profile events do not restart sessions.
      expect(starts, [5, 1, 50]);
    },
  );
  testWidgets(
    'Home seeds the first range from the authenticated scope and has no range control',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: FeedDistanceScope(maximumKm: 3, child: ShoutOutHome()),
        ),
      );
      await tester.pump();
      final page = tester.widget<FeedPage>(find.byType(FeedPage));
      expect(page.filters.radius, 3);
      expect(find.byType(DropdownButton<double>), findsNothing);
      expect(find.byType(DropdownButton<FeedOrder>), findsOneWidget);
    },
  );
  testWidgets(
    'settings are readable in ten languages, both themes, large font and narrow phone',
    (tester) async {
      tester.view.physicalSize = const Size(320, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      for (final locale in AppLocalizations.supportedLocales) {
        for (final brightness in Brightness.values) {
          await tester.pumpWidget(
            MaterialApp(
              locale: locale,
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: appLocalizationDelegates,
              theme: ThemeData(brightness: brightness),
              builder: (c, ch) => MediaQuery(
                data: MediaQuery.of(
                  c,
                ).copyWith(textScaler: TextScaler.linear(2)),
                child: ch!,
              ),
              home: Scaffold(
                body: ListView(
                  children: [
                    FeedDistanceSetting(
                      userId: 'A',
                      watch: Stream.value(5),
                      currentUserId: () => 'A',
                      save: (_) async {},
                    ),
                  ],
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.text('5 km'), findsOneWidget);
          await tester.tap(find.byType(ListTile).first);
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.text('1 km'));
          await tester.tap(find.text('1 km'));
          await tester.pumpAndSettle();
          expect(
            tester.takeException(),
            isNull,
            reason: '${locale.languageCode}/${brightness.name}',
          );
        }
      }
    },
  );
  testWidgets(
    'save waits for server confirmation, failed/stale attempts do not change another account',
    (tester) async {
      final updates = StreamController<int>.broadcast();
      addTearDown(updates.close);
      final writes = <int>[], pending = Completer<void>();
      var uid = 'A';
      Widget view(String account) => MaterialApp(
        locale: const Locale('cs'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: appLocalizationDelegates,
        home: Scaffold(
          body: FeedDistanceSetting(
            userId: account,
            watch: updates.stream,
            currentUserId: () => uid,
            save: (v) {
              writes.add(v);
              return pending.future;
            },
          ),
        ),
      );
      await tester.pumpWidget(view('A'));
      await tester.pumpAndSettle();
      expect(updates.hasListener, isTrue);
      updates.add(5);
      await tester.pumpAndSettle();
      expect(find.text('5 km'), findsOneWidget);
      await tester.tap(find.byType(ListTile));
      await tester.pumpAndSettle();
      await tester.tap(find.text('1 km'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(writes, [1]);
      expect(find.text('5 km'), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      uid = 'B';
      await tester.pumpWidget(view('B'));
      await tester.pumpAndSettle();
      updates.add(3);
      await tester.pumpAndSettle();
      pending.completeError(StateError('old viewer'));
      await tester.pumpAndSettle();
      expect(find.text('3 km'), findsOneWidget);
      expect(find.byType(SnackBar), findsNothing);
      expect(writes, [1]);
      await tester.tap(find.byType(ListTile));
      await tester.pumpAndSettle();
      uid = 'C';
      await tester.tap(find.text('1 km'));
      await tester.pumpAndSettle();
      expect(writes, [1]);
    },
  );
}

class _SessionProbe extends StatefulWidget {
  const _SessionProbe({required this.onStart, required this.onDispose});
  final int Function(BuildContext) onStart;
  final void Function(int) onDispose;
  @override
  State<_SessionProbe> createState() => _SessionProbeState();
}

class _SessionProbeState extends State<_SessionProbe> {
  late int id;
  @override
  void initState() {
    super.initState();
    id = widget.onStart(context);
  }

  @override
  void dispose() {
    widget.onDispose(id);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => const SizedBox();
}
