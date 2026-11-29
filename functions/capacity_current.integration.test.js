// Approved bounded current-stack operation probes, not a cloud load test.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore, Timestamp } from 'firebase-admin/firestore';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { log } from 'node:console';
import { capacityFixture } from './capacity_current_lab.js';
import { feedRuntimeBlockCache, createFeedGenerationStore } from './feed_runtime.js';
import { readSyncRatePolicy } from './read_sync_runtime.js';
import { readContentHash, readBucketId, readKey } from './read_sync_blocks.js';
import { toggleShoutReactionOperation } from './toggle_shout_reaction.js';
import { toggleShoutSaveOperation } from './toggle_shout_save.js';
import { createCommentOperation } from './create_comment.js';
import { createContentReportOperation } from './create_content_report.js';
import { operationTestKey } from './test_helpers.js';
import { createGeographyRuntime } from './geography_runtime.js';
import { normalizeGeoapifyGeography } from './geography_provider.js';
import { runScheduledRetention, retentionScheduleOptions } from './receipt_cleanup_handler.js';
import { runBusinessLogoMaintenance } from './business_logo_cleanup_adapter.js';
import { validateLifecycleArchive } from './content_lifecycle.js';
import { createRetentionRuntime, retentionRuntimePolicy } from './retention_runtime.js';
import { createRetentionChildProbe } from './retention_child_probe.js';
import { runAccountMaintenanceTick } from './shout_expiration.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
const report = { version: 2, kind: 'emulator-current-stack-not-cloud-capacity', sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree',
  scope: 'Actual SDK document work including retries; JSON representations, not HTTP/billed bytes. Synthetic Auth/AppCheck, no real provider/Storage IO. Bootstrap/verification/disposal excluded. Local latencies are not cloud sizing inputs.',
  readCases: [], writeCases: [], maintenance: [],
  contracts: { readSyncRatePolicy, retentionRuntimePolicy, retentionScheduleOptions } };
after(async () => {
  if (raw) await raw.terminate();
  if (enabled && process.env.CAPACITY_REPORT) {
    mkdirSync(dirname(process.env.CAPACITY_REPORT), { recursive: true });
    writeFileSync(process.env.CAPACITY_REPORT, JSON.stringify(report, null, 2) + '\n');
  }
  if (enabled) { assert(report.readCases.length >= 30, 'Full read matrix must actually run');
    assert(report.writeCases.length >= 30, 'Full write matrix must actually run'); assert(report.maintenance.length >= 3); }
});
const done = result => {
  assert.equal(result.metrics.completed, result.metrics.offered, JSON.stringify(result.metrics.errors));
  return result.results.map(r => r.value);
};
const record = (array, details, measured) => { array.push({ ...details, ...measured.metrics }); return measured; };

