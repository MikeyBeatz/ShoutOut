import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart'
    show
        NotificationOpenings,
        NotificationRead,
        NotificationSource,
        NotificationTile,
        Shout;

typedef _Data = Map<String, dynamic>;

const _unavailable = 'Tento Shout už není dostupný.';
const _retry = 'Shout se nepodařilo otevřít. Zkus to znovu.';

FirebaseException _failure(String code) =>
    FirebaseException(plugin: 'cloud_firestore', code: code);

class _Store implements NotificationSource {
  _Store([this.id = 'notification']);

  @override
  final String id;
  final response = Completer<_Data?>();
  Completer<void>? commit;
  final reads = <String>[];
  int attempts = 0;
  int updates = 0;
  bool focusComment = false;
  bool unread = false;
  bool rejectMarkRead = false;
  bool rejectViewerState = false;
  (String?, int) viewer = ('viewer', 1);

  @override
  String get ownerId => 'viewer';

  @override
  _Data get data => {
    'kind': 'comment',
    'actorNickname': 'Alice',
    'targetShoutId': 'target',
    if (focusComment) 'targetCommentId': 'comment',
    if (!unread) 'readAt': 1,
  };

  @override
  Future<void> markRead() async {
    updates++;
    if (rejectMarkRead) throw _failure('permission-denied');
  }

  @override
  Future<T> readTarget<T>(
    Future<T> Function(NotificationRead read) load,
  ) async {
    attempts++;
    try {
      final result = await load((path) async {
        reads.add(path);
        if (focusComment && path == 'shouts/target') return _activeShout();
        return response.future;
      });
      if (commit != null) await commit!.future;
      return result;
    } on FirebaseException {
      // Reproduce the opaque JS error that leaves a FlutterFire Web transaction.
      throw Object();
    }
  }

  @override
  Future<void> loadViewerState(Shout shout, String uid) async {
    reads.add('viewer-state');
    if (rejectViewerState) throw _failure('unavailable');
  }
}

_Data _activeShout() => {
  'authorId': 'author',
  'authorNickname': 'Author',
  'title': 'Hidden title',
  'text': 'Hidden text',
  'categories': <String>[],
  'createdAt': Timestamp.now(),
  'expiresAt': Timestamp.fromDate(DateTime.now().add(const Duration(hours: 1))),
};

