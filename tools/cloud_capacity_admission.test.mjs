import test from 'node:test';
import assert from 'node:assert/strict';
import { createCapacityManifest, validateCapacityManifest, digestCapacity, capacitySchedule } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { createCapacityAdmission, validateCapacityAdmission, createCapacityAdmissionFence } from './cloud_capacity_admission.mjs';

const source = 'a'.repeat(40), campaignDigest = 'b'.repeat(64);
function manifest() {
  return createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: 'capacity100-20261203-01', campaignDigest, admissionDigest: '0'.repeat(64) } });
}
function plan() {
  return { work: { bootstrap: { install: 400, inspect: 0 }, preparation: { install: 0, inspect: 40 },
    seededReadiness: { install: 0, inspect: 40 }, recovery: { install: 0, inspect: 10 } },
    identity: { sign: 100, signin: 100, lookup: 100, refresh: 100, appcheck: 32 },
    retry: { seed: 10, measured: Object.fromEntries(capacityEndpoints.map(e => [e, e === 'getFeedPage' ? 40 : 0])) },
    time: { preparationMs: 60000, seedWorkMs: 240000, seededReadinessMs: 60000, retryMs: 60000, cleanupMs: 180000 } };
}
function bind(m, report) {
  return createCapacityManifest({ ...m, run: { ...m.run, admissionDigest: report.digest } });
}
test('admission derives2113 measured offers,200serial seeds, bounded retries, one shared monitoring budget and650 cleanup reservations', () => {
  const m = manifest(), p = plan(), result = createCapacityAdmission(m, p);
  assert.equal(result.offeredMeasuredActions, 2113); assert.equal(result.initialPublications, 200);
  assert.equal(result.seedConcurrency, 1); assert.equal(result.cleanupSlots, 650);
  assert.equal(result.retryAttempts, 50); assert.equal(result.totals.measureAttempts, 2153);
  assert.equal(result.time.workMs, 1620000); assert.equal(result.time.workClockResets, 0);
  assert.deepEqual(result.monitoring, { initial: 10, periodic: 81, final: 10 });
  assert.equal(result.workManagement, 591); assert.equal(result.totals.lifecycleAttempts, 1883);
  assert.equal(result.endpointAttempts.lifecycle['operator.cleanup'], 650);
  assert(result.totals.costMicros < 330000000); assert.equal(result.executionAllowed, false);
  const linked = bind(m, result); assert.equal(validateCapacityAdmission(result, linked), result);
  assert.deepEqual(createCapacityAdmission(linked, p), result);
  p.work.bootstrap.install = 999; assert.equal(result.plan.work.bootstrap.install, 400);
});

test('750work +400Auth +32AppCheck +650cleanup +200seed is rejected at2032 lifecycle even without retry', () => {
  const p = plan(); p.retry.seed = 0; p.retry.measured.getFeedPage = 0; p.time.retryMs = 0;
  // A shorter work window has78periodic +20initial/final, so this is exactly750work.
  p.work.bootstrap.install = 562;
  assert.throws(() => createCapacityAdmission(manifest(), p), /counters-do-not-fit/);
});

test('admission refuses pretending three retries everywhere fit the original resource ceilings', () => {
  const m = manifest(), initial = createCapacityAdmission(m, plan()), p = plan();
  p.retry.seed = 400;
  for (const endpoint of capacityEndpoints) p.retry.measured[endpoint] = initial.offeredByEndpoint[endpoint] * 2;
  assert.throws(() => createCapacityAdmission(m, p), /counters-do-not-fit/);
  p.retry.measured.createContentReport++;
  assert.throws(() => createCapacityAdmission(m, p), /per-action-retries/);
});

test('phase timing includes the fixed120s seed gap,14minute scenario, export delay and separate funded cleanup', () => {
  const m = manifest(), p = plan(); p.time.seedWorkMs += 180001;
  assert.throws(() => createCapacityAdmission(m, p), /time-does-not-fit/);
  const q = plan(); q.time.cleanupMs = 3600000;
  assert.throws(() => createCapacityAdmission(m, q), /time-does-not-fit/);
  const r = plan(); r.time.retryMs = 0;
  assert.throws(() => createCapacityAdmission(m, r), /retry-time-required/);
});

