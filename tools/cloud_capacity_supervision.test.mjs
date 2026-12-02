import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { CapacityBank, createCapacityManifest } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { capacityWorkManagementPort, capacityMetricTypes, capacityMetricRequest, capacityMetricSnapshot,
  createCapacitySupervisor, waitCapacityRecovery, finishCapacityMeasurements } from './cloud_capacity_supervision.mjs';

const p = 'shoutout-capacity-20261201';
test('work management cannot consume the independently retained cleanup slots', async () => {
  let requests = 749;
  const raw = { summary: () => ({ requests }), request: async () => { requests++; return {}; } };
  const port = capacityWorkManagementPort(raw);
  await port.request({}); assert.throws(() => port.request({}), /cleanup-reserve/);
  await raw.request({}); assert.equal(requests, 751);
});

test('metric selection covers only approved project/services and distinguishes lag/truncation from API failure', () => {
  const type = capacityMetricTypes[0], url = new URL(capacityMetricRequest(type, 0, 1000), 'https://monitoring.googleapis.com');
  assert.equal(url.searchParams.get('pageSize'), '50');
  assert.match(url.searchParams.get('filter'), /getfeedpage/); assert(!url.searchParams.get('filter').includes('cleanup'));
  assert(url.searchParams.get('filter').includes('resource.labels.service_name=one_of('));
  assert(!url.searchParams.get('filter').includes(' OR '));
  const empty = capacityMetricSnapshot(type, { status: 200, data: {} }, 1000);
  assert.equal(empty.empty, true); assert.equal(empty.newestPointAt, null);
  const series = { metric: { type }, resource: { type: 'cloud_run_revision', labels: { project_id: p, service_name: 'getfeedpage', location: 'europe-west3' } },
    points: [{ interval: { endTime: '1970-01-01T00:00:01Z' }, value: { distributionValue: { count: '2', mean: 42, bucketCounts: ['0', '2'] } } }] };
  const result = capacityMetricSnapshot(type, { status: 200, data: { timeSeries: [series], nextPageToken: 'private-page-token' } }, 180000);
  assert.equal(result.newestPointAt, 1000); assert.equal(result.truncated, true); assert.deepEqual(result.series[0], series);
  assert.throws(() => capacityMetricSnapshot(type, { status: 200, data: null }, 0), /unavailable/);
  assert.throws(() => capacityMetricSnapshot(type, { status: 503, data: {} }, 0), /unavailable/);
  assert.throws(() => capacityMetricSnapshot(type, { status: 200, data: { timeSeries: [{ ...series,
    resource: { ...series.resource, labels: { ...series.resource.labels, project_id: 'shoutout-dev-46c81' } } }] } }, 0), /foreign/);
});

test('independent supervision covers seed gaps, persists restart, records ownership before work and honours STOP', async t => {
  let now = 1_000_000, calls = 0, records = 0;
  let s; t.after(() => s?.close());
  const folder = testCapacityFolder(t), m = createCapacityManifest({ source: 'a'.repeat(40), bounds: liveCapacityBounds() });
  const bank = new CapacityBank(m, resolve(folder, 'bank'), { now: () => now }); t.after(() => bank.close());
  const port = { request: async () => { calls++; return { status: 200, data: {} }; } };
  const options = { bank, port, file: resolve(folder, 'oversight'), stopFile: resolve(folder, 'STOP'),
    clock: () => now, registry: { record: () => records++ } };
  s = createCapacitySupervisor(m, options);
  await s.start(); assert.equal(calls, 10); assert.equal(s.healthy(), true);
  s.beforeAttempt({}); assert.equal(records, 1);
  for (let i = 0; i < 13; i++) { now += 10000; s.tick(); await new Promise(ok => setImmediate(ok)); }
  assert.equal(s.healthy(), true); assert.equal(bank.state.heartbeatAt, now); assert.equal(calls, 16);
  s.onTransport({ completedAt: now }); await s.close();
  s = createCapacitySupervisor(m, options); await s.start(); assert.equal(calls, 26);
  assert.equal(s.lastRequestAt(), now); assert.equal(s.summary().metricPolls, 26);
  writeFileSync(options.stopFile, 'STOP'); assert.equal(s.healthy(), false); assert.equal(s.signal.aborted, true);
  assert.equal(bank.state.stopReason, 'manual-stop-file'); assert.throws(() => s.beforeAttempt({}), /oversight/);
  assert(!readFileSync(options.file, 'utf8').includes('Authorization'));
});

test('a failed metrics read or lost oversight stops the bank without a background retry', async t => {
  let now = 100000, fail = false, calls = 0;
  let s; t.after(() => s?.close());
  const folder = testCapacityFolder(t), m = createCapacityManifest({ source: 'b'.repeat(40), bounds: liveCapacityBounds() });
  const bank = new CapacityBank(m, resolve(folder, 'bank'), { now: () => now }); t.after(() => bank.close());
  s = createCapacitySupervisor(m, { bank, file: resolve(folder, 'oversight'), stopFile: resolve(folder, 'STOP'), clock: () => now,
    port: { request: async () => { calls++; if (fail) throw Error('lost'); return { status: 200, data: {} }; } } });
  await s.start(); fail = true; now += 10000; s.tick(); assert.equal(calls, 10);
  now += 10000; s.tick(); await new Promise(ok => setImmediate(ok));
  assert.equal(s.healthy(), false); assert.equal(calls, 11); s.tick(); assert.equal(calls, 11);
  assert.equal(bank.state.stopReason, 'metrics-poll-failed'); assert.equal(bank.state.operations['metrics/10'].status, 'uncertain');
});

test('recovery observes the full 120+600+120 seconds and 120 seconds after a delayed last response', async () => {
  const m = createCapacityManifest({ source: 'c'.repeat(40) }); let now = 630000, checked = 0, completed = false;
  const bank = { state: { scheduleStartedAt: 0 }, check() { checked++; }, heartbeat() {}, complete() { completed = true; } };
  let last = 630000;
  const options = { bank, oversight: () => true, lastRequestAt: () => last, clock: () => now, wait: async ms => { now += ms; } };
  const report = await waitCapacityRecovery(m, options); assert.equal(now, 840000); assert.equal(report.bankCompleted, false);
  assert(checked >= 210); assert.equal(completed, false);
  last = 900000; await waitCapacityRecovery(m, options); assert.equal(now, 1020000);
  await assert.rejects(waitCapacityRecovery(m, { ...options, oversight: () => false }), /oversight/);
  await assert.rejects(waitCapacityRecovery(m, { ...options, signal: AbortSignal.abort() }), /oversight/);
});

test('final metric sweep waits for the four-minute Firestore export window under the same STOP and heartbeat', async () => {
  let now = 840000, checks = 0, refreshed = 0;
  const manifest = { digest: 'a'.repeat(64) }, bank = { check() { checks++; }, heartbeat() {} };
  const supervisor = { lastRequestAt: () => 630000, healthy: () => true, refreshAll: async () => refreshed++ };
  const options = { manifest, bank, supervisor, clock: () => now, wait: async ms => now += ms };
  const result = await finishCapacityMeasurements(options);
  assert.equal(now, 870000); assert.equal(refreshed, 1); assert(checks >= 30);
  assert.equal(result.completeSeriesNotAssumed, true);
  await assert.rejects(finishCapacityMeasurements({ ...options, signal: AbortSignal.abort() }), /oversight/);
});
