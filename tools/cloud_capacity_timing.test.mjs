import test from 'node:test';
import assert from 'node:assert/strict';
import { createCapacityTimingDiagnostics, isCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

const launch = at => ({ at, plannedAtMs: at, actualStartMs: at, running: 1 });

test('diagnostics is a genuine frozen observation capability, with isolated empty snapshots', () => {
  const diagnostics = createCapacityTimingDiagnostics();
  assert.equal(Object.isFrozen(diagnostics), true); assert.equal(isCapacityTimingDiagnostics(diagnostics), true);
  for (const value of [undefined, null, false, 1, 'token', {}, { ...diagnostics }, Object.create(diagnostics),
    new Proxy(diagnostics, { get() { throw Error('proxy-must-not-be-inspected'); } })])
    assert.equal(isCapacityTimingDiagnostics(value), false);
  const first = diagnostics.snapshot();
  assert.equal(first.kind, 'capacity-local-scalar-timing'); assert.equal(first.capacity, 1024);
  assert.equal(first.totalRecords, 0); assert.equal(first.droppedRecords, 0); assert.deepEqual(first.records, []);
  assert.equal(Object.values(first.counts).reduce((sum, value) => sum + value, 0), 0);
  first.counts.launch = 99; first.records.push({ secret: 'never-retained' });
  assert.equal(diagnostics.snapshot().counts.launch, 0); assert.deepEqual(diagnostics.snapshot().records, []);
});

test('ring retains exactly the last1024 events while totals and maxima include dropped events', () => {
  const diagnostics = createCapacityTimingDiagnostics();
  diagnostics.record('tick', { at: 10000, dueAt: 100, lastApiAt: 1, ageMs: 9999, lastTick: 0 });
  for (let n = 0; n < 3073; n++) diagnostics.record('launch', launch(10001 + n));
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.totalRecords, 3074); assert.equal(snapshot.droppedRecords, 2050);
  assert.equal(snapshot.counts.tick, 1); assert.equal(snapshot.counts.launch, 3073);
  assert.equal(snapshot.records.length, 1024); assert.equal(snapshot.records[0].seq, 2051);
  assert.equal(snapshot.records.at(-1).seq, 3074); assert.equal(snapshot.records[0].at, 12050);
  assert(snapshot.records.every((record, index) => record.seq === 2051 + index && record.kind === 'launch'));
  assert.equal(snapshot.maxTickLagMs, 9900); assert.equal(snapshot.maxPollAgeMs, 9999);
  assert.equal(snapshot.maxPollDispatchLagMs, 0);
});

test('all agreed schemas preserve supplied scalar times and arbitrary field order without sampling a clock', () => {
  const diagnostics = createCapacityTimingDiagnostics();
  const originalNow = Date.now; Date.now = () => { throw Error('collector-must-not-read-clock'); };
  try {
    diagnostics.record('launch', { running: 2, actualStartMs: 8, plannedAtMs: 5, at: 8 });
    diagnostics.record('yield-start', { running: 2, at: 9 });
    diagnostics.record('yield-end', { at: 10, running: 1 });
    diagnostics.record('wave-start', { dueCount: 3, at: 11, running: 1, elapsedMs: 11 });
    diagnostics.record('tick', { ageMs: 10, lastTick: 7, dueAt: 9, at: 12, lastApiAt: 2 });
    diagnostics.record('poll-start', { at: 13, dueAt: 9, lastApiAt: 2, ageMs: 11, counter: 1 });
    diagnostics.record('poll-end', { at: 15, dueAt: null, lastApiAt: 15, ageMs: 0, counter: 1 });
    diagnostics.record('supervisor-stop', { at: 20, lastApiAt: 15, ageMs: 5 });
  } finally { Date.now = originalNow; }
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.totalRecords, 8); assert.equal(snapshot.droppedRecords, 0);
  assert(Object.values(snapshot.counts).every(count => count === 1));
  assert.equal(snapshot.maxTickLagMs, 3); assert.equal(snapshot.maxPollDispatchLagMs, 4); assert.equal(snapshot.maxPollAgeMs, 11);
  assert.deepEqual(snapshot.records[0], { seq: 1, kind: 'launch', at: 8, plannedAtMs: 5, actualStartMs: 8, running: 2 });
});