test('current B2-B4 cold/warm/changed refresh/news/movement costs at50/200/2000 archived sources', { skip: !enabled }, async t => {
  for (const size of [50, 200, 2000]) await t.test(String(size), async t => {
    const f = await capacityFixture(raw, t, { count: size, actors: 50, authors: 50 }), detail = { sources: size, authors: 50, generations: 3 };
    report.storage = f.storage;
    feedRuntimeBlockCache.clear();
    const cold = done(record(report.readCases, detail, await f.measure('feedCold', [() => f.page(true)])))[0];
    assert.equal(cold.bodyPage.bodies.length, 50);
    if (size > 50) {
      const next = done(record(report.readCases, detail, await f.measure('feedNextCold', [() => f.page(true, f.filters, cold.next)])))[0];
      assert.equal(next.bodyPage.bodies.length, 50);
      assert(!next.bodyPage.rows.some(r => cold.bodyPage.rows.some(first => r.id === first.id)));
    }
    const warm = done(record(report.readCases, detail, await f.measure('feedWarm', [() => f.page(false)])))[0];
    assert.equal(warm.bodyPage.bodies.length, 0); assert.equal(report.readCases.at(-1).sourceReads, 0);
    const complete = done(record(report.readCases, detail, await f.measure('feedOneBody', [() => f.step({
      mode: 'complete', token: warm.bodyPage.token, missing: [warm.bodyPage.rows[0].id] })])))[0];
    assert.equal(complete.bodyPage.bodies.length, 1);
    feedRuntimeBlockCache.clear();
    const restarted = done(record(report.readCases, detail, await f.measure('feedWarmServerRestart', [() => f.page(false)])))[0];
    assert.equal(restarted.bodyPage.bodies.length, 0);
    const selected = cold.bodyPage.rows.map(r => f.rows.find(s => s.id === r.id));
    const items = selected.slice(0, 32).map(r => ({ shoutId: r.id, contentHash: readContentHash(r.title, r.text), expiresAt: r.expiresAt.toMillis() }));
    done(record(report.readCases, detail, await f.measure('readUpload32', [() => f.read('upload', { items })])));
    const downloaded = done(record(report.readCases, detail, await f.measure('readDownload', [() => f.read('download', { knownRevision: 0 })])))[0];
    assert.equal(downloaded.items.length, 32);
    const changed = done(record(report.readCases, detail, await f.measure('feedRefreshAfter32Reads', [() => f.page(false)])))[0];
    const cached = new Set(cold.bodyPage.rows.map(r => r.id)), missing = changed.bodyPage.rows.filter(r => !cached.has(r.id)).map(r => r.id);
    if (size > 50) assert(missing.length > 0);
    done(record(report.readCases, detail, await f.measure('feedRefreshMissingBodies', [() => f.step({ mode: 'complete', token: changed.bodyPage.token, missing })])));
    assert.equal(changed.bodyPage.rows.filter(r => r.read).length, size === 50 ? 32 : 0);
    done(record(report.readCases, detail, await f.measure('newsSignalsQuiet', [() => f.step({ mode: 'news-signals', checkpoint: changed.newsCheckpoint })])));
    const quiet = done(record(report.readCases, detail, await f.measure('newsCountQuiet', [() => f.step({ mode: 'news', checkpoint: changed.newsCheckpoint })])))[0];
    assert.equal(quiet.count, 0);
    f.now += 1000;
    done(record(report.readCases, detail, await f.measure('publicationForNews', [() => f.publish(f.author, 'news')])));
    let checkpoint = changed.newsCheckpoint, count;
    const news = await f.measure('newsCountPublication', [async () => {
      for (let i = 0; i < 32; i++) { const value = await f.step({ mode: 'news', checkpoint });
        if (value.state === 'ready') { count = value.count; return value; } checkpoint = value.checkpoint; }
      throw Error('capacity-news-budget');
    }]);
    done(record(report.readCases, detail, news)); assert.equal(count, 1);
    const movement = done(record(report.readCases, detail, await f.measure('feedMovement', [() => f.step({ mode: 'recenter',
      token: changed.bodyPage.movementToken, point: { latitude: f.point.latitude + .004, longitude: f.point.longitude }, cold: false })])))[0];
    assert.equal(movement.state, 'ready');
    // Security/freshness still wins over a warm client body cache.
    const blocked = `users/${f.viewer}/blocked/${f.author}`; await f.put([[blocked, {}]]);
    await assert.rejects(f.step({ mode: 'complete', token: changed.bodyPage.token, missing: [] }), e => e.code === 'failed-precondition');
    log('CAPACITY_CURRENT_READ ' + JSON.stringify({ sources: size, cases: report.readCases.filter(r => r.sources === size).map(r => ({ label: r.label, reads: r.readUnits, writes: r.committedWrites })) }));
  });
});

