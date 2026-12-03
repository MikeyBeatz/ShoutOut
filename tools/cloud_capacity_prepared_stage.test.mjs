import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { createCapacityManifest, capacitySchedule, capacityViewerId } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityAdmission } from './cloud_capacity_admission.mjs';
import { createCapacityCampaignDefinition, initializeCapacityCampaign, CapacityCampaign } from './cloud_capacity_campaign.mjs';
import { createCapacityPreparedAuthorization } from './cloud_capacity_prepared_authorization.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40), byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const measurement = { kind: 'capacity-prepared-stage-local-synthetic', version: 1,
  sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree',
  sourceInputs: ['cloud_capacity_core.mjs', 'cloud_capacity_campaign.mjs', 'cloud_capacity_admission.mjs',
    'cloud_capacity_stage.mjs', 'cloud_capacity_prepared_authorization.mjs', 'cloud_capacity_live.mjs',
    'cloud_capacity_runner.mjs', 'cloud_capacity_prepared_stage.test.mjs'].map(path => ({ path: 'tools/' + path,
    sha256: createHash('sha256').update(readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')).digest('hex') })),
  scope: 'Durable real campaign, admission and bank files; injected synthetic identity, transport and supervisor. Accelerated clock; no Firebase, HTTP, credentials or provider operations. Not cloud capacity or latency.',
  physicalProviderRequests: 0, actualInvoiceVerified: false, cloudCapacityVerified: false,
  fullCase: null, stoppedCase: null };
after(() => {
  if (!process.env.CAPACITY_PREPARED_REPORT) return;
  const file = process.env.CAPACITY_PREPARED_REPORT;
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(measurement, null, 2) + '\n');
  assert(measurement.fullCase); assert(measurement.stoppedCase);
});

const plan = () => ({ work: { bootstrap: { install: 400, inspect: 0 }, preparation: { install: 0, inspect: 40 },
  seededReadiness: { install: 0, inspect: 40 }, recovery: { install: 0, inspect: 10 } },
  identity: { sign: 100, signin: 100, lookup: 100, refresh: 100, appcheck: 32 },
  retry: { seed: 10, measured: Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, endpoint === 'getFeedPage' ? 40 : 0])) },
  time: { preparationMs: 60000, seedWorkMs: 240000, seededReadinessMs: 60000, retryMs: 60000, cleanupMs: 180000 } });

