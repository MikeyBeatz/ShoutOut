import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/staff_navigation.dart';
import 'package:shoutout/technical_log_page.dart';

const _time = 1798500000000;
const _days = 60 * Duration.millisecondsPerDay;
const _cursor = 'OpaqueContinuation_0123456789012345678901234567890123456789';
Map<String, dynamic> _row({
  int age = 100,
  int? remaining,
  String code = 'unavailable',
}) => {
  'createdAtMs': _time - age,
  'expiresAtMs': _time + (remaining ?? _days - age),
  'action': 'publish_shout',
  'code': code,
};
Map<String, dynamic> _page({List<Object>? rows, String? cursor}) => {
  'serverNowMs': _time,
  'rows': rows ?? [_row()],
  'nextCursor': cursor,
};

class _Fixture {
  final actor = ValueNotifier<String?>('staff');
  final requests = <Map<String, dynamic>>[];
  Future<Object?> Function() getPage = () async => _page();
  Widget logs() => TechnicalLogPage(
    currentUserId: () => actor.value,
    sessionChanges: actor,
    send: (data) {
      requests.add(data);
      return getPage();
    },
  );
  Widget app({
    AccountRole? role,
    bool enabled = true,
    Locale locale = const Locale('cs'),
  }) => MaterialApp(
    locale: locale,
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: appLocalizationDelegates,
    home: role == null
        ? Scaffold(body: logs())
        : StaffNavigation(
            role: role,
            archiveEnabled: true,
            technicalLogsEnabled: enabled,
            pageBuilder: (section, open) =>
                section == StaffSection.technicalLogs
                ? logs()
                : Text(section.name),
          ),
  );
}

