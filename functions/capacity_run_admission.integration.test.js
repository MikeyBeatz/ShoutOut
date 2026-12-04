import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore } from 'firebase-admin/firestore';
import { capacityK6LiveServerEnvelope, capacityLive100RequestHeader, prepareCapacityLive100Admission,
  reserveCapacityLive100Slot } from './capacity_run_admission.js';
import { createCapacityWorkGuard, installCapacityRpcMeter } from './capacity_work_guard.js';
import { capacityFixture } from './capacity_current_lab.js';
import { getFeedDeltaOperation } from './feed_delta.js';
import { legalPolicy, preparedArchiveLegalVersion, currentLegalPolicy } from './legal_policy.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (raw) await raw.terminate(); });
const source = 'a'.repeat(40), appId = '1:256947301604:web:' + 'b'.repeat(22), prefix = 'cap_0123456789ab_';
const env = { SHOUTOUT_CAPACITY_SOURCE: source, SHOUTOUT_CAPACITY_APP_ID: appId, SHOUTOUT_CAPACITY_UID_PREFIX: prefix };

async function fixture(t, name) {
  const openedAt = Date.now(), runId = 'live100-emulator-' + name;
  const e = capacityK6LiveServerEnvelope({ source, appId, runId, manifestDigest: 'c'.repeat(64), uidPrefix: prefix,
    uids: Array.from({ length: 100 }, (_, i) => prefix + i), openedAt });
  const saved = await raw.doc('capacityControl/current').get();
  await raw.doc('capacityRuns/' + runId).create(e.run); await raw.doc('capacityControl/current').set(e.control);
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' }); installCapacityRpcMeter(sdk);
  const paths = new Set(['capacityRuns/' + runId]);
  t.after(async () => {
    await sdk.terminate();
    for (const path of paths) await raw.doc(path).delete();
    if (saved.exists) await raw.doc('capacityControl/current').set(saved.data()); else await raw.doc('capacityControl/current').delete();
  });
  const f = { e, paths, clock: openedAt + 1, calls: 0 };
  f.invoke = async (account, phase, slot, core = async () => ({})) => {
    const uid = prefix + account, request = { auth: { uid }, rawRequest: { headers: { 'x-capacity-run': JSON.stringify({
      protocol: 'live100-v1', runId, manifestDigest: e.run.manifestDigest, phase, slot }) } } };
    paths.add('capacityRuns/' + runId + '/viewers/' + uid);
    const controlAdmission = { source, snapshot: null };
    const work = createCapacityWorkGuard(sdk, phase === 'seed' ? 'createShout' : 'getFeedPage', { allowEmulator: true, controlAdmission });
    let value;
    try { value = await work.run(async () => {
      const control = await work.db.doc('capacityControl/current').get(); controlAdmission.snapshot = control;
      controlAdmission.live = await prepareCapacityLive100Admission(work.db, control, capacityLive100RequestHeader(request),
        phase === 'seed' ? 'createShout' : 'getFeedPage', request, env, () => f.clock);
      await reserveCapacityLive100Slot(work.db, controlAdmission.live);
      f.calls++; return core(work.db, work, controlAdmission);
    }); } finally { f.lastMetrics = work.metrics(); }
    return value;
  };
  f.viewer = account => raw.doc('capacityRuns/' + runId + '/viewers/' + prefix + account);
  return f;
}

test('real SDK simultaneous duplicate slot admits one core; another UID and slot remain independent', { skip: !enabled }, async t => {
  const f = await fixture(t, 'concurrency');
  const results = await Promise.allSettled([f.invoke(0, 'measure', 0), f.invoke(0, 'measure', 0), f.invoke(1, 'measure', 0)]);
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 2);
  const failure = results.find(row => row.status === 'rejected').reason;
  assert.equal(failure.details?.reason, 'capacity-run-slot'); assert.equal(f.calls, 2);
  assert.deepEqual((await f.viewer(0).get()).get('measuredSlots'), [0]);
  assert.deepEqual((await f.viewer(1).get()).get('measuredSlots'), [0]);
  assert(f.lastMetrics.wireReadUnits <= 2000); assert(f.lastMetrics.wireWrites <= 10); assert.equal(f.lastMetrics.wireIndexReadBatches, 0);
  await f.invoke(0, 'measure', 1); assert.deepEqual((await f.viewer(0).get()).get('measuredSlots'), [0, 1]);
});