test('omitted phases, incomplete identities, missingAppCheck, unbudgeted endpoints and unsafe arithmetic are refused', () => {
  for (const mutate of [p => { delete p.work.preparation; }, p => { p.work.bootstrap.install = 0; },
    p => { p.identity.signin = 99; }, p => { p.identity.appcheck = 0; }, p => { p.identity.unplanned = 1; },
    p => { p.work.bootstrap.install = Number.MAX_SAFE_INTEGER; }, p => { p.retry.measured.getFeedPage = -1; },
    p => { delete p.retry.measured.createComment; }, p => { p.time.seedWorkMs = NaN; }]) {
    const p = plan(); mutate(p); assert.throws(() => createCapacityAdmission(manifest(), p), /capacity-admission/);
  }
});

test('admission is bound to the exact source, campaign, run and plan and cannot authorize a different manifest', () => {
  const m = manifest(), report = createCapacityAdmission(m, plan()), linked = bind(m, report);
  const changedRun = createCapacityManifest({ ...linked, run: { ...linked.run, id: 'capacity100-20261203-02' } });
  assert.throws(() => validateCapacityAdmission(report, changedRun), /admission-changed/);
  const { digest: _digest, ...forged } = report; forged.totals = { ...report.totals, costMicros: 1 };
  assert.throws(() => validateCapacityAdmission(digestCapacity(forged), linked), /manifest-binding/);
  assert.throws(() => validateCapacityAdmission(report, m), /manifest-binding/);
});

test('importing admission leaves legacy v1 manifest reconstruction unchanged', () => {
  const m = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds() });
  assert.equal(m.v, 1); assert.equal(m.limits.costMicros, 420000000);
  assert.equal(validateCapacityManifest(m), m);
  assert.throws(() => createCapacityAdmission(m, plan()), /v2-run-required/);
});

