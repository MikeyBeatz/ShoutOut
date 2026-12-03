// One approved 100-session stage; setup, identity, transport and recovery share
// the same durable bank. The outer operator owns install/readiness/teardown.
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { capacityReleasePhase } from '../functions/capacity_profile.js';
import { CapacityBank, capacityViewerId, requireCapacity as check } from './cloud_capacity_core.mjs';
import { validateCapacityLiveAuthorization, createCapacityLiveAdapter, prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';
import { withCapacityCloudIdentity } from './cloud_capacity_identity.mjs';
import { createCapacitySeed } from './cloud_capacity_cohort.mjs';
import { createCapacityWorkflow } from './cloud_capacity_workflow.mjs';
import { createCapacityWriteRegistry } from './cloud_capacity_registry.mjs';
import { createCapacitySupervisor, waitCapacityRecovery } from './cloud_capacity_supervision.mjs';
import { financeCapacityBootstrap, financedCapacityManagementPort } from './cloud_capacity_financing.mjs';
import { runCapacitySchedule } from './cloud_capacity_schedule.mjs';
import { capacityStageDiagnostic } from './cloud_capacity_diagnostics.mjs';
import { validateCapacityPreparedAuthorization } from './cloud_capacity_prepared_authorization.mjs';
import { writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { isCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

export async function runCapacityCloudStage(manifest, authorization, { directory, config, port, operatorAccessToken,
  verifySeededReadiness, cleanup, prepareCohort = async () => {}, finishMeasurements = async () => {},
  priorManagementRequests = [], signal, recoverDeadOwner = false, preflightRecovery = null, campaign = null, admission = null,
  storageFormat, cooperativeLaunch = false, diagnostics,
} = {}, dependencies = {}) {
  const prepared = manifest.v === 2;
  check(typeof cooperativeLaunch === 'boolean' && (!cooperativeLaunch || prepared && manifest.mock === true &&
    dependencies.localOnly === true && storageFormat === 'append-v1'), 'capacity-cooperative-stage-local-only');
  check(diagnostics === undefined || cooperativeLaunch && isCapacityTimingDiagnostics(diagnostics), 'capacity-cooperative-diagnostics-required');
  check(storageFormat === undefined || storageFormat === 'append-v1' && prepared && dependencies.localOnly === true && manifest.mock === true,
    'capacity-append-stage-local-only');
  if (prepared) {
    validateCapacityPreparedAuthorization(authorization, manifest, admission, campaign?.definition);
    check(dependencies.localOnly === true && ['withIdentity', 'createAdapter', 'createSeed', 'createWorkflow', 'runSchedule', 'waitRecovery', 'createSupervisor']
      .every(name => typeof dependencies[name] === 'function') && !preflightRecovery,
    'capacity-prepared-physical-ports-refused');
  } else {
    check(!campaign && !admission, 'capacity-legacy-campaign-refused');
    validateCapacityLiveAuthorization(authorization, manifest);
  }
  check(directory && typeof verifySeededReadiness === 'function' && typeof cleanup === 'function' &&
    typeof operatorAccessToken === 'function', 'capacity-stage-concrete-ports-required');
  // Tests may replace all physical ports; an injected real adapter cannot
  // elevate the committed switch, which is also enforced inside that adapter.
  check(capacityReleasePhase === 'active' || dependencies.withIdentity && dependencies.createAdapter,
    'capacity-stage-release-off');
  const file = name => resolve(directory, name + '.json'), stateFile = file('stage');
  const state = existsSync(stateFile) ? readCapacityCheckpoint(stateFile) : { digest: manifest.digest, phase: 'preparing',
    priorManagementRequests, measuredStarted: false, complete: false };
  check(state.digest === manifest.digest && !state.complete && state.phase !== 'cleaned', 'capacity-stage-single-run-required');
  const save = () => writeCapacityCheckpoint(stateFile, state); save();
  const bank = new CapacityBank(manifest, file('bank'), { recoverDeadOwner, campaign, admission, storageFormat,
    ...(prepared && dependencies.clock ? { now: dependencies.clock } : {}) });
  const enter = phase => bank.fence?.enter(phase);
  let escrow, supervisor, adapter, transport = null, identityMetrics = null, result = null, failed = false;
  let identityCounters = null, primaryFailure = null, failedPhase = null;
  const observeFailure = cleanupFailure => writeCapacityCheckpoint(file('diagnostic'), capacityStageDiagnostic(manifest, {
    phase: failedPhase ?? (cleanupFailure ? 'cleanup' : state.phase), primaryFailure, cleanupFailure,
    transport: adapter?.metrics() ?? transport, identity: identityCounters,
    reservations: bank.state.totals, measuredStarted: state.measuredStarted, cleanupComplete: state.cleanupComplete,
  }));
  const registry = createCapacityWriteRegistry(manifest, file('ownership'));
  const withIdentity = dependencies.withIdentity ?? withCapacityCloudIdentity;
  const createAdapter = dependencies.createAdapter ?? createCapacityLiveAdapter;
  try {
    if (preflightRecovery) {
      check(!existsSync(resolve(directory, 'STOP')), 'capacity-preflight-manual-stop');
      bank.resumeApprovedPreflight(preflightRecovery);
      state.preflightRecoveryDigest = preflightRecovery.digest; save();
    }
    escrow = prepareCapacityCleanupEscrow(manifest, bank, file('cleanup-escrow'));
    state.bootstrapCharges = financeCapacityBootstrap(bank, state.priorManagementRequests ?? []); save();
    supervisor = (prepared ? dependencies.createSupervisor ?? createCapacitySupervisor : createCapacitySupervisor)(manifest, { bank, port, file: file('supervision'), stopFile: resolve(directory, 'STOP'), registry,
      stop: () => adapter?.close(), preflightRecovery, ...(diagnostics ? { diagnostics } : {}),
      ...(prepared && dependencies.clock ? { clock: dependencies.clock } : {}) });
    await supervisor.start();
    const linkedSignal = signal ? AbortSignal.any([signal, supervisor.signal]) : supervisor.signal;
    const adminPort = financedCapacityManagementPort(bank, port);
    enter('preparation');
    await prepareCohort({ manifest, bank, port: adminPort, signal: linkedSignal });
    await withIdentity(manifest, authorization, bank, config, async ({ identity, metrics }) => {
      identityCounters = metrics;
      let seed, workflow;
      adapter = createAdapter(manifest, authorization, { bank, identity, beforeAttempt: action => supervisor.beforeAttempt(action),
        onTransport: event => supervisor.onTransport(event),
        onResult: (action, reply, requestSignal) => action.id.startsWith('seed/') ? seed.onResult(action, reply) : workflow.onResult(action, reply, requestSignal) });
      const invoke = (action, requestSignal) => adapter.invoke(action, requestSignal ?? linkedSignal);
      seed = (dependencies.createSeed ?? createCapacitySeed)(manifest, file('seed'), { identity, invoke });
      state.phase = 'seeding'; enter('seed'); save(); const fixtures = await seed.run(linkedSignal);
      check(supervisor.healthy() && !linkedSignal.aborted, 'capacity-stage-stopped');
      // Real index-entry/ownership evidence must be checked AFTER all200 sources,
      // before offering the first measured action. Never recreate the bank here.
      enter('seededReadiness');
      const readiness = await verifySeededReadiness({ manifest, bank, port: adminPort, fixtures, registry: registry.snapshot(), signal: linkedSignal });
      check(readiness?.ready === true && readiness.manifestDigest === manifest.digest &&
        /^[a-f0-9]{64}$/.test(readiness.evidenceDigest ?? ''), 'capacity-stage-seeded-readiness-required');
      enter('measuring');
      state.readinessDigest = readiness.evidenceDigest; state.phase = 'measuring'; state.measuredStarted = true; save();
      workflow = (dependencies.createWorkflow ?? createCapacityWorkflow)(manifest, file('workflow'), { identity, fixtures, bank, invoke });
      result = await (dependencies.runSchedule ?? runCapacitySchedule)(manifest, { bank, adapter,
        payload: event => workflow.payload(event), viewerId: index => capacityViewerId(manifest, index),
        signal: linkedSignal, oversight: () => supervisor.healthy(), finishBank: false,
        ...(cooperativeLaunch ? { cooperativeLaunch, ...(diagnostics ? { diagnostics } : {}) } : {}) });
      check(result.complete === true, 'capacity-stage-incomplete-schedule');
      state.phase = 'recovery'; enter('recovery'); save();
      result.recovery = await (dependencies.waitRecovery ?? waitCapacityRecovery)(manifest, { bank, oversight: () => supervisor.healthy(),
        lastRequestAt: () => supervisor.lastRequestAt(), signal: linkedSignal });
      enter('finalExport');
      result.finalMetrics = await finishMeasurements({ manifest, bank, port: adminPort, supervisor, signal: linkedSignal, result, registry: registry.snapshot() });
      if (prepared) {
        bank.fence.requireBaseComplete();
        check(Object.values(bank.state.operations).filter(row => row.endpoint !== 'operator.cleanup').every(row => row.status === 'done'),
          'capacity-prepared-unconfirmed-work');
      }
      result.workflow = workflow.summary(); identityMetrics = { ...metrics };
    }, { operatorAccessToken });
    state.complete = true; state.phase = 'measured'; save();
  } catch (error) {
    primaryFailure = error; failedPhase = state.phase;
    failed = true; bank.stop('stage-failed'); state.phase = 'stopped'; state.failure = 'capacity-stage-stopped'; save();
    // Error messages from SDK/providers can contain sensitive URLs. Export only
    // our own fixed failure category; private transport journals carry hashes.
    result = { complete: false, failure: 'capacity-stage-stopped', errorClass: error?.name ?? 'Error',
      reason: /^capacity-[a-z0-9-]+$/.test(error?.message ?? '') ? error.message : 'capacity-provider-or-runtime-failure' };
    // Persist BEFORE teardown: a second exception must not erase the seed's
    // original reason, completed transport attempts or charged reservations.
    observeFailure(null);
  } finally {
    adapter?.close(); transport = adapter?.metrics() ?? null; await supervisor?.close();
    // Monitoring deliberately stops before its own project is removed. Keep
    // the local lease alive during financed teardown without further load or
    // metric requests. Escrow remains usable even after a duration STOP.
    const cleanupHeartbeat = setInterval(() => { try { if (bank.state.status === 'running') bank.heartbeat(); } catch { /* Escrow owns the remaining cleanup. */ } }, 1000);
    try {
      enter('cleanup');
      state.cleanupStarted = true; save();
      const cleaned = await cleanup({ manifest, bank, escrow, ownership: registry.snapshot(), measuredComplete: state.complete });
      check(cleaned?.complete === true && cleaned.manifestDigest === manifest.digest, 'capacity-stage-cleanup-incomplete');
      escrow?.finish(); state.phase = 'cleaned'; state.cleanupComplete = true; save();
      if (failed) observeFailure(null);
      // Unknown attempts retain their reservations and cannot be called a
      // successful run merely because resource cleanup succeeded.
      if (!failed && bank.state.status === 'running' && Object.values(bank.state.operations).every(row => row.status === 'done')) bank.complete();
      if (prepared && !failed) check(bank.state.status === 'complete', 'capacity-prepared-unconfirmed-bank');
    } catch (error) {
      bank.stop('cleanup-incomplete'); state.phase = 'cleanup-incomplete'; save(); observeFailure(error); throw error;
    } finally { clearInterval(cleanupHeartbeat); escrow?.close(); bank.close(); }
  }
  const report = { kind: prepared ? 'capacity-prepared-stage100' : 'capacity-cloud-stage100', manifestDigest: manifest.digest, source: manifest.source,
    complete: state.complete && state.cleanupComplete, cloudCapacityVerified: false, stage: 100,
    higherStageAllowed: false, result, transport, identity: identityMetrics, oversight: supervisor?.summary(),
    ownership: registry.summary(), reservations: { ...bank.state.totals }, cleanupComplete: state.cleanupComplete === true };
  report.bankState = { status: bank.state.status, stopReason: bank.state.stopReason };
  report.bootstrapCharges = state.bootstrapCharges;
  if (prepared) report.preparedRun = { localOnly: true, liveAuthorized: false, run: manifest.run,
    campaign: campaign.summary(), admission: bank.fence.snapshot() };
  if (preflightRecovery) report.priorPreflightFailure = { recovered: true, proofDigest: preflightRecovery.digest,
    originalStopRetained: true, originalCountersPreserved: true, rejectedMetric: preflightRecovery.rejectedMetric };
  writeCapacityCheckpoint(file('report'), report); return report;
}
