import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';
import { setImmediate as turn } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { runnerDigest as hash, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, createCapacityK6LiveBootstrapAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';
import { createCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { capacityMetricTypes } from './cloud_capacity_supervision.mjs';
import { createCapacityK6LiveSupervisor } from './cloud_capacity_k6_live_supervision.mjs';

const project = 'shoutout-capacity-20261201', number = '256947301604';
const fakeTime = t => t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.now() });
async function until(predicate) {
  const end = performance.now() + 3000;
  while (!predicate() && performance.now() < end) await turn();
  assert(predicate(), 'owned HTTP operation did not settle');
}
function requestedType(target) { return /metric\.type="([^"]+)"/.exec(new URL(target).searchParams.get('filter'))?.[1]; }
function series(type) {
  return { metric: { type }, resource: { type: type.startsWith('run.') ? 'cloud_run_revision' : 'firestore_instance',
    labels: { project_id: project, ...(type.startsWith('run.') ? { location: 'europe-west3', service_name: 'getfeedpage' } : {}) } },
  points: [{ interval: { endTime: new Date(Date.now() - 120000).toISOString() }, value: { int64Value: '1' } }] };
}
async function setup(t, respond = type => ({ status: 200, data: { timeSeries: [series(type)] } })) {
  const fixture = createCapacityPreparedFixture({ deferCampaign: true }), source = fixture.definition.source, requested = [];
  const ci = { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', workflowName: 'Flutter checks',
    url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345', jobs: [{ conclusion: 'success',
      steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] };
  const profile = createCapacityK6Profile({ source, runId: fixture.definition.runId }, hash);
  const definition = createCapacityK6LiveDefinition(profile, fixture.definition, { projectId: project, projectNumber: number, ci,
    pricingDigest: '1'.repeat(64), inventoryDigest: '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) });
  const prepaid = initializeCapacityK6LivePrepaid(definition), cap = createCapacityK6LiveBootstrapAuthorization(definition, prepaid, prepaid.claim());
  const mock = await createCapacityK6LiveOwnedMock(async input => {
    assert.equal(input.method, 'GET'); assert.equal(new URL(input.target).origin, 'https://monitoring.googleapis.com');
    assert.equal(input.headers.Authorization, 'Bearer owned-supervision-operator');
    const type = requestedType(input.target); assert(capacityMetricTypes.includes(type)); requested.push(type);
    return respond(type, requested.length);
  });
  const management = createCapacityK6LiveManagement(cap, prepaid, { commit: source, dirty: '', ci }, resolve(fixture.directory, 'management.json'),
    { billingAccountHash: hash('billingAccounts/ABCDEF-123456-ABCDEF'), operatorEmail: 'operator@example.invalid', mock,
      accessToken: async () => 'owned-supervision-operator' });
  const file = resolve(fixture.directory, 'supervision.json'), stopFile = resolve(fixture.directory, 'STOP');
  const supervisor = createCapacityK6LiveSupervisor(cap, prepaid, management, { file, stopFile });
  t.after(async () => { try { await supervisor.close(); } finally { try { await management.close(); await mock.close(); }
    finally { prepaid.close(); await fixture.dispose(); } } });
  return { fixture, definition, prepaid, cap, mock, management, supervisor, requested, file, stopFile };
}

test('supervision primes exactly ten funded distinct metrics and preserves legitimate empty-series reachability', async t => {
  for (const empty of [false, true]) {
    const f = await setup(t, type => ({ status: 200, data: empty ? {} : { timeSeries: [series(type)] } }));
    await f.supervisor.start();
    assert.deepEqual(f.requested, [...capacityMetricTypes]); assert.equal(f.mock.summary().requests, 10);
    assert.equal(f.mock.summary().physicalProviderRequests, 0); assert.equal(f.supervisor.healthy(), true);
    assert.equal(f.prepaid.summary().phaseCounts['monitoring-shared'].issued, 10);
    const persisted = readCapacityCheckpoint(f.file);
    assert.equal(persisted.samples.length, 10); assert.equal(f.supervisor.summary().metricsAreInvoice, false);
    assert(persisted.samples.every(row => empty ? row.empty && row.newestPointAt === null : !row.empty && row.newestPointAt < row.checkedAt));
    assert(!readFileSync(f.file, 'utf8').includes('owned-supervision-operator'));
    await f.supervisor.close();
  }
});

test('cadence is one request per twenty seconds and the exact thirty-second boundary fails closed', async t => {
  fakeTime(t); const f = await setup(t); await f.supervisor.start();
  t.mock.timers.tick(19999); await turn(); assert.equal(f.requested.length, 10);
  t.mock.timers.tick(1); await until(() => f.supervisor.summary().metricPolls === 11);
  t.mock.timers.tick(19999); await turn(); assert.equal(f.requested.length, 11);
  t.mock.timers.tick(1); await until(() => f.supervisor.summary().metricPolls === 12);
  await f.supervisor.finalRead(); assert.equal(f.requested.length, 22);
  t.mock.timers.tick(29999); assert.equal(f.supervisor.healthy(), true);
  t.mock.timers.tick(1); assert.equal(f.supervisor.healthy(), false);
  assert.match(f.supervisor.summary().failure, /oversight-lost/); assert.equal(f.supervisor.signal.aborted, true);
  assert.equal(f.prepaid.summary().status, 'stopped'); assert.equal(f.requested.length, 22);
});

test('missing/malformed API data and foreign metric/project/service series stop priming without another request', async t => {
  for (const kind of ['missing-data', 'malformed-series', 'foreign-project', 'foreign-type', 'foreign-service']) {
    const f = await setup(t, type => {
      if (kind === 'missing-data') return { status: 200, data: null };
      if (kind === 'malformed-series') return { status: 200, data: { timeSeries: 'not-an-array' } };
      const row = series(type);
      if (kind === 'foreign-project') row.resource.labels.project_id = 'shoutout-dev-46c81';
      if (kind === 'foreign-type') row.metric.type = 'foreign.googleapis.com/metric';
      if (kind === 'foreign-service') row.resource.labels.service_name = 'unapproved';
      return { status: 200, data: { timeSeries: [row] } };
    });
    await assert.rejects(f.supervisor.start());
    assert.equal(f.mock.summary().requests, 1); assert.equal(f.supervisor.summary().metricPolls, 0);
    assert.equal(f.supervisor.summary().lastApiAt, null); assert.equal(f.supervisor.signal.aborted, true);
    assert.equal(f.prepaid.summary().status, 'stopped');
    assert.equal(f.prepaid.summary().phaseCounts['monitoring-shared'].issued, 1);
  }
});

test('a STOP file forbids future scheduled requests and preserves already charged monitoring work', async t => {
  fakeTime(t); const f = await setup(t); await f.supervisor.start(); const charge = f.prepaid.summary().chargedCostMicros;
  writeFileSync(f.stopFile, 'owned manual STOP'); assert.equal(f.supervisor.healthy(), false);
  t.mock.timers.tick(60000); await turn();
  assert.equal(f.requested.length, 10); assert.equal(f.prepaid.summary().chargedCostMicros, charge);
  assert.match(f.supervisor.summary().failure, /manual-stop/);
  await assert.rejects(f.supervisor.finalRead(), /final-read-once/);
});

test('final ten reads are exclusive with the interval and can never be repeated', async t => {
  fakeTime(t); let release, entered;
  const entry = new Promise(ok => { entered = ok; }), held = new Promise(ok => { release = ok; });
  const f = await setup(t, async (type, count) => { if (count === 11) { entered(); await held; }
    return { status: 200, data: { timeSeries: [series(type)] } }; });
  await f.supervisor.start(); const final = f.supervisor.finalRead(); await entry;
  t.mock.timers.tick(20000); await turn(); assert.equal(f.requested.length, 11);
  release(); await final; assert.equal(f.requested.length, 20);
  t.mock.timers.tick(20000); await turn(); assert.equal(f.requested.length, 20);
  await assert.rejects(f.supervisor.finalRead(), /final-read-once/);
  await f.supervisor.close(); await assert.rejects(f.supervisor.finalRead(), /final-read-once/);
});

test('close drains an in-flight final read and a late response cannot update the closed journal', async t => {
  let release, entered;
  const entry = new Promise(ok => { entered = ok; }), held = new Promise(ok => { release = ok; });
  const f = await setup(t, async (type, count) => { if (count === 11) { entered(); await held; }
    return { status: 200, data: { timeSeries: [series(type)] } }; });
  await f.supervisor.start(); const before = f.supervisor.summary().lastApiAt;
  const finalRejected = assert.rejects(f.supervisor.finalRead(), /supervisor-stopped|oversight/); await entry;
  let drained = false; const closing = f.supervisor.close().then(() => { drained = true; });
  await turn(); assert.equal(drained, false); release(); await Promise.all([closing, finalRejected]);
  assert.equal(f.supervisor.summary().closed, true); assert.equal(f.supervisor.summary().metricPolls, 10);
  assert.equal(f.supervisor.summary().lastApiAt, before); assert.equal(f.mock.summary().requests, 11);
  assert.equal(readCapacityCheckpoint(f.file).lastApiAt, before);
});

test('a response delayed past the existing oversight boundary cannot refresh lastApiAt', async t => {
  fakeTime(t); let release, entered;
  const entry = new Promise(ok => { entered = ok; }), held = new Promise(ok => { release = ok; });
  const f = await setup(t, async (type, count) => { if (count === 11) { entered(); await held; }
    return { status: 200, data: { timeSeries: [series(type)] } }; });
  await f.supervisor.start(); const before = f.supervisor.summary().lastApiAt;
  const rejected = assert.rejects(f.supervisor.finalRead(), /oversight-lost/); await entry;
  t.mock.timers.tick(30000); release(); await rejected;
  assert.equal(f.supervisor.summary().lastApiAt, before); assert.equal(f.supervisor.summary().metricPolls, 10);
  assert.equal(f.supervisor.healthy(), false); assert.equal(f.prepaid.summary().status, 'stopped');
});

test('the 101 funded monitoring ceiling is enforced without retry or borrowing a cleanup slot', async t => {
  fakeTime(t); const f = await setup(t); await f.supervisor.start();
  for (let n = 0; n < 82; n++) { t.mock.timers.tick(20000); await until(() => f.supervisor.summary().metricPolls === 11 + n); }
  await assert.rejects(f.supervisor.finalRead(), /monitor-slot-limit/);
  assert.equal(f.mock.summary().requests, 101); assert.equal(f.supervisor.summary().metricPolls, 101);
  assert.equal(f.prepaid.summary().phaseCounts['monitoring-shared'].issued, 101);
  assert.equal(f.prepaid.summary().phaseCounts.cleanup.issued, 0); assert.equal(f.prepaid.summary().status, 'stopped');
});
