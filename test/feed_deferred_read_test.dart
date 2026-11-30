import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_body_cache.dart';
import 'package:shoutout/feed_delta_client.dart';
import 'package:shoutout/feed_page_gateway.dart';
import 'package:shoutout/feed_session.dart';
import 'package:shoutout/read_state_store.dart';
import 'package:shoutout/read_sync_controller.dart';
import 'package:shoutout/read_tracking_controller.dart';

const nearest = SpatialFeedContext(
  latitude: 50,
  longitude: 14,
  radiusKm: 50,
  order: 'nearest',
);

class ReadFeedScenario {
  final now = DateTime.utc(2030), scope = ReadScope('project', 'viewer');
  late final store = MemoryReadStateStore(scope);
  late final ReadSessions sessions;
  final availability = <String, String>{};
  final contents = <String, ReadContent>{};
  final publicBodies = <String, Map<String, dynamic>>{};
  final cloudRead = <String>{};
  final uploads = <List<String>>[];
  final published = <String>[];
  String? viewer = 'viewer';
  bool offline = false, malformed = false, alwaysDefer = false;
  bool loseResponse = false;
  int selectionCalls = 0, restarts = 0;
  Completer<void>? uploadGate;
  Completer<void>? uploadEntered;

  ReadContent content(int i) {
    publicBodies.putIfAbsent(
      'item-$i',
      () => {'title': 'Title $i', 'text': 'Body'},
    );
    return contents.putIfAbsent(
      'item-$i',
      () => ReadContent(
        shoutId: 'item-$i',
        title: 'Title $i',
        text: 'Body',
        expiresAt: now.add(const Duration(days: 1)),
      ),
    );
  }

  Future<Object?> upload(Map<String, Object?> request) async {
    final rows = (request['items'] as List).cast<Map>();
    uploads.add(rows.map((row) => row['shoutId'] as String).toList());
    if (uploadGate != null) {
      uploadEntered?.complete();
      await uploadGate!.future;
    }
    if (offline) throw StateError('Offline');
    final items = rows.map((row) {
      final accepted = availability[row['shoutId']] == 'active' && !alwaysDefer;
      if (accepted) cloudRead.add(row['shoutId'] as String);
      return {...row, 'status': accepted ? 'accepted' : 'deferred'};
    }).toList();
    if (loseResponse) {
      loseResponse = false;
      throw StateError('Lost response');
    }
    return {
      'version': 1,
      'revision': cloudRead.length,
      'items': malformed ? [] : items,
    };
  }

  Future<void> initialize(List<ReadContent> queued) async {
    for (final row in queued) {
      await store.put(row, now);
    }
    sessions = ReadSessions(
      storeFactory: (_) => store,
      syncFactory: (owner, disk, accept) => ReadSyncController(
        scope: owner,
        store: disk,
        currentScope: () => sessions.value?.scope,
        clock: () => now,
        upload: upload,
        download: (_) async {
          if (offline) throw StateError('Offline');
          return {
            'version': 1,
            'revision': cloudRead.length,
            'next': null,
            'items': [
              for (final id in cloudRead)
                {
                  ...ReadUpload(
                    contents[id]!,
                    now.millisecondsSinceEpoch,
                  ).toPayload(),
                  'retainUntil':
                      contents[id]!.retainUntil.millisecondsSinceEpoch,
                  'confirmedAt': now.millisecondsSinceEpoch,
                },
            ],
          };
        },
        onMerged: accept,
      ),
    );
    sessions.configure('project');
    sessions.retainViewer('viewer');
    await sessions.synchronizeForFeed('viewer');
    addTearDown(sessions.dispose);
  }

