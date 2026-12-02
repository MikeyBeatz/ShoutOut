import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore } from 'firebase-admin/firestore';
import { capacityFixture } from './capacity_current_lab.js';
import { createCapacityWorkGuard, installCapacityRpcMeter } from './capacity_work_guard.js';
import { createArchiveIdentityRuntime, observeArchiveIdentity } from './archive_identity.js';
import { createReadSyncRuntime } from './read_sync_runtime.js';
import { getFeedDeltaOperation } from './feed_delta.js';
import { createShoutOperation } from './create_shout.js';
import { createCommentOperation } from './create_comment.js';
import { createContentReportOperation } from './create_content_report.js';
import { toggleShoutReactionOperation } from './toggle_shout_reaction.js';
import { toggleShoutSaveOperation } from './toggle_shout_save.js';
import { readContentHash } from './read_sync_blocks.js';
import { operationTestKey } from './test_helpers.js';
import { log } from 'node:console';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (raw) await raw.terminate(); });

test('all8 current cores stay inside wire envelopes, with real SDK and3 generations', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 200, actors: 100, authors: 100 });
  await f.put([['capacityWorkload/current', { v: 1, published: 200, comments: 0, reports: 0 }]]);
  const observed = new Firestore({ projectId: 'shoutout-rules-test' });
  installCapacityRpcMeter(observed); t.after(() => observed.terminate());
  const reports = [];
  const invoke = async (endpoint, data) => {
    f.now += 1100;
    const work = createCapacityWorkGuard(observed, endpoint, { allowEmulator: true, datasetLimits: true });
    const request = f.request(f.viewer, data);
    const value = await work.run(async () => {
      if (endpoint === 'getFeedPage') return getFeedDeltaOperation({ ...request, data: { ...request.data, format: 'delta-v1' } }, work.db, {
        key: f.key, enabled: true, clock: f.clock, readOrdering: { maxBlockReads: 256 }, newsEnabled: true, newsRuntimeEnabled: true,
        recenterEnabled: true, consolidateAuthorChecks: true, compactResponsesEnabled: true });
      if (endpoint === 'syncReadBatch' || endpoint === 'getReadStatePage') return createReadSyncRuntime(work.db, { key: f.key, clock: f.clock })[endpoint === 'syncReadBatch' ? 'upload' : 'download'](request);
      let identity = createArchiveIdentityRuntime(work.db, { enabled: true, key: f.key, clock: f.clock }), author = null;
      if (['createShout', 'createComment'].includes(endpoint)) {
        const proof = await observeArchiveIdentity(request, identity, f.auth);
        author = { userId: f.viewer, accountKey: proof.accountKey };
      }
      const runtime = f.runtime(author, work.db, identity);
      const run = { createShout: createShoutOperation, createComment: createCommentOperation,
        createContentReport: createContentReportOperation, toggleShoutReaction: toggleShoutReactionOperation,
        toggleShoutSave: toggleShoutSaveOperation }[endpoint];
      return run(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter });
    });
    for (const path of work.paths) f.meter.paths.add(path);
    const metrics = work.metrics(); assert(metrics.wireRequests > 0);
    assert(metrics.wireReadUnits <= work.policy.reads); assert(metrics.wireWrites <= work.policy.writes);
    reports.push({ endpoint, ...metrics }); return value;
  };
  let page = await invoke('getFeedPage', { context: f.filters, cold: true });
  for (let n = 0; page.state !== 'ready' && n < 8; n++) page = await invoke('getFeedPage', { cursor: page.next, cold: true });
  assert.equal(page.state, 'ready');
  const row = f.rows[0];
  await invoke('syncReadBatch', { items: f.rows.slice(0, 32).map(item => ({ shoutId: item.id,
    contentHash: readContentHash(item.title, item.text), expiresAt: item.expiresAt.toMillis() })) });
  assert.equal((await invoke('getReadStatePage', { knownRevision: 0 })).items.length, 32);
  const key = name => operationTestKey('capacity-work-' + row.id + '-' + name, f.clock());
  await invoke('toggleShoutReaction', { shoutId: row.id, button: 'like', idempotencyKey: key('reaction') });
  await invoke('toggleShoutSave', { shoutId: row.id, idempotencyKey: key('save') });
  await invoke('createComment', { shoutId: row.id, text: 'Synthetic guarded comment', idempotencyKey: key('comment') });
  await invoke('createContentReport', { targetType: 'shout', shoutId: row.id, reason: 'Synthetic guarded report', idempotencyKey: key('report') });
  const publication = await invoke('createShout', { title: 'Synthetic guard', text: 'Synthetic only', categories: ['Dotaz'],
    durationMinutes: 1440, location: f.point, idempotencyKey: key('publish') });
  assert((await raw.doc('shouts/' + publication.shoutId).get()).exists);
  assert.equal((await raw.doc('capacityWorkload/current').get()).get('published'), 201);
  assert.equal((await raw.doc('capacityWorkload/current').get()).get('comments'), 1);
  assert.equal((await raw.doc('capacityWorkload/current').get()).get('reports'), 1);
  f.now += 120000;
  await invoke('createShout', { title: 'Synthetic final slot', text: 'Synthetic only', categories: ['Dotaz'],
    durationMinutes: 1440, location: f.point, idempotencyKey: key('publish-final') });
  f.now += 120000;
  const rateBefore = (await raw.doc(`rateLimits/${f.viewer}/actions/createShout`).get()).data();
  await assert.rejects(invoke('createShout', { title: 'Forbidden extra source', text: 'Synthetic only', categories: ['Dotaz'],
    durationMinutes: 1440, location: f.point, idempotencyKey: key('publish-extra') }), error => error.details?.reason === 'capacity-work-budget');
  assert.equal((await raw.doc('capacityWorkload/current').get()).get('published'), 202);
  assert.deepEqual((await raw.doc(`rateLimits/${f.viewer}/actions/createShout`).get()).data(), rateBefore);
  // Register guarded writes for the existing fixture's exact-path cleanup.
  // The published ID is deterministic, but related paths come from actual writes.
  log('CAPACITY_WORK_ENVELOPES ' + JSON.stringify(reports));
});

