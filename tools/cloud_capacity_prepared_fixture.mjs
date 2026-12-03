// Private synthetic fixtures only. No Firebase SDK identity or provider transport.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { createCapacityManifest, capacitySchedule, capacityViewerId, readCapacityBankCheckpoint } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityAdmission } from './cloud_capacity_admission.mjs';
import { createCapacityCampaignDefinition, initializeCapacityCampaign, CapacityCampaign, readCapacityCampaignCheckpoint } from './cloud_capacity_campaign.mjs';
import { createCapacityPreparedAuthorization } from './cloud_capacity_prepared_authorization.mjs';
import { runCapacitySchedule } from './cloud_capacity_schedule.mjs';
import { createCapacitySupervisor, waitCapacityRecovery, finishCapacityMeasurements } from './cloud_capacity_supervision.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';
import { createCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

const source = 'a'.repeat(40), byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');

export function capacityPreparedSourceInputs() {
  return ['cloud_capacity_core.mjs', 'cloud_capacity_campaign.mjs', 'cloud_capacity_admission.mjs',
    'cloud_capacity_stage.mjs', 'cloud_capacity_prepared_authorization.mjs', 'cloud_capacity_live.mjs',
    'cloud_capacity_runner.mjs', 'cloud_capacity_prepared_stage.test.mjs', 'cloud_capacity_prepared_fixture.mjs',
    'cloud_capacity_host_probe.mjs', 'cloud_capacity_schedule.mjs', 'cloud_capacity_supervision.mjs',
    'cloud_capacity_canonical.mjs', 'cloud_capacity_append_store.mjs', 'cloud_capacity_timing.mjs']
    .map(path => ({ path: 'tools/' + path, sha256: createHash('sha256')
      .update(readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')).digest('hex') }));
}

export const capacityPreparedPlan = () => ({ work: { bootstrap: { install: 400, inspect: 0 }, preparation: { install: 0, inspect: 40 },
  seededReadiness: { install: 0, inspect: 40 }, recovery: { install: 0, inspect: 10 } },
  identity: { sign: 100, signin: 100, lookup: 100, refresh: 100, appcheck: 32 },
  retry: { seed: 10, measured: Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, endpoint === 'getFeedPage' ? 40 : 0])) },
  time: { preparationMs: 60000, seedWorkMs: 240000, seededReadinessMs: 60000, retryMs: 60000, cleanupMs: 180000 } });

export function createCapacityPreparedFixture({ failSeed = false, realClock = false, storageFormat, deferCampaign = false,
  cooperativeLaunch = false } = {}) {
  assert.equal(typeof failSeed, 'boolean'); assert.equal(typeof realClock, 'boolean');
  assert(storageFormat === undefined || storageFormat === 'append-v1', 'capacity-prepared-storage-format');
  assert(typeof cooperativeLaunch === 'boolean' && (!cooperativeLaunch || realClock === true && storageFormat === 'append-v1'),
    'capacity-cooperative-fixture-local-real-append-only');
  const diagnostics = cooperativeLaunch ? createCapacityTimingDiagnostics() : undefined;
  assert.equal(typeof deferCampaign, 'boolean');
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'shoutout-prepared-stage-'));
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
  if (!deferCampaign) initializeCapacityCampaign(definition, { ...(storageFormat ? { storageFormat } : {}) });
  const campaign = deferCampaign ? null : new CapacityCampaign(definition, undefined, { ...(storageFormat ? { storageFormat } : {}) });
  const draft = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: definition.runId, campaignDigest: definition.digest, admissionDigest: '0'.repeat(64) } });
  const admission = createCapacityAdmission(draft, capacityPreparedPlan()), manifest = createCapacityManifest({ ...draft,
    run: { ...draft.run, admissionDigest: admission.digest } });
  const authorization = createCapacityPreparedAuthorization(manifest, admission, definition);
  const initialTime = realClock ? Date.now() : 1796256000000;
  let now = initialTime, bank, supervisor, mockPortRequests = 0, cleanupRequests = 0,
    metricCounter = 0, identityCounter = 0, seedCompleted = 0, measuredCompleted = 0, active = 0, peak = 0,
    workflowResults = 0, nextPollAt = null, seedActive = 0, seedPeak = 0, mockIoMacrotaskYields = 0;
  const clock = realClock ? Date.now : () => now;
  // Real SDK/network completions return through the event loop. Resolved-only
  // mocks otherwise form an artificial microtask chain that starves the real
  // supervisor. Yield only AFTER a complete mock operation, never inside its
  // admission/financial WAL/bank/ACK/settlement boundaries.
  const yieldMockIoTurn = () => new Promise(ok => setImmediate(() => { mockIoMacrotaskYields++; ok(); }));
  const endpoints = Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, 0])), metrics = { requests: 0 };
  const controller = new AbortController(); let supervisorClosed = false, adapterClosed = false;
  const poll = async () => {
    const id = 'metrics/' + metricCounter++;
    bank.reserve({ id, endpoint: 'operator.inspect', fingerprint: hash(id), bucket: 'lifecycle', retryable: false });
    mockPortRequests++; bank.settle(id, 'done', hash({ localMetric: true }));
  };
  const advance = async millis => {
    if (realClock) { await new Promise(ok => setTimeout(ok, millis)); return; }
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
  const port = { request: async request => {
    mockPortRequests++;
    if (realClock && request.api === 'monitoring') { metricCounter++; return { status: 200, data: { timeSeries: [] } }; }
    return { status: 200, data: { localMock: true } };
  },
    summary: () => ({ requests: mockPortRequests }), resources: () => ({}) };
  const adminReads = async (port, phase, count) => {
    for (let n = 0; n < count; n++) {
      await port.request({ id: phase + '/' + n, api: 'synthetic', method: 'GET', path: '/local/' + phase + '/' + n });
      if (realClock) await yieldMockIoTurn();
    }
  };
  const options = { directory, campaign, admission, ...(storageFormat ? { storageFormat } : {}),
    ...(cooperativeLaunch ? { cooperativeLaunch, diagnostics } : {}), config: {}, port, operatorAccessToken: async () => { throw Error('credentials-must-not-be-loaded'); },
    priorManagementRequests: failSeed ? [] : Array.from({ length: 400 }, (_, n) => ({ id: 'synthetic-bootstrap/' + n,
      fingerprint: hash('bootstrap/' + n), state: 'done', responseHash: hash({ localPriorResponse: n }) })),
    prepareCohort: async ({ port }) => { if (!failSeed) {
      await adminReads(port, 'preparation', 40); if (!realClock) await advance(60000);
    } },
    verifySeededReadiness: async ({ fixtures, port }) => {
      assert.equal(fixtures.length, 200); assert.equal(new Set(fixtures.map(row => row.id)).size, 200);
      await adminReads(port, 'seeded-readiness', 40); if (!realClock) await advance(60000);
      return { ready: true, manifestDigest: manifest.digest, evidenceDigest: hash({ localReadiness: true }) };
    },
    finishMeasurements: realClock ? finishCapacityMeasurements : async ({ supervisor }) => { await advance(240000); await supervisor.refreshAll();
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
  const dependencies = { localOnly: true, clock,
    createSupervisor: (_manifest, args) => {
      bank = args.bank;
      if (realClock) {
        // The real supervisor owns timers, cadence, heartbeat, poll validation
        // and STOP. Synthetic payloads have no production write-registry
        // contract; that registry is explicitly absent in this host probe.
        supervisor = createCapacitySupervisor(_manifest, { ...args, port, registry: undefined, clock: Date.now });
        return supervisor;
      }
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
      if (failSeed) { chargeIdentity('auth.sign'); if (realClock) await yieldMockIoTurn(); }
      else { for (let n = 0; n < 100; n++) for (const endpoint of ['auth.sign', 'auth.signin', 'auth.lookup']) {
        chargeIdentity(endpoint); if (realClock) await yieldMockIoTurn();
      }
        chargeIdentity('appcheck.exchange'); if (realClock) await yieldMockIoTurn(); }
      const identity = { get: async uid => ({ uid, serverIssuedSeconds: Math.floor(clock() / 1000) }) };
      return run({ identity, metrics: { signings: failSeed ? 1 : 100, signins: failSeed ? 0 : 100,
        lookups: failSeed ? 0 : 100, refreshes: 0, appchecks: failSeed ? 0 : 1, wireRequests: 0 } });
    },
    createAdapter: (_manifest, _authorization, args) => ({
      async invoke(action, signal) {
        assert(!adapterClosed && !signal?.aborted); await args.beforeAttempt(action);
        active++; peak = Math.max(peak, active);
        const seedAction = action.id.startsWith('seed/');
        if (seedAction) { seedActive++; seedPeak = Math.max(seedPeak, seedActive); }
        try {
          const reservation = bank.reserve({ id: action.id, endpoint: action.endpoint, bucket: action.bucket ?? 'measure',
            fingerprint: hash({ endpoint: action.endpoint, data: action.data, viewer: action.viewer }), retryable: true });
          assert.equal(reservation.attempt, 1); metrics.requests++; endpoints[action.endpoint]++;
          if (failSeed) { bank.settle(action.id, 'uncertain'); throw Error('capacity-seed-stopped'); }
          if (seedAction && !realClock) await advance(1000);
          const result = action.id.startsWith('seed/') ? { shoutId: hash(action.id) } : { localSyntheticResult: true };
          const accepted = await args.onResult(action, result, signal);
          bank.settle(action.id, 'done', hash(result)); args.onTransport({ completedAt: clock() });
          if (action.id.startsWith('seed/')) seedCompleted++; else measuredCompleted++;
          if (realClock) await yieldMockIoTurn();
          return accepted;
        } finally { active--; if (seedAction) seedActive--; }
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
    runSchedule: realClock ? runCapacitySchedule : async (m, args) => {
      const start = args.bank.startSchedule(now);
      for (const event of capacitySchedule(m)) {
        await advance(Math.max(0, start + event.plannedAtMs - now));
        await args.adapter.invoke({ id: event.id, endpoint: event.endpoint, viewer: capacityViewerId(m, event.viewer),
          bucket: 'measure', retryable: true, data: args.payload(event) }, args.signal);
      }
      return { complete: true, offeredMeasuredActions: 2113 };
    },
    waitRecovery: realClock ? waitCapacityRecovery : async (m, args) => {
      // These requests use the same financed port as runtime recovery work.
      for (let n = 0; n < 10; n++) {
        const id = 'management/live/' + hash('recovery/' + n);
        args.bank.reserve({ id, endpoint: 'operator.inspect', bucket: 'lifecycle', fingerprint: hash(id), retryable: false });
        mockPortRequests++; args.bank.settle(id, 'done', hash({ localRecovery: true }));
      }
      await advance(Math.max(0, args.bank.state.scheduleStartedAt + m.schedule.rampMs + m.schedule.steadyMs + m.schedule.recoveryMs - now));
      return { bankCompleted: false, localClockOnly: true };
    } };
  const checkpoint = name => {
    const file = resolve(directory, name + '.json');
    if (!existsSync(file)) return { available: false, reason: 'not-created' };
    try { return { available: true, data: name === 'bank' ? readCapacityBankCheckpoint(file, manifest, { storageFormat }) :
      name === 'campaign' ? readCapacityCampaignCheckpoint(file, definition, { storageFormat }) : read(file) }; }
    catch { return { available: false, reason: 'unreadable-checkpoint' }; }
  };
  return { manifest, definition, authorization, options, dependencies, directory, campaign, evidence, realClock, storageFormat,
    cooperativeLaunch, diagnostics,
    counts: () => ({ seedCompleted, measuredCompleted, peak, seedPeak, cleanupRequests, metricCounter, identityCounter,
      mockPortRequests, mockIoMacrotaskYields, elapsedClockMillis: clock() - initialTime, endpoints: { ...endpoints } }),
    capture() {
      const bankState = checkpoint('bank'), stage = checkpoint('stage'), diagnostic = checkpoint('diagnostic'),
        supervision = checkpoint('supervision'), rawCampaign = campaign?.summary() ?? { available: false, reason: 'deferred-campaign' };
      const { bankPath: _bankPath, ...campaignSummary } = rawCampaign;
      const durableCampaign = storageFormat ? checkpoint('campaign') : null;
      const capturedCampaign = durableCampaign ? durableCampaign.available ? { ...campaignSummary,
        status: durableCampaign.data.status, chargedCostMicros: durableCampaign.data.chargedCostMicros,
        reservations: Object.keys(durableCampaign.data.reservations).length, checkpointView: 'durable-append-replay' } : durableCampaign : campaignSummary;
      const admission = bankState.available ? bankState.data.admissionState : null;
      const lags = supervision.available ? (supervision.data.samples ?? []).map(row => row.eventLoopLagMs).filter(Number.isFinite) : [];
      return { bank: bankState.available ? { available: true, status: bankState.data.status,
        startedAt: bankState.data.startedAt, heartbeatAt: bankState.data.heartbeatAt,
        stopReason: bankState.data.stopReason, totals: bankState.data.totals,
        admissionPhase: admission?.phase ?? null,
        admission: admission ? { phase: admission.phase, phaseStartedAt: admission.phaseStartedAt,
          checkedAt: admission.checkedAt, elapsed: admission.elapsed,
          currentPhaseElapsedMs: clock() >= admission.phaseStartedAt ? clock() - admission.phaseStartedAt : null } : null,
        operations: Object.keys(bankState.data.operations ?? {}).length,
        recordedScheduleSamples: Object.keys(bankState.data.scheduleSamples ?? {}).length } : bankState,
      stage: stage.available ? { available: true, phase: stage.data.phase, failure: stage.data.failure ?? null,
        measuredStarted: stage.data.measuredStarted, complete: stage.data.complete,
        cleanupComplete: stage.data.cleanupComplete === true } : stage,
      diagnostic: diagnostic.available ? { available: true, primaryFailure: diagnostic.data.primaryFailure,
        cleanupFailure: diagnostic.data.cleanupFailure, cleanupComplete: diagnostic.data.cleanupComplete } : diagnostic,
      supervision: supervision.available ? { available: true, stopped: supervision.data.stopped,
        reason: supervision.data.reason, lastApiAt: supervision.data.lastApiAt,
        metricPolls: (supervision.data.metrics ?? []).length, processSamples: (supervision.data.samples ?? []).length,
        maxEventLoopLagMs: lags.length ? Math.max(...lags) : null,
        ...(cooperativeLaunch ? { timingObservationFailures: supervisor?.summary()?.timingObservationFailures ?? null } : {}) } : supervision,
      campaign: capturedCampaign };
    },
    async dispose() {
      await supervisor?.close?.(); campaign?.close();
      if (!folder.startsWith(base + sep) || dirname(folder) !== base || !folder.split(sep).at(-1).startsWith('shoutout-prepared-stage-'))
        throw Error('invalid-test-cleanup');
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