function fixture(t, { failSeed = false } = {}) {
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'shoutout-prepared-stage-'));
  t.after(() => { if (!folder.startsWith(base + sep)) throw Error('invalid-test-cleanup'); rmSync(folder, { recursive: true, force: true }); });
  const old = resolve(folder, 'old'), directory = resolve(folder, 'new'); mkdirSync(old); mkdirSync(directory);
  const legacy = { bank: { status: 'stopped', preflightRecovery: { consumed: true }, totals: { costMicros: 16902903 } },
    outcome: { oneRecoveryWindowConsumed: true, originalStopAndReservationsPreserved: true,
      reservations: { costMicros: 16902903 }, cleanup: { complete: true } },
    buildCost: { builds: Object.fromEntries(Array.from({ length: 8 }, (_, n) => [n, { czkUpper: .5 }])) },
    pricing: { setupReserveCzk: 115, grossApprovalCzk: 1000, planningTaxFraction: .21 } };
  const evidence = Object.fromEntries(Object.entries(legacy).map(([name, value]) => {
    const path = resolve(old, name + '.json'); write(path, value); return [name, { path, sha256: byteHash(path) }];
  }));
  const definition = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(directory, 'campaign.json'),
    runId: 'capacity100-prepared-stage-local', source, evidence });
  initializeCapacityCampaign(definition);
  const campaign = new CapacityCampaign(definition); t.after(() => campaign.close());
  const draft = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: definition.runId, campaignDigest: definition.digest, admissionDigest: '0'.repeat(64) } });
  const admission = createCapacityAdmission(draft, plan()), manifest = createCapacityManifest({ ...draft,
    run: { ...draft.run, admissionDigest: admission.digest } });
  const authorization = createCapacityPreparedAuthorization(manifest, admission, definition);
  let now = 1796256000000, bank, supervisor, mockPortRequests = 0, cleanupRequests = 0,
    metricCounter = 0, identityCounter = 0, seedCompleted = 0, measuredCompleted = 0, active = 0, peak = 0,
    workflowResults = 0, nextPollAt = null;
  const endpoints = Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, 0])), metrics = { requests: 0 };
  const controller = new AbortController(); let supervisorClosed = false, adapterClosed = false;
  const poll = async () => {
    const id = 'metrics/' + metricCounter++;
    bank.reserve({ id, endpoint: 'operator.inspect', fingerprint: hash(id), bucket: 'lifecycle', retryable: false });
    mockPortRequests++; bank.settle(id, 'done', hash({ localMetric: true }));
  };
  const advance = async millis => {
    const target = now + millis;
    while (nextPollAt !== null && nextPollAt <= target && !supervisorClosed) {
      now = nextPollAt; nextPollAt += 20000; bank.heartbeat(); await poll();
    }
    now = target; if (bank?.state.status === 'running') bank.heartbeat();
  };
  const chargeIdentity = endpoint => {
    const id = 'identity/' + identityCounter++;
    bank.reserve({ id, endpoint, fingerprint: hash(id), bucket: 'lifecycle', retryable: false });
    bank.settle(id, 'done', hash({ syntheticIdentity: true }));
  };
  const port = { request: async () => { mockPortRequests++; return { status: 200, data: { localMock: true } }; },
    summary: () => ({ requests: mockPortRequests }), resources: () => ({}) };
  const adminReads = async (port, phase, count) => {
    for (let n = 0; n < count; n++) await port.request({ id: phase + '/' + n, api: 'synthetic', method: 'GET', path: '/local/' + phase + '/' + n });
  };
  const options = { directory, campaign, admission, config: {}, port, operatorAccessToken: async () => { throw Error('credentials-must-not-be-loaded'); },
    priorManagementRequests: failSeed ? [] : Array.from({ length: 400 }, (_, n) => ({ id: 'synthetic-bootstrap/' + n,
      fingerprint: hash('bootstrap/' + n), state: 'done', responseHash: hash({ localPriorResponse: n }) })),
    prepareCohort: async ({ port }) => { if (!failSeed) { await adminReads(port, 'preparation', 40); await advance(60000); } },
    verifySeededReadiness: async ({ fixtures, port }) => {
      assert.equal(fixtures.length, 200); assert.equal(new Set(fixtures.map(row => row.id)).size, 200);
      await adminReads(port, 'seeded-readiness', 40); await advance(60000);
      return { ready: true, manifestDigest: manifest.digest, evidenceDigest: hash({ localReadiness: true }) };
    },
    finishMeasurements: async ({ supervisor }) => { await advance(240000); await supervisor.refreshAll();
      return { actualCloudMetrics: false, completeSeriesNotAssumed: true }; },
    cleanup: async ({ escrow, bank: actual, measuredComplete }) => {
      if (failSeed) assert.equal(actual.state.status, 'stopped');
      else assert(['running', 'stopped'].includes(actual.state.status));
      assert.equal(actual.state.operations['cleanup/649'].attempts, 1);
      const before = actual.state.totals.costMicros;
      await escrow.request(hash('synthetic-scoped-cleanup'), async () => { cleanupRequests++; return { localAbsent: true }; });
      assert.equal(actual.state.totals.costMicros, before);
      return { complete: true, manifestDigest: manifest.digest };
    } };
  const dependencies = { localOnly: true, clock: () => now,
    createSupervisor: (_manifest, args) => {
      bank = args.bank;
      supervisor = { signal: controller.signal,
        async start() { for (let n = 0; n < 10; n++) await poll(); nextPollAt = now + 20000; },
        healthy: () => !supervisorClosed && !controller.signal.aborted && bank.state.status === 'running',
        beforeAttempt() { assert(!adapterClosed); bank.check(); }, onTransport() {},
        lastRequestAt: () => now,
        async refreshAll() { for (let n = 0; n < 10; n++) await poll(); },
        summary: () => ({ localMock: true, metricPolls: metricCounter }),
        async close() { supervisorClosed = true; controller.abort(); } };
      return supervisor;
    },
    withIdentity: async (_manifest, _authorization, actual, _config, run) => {
      bank = actual;
      if (failSeed) chargeIdentity('auth.sign');
      else { for (let n = 0; n < 100; n++) for (const endpoint of ['auth.sign', 'auth.signin', 'auth.lookup']) chargeIdentity(endpoint);
        chargeIdentity('appcheck.exchange'); }
      const identity = { get: async uid => ({ uid, serverIssuedSeconds: Math.floor(now / 1000) }) };
      return run({ identity, metrics: { signings: failSeed ? 1 : 100, signins: failSeed ? 0 : 100,
        lookups: failSeed ? 0 : 100, refreshes: 0, appchecks: failSeed ? 0 : 1, wireRequests: 0 } });
    },
    createAdapter: (_manifest, _authorization, args) => ({
      async invoke(action, signal) {
        assert(!adapterClosed && !signal?.aborted); await args.beforeAttempt(action);
        active++; peak = Math.max(peak, active);
        try {
          const reservation = bank.reserve({ id: action.id, endpoint: action.endpoint, bucket: action.bucket ?? 'measure',
            fingerprint: hash({ endpoint: action.endpoint, data: action.data, viewer: action.viewer }), retryable: true });
          assert.equal(reservation.attempt, 1); metrics.requests++; endpoints[action.endpoint]++;
          if (failSeed) { bank.settle(action.id, 'uncertain'); throw Error('capacity-seed-stopped'); }
          if (action.id.startsWith('seed/')) await advance(1000);
          const result = action.id.startsWith('seed/') ? { shoutId: hash(action.id) } : { localSyntheticResult: true };
          const accepted = await args.onResult(action, result, signal);
          bank.settle(action.id, 'done', hash(result)); args.onTransport({ completedAt: now });
          if (action.id.startsWith('seed/')) seedCompleted++; else measuredCompleted++;
          return accepted;
        } finally { active--; }
      },
      close() { adapterClosed = true; }, metrics: () => ({ ...metrics }) }),
    // Pure local publication contract. The production cohort explicitly
    // refuses mock manifests; its guard is exercised by its own tests.
    createSeed: (m, file, args) => {
      const state = { digest: m.digest, results: {} }; write(file, state);
      return {
        onResult: async (action, result) => { assert.equal(typeof result.shoutId, 'string');
          assert.equal(result.shoutId, hash(action.id)); state.results[action.id] = { id: result.shoutId }; write(file, state); return result; },
        async run(signal) {
          for (let round = 0; round < 2; round++) {
            if (round) await advance(120000);
            for (let viewer = 0; viewer < 100; viewer++) {
              assert(!signal.aborted); const id = 'seed/' + round + '/' + viewer, uid = capacityViewerId(m, viewer);
              await args.invoke({ id, endpoint: 'createShout', viewer: uid, bucket: 'lifecycle',
                data: { expectedUserId: uid, localFixture: true, idempotencyKey: hash({ digest: m.digest, id }) } }, signal);
              assert(state.results[id]);
            }
          }
          return Object.values(state.results);
        },
      };
    },
    createWorkflow: () => ({ payload: event => ({ localOperation: event.id }),
      onResult: async (_action, result) => { workflowResults++; return result; }, summary: () => ({ completed: workflowResults }) }),
    runSchedule: async (m, args) => {
      const start = args.bank.startSchedule(now);
      for (const event of capacitySchedule(m)) {
        await advance(Math.max(0, start + event.plannedAtMs - now));
        await args.adapter.invoke({ id: event.id, endpoint: event.endpoint, viewer: capacityViewerId(m, event.viewer),
          bucket: 'measure', retryable: true, data: args.payload(event) }, args.signal);
      }
      return { complete: true, offeredMeasuredActions: 2113 };
    },
    waitRecovery: async (m, args) => {
      // These requests use the same financed port as runtime recovery work.
      for (let n = 0; n < 10; n++) {
        const id = 'management/live/' + hash('recovery/' + n);
        args.bank.reserve({ id, endpoint: 'operator.inspect', bucket: 'lifecycle', fingerprint: hash(id), retryable: false });
        mockPortRequests++; args.bank.settle(id, 'done', hash({ localRecovery: true }));
      }
      await advance(Math.max(0, args.bank.state.scheduleStartedAt + m.schedule.rampMs + m.schedule.steadyMs + m.schedule.recoveryMs - now));
      return { bankCompleted: false, localClockOnly: true };
    } };
  return { manifest, authorization, options, dependencies, directory, campaign, evidence,
    counts: () => ({ seedCompleted, measuredCompleted, peak, cleanupRequests, metricCounter, identityCounter,
      mockPortRequests, elapsedClockMillis: now - 1796256000000, endpoints }) };
}

