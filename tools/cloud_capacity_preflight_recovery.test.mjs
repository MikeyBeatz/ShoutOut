import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { createCapacityManifest, CapacityBank, unitNames, digestCapacity } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { capacityRestValue, capacityInitialDocuments, planCapacityCloudInstallation } from './cloud_capacity_installation.mjs';
import { capacityCurrentIndexProfile } from './cloud_capacity_indexes.mjs';
import { inspectCapacityReadiness } from './cloud_capacity_readiness.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { capacityMetricTypes, createCapacitySupervisor } from './cloud_capacity_supervision.mjs';
import { prepareCapacityPreflightRecovery, validateCapacityPreflightSnapshot, activateCapacityPreflightControl } from './cloud_capacity_preflight_recovery.mjs';
import { writeCapacityCheckpoint as write, readCapacityCheckpoint as read, runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';

const source = '93388a1fe17bda4f27ab82c768bc3d8a34b5e007', p = 'shoutout-capacity-20261201', n = '256947301604';
function fixture(t) {
  const directory = testCapacityFolder(t), file = name => resolve(directory, name + '.json');
  const m = createCapacityManifest({ source, sessions: 100, projectNumber: n, appId: `1:${n}:web:` + 'b'.repeat(22), bounds: liveCapacityBounds(),
    ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });
  const requests = Array.from({ length: 493 }, (_, i) => ({ id: 'install/' + i, fingerprint: hash({ i }), state: 'done', responseHash: hash({ response: i }) }));
  const operations = {}, at = Date.now() - 60000;
  for (const [i, row] of requests.entries()) {
    const charged = { originalId: row.id, fingerprint: row.fingerprint, originalOutcome: row.state, responseHash: row.responseHash };
    operations['management/prior/' + i] = { endpoint: 'operator.install', fingerprint: hash(charged), bucket: 'lifecycle', retryable: false, attempts: 1,
      status: 'done', resultHash: hash({ chargedHistoricalRequest: charged, effectProvenSeparatelyByInstallation: true }) };
  }
  const results = Array.from({ length: 24 }, (_, i) => ({ proof: hash({ cleanup: i }), state: 'done', resultHash: hash({ cleanupResult: i }) }));
  for (let i = 0; i < 650; i++) operations['cleanup/' + i] = { endpoint: 'operator.cleanup', fingerprint: hash({ digest: m.digest, slot: i }),
    bucket: 'lifecycle', retryable: false, attempts: 1, status: i < 24 ? 'done' : 'uncertain', ...(i < 24 ? { resultHash: results[i].resultHash } : {}) };
  operations['metrics/0'] = { endpoint: 'operator.inspect', fingerprint: hash({ type: capacityMetricTypes[0], id: 'metrics/0' }),
    bucket: 'lifecycle', retryable: false, attempts: 1, status: 'uncertain' };
  const totals = Object.fromEntries(['attempts', 'measureAttempts', 'lifecycleAttempts', ...unitNames].map(k => [k, 0]));
  for (const op of Object.values(operations)) { totals.attempts++; totals.lifecycleAttempts++;
    for (const key of unitNames) totals[key] += m.bounds[op.endpoint][key]; }
  const rejectedData = { error: { status: 'INVALID_ARGUMENT', message: "AND and OR cannot be mixed for 'resource.labels' restrictions." } };
  const rows = [...requests.slice(0, 492), { id: 'metrics/0', api: 'monitoring', state: 'rejected', status: 400, responseHash: hash(rejectedData) },
    ...Array.from({ length: 24 }, (_, i) => ({ id: 'teardown/' + i, state: 'done', fingerprint: hash(i), responseHash: hash(i) }))];
  const snapshot = {
    bank: { digest: m.digest, source, startedAt: at, heartbeatAt: at, status: 'stopped', stopReason: 'metrics-poll-failed',
      operations, totals, scheduleStartedAt: null, scheduleSamples: {} },
    stage: { digest: m.digest, phase: 'cleanup-incomplete', measuredStarted: false, complete: false, priorManagementRequests: requests },
    supervision: { digest: m.digest, startedAt: at, counter: 1, metricIndex: 1, metrics: [], samples: [], stopped: true, reason: 'metrics-poll-failed' },
    escrow: { digest: m.digest, slots: 650, next: 24, results, terminal: false }, ownership: { digest: m.digest, actions: {} },
    management: { requests: rows }, transport: { digest: m.digest, deletes: {}, requests: [] }, teardown: { digest: m.digest, complete: false, dataGoneProof: null },
    diagnostic: { observations: [{ status: 400, data: rejectedData }] },
  };
  for (const [name, value] of Object.entries({ bank: snapshot.bank, stage: snapshot.stage, supervision: snapshot.supervision,
    'cleanup-escrow': snapshot.escrow, ownership: snapshot.ownership, management: snapshot.management,
    'teardown-transport': snapshot.transport, teardown: snapshot.teardown, 'stopped-preflight-diagnostic': snapshot.diagnostic })) write(file(name), value);
  const binding = capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
  const calls = []; let auth = [], failMetric = false, mode = 'paused', revision = 2;
  const control = () => ({ updateTime: '2026-12-02T10:00:00Z', fields: capacityRestValue({ source, mode, revision }).mapValue.fields });
  const port = { summary: () => ({ requests: 517 + calls.length }), resources: () => ({}), request: async r => {
    capacityManagementRequest(binding, r.api, r.method ?? 'GET', r.path, r.body); calls.push(r);
    if (r.api === 'auth') return { status: 200, data: r.path.includes('accounts:') ? { users: auth } :
      { client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } } };
    if (r.api === 'monitoring') return { status: failMetric ? 503 : 200, data: {} };
    if (r.path.endsWith('/capacityControl/current')) return { status: 200, data: control() };
    if (r.path.endsWith(':commit')) { mode = 'active'; revision++; return { status: 200, data: {} }; }
    return { status: 200, data: {} };
  } };
  const readiness = { ready: true, manifestDigest: m.digest, evidenceDigest: hash('fresh-full-ready'),
    indexes: { composites: 23, fieldOverrides: 52, ttlEnabled: false }, data: { writersPaused: true } };
  const deps = { bootstrap: async (_m, _db, request) => { await request('database', 'GET', `/v1/projects/${p}/databases/(default)`);
    return { unseededBootstrapOnly: true, fullHierarchyVerified: true }; },
  readiness: async (_m, _a, _i, _p, guarded, options) => {
    assert.equal(options.controlMode, 'paused'); assert.equal(options.expectedPublications, 0);
    assert.equal(options.ownership.users.length, 100); assert.equal(new Set(options.ownership.users).size, 100);
    assert.equal(options.ownership.paths.length, 0);
    await guarded.request({ id: 'guard-test/' + guarded.summary().requests, api: 'firestore', method: 'GET',
      path: `/v1/projects/${p}/databases/(default)/collectionGroups/-/indexes` }); return readiness;
  } };
  const profile = { digest: hash('profile') };
  return { m, file, directory, snapshot, calls, port, deps, profile, readiness, binding,
    auth: rows => { auth = rows; }, failMetric: () => { failMetric = true; },
    prepare: () => prepareCapacityPreflightRecovery(m, {}, { private: { database: {} } }, profile, port, directory, deps) };
}

