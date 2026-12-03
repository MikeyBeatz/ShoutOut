import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate, clearImmediate } from 'node:timers';
import { createCapacityManifest, capacitySchedule } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { runCapacitySchedule } from './cloud_capacity_schedule.mjs';
import { createCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

const turn = () => new Promise(ok => setImmediate(ok));
const manifest = () => createCapacityManifest({ source: 'a'.repeat(40), mock: true, bounds: liveCapacityBounds(),
  run: { id: 'capacity100-cooperative-local', campaignDigest: 'b'.repeat(64), admissionDigest: 'c'.repeat(64) } });
const roots = schedule => schedule.filter(event => !event.after);

// Only the scheduler is under test here. No files, financial implementation,
// transport, provider or altered schedule is replaced by a success claim.
function harness({ pending = schedule => schedule.map(event => event.id), invoke = () => {}, payload,
  selectedManifest = manifest() } = {}) {
  const schedule = capacitySchedule(selectedManifest), selected = new Set(pending(schedule)), byId = new Map(schedule.map(row => [row.id, row]));
  const state = { status: 'running', scheduleStartedAt: 0, operations: {}, scheduleSamples: {}, totals: { attempts: 0 } };
  for (const event of schedule) if (!selected.has(event.id)) {
    state.operations[event.id] = { status: 'done' };
    state.scheduleSamples[event.id] = { id: event.id, endpoint: event.endpoint, plannedAtMs: event.plannedAtMs,
      actualStartMs: event.plannedAtMs, elapsedMs: 0, queueLagMs: 0, outcome: 'done' };
  }
  let now = 1_000_000, checks = 0, starts = 0, heartbeats = 0, closed = false, running = 0, peak = 0;
  const invoked = [], recorded = [], stops = [];
  const bank = { state,
    startSchedule() { starts++; return state.scheduleStartedAt; },
    check() { checks++; assert.equal(state.status, 'running', 'fake-bank-not-active'); },
    heartbeat() { heartbeats++; this.check(); },
    recordSample(sample) { assert.equal(sample.plannedAtMs, byId.get(sample.id).plannedAtMs);
      state.scheduleSamples[sample.id] = structuredClone(sample); recorded.push(sample); },
    stop(reason) { if (state.status === 'running') { state.status = 'stopped'; stops.push(reason); } },
    complete() { assert(Object.values(state.operations).every(row => row.status === 'done')); state.status = 'complete'; },
  };
  const adapter = { async invoke(action, signal) {
    assert(!closed); assert(!signal.aborted);
    const event = byId.get(action.id); assert(event);
    if (event.after) assert.equal(state.operations[event.after]?.status, 'done', 'dependency-started-before-confirmation');
    invoked.push(action); running++; peak = Math.max(peak, running);
    try { await invoke(action, { bank, signal, event, advance: ms => { now += ms; } });
      state.operations[action.id] = { status: 'done' }; state.totals.attempts++; }
    finally { running--; }
  }, close() { closed = true; }, metrics: () => ({ requested: invoked.length }) };
  return { manifest: selectedManifest, schedule, bank, adapter, invoked, recorded, stops,
    info: () => ({ now, checks, starts, heartbeats, closed, running, peak }),
    run(options = {}) { return runCapacitySchedule(selectedManifest, { bank, adapter,
      payload: payload ?? (event => ({ local: event.id })), viewerId: viewer => 'local-viewer-' + viewer,
      clock: () => now, wait: async () => { now += 10; await turn(); }, ...options }); },
  };
}

test('cooperative launch and genuine diagnostics fail closed before scheduler work outside explicit local v2', async t => {
  for (const value of [null, 0, 1, 'true', {}, []]) await t.test('reject nonboolean ' + typeof value, async () => {
    const h = harness();
    await assert.rejects(h.run({ cooperativeLaunch: value }), /capacity-schedule-cooperative-option/);
    assert.equal(h.info().starts, 0); assert.equal(h.invoked.length, 0);
  });
  for (const mock of [false, true]) await t.test('reject v1 mock=' + mock, async () => {
    const h = harness({ selectedManifest: createCapacityManifest({ source: 'a'.repeat(40), mock }) });
    await assert.rejects(h.run({ cooperativeLaunch: true }), /capacity-schedule-cooperative-local-only/);
    assert.equal(h.info().starts, 0); assert.equal(h.invoked.length, 0);
  });
  const real = createCapacityTimingDiagnostics();
  for (const diagnostics of [{ record() { throw Error('forged-callback-must-not-run'); } }, { ...real }, new Proxy(real, {}), null]) {
    const h = harness();
    await assert.rejects(h.run({ cooperativeLaunch: true, diagnostics }), /capacity-schedule-diagnostics-required/);
    assert.equal(h.info().starts, 0); assert.equal(h.invoked.length, 0);
  }
  const h = harness();
  await assert.rejects(h.run({ diagnostics: real }), /capacity-schedule-diagnostics-required/);
  assert.equal(h.info().starts, 0);
});

test('cooperative immediate completions preserve all 2113 offers, dependencies, samples and queue lag', async () => {
  const diagnostics = createCapacityTimingDiagnostics(), h = harness({ invoke: (_action, { advance }) => advance(2) });
  const original = JSON.stringify(h.schedule), originalManifest = JSON.stringify(h.manifest);
  const report = await h.run({ cooperativeLaunch: true, diagnostics });
  assert.equal(report.complete, true); assert.equal(report.offered, 2113); assert.equal(report.started, 2113);
  assert.equal(report.skipped, 0); assert.equal(h.invoked.length, 2113); assert.equal(h.recorded.length, 2113);
  assert.equal(new Set(h.invoked.map(row => row.id)).size, 2113);
  assert.equal(report.timingMissingAfterRestart, 0);
  for (const sample of report.samples) {
    const offered = h.schedule.find(row => row.id === sample.id);
    assert.equal(sample.plannedAtMs, offered.plannedAtMs);
    assert.equal(sample.queueLagMs, Math.max(0, sample.actualStartMs - sample.plannedAtMs));
    assert(sample.queueLagMs > 0);
  }
  assert.equal(JSON.stringify(h.schedule), original); assert.equal(JSON.stringify(h.manifest), originalManifest);
  const d = diagnostics.snapshot();
  assert.equal(d.counts.launch, 2113); assert.equal(d.counts['yield-start'], 2113); assert.equal(d.counts['yield-end'], 2113);
  assert(d.counts['wave-start'] > 0); assert(d.records.length <= 1024); assert(d.droppedRecords > 0);
  assert.equal(h.info().heartbeats, 0); assert(h.info().peak <= h.manifest.limits.maxConcurrent);
});

test('cooperative launches allow genuine setImmediate callbacks between independent due actions', async t => {
  let beats = 0, handle, active = true;
  const beat = () => { if (active) { beats++; handle = setImmediate(beat); } };
  handle = setImmediate(beat); t.after(() => { active = false; clearImmediate(handle); });
  const observed = [], h = harness({ pending: schedule => roots(schedule).slice(0, 12).map(row => row.id),
    invoke: () => observed.push(beats) });
  const report = await h.run({ cooperativeLaunch: true });
  assert.equal(report.complete, true); assert.equal(observed.length, 12);
  assert(observed.slice(1).every((value, i) => value > observed[i]));
  assert.equal(h.info().heartbeats, 0);
});

test('delayed independent actions retain concurrency 100 while a dependent action waits for confirmation', async () => {
  const releases = new Map(); let child;
  const h = harness({ pending: schedule => {
    const first = roots(schedule); child = schedule.find(row => row.after === first[0].id);
    return [...first.map(row => row.id), child.id];
  }, invoke: action => {
    if (action.id === child.id) return;
    return new Promise(ok => { releases.set(action.id, ok);
      if (releases.size === 100) setImmediate(() => { for (const release of releases.values()) release(); }); });
  } });
  const report = await h.run({ cooperativeLaunch: true });
  assert.equal(report.complete, true); assert.equal(h.invoked.length, 101); assert.equal(releases.size, 100);
  assert.equal(h.info().peak, 100); assert.equal(h.manifest.limits.maxConcurrent, 100);
  assert(h.invoked.findIndex(row => row.id === child.id) >= 100);
});

test('STOP and failed oversight between real turns prevent another launch without a heartbeat or refresh', async t => {
  for (const kind of ['signal', 'bank', 'oversight']) await t.test(kind, async () => {
    const controller = new AbortController(); let healthy = true, armed = false, h;
    h = harness({ pending: schedule => roots(schedule).slice(0, 4).map(row => row.id), payload: event => {
      if (!armed) { armed = true; setImmediate(() => {
        if (kind === 'signal') controller.abort();
        else if (kind === 'bank') h.bank.stop('external-stop');
        else healthy = false;
      }); }
      return { local: event.id };
    } });
    const running = h.run({ cooperativeLaunch: true, signal: controller.signal, oversight: () => healthy });
    if (kind === 'bank') await assert.rejects(running, /fake-bank-not-active/);
    else { const result = await running; assert.equal(result.complete, false); assert.equal(result.started, 2110); }
    assert.equal(h.invoked.length, 1); assert.equal(h.info().heartbeats, 0);
    assert.equal(h.stops[0], kind === 'signal' ? 'manual-stop' : kind === 'bank' ? 'external-stop' : 'oversight-lost');
  });
});

test('the scheduler never yields inside a synchronous financial barrier even when STOP is queued during ACK work', async () => {
  const controller = new AbortController(), barrier = []; let observerRan = false;
  const h = harness({ pending: schedule => roots(schedule).slice(0, 3).map(row => row.id), invoke: () => {
    barrier.push('admission', 'charged');
    Promise.resolve().then(() => { assert.deepEqual(barrier, ['admission', 'charged', 'bank', 'ack', 'wire', 'settled']);
      observerRan = true; controller.abort(); });
    barrier.push('bank', 'ack', 'wire', 'settled');
  } });
  const report = await h.run({ cooperativeLaunch: true, signal: controller.signal });
  assert.equal(observerRan, true); assert.equal(report.complete, false); assert.equal(h.invoked.length, 1);
  assert.deepEqual(barrier, ['admission', 'charged', 'bank', 'ack', 'wire', 'settled']);
  assert.equal(h.info().heartbeats, 0);
});

test('the default and explicit false path retain the legacy launch wave and identical restart reports', async () => {
  async function one(options) {
    let callbackRan = false; setImmediate(() => { callbackRan = true; });
    const seen = [], h = harness({ pending: schedule => roots(schedule).map(row => row.id), invoke: () => seen.push(callbackRan) });
    const report = await h.run(options);
    assert.equal(seen.length, 100); assert(seen.every(value => value === false));
    assert.equal(h.info().peak, 100); assert.equal(h.info().heartbeats, 0);
    return report;
  }
  assert.deepEqual(await one({}), await one({ cooperativeLaunch: false }));
});

test('cooperative restart skips confirmed work and preserves missing historical timing without creating new offers', async () => {
  const h = harness({ pending: schedule => roots(schedule).slice(0, 2).map(row => row.id) });
  const prior = h.schedule.find(row => h.bank.state.operations[row.id]?.status === 'done');
  delete h.bank.state.scheduleSamples[prior.id];
  const diagnostics = createCapacityTimingDiagnostics(), report = await h.run({ cooperativeLaunch: true, diagnostics });
  assert.equal(report.complete, true); assert.equal(report.offered, 2113); assert.equal(h.invoked.length, 2);
  assert.equal(report.started, 2113); assert.equal(report.timingMissingAfterRestart, 1);
  assert.equal(report.samples.find(row => row.id === prior.id).timingMissingAfterRestart, true);
  assert.equal(diagnostics.snapshot().counts.launch, 2); assert.equal(diagnostics.snapshot().counts['yield-end'], 2);
  assert.equal(h.info().heartbeats, 0);
});
