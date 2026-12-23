import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/read_tracking_controller.dart';
import 'package:shoutout/shout_interaction_gate.dart';

void main() {
  group('Managed content deadlines', () {
    late FeedAccess access;
    late DateTime now;
    void admit(String uid) {
      access.retainIdentity(uid);
      access.enter(uid, Object());
    }

    setUp(() {
      now = DateTime.now();
      access = FeedAccess(ReadSessions());
      admit('reader');
    });

    Widget view({
      bool history = false,
      String author = 'other',
      ShoutStatus status = ShoutStatus.active,
    }) => MaterialApp(
      home: ShoutContentGate(
        access: access,
        shout: Shout(
          id: 'public',
          author: 'Author',
          authorId: author,
          title: 'Title',
          text: 'Body',
          categories: const [],
          distanceKm: 1,
          createdAt: now,
          status: status,
          expiresAt: now.add(const Duration(hours: 1)),
          publicUntil: now.add(const Duration(seconds: 2)),
          historyUntil: now.add(const Duration(seconds: 5)),
          readOnlyHistory: history,
        ),
        builder: (_, interactive) => Text(interactive ? 'public' : 'history'),
        unavailable: (_, expired) =>
            Text(expired ? 'participants only' : 'hidden'),
      ),
    );

    testWidgets('open public body disappears at the earlier public deadline', (
      tester,
    ) async {
      await tester.pumpWidget(view());
      expect(find.text('public'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      expect(find.text('public'), findsNothing);
      expect(find.text('participants only'), findsOneWidget);
      admit('someoneElse');
      await tester.pump();
      expect(find.text('hidden'), findsOneWidget);
    });

    testWidgets(
      'deleted history remains read-only for its author until historyUntil',
      (tester) async {
        await tester.pumpWidget(
          view(history: true, author: 'reader', status: ShoutStatus.deleted),
        );
        expect(find.text('history'), findsOneWidget);
        await tester.pump(const Duration(seconds: 5));
        expect(find.text('hidden'), findsOneWidget);
      },
    );

    testWidgets(
      'a foreign history projection never becomes visible on account switch',
      (tester) async {
        await tester.pumpWidget(view(history: true));
        expect(find.text('hidden'), findsOneWidget);
        admit('other');
        await tester.pump();
        expect(find.text('hidden'), findsOneWidget);
        expect(find.text('history'), findsNothing);
      },
    );

    testWidgets(
      'backend deletion and re-login with same uid leave no stale public body',
      (tester) async {
        await tester.pumpWidget(view());
        await tester.pumpWidget(view(status: ShoutStatus.deleted));
        expect(find.text('hidden'), findsOneWidget);
        access.retainIdentity(null);
        admit('reader');
        await tester.pumpWidget(view());
        expect(find.text('hidden'), findsOneWidget);
      },
    );
  });

  testWidgets(
    'a mounted card closes votes and saves at expiry while its counts and content remain readable',
    (tester) async {
      final now = DateTime.now();
      var saves = 0, votes = 0;
      final shout = Shout(
        id: 'expiry-card',
        author: 'Fixture',
        title: 'Expiry card',
        text: 'Readable text',
        categories: const ['Dotaz'],
        distanceKm: 1,
        createdAt: now,
        expiresAt: now.add(const Duration(seconds: 2)),
        likes: 20,
        dislikes: 2,
        comments: 3,
        saves: 4,
      );
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('cs'),
          home: Scaffold(
            body: ShoutCard(
              shout: shout,
              showSaveCount: true,
              onSave: () => saves++,
              onReaction: (_) async => votes++,
            ),
          ),
        ),
      );
      ReactionButton vote() =>
          tester.widgetList<ReactionButton>(find.byType(ReactionButton)).first;
      IconButton save() => tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.bookmark_outline),
      );
      expect(vote().onPressed, isNotNull);
      expect(save().onPressed, isNotNull);
      vote().onPressed!();
      save().onPressed!();
      expect(votes, 1);
      expect(saves, 1);
      await tester.pump(const Duration(seconds: 3));
      expect(vote().onPressed, isNull);
      expect(save().onPressed, isNull);
      expect(find.text('20'), findsOneWidget);
      expect(find.text('Readable text'), findsOneWidget);
      expect(shout.likes, 20);
      expect(shout.comments, 3);
      expect(shout.saves, 4);
      // Opening comments remains available for reading even when writing closes.
      expect(
        tester
            .widgetList<ReactionButton>(find.byType(ReactionButton))
            .last
            .onPressed,
        isNotNull,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'expired, disabled, replaced and disposed deadlines cannot reopen or retain timers',
    (tester) async {
      final now = DateTime.now();
      Widget view(DateTime end, {bool enabled = true}) => MaterialApp(
        home: ShoutInteractionGate(
          expiresAt: end,
          enabled: enabled,
          builder: (_, open) => Text(open ? 'open' : 'closed'),
        ),
      );
      await tester.pumpWidget(view(now.subtract(const Duration(seconds: 1))));
      expect(find.text('closed'), findsOneWidget);
      await tester.pumpWidget(
        view(now.add(const Duration(minutes: 1)), enabled: false),
      );
      expect(find.text('closed'), findsOneWidget);
      await tester.pumpWidget(view(now.add(const Duration(minutes: 2))));
      expect(find.text('open'), findsOneWidget);
      await tester.pumpWidget(view(now.add(const Duration(seconds: 1))));
      await tester.pump(const Duration(seconds: 2));
      expect(find.text('closed'), findsOneWidget);
      await tester.pumpWidget(view(now.add(const Duration(minutes: 3))));
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(minutes: 4));
      expect(tester.takeException(), isNull);
    },
  );
}
