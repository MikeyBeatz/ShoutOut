import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart'
    show NotificationRead, NotificationSource, NotificationTile, Shout;

typedef _Data = Map<String, dynamic>;

const _unavailable = 'Tento Shout už není dostupný.';
const _retry = 'Shout se nepodařilo otevřít. Zkus to znovu.';

FirebaseException _failure(String code) =>
    FirebaseException(plugin: 'cloud_firestore', code: code);

class _Store implements NotificationSource {
  final response = Completer<_Data?>();
  final reads = <String>[];
  int attempts = 0;
  int updates = 0;
  bool focusComment = false;
  bool unread = false;
  bool rejectMarkRead = false;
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
      return await load((path) async {
        reads.add(path);
        if (focusComment && path == 'shouts/target') return _activeShout();
        return response.future;
      });
    } on FirebaseException {
      // Reproduce the opaque JS error that leaves a FlutterFire Web transaction.
      throw Object();
    }
  }

  @override
  Future<void> loadViewerState(Shout shout, String uid) async {
    reads.add('viewer-state');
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

Future<void> _tap(
  WidgetTester tester,
  _Store store, {
  bool unread = false,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      locale: const Locale('cs'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: appLocalizationDelegates,
      home: Scaffold(
        body: NotificationTile(
          source: store..unread = unread,
          currentViewer: () => store.viewer,
          onSave: (_) => fail('Unexpected save'),
          onReaction: (_, {required like}) async => fail('Unexpected reaction'),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.byType(ListTile));
  await tester.pump();
}

void main() {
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