test('current full writers compare one/three generations and bounded1/4/8/16 contention without hiding failures', { skip: !enabled }, async t => {
  for (const generations of [1, 3]) await t.test(String(generations), async t => {
    const f = await capacityFixture(raw, t, { count: 50, generations }), publishedIds = [];
    for (const { concurrency, distribution } of [...[1, 4, 8, 16].map(concurrency => ({ concurrency, distribution: 'dense' })), { concurrency: 16, distribution: 'four-cells' }]) {
      f.now += 121000;
      const detail = { generations, concurrency, distribution };
      const published = record(report.writeCases, detail, await f.measure('publication', f.actors.slice(0, concurrency).map((uid, i) => () => f.publish(uid, `c${concurrency}-${distribution}-${i}`,
        distribution === 'dense' ? f.point : { latitude: 50.625 + (i % 2 ? .04 : -.04), longitude: 14.0625 + (i % 4 > 1 ? .04 : -.04) }))));
      for (const result of published.results.filter(r => r.status === 'rejected')) assert([10, 4, 'aborted', 'deadline-exceeded'].includes(result.reason?.code), String(result.reason));
      assert(published.metrics.completed > 0);
      const created = published.results.filter(r => r.status === 'fulfilled').map(r => r.value.shoutId);
      publishedIds.push(...created);
      log('CAPACITY_CURRENT_PHASE ' + JSON.stringify({ generations, concurrency, distribution, completed: published.metrics.completed, errors: published.metrics.errors }));
      for (const id of created) { const source = await raw.doc(`shouts/${id}`).get();
        validateLifecycleArchive(raw, source.get('contentArchiveKey'), (await raw.doc(`contentLifecycleArchive/${source.get('contentArchiveKey')}`).get()).data()); }
      for (const gen of f.generations) {
        const store = createFeedGenerationStore(f.runtime().database, gen, { contentIdentity: gen === f.generation || f.generations.indexOf(gen) > 0, cardProjection: gen === f.generation });
        const view = await store.open({ point: f.point, radiusKm: 50, order: 'nearest', now: f.now }), ids = new Set();
        let page = view.first; while (page) { const p = await view.page(page); p.rows.forEach(r => ids.add(r.id)); page = p.next; }
        created.forEach(id => assert(ids.has(id)));
      }
      const target = f.rows[distribution === 'dense' ? [1, 4, 8, 16].indexOf(concurrency) : 4].id, before = (await raw.doc(`shouts/${target}`).get()).get('likesCount');
      const requests = f.actors.slice(0, concurrency).map((uid, i) => f.request(uid, { shoutId: target, button: 'like',
        idempotencyKey: operationTestKey(`reaction-${generations}-${concurrency}-${distribution}-${i}`, f.clock()) }));
      const react = request => f.invoke(request, () => { const runtime = f.runtime(); return toggleShoutReactionOperation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter }); });
      const reactions = record(report.writeCases, detail, await f.measure('reactionSameShout', requests.map(r => () => react(r))));
      for (const result of reactions.results.filter(r => r.status === 'rejected')) assert([10, 4, 'aborted', 'deadline-exceeded'].includes(result.reason?.code), String(result.reason));
      assert.equal((await raw.doc(`shouts/${target}`).get()).get('likesCount'), before + reactions.metrics.completed);
      const successful = requests.filter((_, i) => reactions.results[i].status === 'fulfilled');
      const replay = record(report.writeCases, detail, await f.measure('reactionReplay', successful.map(r => () => react(r))));
      done(replay); assert.equal(replay.metrics.committedWrites, 0);
    }
    f.now += 2000;
    const target = publishedIds[0], runtime = f.runtime();
    for (const [label, operation, data] of [
      ['save', toggleShoutSaveOperation, { shoutId: target }],
      ['comment', createCommentOperation, { shoutId: target, text: 'Synthetic measured comment' }],
      ['report', createContentReportOperation, { targetType: 'shout', shoutId: target, reason: 'Synthetic capacity report' }],
    ]) {
      const request = f.request(f.viewer, { ...data, idempotencyKey: operationTestKey(`capacity-${label}`, f.clock()) });
      done(record(report.writeCases, { generations, concurrency: 1 }, await f.measure(label, [() =>
        f.invoke(request, () => operation(request, runtime.database, f.clock))])));
    }
    const geography = createGeographyRuntime(runtime.database, { enabled: true, clock: f.clock, resolve: async point => {
      f.providerCalls++; return normalizeGeoapifyGeography({ results: [{ country_code: 'cz', state_code: 'CZ-42' }] }, point);
    } });
    for (const [i, id] of publishedIds.slice(0, 2).entries()) {
      const source = await raw.doc(`shouts/${id}`).get(); // Synthetic event input, outside measured handler work.
      const result = done(record(report.writeCases, { generations, concurrency: 1 }, await f.measure(i ? 'geographyWarm' : 'geographyCold', [async () => {
        const admitted = await geography.enqueue(source); return geography.step(admitted.jobId);
      }])))[0];
      assert.equal(result.status, 'complete'); assert.equal(result.cacheHit, i === 1);
    }
    assert.equal(f.providerCalls, 1);
    log('CAPACITY_CURRENT_WRITERS ' + JSON.stringify({ generations, rows: report.writeCases.filter(r => r.generations === generations).map(r => ({ label: r.label, concurrency: r.concurrency, completed: r.completed, errors: r.errors, reads: r.readUnits, writes: r.committedWrites, retries: r.retries })) }));
  });
});