test('one approved before-cohort recovery preserves every counter/old STOP and used escrow, then grants one bounded window', async t => {
  const f = fixture(t), before = structuredClone(f.snapshot.bank), prepared = await f.prepare();
  const bank = new CapacityBank(f.m, f.file('bank')); t.after(() => bank.close());
  assert.equal(bank.state.status, 'stopped'); assert.deepEqual(bank.state.totals, before.totals);
  assert.equal(read(f.file('preflight-recovery')).snapshotDigest, prepared.proof.snapshotDigest);
  assert.equal(read(f.file('preflight-recovery')).snapshot.bank.stopReason, 'metrics-poll-failed');
  bank.resumeApprovedPreflight(prepared.proof);
  assert.deepEqual(bank.state.totals, before.totals); assert.equal(bank.state.startedAt, before.startedAt);
  assert.equal(bank.state.preflightRecovery.originalMetricOperation.status, 'uncertain'); assert.equal(bank.state.operations['metrics/0'].status, 'done');
  assert.equal(bank.state.preflightRecovery.originalStopReason, 'metrics-poll-failed');
  assert.equal(read(f.file('cleanup-escrow')).next, 38); assert.equal(bank.state.status, 'running');
  assert.throws(() => bank.resumeApprovedPreflight(prepared.proof), /not-authorized/);
  const started = bank.state.windowStartedAt; bank.now = () => started + f.m.limits.durationMs;
  assert.throws(() => bank.check(), /run-stopped/); assert.equal(bank.state.stopReason, 'time-budget');
});

