import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/live_data.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/read_tracking_controller.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    setupFirebaseCoreMocks();
    await Firebase.initializeApp();
  });

  for (final deadline in [
    'publicUntil = expiresAt',
    'publicUntil',
    'expiresAt',
    'historyUntil',
  ]) {
    testWidgets('open full card disappears at $deadline without a snapshot', (
      tester,
    ) async {
      final access = FeedAccess(ReadSessions())
        ..retainIdentity('reader')
        ..enter('reader', Object());
      addTearDown(access.dispose);
      final history = deadline == 'historyUntil';
      final end = DateTime.now().add(const Duration(minutes: 1));
      final publicEnd = history ? end.subtract(const Duration(days: 7)) : end;
      final shout = Shout(
        id: 'synthetic',
        authorId: history ? 'reader' : 'other',
        author: 'Author',
        title: 'Synthetic title',
        text: 'Full synthetic content',
        categories: const [],
        distanceKm: 1,
        createdAt: publicEnd.subtract(const Duration(hours: 1)),
        status: history ? ShoutStatus.expired : ShoutStatus.active,
        expiresAt: deadline == 'publicUntil'
            ? end.add(const Duration(hours: 1))
            : publicEnd,
        publicUntil: deadline == 'expiresAt' ? null : publicEnd,
        historyUntil: publicEnd.add(const Duration(days: 7)),
        readOnlyHistory: history,
      );

      // Keep the author lookup silent throughout the lifetime of the card.
      final profile =
          StreamController<DocumentSnapshot<Map<String, dynamic>>>.broadcast();
      addTearDown(profile.close);
      final ref = FirebaseFirestore.instance.doc(
        'publicProfiles/${shout.authorId}',
      );
      // Use the managed detail gate explicitly even on the default native VM.
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ShoutContentGate(
              shout: shout,
              access: access,
              builder: (_, interactive) {
                liveStreams.watch(liveDataKey(ref), () => profile.stream);
                return ShoutCard(
                  shout: shout,
                  showFullContent: true,
                  openOnTap: false,
                  interactionReady: interactive,
                  onSave: () {},
                  onReaction: (_) async {},
                );
              },
              unavailable: (_, _) => const Icon(Icons.visibility_off_outlined),
            ),
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 55));
      expect(profile.hasListener, isTrue);
      expect(find.text(shout.title), findsOneWidget);
      expect(find.text(shout.text), findsOneWidget);
      final vote = find.widgetWithIcon(ReactionButton, Icons.thumb_up_outlined);
      final save = find.widgetWithIcon(IconButton, Icons.bookmark_outline);
      expect(tester.widget<ReactionButton>(vote).onPressed != null, !history);
      expect(tester.widget<IconButton>(save).onPressed != null, !history);

      await tester.pump(const Duration(seconds: 5));
      expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);
      expect(find.text(shout.title, skipOffstage: false), findsNothing);
      expect(find.text(shout.text, skipOffstage: false), findsNothing);
      expect(find.byType(ShoutCard, skipOffstage: false), findsNothing);
      expect(profile.hasListener, isFalse);
    });
  }
}