function runtime() {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  let time = 1000, stored = null;
  const open = state => createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => time, state,
    save: value => { stored = structuredClone(value); } });
  const fence = open(null);
  return { m, report, fence, open: () => open(stored), stored: () => structuredClone(stored),
    setTime: n => { time = n; }, advance: ms => { time += ms; }, offers: capacitySchedule(m) };
}
test('runtime persists every conservative count before charge and refuses changed or unplanned actions without a refund', () => {
  const f = runtime(), request = { id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' };
  assert.equal(f.fence.reserve(request).alreadyReserved, false);
  assert.equal(Object.keys(f.stored().requests).length, 1);
  assert.equal(f.open().reserve(request).alreadyReserved, true);
  assert.equal(Object.keys(f.stored().requests).length, 1);
  assert.throws(() => f.fence.reserve({ ...request, endpoint: 'auth.signin' }), /request-changed/);
  for (const bad of [{ id: 'unplanned/0', endpoint: 'auth.sign', bucket: 'lifecycle' },
    { id: 'seed/0/0', endpoint: 'createShout', bucket: 'lifecycle' },
    { id: 'cleanup/650', endpoint: 'operator.cleanup', bucket: 'lifecycle' },
    { id: 'metrics/0', endpoint: 'operator.install', bucket: 'lifecycle' }])
    assert.throws(() => f.fence.reserve(bad), /request-/);
  assert.equal(Object.keys(f.stored().requests).length, 1);
});

test('runtime enforces the declared phase and endpoint capacities including the preallocated cleanup650', () => {
  const f = runtime();
  for (let i = 0; i < 100; i++) f.fence.reserve({ id: 'identity/' + i, endpoint: 'auth.sign', bucket: 'lifecycle' });
  assert.throws(() => f.fence.reserve({ id: 'identity/100', endpoint: 'auth.sign', bucket: 'lifecycle' }), /group-exhausted/);
  const reloaded = f.open();
  assert.throws(() => reloaded.reserve({ id: 'identity/100', endpoint: 'auth.sign', bucket: 'lifecycle' }), /group-exhausted/);
  for (let i = 0; i < 650; i++) reloaded.reserve({ id: 'cleanup/' + i, endpoint: 'operator.cleanup', bucket: 'lifecycle' });
  assert.equal(Object.keys(f.stored().requests).length, 750);
  assert.throws(() => reloaded.reserve({ id: 'cleanup/0', endpoint: 'operator.cleanup', bucket: 'lifecycle', attempt: 2 }), /request-phase/);
});

test('runtime admits only planned measured IDs and finite retry allowance after the ordered stage transitions', () => {
  const f = runtime(); f.fence.enter('seed'); f.fence.enter('seededReadiness'); f.fence.enter('measuring');
  const feed = f.offers.filter(row => row.endpoint === 'getFeedPage');
  assert.throws(() => f.fence.reserve({ id: feed[0].id, endpoint: 'getFeedPage', attempt: 2 }), /attempt-order/);
  for (let i = 0; i < 41; i++) f.fence.reserve({ id: feed[i].id, endpoint: 'getFeedPage' });
  for (let i = 0; i < 40; i++) f.fence.reserve({ id: feed[i].id, endpoint: 'getFeedPage', attempt: 2 });
  assert.throws(() => f.fence.reserve({ id: feed[40].id, endpoint: 'getFeedPage', attempt: 2 }), /group-exhausted/);
  assert.throws(() => f.fence.reserve({ id: 'invented', endpoint: 'getFeedPage' }), /request-phase/);
  assert.throws(() => f.fence.reserve({ id: feed[0].id, endpoint: 'getReadStatePage' }), /request-changed/);
  assert.throws(() => f.fence.enter('seed'), /phase-order/);
  f.fence.enter('recovery');
  assert.throws(() => f.fence.reserve({ id: feed[1].id, endpoint: 'getFeedPage' }), /request-phase/);
});

test('phase and absolute time budgets survive restart without resetting a same-phase entry', () => {
  const f = runtime(); f.advance(120000); f.fence.enter('preparation');
  // preparation has60s plus the single60s shared retry pool. No fresh pool
  // appears on reload or re-entry into the same phase.
  const reopened = f.open(); f.advance(1);
  assert.throws(() => reopened.check(), /phase-time-exhausted/);
  assert.throws(() => reopened.enter('seed'), /phase-time-exhausted/);
  assert.throws(() => reopened.reserve({ id: 'metrics/0', endpoint: 'operator.inspect', bucket: 'lifecycle' }), /phase-time-exhausted/);
  f.setTime(1); assert.throws(() => reopened.check(), /clock-regressed/);
});

test('measuring and recovery share840s because recovery may start before720s of offered schedule has elapsed', () => {
  const f = runtime(); f.fence.enter('seed'); f.fence.enter('seededReadiness'); f.fence.enter('measuring');
  f.advance(630000); f.fence.enter('recovery'); f.advance(210000);
  assert.equal(f.fence.check().retryTimeUsedMs, 0);
  f.fence.enter('finalExport'); f.advance(240000); assert.equal(f.fence.check().retryTimeUsedMs, 0);
});

test('measurement cannot begin without the full14minute scenario plus export allowance left in the original work window', () => {
  const f = runtime(); f.fence.enter('seed'); f.fence.enter('seededReadiness');
  f.setTime(1000 + f.report.time.workMs - 1080000 + 1);
  assert.throws(() => f.fence.enter('measuring'), /measurement-window-too-short/);
  assert.equal(f.stored().phase, 'seededReadiness');
  const g = runtime(); g.advance(60000); g.fence.enter('seed'); g.advance(420000);
  g.fence.enter('seededReadiness'); g.advance(60000); g.fence.enter('measuring');
  g.advance(1000); g.fence.enter('measuring'); // same-phase entry never restarts the scenario
  assert.equal(g.stored().phaseStartedAt, 541000);
});

test('expired work can be reloaded for funded cleanup while all new work and clock resets remain forbidden', () => {
  const f = runtime(); f.fence.reserve({ id: 'cleanup/0', endpoint: 'operator.cleanup', bucket: 'lifecycle' });
  f.advance(1800001); const reopened = f.open();
  assert.throws(() => reopened.check(), /phase-time-exhausted/);
  reopened.enter('cleanup'); assert.equal(reopened.check().cleanupFinancedAfterStop, true);
  assert.equal(reopened.reserve({ id: 'cleanup/0', endpoint: 'operator.cleanup', bucket: 'lifecycle' }).alreadyReserved, true);
  assert.throws(() => reopened.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' }), /cleanup-only/);
  f.advance(180001); assert.equal(reopened.check().cleanupOverdue, true);
  assert.throws(() => reopened.enter('preparation'), /phase-order/);
  const broken = f.stored(); broken.startedAt = 2;
  assert.throws(() => createCapacityAdmissionFence(f.report, f.m, { startedAt: 1000, now: () => 2000000, state: broken }), /runtime-state/);
});

test('completion requires the complete2113 measured and200 seed trace, minimum identities, final metrics and650 preallocated cleanup', () => {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  const fence = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => 1000, save: () => {} });
  assert.throws(() => fence.requireBaseComplete(), /base-incomplete/);
  fence.reserve({ id: 'management/prior/0', endpoint: 'operator.install', bucket: 'lifecycle' });
  for (let i = 0; i < 650; i++) fence.reserve({ id: 'cleanup/' + i, endpoint: 'operator.cleanup', bucket: 'lifecycle' });
  for (let i = 0; i < 10; i++) fence.reserve({ id: 'metrics/' + i, endpoint: 'operator.inspect', bucket: 'lifecycle' });
  for (let i = 0; i < 100; i++) for (const [j, endpoint] of ['auth.sign', 'auth.signin', 'auth.lookup'].entries())
    fence.reserve({ id: 'identity/' + (3 * i + j), endpoint, bucket: 'lifecycle' });
  fence.reserve({ id: 'identity/300', endpoint: 'appcheck.exchange', bucket: 'lifecycle' });
  fence.enter('seed');
  for (let i = 0; i < 200; i++) fence.reserve({ id: `seed/${Math.floor(i / 100)}/${i % 100}`, endpoint: 'createShout', bucket: 'lifecycle' });
  fence.enter('seededReadiness'); fence.enter('measuring');
  for (const event of capacitySchedule(m)) fence.reserve({ id: event.id, endpoint: event.endpoint });
  fence.enter('recovery'); fence.enter('finalExport');
  // Merely returning complete:true from an injected runSchedule is not enough;
  // the final-window metric requests still have to appear in the trace.
  assert.throws(() => fence.requireBaseComplete(), /base-incomplete/);
  for (let i = 10; i < 20; i++) fence.reserve({ id: 'metrics/' + i, endpoint: 'operator.inspect', bucket: 'lifecycle' });
  assert.deepEqual(fence.requireBaseComplete(), { completeTrace: true, serverAcknowledgmentsVerified: false });
  assert.equal(fence.phase, 'finalExport');
  const completed = fence.snapshot();
  for (const id of ['seed/1/99', capacitySchedule(m)[0].id, 'cleanup/649', 'identity/0', 'identity/300',
    'metrics/19', 'management/prior/0']) {
    const partial = structuredClone(completed), missing = Object.entries(partial.requests).find(([, row]) => row.id === id)[0];
    delete partial.requests[missing];
    const incomplete = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => 1000, state: partial });
    assert.throws(() => incomplete.requireBaseComplete(), /base-incomplete/);
  }
});