test('nullable unknown poll times are accepted, and early dispatch never creates a negative maximum', () => {
  const diagnostics = createCapacityTimingDiagnostics();
  diagnostics.record('tick', { at: 2, dueAt: 3, lastApiAt: null, ageMs: null, lastTick: 0 });
  diagnostics.record('poll-start', { at: 3, dueAt: null, lastApiAt: null, ageMs: null, counter: 0 });
  diagnostics.record('poll-end', { at: 4, dueAt: null, lastApiAt: 4, ageMs: 0, counter: 1 });
  diagnostics.record('supervisor-stop', { at: 5, lastApiAt: null, ageMs: null });
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.maxTickLagMs, 0); assert.equal(snapshot.maxPollDispatchLagMs, 0); assert.equal(snapshot.maxPollAgeMs, 0);
  assert.equal(snapshot.records[1].dueAt, null);
});

test('strict schemas reject unknown kinds, missing/extra fields, nonnumeric values and nonplain containers without retention', () => {
  const diagnostics = createCapacityTimingDiagnostics(); diagnostics.record('launch', launch(1));
  const before = diagnostics.snapshot(), invalid = [undefined, null, [], new Date(), new Number(1),
    { ...launch(2), token: 'Bearer sensitive-token' }, { ...launch(2), seq: 99 }, { ...launch(2), kind: 'other' },
    { at: 2, plannedAtMs: 2, actualStartMs: 2 }, { ...launch(2), at: null }, { ...launch(2), at: undefined },
    { ...launch(2), at: '2' }, { ...launch(2), at: false }, { ...launch(2), at: {} }, { ...launch(2), at: [] },
    { ...launch(2), at: 1n }, { ...launch(2), at: Symbol('secret') }, { ...launch(2), at: () => 2 },
    { ...launch(2), at: NaN }, { ...launch(2), at: Infinity }, { ...launch(2), at: -Infinity }, { ...launch(2), at: -1 },
    { ...launch(2), [Symbol('secret')]: 2 }, Object.create({ ...launch(2) })];
  for (const fields of invalid) assert.throws(() => diagnostics.record('launch', fields), /^TypeError: capacity-timing-diagnostic-record$/);
  for (const kind of ['unknown-token', '', '__proto__', 'constructor', null, 2, Symbol('secret')])
    assert.throws(() => diagnostics.record(kind, launch(2)), /^TypeError: capacity-timing-diagnostic-record$/);
  assert.deepEqual(diagnostics.snapshot(), before); assert(!JSON.stringify(diagnostics.snapshot()).includes('sensitive-token'));
});

test('accessors and proxies are rejected without evaluating arbitrary user code', () => {
  const diagnostics = createCapacityTimingDiagnostics(); let calls = 0;
  const accessor = { ...launch(1) }; Object.defineProperty(accessor, 'at', { enumerable: true, get() { calls++; return 1; } });
  const hidden = { ...launch(1) }; Object.defineProperty(hidden, 'at', { enumerable: false, value: 1 });
  const proxy = new Proxy(launch(1), { ownKeys() { calls++; return []; }, getPrototypeOf() { calls++; return Object.prototype; } });
  for (const row of [accessor, hidden, proxy]) assert.throws(() => diagnostics.record('launch', row), /timing-diagnostic-record/);
  assert.equal(calls, 0); assert.equal(diagnostics.snapshot().totalRecords, 0);
  const plain = Object.assign(Object.create(null), launch(1));
  diagnostics.record('launch', plain); assert.equal(diagnostics.snapshot().totalRecords, 1);
});

test('recorded inputs and returned snapshots cannot mutate ring contents, counts or sequence numbers', () => {
  const diagnostics = createCapacityTimingDiagnostics(), fields = launch(7);
  assert.equal(diagnostics.record('launch', fields), undefined); fields.at = 999;
  const snapshot = diagnostics.snapshot(); snapshot.records[0].at = 888; snapshot.records[0].seq = 200;
  snapshot.counts.launch = 100; snapshot.totalRecords = 100; snapshot.maxTickLagMs = 100;
  diagnostics.record('yield-end', { at: 8, running: 0 });
  const fresh = diagnostics.snapshot();
  assert.equal(fresh.records[0].at, 7); assert.equal(fresh.records[0].seq, 1); assert.equal(fresh.records[1].seq, 2);
  assert.equal(fresh.counts.launch, 1); assert.equal(fresh.counts['yield-end'], 1); assert.equal(fresh.totalRecords, 2);
  assert.equal(fresh.maxTickLagMs, 0);
});
