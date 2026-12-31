import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/bug_report_inbox.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';

const _time = 1798500000000;
const _days = 60 * Duration.millisecondsPerDay;
const _cursor = {
  'id': 'case50',
  'createdAtSeconds': 1798499999,
  'createdAtNanoseconds': 123456789,
};
Map<String, dynamic> _row(int id, {int? remaining, bool image = false}) => {
  'id': 'case$id',
  'description': 'Synthetic report $id',
  'userId': 'writer$id',
  'createdAtMs': _time - id,
  'expiresAtMs': _time + (remaining ?? _days - id),
  'hasScreenshot': image,
};
Map<String, dynamic> _page(
  List<Object> rows, {
  Object? next,
  int time = _time,
}) => {'reports': rows, 'serverTimeMs': time, 'next': next};
Map<String, dynamic> _image({int? time, int? expires}) => {
  'imageBase64':
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNkAAAAAgAB48ENAAAAAElFTkSuQmCC',
  'serverTimeMs': time ?? _time,
  'expiresAtMs': expires ?? (_time + _days - 1),
};

class _Fixture {
  final actor = ValueNotifier<String?>('staff');
  final requests = <Map<String, dynamic>>[];
  Future<Object?> Function() getPage = () async =>
      _page([_row(1, image: true)]);
  Widget app({
    AccountRole role = AccountRole.administrator,
    Locale locale = const Locale('cs'),
  }) => MaterialApp(
    locale: locale,
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: appLocalizationDelegates,
    home: Scaffold(
      body: BugReportInbox(
        role: role,
        sessionChanges: actor,
        currentUserId: () => actor.value,
        send: (data) {
          requests.add(data);
          return getPage();
        },
      ),
    ),
  );
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a 51st report stays reachable on a narrow phone', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);
    final f = _Fixture();
    f.getPage = () async =>
        _page(List.generate(50, (i) => _row(i + 1)), next: _cursor);
    await tester.pumpWidget(f.app(locale: const Locale('fr')));
    await tester.pumpAndSettle();
    expect(find.text('Synthetic report 1'), findsOneWidget);
    final more = find.text('Charger la suite');
    await tester.scrollUntilVisible(more, 480);
    expect(f.requests, hasLength(1));
    f.getPage = () async => _page([_row(1001)]);
    await _tap(tester, more);
    await tester.scrollUntilVisible(find.text('Synthetic report 1001'), 100);
    expect(f.requests, hasLength(2));
    expect(f.requests.last['cursor'], _cursor);
    expect(find.text('Synthetic report 1001'), findsOneWidget);
    expect(more, findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'bad image data retries locally, revoked access clears everything',
    (tester) async {
      final f = _Fixture();
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Synthetic report 1'));
      f.getPage = () async => {..._image(), 'imageBase64': '!!!!'};
      await _tap(tester, find.text('Načíst obrázek'));
      expect(find.byType(Image), findsNothing);
      f.getPage = () async => throw FirebaseFunctionsException(
        code: 'permission-denied',
        message: 'sensitive raw data',
      );
      await _tap(tester, find.text('Zkusit načíst obrázek znovu'));
      expect(find.text('Synthetic report 1'), findsNothing);
      expect(find.textContaining('sensitive'), findsNothing);
      expect(find.text('Hlášení chyb se nepodařilo načíst.'), findsOneWidget);
    },
  );
  testWidgets(
    'reads server pages on demand, including an empty continuation, and refreshes without a cursor',
    (tester) async {
      final f = _Fixture();
      f.getPage = () async => _page([_row(1)], next: _cursor);
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      expect(f.requests.single, {'expectedUserId': 'staff'});
      expect(find.text('Synthetic report 1'), findsOneWidget);
      final next = {..._cursor, 'id': 'case75', 'createdAtSeconds': 1798499998};
      f.getPage = () async => _page([], next: next);
      await _tap(tester, find.text('Načíst další'));
      expect(f.requests.last, {'expectedUserId': 'staff', 'cursor': _cursor});
      expect(find.text('Žádná otevřená hlášení chyb.'), findsNothing);
      f.getPage = () async => _page([_row(2001)]);
      await _tap(tester, find.text('Načíst další'));
      expect(f.requests.last['cursor'], next);
      expect(find.text('Synthetic report 1'), findsOneWidget);
      expect(find.text('Synthetic report 2001'), findsOneWidget);
      expect(find.text('Načíst další'), findsNothing);
      f.getPage = () async => _page([]);
      await _tap(tester, find.byTooltip('Obnovit'));
      expect(f.requests.last, {'expectedUserId': 'staff'});
      expect(find.text('Žádná otevřená hlášení chyb.'), findsOneWidget);
    },
  );

