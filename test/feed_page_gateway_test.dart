import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_page_gateway.dart';
import 'package:shoutout/feed_session.dart';

const near = SpatialFeedContext(
  latitude: 50,
  longitude: 14,
  radiusKm: 5,
  order: 'nearest',
);
const far = SpatialFeedContext(
  latitude: 50,
  longitude: 14,
  radiusKm: 20,
  order: 'nearest',
);
Map<String, Object?> reply(
  List<String> ids, {
  String? next,
  String baseline = 'snapshot',
  String state = 'ready',
}) => {
  'version': 1,
  'state': state,
  'baseline': baseline,
  'expiresAt': 3600000,
  'items': ids.map((id) => {'id': id}).toList(),
  'next': next,
};

void main() {
  test(
    'only the new nearest client advertises confirmed B3 capability',
    () async {
      for (final enabled in [false, true]) {
        final requests = <Map<String, Object?>>[];
        final gateway = FeedPageGateway<String>(
          unreadFirst: enabled,
          currentUserId: () => 'reader',
          decodeItem: (r) => r['id'] as String,
          send: (r) async {
            requests.add(r);
            return {...reply([]), if (enabled) 'readOrdering': 'unread-first'};
          },
        );
        await gateway.load(near, null);
        expect(
          (requests.single['context'] as Map)['readPolicy'],
          enabled ? 'confirmed-v1' : isNull,
        );
        gateway.dispose();
      }
    },
  );

  test(
    'B3 rejects an unread row after the read group even on a later page',
    () async {
      final gateway = FeedPageGateway<String>(
        unreadFirst: true,
        currentUserId: () => 'reader',
        decodeItem: (r) => r['id'] as String,
        send: (request) async => {
          ...reply([
            'one',
          ], next: request.containsKey('cursor') ? null : 'next'),
          'readOrdering': 'unread-first',
          'items': [
            {'id': 'one', 'read': !request.containsKey('cursor')},
          ],
        },
      );
      final first = await gateway.load(near, null);
      await expectLater(gateway.load(near, first.next), throwsStateError);
      gateway.dispose();
    },
  );

  test(
    'B3 requires server confirmation of frozen groups, with old list preserved on failure',
    () async {
      var valid = true;
      final gateway = FeedPageGateway<String>(
        unreadFirst: true,
        currentUserId: () => 'reader',
        decodeItem: (r) => r['id'] as String,
        send: (_) async => {
          ...reply(['one']),
          if (valid) 'readOrdering': 'unread-first',
          'items': [
            {'id': 'one', 'read': false},
          ],
        },
      );
      final session = FeedSessionController<String, SpatialFeedContext>(
        load: gateway.load,
        idOf: (id) => id,
      );
      await session.refresh(near);
      valid = false;
      await expectLater(session.refresh(near), throwsStateError);
      expect(session.items, ['one']);
      gateway.dispose();
      session.dispose();
    },
  );

  test(
    'preparation stays internal and 50 + 50 + 20 uses one prefetched batch without duplicates',
    () async {
      final sent = <Map<String, Object?>>[];
      final pages = [
        reply([], state: 'preparing', next: 'prepared'),
        reply(List.generate(50, (i) => '$i'), next: 'second'),
        reply(List.generate(50, (i) => '${i + 50}'), next: 'third'),
        reply(List.generate(20, (i) => '${i + 100}')),
      ];
      final gateway = FeedPageGateway<String>(
        currentUserId: () => 'reader',
        decodeItem: (item) => item['id'] as String,
        send: (payload) async {
          sent.add(payload);
          return pages.removeAt(0);
        },
      );
      final controller = FeedSessionController<String, SpatialFeedContext>(
        load: gateway.load,
        idOf: (id) => id,
      );
      await controller.refresh(near);
      expect(controller.items.length, 50);
      expect(sent.length, 2);
      expect(sent.first['context'], near.toPayload());
      expect(sent[1]['context'], isNull);
      expect(sent[1]['cursor'], 'prepared');
      await controller.prefetch();
      expect(controller.items.length, 50);
      expect(sent.length, 3);
      await controller.loadMore();
      expect(controller.items.length, 100);
      expect(sent.length, 3);
      await controller.loadMore();
      expect(controller.items, List.generate(120, (i) => '$i'));
      expect(sent.length, 4);
      expect(controller.hasMore, isFalse);
      controller.dispose();
      gateway.dispose();
    },
  );

  test(
    'failed filter/refresh preserves previous cards and context; duplicate refresh shares a flight',
    () async {
      final pending = Completer<Object?>();
      var calls = 0;
      final gateway = FeedPageGateway<String>(
        currentUserId: () => 'reader',
        decodeItem: (item) => item['id'] as String,
        send: (_) {
          calls++;
          return calls == 1
              ? pending.future
              : Future.error(StateError('network'));
        },
      );
      final controller = FeedSessionController<String, SpatialFeedContext>(
        load: gateway.load,
        idOf: (id) => id,
      );
      final first = controller.refresh(near),
          duplicate = controller.refresh(near);
      expect(identical(first, duplicate), isTrue);
      pending.complete(reply(['visible'], next: 'more'));
      await first;
      await expectLater(controller.refresh(far), throwsStateError);
      expect(controller.items, ['visible']);
      expect(controller.context, near);
      expect(calls, 2);
      controller.dispose();
      gateway.dispose();
    },
  );

  test(
    'cursor cannot cross account or filter context and invalid use starts no new request',
    () async {
      String? uid = 'reader';
      var calls = 0;
      final gateway = FeedPageGateway<String>(
        currentUserId: () => uid,
        decodeItem: (item) => item['id'] as String,
        send: (_) async {
          calls++;
          return reply(['one'], next: 'continuation');
        },
      );
      final first = await gateway.load(near, null);
      await expectLater(gateway.load(far, first.next), throwsStateError);
      uid = 'another';
      await expectLater(gateway.load(near, first.next), throwsStateError);
      expect(calls, 1);
      gateway.dispose();
    },
  );

  test(
    'preparation has a finite request budget and cannot return a false empty completed page',
    () async {
      var calls = 0;
      final gateway = FeedPageGateway<String>(
        currentUserId: () => 'reader',
        decodeItem: (item) => item['id'] as String,
        maxPreparationRequests: 2,
        send: (_) async =>
            reply([], state: 'preparing', next: 'work-${++calls}'),
      );
      final controller = FeedSessionController<String, SpatialFeedContext>(
        load: gateway.load,
        idOf: (id) => id,
      );
      await expectLater(controller.refresh(near), throwsStateError);
      expect(calls, 2);
      expect(controller.context, isNull);
      expect(controller.items, isEmpty);
      controller.dispose();
      gateway.dispose();
    },
  );

  test(
    'malformed/oversized and nonadvancing responses are rejected instead of truncated',
    () async {
      final malformed = [
        reply(List.generate(51, (i) => '$i')),
        reply(['private-partial'], state: 'preparing', next: 'work'),
        reply([], state: 'preparing'),
        {...reply([]), 'version': 2},
        {...reply([]), 'next': ''},
      ];
      for (final response in malformed) {
        final gateway = FeedPageGateway<String>(
          currentUserId: () => 'reader',
          decodeItem: (item) => item['id'] as String,
          send: (_) async => response,
        );
        await expectLater(gateway.load(near, null), throwsStateError);
        gateway.dispose();
      }
      final gateway = FeedPageGateway<String>(
        currentUserId: () => 'reader',
        decodeItem: (item) => item['id'] as String,
        send: (_) async => reply(['one'], next: 'same'),
      );
      final first = await gateway.load(near, null);
      await expectLater(gateway.load(near, first.next), throwsStateError);
      gateway.dispose();
    },
  );

  test(
    'leaving feed cancels pending work but preserves cards and permits an immediate fresh attempt',
    () async {
      final pending = Completer<Object?>();
      var calls = 0;
      final gateway = FeedPageGateway<String>(
        currentUserId: () => 'reader',
        decodeItem: (item) => item['id'] as String,
        send: (_) {
          calls++;
          return calls == 2
              ? pending.future
              : Future.value(reply(['page-$calls'], next: 'next-$calls'));
        },
      );
      final controller = FeedSessionController<String, SpatialFeedContext>(
        load: gateway.load,
        idOf: (id) => id,
      );
      await controller.refresh(near);
      final stale = controller.refresh(near);
      final failed = expectLater(stale, throwsStateError);
      gateway.cancelPending();
      controller.cancelPending();
      controller.setActive(false);
      expect(controller.items, ['page-1']);
      controller.setActive(true);
      await controller.refresh(near);
      pending.complete(reply(['stale']));
      await failed;
      expect(controller.items, ['page-3']);
      expect(controller.context, near);
      controller.dispose();
      gateway.dispose();
    },
  );

  for (final duringPreparation in [true, false]) {
    test(
      'refresh retires a pending append before its first request, '
      'old page arrives ${duringPreparation ? "during preparation" : "during the new append"}',
      () async {
        final oldPage = Completer<Object?>();
        final newPage = Completer<Object?>();
        final requests = <Object?>[];
        final gateway = FeedPageGateway<String>(
          currentUserId: () => 'reader',
          decodeItem: (item) => item['id'] as String,
          send: (request) async {
            final cursor = request['cursor'];
            requests.add(cursor);
            if (cursor == 'old-next') return oldPage.future;
            if (cursor == 'new-next') return newPage.future;
            final id = requests.length == 1 ? 'old' : 'new';
            return reply([id], next: '$id-next', baseline: id);
          },
        );
        addTearDown(gateway.dispose);
        final changes = <bool>[];
        late final FeedSessionController<String, SpatialFeedContext> controller;
        controller = FeedSessionController(
          load: gateway.load,
          idOf: (id) => id,
          onChanged: () => changes.add(controller.isLoadingMore),
        );
        addTearDown(controller.dispose);
        await controller.refresh(near);
        final stale = expectLater(controller.loadMore(), throwsStateError);
        expect(controller.isLoadingMore, isTrue);
        await Future<void>.value();
        expect(changes.last, isTrue);
        gateway.cancelPending();
        controller.cancelPending();
        expect(controller.isLoadingMore, isFalse);
        Future<void> finishOldPage() async {
          oldPage.complete(reply(['stale'], baseline: 'old'));
          await stale;
          expect(controller.hasPreparedPage, isFalse);
        }

        if (duringPreparation) await finishOldPage();
        expect(controller.items, ['old']);
        await controller.refresh(near);
        expect(controller.isLoadingMore, isFalse);
        final current = controller.loadMore();
        if (!duringPreparation) await finishOldPage();
        expect(controller.isLoadingMore, isTrue);
        expect(controller.items, ['new']);
        newPage.complete(reply(['next'], baseline: 'new'));
        await current;
        expect(controller.isLoadingMore, isFalse);
        expect(changes.last, isFalse);
        expect(controller.items, ['new', 'next']);
        expect(requests, [null, 'old-next', null, 'new-next']);
      },
    );
  }

  test(
    'server expiry marks the session for refresh without discarding existing cards',
    () async {
      var calls = 0;
      final gateway = FeedPageGateway<String>(
        currentUserId: () => 'reader',
        decodeItem: (item) => item['id'] as String,
        send: (_) async {
          if (++calls > 1) throw const FeedSessionExpired();
          return reply(['visible'], next: 'next');
        },
      );
      final controller = FeedSessionController<String, SpatialFeedContext>(
        load: gateway.load,
        idOf: (id) => id,
      );
      await controller.refresh(near);
      await expectLater(
        controller.loadMore(),
        throwsA(isA<FeedSessionExpired>()),
      );
      expect(controller.needsRefresh, isTrue);
      expect(controller.items, ['visible']);
      expect(controller.hasMore, isFalse);
      controller.dispose();
      gateway.dispose();
    },
  );
}
