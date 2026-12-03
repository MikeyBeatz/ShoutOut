import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { createCapacitySupervisor, capacityMetricTypes } from './cloud_capacity_supervision.mjs';
import { createCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

const emptyResponse = () => ({ status: 200, data: { timeSeries: [] } });
const turn = () => new Promise(ok => setImmediate(ok));
function fixture(t, { diagnostics, v = 2, mock = true, request } = {}) {
  let supervisor, now = 100000, reserveDelay = 0, heartbeatDelay = 0, settleDelay = 0, clockReads = 0;
  t.after(() => supervisor?.close());
  const folder = testCapacityFolder(t), file = resolve(folder, 'supervision.json'), stopFile = resolve(folder, 'STOP');
  const events = [], manifest = { v, mock, digest: 'b'.repeat(64), limits: { oversightMs: 30000 } };
  const bank = { manifest, state: {},
    heartbeat() { events.push(['heartbeat', now]); now += heartbeatDelay; },
    check() { events.push(['check', now]); },
    reserve(row) { events.push(['reserve', row.id, now]); now += reserveDelay; return { done: false, attempt: 1 }; },
    settle(id, status) { events.push(['settle', id, status, now]); now += settleDelay; },
    stop(reason) { events.push(['stop', reason, now]); } };
  const port = { request: async row => { events.push(['request', row.id, now]); return request ? request(row, api) : emptyResponse(); } };
  const api = { folder, file, stopFile, manifest, bank, port, events, clock: () => now,
    clockReads: () => clockReads,
    setNow(value) { now = value; }, addTime(value) { now += value; },
    setDelays(value) { ({ reserveDelay = reserveDelay, heartbeatDelay = heartbeatDelay, settleDelay = settleDelay } = value); },
    open() { supervisor = createCapacitySupervisor(manifest, { bank, port, file, stopFile, clock: () => { clockReads++; return now; },
      registry: { record: () => events.push(['registry', now]) }, ...(diagnostics === undefined ? {} : { diagnostics }) }); return supervisor; } };
  return api;
}

test('diagnostics requires the genuine local mock-v2 capability before checkpoint or bank access', t => {
  const folder = testCapacityFolder(t), file = resolve(folder, 'invalid.json'), stopFile = resolve(folder, 'STOP');
  writeFileSync(file, 'invalid-existing-checkpoint');
  const original = readFileSync(file), genuine = createCapacityTimingDiagnostics();
  let accessed = 0;
  const bank = { get manifest() { accessed++; throw Error('bank-accessed'); } };
  const forged = Object.freeze({ get record() { accessed++; throw Error('forged-record-read'); }, snapshot() {} });
  for (const [manifest, diagnostics] of [
    [{ v: 2, mock: true }, forged], [{ v: 1, mock: true }, genuine],
    [{ v: 2, mock: false }, genuine], [{ v: 2 }, genuine],
  ]) assert.throws(() => createCapacitySupervisor(manifest, { bank, port: { request() { accessed++; } },
    file, stopFile, diagnostics }), /capacity-supervisor-local-diagnostics-required/);
  assert.equal(accessed, 0); assert.deepEqual(readFileSync(file), original);
  assert.equal(existsSync(stopFile), false); assert.equal(genuine.snapshot().totalRecords, 0);
});

test('the default supervisor retains v1/live compatibility, clock-call ordering and durable schema', async t => {
  const f = fixture(t, { v: 1, mock: false }), supervisor = f.open();
  await supervisor.start();
  assert.equal(supervisor.healthy(), true); supervisor.beforeAttempt({});
  supervisor.onTransport({ completedAt: 99999 }); await supervisor.close();
  assert.equal(f.events.filter(row => row[0] === 'request').length, capacityMetricTypes.length);
  for (let i = 0; i < capacityMetricTypes.length; i++) assert.deepEqual(f.events.slice(i * 4, i * 4 + 4).map(row => row[0]),
    ['heartbeat', 'reserve', 'request', 'settle']);
  assert.deepEqual(f.events.slice(-2).map(row => row[0]), ['check', 'registry']);
  assert.equal(f.clockReads(), 37);
  const durable = readCapacityCheckpoint(f.file);
  assert.deepEqual(Object.keys(durable).sort(), ['counter', 'digest', 'lastApiAt', 'lastRequestAt', 'metricIndex', 'metrics',
    'reason', 'samples', 'startedAt', 'stopped'].sort());
  assert.equal(durable.lastApiAt, 100000); assert.equal(durable.lastRequestAt, 99999);
  assert.equal(durable.counter, 10); assert.equal(durable.stopped, false);
  assert.equal(Object.hasOwn(supervisor.summary(), 'timingObservationFailures'), false);
  assert.equal(readFileSync(f.file, 'utf8').includes('diagnostic'), false);
});

test('scheduled dispatch preserves its old due time and observes receipt before settlement without refreshing authority', async t => {
  const diagnostics = createCapacityTimingDiagnostics(); let finish;
  const f = fixture(t, { diagnostics, request: (_row, actual) => {
    if (actual.events.filter(row => row[0] === 'request').length <= 10) return emptyResponse();
    return new Promise(ok => { finish = ok; });
  } }), supervisor = f.open();
  await supervisor.start(); const last = supervisor.summary().lastApiAt;
  f.setDelays({ heartbeatDelay: 50, reserveDelay: 25, settleDelay: 700 }); f.setNow(last + 20010);
  supervisor.tick();
  const pending = diagnostics.snapshot().records;
  const tick = pending.findLast(row => row.kind === 'tick'), started = pending.findLast(row => row.kind === 'poll-start');
  assert.deepEqual({ at: tick.at, dueAt: tick.dueAt, lastTick: tick.lastTick, lastApiAt: tick.lastApiAt, ageMs: tick.ageMs },
    { at: last + 20010, dueAt: last + 1000, lastTick: last, lastApiAt: last, ageMs: 20010 });
  assert.equal(started.dueAt, last + 20000); assert.equal(started.at, last + 20085);
  assert.equal(started.ageMs, 20085); assert.equal(started.counter, 11);
  assert.equal(supervisor.summary().lastApiAt, last);
  assert.equal(pending.filter(row => row.kind === 'poll-end').length, 10);
  f.addTime(5); const receivedAt = f.clock(); finish(emptyResponse()); await turn();
  const ended = diagnostics.snapshot().records.findLast(row => row.kind === 'poll-end');
  assert.equal(ended.at, receivedAt); assert.equal(ended.lastApiAt, last);
  assert.equal(ended.ageMs, receivedAt - last); assert.equal(ended.counter, started.counter); assert.equal(ended.dueAt, started.dueAt);
  assert.equal(supervisor.summary().lastApiAt, receivedAt); assert.equal(f.clock(), receivedAt + 700);
  assert.equal(supervisor.healthy(), true);
  assert.equal(diagnostics.snapshot().maxPollDispatchLagMs, 85);
  assert.equal(supervisor.summary().timingObservationFailures, 0);
});

test('an expired scheduled tick is recorded before the original guard stops it and never dispatches a late poll', async t => {
  const diagnostics = createCapacityTimingDiagnostics(), f = fixture(t, { diagnostics }), supervisor = f.open();
  await supervisor.start(); const before = f.events.length;
  f.setNow(130000); supervisor.tick();
  assert.deepEqual(f.events.slice(before), [['stop', 'metrics-oversight-lost', 130000]]);
  assert.equal(supervisor.summary().lastApiAt, 100000); assert.equal(supervisor.summary().stopped, true);
  assert.equal(supervisor.signal.aborted, true);
  const rows = diagnostics.snapshot().records;
  assert.deepEqual(rows.slice(-2).map(row => row.kind), ['tick', 'supervisor-stop']);
  assert.equal(rows.at(-2).dueAt, 101000); assert.equal(rows.at(-2).ageMs, 30000);
  assert.deepEqual(Object.keys(rows.at(-1)).sort(), ['seq', 'kind', 'at', 'lastApiAt', 'ageMs'].sort());
  assert.equal(rows.at(-1).ageMs, 30000);
  supervisor.tick(); assert.equal(supervisor.healthy(), false);
  assert.equal(diagnostics.snapshot().counts['supervisor-stop'], 1);
  assert.equal(f.events.filter(row => row[0] === 'request').length, 10);
});

test('a received but invalid metrics response is observed without turning it into freshness or retry authority', async t => {
  const diagnostics = createCapacityTimingDiagnostics(); let rejectResponse = false;
  const f = fixture(t, { diagnostics, request: () => rejectResponse ? { status: 503, data: {} } : emptyResponse() }), supervisor = f.open();
  await supervisor.start(); rejectResponse = true; f.setNow(120000); supervisor.tick(); await turn();
  assert.equal(supervisor.summary().lastApiAt, 100000); assert.equal(supervisor.summary().reason, 'metrics-poll-failed');
  assert.equal(supervisor.summary().metricPolls, 10); assert.equal(supervisor.summary().stopped, true);
  const rows = diagnostics.snapshot().records;
  assert.deepEqual(rows.slice(-3).map(row => row.kind), ['poll-start', 'poll-end', 'supervisor-stop']);
  assert.equal(rows.at(-2).lastApiAt, 100000); assert.equal(rows.at(-2).ageMs, 20000);
  assert.equal(rows.at(-2).counter, 11);
  supervisor.tick(); assert.equal(f.events.filter(row => row[0] === 'request').length, 11);
});

test('a manual STOP remains authoritative and bounded scalar records never retain request identities', async t => {
  const diagnostics = createCapacityTimingDiagnostics(), f = fixture(t, { diagnostics }), supervisor = f.open();
  await supervisor.start();
  for (let i = 1; i <= 1100; i++) { f.setNow(100000 + i); supervisor.tick(); }
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.totalRecords, 1120); assert.equal(snapshot.records.length, 1024); assert.equal(snapshot.droppedRecords, 96);
  assert.equal(snapshot.counts.tick, 1100); assert.equal(snapshot.counts['poll-start'], 10); assert.equal(snapshot.counts['poll-end'], 10);
  assert.ok(snapshot.records.every(row => Object.entries(row).every(([key, value]) => ['kind'].includes(key) ||
    value === null || typeof value === 'number')));
  writeFileSync(f.stopFile, 'STOP'); supervisor.tick();
  assert.equal(supervisor.summary().reason, 'manual-stop-file'); assert.equal(supervisor.summary().lastApiAt, 100000);
  assert.equal(f.events.filter(row => row[0] === 'request').length, 10);
  assert.deepEqual(diagnostics.snapshot().records.slice(-2).map(row => row.kind), ['tick', 'supervisor-stop']);
  const again = diagnostics.snapshot(); again.records.length = 0;
  assert.equal(diagnostics.snapshot().records.length, 1024);
});

