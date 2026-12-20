import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_deletion.dart';
import 'package:shoutout/account_deletion_attempt.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/read_state_store.dart';
import 'package:shoutout/read_sync_controller.dart';
import 'package:shoutout/read_tracking_controller.dart';
import 'package:shoutout/read_tracking_widgets.dart';

void main() {
  late ReadSessions sessions;
  late FeedAccess access;
  late List<String> pulls;
  setUp(() {
    pulls = [];
    sessions = ReadSessions(
      storeFactory: MemoryReadStateStore.new,
      syncFactory: (scope, store, merge) => ReadSyncController(
        scope: scope,
        store: store,
        currentScope: () => sessions.value?.scope,
        upload: (_) => throw StateError('unexpected upload'),
        download: (_) async {
          pulls.add(scope.userId);
          return {'version': 1, 'revision': 1, 'items': [], 'next': null};
        },
        onMerged: merge,
      ),
    )..configure('dev');
    access = FeedAccess(sessions);
  });
  tearDown(() {
    access.dispose();
    sessions.dispose();
  });

  Widget app(String uid, {required bool admitted, bool confirmed = true}) =>
      MaterialApp(
        home: ReadTrackingRoot(
          sessions: sessions,
          child: admitted
              ? FeedAccessBoundary(
                  key: ValueKey((uid, access.identityEpoch)),
                  access: access,
                  uid: uid,
                  profileConfirmed: confirmed,
                  child: Builder(
                    builder: (context) {
                      final user = ReadTrackingScope.maybeOf(
                        context,
                      )?.scope.userId;
                      return Text('Feed: $user');
                    },
                  ),
                )
              : const Text('Waiting for admission'),
        ),
      );

  testWidgets('Auth alone never syncs. Admission of the same UID starts once', (
    tester,
  ) async {
    for (final uid in ['personal', 'business']) {
      access.retainIdentity(null);
      await tester.pumpWidget(app(uid, admitted: false));
      access.retainIdentity(uid);
      access.retainIdentity(uid);
      await tester.pumpAndSettle();
      expect(sessions.value, isNull);
      expect(pulls, isNot(contains(uid)));
      await tester.pumpWidget(app(uid, admitted: true));
      await tester.pumpAndSettle();
      expect(find.text('Feed: $uid'), findsOneWidget);
      access.retainIdentity(uid);
      await tester.pumpWidget(app(uid, admitted: true));
      await tester.pumpAndSettle();
      expect(pulls.where((v) => v == uid), hasLength(1));
      await tester.pumpWidget(app(uid, admitted: false));
      await tester.pumpAndSettle();
      expect(access.value, isNull);
      expect(sessions.value, isNull);
      expect(tester.takeException(), isNull);
    }
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'cached or pending profile waits for confirmation only at startup',
    (tester) async {
      access.retainIdentity('alice');
      await tester.pumpWidget(app('alice', admitted: true, confirmed: false));
      await tester.pumpAndSettle();
      expect(sessions.value, isNull);
      expect(pulls, isEmpty);
      await tester.pumpWidget(app('alice', admitted: true));
      await tester.pumpAndSettle();
      final before = sessions.value;
      expect(before, isNotNull);
      await tester.pumpWidget(app('alice', admitted: true, confirmed: false));
      await tester.pumpAndSettle();
      expect(sessions.value, same(before));
      expect(pulls, ['alice']);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  testWidgets(
    'pushing and popping a second guarded route keeps the Home session',
    (tester) async {
      access.retainIdentity('alice');
      await tester.pumpWidget(app('alice', admitted: true));
      await tester.pumpAndSettle();
      final home = sessions.value;
      final navigator = Navigator.of(tester.element(find.text('Feed: alice')));
      unawaited(
        navigator.push<void>(
          MaterialPageRoute(
            builder: (_) => FeedAccessBoundary(
              access: access,
              uid: 'alice',
              child: const Text('admin'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('admin'), findsOneWidget);
      expect(sessions.value, same(home));
      navigator.pop();
      await tester.pumpAndSettle();
      expect(find.text('Feed: alice'), findsOneWidget);
      expect(sessions.value, same(home));
      expect(pulls, ['alice']);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect(sessions.value, isNull);
    },
  );

  testWidgets(
    'sign-out retires immediately even on re-entry within one frame',
    (tester) async {
      access.retainIdentity('alice');
      await tester.pumpWidget(app('alice', admitted: true));
      await tester.pumpAndSettle();
      final old = sessions.value;
      access.retainIdentity(null);
      expect(sessions.value, isNull);
      access.retainIdentity('alice');
      expect(access.value, isNull);
      await tester.pumpWidget(app('alice', admitted: true));
      await tester.pumpAndSettle();
      expect(access.value, 'alice');
      expect(sessions.value, isNot(same(old)));
      expect(pulls, ['alice', 'alice']);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  test('late callbacks cannot retire or activate a different viewer', () {
    final first = Object(), next = Object();
    access.retainIdentity('alice');
    access.enter('alice', first);
    final restore = access.pauseForDeletion('alice');
    access.retainIdentity('bob');
    expect(access.enter('alice', first), isFalse);
    expect(access.value, isNull);
    access.enter('bob', next);
    access.leave(first);
    access.confirmDeletion('alice');
    restore();
    expect(access.value, 'bob');
    expect(sessions.value?.scope.userId, 'bob');
  });

  Future<AccountDeletionOutcome> deleting(
    Future<AccountDeletionOutcome> Function() run, {
    Future<bool> Function()? confirmAbsent,
  }) => runWithFeedSuspended(
    access: access,
    uid: 'alice',
    currentUserId: () => 'alice',
    run: run,
    confirmAbsent: confirmAbsent ?? () => throw StateError('unexpected lookup'),
  );

  test(
    'wrong password restores the same store and pauses network even on foreground change',
    () async {
      access.retainIdentity('alice');
      access.enter('alice', Object());
      await sessions.synchronize();
      final controller = sessions.value!;
      final before = pulls.length;
      final error = StateError('invalid credentials');
      await expectLater(
        deleting(() async {
          expect(access.value, isNull);
          access.retainIdentity('alice');
          sessions.setForeground(false);
          sessions.setForeground(true);
          await sessions.synchronize();
          await expectLater(
            sessions.synchronizeForFeed('alice'),
            throwsStateError,
          );
          expect(pulls.length, before);
          throw error;
        }),
        throwsA(same(error)),
      );
      expect(access.value, 'alice');
      expect(sessions.value, same(controller));
      await sessions.synchronize();
      expect(pulls.length, before + 1);
    },
  );

  test('an unacknowledged request resumes only after fresh absence', () async {
    access.retainIdentity('alice');
    access.enter('alice', Object());
    final check = Completer<bool>();
    final result = deleting(
      () async => AccountDeletionOutcome.pending,
      confirmAbsent: () => check.future,
    );
    await Future<void>.delayed(Duration.zero);
    expect(access.value, isNull);
    check.complete(true);
    expect(await result, AccountDeletionOutcome.pending);
    expect(access.value, 'alice');
    await deleting(
      () async => AccountDeletionOutcome.pending,
      confirmAbsent: () async => throw StateError('offline'),
    );
    expect(access.value, isNull);
    access.confirmAbsence('bob');
    expect(access.value, isNull);
    access.confirmAbsence('alice');
    expect(access.value, 'alice');
  });

  test(
    'retry checks only the lost reply, even without a stream update',
    () async {
      access.retainIdentity('alice');
      access.enter('alice', Object());
      var deletes = 0, checks = 0;
      final server = Completer<bool>();
      await deleting(
        () async {
          deletes++;
          return AccountDeletionOutcome.pending;
        },
        confirmAbsent: () async {
          if (++checks == 1) throw StateError('offline');
          return server.future;
        },
      );
      expect(access.value, isNull);
      expect(access.retryFor('bob'), isNull);
      final retry = access.retryFor('alice')!;
      final reading = retry();
      await retry();
      expect(checks, 2);
      server.complete(true);
      await reading;
      expect(access.value, 'alice');
      expect(access.retryFor('alice'), isNull);
      await retry();
      expect(deletes, 1);
      expect(checks, 2);
    },
  );

  test(
    'late failure cannot lift a new pause for a reauthenticated UID',
    () async {
      access.retainIdentity('alice');
      access.enter('alice', Object());
      final old = Completer<bool>();
      final result = deleting(
        () async => AccountDeletionOutcome.pending,
        confirmAbsent: () => old.future,
      );
      await Future<void>.delayed(Duration.zero);
      access.retainIdentity(null);
      access.retainIdentity('alice');
      access.enter('alice', Object());
      final resume = access.pauseForDeletion('alice');
      old.completeError(StateError('lost'));
      await result;
      access.confirmAbsence('alice');
      expect(access.retryFor('alice'), isNull);
      expect(access.value, isNull);
      resume();
      expect(access.value, 'alice');
    },
  );

  test('server confirmation beats a concurrent stale negative read', () async {
    access.retainIdentity('alice');
    access.enter('alice', Object());
    await deleting(
      () async => AccountDeletionOutcome.pending,
      confirmAbsent: () async {
        access.confirmDeletion('alice');
        return true;
      },
    );
    access.confirmAbsence('alice');
    access.retainIdentity('alice');
    expect(access.value, isNull);
    expect(access.deletionConfirmed, isTrue);
    expect(
      await deleting(() async => AccountDeletionOutcome.completed),
      AccountDeletionOutcome.completed,
    );
    expect(access.value, isNull);
  });
}