test('same-clock checks retain validation but save once; advanced time, reservations and phase entries still persist', () => {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  let time = 1000, writes = 0, stored;
  const fence = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => time,
    save: state => { writes++; stored = structuredClone(state); } });
  assert.equal(writes, 1);
  for (let i = 0; i < 100; i++) assert.equal(fence.check().workElapsedMs, 0);
  assert.equal(writes, 1);
  time++;
  for (let i = 0; i < 100; i++) assert.equal(fence.check().workElapsedMs, 1);
  assert.equal(writes, 2); assert.equal(stored.checkedAt, 1001);
  fence.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' });
  assert.equal(writes, 3); fence.check(); assert.equal(writes, 3);
  fence.enter('seed'); assert.equal(writes, 4); fence.check(); assert.equal(writes, 4);
  fence.enter('seed'); assert.equal(writes, 5); // entry durability remains unchanged
  fence.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' });
  assert.equal(writes, 6); fence.check(); assert.equal(writes, 6);
  assert.equal(Object.keys(stored.requests).length, 1);
  time = 1000; assert.throws(() => fence.check(), /clock-regressed/); assert.equal(writes, 6);
});

test('a same-clock check retries a failed save of clock, reservation or phase before it can skip later writes', () => {
  for (const mutation of ['clock', 'reservation', 'phase']) {
    const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
    let time = 1000, writes = 0, fail = false, stored;
    const fence = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => time,
      save: state => { writes++; if (fail) throw Error('disk-write-failed'); stored = structuredClone(state); } });
    fail = true;
    const action = mutation === 'clock' ? () => { time++; fence.check(); } : mutation === 'reservation' ?
      () => fence.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' }) : () => fence.enter('seed');
    assert.throws(action, /disk-write-failed/); assert.equal(writes, 2);
    assert.deepEqual(stored.requests, {}); assert.equal(stored.phase, 'preparation'); assert.equal(stored.checkedAt, 1000);
    assert.throws(() => fence.check(), /disk-write-failed/); assert.equal(writes, 3);
    fail = false; fence.check(); assert.equal(writes, 4);
    assert.deepEqual(stored, fence.snapshot());
    for (let i = 0; i < 100; i++) fence.check();
    assert.equal(writes, 4);
    assert.equal(Object.keys(stored.requests).length, mutation === 'reservation' ? 1 : 0);
    assert.equal(stored.phase, mutation === 'phase' ? 'seed' : 'preparation');
  }
});

