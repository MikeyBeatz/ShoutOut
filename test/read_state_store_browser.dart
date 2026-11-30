// Explicit Chrome suite; excluded from the native *_test.dart discovery.
import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';

import 'package:test/test.dart';
import 'package:web/web.dart' as web;
import 'package:shoutout/indexed_read_state_store.dart';
import 'package:shoutout/read_state_store.dart';
import 'package:shoutout/read_sync_controller.dart';

Future<web.IDBDatabase> open(String name) {
  final done = Completer<web.IDBDatabase>(),
      request = web.window.indexedDB.open(name);
  request.onsuccess = ((web.Event _) {
    done.complete(request.result as web.IDBDatabase);
  }).toJS;
  request.onerror = ((web.Event _) {
    done.completeError(StateError('Test database open'));
  }).toJS;
  return done.future;
}

Future<void> mutate(
  String name,
  void Function(web.IDBObjectStore) action,
) async {
  final db = await open(name),
      tx = db.transaction('records'.toJS, 'readwrite'),
      done = Completer<void>();
  tx.oncomplete = ((web.Event _) {
    done.complete();
  }).toJS;
  tx.onabort = ((web.Event _) {
    if (!done.isCompleted) done.completeError(StateError('Test transaction'));
  }).toJS;
  action(tx.objectStore('records'));
  await done.future;
  db.close();
}

Future<void> drop(String name) async {
  final done = Completer<void>(),
      request = web.window.indexedDB.deleteDatabase(name);
  request.onsuccess = ((web.Event _) {
    done.complete();
  }).toJS;
  request.onerror = ((web.Event _) {
    done.completeError(StateError('Test database cleanup'));
  }).toJS;
  await done.future;
}

Future<Object?> readMeta(String name, String key) async {
  final db = await open(name), done = Completer<Object?>();
  final request = db
      .transaction('meta'.toJS, 'readonly')
      .objectStore('meta')
      .get(key.toJS);
  request.onsuccess = ((web.Event _) {
    done.complete(request.result?.dartify());
  }).toJS;
  request.onerror = ((web.Event _) {
    done.completeError(StateError('Metadata read failed'));
  }).toJS;
  try {
    return await done.future;
  } finally {
    db.close();
  }
}