test('shared retention schedule drains debt across cold invocations, preserves live data and measures quiet work', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 1, actors: 1 }), day = 86400000, week = 7 * day;
  const documents = [];
  for (let i = 0; i < 1001; i++) documents.push([`serverOperations/cap-debt-${i}`, { userId: f.author,
    action: 'toggleShoutSave', keyVersion: 1, createdAt: Timestamp.fromMillis(f.now - week - 1000), expiresAt: Timestamp.fromMillis(f.now - 1000) }]);
  const expiredAt = f.now - week - day, bucketDay = Math.floor(expiredAt / day);
  for (let i = 0; i < 501; i++) {
    const row = { shoutId: `synthetic-expired-${i}`, contentHash: readContentHash('Synthetic', String(i)),
      expiresAt: expiredAt, retainUntil: expiredAt + week, confirmedAt: expiredAt - 1000 };
    documents.push([`users/cap-debt-${i}/readBuckets/${readBucketId(bucketDay)}`, { v: 1, revision: 1, day: bucketDay, prefix: '', kind: 'leaf', entries: { [readKey(row.shoutId, row.contentHash)]: row } }]);
  }
  documents.push(['serverOperations/cap-live', { userId: f.author, action: 'toggleShoutSave', keyVersion: 1, createdAt: Timestamp.fromMillis(f.now), expiresAt: Timestamp.fromMillis(f.now + week) }],
    ['businessLogoMaintenance/current', { schemaVersion: 1, revision: 1, mode: 'active' }]);
  await f.put(documents);
  const childProbe = createRetentionChildProbe(f.meter.db); let metadataChildProbes = 0;
  t.after(() => childProbe.close());
  const observedProbe = { async hasChildren(path) { metadataChildProbes++; return childProbe.hasChildren(path); } };
  const run = () => runScheduledRetention(f.meter.db, { moderationQueueEnabled: true, logoEnabled: true, geographyEnabled: true, clock: f.clock,
    runRetention: (db, clock) => createRetentionRuntime(db, { enabled: true, clock, childProbe: observedProbe }).run(),
    runLogo: (db, options) => runBusinessLogoMaintenance(db, () => ({ delete: () => { throw Error('unexpected-Storage-IO'); } }), options),
    runGeography: (_db, options) => createGeographyRuntime(f.runtime().database, { enabled: true, clock: f.clock,
      resolve: () => { throw Error('unexpected-provider-IO'); } }).maintenance({ workMillis: options.workMillis }) });
  let deletedReceipts = 0, deletedReads = 0, complete = false;
  for (let i = 0; i < 12; i++) {
    const beforeProbes = metadataChildProbes;
    const measured = record(report.maintenance, { invocation: i, phase: 'debt' }, await f.measure('sharedMaintenanceDebt', [run])), value = done(measured)[0];
    report.maintenance.at(-1).metadataChildProbeRequests = metadataChildProbes - beforeProbes;
    assert.equal(value.state, 'checked'); deletedReceipts += value.phases.receipts.deleted; deletedReads += value.phases.reads.deleted;
    assert(value.phases.receipts.scanned <= 500); assert(value.phases.reads.scanned <= 500);
    if (value.phases.receipts.state === 'complete' && ['complete', 'idle'].includes(value.phases.reads.state)) { complete = true; break; }
    f.now += 60000;
  }
  assert(complete); assert.equal(deletedReceipts, 1001); assert.equal(deletedReads, 501);
  assert((await raw.doc('serverOperations/cap-live').get()).exists);
  f.now += 60000;
  const quiet = done(record(report.maintenance, { phase: 'idle' }, await f.measure('sharedMaintenanceIdle', [run])))[0];
  assert.equal(quiet.phases.receipts.state, 'idle');assert.equal(quiet.phases.reads.state, 'idle');
  report.maintenance.push({ label: 'debtSummary', deletedReceipts, deletedReads, coldRestarts: true, liveReceiptPreserved: true });
  // The other existing minute worker composes index GC + source/account jobs +
  // ordinary lifecycle maintenance. No synthetic Auth job or Storage is needed.
  const accountTick = () => {
    const runtime = f.runtime();
    return runAccountMaintenanceTick(runtime.database, f.auth, { clock: f.clock, pageSize: 50, maxJobs: 1,
      leaseMillis: 120000, retryDelayMillis: 60000, authWaitMillis: 86400000,
      retentionPurgeEnabled: true, shoutExpirationEnabled: true, reactionRemovalEnabled: true, publicIdentityEnabled: true,
      confirmAuthDeletionEnabled: true, contentArchiveEnabled: true, privateCleanupEnabled: true, readSyncEnabled: true,
      archiveIdentityEnabled: true, moderationCopiesEnabled: true, retireRolePrivilegesEnabled: true,
      indexWriter: runtime.indexWriter, indexErasureCoordinator: runtime.indexErasureCoordinator,
      indexMaintenance: runtime.indexMaintenance, contentMaintenance: runtime.contentMaintenance });
  };
  const account = done(record(report.maintenance, { phase: 'source-not-due' }, await f.measure('accountMaintenanceTick', [accountTick])))[0];
  assert.equal(account.indexFailed, 0);assert.equal(account.lifecycleFailed, 0);
  f.now += 9 * day;
  let removed = false;
  for (let i = 0; i < 12; i++) {
    const value = done(record(report.maintenance, { phase: 'ordinary-source-retention', invocation: i }, await f.measure('accountMaintenanceDebt', [accountTick])))[0];
    assert.equal(value.indexFailed, 0);assert.equal(value.lifecycleFailed, 0);
    const source = await raw.doc(`shouts/${f.rows[0].id}`).get();
    if (!source.exists || source.get('contentPurged') === true) { removed = true; break; }
  }
  assert(removed, 'Ordinary source retention must make bounded progress after restart');
  const archive = await raw.doc(`contentLifecycleArchive/${f.rows[0].contentArchiveKey}`).get();assert(archive.exists);
  report.maintenance.push({ label: 'ordinarySourceSummary', sourceCopiesRemoved: true, archiveWithin60DaysPreserved: true });
  log('CAPACITY_CURRENT_MAINTENANCE ' + JSON.stringify(report.maintenance));
});