Future<void> _inbox(
  WidgetTester tester,
  List<_Store> stores,
  NotificationOpenings openings,
) async {
  await tester.pumpWidget(
    MaterialApp(
      locale: const Locale('cs'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: appLocalizationDelegates,
      home: Scaffold(
        body: Column(
          children: [
            for (final store in stores)
              NotificationTile(
                key: ValueKey(store.id),
                openings: openings,
                source: store,
                currentViewer: () => store.viewer,
                onSave: (_) => fail('Unexpected save'),
                onReaction: (_, {required like}) async =>
                    fail('Unexpected reaction'),
              ),
          ],
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(
  WidgetTester tester,
  _Store store, {
  bool unread = false,
}) async {
  await _inbox(tester, [store..unread = unread], NotificationOpenings());
  await tester.tap(find.byType(ListTile));
  await tester.pump();
}

void main() {
  testWidgets('A → B → A reuses A without interpreting the switch as missing', (
    tester,
  ) async {
    final first = _Store('first')
      ..commit = Completer<void>()
      ..rejectViewerState = true;
    final second = _Store('second');
    await _inbox(tester, [first, second], NotificationOpenings());
    await tester.tap(find.byType(ListTile).first);
    await tester.tap(find.byType(ListTile).last);
    first.response.complete(_activeShout());
    await tester.pump();
    await tester.tap(find.byType(ListTile).first);
    second.response.complete(null);
    first.commit!.complete();
    await tester.pumpAndSettle();
    expect(first.attempts, 1);
    expect(first.reads, ['shouts/target', 'viewer-state']);
    expect(find.text(_retry), findsOneWidget);
    expect(find.text(_unavailable), findsNothing);
  });

  testWidgets('a remounted notification ignores the previous tile result', (
    tester,
  ) async {
    final openings = NotificationOpenings();
    final first = _Store();
    await _inbox(tester, [first], openings);
    await tester.tap(find.byType(ListTile));
    await _inbox(tester, [], openings);
    final next = _Store();
    await _inbox(tester, [next], openings);
    await tester.tap(find.byType(ListTile));
    first.response.completeError(_failure('unavailable'));
    await tester.pumpAndSettle();
    expect(find.byType(SnackBar), findsNothing);
    next.response.complete(null);
    await tester.pumpAndSettle();
    expect(next.attempts, 1);
    expect(find.text(_unavailable), findsOneWidget);
  });

  testWidgets(
    'ten taps including a readAt update perform one lookup and allow retry',
    (tester) async {
      final openings = NotificationOpenings();
      final store = _Store()..unread = true;
      await _inbox(tester, [store], openings);
      for (var i = 0; i < 10; i++) {
        if (i == 3) await _inbox(tester, [store..unread = false], openings);
        await tester.tap(find.byType(ListTile));
        await tester.pump(const Duration(milliseconds: 40));
      }
      expect(store.updates, 1);
      expect(store.attempts, 1);
      store.response.completeError(_failure('unavailable'));
      await tester.pumpAndSettle();
      expect(find.text(_retry), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.byType(SnackBar), findsNothing);
      await tester.tap(find.byType(ListTile));
      await tester.pumpAndSettle();
      expect(store.attempts, 2);
      expect(store.updates, 1);
      expect(find.text(_retry), findsOneWidget);
    },
  );

  testWidgets(
    'an older lookup cannot cover the latest result or open a detail',
    (tester) async {
      final first = _Store('first'), second = _Store('second');
      await _inbox(tester, [first, second], NotificationOpenings());
      await tester.tap(find.byType(ListTile).first);
      await tester.tap(find.byType(ListTile).last);
      second.response.complete(null);
      await tester.pumpAndSettle();
      expect(find.text(_unavailable), findsOneWidget);
      first.response.complete(_activeShout());
      await tester.pumpAndSettle();
      expect(first.reads, ['shouts/target']);
      expect(find.textContaining('Hidden'), findsNothing);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.byType(SnackBar), findsNothing);
    },
  );

  testWidgets('an inbox behind a different route never posts late feedback', (
    tester,
  ) async {
    final store = _Store();
    await _tap(tester, store);
    Navigator.of(tester.element(find.byType(ListTile))).push<void>(
      MaterialPageRoute(
        builder: (_) => const Scaffold(body: Text('other route')),
      ),
    );
    await tester.pumpAndSettle();
    store.response.complete(null);
    await tester.pumpAndSettle();
    expect(find.text('other route'), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);
  });

  for (final (label, error, expected) in [
    ('denied', _failure('permission-denied'), _unavailable),
    ('not found', _failure('not-found'), _unavailable),
    ('missing document', null, _unavailable),
    ('network', _failure('unavailable'), _retry),
    ('timeout', TimeoutException('test'), _retry),
  ]) {
    testWidgets('a read notification gives feedback for $label', (
      tester,
    ) async {
      final store = _Store();
      await _tap(tester, store);
      if (error == null) {
        store.response.complete(null);
      } else {
        store.response.completeError(error);
      }
      await tester.pumpAndSettle();
      expect(find.text(expected), findsOneWidget);
      expect(store.attempts, 1);
      expect(store.reads, ['shouts/target']);
      expect(store.updates, 0);
    });
  }

  testWidgets('a denied comment never exposes the partially loaded Shout', (
    tester,
  ) async {
    final store = _Store()..focusComment = true;
    await _tap(tester, store);
    store.response.completeError(_failure('permission-denied'));
    await tester.pumpAndSettle();
    expect(store.reads, ['shouts/target', 'shouts/target/comments/comment']);
    expect(find.text(_unavailable), findsOneWidget);
    expect(find.textContaining('Hidden'), findsNothing);
  });

  testWidgets('expired target stops before reading viewer state', (
    tester,
  ) async {
    final store = _Store();
    await _tap(tester, store, unread: true);
    store.response.complete({..._activeShout(), 'status': 'expired'});
    await tester.pumpAndSettle();
    expect(store.updates, 1);
    expect(store.reads, ['shouts/target']);
    expect(find.text(_unavailable), findsOneWidget);
  });

  testWidgets('failed read receipt does not imply a missing Shout', (
    tester,
  ) async {
    final store = _Store()..rejectMarkRead = true;
    await _tap(tester, store, unread: true);
    await tester.pumpAndSettle();
    expect(store.updates, 1);
    expect(store.attempts, 0);
    expect(find.text(_retry), findsOneWidget);
  });

  testWidgets('a dismissed inbox does not show a late failure', (tester) async {
    final store = _Store();
    await _tap(tester, store);
    await tester.pumpWidget(const SizedBox.shrink());
    store.response.completeError(_failure('permission-denied'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  for (final viewer in [('other', 1), ('viewer', 2)]) {
    testWidgets('stale failure is discarded after changing to $viewer', (
      tester,
    ) async {
      final store = _Store();
      await _tap(tester, store);
      expect(store.reads, ['shouts/target']);
      store.viewer = viewer;
      store.response.completeError(_failure('permission-denied'));
      await tester.pumpAndSettle();
      expect(find.byType(SnackBar), findsNothing);
    });
  }

  testWidgets('foreign unread notification cannot be read or changed', (
    tester,
  ) async {
    final store = _Store()..viewer = ('other', 1);
    await _tap(tester, store, unread: true);
    expect(store.updates, 0);
    expect(store.attempts, 0);
    expect(find.byType(SnackBar), findsNothing);
  });
}
