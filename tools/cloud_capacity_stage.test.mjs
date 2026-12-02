import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { createCapacityManifest } from './cloud_capacity_core.mjs';
import { liveCapacityBounds, createCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';
import { readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40), n = '256947301604';
function fixture(t) {
  const directory = testCapacityFolder(t), order = [];
  const m = createCapacityManifest({ source, sessions: 100, projectNumber: n, appId: `1:${n}:web:` + 'b'.repeat(22), mock: false,
    bounds: liveCapacityBounds(), ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });
  const auth = createCapacityLiveAuthorization(m, { pricingDigest: 'a'.repeat(64), inventoryDigest: 'b'.repeat(64), boundsEvidenceDigest: 'c'.repeat(64) });
  const options = { directory, config: {}, operatorAccessToken: async () => 'MUST-NOT-EXPORT',
    port: { request: async () => ({ status: 200, data: {} }) },
    verifySeededReadiness: async ({ fixtures, registry }) => { order.push('readiness'); assert.equal(fixtures.length, 200); assert.equal(registry.digest, m.digest);
      return { ready: true, manifestDigest: m.digest, evidenceDigest: 'd'.repeat(64) }; },
    cleanup: async ({ bank, escrow, ownership }) => { order.push('cleanup'); assert.equal(bank.state.status, 'running');
      assert.equal(ownership.digest, m.digest); assert.equal(escrow.remaining(), 650);
      await escrow.request('e'.repeat(64), async () => ({ absent: true })); return { complete: true, manifestDigest: m.digest }; } };
  const dependencies = {
    withIdentity: async (_m, _a, _b, _c, run) => { try { return await run({ identity: {}, metrics: { signins: 100 } }); } finally { order.push('identities-closed'); } },
    createAdapter: () => ({ invoke() { throw Error('unplanned-action'); }, close() {}, metrics: () => ({ requests: 0 }) }),
    createSeed: () => ({ run: async () => { order.push('seed'); return Array.from({ length: 200 }, (_, id) => ({ id })); } }),
    createWorkflow: () => ({ payload: () => {}, onResult: () => {}, summary: () => ({ completed: 2113 }) }),
    runSchedule: async (_m, o) => { order.push('schedule'); assert.equal(o.finishBank, false); assert.equal(o.oversight(), true);
      assert.equal(o.bank.state.totals.attempts, 660); o.bank.startSchedule(Date.now()); return { complete: true }; },
    waitRecovery: async () => { order.push('recovery'); return { bankCompleted: false }; },
  };
  return { m, auth, options, dependencies, order };
}

test('one connected stage runs readiness after seed, preserves650 cleanup slots, closes identities before cleanup and refuses second run', async t => {
  const f = fixture(t), report = await runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies);
  assert.equal(report.complete, true); assert.equal(report.cloudCapacityVerified, false); assert.equal(report.identity.signins, 100);
  assert.deepEqual(f.order, ['seed', 'readiness', 'schedule', 'recovery', 'identities-closed', 'cleanup']);
  assert.equal(readCapacityCheckpoint(resolve(f.options.directory, 'bank.json')).status, 'complete');
  await assert.rejects(runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies), /single-run/);
  assert(!readFileSync(resolve(f.options.directory, 'report.json'), 'utf8').includes('MUST-NOT-EXPORT'));
});

test('failed seeded proof offers no measurement and still invokes already-financed cleanup after STOP', async t => {
  const f = fixture(t); f.options.verifySeededReadiness = async () => ({ ready: true, manifestDigest: f.m.digest });
  f.options.cleanup = async ({ bank, escrow }) => { f.order.push('cleanup'); assert.equal(bank.state.status, 'stopped');
    await escrow.request('e'.repeat(64), async () => ({ cleaned: true })); return { complete: true, manifestDigest: f.m.digest }; };
  const report = await runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies);
  assert.equal(report.complete, false); assert.equal(report.cleanupComplete, true);
  assert.deepEqual(f.order, ['seed', 'identities-closed', 'cleanup']);
  assert.equal(readCapacityCheckpoint(resolve(f.options.directory, 'bank.json')).status, 'stopped');
});

test('cleanup failure is never reported as a successful stage', async t => {
  const f = fixture(t); f.options.cleanup = async () => { throw Error('capacity-teardown-function-recreated'); };
  await assert.rejects(runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies), /capacity-teardown-function-recreated/);
  assert.equal(readCapacityCheckpoint(resolve(f.options.directory, 'stage.json')).cleanupStarted, true);
  assert.equal(readCapacityCheckpoint(resolve(f.options.directory, 'bank.json')).status, 'stopped');
  const diagnostic = readCapacityCheckpoint(resolve(f.options.directory, 'diagnostic.json'));
  assert.equal(diagnostic.primaryFailure, null); assert.equal(diagnostic.cleanupComplete, false);
  assert.equal(diagnostic.cleanupFailure.reason, 'capacity-teardown-function-recreated');
  assert.equal(diagnostic.phase, 'cleanup'); assert.equal(diagnostic.cloudCapacityVerified, false);
});