test('invalid diagnostic clocks cannot obstruct the original guard, abort or durable STOP and remain explicitly incomplete', async t => {
  for (const invalid of [99999, -1, NaN, Infinity, Symbol('invalid-clock'), 99999n]) {
    const diagnostics = createCapacityTimingDiagnostics(), observed = fixture(t, { diagnostics }), original = fixture(t);
    const withDiagnostics = observed.open(), withoutDiagnostics = original.open();
    await withDiagnostics.start(); await withoutDiagnostics.start();
    for (const f of [observed, original]) {
      f.setNow(invalid);
      f.bank.heartbeat = () => { f.events.push(['heartbeat-invalid-clock']); throw Error('original-invalid-clock'); };
    }
    assert.doesNotThrow(() => withDiagnostics.tick()); assert.doesNotThrow(() => withoutDiagnostics.tick());
    assert.equal(withDiagnostics.signal.aborted, true); assert.equal(withoutDiagnostics.signal.aborted, true);
    const { timingObservationFailures, ...observedSummary } = withDiagnostics.summary();
    assert.equal(timingObservationFailures, 2); assert.deepEqual(observedSummary, withoutDiagnostics.summary());
    assert.deepEqual(observed.events, original.events);
    assert.deepEqual(readFileSync(observed.file), readFileSync(original.file));
    const trace = diagnostics.snapshot();
    assert.equal(trace.totalRecords, 20); assert.equal(trace.counts.tick, 0); assert.equal(trace.counts['supervisor-stop'], 0);
    assert.equal(trace.counts['poll-start'], 10); assert.equal(trace.counts['poll-end'], 10);
  }
});