  testWidgets(
    'only 3+ reads text and 5+ can ask for attachment, never passing a storage path',
    (tester) async {
      for (final role in AccountRole.values) {
        final f = _Fixture();
        await tester.pumpWidget(f.app(role: role));
        await tester.pumpAndSettle();
        if (role.level < 3) {
          expect(f.requests, isEmpty);
          expect(find.text('Synthetic report 1'), findsNothing);
        } else {
          await _tap(tester, find.text('Synthetic report 1'));
          expect(f.requests, hasLength(1));
          if (role.level < 5) {
            expect(find.text('Načíst obrázek'), findsNothing);
            expect(
              find.text('Obrázek mohou zobrazit pouze administrátor a owner.'),
              findsOneWidget,
            );
          } else {
            f.getPage = () async => _image();
            await _tap(tester, find.text('Načíst obrázek'));
            expect(f.requests.last, {
              'expectedUserId': 'staff',
              'screenshotId': 'case1',
            });
            expect(find.byType(Image), findsOneWidget);
            await _tap(tester, find.text('Synthetic report 1').first);
            expect(find.byType(Image), findsNothing);
          }
        }
        await tester.pumpWidget(const SizedBox());
      }
    },
  );

  testWidgets(
    'expired entry disappears in place without dropping the other rows or applying an old image',
    (tester) async {
      final f = _Fixture();
      final pending = Completer<Object?>();
      f.getPage = () async =>
          _page([_row(1, remaining: 3000, image: true), _row(2)]);
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Synthetic report 1'));
      f.getPage = () => pending.future;
      await tester.tap(find.text('Načíst obrázek'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));
      pending.complete(_image(expires: _time + 3000));
      await tester.pumpAndSettle();
      expect(find.text('Synthetic report 1'), findsNothing);
      expect(find.text('Synthetic report 2'), findsOneWidget);
      expect(find.byType(Image), findsNothing);
      expect(f.requests, hasLength(2));
    },
  );

  testWidgets('newer server time on an attachment cannot extend a deadline', (
    tester,
  ) async {
    final f = _Fixture();
    await tester.pumpWidget(f.app());
    await tester.pumpAndSettle();
    await _tap(tester, find.text('Synthetic report 1'));
    f.getPage = () async => _image(time: _time + _days);
    await _tap(tester, find.text('Načíst obrázek'));
    expect(find.byType(Image), findsNothing);
    expect(find.text('Žádná otevřená hlášení chyb.'), findsOneWidget);
  });

  testWidgets(
    'role loss invalidates a late preview, actor loss invalidates a late response',
    (tester) async {
      final f = _Fixture();
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Synthetic report 1'));
      final image = Completer<Object?>();
      f.getPage = () => image.future;
      await tester.tap(find.text('Načíst obrázek'));
      await tester.pump();
      final page = Completer<Object?>();
      f.getPage = () => page.future;
      await tester.pumpWidget(f.app(role: AccountRole.moderator));
      image.complete(_image());
      await tester.pump();
      expect(find.text('Synthetic report 1'), findsNothing);
      expect(
        find.byWidgetPredicate((w) => w is Image && w.image is MemoryImage),
        findsNothing,
      );
      expect(f.requests, hasLength(3));
      f.actor.value = null;
      f.actor.value = 'staff';
      page.complete(_page([_row(2)]));
      await tester.pumpAndSettle();
      expect(find.text('Synthetic report 2'), findsNothing);
      expect(find.byIcon(Icons.refresh), findsNothing);
    },
  );

  testWidgets('hidden pages discard results and resume with a fresh request', (
    tester,
  ) async {
    final f = _Fixture();
    await tester.pumpWidget(f.app());
    await tester.pumpAndSettle();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    f.getPage = () async => _page([_row(2)]);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(find.text('Synthetic report 1'), findsNothing);
    expect(find.text('Synthetic report 2'), findsOneWidget);
    expect(f.requests, hasLength(2));
  });

  testWidgets(
    'failed continuation hides previous content and only retries from the beginning',
    (tester) async {
      final f = _Fixture();
      f.getPage = () async => _page([_row(1)], next: _cursor);
      await tester.pumpWidget(f.app());
      await tester.pumpAndSettle();
      f.getPage = () async => throw StateError('sensitive raw data');
      await _tap(tester, find.text('Načíst další'));
      expect(find.text('Synthetic report 1'), findsNothing);
      expect(find.textContaining('sensitive'), findsNothing);
      f.getPage = () async => _page([_row(2)]);
      await _tap(tester, find.text('Zkusit znovu'));
      expect(f.requests.last, {'expectedUserId': 'staff'});
      expect(find.text('Synthetic report 2'), findsOneWidget);
    },
  );

  testWidgets(
    'malformed, expired, repeated and unsorted results are never rendered',
    (tester) async {
      for (final invalid in [
        _page([_row(1, remaining: 0)]),
        _page([_row(1, remaining: _days)]),
        _page([_row(2), _row(1)]),
        _page([_row(1), _row(1)]),
        _page([_row(1)], next: {..._cursor, 'id': 'x/y'}),
        _page(List.generate(51, (i) => _row(i))),
      ]) {
        final f = _Fixture();
        f.getPage = () async => invalid;
        await tester.pumpWidget(f.app());
        await tester.pumpAndSettle();
        expect(find.textContaining('Synthetic'), findsNothing);
        expect(find.text('Hlášení chyb se nepodařilo načíst.'), findsOneWidget);
        await tester.pumpWidget(const SizedBox());
      }
    },
  );
}