void main() {
  var serial = 0;
  final now = DateTime.utc(2030, 1, 1),
      scope = ReadScope('local-test', 'reader');
  ReadContent item(int i) => ReadContent(
    shoutId: 'synthetic-$i',
    title: 'Title $i',
    text: 'Body',
    expiresAt: now.add(const Duration(days: 1)),
  );
  IndexedReadStateStore store({ReadScope? owner, String? prefix}) {
    final s = IndexedReadStateStore(
      owner ?? scope,
      prefix:
          prefix ??
          'b1-test-${DateTime.now().microsecondsSinceEpoch}-${serial++}',
    );
    addTearDown(() async {
      await s.close();
      await drop(s.name);
    });
    return s;
  }

  test(
    'IndexedDB persists completed markers across a closed and reopened connection',
    () async {
      final first = store();
      await first.put(item(0), now);
      await first.close();
      final second = IndexedReadStateStore(
        scope,
        prefix: first.name.substring(
          0,
          first.name.length - scope.databaseSuffix.length - 1,
        ),
      );
      addTearDown(second.close);
      expect(await second.contains(item(0), now), isTrue);
      expect(
        await second.contains(
          ReadContent(
            shoutId: 'synthetic-0',
            title: 'Changed',
            text: 'Body',
            expiresAt: item(0).expiresAt,
          ),
          now,
        ),
        isFalse,
      );
    },
  );
  test(
    'inactive v3 rollback preserves imported marks, outbox and an interrupted checkpoint',
    () async {
      final first = store();
      await first.put(item(1), now);
      final checkpoint = await first.beginSync(),
          page = await first.queuePage(checkpoint, now);
      await first.commitSync(
        checkpoint,
        checkpoint.advanceUpload(page),
        now,
        acknowledged: page.items,
        imported: [ReadUpload(item(2), now.millisecondsSinceEpoch)],
      );
      await first.put(item(3), now);
      final before = await readMeta(first.name, 'syncCheckpoint');
      expect(before, isNotNull);
      await first.close();
      final rollback = IndexedReadStateStore(
        scope,
        prefix: first.name.substring(
          0,
          first.name.length - scope.databaseSuffix.length - 1,
        ),
      );
      addTearDown(rollback.close);
      for (var i = 1; i <= 3; i++) {
        expect(await rollback.contains(item(i), now), isTrue);
      }
      expect((await rollback.pending(now)).map((r) => r.content.shoutId), [
        item(3).shoutId,
      ]);
      expect(await readMeta(first.name, 'syncCheckpoint'), before);
      // No transport/controller exists in this simulated inactive application.
      await rollback.put(item(4), now);
      expect((await rollback.pending(now)).length, 2);
      expect(await readMeta(first.name, 'syncCheckpoint'), before);
      await rollback.erase();
      expect(await readMeta(first.name, 'syncCheckpoint'), isNull);
      expect(await readMeta(first.name, 'erased'), isTrue);
    },
  );
  test(
    'two IndexedDB connections merge concurrent marks and cannot write past an erasure fence',
    () async {
      final first = store(),
          prefix = first.name.substring(
            0,
            first.name.length - scope.databaseSuffix.length - 1,
          );
      final second = IndexedReadStateStore(scope, prefix: prefix);
      addTearDown(second.close);
      await Future.wait([
        first.put(item(0), now),
        second.put(item(1), now),
        first.put(item(1), now),
      ]);
      expect(await first.contains(item(1), now), isTrue);
      expect(await second.contains(item(0), now), isTrue);
      await Future.wait([
        first.erase(),
        second.put(item(2), now).catchError((_) {}),
      ]);
      await expectLater(second.put(item(3), now), throwsStateError);
      await first.erase(); // Idempotent even after the persistent fence.
    },
  );
  test(
    'UID/project namespaces remain independent even with the same source ID',
    () async {
      final prefix = 'b1-scope-${DateTime.now().microsecondsSinceEpoch}';
      final alice = store(prefix: prefix),
          bob = store(prefix: prefix, owner: ReadScope('local-test', 'bob'));
      final prod = store(
        prefix: prefix,
        owner: ReadScope('other-project', 'reader'),
      );
      await alice.put(item(0), now);
      expect(await bob.contains(item(0), now), isFalse);
      expect(await prod.contains(item(0), now), isFalse);
      await bob.erase();
      expect(await alice.contains(item(0), now), isTrue);
    },
  );
  test(
    'retention is logical at the deadline and physical cleanup uses bounded transactions',
    () async {
      final s = store();
      await Future.wait([s.put(item(0), now), s.put(item(1), now)]);
      final end = item(0).retainUntil;
      expect(
        await s.contains(
          item(0),
          end.subtract(const Duration(milliseconds: 1)),
        ),
        isTrue,
      );
      expect(await s.contains(item(0), end), isFalse);
      expect(await s.prune(end, limit: 1), 1);
      expect(await s.prune(end, limit: 1), 1);
      expect(await s.prune(end), 0);
    },
  );
  test(
    'a corrupt browser record is a miss and completion replaces it with a valid marker',
    () async {
      final s = store();
      await s.put(item(0), now);
      await mutate(
        s.name,
        (records) => records.put(
          {
            ...ReadMarker(scope, item(0), now).toJson(),
            'userId': 'wrong',
          }.jsify()!,
        ),
      );
      expect(await s.contains(item(0), now), isFalse);
      await s.put(item(0), now);
      expect(await s.contains(item(0), now), isTrue);
    },
  );
  test(
    'closing during database open cannot create an acknowledged late write',
    () async {
      final s = store(), pending = s.put(item(0), now);
      final rejection = expectLater(pending, throwsStateError);
      await s.close();
      await rejection;
    },
  );
  test(
    'startup cleans signed-out namespaces but preserves live data and erasure fences',
    () async {
      final suffix = '${DateTime.now().microsecondsSinceEpoch}';
      final firstScope = ReadScope('maintenance-test', 'expired-$suffix');
      final first = IndexedReadStateStore(firstScope);
      final second = IndexedReadStateStore(
        ReadScope('maintenance-test', 'active-$suffix'),
      );
      final erased = IndexedReadStateStore(
        ReadScope('maintenance-test', 'erased-$suffix'),
      );
      for (final s in [first, second, erased]) {
        addTearDown(() async {
          await s.close();
          await drop(s.name);
        });
      }
      final active = ReadContent(
        shoutId: 'active',
        title: 'Title',
        text: 'Body',
        expiresAt: now.add(const Duration(days: 4)),
      );
      await first.put(item(0), now);
      await second.put(active, now);
      await erased.put(item(0), now);
      await erased.erase();
      await first.close();
      final at = now.add(const Duration(days: 9));
      expect(await pruneIndexedReadNamespaces(at), 1);
      expect(await second.contains(active, at), isTrue);
      await expectLater(erased.put(active, now), throwsStateError);
      final reopened = IndexedReadStateStore(firstScope);
      addTearDown(reopened.close);
      expect(await reopened.prune(at), 0);
    },
  );

  test(
    'local-only metadata measurements at 100, 1000 and 10000 rows',
    () async {
      final measurements = <Map<String, Object>>[];
      for (final count in [100, 1000, 10000]) {
        final s = store();
        await s.prune(now);
        final rows = List.generate(
          count,
          (i) => ReadMarker(scope, item(i), now).toJson(),
        );
        final watch = Stopwatch()..start();
        await mutate(s.name, (records) {
          for (final row in rows) {
            records.put(row.jsify()!);
          }
        });
        final writeMs = watch.elapsedMilliseconds;
        watch.reset();
        expect(await s.contains(item(0), now), isTrue);
        expect(await s.contains(item(count - 1), now), isTrue);
        final lookupMs = watch.elapsedMilliseconds;
        watch.reset();
        var removed = 0, batch = 0;
        do {
          batch = await s.prune(item(0).retainUntil);
          removed += batch;
        } while (batch == 100);
        expect(removed, count);
        measurements.add({
          'rows': count,
          'jsonBytes': utf8.encode(jsonEncode(rows)).length,
          'seedMs': writeMs,
          'twoLookupsMs': lookupMs,
          'boundedPruneMs': watch.elapsedMilliseconds,
          'firestoreReads': 0,
          'firestoreWrites': 0,
        });
      }
      // Reproducible local evidence; not a cloud price estimate or disk-size guarantee.
      // ignore: avoid_print
      print('B1_LOCAL_METADATA ${jsonEncode(measurements)}');
    },
    timeout: const Timeout(Duration(minutes: 2)),
  );
  test(
    'B2 upgrade preserves v1 markers and durable queue after close/reopen',
    () async {
      final prefix = 'b2-migration-${serial++}';
      final name = '$prefix-${scope.databaseSuffix}';
      final ready = Completer<web.IDBDatabase>();
      final request = web.window.indexedDB.open(name, 1);
      request.onupgradeneeded = ((web.Event _) {
        final db = request.result as web.IDBDatabase;
        db.createObjectStore('meta');
        db
            .createObjectStore(
              'records',
              web.IDBObjectStoreParameters(keyPath: 'key'.toJS),
            )
            .createIndex('retainUntil', 'retainUntil'.toJS);
      }).toJS;
      request.onsuccess = ((web.Event _) {
        ready.complete(request.result as web.IDBDatabase);
      }).toJS;
      final original = await ready.future;
      final tx = original.transaction('records'.toJS, 'readwrite'),
          saved = Completer<void>();
      tx.oncomplete = ((web.Event _) {
        saved.complete();
      }).toJS;
      tx
          .objectStore('records')
          .put(ReadMarker(scope, item(1), now).toJson().jsify()!);
      await saved.future;
      original.close();
      final s = IndexedReadStateStore(scope, prefix: prefix);
      expect((await s.pending(now)).length, 1);
      final batch = await s.pending(now);
      await s.close();
      final reopened = IndexedReadStateStore(scope, prefix: prefix);
      expect(
        (await reopened.pending(now)).single.readAtLocal,
        now.millisecondsSinceEpoch,
      );
      await reopened.acknowledge(batch, now);
      expect(await reopened.pending(now), isEmpty);
      expect(await reopened.contains(item(1), now), isTrue);
      await reopened.close();
      final finalStore = IndexedReadStateStore(scope, prefix: prefix);
      expect(await finalStore.contains(item(1), now), isTrue);
      expect(await finalStore.pending(now), isEmpty);
      await finalStore.close();
      await drop(name);
    },
  );
  test(
    'B2 downloaded history is clean, deferred entries do not starve queue, erasure fences all stores',
    () async {
      final s = store(), other = store(prefix: 'other-${serial++}');
      await s.put(item(1), now);
      await s.put(item(2), now);
      final batch = await s.pending(now);
      await s.defer([batch.first], now.add(const Duration(minutes: 1)));
      expect((await s.pending(now)).length, 1);
      await other.merge(batch, now);
      expect(await other.pending(now), isEmpty);
      expect(await other.contains(batch.first.content, now), isTrue);
      expect((await s.pending(now.add(const Duration(minutes: 1)))).length, 2);
      await s.erase();
      await expectLater(s.merge(batch, now), throwsStateError);
      await expectLater(s.pending(now), throwsStateError);
      expect(await other.contains(batch.first.content, now), isTrue);
    },
  );

  test(
    'v3 migration preserves v2 confirmed/deferred records, drops orphan queue rows and preserves erased scopes',
    () async {
      for (final erased in [false, true]) {
        final prefix = 'v2-upgrade-${serial++}',
            name = '$prefix-${scope.databaseSuffix}';
        final ready = Completer<web.IDBDatabase>(),
            request = web.window.indexedDB.open(name, 2);
        request.onupgradeneeded = ((web.Event _) {
          final db = request.result as web.IDBDatabase;
          db.createObjectStore('meta');
          db
              .createObjectStore(
                'records',
                web.IDBObjectStoreParameters(keyPath: 'key'.toJS),
              )
              .createIndex('retainUntil', 'retainUntil'.toJS);
          db
              .createObjectStore(
                'outbox',
                web.IDBObjectStoreParameters(keyPath: 'key'.toJS),
              )
              .createIndex('nextAttemptAt', 'nextAttemptAt'.toJS);
        }).toJS;
        request.onsuccess = ((web.Event _) {
          ready.complete(request.result as web.IDBDatabase);
        }).toJS;
        final original = await ready.future,
            tx = original.transaction(
              ['records', 'outbox', 'meta'].jsify()!,
              'readwrite',
            ),
            saved = Completer<void>();
        tx.oncomplete = ((web.Event _) {
          saved.complete();
        }).toJS;
        final pending = ReadMarker(scope, item(1), now).toJson();
        tx.objectStore('records').put(pending.jsify()!);
        tx
            .objectStore('records')
            .put(
              {
                ...ReadMarker(scope, item(2), now).toJson(),
                'pendingSync': false,
              }.jsify()!,
            );
        tx
            .objectStore('outbox')
            .put(
              {
                ...pending,
                'nextAttemptAt': now
                    .add(const Duration(minutes: 1))
                    .millisecondsSinceEpoch,
              }.jsify()!,
            );
        tx
            .objectStore('outbox')
            .put(
              {
                ...ReadMarker(scope, item(99), now).toJson(),
                'nextAttemptAt': 0,
              }.jsify()!,
            );
        if (erased) tx.objectStore('meta').put(true.toJS, 'erased'.toJS);
        await saved.future;
        original.close();
        final s = store(prefix: prefix);
        if (erased) {
          await expectLater(s.beginSync(), throwsStateError);
          await expectLater(s.put(item(3), now), throwsStateError);
        } else {
          expect(await s.contains(item(2), now), isTrue);
          final checkpoint = await s.beginSync(),
              delayed = await s.queuePage(checkpoint, now);
          expect(checkpoint.boundary, 1);
          expect(delayed.items, isEmpty);
          expect(delayed.deferred, isTrue);
          final due = await s.queuePage(
            checkpoint,
            now.add(const Duration(minutes: 1)),
          );
          expect(due.items.single.content.shoutId, item(1).shoutId);
          expect(due.items.single.sequence, 1);
        }
      }
    },
  );

  test(
    'failed v3 backfill rolls back queue clears, metadata and the database version',
    () async {
      final prefix = 'failed-upgrade-${serial++}',
          name = '$prefix-${scope.databaseSuffix}';
      final ready = Completer<web.IDBDatabase>(),
          request = web.window.indexedDB.open(name, 2);
      request.onupgradeneeded = ((web.Event _) {
        final db = request.result as web.IDBDatabase;
        db.createObjectStore('meta');
        db
            .createObjectStore(
              'records',
              web.IDBObjectStoreParameters(keyPath: 'key'.toJS),
            )
            .createIndex('retainUntil', 'retainUntil'.toJS);
        // An incompatible old key path fails only when the backfill writes,
        // after clear requests were already made in the upgrade transaction.
        db
            .createObjectStore(
              'outbox',
              web.IDBObjectStoreParameters(keyPath: 'legacyKey'.toJS),
            )
            .createIndex('nextAttemptAt', 'nextAttemptAt'.toJS);
      }).toJS;
      request.onsuccess = ((web.Event _) {
        ready.complete(request.result as web.IDBDatabase);
      }).toJS;
      final old = await ready.future,
          tx = old.transaction(
            ['meta', 'records', 'outbox'].jsify()!,
            'readwrite',
          ),
          saved = Completer<void>();
      tx.oncomplete = ((web.Event _) {
        saved.complete();
      }).toJS;
      final row = ReadMarker(scope, item(1), now).toJson();
      tx.objectStore('records').put(row.jsify()!);
      tx
          .objectStore('outbox')
          .put({...row, 'legacyKey': 'original', 'nextAttemptAt': 0}.jsify()!);
      tx.objectStore('meta').put('preserved'.toJS, 'sentinel'.toJS);
      await saved.future;
      old.close();
      final migrated = store(prefix: prefix);
      await expectLater(migrated.beginSync(), throwsStateError);
      final original = await open(name);
      expect(original.version, 2);
      original.close();
      expect(await readMeta(name, 'sentinel'), 'preserved');
      final raw = await open(name), result = Completer<Object?>();
      final get = raw
          .transaction('outbox'.toJS, 'readonly')
          .objectStore('outbox')
          .get('original'.toJS);
      get.onsuccess = ((web.Event _) {
        result.complete(get.result?.dartify());
      }).toJS;
      expect((await result.future as Map)['key'], item(1).key);
      raw.close();
    },
  );

  test(
    'v3 indexed boundary scans 1025 rows once and leaves a backwards-clock late mark pending',
    () async {
      final s = store();
      for (var i = 0; i < 1025; i++) {
        await s.put(item(i), now);
      }
      var checkpoint = await s.beginSync(), scanned = 0, pages = 0;
      final watch = Stopwatch()..start();
      while (checkpoint.uploading) {
        final page = await s.queuePage(checkpoint, now);
        scanned += page.scanned;
        pages++;
        if (pages == 1) {
          await s.put(item(9999), now.subtract(const Duration(hours: 1)));
        }
        final next = checkpoint.advanceUpload(page);
        await s.commitSync(checkpoint, next, now, acknowledged: page.items);
        checkpoint = next;
      }
      expect(scanned, 1025);
      expect(pages, 33);
      expect((await s.pending(now)).single.content.shoutId, item(9999).shoutId);
      // ignore: avoid_print
      print(
        'B2_BOUNDARY_LOCAL ${jsonEncode({'rows': 1025, 'scanned': scanned, 'pages': pages, 'elapsedMs': watch.elapsedMilliseconds, 'firestoreReads': 0, 'firestoreWrites': 0})}',
      );
    },
    timeout: const Timeout(Duration(minutes: 2)),
  );

  test(
    'v3 cold restart resumes a committed page then catches up without importing into another account',
    () async {
      final s = store(),
          prefix = s.name.substring(
            0,
            s.name.length - scope.databaseSuffix.length - 1,
          );
      Map<String, Object?> page(
        int revision, {
        String? next,
        List<ReadContent> rows = const [],
      }) => {
        'version': 1,
        'revision': revision,
        'next': next,
        'items': rows
            .map(
              (r) => {
                ...ReadUpload(r, now.millisecondsSinceEpoch).toPayload(),
                'retainUntil': r.retainUntil.millisecondsSinceEpoch,
                'confirmedAt': now.millisecondsSinceEpoch,
              },
            )
            .toList(),
      };
      final first = ReadSyncController(
        scope: scope,
        store: s,
        currentScope: () => scope,
        clock: () => now,
        upload: (_) async => throw StateError('No upload expected'),
        download: (r) async {
          if (r['cursor'] != null) throw StateError('offline');
          return page(1, next: 'continue', rows: [item(1)]);
        },
      )..setActive(true);
      await first.synchronize();
      expect(first.snapshotComplete, isFalse);
      first.dispose();
      await s.close();
      final reopened = IndexedReadStateStore(scope, prefix: prefix),
          payloads = <Map<String, Object?>>[];
      final second = ReadSyncController(
        scope: scope,
        store: reopened,
        currentScope: () => scope,
        clock: () => now,
        upload: (_) async =>
            throw StateError('Downloaded rows must remain clean'),
        download: (r) async {
          payloads.add(r);
          return r['cursor'] != null
              ? page(1, rows: [item(2)])
              : page(2, rows: [item(3)]);
        },
      )..setActive(true);
      try {
        await second.synchronize();
        expect(second.lastError, isNull);
        expect(second.synchronizationComplete, isTrue);
        expect(payloads.first['cursor'], 'continue');
        expect(payloads.last['knownRevision'], 1);
        expect(payloads.length, 2);
        expect(await readMeta(reopened.name, 'syncCheckpoint'), isNull);
        for (var i = 1; i <= 3; i++) {
          expect(await reopened.contains(item(i), now), isTrue);
        }
        expect(await reopened.pending(now), isEmpty);
        final other = store(owner: ReadScope('local-test', 'other'));
        expect(await other.contains(item(1), now), isFalse);
      } finally {
        second.dispose();
        await reopened.close();
      }
    },
  );

  test(
    'v3 two connections reject stale page/ack atomically and erase removes all progress metadata',
    () async {
      final first = store(),
          prefix = first.name.substring(
            0,
            first.name.length - scope.databaseSuffix.length - 1,
          );
      final second = IndexedReadStateStore(scope, prefix: prefix);
      try {
        await first.put(item(1), now);
        final old = await first.beginSync(),
            queued = await first.queuePage(old, now),
            current = await second.beginSync();
        await expectLater(
          first.commitSync(
            old,
            old.advanceUpload(queued),
            now,
            acknowledged: queued.items,
            imported: [ReadUpload(item(2), now.millisecondsSinceEpoch)],
          ),
          throwsA(isA<ReadSyncConflict>()),
        );
        expect(await second.contains(item(2), now), isFalse);
        expect((await second.pending(now)).length, 1);
        expect((await second.queuePage(current, now)).items.length, 1);
        await first.erase();
        await expectLater(
          second.commitSync(
            current,
            current.advanceUpload(queued),
            now,
            acknowledged: queued.items,
          ),
          throwsStateError,
        );
        final raw = await open(first.name),
            tx = raw.transaction('meta'.toJS, 'readonly'),
            get = tx.objectStore('meta').getAllKeys(),
            keys = Completer<Object?>();
        get.onsuccess = ((web.Event _) {
          keys.complete(get.result.dartify());
        }).toJS;
        expect(await keys.future, ['erased']);
        raw.close();
      } finally {
        await second.close();
      }
    },
  );

  test(
    'v3 late ack cannot clear a new incarnation with identical content and device timestamp',
    () async {
      final s = store();
      await s.put(item(1), now);
      final old = await s.beginSync(), page = await s.queuePage(old, now);
      await s.prune(item(1).retainUntil);
      await s.put(item(1), now);
      await s.commitSync(
        old,
        old.advanceUpload(page),
        now,
        acknowledged: page.items,
      );
      expect((await s.pending(now)).length, 1);
      final next = await s.beginSync(), newPage = await s.queuePage(next, now);
      expect(
        newPage.items.single.sequence,
        greaterThan(page.items.single.sequence!),
      );
    },
  );

  test(
    'feed lookup survives cold reopen and selects only the captured sequence',
    () async {
      final first = store();
      await first.put(item(1), now);
      final boundary = await first.beginSync(),
          page = await first.queuePage(boundary, now);
      await first.commitSync(
        boundary,
        boundary.advanceUpload(page),
        now,
        deferred: page.items,
      );
      await first.close();
      final reopened = IndexedReadStateStore(
        scope,
        prefix: first.name.substring(
          0,
          first.name.length - scope.databaseSuffix.length - 1,
        ),
      );
      addTearDown(reopened.close);
      await reopened.put(item(2), now);
      final selected = await reopened.pendingForFeed(
        [item(1), item(2)],
        now,
        upToSequence: boundary.boundary,
        syncEpoch: boundary.epoch,
      );
      expect(selected.single.content.key, item(1).key);
      expect(selected.single.sequence, page.items.single.sequence);
      expect(
        await reopened.pending(now),
        hasLength(1),
      ); // newer row, not deferred
      expect(await reopened.contains(item(1), now), isTrue);
      await reopened.prune(item(1).retainUntil);
      await reopened.put(item(1), now); // same key/timestamp, newer incarnation
      await reopened.acknowledge(selected, now);
      await reopened.defer(selected, now.add(const Duration(days: 1)));
      expect((await reopened.pending(now)).single.content.key, item(1).key);
      expect(
        (await reopened.pendingForFeed(
          [item(1)],
          now,
          upToSequence: readSequenceMaximum,
          syncEpoch: boundary.epoch,
        )).single.sequence,
        greaterThan(selected.single.sequence!),
      );
    },
  );

  test(
    'feed confirmation preserves the read marker and cannot recreate erased data',
    () async {
      final s = store();
      await s.put(item(1), now);
      final rows = await s.pendingForFeed(
        [item(1)],
        now,
        upToSequence: 1,
        syncEpoch: 0,
      );
      await s.acknowledge(rows, now);
      expect(await s.pending(now), isEmpty);
      expect(await s.contains(item(1), now), isTrue);
      await s.erase();
      await expectLater(s.acknowledge(rows, now), throwsStateError);
      await expectLater(
        s.pendingForFeed([item(1)], now, upToSequence: 1, syncEpoch: 0),
        throwsStateError,
      );
    },
  );

  test(
    'IndexedDB deferred marker allows a feed snapshot and retries only a restored body',
    () async {
      final s = store();
      await s.put(item(1), now);
      var available = false, uploads = 0;
      final sync = ReadSyncController(
        scope: scope,
        store: s,
        currentScope: () => scope,
        clock: () => now,
        upload: (request) async {
          uploads++;
          return {
            'version': 1,
            'revision': 1,
            'items': (request['items'] as List)
                .map(
                  (row) => {
                    ...row as Map,
                    'status': available ? 'accepted' : 'deferred',
                  },
                )
                .toList(),
          };
        },
        download: (_) async => {
          'version': 1,
          'revision': 1,
          'items': [],
          'next': null,
        },
      )..setActive(true);
      addTearDown(sync.dispose);
      await sync.synchronize();
      expect(sync.synchronizationComplete, isFalse);
      expect(sync.feedSnapshotReady, isTrue);
      expect(await sync.confirmAvailableForFeed([item(2)]), isFalse);
      expect(uploads, 1);
      available = true;
      expect(await sync.confirmAvailableForFeed([item(1)]), isTrue);
      expect(uploads, 2);
      expect(await s.contains(item(1), now), isTrue);
      expect(await s.pending(now), isEmpty);
      expect(
        sync.synchronizationComplete,
        isFalse,
      ); // old snapshot not relabelled
      await sync.synchronize();
      expect(sync.synchronizationComplete, isTrue);
    },
  );

  test(
    'another tab cannot settle a deferred row behind an older page fence',
    () async {
      final first = store();
      await first.put(item(1), now);
      final old = await first.beginSync(),
          page = await first.queuePage(old, now);
      await first.commitSync(
        old,
        old.advanceUpload(page),
        now,
        deferred: page.items,
      );
      final other = IndexedReadStateStore(
        scope,
        prefix: first.name.substring(
          0,
          first.name.length - scope.databaseSuffix.length - 1,
        ),
      );
      addTearDown(other.close);
      await other.beginSync();
      await expectLater(
        first.pendingForFeed(
          [item(1)],
          now,
          upToSequence: old.boundary,
          syncEpoch: old.epoch,
        ),
        throwsA(isA<ReadSyncConflict>()),
      );
      expect(await first.contains(item(1), now), isTrue);
    },
  );
}
