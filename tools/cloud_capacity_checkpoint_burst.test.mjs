import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseCapacityCheckpointBurst, createCapacityCheckpointBurstFixture, acceptCapacityCheckpointBurstEvidence } from './cloud_capacity_checkpoint_burst.mjs';
import { CapacityBank, capacitySchedule, readCapacityBankCheckpoint, readCapacityBankAppendEvidence } from './cloud_capacity_core.mjs';
import { CapacityCampaign, readCapacityCampaignCheckpoint, readCapacityCampaignAppendEvidence } from './cloud_capacity_campaign.mjs';
import { readCapacityCheckpoint as read, writeCapacityCheckpoint as write, runnerDigest as hash } from './cloud_capacity_runner.mjs';

const output = () => resolve(import.meta.dirname, '../build/checkpoint-burst-' + randomUUID() + '.json');

test('checkpoint burst command accepts only a fresh local build report, with no target or clock overrides', () => {
  const path = output();
  assert.deepEqual(parseCapacityCheckpointBurst(['--output', path]), { output: path });
  assert.deepEqual(parseCapacityCheckpointBurst(['--append-journal', '--output', path]), { output: path, storageFormat: 'append-v1' });
  for (const args of [[], ['--output'], ['--output', path, '--mode', 'candidate'], ['--output', path, '--duration', '30001'],
    ['--output', 'https://example.invalid/report.json'], ['--output', '\\\\server\\share\\report.json'],
    ['--output', resolve(import.meta.dirname, '../docs/report.json')], ['--output', path, '--project', 'any'],
    ['--append-journal', '--append-journal', '--output', path], ['--output', path, '--append-journal'],
    ['--append-journal', '--output', path, '--duration', '30001']])
    assert.throws(() => parseCapacityCheckpointBurst(args), /burst|host-probe/);
  assert.equal(existsSync(path), false);
});

test('append burst has a fresh2000-row genesis, verifiable receipts and ordinary full cold opens, without migration', async () => {
  const f = createCapacityCheckpointBurstFixture({ storageFormat: 'append-v1' });
  try {
    const bankState = readCapacityBankCheckpoint(f.bankFile, f.manifest, { storageFormat: 'append-v1' });
    const campaignState = readCapacityCampaignCheckpoint(f.definition.ledgerPath, f.definition, { storageFormat: 'append-v1' });
    assert.equal(Object.keys(bankState.operations).length, 2000); assert.equal(Object.keys(campaignState.reservations).length, 2000);
    assert.equal(bankState.totals.costMicros, campaignState.chargedCostMicros);
    assert.equal(read(f.bankFile).kind, 'capacity-append-marker');
    assert.equal(read(f.definition.ledgerPath).kind, 'capacity-append-marker');
    const bankView = readCapacityBankAppendEvidence(f.bankFile, f.manifest), campaignView = readCapacityCampaignAppendEvidence(f.definition.ledgerPath, f.definition);
    assert.equal(typeof bankView.receipt, 'object'); assert.equal(typeof campaignView.receipt, 'object');
    assert.match(bankView.receipt.checksum, /^[a-f0-9]{64}$/); assert.match(campaignView.receipt.checksum, /^[a-f0-9]{64}$/);
    assert.equal(hash(bankView.state), hash(bankState)); assert.equal(hash(campaignView.state), hash(campaignState));
    assert.throws(() => new CapacityCampaign(f.definition), /append|ledger-invalid|checkpoint/);
    const { bank, campaign } = f.open();
    assert.equal(bank.state.startedAt, f.startingState.startedAt); assert.equal(bank.fence.phase, 'measuring');
    assert.equal(bank.state.totals.attempts, 2000); campaign.verifyAppliedBank();
    assert.equal(f.counts().physicalProviderRequests, 0); assert.equal(f.counts().mockMetricRequests, 0);
  } finally { await f.dispose(); }
});