test('seed failure and redacted transport survive a later cleanup exception without resetting reservations', async t => {
  const f = fixture(t), secret = 'MUST-NOT-EXPORT-URL-TOKEN-CONTENT';
  const observed = { requests: 2, requestBytes: 123, responseBytes: 456, wireReadsReserved: 44, wireWrites: 20,
    authorization: secret, attempts: [{ id: secret, endpoint: 'createShout', startedAt: 1234,
      completedAt: 1244, elapsedMs: 10, status: 500, outcome: 'rejected-response', responseBytes: 456, url: secret, body: secret }] };
  f.dependencies.createAdapter = () => ({ invoke() {}, close() {}, metrics: () => observed });
  f.dependencies.createSeed = () => ({ run: async () => { throw Error('capacity-live-callable-rejected'); } });
  let totalsBefore;
  f.options.cleanup = async ({ bank }) => {
    const saved = readCapacityCheckpoint(resolve(f.options.directory, 'diagnostic.json'));
    assert.equal(saved.phase, 'seeding'); assert.equal(saved.primaryFailure.reason, 'capacity-live-callable-rejected');
    assert.equal(saved.transport.requests, 2); assert.equal(saved.identity.signins, 100);
    assert.equal(saved.cleanupFailure, null); assert.deepEqual(saved.reservations, bank.state.totals);
    totalsBefore = { ...bank.state.totals }; const error = Error(secret); error.name = secret; throw error;
  };
  await assert.rejects(runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies), { message: secret });
  const saved = readCapacityCheckpoint(resolve(f.options.directory, 'diagnostic.json'));
  assert.equal(saved.phase, 'seeding'); assert.equal(saved.primaryFailure.reason, 'capacity-live-callable-rejected');
  assert.equal(saved.cleanupFailure.reason, 'capacity-provider-or-runtime-failure'); assert.equal(saved.cleanupFailure.errorClass, 'Error');
  assert.equal(saved.transport.attempts[0].status, 500); assert.equal(saved.measuredStarted, false);
  assert.deepEqual(saved.reservations, totalsBefore); assert.equal(saved.reservations.measureAttempts, 0);
  assert(!readFileSync(resolve(f.options.directory, 'diagnostic.json'), 'utf8').includes(secret));
  assert.equal(readCapacityCheckpoint(resolve(f.options.directory, 'bank.json')).status, 'stopped');
});

test('successful cleanup keeps the primary seed diagnostic and its charged attempts', async t => {
  const f = fixture(t); f.dependencies.createSeed = () => ({ run: async () => { throw Error('capacity-wire-deadline'); } });
  f.options.cleanup = async ({ escrow }) => { await escrow.request('e'.repeat(64), async () => ({ absent: true }));
    return { complete: true, manifestDigest: f.m.digest }; };
  const report = await runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies);
  assert.equal(report.complete, false); assert.equal(report.cleanupComplete, true);
  const saved = readCapacityCheckpoint(resolve(f.options.directory, 'diagnostic.json'));
  assert.equal(saved.primaryFailure.reason, 'capacity-wire-deadline'); assert.equal(saved.cleanupFailure, null);
  assert.equal(saved.cleanupComplete, true); assert.deepEqual(saved.reservations, report.reservations);
});
test('bootstrap and cohort preparation share the same final bank before SDK seed and measurement', async t => {
  const f = fixture(t);
  f.options.priorManagementRequests = [{ id: 'install/0', fingerprint: hash('install'), state: 'done', responseHash: hash('reply') }];
  f.options.prepareCohort = async ({ bank, port }) => {
    f.order.push('cohort'); assert.equal(bank.state.operations['management/prior/0'].status, 'done');
    await port.request({ id: 'cohort/inspect', api: 'firestore', path: '/owned' });
  };
  f.dependencies.runSchedule = async (_m, o) => { f.order.push('schedule'); assert.equal(o.bank.state.totals.attempts, 662);
    o.bank.startSchedule(Date.now()); return { complete: true }; };
  const report = await runCapacityCloudStage(f.m, f.auth, f.options, f.dependencies);
  assert.equal(report.complete, true); assert.equal(report.bootstrapCharges.managementRequests, 1);
  assert.deepEqual(f.order, ['cohort', 'seed', 'readiness', 'schedule', 'recovery', 'identities-closed', 'cleanup']);
});