void _size(WidgetTester tester, Size size) {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  addTearDown(tester.view.reset);
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'no log prefetch or audit on other sections, inactive build or roles 1–4',
    (tester) async {
      _size(tester, const Size(1200, 900));
      final f = _Fixture();
      final icon = find.byIcon(StaffSection.technicalLogs.icon);
      for (final role in AccountRole.values) {
        await tester.pumpWidget(f.app(role: role, enabled: role.level < 5));
        await tester.pumpAndSettle();
        expect(icon, findsNothing);
      }
      for (final role in [AccountRole.administrator, AccountRole.owner]) {
        await tester.pumpWidget(f.app(role: role));
        await tester.pumpAndSettle();
        final before = f.requests.length;
        await _tap(tester, find.byIcon(StaffSection.shouts.icon));
        expect(f.requests, hasLength(before));
        await _tap(tester, icon);
        expect(f.requests, hasLength(before + 1));
        expect(find.textContaining('publish_shout'), findsOneWidget);
        await _tap(tester, find.byIcon(StaffSection.reports.icon));
        expect(
          find.byType(TechnicalLogPage, skipOffstage: false),
          findsNothing,
        );
        await _tap(tester, icon);
        expect(
          f.requests.last['requestId'],
          isNot(f.requests[before]['requestId']),
        );
        await tester.pumpWidget(f.app(role: AccountRole.moderator));
        await tester.pumpAndSettle();
        expect(icon, findsNothing);
        expect(
          find.textContaining('publish_shout', skipOffstage: false),
          findsNothing,
        );
      }
      expect(f.requests, hasLength(4));
    },
  );

  testWidgets(
    'same opening on retry and next page, filter local, manual refresh opens once',
    (tester) async {
      final f = _Fixture();
      f.getPage = () async => throw StateError('sensitive raw data');
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      expect(find.textContaining('sensitive'), findsNothing);
      expect(
        f.requests.single.keys,
        unorderedEquals(['expectedUserId', 'requestId']),
      );
      expect(f.requests.single['expectedUserId'], 'staff');
      final id = f.requests.single['requestId'];
      expect(id, matches(RegExp(r'^[a-f0-9]{32}$')));
      f.getPage = () async => _page(cursor: _cursor);
      await _tap(tester, find.byType(FilledButton));
      expect(f.requests.last, f.requests.first);
      f.getPage = () async => _page(rows: [_row(age: 120, code: 'internal')]);
      await _tap(tester, find.byType(OutlinedButton));
      expect(f.requests.last, {...f.requests.first, 'cursor': _cursor});
      expect(find.textContaining('publish_shout'), findsNWidgets(2));
      await tester.enterText(find.byType(TextField), 'INTERNAL');
      await tester.pumpAndSettle();
      expect(find.textContaining('publish_shout'), findsOneWidget);
      expect(find.textContaining('unavailable'), findsNothing);
      await _tap(tester, find.byIcon(Icons.clear));
      expect(find.textContaining('publish_shout'), findsNWidgets(2));
      expect(f.requests, hasLength(3));
      final next = Completer<Object?>();
      f.getPage = () => next.future;
      await tester.tap(find.byIcon(Icons.refresh));
      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pump();
      expect(f.requests, hasLength(4));
      expect(f.requests.last['requestId'], isNot(id));
      expect(f.requests.last.containsKey('cursor'), isFalse);
      expect(find.textContaining('publish_shout'), findsNothing);
      next.complete(_page());
      await tester.pumpAndSettle();
    },
  );

  testWidgets(
    'session change then return before next frame invalidates even a late reply',
    (tester) async {
      final f = _Fixture();
      f.getPage = () async => _page(cursor: _cursor);
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      final later = Completer<Object?>();
      f.getPage = () => later.future;
      await tester.tap(find.byType(OutlinedButton));
      await tester.pump();
      expect(f.requests, hasLength(2));
      f.actor.value = 'other';
      f.actor.value = 'staff';
      later.complete(_page());
      await tester.pumpAndSettle();
      expect(find.textContaining('publish_shout'), findsNothing);
      expect(find.byType(TextField), findsNothing);
      expect(f.requests, hasLength(2));
    },
  );

  testWidgets(
    'empty filtered server page continues, failed continuation clears all rows',
    (tester) async {
      final f = _Fixture();
      f.getPage = () async => _page(rows: [], cursor: _cursor);
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      f.getPage = () async => _page(cursor: _cursor);
      await _tap(tester, find.byType(OutlinedButton));
      expect(find.textContaining('publish_shout'), findsOneWidget);
      f.getPage = () async => throw StateError('role lost');
      await _tap(tester, find.byType(OutlinedButton));
      expect(find.textContaining('publish_shout'), findsNothing);
      expect(find.byType(FilledButton), findsOneWidget);
      expect(f.requests, hasLength(3));
    },
  );

  testWidgets(
    'expiry uses earlier of stored expiry and age even out of order',
    (tester) async {
      final f = _Fixture();
      f.getPage = () async => _page(
        rows: [
          _row(age: _days - 30000, remaining: 5000),
          _row(age: _days - 12000, code: 'internal'),
        ],
      );
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      expect(find.textContaining('publish_shout'), findsNWidgets(2));
      await tester.pump(const Duration(seconds: 6));
      expect(find.textContaining('publish_shout'), findsOneWidget);
      expect(find.textContaining('internal'), findsOneWidget);
      await tester.pump(const Duration(seconds: 7));
      expect(find.textContaining('publish_shout'), findsNothing);
      expect(f.requests, hasLength(1));
    },
  );

  testWidgets(
    'background discards contents, disposed view cannot receive a response',
    (tester) async {
      final f = _Fixture();
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      expect(find.textContaining('publish_shout'), findsOneWidget);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.textContaining('publish_shout'), findsNothing);
      expect(f.requests, hasLength(1));
      final next = Completer<Object?>();
      f.getPage = () => next.future;
      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pumpWidget(const SizedBox());
      next.complete(_page());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('late log reply cannot appear during the exit animation', (
    tester,
  ) async {
    final f = _Fixture();
    final next = Completer<Object?>();
    f.getPage = () => next.future;
    await tester.pumpWidget(const MaterialApp(home: Scaffold()));
    final nav = tester.state<NavigatorState>(find.byType(Navigator));
    unawaited(
      nav.push<void>(
        MaterialPageRoute(builder: (context) => Scaffold(body: f.logs())),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(f.requests, hasLength(1));
    nav.pop();
    next.complete(_page());
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byType(TechnicalLogPage, skipOffstage: false), findsOneWidget);
    expect(
      find.textContaining('publish_shout', skipOffstage: false),
      findsNothing,
    );
    await tester.pumpAndSettle();
  });

  testWidgets(
    'already loaded logs leave the view as soon as the route closes',
    (tester) async {
      final f = _Fixture();
      await tester.pumpWidget(const MaterialApp(home: Scaffold()));
      final nav = tester.state<NavigatorState>(find.byType(Navigator));
      unawaited(
        nav.push<void>(
          MaterialPageRoute(builder: (context) => Scaffold(body: f.logs())),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('publish_shout'), findsOneWidget);
      nav.pop();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(
        find.byType(TechnicalLogPage, skipOffstage: false),
        findsOneWidget,
      );
      expect(
        find.textContaining('publish_shout', skipOffstage: false),
        findsNothing,
      );
      await tester.pumpAndSettle();
    },
  );

  testWidgets('unsafe or malformed response is never rendered in part', (
    tester,
  ) async {
    final f = _Fixture();
    for (final response in [
      _page(
        rows: [
          _row(),
          {..._row(), 'message': 'sensitive'},
        ],
      ),
      _page(rows: [_row(code: 'sensitive')]),
      _page(
        rows: [
          {..._row(), 'action': 'sensitive'},
        ],
      ),
      _page(rows: [_row(age: _days)]),
      _page(rows: [_row(remaining: 0)]),
      _page(rows: [_row(age: -100)]),
      _page(rows: [_row(), _row(age: 50)]),
      _page(rows: List.filled(26, _row())),
      _page(cursor: 'sensitive'),
      {..._page(), 'userId': 'sensitive'},
    ]) {
      f.getPage = () async => response;
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      expect(find.textContaining('sensitive'), findsNothing);
      expect(find.textContaining('publish_shout'), findsNothing);
      expect(find.byType(FilledButton), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('ten locales fit narrow layout with large text', (tester) async {
    _size(tester, const Size(320, 620));
    tester.platformDispatcher.textScaleFactorTestValue = 1.6;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final f = _Fixture();
    f.getPage = () async => _page(
      rows: [_row(code: 'location-permissionDeniedForever')],
      cursor: _cursor,
    );
    for (final locale in AppLocalizations.supportedLocales) {
      await tester.pumpWidget(f.app(locale: locale));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.byType(OutlinedButton),
        150,
        scrollable: find.byType(Scrollable).first,
        maxScrolls: 6,
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: locale.toString());
    }
  });
}