test('synthetic2000-row history opens with genuine v2 validators and the next100 original schedule identities', async () => {
  const f = createCapacityCheckpointBurstFixture();
  try {
    const disk = read(f.bankFile), campaignDisk = read(f.definition.ledgerPath);
    assert.equal(f.startingState.rows, 2000); assert.equal(Object.keys(disk.operations).length, 2000);
    assert.equal(Object.keys(campaignDisk.reservations).length, 2000);
    assert.deepEqual(f.startingState.mix, { cleanup: 650, bootstrap: 400, identity: 301, seed: 200,
      preparation: 40, seededReadiness: 40, metrics: 20, measured: 349 });
    assert.equal(disk.totals.attempts, 2000); assert.equal(disk.totals.measureAttempts, 349);
    assert.equal(disk.totals.lifecycleAttempts, 1651); assert.equal(disk.totals.costMicros, campaignDisk.chargedCostMicros);
    assert(Object.values(campaignDisk.reservations).every(row => row.bankApplied && row.status === 'done'));
    const { bank, campaign, supervisor } = f.open();
    assert.equal(bank.manifest.v, 2); assert.equal(bank.manifest.mock, true);
    assert.equal(bank.manifest.limits.oversightMs, 30000); assert.equal(bank.manifest.limits.durationMs, 1800000);
    assert.equal(bank.manifest.limits.costMicros, 330000000); assert.equal(bank.fence.phase, 'measuring');
    assert.equal(bank.state.startedAt, f.startingState.startedAt); assert.equal(bank.state.heartbeatAt, f.startingState.startedAt);
    campaign.verifyAppliedBank();
    assert.deepEqual(f.actions, capacitySchedule(f.manifest).slice(349, 449));
    assert(f.actions.every(row => !bank.state.operations[row.id]));
    assert.equal(supervisor.summary().metricPolls, 20); assert.equal(f.counts().mockMetricRequests, 0);
    assert.deepEqual(f.counts(), { mockMetricRequests: 0, physicalProviderRequests: 0, registeredAccounts: 0, httpRequests: 0 });
  } finally { await f.dispose(); }
});

test('fresh constructors reject a synthetic checkpoint whose ACK references a changed bank proof', async () => {
  const f = createCapacityCheckpointBurstFixture(); let campaign;
  try {
    const state = read(f.bankFile), row = Object.values(read(f.definition.ledgerPath).reservations)[1999];
    state.campaignProofs[row.opId + '/1'] = hash('wrong-bank-proof'); write(f.bankFile, state);
    assert.throws(() => { campaign = new CapacityCampaign(f.definition); }, /applied-bank-regressed/);
  } finally { campaign?.close(); await f.dispose(); }
});

test('full re-open does not trust a stale aggregate count or a forged original financial row', async () => {
  for (const corruption of ['count', 'financial']) {
    const f = createCapacityCheckpointBurstFixture(); let campaign, bank;
    try {
      if (corruption === 'count') {
        const state = read(f.bankFile); state.totals.attempts--; write(f.bankFile, state);
        campaign = new CapacityCampaign(f.definition);
        assert.throws(() => { bank = new CapacityBank(f.manifest, f.bankFile, { campaign, admission: f.admission, now: Date.now }); }, /corrupt-reservations/);
      } else {
        const state = read(f.definition.ledgerPath), key = Object.keys(state.reservations)[1999];
        state.reservations[key].costMicros--; state.chargedCostMicros--; write(f.definition.ledgerPath, state);
        assert.throws(() => { campaign = new CapacityCampaign(f.definition); }, /reservation-invalid|reservation-proof/);
      }
    } finally { bank?.close(); campaign?.close(); await f.dispose(); }
  }
});

const acceptedEvidence = () => ({ failure: null, fixtureDisposed: true, startedAt: 1100,
  setup: { synthetic: true, fullConstructorValidation: true, initialRows: 2000, mix: { cleanup: 650 }, startedAt: 1000,
    manifestLimits: { oversightMs: 30000, durationMs: 1800000, costMicros: 330000000, attempts: 10000,
      measureAttempts: 8000, lifecycleAttempts: 2000, perAction: 3 },
    initialTotals: { attempts: 2000, measureAttempts: 349, lifecycleAttempts: 1651, costMicros: 80000000 } },
  timing: { burstMillis: 25000 },
  measured: { offered: 100, completed: 100, mockWireRequests: 100, beforeWireDurabilityChecked: 100,
    guardHealthyAfterBurst: true, reopenedValidated: true, synchronousMacrotask: true },
  durable: { startedAt: 1000, heartbeatAt: 2000, status: 'running', stopReason: null, admissionPhase: 'measuring',
    cleanupRows: 650, measurementRowsDone: 100, measurementRowsAcked: 100, reservationsRefunded: false,
    totals: { attempts: 2110, measureAttempts: 449, lifecycleAttempts: 1661, costMicros: 100000000 },
    operations: 2110, campaignChargedCostMicros: 100000000 },
  supervision: { stopped: false, reason: null, counter: 30, metricPolls: 30 },
  localCheckpointIO: { checkpointAttempts: 100, checkpointWrites: 100, checkpointBytes: 100000, checkpointFailures: 0 },
  legacyOracle: { canonicalDigestsMatch: true, checkpointPayloadBytesMatch: true, actualDiskBytesMatch: true,
    records: ['bank', 'campaign', 'supervision'].map(name => ({ name, checksum: 'a'.repeat(64), payloadSha256: 'b'.repeat(64),
      payloadBytes: 10000, diskBytesMatch: true })) },
  transport: { mockMetricRequests: 10, physicalProviderRequests: 0, registeredAccounts: 0, httpRequests: 0 } });