test('prepared authorization and mandatory local ports refuse incomplete or physical execution before a stage file or transport', async t => {
  const f = fixture(t);
  const noSupervisor = { ...f.dependencies }; delete noSupervisor.createSupervisor;
  for (const dependencies of [{}, { ...f.dependencies, localOnly: false }, { ...f.dependencies, createAdapter: null },
    { ...f.dependencies, createSupervisor: null }, noSupervisor]) {
    await assert.rejects(runCapacityCloudStage(f.manifest, f.authorization, f.options, dependencies), /physical-ports-refused/);
    assert.equal(existsSync(resolve(f.directory, 'stage.json')), false);
  }
  const forged = { ...f.authorization, operationCeilingMicros: 420000000 };
  await assert.rejects(runCapacityCloudStage(f.manifest, forged, f.options, f.dependencies), /invalid-digest/);
  assert.equal(existsSync(resolve(f.directory, 'bank.json')), false);
  assert.equal(f.counts().mockPortRequests, 0); assert.equal(f.campaign.summary().chargedCostMicros, 0);
});

test('full100-session prepared pipeline keeps2113 offers,200serial sources,650 charged cleanup slots and durable campaign/bank proof', async t => {
  const f = fixture(t), start = performance.now();
  const result = await runCapacityCloudStage(f.manifest, f.authorization, f.options, f.dependencies), counts = f.counts();
  assert.equal(result.kind, 'capacity-prepared-stage100'); assert.equal(result.complete, true, JSON.stringify(result.result)); assert.equal(result.bankState.status, 'complete');
  assert.equal(result.cloudCapacityVerified, false); assert.equal(result.preparedRun.liveAuthorized, false);
  assert.equal(counts.seedCompleted, 200); assert.equal(counts.measuredCompleted, 2113); assert.equal(counts.peak, 1);
  assert.equal(counts.cleanupRequests, 1); assert.equal(result.bootstrapCharges.chargedRequests, 400);
  assert.equal(result.reservations.measureAttempts, 2113);
  assert.equal(result.reservations.costMicros, f.campaign.summary().chargedCostMicros);
  const actual = read(resolve(f.directory, 'bank.json'));
  assert.equal(Object.keys(actual.operations).filter(id => id.startsWith('cleanup/')).length, 650);
  assert.equal(Object.keys(actual.campaignProofs).length, result.reservations.attempts);
  assert.equal(Object.keys(actual.admissionState.requests).length, result.reservations.attempts);
  assert(result.reservations.costMicros <= f.manifest.limits.costMicros);
  for (const value of Object.values(f.evidence)) assert.equal(byteHash(value.path), value.sha256);
  measurement.fullCase = { elapsedMillisLocal: Math.round(performance.now() - start), offeredMeasured: counts.measuredCompleted,
    seedPublications: counts.seedCompleted, seedPeak: counts.peak, cleanupSlotsCharged: 650, cleanupRequests: counts.cleanupRequests,
    monitoringRequests: counts.metricCounter, identityReservations: counts.identityCounter, localMockPortRequests: counts.mockPortRequests,
    acceleratedClockMillis: counts.elapsedClockMillis, reservations: result.reservations, endpointInvocations: counts.endpoints,
    bankComplete: true, campaignMatchesBank: true, oldOperationCarriedMicros: f.campaign.summary().carriedOperationMicros,
    oldSetupCarriedMicros: f.campaign.summary().carriedSetupMicros, newSetupMicros: f.campaign.summary().newSetupMicros,
    newOperationCapMicros: f.campaign.summary().newOperationCapMicros };
});