test('committed admission survives core failure and fresh instance; unused reserve and extra seed never execute', { skip: !enabled }, async t => {
  const f = await fixture(t, 'failure');
  await assert.rejects(f.invoke(99, 'measure', 40, async () => { throw Error('lost-core-response'); }), /lost-core-response/);
  await assert.rejects(f.invoke(99, 'measure', 40), error => error.details?.reason === 'capacity-run-slot');
  await assert.rejects(f.invoke(99, 'measure', 41), error => error.details?.reason === 'capacity-run-slot');
  await f.invoke(99, 'preflight', 0); await f.invoke(99, 'seed', 0); await f.invoke(99, 'seed', 1);
  await assert.rejects(f.invoke(99, 'seed', 2), error => error.details?.reason === 'capacity-run-slot');
  const row = (await f.viewer(99).get()).data();
  assert.equal(row.preflight, true); assert.deepEqual(row.seedSlots, [0, 1]); assert.deepEqual(row.measuredSlots, [40]);
  assert.equal(f.calls, 4);
});

test('pause and immutable-run replacement fence actual business commit after admission without refund', { skip: !enabled }, async t => {
  const f = await fixture(t, 'fences');
  for (const [slot, target] of [[0, 'control'], [1, 'run']]) {
    await raw.doc('capacityControl/current').set(f.e.control);
    await assert.rejects(f.invoke(0, 'measure', slot, async db => {
      if (target === 'control') await raw.doc('capacityControl/current').update({ mode: 'paused' });
      else await raw.doc('capacityRuns/' + f.e.run.runId).update({ openedAt: f.e.run.openedAt + 1 });
      await db.runTransaction(async tx => {
        const path = 'capacityGuardTests/live100-forbidden'; f.paths.add(path); tx.set(db.doc(path), { forbidden: true });
      });
    }), error => error.code === 'failed-precondition');
    assert.equal((await raw.doc('capacityGuardTests/live100-forbidden').get()).exists, false);
    assert.equal(f.lastMetrics.wireWrites, 1);
  }
  assert.deepEqual((await f.viewer(0).get()).get('measuredSlots'), [0, 1]);
});

test('wall deadline rejects new work before wire while owned rollback remains bounded and fresh instance cannot extend it', { skip: !enabled }, async t => {
  const f = await fixture(t, 'deadline');
  await assert.rejects(f.invoke(0, 'measure', 0, async db => {
    f.clock = f.e.run.deadlineAt;
    await db.runTransaction(async tx => { tx.set(db.doc('capacityGuardTests/deadline-forbidden'), {}); });
  }), error => error.code === 'failed-precondition');
  assert.equal(f.lastMetrics.wireWrites, 1); assert.deepEqual((await f.viewer(0).get()).get('measuredSlots'), [0]);
  await assert.rejects(f.invoke(0, 'measure', 1), error => error.code === 'failed-precondition');
  assert.equal(f.lastMetrics.wireWrites, 0); assert.equal(f.calls, 1);
});

test('real200-source cold/warm first pages include admission inside unchanged2000read10write2index envelope', { skip: !enabled }, async t => {
  const content = await capacityFixture(raw, t, { count: 200, actors: 2, authors: 2 });
  const f = await fixture(t, 'actual-feed'), uid = prefix + '0';
  const profile = (await raw.doc('users/' + content.viewer).get()).data();
  const disclosure = legalPolicy({ archiveDisclosureEnabled: true, version: preparedArchiveLegalVersion });
  await content.put([['users/' + uid, profile], ['publicProfiles/' + uid, { accountStatus: 'active' }],
    [`users/${uid}/legal/${currentLegalPolicy().acceptanceDocument}`, {}],
    [`users/${uid}/legal/${disclosure.acceptanceDocument}`, {}]]);
  for (const [slot, cold] of [[0, true], [1, false]]) {
    content.now += 1100;
    const reply = await f.invoke(0, 'measure', slot, db => getFeedDeltaOperation(content.request(uid, {
      format: 'delta-v1', wireFormat: 'feed-packed-v1', context: content.filters, cold }), db, {
      key: content.key, enabled: true, clock: content.clock, readOrdering: { maxBlockReads: 256 }, newsEnabled: true,
      newsRuntimeEnabled: true, recenterEnabled: true, consolidateAuthorChecks: true, compactResponsesEnabled: true }));
    assert.equal(reply.state, 'ready'); assert.equal(reply.bodyPage.rows.length, 50);
    assert.equal(reply.bodyPage.bodies.length, cold ? 50 : 0);
    assert(f.lastMetrics.wireReadUnits <= 2000); assert(f.lastMetrics.wireWrites <= 10);
    assert(f.lastMetrics.wireIndexReadBatches <= 2); assert(f.lastMetrics.wireWrites >= 1);
  }
});