test('pure burst acceptance requires100 actual durable successes and every guard, clock, finance and oracle proof', () => {
  const positive = acceptedEvidence(), unchanged = structuredClone(positive);
  assert.equal(acceptCapacityCheckpointBurstEvidence(positive), true);
  assert.deepEqual(positive, unchanged); // The predicate cannot create or repair evidence.
  const changes = [
    ['caught failure', row => { row.failure = { reason: 'capacity-local-burst-rejected' }; }],
    ['fixture not disposed', row => { row.fixtureDisposed = false; }],
    ['99 offered', row => { row.measured.offered--; }],
    ['99 completed', row => { row.measured.completed--; }],
    ['99 mock wires', row => { row.measured.mockWireRequests--; }],
    ['99 before-wire checks', row => { row.measured.beforeWireDurabilityChecked--; }],
    ['99 durable DONE', row => { row.durable.measurementRowsDone--; }],
    ['99 durable ACK', row => { row.durable.measurementRowsAcked--; }],
    ['failed postguard', row => { row.measured.guardHealthyAfterBurst = false; }],
    ['failed fresh reopen', row => { row.measured.reopenedValidated = false; }],
    ['yielding workload', row => { row.measured.synchronousMacrotask = false; }],
    ['30s burst', row => { row.timing.burstMillis = 30000; }],
    ['unknown burst time', row => { row.timing.burstMillis = NaN; }],
    ['not full constructor validation', row => { row.setup.fullConstructorValidation = false; }],
    ['not synthetic', row => { row.setup.synthetic = false; }],
    ['changed initial size', row => { row.setup.initialRows--; }],
    ['fewer prepaid cleanup rows', row => { row.durable.cleanupRows--; }],
    ['changed cleanup setup', row => { row.setup.mix.cleanup--; }],
    ['reset start clock', row => { row.durable.startedAt++; }],
    ['regressed measurement clock', row => { row.startedAt = row.setup.startedAt - 1; }],
    ['regressed heartbeat', row => { row.durable.heartbeatAt = row.durable.startedAt - 1; }],
    ['extended oversight', row => { row.setup.manifestLimits.oversightMs++; }],
    ['extended duration', row => { row.setup.manifestLimits.durationMs++; }],
    ['extended financial cap', row => { row.setup.manifestLimits.costMicros++; }],
    ['changed attempt cap', row => { row.setup.manifestLimits.attempts++; }],
    ['stopped bank', row => { row.durable.status = 'stopped'; }],
    ['STOP reason', row => { row.durable.stopReason = 'oversight-lost'; }],
    ['cleanup phase', row => { row.durable.admissionPhase = 'cleanup'; }],
    ['stopped supervisor', row => { row.supervision.stopped = true; }],
    ['supervision failure', row => { row.supervision.reason = 'metrics-oversight-lost'; }],
    ['refunded reservations', row => { row.durable.reservationsRefunded = true; }],
    ['different charged cost', row => { row.durable.campaignChargedCostMicros--; }],
    ['cost below initial charges', row => { row.durable.totals.costMicros = 1; row.durable.campaignChargedCostMicros = 1; }],
    ['changed attempt total', row => { row.durable.totals.attempts--; }],
    ['changed measure total', row => { row.durable.totals.measureAttempts--; }],
    ['changed lifecycle total', row => { row.durable.totals.lifecycleAttempts--; }],
    ['missing durable operation', row => { row.durable.operations--; }],
    ['unpaid metric', row => { row.transport.mockMetricRequests--; }],
    ['missing metric snapshot', row => { row.supervision.metricPolls--; }],
    ['advanced metric counter', row => { row.supervision.counter++; }],
    ['actual provider activity', row => { row.transport.physicalProviderRequests++; }],
    ['registered Auth identity', row => { row.transport.registeredAccounts++; }],
    ['HTTP activity', row => { row.transport.httpRequests++; }],
    ['checkpoint failure', row => { row.localCheckpointIO.checkpointFailures++; }],
    ['missing checkpoint write', row => { row.localCheckpointIO.checkpointWrites--; }],
    ['empty checkpoint bytes', row => { row.localCheckpointIO.checkpointBytes = 0; }],
    ['canonical mismatch', row => { row.legacyOracle.canonicalDigestsMatch = false; }],
    ['payload byte mismatch', row => { row.legacyOracle.checkpointPayloadBytesMatch = false; }],
    ['actual disk mismatch', row => { row.legacyOracle.actualDiskBytesMatch = false; }],
    ['vacuous empty oracle', row => { row.legacyOracle.records = []; }],
    ['missing oracle checkpoint', row => { row.legacyOracle.records.pop(); }],
    ['duplicate oracle checkpoint', row => { row.legacyOracle.records[2].name = 'bank'; }],
    ['wrong checksum shape', row => { row.legacyOracle.records[0].checksum = 'bad'; }],
    ['wrong payload SHA', row => { row.legacyOracle.records[0].payloadSha256 = 'bad'; }],
    ['empty oracle payload', row => { row.legacyOracle.records[0].payloadBytes = 0; }],
    ['row disk mismatch', row => { row.legacyOracle.records[0].diskBytesMatch = false; }],
  ];
  for (const [label, change] of changes) {
    const row = acceptedEvidence(); change(row);
    assert.equal(acceptCapacityCheckpointBurstEvidence(row), false, label);
  }
  for (const row of [undefined, null, {}, { failure: null, fixtureDisposed: true }])
    assert.equal(acceptCapacityCheckpointBurstEvidence(row), false);
});

