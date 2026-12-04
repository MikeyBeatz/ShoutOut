import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { capacityK6LiveServerEnvelope, capacityLive100RequestHeader, capacityLive100SlotCount,
  validateCapacityLive100Run } from './capacity_run_admission.js';
import { createCapacityWorkGuard, guardCapacityRequest } from './capacity_work_guard.js';

const openedAt = 1800000000000, prefix = 'cap_0123456789ab_';
const env = { SHOUTOUT_CAPACITY_SOURCE: 'a'.repeat(40), SHOUTOUT_CAPACITY_APP_ID: '1:256947301604:web:' + 'b'.repeat(22),
  SHOUTOUT_CAPACITY_PROJECT_NUMBER: '256947301604', SHOUTOUT_CAPACITY_UID_PREFIX: prefix };
const envelope = () => capacityK6LiveServerEnvelope({ source: env.SHOUTOUT_CAPACITY_SOURCE, appId: env.SHOUTOUT_CAPACITY_APP_ID,
  runId: 'live100-unit', manifestDigest: 'c'.repeat(64), uidPrefix: prefix,
  uids: Array.from({ length: 100 }, (_, i) => prefix + i), openedAt });
const metadata = (phase = 'measure', slot = 0) => ({ protocol: 'live100-v1', runId: 'live100-unit', manifestDigest: 'c'.repeat(64), phase, slot });
const request = (phase = 'measure', slot = 0, index = 0) => {
  const uid = prefix + index;
  return { auth: { uid, token: { email_verified: true, email: uid + '@example.invalid' } },
    app: { appId: env.SHOUTOUT_CAPACITY_APP_ID }, data: { expectedUserId: uid, untouched: true },
    rawRequest: { headers: { 'x-capacity-run': JSON.stringify(metadata(phase, slot)) } } };
};
function fixture() {
  const e = envelope(), values = new Map([['capacityControl/current', e.control], ['capacityRuns/' + e.run.runId, e.run],
    ['capacityWorkload/current', { v: 1, published: 0, comments: 0, reports: 0 }]]);
  const versions = new Map(), calls = { gets: 0, writes: 0, commits: 0 };
  let version = 0, uncertain = false;
  function reference(path) {
    return { path, get: async () => {
      calls.gets++; const stamp = versions.get(path) ?? 0;
      return { ref: reference(path), exists: values.has(path), updateTime: { isEqual: other => other?.stamp === stamp, stamp },
        get: key => values.get(path)?.[key], data: () => globalThis.structuredClone(values.get(path)) };
    } };
  }
  const db = { projectId: 'shoutout-capacity-20261201', _clientPool: { run: () => {} }, doc: reference,
    async runTransaction(operation) {
      const updates = [];
      const result = await operation({ get: ref => ref.get(), set: (ref, value) => updates.push([ref.path, value]),
        update: (ref, value) => updates.push([ref.path, { ...values.get(ref.path), ...value }]) });
      for (const [path, value] of updates) { calls.writes++; values.set(path, globalThis.structuredClone(value)); versions.set(path, ++version); }
      calls.commits++;
      if (uncertain) { uncertain = false; throw Error('unknown-commit-response'); }
      return result;
    } };
  return { db, calls, values, e, options: { database: db, configuration: { enabled: true }, env, clock: () => openedAt + 1 },
    mutate(path, value) { values.set(path, value); versions.set(path, ++version); }, uncertain() { uncertain = true; } };
}
const viewerPath = index => 'capacityRuns/live100-unit/viewers/' + prefix + index;

test('installer envelope fixes exactly100 UIDs,30min and4448 measured opportunities; digest matches independent canonical SHA', () => {
  const e = envelope(), { digest, ...basis } = e.run;
  const json = JSON.stringify(basis, (_, row) => row && typeof row === 'object' && !Array.isArray(row)
    ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row);
  assert.equal(digest, createHash('sha256').update(json).digest('hex'));
  assert.equal(e.control.runDigest, digest); assert.equal(e.run.deadlineAt, openedAt + 1800000);
  assert.equal(Array.from({ length: 100 }, (_, i) => capacityLive100SlotCount(i)).reduce((a, b) => a + b), 4448);
  assert.equal(capacityLive100SlotCount(0), 48); assert.equal(capacityLive100SlotCount(99), 41);
  for (const mutate of [r => { r.project = 'shoutout-dev-46c81'; }, r => { r.deadlineAt++; },
    r => { r.uids[99] = r.uids[0]; }, r => { delete r.uids[4]; }, r => { r.extra = true; },
    r => { r.source = 'b'.repeat(40); }, r => { r.manifestDigest = 'd'.repeat(64); }]) {
    const r = globalThis.structuredClone(e.run); mutate(r); assert.throws(() => validateCapacityLive100Run(r));
  }
});

test('header accepts only exact JSON single-use metadata, no app data changes or credentials', () => {
  assert.deepEqual(capacityLive100RequestHeader(request()), metadata());
  assert.equal(capacityLive100RequestHeader({}), null);
  for (const value of ['not-json', '{}', 'null', JSON.stringify({ ...metadata(), token: 'secret' }),
    JSON.stringify({ ...metadata(), slot: -1 }), JSON.stringify({ ...metadata(), phase: 'unused-reserve' }),
    [JSON.stringify(metadata())], JSON.stringify({ ...metadata(), protocol: 'other' })]) {
    assert.throws(() => capacityLive100RequestHeader({ rawRequest: { headers: { 'x-capacity-run': value } } }));
  }
});