  Map<String, dynamic> reply(List<ReadContent> rows, {String? next}) {
    final sorted = [...rows]
      ..sort(
        (a, b) => (cloudRead.contains(a.shoutId) ? 1 : 0).compareTo(
          cloudRead.contains(b.shoutId) ? 1 : 0,
        ),
      );
    final end = now.add(const Duration(hours: 1)).millisecondsSinceEpoch;
    final bodies = <Map<String, dynamic>>[],
        descriptors = <Map<String, dynamic>>[];
    for (final row in sorted) {
      final body = publicBodies[row.shoutId]!, version = feedBodyVersion(body);
      bodies.add({'id': row.shoutId, 'bodyVersion': version, 'body': body});
      descriptors.add({
        'id': row.shoutId,
        'bodyVersion': version,
        'selectionVersion': 'a' * 64,
        'frozenContentHash': row.contentHash,
        'read': cloudRead.contains(row.shoutId),
        'distanceKm': 1.0,
        'state': {
          'schema': 1,
          'bodyVersion': version,
          'authorId': 'writer',
          'status': 'active',
          'createdAt': now.millisecondsSinceEpoch - 1,
          'expiresAt': row.expiresAt.millisecondsSinceEpoch,
          'selectionVersion': 'a' * 64,
          'revision': 1,
          'likesCount': 0,
          'dislikesCount': 0,
          'commentsCount': 0,
          'savesCount': 0,
        },
      });
    }
    return {
      'version': 2,
      'state': 'ready',
      'baseline': 'snapshot-$selectionCalls',
      'expiresAt': end,
      'next': next,
      'readOrdering': 'unread-first',
      'bodyPage': {
        'schema': 1,
        'project': 'project',
        'uid': 'viewer',
        'context': 'ctx',
        'generation': 'g',
        'incarnation': '[1,0]',
        'expiresAt': end,
        'token': 'proof',
        'unreadFirst': true,
        'live': {
          'project': 'project',
          'uid': 'viewer',
          'generation': 'g',
          'incarnation': '[1,0]',
          'mode': 'card-v1',
          'revision': 1,
        },
        'rows': descriptors,
        'bodies': bodies,
      },
    };
  }

  FeedPageGateway<Map<String, dynamic>> gateway(
    List<ReadContent> rows, {
    String? next,
    Future<void> Function()? beforeSelect,
    bool legacy = false,
  }) {
    Future<Object?> select(Map<String, Object?> _) async {
      selectionCalls++;
      await beforeSelect?.call();
      final response = reply(rows, next: next);
      if (!legacy) return response;
      final page = response['bodyPage'] as Map;
      return {
        for (final key in [
          'version',
          'state',
          'baseline',
          'expiresAt',
          'next',
          'readOrdering',
        ])
          key: key == 'version' ? 1 : response[key],
        'items': [
          for (final descriptor in page['rows'] as List)
            {
              'id': descriptor['id'],
              'read': descriptor['read'],
              'distanceKm': descriptor['distanceKm'],
              'data': {
                ...publicBodies[descriptor['id']]!,
                ...descriptor['state'] as Map,
              },
            },
        ],
      };
    }

    final client = FeedDeltaClient(
      project: 'project',
      currentUserId: () => viewer,
      cache: FeedBodyCache(clock: () => now.millisecondsSinceEpoch),
      send: select,
    );
    final gateway = FeedPageGateway<Map<String, dynamic>>(
      currentUserId: () => viewer,
      unreadFirst: true,
      decodeItem: (row) => row,
      send: legacy ? select : client.load,
      confirmReadPage: (uid, items, {required retryAvailable}) async {
        await sessions.confirmFeedPage(uid, [
          for (final item in items.where((item) => item['read'] != true))
            ReadContent(
              shoutId: item['id'] as String,
              title: (item['data'] as Map)['title'] as String,
              text: (item['data'] as Map)['text'] as String,
              expiresAt: DateTime.fromMillisecondsSinceEpoch(
                (item['data'] as Map)['expiresAt'] as int,
              ),
            ),
        ], retryAvailable: retryAvailable);
        published.addAll(items.map((row) => row['id'] as String));
      },
      restartReadBoundary: (uid) async {
        restarts++;
        await sessions.synchronizeForFeed(uid);
      },
    );
    addTearDown(gateway.dispose);
    return gateway;
  }
}

