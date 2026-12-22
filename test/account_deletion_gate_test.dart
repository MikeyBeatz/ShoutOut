import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/account_deletion.dart';
import 'package:shoutout/account_deletion_attempt.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/loading_logo.dart';

class TestUser implements User {
  TestUser(this.uid);
  @override
  final String uid;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

AccountDeletionStatus status(
  String id,
  Map<String, dynamic>? values, {
  bool cached = false,
  bool pendingWrites = false,
}) => (
  userId: id,
  data: values,
  isFromCache: cached,
  hasPendingWrites: pendingWrites,
);

Widget view(String uid, Stream<AccountDeletionStatus> events) => MaterialApp(
  home: DeletionRequestGate(
    user: TestUser(uid),
    requestStream: events,
    child: const Text('app content'),
  ),
);

void main() {
  testWidgets(
    'a failed verification can restore a disposed feed with a read only',
    (tester) async {
      const uid = 'recovery';
      final events = StreamController<AccountDeletionStatus>.broadcast();
      feedAccess.retainIdentity(uid);
      addTearDown(() => feedAccess.retainIdentity(null));
      await tester.pumpWidget(
        MaterialApp(
          home: DeletionRequestGate(
            user: TestUser(uid),
            requestStream: events.stream,
            child: FeedAccessBoundary(
              access: feedAccess,
              uid: uid,
              child: const Text('active'),
            ),
          ),
        ),
      );
      events.add(status(uid, null, cached: true));
      await tester.pump();
      expect(feedAccess.value, isNull);
      expect(find.byType(LoadingLogo), findsOneWidget);
      expect(find.text('Log out'), findsNothing);
      events.add(status(uid, null));
      await tester.pumpAndSettle();
      expect(feedAccess.value, uid);
      var actions = 0, checks = 0;
      await runWithFeedSuspended(
        access: feedAccess,
        uid: uid,
        currentUserId: () => uid,
        run: () async {
          actions++;
          return AccountDeletionOutcome.pending;
        },
        confirmAbsent: () async {
          if (++checks == 1) throw StateError('offline');
          return true;
        },
      );
      await tester.pumpAndSettle();
      expect(feedAccess.value, isNull);
      expect(find.text('active'), findsNothing);
      expect(find.text('Log out'), findsOneWidget);
      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();
      expect(actions, 1);
      expect(checks, 2);
      expect(feedAccess.value, uid);
      expect(find.text('active'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await events.close();
    },
  );
  testWidgets(
    'initial deletion and resume share one cancellable dialog without accessing Auth',
    (tester) async {
      Future<Object?>? first, second;
      final user = TestUser('initial-cancel');
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => FilledButton(
                onPressed: () {
                  first = requestAccountDeletion(context, user);
                  second = resumePendingAccountDeletion(context, user);
                },
                child: const Text('Start deletion'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Start deletion'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(await first, isNull);
      expect(await second, isNull);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Start deletion'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'cancelling the password dialog releases the busy gate without accessing Auth',
    (tester) async {
      final events = StreamController<AccountDeletionStatus>.broadcast();
      await tester.pumpWidget(view('first', events.stream));
      events.add(status('first', {'status': 'pending'}));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue deleting the account'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'synthetic password');
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Continue deleting the account'), findsOneWidget);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNotNull,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await events.close();
    },
  );
  testWidgets(
    'a pending request followed immediately by a stream error never reopens the app',
    (tester) async {
      final events = StreamController<AccountDeletionStatus>.broadcast();
      await tester.pumpWidget(view('first', events.stream));
      events.add(status('first', {'userId': 'first', 'status': 'pending'}));
      events.addError(StateError('lost connection before next frame'));
      await tester.pumpAndSettle();
      expect(find.text('app content'), findsNothing);
      expect(find.text('Continue deleting the account'), findsOneWidget);
      events.add(status('first', null, cached: true));
      await tester.pumpAndSettle();
      expect(find.text('app content'), findsNothing);
      events.add(status('first', null, pendingWrites: true));
      await tester.pumpAndSettle();
      expect(find.text('app content'), findsNothing);
      events.add(status('first', null));
      await tester.pumpAndSettle();
      expect(find.text('app content'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await events.close();
    },
  );

  testWidgets(
    'server confirmation removes resume even through errors and another UID resets the latch',
    (tester) async {
      final first = StreamController<AccountDeletionStatus>.broadcast();
      final second = StreamController<AccountDeletionStatus>.broadcast();
      await tester.pumpWidget(view('first', first.stream));
      first.add(
        status('first', {
          'userId': 'first',
          'status': 'pending',
          'authDeletionConfirmedAt': Timestamp.now(),
        }),
      );
      first.addError(StateError('network unavailable'));
      await tester.pumpAndSettle();
      expect(find.text('Sign-in has been deleted'), findsOneWidget);
      expect(find.text('Continue deleting the account'), findsNothing);
      await tester.pumpWidget(view('second', second.stream));
      await tester.pump();
      expect(find.text('app content'), findsNothing);
      // A stale event tagged with the first UID must not block the second account.
      second.add(status('first', {'status': 'pending'}));
      second.add(status('second', null, cached: true));
      second.add(status('second', null, pendingWrites: true));
      await tester.pump();
      await tester.pump();
      expect(find.byType(LoadingLogo), findsOneWidget);
      expect(find.text('Log out'), findsNothing);
      expect(find.text('app content'), findsNothing);
      expect(find.text('Continue deleting the account'), findsNothing);
      second.add(status('second', null));
      await tester.pumpAndSettle();
      expect(find.text('app content'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await first.close();
      await second.close();
    },
  );

  testWidgets(
    'a slow home check waits for the server without an automatic retry',
    (tester) async {
      final events = StreamController<AccountDeletionStatus>.broadcast();
      addTearDown(events.close);
      await tester.pumpWidget(view('first', events.stream));
      events.add(status('first', null, cached: true));
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));
      expect(find.text('Checking your account…').hitTestable(), findsOneWidget);
      expect(find.byType(LoadingLogo), findsOneWidget);
      expect(find.text('Log out'), findsNothing);
      await tester.pump(const Duration(seconds: 6));
      expect(find.byType(LoadingLogo), findsNothing);
      expect(find.text('Log out'), findsOneWidget);
      expect(find.text('D1'), findsOneWidget);
      expect(find.text('app content'), findsNothing);
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      expect(find.text('Log out'), findsNothing);
      expect(find.byType(LoadingLogo), findsOneWidget);
      events.add(status('first', null));
      await tester.pumpAndSettle();
      expect(find.text('app content'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