test('all4548 feed slots and200 seed slots are mathematically finite; unused452 cannot reach core', async () => {
  const f = fixture(); let cores = 0;
  const invoke = (phase, slot, account = 0) => guardCapacityRequest(phase === 'seed' ? 'createShout' : 'getFeedPage',
    request(phase, slot, account), async () => { cores++; return {}; }, f.options);
  await invoke('preflight', 0); await invoke('measure', 47); await invoke('seed', 0); await invoke('seed', 1);
  await invoke('measure', 40, 99);
  for (const args of [['measure', 48], ['measure', 41, 99], ['seed', 2], ['preflight', 1]])
    await assert.rejects(invoke(...args), error => error.details?.reason === 'capacity-run-slot');
  assert.equal(cores, 5); assert.equal(f.calls.writes, 5);
  assert.deepEqual(f.values.get(viewerPath(0)), { v: 1, uid: prefix + '0', runDigest: f.e.run.digest,
    preflight: true, measuredSlots: [47], seedSlots: [0, 1] });
});

test('admitted failure and unknown commit cannot refund or replay a slot; metadata never reaches app data', async () => {
  const f = fixture(), req = request(); const originalData = req.data;
  await assert.rejects(guardCapacityRequest('getFeedPage', req, async () => { throw Error('core-failed'); }, f.options), /core-failed/);
  assert.equal(req.data, originalData); assert.equal(req.data.capacityRun, undefined);
  await assert.rejects(guardCapacityRequest('getFeedPage', req, () => { throw Error('must-not-enter'); }, f.options),
    error => error.details?.reason === 'capacity-run-slot');
  f.uncertain();
  await assert.rejects(guardCapacityRequest('getFeedPage', request('measure', 1), () => { throw Error('must-not-enter'); }, f.options), /unknown-commit-response/);
  await assert.rejects(guardCapacityRequest('getFeedPage', request('measure', 1), () => { throw Error('must-not-enter'); }, f.options),
    error => error.details?.reason === 'capacity-run-slot');
  assert.deepEqual(f.values.get(viewerPath(0)).measuredSlots, [0, 1]); assert.equal(f.calls.writes, 2);
});

test('cross-run/manifest/App/source bindings, paused/expired runs and every other endpoint fail before core', async () => {
  for (const mutate of [r => { r.app.appId = 'foreign'; }, r => { r.auth.uid = prefix + '100'; },
    r => { r.rawRequest.headers['x-capacity-run'] = JSON.stringify({ ...metadata(), runId: 'foreign' }); },
    r => { r.rawRequest.headers['x-capacity-run'] = JSON.stringify({ ...metadata(), manifestDigest: 'd'.repeat(64) }); },
    r => { delete r.rawRequest.headers['x-capacity-run']; }]) {
    const f = fixture(), r = request(); mutate(r);
    await assert.rejects(guardCapacityRequest('getFeedPage', r, () => { throw Error('must-not-enter'); }, f.options));
    assert.equal(f.calls.writes, 0);
  }
  for (const endpoint of ['getReadStatePage', 'syncReadBatch', 'createComment', 'toggleShoutReaction', 'toggleShoutSave', 'createContentReport']) {
    const f = fixture(); await assert.rejects(guardCapacityRequest(endpoint, request(), () => { throw Error('must-not-enter'); }, f.options));
    assert.equal(f.calls.writes, 0);
  }
  for (const now of [openedAt - 1, openedAt + 1800000, NaN]) {
    const f = fixture(); await assert.rejects(guardCapacityRequest('getFeedPage', request(), () => {}, { ...f.options, clock: () => now }));
    assert.equal(f.calls.writes, 0);
  }
});

test('immutable run or current change fences later business transaction; slot remains spent', async () => {
  for (const path of ['capacityControl/current', 'capacityRuns/live100-unit']) {
    const f = fixture(); let coreWrites = 0;
    await assert.rejects(guardCapacityRequest('getFeedPage', request(), async db => {
      f.mutate(path, f.values.get(path));
      await db.runTransaction(async tx => { coreWrites++; tx.set(db.doc('forbidden/effect'), {}); });
    }, f.options), error => error.code === 'failed-precondition');
    assert.equal(coreWrites, 0); assert.equal(f.calls.writes, 1); assert.equal(f.values.get(viewerPath(0)).measuredSlots[0], 0);
  }
});

test('malformed viewer history cannot reset financial admission or replace a partial row', async () => {
  for (const row of [{ v: 1 }, { v: 1, uid: prefix + '0', runDigest: envelope().run.digest,
    preflight: false, measuredSlots: [1, 0], seedSlots: [] }]) {
    const f = fixture(); f.values.set(viewerPath(0), row);
    await assert.rejects(guardCapacityRequest('getFeedPage', request(), () => {}, f.options));
    assert.equal(f.calls.writes, 0); assert.deepEqual(f.values.get(viewerPath(0)), row);
  }
});

test('legacy protocol remains transparent and does not consult the new clock/run/counters; foreign projects remain off', async () => {
  const f = fixture(); f.values.set('capacityControl/current', { v: 1, mode: 'active', source: env.SHOUTOUT_CAPACITY_SOURCE });
  const req = request(); delete req.rawRequest.headers['x-capacity-run'];
  assert.equal(await guardCapacityRequest('getFeedPage', req, async () => 'legacy', { ...f.options, clock: () => { throw Error('new-clock'); } }), 'legacy');
  assert.equal(f.calls.gets, 1); assert.equal(f.calls.writes, 0);
  await assert.rejects(guardCapacityRequest('getFeedPage', request(), () => 'must-not-enter', f.options));
  for (const projectId of ['shoutout-dev-46c81', 'shoutout-production-a1b34']) {
    const db = { projectId };
    assert.equal(await guardCapacityRequest('getFeedPage', request(), raw => raw, { database: db, configuration: { enabled: false } }), db);
    assert.throws(() => createCapacityWorkGuard(db, 'getFeedPage'), /exact-project/);
  }
});