test('current B2 long queues obey actual shared account tokens and download every marker after restart', { skip: !enabled }, async t => {
  for (const count of [1000, 10000]) await t.test(String(count), async t => {
    const f = await capacityFixture(raw, t, { count, actors: 1 });
    const initialTime = f.now;
    // Real available sources are required: upload correctly defers guesses for
    // missing/private content. Never manufacture accepted read rows in the DB.
    const rows = f.rows.map(r => ({ shoutId: r.id, contentHash: readContentHash(r.title, r.text), expiresAt: r.expiresAt.toMillis() }));
    let uploads = 0, denied = 0, downloadPages = 0, downloaded = 0;
    const value = done(record(report.readCases, { markers: count, workflow: true }, await f.measure(`readBacklog${count}`, [async () => {
      for (let start = 0; start < rows.length;) {
        try {
          const result = await f.read('upload', { items: rows.slice(start, start + 32) });
          assert(result.items.every(row => row.status === 'accepted')); uploads++; start += 32;
        }
        catch (e) { if (e.code !== 'resource-exhausted' || e.details?.reason !== 'read-sync-rate-limit') throw e;
          denied++; f.now += e.details.retryAfterMs; }
      }
      let cursor;
      for (let page = 0; page < 1000; page++) {
        const result = await f.read('download', cursor ? { cursor } : { knownRevision: 0 });
        downloadPages++; downloaded += result.items.length;
        if (!result.next) return { uploads, denied, downloadPages, downloaded, tokenWaitMillis: f.now - initialTime };
        cursor = result.next;
      }
      throw Error('capacity-download-budget');
    }])))[0];
    assert.equal(downloaded, count); assert.equal(uploads, Math.ceil(count / 32));
    assert.equal(value.tokenWaitMillis, Math.max(0, uploads - readSyncRatePolicy.capacity) * readSyncRatePolicy.refillMillis);
    report.readCases.at(-1).workflowResult = value;
    log('CAPACITY_CURRENT_BACKLOG ' + JSON.stringify({ count, ...value }));
  });
});
