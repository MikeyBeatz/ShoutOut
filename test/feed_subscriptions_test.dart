import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/feed_subscriptions.dart';
import 'package:shoutout/live_data.dart';
import 'package:shoutout/read_tracking_controller.dart';

void main() {
  test(
    'Home stops before Auth changes and resumes only a failed attempt',
    () async {
      final reads = ReadSessions();
      final access = FeedAccess(reads)..retainIdentity('viewer');
      final owner = Object();
      String? currentUid = 'viewer';
      final sources = List.generate(
        3,
        (_) => StreamController<int>.broadcast(),
      );
      final values = <int>[], errors = <String>[];
      var starts = 0, stops = 0;
      late final FeedSubscriptions subscriptions;
      subscriptions = FeedSubscriptions(
        uid: 'viewer',
        access: access,
        currentUserId: () => currentUid,
        onStart: () {
          starts++;
          for (final source in sources) {
            subscriptions.listen(
              source.stream,
              values.add,
              onError: (error, _) => errors.add(liveDataFailureCode(error)),
            );
          }
        },
        onStop: () => stops++,
      );
      addTearDown(() async {
        subscriptions.dispose();
        access.dispose();
        reads.dispose();
        for (final source in sources) {
          await source.close();
        }
      });
      subscriptions.attach();
      expect(starts, 0);
      access.enter('viewer', owner);
      access.enter('viewer', owner);
      expect(starts, 1);
      expect(sources.every((source) => source.hasListener), isTrue);
      final original = subscriptions.generation;
      final denied = FirebaseException(
        plugin: 'cloud_firestore',
        code: 'permission-denied',
      );
      // Both events are queued but have not yet reached the old subscriptions.
      sources.first.add(1);
      sources.last.addError(denied);
      final resume = access.pauseForDeletion('viewer');
      expect(currentUid, 'viewer');
      expect(stops, 1);
      expect(sources.any((source) => source.hasListener), isFalse);
      expect(subscriptions.accepts(original), isFalse);
      resume();
      resume();
      expect(starts, 2);
      expect(subscriptions.accepts(original), isFalse);
      sources.first.add(2);
      sources.last.addError(denied);
      await Future<void>.delayed(Duration.zero);
      expect(values, [2]);
      expect(errors, ['permission-denied']);
      final staleResume = access.pauseForDeletion('viewer');
      access.confirmDeletion('viewer');
      staleResume();
      expect(stops, 2);
      expect(starts, 2);
      expect(sources.any((source) => source.hasListener), isFalse);
      currentUid = 'other';
      access.retainIdentity(currentUid);
      access.enter(currentUid, Object());
      expect(starts, 2);
      expect(subscriptions.active, isFalse);
    },
  );

  test(
    'disposing or replacing Home rejects late callbacks and new subscriptions',
    () async {
      final reads = ReadSessions();
      final access = FeedAccess(reads)..retainIdentity('viewer');
      final owner = Object();
      access.enter('viewer', owner);
      final source = StreamController<int>.broadcast();
      var currentUid = 'viewer', starts = 0, stops = 0;
      final values = <int>[];
      final subscriptions = FeedSubscriptions(
        uid: 'viewer',
        access: access,
        currentUserId: () => currentUid,
        onStart: () => starts++,
        onStop: () => stops++,
      )..attach();
      subscriptions.listen(source.stream, values.add);
      currentUid = 'other';
      source.add(4);
      await Future<void>.delayed(Duration.zero);
      expect(values, isEmpty);
      subscriptions.dispose();
      expect(source.hasListener, isFalse);
      currentUid = 'viewer';
      access.leave(owner);
      access.enter(currentUid, Object());
      expect(starts, 1);
      expect(stops, 1);
      await source.close();
      access.dispose();
      reads.dispose();
    },
  );
}
