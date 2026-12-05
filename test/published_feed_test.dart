import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/published_feed.dart';
import 'package:shoutout/published_feed_text.dart';
import 'package:shoutout/timed_operation_gateway.dart';

typedef Post = ({String id, String author, DateTime end});
Post post(String id, {String author = 'business', DateTime? end}) => (
  id: id,
  author: author,
  end: end ?? DateTime.now().add(const Duration(hours: 48)),
);

void main() {
  String? viewer;
  var active = true, refreshes = 0;
  late PublishedFeed<Post> controller;
  final errors = <String>[];
  Future<Post?> Function(String, String)? loader;
  Future<void> Function()? refresh;
  setUp(() {
    viewer = 'business';
    active = true;
    refreshes = 0;
    errors.clear();
    loader = null;
    refresh = null;
    controller = PublishedFeed<Post>(
      currentUserId: () => viewer,
      active: () => active,
      load: (uid, id) =>
          loader?.call(uid, id) ?? Future.value(post(id, author: uid)),
      refresh: () async {
        refreshes++;
        await refresh?.call();
      },
      available: (p, uid, id) => p.id == id && p.author == uid,
      expiresAt: (p) => p.end,
      onError: (stage, _) => errors.add(stage),
    );
  });
  tearDown(() => controller.dispose());

  test('confirmed binding resolves the actual server ID, not draft ID', () {
    final binding = {
      'scope': ['it_business', 'createShout', 'draft'],
      'timedKey': 'op1_1796660000_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    };
    // Independent SHA-256 vector calculated by Node createHash, as on server.
    expect(
      publishedShoutId('it_business', binding),
      'c1bd9744eaaadd4aa89acf4cdbdfa87abdaaafedee3f7e2f036a40fad67e336e',
    );
    for (final invalid in [
      <String, dynamic>{},
      {
        ...binding,
        'scope': ['other', 'createShout', 'draft'],
      },
      {
        ...binding,
        'scope': ['it_business', 'deleteShout', 'draft'],
      },
      {...binding, 'timedKey': 'draft'},
    ]) {
      expect(() => publishedShoutId('it_business', invalid), throwsStateError);
    }
  });
  test(
    'read-only preview appears before slow refresh and clears on deliberate refresh',
    () async {
      final page = Completer<void>();
      refresh = () => page.future;
      final done = controller.confirmed('business', 'new');
      await Future<void>.delayed(Duration.zero);
      expect(controller.item?.id, 'new');
      expect(refreshes, 1);
      controller.clear();
      page.complete();
      await done;
      expect(controller.item, isNull);
      expect(controller.needsRefresh, isFalse);
    },
  );
  test(
    'both failed reads complete without converting acknowledged write to failure',
    () async {
      loader = (_, _) async => throw StateError('offline');
      refresh = () async => throw StateError('offline');
      await controller.confirmed('business', 'new');
      await controller.resume();
      expect(errors.toSet(), {'preview', 'refresh'});
      expect(refreshes, 1);
      expect(controller.item, isNull);
    },
  );
  test('refresh failure keeps verified preview and does not retry', () async {
    refresh = () async => throw StateError('offline');
    await controller.confirmed('business', 'new');
    await controller.resume();
    expect(controller.item?.id, 'new');
    expect(refreshes, 1);
  });
  test('missing, foreign and expired source cannot become preview', () async {
    for (final value in [
      null,
      post('wrong'),
      post('new', author: 'other'),
      post('new', end: DateTime.now().subtract(const Duration(seconds: 1))),
    ]) {
      loader = (_, _) async => value;
      await controller.confirmed('business', 'new');
      expect(controller.item, isNull);
    }
  });
  test('manual refresh invalidates late source read', () async {
    final source = Completer<Post?>();
    loader = (_, _) => source.future;
    final done = controller.confirmed('business', 'new');
    controller.clear();
    source.complete(post('new'));
    await done;
    expect(controller.item, isNull);
  });
  test(
    'account switch invalidates in-flight source and existing preview',
    () async {
      await controller.confirmed('business', 'old');
      viewer = 'other';
      expect(controller.item, isNull);
      expect(controller.needsRefresh, isFalse);
      viewer = 'business';
      final source = Completer<Post?>();
      loader = (_, _) => source.future;
      final done = controller.confirmed('business', 'new');
      viewer = 'other';
      source.complete(post('new'));
      await done;
      expect(controller.item, isNull);
    },
  );
  test(
    'newer confirmation supersedes old read and serializes refreshes',
    () async {
      final source = Completer<Post?>(), page = Completer<void>();
      loader = (_, id) => id == 'old' ? source.future : Future.value(post(id));
      refresh = () => refreshes == 1 ? page.future : Future.value();
      final old = controller.confirmed('business', 'old');
      await controller.confirmed('business', 'new');
      expect(controller.item?.id, 'new');
      expect(refreshes, 1);
      source.complete(post('old'));
      page.complete();
      await old;
      await Future<void>.delayed(Duration.zero);
      expect(controller.item?.id, 'new');
      expect(refreshes, 2);
    },
  );
  test('hidden feed resumes one refresh and no focus retry', () async {
    active = false;
    await controller.confirmed('business', 'new');
    expect(refreshes, 0);
    expect(controller.needsRefresh, isTrue);
    active = true;
    await controller.resume();
    await controller.resume();
    expect(refreshes, 1);
    expect(controller.item?.id, 'new');
  });
  test('suspending an in-flight refresh defers exactly once', () async {
    refresh = () async {
      if (refreshes == 1) {
        active = false;
        controller.deferRefresh();
      }
    };
    await controller.confirmed('business', 'new');
    expect(controller.needsRefresh, isTrue);
    expect(refreshes, 1);
    active = true;
    await controller.resume();
    expect(refreshes, 2);
  });
  test('confirmed deletion removes only the selected source', () async {
    await controller.confirmed('business', 'new');
    controller.remove('other');
    expect(controller.item?.id, 'new');
    controller.remove('new');
    expect(controller.item, isNull);
  });
  test(
    'lost acknowledgement retries original timed key; view failure never republishes',
    () async {
      final attempt = TimedOperationAttempt(), persisted = <String>{};
      var sends = 0;
      final gateway = TimedOperationGateway(
        currentUserId: () => viewer,
        issuedAt: (_) async =>
            DateTime.fromMillisecondsSinceEpoch(1796660000000),
        newNonce: () => 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        send: (action, payload) async {
          sends++;
          persisted.add(payload['idempotencyKey'] as String);
          if (sends == 1) throw StateError('lost ACK');
        },
      );
      Future<void> publish() async {
        await gateway.call(
          attempt: attempt,
          userId: 'business',
          operation: 'createShout',
          payload: {
            'idempotencyKey': 'draft',
            'expectedUserId': 'business',
            'title': 'Example',
          },
        );
        await controller.confirmed(
          'business',
          publishedShoutId('business', attempt.exportBinding()),
        );
      }

      await expectLater(publish(), throwsStateError);
      expect(controller.item, isNull);
      expect(refreshes, 0);
      refresh = () async => throw StateError('view offline');
      await publish();
      expect(persisted.length, 1);
      expect(sends, 2);
      expect(refreshes, 1);
    },
  );
  testWidgets(
    'exact expiry removes preview without another publication or refresh',
    (tester) async {
      loader = (_, id) async =>
          post(id, end: DateTime.now().add(const Duration(milliseconds: 20)));
      await controller.confirmed('business', 'new');
      expect(controller.item, isNotNull);
      await tester.pump(const Duration(milliseconds: 21));
      expect(controller.item, isNull);
      expect(refreshes, 1);
    },
  );
  test('disposed controller cannot receive delayed source', () async {
    final source = Completer<Post?>();
    loader = (_, _) => source.future;
    final done = controller.confirmed('business', 'new');
    controller.dispose();
    source.complete(post('new'));
    await done;
    // Avoid a second dispose from the shared tearDown.
    controller = PublishedFeed<Post>(
      currentUserId: () => null,
      active: () => false,
      load: (_, _) async => null,
      refresh: () async {},
      available: (_, _, _) => false,
      expiresAt: (p) => p.end,
    );
  });

  for (final theme in [ThemeData.light(), ThemeData.dark()]) {
    testWidgets(
      'preview precedes filtered rows, never duplicates, and new publication scrolls up (${theme.brightness})',
      (tester) async {
        final scroll = ScrollController();
        addTearDown(scroll.dispose);
        Shout row(int i) => Shout(
          id: '$i',
          author: 'Author',
          title: 'Card $i',
          text: 'Body',
          categories: ['Dotaz'],
          distanceKm: i.toDouble(),
          createdAt: DateTime.now(),
          expiresAt: DateTime.now().add(const Duration(hours: 48)),
        );
        final rows = List.generate(30, row), own = row(99);
        Widget view(Shout? p, {bool movement = true}) => MaterialApp(
          theme: theme,
          locale: const Locale('cs'),
          localizationsDelegates: appLocalizationDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: FeedPage(
              shouts: [own, ...rows],
              publishedShout: p,
              isLoading: false,
              promotionShouts: [own],
              onSave: (_) {},
              onReaction: (_, {required bool like}) async {},
              onNotifications: () {},
              showNotifications: false,
              filters: FeedFilters()
                ..radius = 1
                ..selectedCategory = 'Pomoc',
              followedUserIds: {},
              spatial: SpatialFeedPresentation(
                scrollController: scroll,
                movementEnabled: movement,
                refresh: () {},
                changeFilters: (_) {},
                prefetch: () {},
                loadMore: () {},
                hasMore: false,
                loadingMore: false,
                refreshing: false,
                card: (s) => SizedBox(height: 110, child: Text(s.title)),
              ),
            ),
          ),
        );
        await tester.pumpWidget(view(null));
        await tester.pumpAndSettle();
        scroll.jumpTo(1200);
        await tester.pump();
        await tester.pumpWidget(view(own));
        await tester.pumpAndSettle();
        expect(scroll.offset, closeTo(0, 0.1));
        expect(find.text('Právě publikováno'), findsOneWidget);
        expect(find.text('Card 99'), findsOneWidget);
        // Discarding the temporary section returns the card to ordinary order.
        await tester.pumpWidget(view(null));
        await tester.pumpAndSettle();
        expect(find.text('Právě publikováno'), findsNothing);
        expect(find.text('Card 99'), findsOneWidget);
      },
    );
    testWidgets(
      'a publication outside current filters is separate from an empty server page (${theme.brightness})',
      (tester) async {
        final scroll = ScrollController();
        addTearDown(scroll.dispose);
        final own = Shout(
          id: 'own',
          author: 'Business',
          title: 'New own post',
          text: 'Confirmed',
          categories: ['Dotaz'],
          distanceKm: 30,
          createdAt: DateTime.now(),
          expiresAt: DateTime.now().add(const Duration(hours: 48)),
        );
        await tester.pumpWidget(
          MaterialApp(
            theme: theme,
            locale: const Locale('cs'),
            localizationsDelegates: appLocalizationDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Scaffold(
              body: FeedPage(
                shouts: const [],
                publishedShout: own,
                isLoading: false,
                filters: FeedFilters()
                  ..radius = 1
                  ..selectedCategory = 'Pomoc',
                followedUserIds: {},
                onSave: (_) {},
                onReaction: (_, {required bool like}) async {},
                onNotifications: () {},
                showNotifications: false,
                spatial: SpatialFeedPresentation(
                  scrollController: scroll,
                  refresh: () {},
                  changeFilters: (_) {},
                  prefetch: () {},
                  loadMore: () {},
                  hasMore: false,
                  loadingMore: false,
                  refreshing: false,
                  card: (s) => Text(s.title),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Právě publikováno'), findsOneWidget);
        expect(find.text('New own post'), findsOneWidget);
        expect(find.text('Hledat ve větším okolí?'), findsNothing);
      },
    );
  }
  for (final language in AppLocalizations.supportedLocales.map(
    (l) => l.languageCode,
  )) {
    test(
      'published heading is translated for $language',
      () => expect(publishedFeedLabels[language], isNotEmpty),
    );
  }
}