void main() {
  for (final unavailable in ['deleted', 'hidden', 'blocked', 'missing']) {
    test(
      '$unavailable deferred reading preserves retry without blocking available feed',
      () async {
        final s = ReadFeedScenario(),
            old = s.content(0),
            visible = s.content(1);
        s.availability[old.shoutId] = unavailable;
        await s.initialize([old]);
        expect(s.sessions.value!.sync!.synchronizationComplete, isFalse);
        final page = await s.gateway([visible]).load(nearest, null);
        expect(page.items.single['id'], visible.shoutId);
        expect(s.restarts, 0);
        expect(await s.store.contains(old, s.now), isTrue);
        expect(
          (await s.store.pending(
            s.now.add(const Duration(minutes: 1)),
          )).single.content.key,
          old.key,
        );
      },
    );
  }
  test(
    'restored read is confirmed and new snapshot ordered before page publication',
    () async {
      final s = ReadFeedScenario(),
          restored = s.content(0),
          unread = s.content(1);
      await s.initialize([restored]);
      s.availability[restored.shoutId] = 'active';
      final page = await s.gateway([restored, unread]).load(nearest, null);
      expect(s.restarts, 1);
      expect(s.selectionCalls, 2);
      expect(page.items.map((row) => row['id']), [
        unread.shoutId,
        restored.shoutId,
      ]);
      expect(page.items.map((row) => row['read']), [false, true]);
      expect(s.published, [unread.shoutId, restored.shoutId]);
      expect(await s.store.pending(s.now), isEmpty);
      expect(await s.store.contains(restored, s.now), isTrue);
    },
  );
  test('later local reading stays outside the captured boundary', () async {
    final s = ReadFeedScenario(), old = s.content(0), newRead = s.content(1);
    await s.initialize([old]);
    await s.store.put(newRead, s.now);
    s.availability[newRead.shoutId] = 'active';
    final before = s.uploads.length;
    final page = await s.gateway([newRead]).load(nearest, null);
    expect(page.items.single['read'], isFalse);
    expect(s.uploads.length, before);
    expect(s.restarts, 0);
    expect(await s.store.contains(newRead, s.now), isTrue);
  });
  test(
    'changed content identity cannot acknowledge a deferred old version',
    () async {
      final s = ReadFeedScenario(), old = s.content(0);
      await s.initialize([old]);
      final edited = ReadContent(
        shoutId: old.shoutId,
        title: 'Changed',
        text: 'Body',
        expiresAt: old.expiresAt,
      );
      s.publicBodies[old.shoutId] = {'title': 'Changed', 'text': 'Body'};
      s.availability[old.shoutId] = 'active';
      final page = await s.gateway([edited]).load(nearest, null);
      expect(page.items.single['read'], isFalse);
      expect(s.restarts, 0);
      expect(
        (await s.store.pending(
          s.now.add(const Duration(minutes: 1)),
        )).single.content.key,
        old.key,
      );
    },
  );
  test(
    'persistent visibility race stops after one restart and preserves old feed',
    () async {
      final s = ReadFeedScenario(), row = s.content(0), visible = s.content(1);
      await s.initialize([row]);
      final selected = [visible];
      s.alwaysDefer = true;
      final gateway = s.gateway(selected);
      final session =
          FeedSessionController<Map<String, dynamic>, SpatialFeedContext>(
            load: gateway.load,
            idOf: (row) => row['id'] as String,
          );
      addTearDown(session.dispose);
      await session.refresh(nearest);
      selected
        ..clear()
        ..add(row);
      await expectLater(
        session.refresh(nearest),
        throwsA(isA<FeedSessionExpired>()),
      );
      expect(s.restarts, 1);
      expect(s.selectionCalls, 3);
      expect(s.published, [visible.shoutId]);
      expect(session.items.single['id'], visible.shoutId);
      expect(await s.store.contains(row, s.now), isTrue);
    },
  );
  for (final failure in ['offline', 'malformed', 'lost-response']) {
    test(
      '$failure during restored confirmation never commits page or clears pending read',
      () async {
        final s = ReadFeedScenario(), row = s.content(0);
        await s.initialize([row]);
        s.availability[row.shoutId] = 'active';
        s.offline = failure == 'offline';
        s.malformed = failure == 'malformed';
        s.loseResponse = failure == 'lost-response';
        await expectLater(
          s.gateway([row]).load(nearest, null),
          throwsStateError,
        );
        expect(s.restarts, 0);
        expect(s.published, isEmpty);
        expect(
          (await s.store.pending(
            s.now.add(const Duration(minutes: 1)),
          )).single.content.key,
          row.key,
        );
        expect(await s.store.contains(row, s.now), isTrue);
        if (failure == 'lost-response') {
          await s.sessions.synchronizeForFeed('viewer');
          final recovered = await s.gateway([row]).load(nearest, null);
          expect(recovered.items.single['read'], isTrue);
        }
      },
    );
  }
  test(
    '50 restored bodies use 32/18 batches, other unavailable reading is retained',
    () async {
      final s = ReadFeedScenario(),
          rows = [for (var i = 0; i < 51; i++) s.content(i)];
      await s.initialize(rows);
      for (final row in rows.take(50)) {
        s.availability[row.shoutId] = 'active';
      }
      final initial = s.uploads.length;
      final page = await s.gateway(rows.take(50).toList()).load(nearest, null);
      expect(s.uploads.skip(initial).map((rows) => rows.length), [32, 18]);
      expect(page.items.every((row) => row['read'] == true), isTrue);
      expect(
        (await s.store.pending(
          s.now.add(const Duration(minutes: 1)),
        )).single.content.key,
        rows.last.key,
      );
    },
  );
  test(
    'account change during confirmation rejects late acknowledgement',
    () async {
      final s = ReadFeedScenario(), row = s.content(0);
      await s.initialize([row]);
      s.availability[row.shoutId] = 'active';
      s.uploadGate = Completer<void>();
      s.uploadEntered = Completer<void>();
      final pending = s.gateway([row]).load(nearest, null);
      final rejected = expectLater(pending, throwsStateError);
      await s.uploadEntered!.future;
      s.viewer = 'other';
      s.sessions.retainViewer(null);
      s.uploadGate!.complete();
      await rejected;
      expect(s.published, isEmpty);
    },
  );
  test(
    'a continuation is invalidated without restarting or replacing existing cards',
    () async {
      final s = ReadFeedScenario(), old = s.content(0), first = s.content(1);
      await s.initialize([old]);
      final gateway = s.gateway([first], next: 'next');
      final page = await gateway.load(nearest, null);
      final before = s.uploads.length;
      final second = s.gateway([old]);
      await expectLater(
        second.load(nearest, page.next),
        throwsA(isA<FeedSessionExpired>()),
      );
      expect(s.restarts, 0);
      expect(s.uploads.length, before);
      expect(page.items.single['id'], first.shoutId);
    },
  );
  test('failed full download still blocks a new baseline', () async {
    final s = ReadFeedScenario();
    await s.initialize([]);
    s.offline = true;
    await expectLater(
      s.sessions.synchronizeForFeed('viewer'),
      throwsStateError,
    );
    expect(s.sessions.value!.sync!.feedSnapshotReady, isFalse);
  });

  test(
    'compatible V1 bodies receive the same restored-read boundary',
    () async {
      final s = ReadFeedScenario(), row = s.content(0);
      await s.initialize([row]);
      s.availability[row.shoutId] = 'active';
      final page = await s.gateway([row], legacy: true).load(nearest, null);
      expect(page.items.single['read'], isTrue);
      expect(s.restarts, 1);
    },
  );

  test(
    'movement requires refresh rather than replacing the frozen scroll context',
    () async {
      final s = ReadFeedScenario(), row = s.content(0);
      await s.initialize([row]);
      s.availability[row.shoutId] = 'active';
      final before = s.uploads.length;
      await expectLater(
        s.gateway([row]).recenter(nearest, 'proof', previous: nearest),
        throwsA(isA<FeedSessionExpired>()),
      );
      expect(s.restarts, 0);
      expect(s.uploads.length, before);
      expect(s.published, isEmpty);
    },
  );

  test(
    'a newer full sync invalidates an in-flight page confirmation',
    () async {
      final s = ReadFeedScenario(), row = s.content(0);
      await s.initialize([row]);
      s.availability[row.shoutId] = 'active';
      s.uploadGate = Completer<void>();
      s.uploadEntered = Completer<void>();
      final pending = s.gateway([row]).load(nearest, null);
      await s.uploadEntered!.future;
      await s.sessions.synchronizeForFeed('viewer');
      s.uploadGate!.complete();
      s.uploadGate = null;
      final page = await pending;
      expect(page.items.single['read'], isTrue);
      expect(s.restarts, 1);
      expect(s.published, [row.shoutId]);
      expect(
        (await s.store.pending(
          s.now.add(const Duration(minutes: 1)),
        )).single.content.key,
        row.key,
      );
    },
  );
}