test('restored checks establish a successful local save without clock reset and still reject expired time at the same timestamp', () => {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  let time = 1000, writes = 0, stored;
  const open = state => createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => time, state,
    save: value => { writes++; stored = structuredClone(value); } });
  const original = open(null); time = 1001; original.check();
  const before = writes, restored = open(stored);
  assert.equal(writes, before); restored.check(); assert.equal(writes, before + 1);
  restored.check(); assert.equal(writes, before + 1); assert.equal(stored.checkedAt, 1001);
  // Loading an expired work phase is permitted solely to reach funded
  // cleanup. An equal checkedAt must never bypass the actual time check.
  const expired = structuredClone(stored); time = expired.checkedAt = 121001;
  const expiredWork = open(expired);
  assert.throws(() => expiredWork.check(), /phase-time-exhausted/);
  assert.throws(() => expiredWork.check(), /phase-time-exhausted/); assert.equal(writes, before + 1);
  expiredWork.enter('cleanup'); assert.equal(expiredWork.check().cleanupFinancedAfterStop, true);
  assert.equal(writes, before + 2); // cleanup entry writes; unchanged check does not
});

test('fixed cleanup preallocation persists its entire remaining prefix once and never reacquires its allowance', () => {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  let writes = 0, stored;
  const fence = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => 1000,
    save: value => { writes++; stored = structuredClone(value); } });
  for (let slot = 0; slot < 2; slot++) fence.reserve({ id: 'cleanup/' + slot, endpoint: 'operator.cleanup', bucket: 'lifecycle' });
  const before = writes;
  assert.deepEqual(fence.reserveCleanupSlots(), { reserved: 650, newlyReserved: 648 });
  assert.equal(writes, before + 1); assert.equal(Object.keys(stored.requests).length, 650);
  assert(Object.values(stored.requests).every(row => row.attempt === 1 && row.endpoint === 'operator.cleanup' &&
    row.bucket === 'lifecycle' && row.group === 'cleanup-preallocated|lifecycle|operator.cleanup'));
  const complete = structuredClone(stored);
  assert.deepEqual(fence.reserveCleanupSlots(), { reserved: 650, newlyReserved: 0 });
  assert.equal(writes, before + 1); assert.deepEqual(fence.snapshot(), complete);
});

test('cleanup preallocation rejects a gapped old prefix before changing any request or persisted state', () => {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  let writes = 0;
  const fence = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => 1000, save: () => writes++ });
  fence.reserve({ id: 'cleanup/1', endpoint: 'operator.cleanup', bucket: 'lifecycle' });
  const before = fence.snapshot(), count = writes;
  assert.throws(() => fence.reserveCleanupSlots(), /cleanup-prefix-conflict/);
  assert.equal(writes, count); assert.deepEqual(fence.snapshot(), before);
});

test('failed cleanup WAL remains dirty for same-clock retry; expired time cannot acquire the group', () => {
  const initial = manifest(), report = createCapacityAdmission(initial, plan()), m = bind(initial, report);
  let writes = 0, fail = false, time = 1000, stored;
  const fence = createCapacityAdmissionFence(report, m, { startedAt: 1000, now: () => time,
    save: value => { writes++; if (fail) throw Error('cleanup-wal-write-failed'); stored = structuredClone(value); } });
  fail = true;
  assert.throws(() => fence.reserveCleanupSlots(), /cleanup-wal-write-failed/);
  assert.equal(Object.keys(stored.requests).length, 0); assert.equal(writes, 2);
  assert.throws(() => fence.check(), /cleanup-wal-write-failed/); assert.equal(writes, 3);
  fail = false; fence.check(); assert.equal(writes, 4); assert.equal(Object.keys(stored.requests).length, 650);
  assert.equal(fence.reserveCleanupSlots().newlyReserved, 0); assert.equal(writes, 4);
  time = 121001;
  assert.throws(() => fence.reserveCleanupSlots(), /phase-time-exhausted/); assert.equal(writes, 4);
});
