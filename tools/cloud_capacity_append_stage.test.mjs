import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { readCapacityBankCheckpoint } from './cloud_capacity_core.mjs';
import { beginCapacityAppendProbe } from './cloud_capacity_append_store.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';
import { readCapacityCheckpoint as read, beginCapacityCheckpointProbe } from './cloud_capacity_runner.mjs';
import { createCapacityPreparedFixture, capacityPreparedSourceInputs } from './cloud_capacity_prepared_fixture.mjs';

const beginProbes = () => {
  const sealed = beginCapacityCheckpointProbe(), append = beginCapacityAppendProbe();
  return { snapshot: sealed.snapshot, appendSnapshot: append.snapshot, close() { append.close(); sealed.close(); } };
};
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const fixture = (t, options) => { const f = createCapacityPreparedFixture({ ...options, storageFormat: 'append-v1' }); t.after(() => f.dispose()); return f; };
const measurement = { kind: 'capacity-prepared-stage-local-append-synthetic', version: 1,
  sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree',
  sourceInputs: [...capacityPreparedSourceInputs(), { path: 'tools/cloud_capacity_append_stage.test.mjs', sha256: createHash('sha256').update(readFileSync(new URL('./cloud_capacity_append_stage.test.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n')).digest('hex') }],
  scope: 'Durable real campaign, admission and bank files; injected synthetic identity, transport and supervisor. Accelerated clock; no Firebase, HTTP, credentials or provider operations. Not cloud capacity or latency.',
  physicalProviderRequests: 0, actualInvoiceVerified: false, cloudCapacityVerified: false,
  registeredAccounts: 0, httpRequests: 0,
  fullCase: null, stoppedCase: null };
after(() => {
  const file = process.env.CAPACITY_APPEND_REPORT ?? process.env.CAPACITY_PREPARED_REPORT;
  if (!file) return;
  const previous = !process.env.CAPACITY_APPEND_REPORT ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (previous) { assert.equal(previous.sourceCommit, measurement.sourceCommit); assert.equal(previous.kind, 'capacity-prepared-stage-local-synthetic'); }
  const value = previous ? { ...previous, appendCases: measurement } : measurement;
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
  assert(measurement.fullCase); assert(measurement.stoppedCase);
});

test('append-v1: prepared authorization and mandatory local ports refuse incomplete or physical execution before a stage file or transport', async t => {
  const f = fixture(t);
  const probe = beginProbes();
  try {
  const noSupervisor = { ...f.dependencies }; delete noSupervisor.createSupervisor;
  for (const dependencies of [{}, { ...f.dependencies, localOnly: false }, { ...f.dependencies, createAdapter: null },
    { ...f.dependencies, createSupervisor: null }, noSupervisor]) {
    await assert.rejects(runCapacityCloudStage(f.manifest, f.authorization, f.options, dependencies), /physical-ports-refused|append-stage-local-only/);
    assert.equal(existsSync(resolve(f.directory, 'stage.json')), false);
  }
  const forged = { ...f.authorization, operationCeilingMicros: 420000000 };
  await assert.rejects(runCapacityCloudStage(f.manifest, forged, f.options, f.dependencies), /invalid-digest/);
  assert.equal(existsSync(resolve(f.directory, 'bank.json')), false);
  assert.equal(f.counts().mockPortRequests, 0); assert.equal(f.campaign.summary().chargedCostMicros, 0);
  } finally { measurement.guardCase = { localCheckpointIO: probe.snapshot(), localAppendIO: probe.appendSnapshot(), physicalProviderRequests: 0 }; probe.close(); }
});

test('append-v1: full100-session prepared pipeline keeps2113 offers,200serial sources,650 charged cleanup slots and durable campaign/bank proof', async t => {
  const f = fixture(t), start = performance.now();
  const probe = beginProbes();
  try {
  const result = await runCapacityCloudStage(f.manifest, f.authorization, f.options, f.dependencies), counts = f.counts();
  assert.equal(result.kind, 'capacity-prepared-stage100'); assert.equal(result.complete, true, JSON.stringify(result.result)); assert.equal(result.bankState.status, 'complete');
  assert.equal(result.cloudCapacityVerified, false); assert.equal(result.preparedRun.liveAuthorized, false);
  assert.equal(counts.seedCompleted, 200); assert.equal(counts.measuredCompleted, 2113); assert.equal(counts.peak, 1);
  assert.equal(counts.cleanupRequests, 1); assert.equal(result.bootstrapCharges.chargedRequests, 400);
  assert.equal(result.reservations.measureAttempts, 2113);
  assert.equal(result.reservations.costMicros, f.campaign.summary().chargedCostMicros);
  const actual = readCapacityBankCheckpoint(resolve(f.directory, 'bank.json'), f.manifest, { storageFormat: 'append-v1' });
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
  } finally {
    const aggregate = f.capture();
    measurement.fullCase ??= { elapsedMillisLocal: Math.round(performance.now() - start),
      offeredMeasured: f.counts().measuredCompleted, seedPublications: f.counts().seedCompleted,
      bankComplete: aggregate.bank?.status === 'complete', partial: true };
    Object.assign(measurement.fullCase, { localCheckpointIO: probe.snapshot(), localAppendIO: probe.appendSnapshot(), aggregateState: aggregate, timingMode: 'accelerated' });
    probe.close();
  }
});

test('append-v1: prepared seed STOP keeps charged work and diagnostic while already financed cleanup completes', async t => {
  const f = fixture(t, { failSeed: true });
  const probe = beginProbes();
  try {
  const result = await runCapacityCloudStage(f.manifest, f.authorization, f.options, f.dependencies);
  assert.equal(result.complete, false); assert.equal(result.cleanupComplete, true); assert.equal(result.bankState.status, 'stopped');
  assert.equal(result.reservations.measureAttempts, 0); assert.equal(f.counts().cleanupRequests, 1);
  assert.equal(f.campaign.summary().status, 'stopped');
  const diagnostic = read(resolve(f.directory, 'diagnostic.json'));
  assert.equal(diagnostic.primaryFailure.reason, 'capacity-seed-stopped'); assert.equal(diagnostic.cleanupComplete, true);
  assert.equal(result.reservations.costMicros, f.campaign.summary().chargedCostMicros);
  assert.equal(Object.keys(readCapacityBankCheckpoint(resolve(f.directory, 'bank.json'), f.manifest, { storageFormat: 'append-v1' }).operations).filter(id => id.startsWith('cleanup/')).length, 650);
  measurement.stoppedCase = { measuredRequests: 0, cleanupComplete: true, cleanupRequests: 1,
    cleanupSlotsCharged: 650, chargedCostMicros: result.reservations.costMicros, originalDiagnosticKept: true,
    campaignStopped: true, refundedCostMicros: 0 };
  } finally {
    const aggregate = f.capture();
    measurement.stoppedCase ??= { partial: true, measuredRequests: f.counts().measuredCompleted };
    Object.assign(measurement.stoppedCase, { localCheckpointIO: probe.snapshot(), localAppendIO: probe.appendSnapshot(), aggregateState: aggregate, timingMode: 'accelerated' });
    probe.close();
  }
});