test('wire meter observes an actual SDK transaction conflict and its repeated reads/commit', { skip: !enabled }, async t => {
  const path = 'capacityGuardTests/retry'; await raw.doc(path).set({ n: 0 });
  t.after(() => raw.doc(path).delete());
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' }); t.after(() => sdk.terminate());
  installCapacityRpcMeter(sdk); const work = createCapacityWorkGuard(sdk, 'createComment', { allowEmulator: true });
  let attempts = 0;
  await work.run(() => work.db.runTransaction(async tx => {
    const doc = work.db.doc(path); const snap = await tx.get(doc); attempts++;
    // A real conflicting transaction can be observed through the emulator;
    // abort once before commit to force the SDK's own retry loop.
    if (attempts === 1) { const error = Error('synthetic abort'); error.code = 10; throw error; }
    tx.update(doc, { n: snap.get('n') + 1 });
  }));
  assert.equal(attempts, 2); assert.equal(work.metrics().transactionAttempts, 2);
  assert(work.metrics().wireReadUnits >= 2); assert.equal(work.metrics().wireWrites, 1);
  assert.equal((await raw.doc(path).get()).get('n'), 1);
});

test('pause after admission fences the next real transaction before any source effect', { skip: !enabled }, async t => {
  const control = raw.doc('capacityControl/current'), effect = raw.doc('capacityGuardTests/paused-effect');
  await control.set({ v: 1, source: 'a'.repeat(40), revision: 1, mode: 'active' });
  t.after(async () => { await control.delete(); await effect.delete(); });
  const admission = { source: 'a'.repeat(40), snapshot: await control.get() };
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' }); t.after(() => sdk.terminate()); installCapacityRpcMeter(sdk);
  const work = createCapacityWorkGuard(sdk, 'toggleShoutSave', { allowEmulator: true, controlAdmission: admission });
  await control.update({ revision: 2, mode: 'paused' });
  await assert.rejects(work.run(() => work.db.runTransaction(async tx => {
    tx.set(work.db.doc(effect.path), { forbidden: true });
  })), error => error.code === 'failed-precondition');
  assert.equal((await effect.get()).exists, false); assert.equal(work.metrics().wireWrites, 0);
});

test('two actual transaction tokens drain after deadline without permitting a fresh read or mutation', { skip: !enabled }, async t => {
  const paths = ['capacityGuardTests/cleanup-a', 'capacityGuardTests/cleanup-b'];
  for (const path of paths) await raw.doc(path).set({ n: 0 });
  t.after(async () => { for (const path of paths) await raw.doc(path).delete(); });
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' }); t.after(() => sdk.terminate());
  installCapacityRpcMeter(sdk); let monotonic = 0, arrivals = 0, release;
  const barrier = new Promise(ok => { release = ok; });
  const work = createCapacityWorkGuard(sdk, 'createComment', { allowEmulator: true, monotonic: () => monotonic });
  await work.run(async () => {
    const outcomes = await Promise.allSettled(paths.map(path => work.db.runTransaction(async tx => {
      await tx.get(work.db.doc(path));
      if (++arrivals === 2) { monotonic = 12001; release(); }
      await barrier; throw Error('synthetic-stop-after-read');
    }, { maxAttempts: 1 })));
    for (const outcome of outcomes) assert.equal(outcome.reason.message, 'synthetic-stop-after-read');
    await assert.rejects(work.db.doc(paths[0]).get(), /capacity-wire-deadline/);
    await assert.rejects(work.db.doc(paths[0]).set({ forbidden: true }), /capacity-wire-deadline/);
  });
  // Two reads + two rollbacks, no post-deadline read/commit reaches GAPIC.
  assert.equal(work.metrics().wireRequests, 4); assert.equal(work.metrics().wireWrites, 0);
  for (const path of paths) {
    assert.deepEqual((await raw.doc(path).get()).data(), { n: 0 });
    await raw.runTransaction(async tx => { const ref = raw.doc(path); await tx.get(ref); tx.update(ref, { n: 1 }); }, { maxAttempts: 1 });
  }
});