test('pure burst acceptance permits only fully paid additional real supervisor polls, without changing the100 actions', () => {
  const row = acceptedEvidence();
  row.transport.mockMetricRequests++; row.supervision.counter++; row.supervision.metricPolls++;
  row.durable.operations++; row.durable.totals.attempts++; row.durable.totals.lifecycleAttempts++;
  row.durable.totals.costMicros++; row.durable.campaignChargedCostMicros++;
  assert.equal(acceptCapacityCheckpointBurstEvidence(row), true);
});

test('append acceptance verifies physical replay/receipts and cumulative append IO separately from logical JSON parity', () => {
  const evidence = () => {
    const row = acceptedEvidence(); row.storageFormat = 'append-v1';
    row.localAppendIO = { logBytesWritten: 100000, sealBytesWritten: 50000, fsyncs: 200, failures: 0 };
    row.legacyOracle.actualDiskBytesMatch = false; row.legacyOracle.physicalStorageVerified = true;
    for (const record of row.legacyOracle.records.filter(record => record.name !== 'supervision')) {
      record.diskBytesMatch = null;
      record.physicalAppendEvidence = { replayVerified: true, logicalStateMatches: true, markerSha256: 'c'.repeat(64),
        receipt: { seq: 100, checksum: 'd'.repeat(64), bindingDigest: 'e'.repeat(64) },
        summary: { seq: 100, checksum: 'd'.repeat(64), logBytes: 100000, records: 100, unknownWrite: false } };
    }
    return row;
  };
  assert.equal(acceptCapacityCheckpointBurstEvidence(evidence()), true);
  const changes = [
    row => { row.legacyOracle.actualDiskBytesMatch = true; }, // Never claim append files equal sealed JSON bytes.
    row => { row.legacyOracle.physicalStorageVerified = false; },
    row => { row.localAppendIO = undefined; }, row => { row.localAppendIO.failures++; },
    row => { row.localAppendIO.logBytesWritten = 0; }, row => { row.localAppendIO.sealBytesWritten = 0; },
    row => { row.localAppendIO.fsyncs = 0; },
    row => { row.legacyOracle.records[0].diskBytesMatch = true; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.replayVerified = false; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.logicalStateMatches = false; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.markerSha256 = 'bad'; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.receipt.bindingDigest = 'bad'; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.seq--; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.checksum = 'f'.repeat(64); },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.logBytes = 0; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.records = 0; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.records++; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.unknownWrite = true; },
    row => { row.legacyOracle.records[0].physicalAppendEvidence.summary.readonly = true;
      delete row.legacyOracle.records[0].physicalAppendEvidence.summary.unknownWrite; },
    row => { delete row.legacyOracle.records[1].physicalAppendEvidence; },
  ];
  for (const change of changes) { const row = evidence(); change(row); assert.equal(acceptCapacityCheckpointBurstEvidence(row), false); }
  const cold = evidence();
  for (const record of cold.legacyOracle.records.filter(record => record.name !== 'supervision')) {
    record.physicalAppendEvidence.summary.readonly = true;
    record.physicalAppendEvidence.summary.closed = true;
  }
  assert.equal(acceptCapacityCheckpointBurstEvidence(cold), true); // Complete cold replay retains exact prefix count and no unknown write.
});