test('prepared seed STOP keeps charged work and diagnostic while already financed cleanup completes', async t => {
  const f = fixture(t, { failSeed: true });
  const result = await runCapacityCloudStage(f.manifest, f.authorization, f.options, f.dependencies);
  assert.equal(result.complete, false); assert.equal(result.cleanupComplete, true); assert.equal(result.bankState.status, 'stopped');
  assert.equal(result.reservations.measureAttempts, 0); assert.equal(f.counts().cleanupRequests, 1);
  assert.equal(f.campaign.summary().status, 'stopped');
  const diagnostic = read(resolve(f.directory, 'diagnostic.json'));
  assert.equal(diagnostic.primaryFailure.reason, 'capacity-seed-stopped'); assert.equal(diagnostic.cleanupComplete, true);
  assert.equal(result.reservations.costMicros, f.campaign.summary().chargedCostMicros);
  assert.equal(Object.keys(read(resolve(f.directory, 'bank.json')).operations).filter(id => id.startsWith('cleanup/')).length, 650);
  measurement.stoppedCase = { measuredRequests: 0, cleanupComplete: true, cleanupRequests: 1,
    cleanupSlotsCharged: 650, chargedCostMicros: result.reservations.costMicros, originalDiagnosticKept: true,
    campaignStopped: true, refundedCostMicros: 0 };
});