test('preflight executes the actual readiness adapter with all23/52 index definitions and100 canonical participants before any import', async t => {
  const f = fixture(t), root = `projects/${p}/databases/(default)`, original = f.port.request;
  const profile = capacityCurrentIndexProfile(planCapacityCloudInstallation(f.binding));
  const database = { name: root, uid: 'original-uid', createTime: new Date(Date.now() - 60000).toISOString(), etag: 'etag',
    databaseEdition: 'STANDARD', locationId: 'europe-west3', type: 'FIRESTORE_NATIVE' };
  const artifact = digestCapacity({ source, projectId: p, projectNumber: n, appId: f.m.appId, uidPrefix: 'cap_' + f.m.digest.slice(0, 12) + '_' });
  const functions = capacityEndpoints.map(name => ({ name: `projects/${p}/locations/europe-west3/functions/${name}`, state: 'ACTIVE',
    buildConfig: { runtime: 'nodejs22', entryPoint: name }, serviceConfig: { availableMemory: '512Mi', availableCpu: '1', timeoutSeconds: 15,
      maxInstanceCount: name === 'getFeedPage' ? 5 : 2, maxInstanceRequestConcurrency: 8, serviceAccountEmail: `capacity-runtime@${p}.iam.gserviceaccount.com`,
      environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: source, SHOUTOUT_CAPACITY_PROJECT_NUMBER: n, SHOUTOUT_CAPACITY_APP_ID: f.m.appId,
        SHOUTOUT_CAPACITY_UID_PREFIX: artifact.uidPrefix, GCLOUD_PROJECT: p, FIREBASE_CONFIG: JSON.stringify({ projectId: p }) },
      secretEnvironmentVariables: [{ key: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY',
        secret: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY', projectId: p, version: '1' }] } }));
  const docs = capacityInitialDocuments(source).map(write => structuredClone(write.update));
  docs.find(row => row.name.endsWith('/capacityControl/current')).fields.mode = capacityRestValue('paused');
  f.port.request = async r => {
    const reply = await original(r);
    if (r.api === 'project') return { status: 200, data: { projectId: p, name: 'projects/' + n, state: 'ACTIVE' } };
    if (r.api === 'functions') return { status: 200, data: { functions } };
    if (r.path.endsWith('/databases')) return { status: 200, data: { databases: [database] } };
    if (r.path === '/v1/' + root) return { status: 200, data: database };
    if (r.path.endsWith('/collectionGroups/-/indexes')) return { status: 200, data: { indexes: profile.indexes.indexes.map((row, i) => ({
      name: root + '/collectionGroups/' + row.collectionGroup + '/indexes/' + i, state: 'READY', queryScope: row.queryScope,
      fields: row.fields.at(-1).fieldPath === '__name__' ? row.fields : [...row.fields, { fieldPath: '__name__', order: row.fields.at(-1).order }] })) } };
    if (r.path.includes('/fields/')) {
      const field = profile.indexes.fieldOverrides.find(row => r.path.endsWith('/' + row.collectionGroup + '/fields/' + row.fieldPath));
      assert(field); return { status: 200, data: { name: r.path.slice(4), indexConfig: { indexes: field.indexes.map(index => ({ queryScope: index.queryScope,
        fields: [{ fieldPath: field.fieldPath, ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }], state: 'READY' })) } } };
    }
    if (r.path.endsWith(':runQuery')) return { status: 200, data: docs.map(document => ({ document })) };
    if (r.path.endsWith(':listCollectionIds')) return { status: 200, data: { collectionIds: [...new Set(docs.map(row => row.name.slice(root.length + 11).split('/')[0]))] } };
    return reply;
  };
  const result = await prepareCapacityPreflightRecovery(f.m, artifact, { source, private: { appId: f.m.appId, database } }, profile, f.port, f.directory);
  assert.equal(result.readiness.indexes.composites, 23); assert.equal(result.readiness.indexes.fieldOverrides, 52);
  assert(result.readiness.data.writersPaused); assert.equal(read(f.file('bank')).status, 'stopped');
  assert(f.calls.every(r => !r.method || r.method === 'GET' || r.path.endsWith(':runQuery') || r.path.endsWith(':listCollectionIds')));
});

test('recovered supervisor keeps the original failed request number and primes every metric, without replay or concealment', async t => {
  const f = fixture(t), { proof } = await f.prepare(), bank = new CapacityBank(f.m, f.file('bank')); t.after(() => bank.close());
  bank.resumeApprovedPreflight(proof);
  const supervisor = createCapacitySupervisor(f.m, { bank, port: f.port, file: f.file('supervision'), stopFile: resolve(f.directory, 'STOP'), preflightRecovery: proof });
  t.after(() => supervisor.close()); await supervisor.start(); assert.equal(supervisor.healthy(), true); await supervisor.close();
  assert.equal(read(f.file('supervision')).counter, 11); assert.equal(read(f.file('supervision')).priorStoppedEvidenceDigest, proof.priorSupervisionDigest);
  assert.equal(bank.state.operations['metrics/0'].attempts, 1); assert.equal(bank.state.operations['metrics/1'].attempts, 1);
});

test('manual stop, existing cohort/seed/workflow, measured operation or changed source/failure refuse recovery before admission', async t => {
  for (const name of ['cohort', 'seed', 'workflow']) {
    const f = fixture(t); write(f.file(name), {}); await assert.rejects(f.prepare(), /cohort-or-manual-stop/); assert.equal(f.calls.length, 0);
  }
  const f = fixture(t); writeFileSync(resolve(f.directory, 'STOP'), 'STOP'); await assert.rejects(f.prepare(), /cohort-or-manual-stop/);
  for (const change of [x => x.stage.measuredStarted = true, x => x.bank.stopReason = 'manual-stop-file',
    x => x.ownership.actions.one = {}, x => x.transport.deletes.database = {}, x => x.escrow.next = 25,
    x => x.diagnostic.observations[0].data.error.message = 'some other failure']) {
    const g = fixture(t), snapshot = structuredClone(g.snapshot); change(snapshot);
    assert.throws(() => validateCapacityPreflightSnapshot(g.m, snapshot), /original-failure-not-proven/);
  }
});

test('foreign Auth or broken metrics stop admission without a new window, reservations reset or any write', async t => {
  for (const fail of ['auth', 'metric']) {
    const f = fixture(t); if (fail === 'auth') f.auth([{ localId: 'foreign' }]); else f.failMetric();
    await assert.rejects(f.prepare(), /capacity-/);
    const bank = read(f.file('bank')); assert.equal(bank.status, 'stopped'); assert(!bank.preflightRecovery); assert.deepEqual(bank.totals, f.snapshot.bank.totals);
    assert(f.calls.every(r => !r.method || r.method === 'GET'));
  }
});

test('a failed read-only admission retains its spent escrow and original snapshot when a fresh admission is attempted', async t => {
  const f = fixture(t), original = f.deps.readiness; f.deps.readiness = async () => { throw Error('readiness-contract'); };
  await assert.rejects(f.prepare(), /readiness-contract/);
  const spent = read(f.file('cleanup-escrow')).next, snapshot = read(f.file('preflight-recovery')).snapshotDigest;
  assert(spent > 24); f.deps.readiness = original; const result = await f.prepare();
  assert.equal(result.proof.snapshotDigest, snapshot); assert.equal(read(f.file('preflight-recovery')).snapshot.escrow.next, 24);
  assert.equal(read(f.file('cleanup-escrow')).next, spent + 14);
  assert.deepEqual(read(f.file('bank')).totals, f.snapshot.bank.totals); assert.equal(read(f.file('bank')).status, 'stopped');
});

test('stale or changed proof cannot reopen a stopped bank and CAS activation is never blindly repeated', async t => {
  const f = fixture(t), prepared = await f.prepare(), bank = new CapacityBank(f.m, f.file('bank')); t.after(() => bank.close());
  const { digest: _, ...data } = prepared.proof;
  assert.throws(() => bank.resumeApprovedPreflight(digestCapacity({ ...data, guardCheckedAt: Date.now() - 30001 })), /guard-stale/);
  assert.throws(() => bank.resumeApprovedPreflight(digestCapacity({ ...data, bankStateDigest: hash('foreign') })), /not-authorized/);
  bank.resumeApprovedPreflight(prepared.proof);
  await activateCapacityPreflightControl(f.m, prepared.proof, f.port, f.file('preflight-recovery'));
  assert.equal(read(f.file('preflight-recovery')).phase, 'running');
  await assert.rejects(activateCapacityPreflightControl(f.m, prepared.proof, f.port, f.file('preflight-recovery')), /control-not-paused/);
  assert.equal(f.calls.filter(r => r.method === 'POST').length, 1);
});

test('the actual durable stage reuses493 bootstrap charges and650 escrow slots, preserves the stopped attempt and finishes without resetting counters', async t => {
  const f = fixture(t), prepared = await f.prepare();
  const authorization = createCapacityLiveAuthorization(f.m, { pricingDigest: hash('prices'), inventoryDigest: hash('inventory'), boundsEvidenceDigest: hash('bounds') });
  const report = await runCapacityCloudStage(f.m, authorization, { directory: f.directory, config: {}, port: f.port,
    operatorAccessToken: async () => 'never-export', preflightRecovery: prepared.proof,
    prepareCohort: async ({ port }) => {
      await activateCapacityPreflightControl(f.m, prepared.proof, port, f.file('preflight-recovery'));
      write(f.file('cohort'), { digest: f.m.digest, importAttempted: true });
    },
    verifySeededReadiness: async () => ({ ready: true, manifestDigest: f.m.digest, evidenceDigest: hash('seeded-ready') }),
    cleanup: async ({ escrow }) => { await escrow.request(hash('final-cleanup-proof'), async () => ({ mockOnly: true }));
      return { complete: true, manifestDigest: f.m.digest }; },
  }, { withIdentity: async (_m, _a, _b, _c, run) => run({ identity: {}, metrics: { wireRequests: 0 } }),
    createAdapter: () => ({ invoke() { throw Error('unplanned-work'); }, close() {}, metrics: () => ({ requests: 0, attempts: [] }) }),
    createSeed: () => ({ run: async () => Array.from({ length: 200 }, (_, id) => ({ id })) }),
    createWorkflow: () => ({ payload() {}, onResult() {}, summary: () => ({ actions: 0 }) }),
    runSchedule: async (_m, { bank }) => { bank.startSchedule(Date.now()); return { complete: true, samples: [] }; },
    waitRecovery: async () => ({ mockWallClockOnly: true }),
  });
  assert.equal(report.complete, true); assert.equal(report.priorPreflightFailure.originalCountersPreserved, true);
  assert.equal(report.bankState.status, 'complete');
  const bank = read(f.file('bank')); assert.equal(bank.totals.attempts, 1157);
  assert.equal(Object.keys(bank.operations).filter(id => id.startsWith('cleanup/')).length, 650);
  assert.equal(bank.operations['metrics/0'].attempts, 1); assert.equal(bank.preflightRecovery.originalStopReason, 'metrics-poll-failed');
  assert.equal(read(f.file('preflight-recovery')).snapshot.bank.status, 'stopped');
});
