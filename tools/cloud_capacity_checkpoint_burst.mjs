// Independent local checkpoint experiment. Never loads credentials or sends a request.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { CapacityBank, capacitySchedule, unitNames, initializeCapacityBankCheckpoint,
  readCapacityBankCheckpoint, readCapacityBankAppendEvidence } from './cloud_capacity_core.mjs';
import { CapacityCampaign, initializeCapacityCampaign, readCapacityCampaignCheckpoint,
  readCapacityCampaignAppendEvidence } from './cloud_capacity_campaign.mjs';
import { createCapacitySupervisor, capacityMetricTypes, capacityMetricSnapshot } from './cloud_capacity_supervision.mjs';
import { createCapacityPreparedFixture, capacityPreparedSourceInputs } from './cloud_capacity_prepared_fixture.mjs';
import { parseCapacityHostProbe } from './cloud_capacity_host_probe.mjs';
import { beginCapacityAppendProbe } from './cloud_capacity_append_store.mjs';
import * as runner from './cloud_capacity_runner.mjs';

const { runnerDigest: hash, writeCapacityCheckpoint: write, readCapacityCheckpoint: read } = runner;
const sha = value => createHash('sha256').update(value).digest('hex');
const phases = ['preparation', 'seed', 'seededReadiness', 'measuring', 'recovery', 'finalExport', 'cleanup'];
const ids = Object.freeze({ cleanup: 650, bootstrap: 400, identity: 301, seed: 200,
  preparation: 40, seededReadiness: 40, metrics: 20, measured: 349 });
const safeFailure = error => ({ category: ['Error', 'TypeError', 'RangeError', 'AssertionError'].includes(error?.name)
  ? error.name : 'Error', reason: /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-local-burst-rejected' });
const count = value => Number.isSafeInteger(value) && value >= 0;
const positive = value => count(value) && value > 0;
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

/** Pure acceptance of already captured evidence; never creates evidence or
 * substitutes counts for durable operations. Full-run/cloud acceptance is a
 * different gate. Final cold validation happens after active supervision.
 */
export function acceptCapacityCheckpointBurstEvidence(value) {
  if (!value || value.failure !== null || value.fixtureDisposed !== true) return false;
  const { setup, measured: m, durable: d, supervision: s, localCheckpointIO: io, legacyOracle: oracle, transport: t, timing } = value;
  if (!setup || !m || !d || !s || !io || !oracle || !t || !timing) return false;
  if (setup.synthetic !== true || setup.fullConstructorValidation !== true || setup.initialRows !== 2000 || setup.mix?.cleanup !== 650 ||
    !positive(setup.startedAt) || d.startedAt !== setup.startedAt || !positive(value.startedAt) || value.startedAt < setup.startedAt ||
    !positive(d.heartbeatAt) || d.heartbeatAt < d.startedAt) return false;
  const limits = setup.manifestLimits;
  if (limits?.oversightMs !== 30000 || limits.durationMs !== 1800000 || limits.costMicros !== 330000000 ||
    limits.attempts !== 10000 || limits.measureAttempts !== 8000 || limits.lifecycleAttempts !== 2000 || limits.perAction !== 3) return false;
  if (m.offered !== 100 || m.completed !== 100 || m.mockWireRequests !== 100 || m.beforeWireDurabilityChecked !== 100 ||
    m.guardHealthyAfterBurst !== true || m.reopenedValidated !== true || m.synchronousMacrotask !== true ||
    !Number.isFinite(timing.burstMillis) || timing.burstMillis < 0 || timing.burstMillis >= limits.oversightMs ||
    d.measurementRowsDone !== 100 || d.measurementRowsAcked !== 100 || d.cleanupRows !== 650 || d.reservationsRefunded !== false ||
    d.status !== 'running' || d.stopReason !== null || d.admissionPhase !== 'measuring' || s.stopped !== false || s.reason !== null) return false;
  if (t.physicalProviderRequests !== 0 || t.registeredAccounts !== 0 || t.httpRequests !== 0 ||
    !count(t.mockMetricRequests) || t.mockMetricRequests < 10 || !count(s.metricPolls) || !count(s.counter) ||
    s.metricPolls !== 20 + t.mockMetricRequests || s.counter !== s.metricPolls) return false;
  const initial = setup.initialTotals, totals = d.totals;
  if (!initial || !totals || initial.attempts !== 2000 || initial.measureAttempts !== 349 || initial.lifecycleAttempts !== 1651 ||
    !positive(initial.costMicros) || !positive(totals.costMicros) || totals.costMicros < initial.costMicros ||
    totals.costMicros > limits.costMicros || totals.costMicros !== d.campaignChargedCostMicros ||
    totals.measureAttempts !== initial.measureAttempts + 100 || totals.lifecycleAttempts !== initial.lifecycleAttempts + t.mockMetricRequests ||
    totals.attempts !== initial.attempts + 100 + t.mockMetricRequests || d.operations !== totals.attempts) return false;
  if (io.checkpointFailures !== 0 || !positive(io.checkpointWrites) || !positive(io.checkpointBytes) ||
    io.checkpointAttempts !== io.checkpointWrites) return false;
  const append = value.storageFormat === 'append-v1';
  if (value.storageFormat !== undefined && !['append-v1', 'checkpoint-v1'].includes(value.storageFormat)) return false;
  if (append && (!positive(value.localAppendIO?.logBytesWritten) || !positive(value.localAppendIO?.sealBytesWritten) ||
    !positive(value.localAppendIO?.fsyncs) || value.localAppendIO?.failures !== 0)) return false;
  if (oracle.canonicalDigestsMatch !== true || oracle.checkpointPayloadBytesMatch !== true ||
    (append ? oracle.actualDiskBytesMatch !== false || oracle.physicalStorageVerified !== true : oracle.actualDiskBytesMatch !== true) ||
    !Array.isArray(oracle.records) || oracle.records.length !== 3 ||
    oracle.records.map(row => row?.name).sort().join() !== 'bank,campaign,supervision' ||
    !oracle.records.every(row => digest(row.checksum) && digest(row.payloadSha256) && positive(row.payloadBytes) &&
      (append && row.name !== 'supervision' ? row.diskBytesMatch === null && verifiedAppendEvidence(row.physicalAppendEvidence) :
        row.diskBytesMatch === true))) return false;
  return true;
}

function verifiedAppendEvidence(value) {
  return value?.replayVerified === true && value.logicalStateMatches === true && digest(value.markerSha256) &&
    positive(value.receipt?.seq) && digest(value.receipt?.checksum) && digest(value.receipt?.bindingDigest) &&
    value.summary?.seq === value.receipt.seq && value.summary?.checksum === value.receipt.checksum &&
    positive(value.summary?.logBytes) && value.summary?.records === value.receipt.seq &&
    value.summary.unknownWrite === false;
}

export function parseCapacityCheckpointBurst(args) {
  if (!Array.isArray(args)) throw Error('capacity-checkpoint-burst-usage');
  const append = args[0] === '--append-journal', selected = append ? args.slice(1) : args;
  if (selected.length !== 2 || selected[0] !== '--output') throw Error('capacity-checkpoint-burst-usage');
  return { output: parseCapacityHostProbe(['--real-clock', '--output', selected[1]]).output,
    ...(append ? { storageFormat: 'append-v1' } : {}) };
}

/** A deliberately synthesized valid checkpoint, not a replay or a live run.
 * Generation is outside the experiment timer. The real clock is fixed into
 * the snapshot once, before its first open, and never reset after opening.
 * Both production constructors subsequently validate every row/proof/ACK.
 */
export function createCapacityCheckpointBurstFixture({ storageFormat } = {}) {
  assert(storageFormat === undefined || storageFormat === 'append-v1', 'capacity-burst-storage-format');
  const f = createCapacityPreparedFixture({ realClock: true, ...(storageFormat ? { storageFormat, deferCampaign: true } : {}) });
  const { manifest, definition, campaign: original } = f, bankFile = resolve(f.directory, 'bank.json'); original?.close();
  const rows = [], offers = capacitySchedule(manifest), offeredById = new Map(offers.map(row => [row.id, row]));
  const add = (id, endpoint, bucket, phase, category, fingerprint = hash({ syntheticPrior: id }), result = hash({ syntheticAccepted: id })) =>
    rows.push({ id, endpoint, bucket, phase, category, fingerprint, result });
  for (let n = 0; n < ids.cleanup; n++) add('cleanup/' + n, 'operator.cleanup', 'lifecycle', 'preparation', 'cleanup-preallocated',
    hash({ digest: manifest.digest, slot: n }), hash({ unused: true, slot: n }));
  for (let n = 0; n < ids.bootstrap; n++) add('management/prior/' + n, 'operator.install', 'lifecycle', 'preparation', 'bootstrap');
  let identity = 0;
  for (let n = 0; n < 100; n++) for (const endpoint of ['auth.sign', 'auth.signin', 'auth.lookup'])
    add('identity/' + identity++, endpoint, 'lifecycle', 'preparation', 'identity');
  add('identity/' + identity++, 'appcheck.exchange', 'lifecycle', 'preparation', 'identity');
  for (let n = 0; n < ids.seed; n++) add(`seed/${Math.floor(n / 100)}/${n % 100}`, 'createShout', 'lifecycle', 'seed', 'seed-base');
  for (const phase of ['preparation', 'seededReadiness']) for (let n = 0; n < ids[phase]; n++)
    add('management/live/' + hash({ phase, n }), 'operator.inspect', 'lifecycle', phase, phase);
  for (const event of offers.slice(0, ids.measured)) add(event.id, event.endpoint, 'measure', 'measuring', 'measured-base');
  const startedAt = Date.now(), priorMetrics = [];
  for (let n = 0; n < ids.metrics; n++) {
    const type = capacityMetricTypes[n % capacityMetricTypes.length], id = 'metrics/' + n;
    const snapshot = capacityMetricSnapshot(type, { status: 200, data: { timeSeries: [] } }, startedAt);
    priorMetrics.push(snapshot); add(id, 'operator.inspect', 'lifecycle', 'preparation', 'monitoring-shared', hash({ type, id }), hash(snapshot));
  }
  assert.equal(rows.length, 2000);
  const totals = Object.fromEntries(['attempts', 'measureAttempts', 'lifecycleAttempts', ...unitNames].map(key => [key, 0]));
  const operations = {}, proofs = {}, reservations = {}, requests = {};
  for (const row of rows) {
    const { id, endpoint, bucket, phase, category, fingerprint, result } = row, units = manifest.bounds[endpoint];
    const identity = { opId: id, attempt: 1, endpoint, fingerprint, unitsDigest: hash(units), costMicros: units.costMicros };
    const proof = hash({ definitionDigest: definition.digest, runId: definition.runId, ...identity });
    operations[id] = { endpoint, fingerprint, bucket, retryable: bucket === 'measure' ? offeredById.get(id).retryable : id.startsWith('seed/'),
      attempts: 1, status: 'done', resultHash: result };
    proofs[id + '/1'] = proof;
    reservations[id + '/1'] = { ...identity, proof, bankApplied: true, status: 'done', resultHash: result };
    requests[hash({ id, attempt: 1 })] = { id, endpoint, bucket, attempt: 1, phase, group: [category, bucket, endpoint].join('|') };
    totals.attempts++; totals[bucket + 'Attempts']++;
    for (const key of unitNames) totals[key] += units[key];
  }
  const bankState = { digest: manifest.digest, source: manifest.source, startedAt, status: 'running', totals,
    run: structuredClone(manifest.run), campaignProofs: proofs,
    admissionState: { v: 1, digest: f.options.admission.digest, startedAt, phase: 'measuring',
      phaseStartedAt: startedAt, checkedAt: startedAt, elapsed: Object.fromEntries(phases.map(p => [p, 0])), requests },
    operations, stopReason: null, heartbeatAt: startedAt, scheduleStartedAt: startedAt, scheduleSamples: {} };
  const campaignState = { v: 1, definitionDigest: definition.digest, ledgerPath: definition.ledgerPath, status: 'open', stopReason: null,
    run: { runId: definition.runId, source: manifest.source, manifestDigest: manifest.digest, bankPath: bankFile, bounds: manifest.bounds },
    chargedCostMicros: totals.costMicros, reservations };
  if (storageFormat) {
    // Both files are absent here: this explicitly initializes an independent
    // synthetic genesis. It never imports or rewrites an existing journal.
    const bankReceipt = initializeCapacityBankCheckpoint(bankFile, manifest, bankState, { storageFormat });
    initializeCapacityCampaign(definition, { storageFormat, initialState: campaignState,
      initialWitness: { bank: bankReceipt, keys: Object.keys(reservations) } });
  } else { write(bankFile, bankState); write(definition.ledgerPath, campaignState); }
  write(resolve(f.directory, 'supervision.json'), { digest: manifest.digest, startedAt, lastApiAt: startedAt,
    lastRequestAt: null, stopped: false, reason: null, counter: ids.metrics, metricIndex: ids.metrics, samples: [], metrics: priorMetrics });
  let bank, campaign, supervisor, mockMetricRequests = 0;
  return { manifest, definition, admission: f.options.admission, directory: f.directory, bankFile, storageFormat,
    startingState: { rows: 2000, mix: { ...ids }, totals: structuredClone(totals), startedAt },
    actions: offers.slice(ids.measured, ids.measured + 100),
    open() {
      assert(!bank && !campaign, 'capacity-burst-fixture-already-open');
      campaign = new CapacityCampaign(definition, undefined, { storageFormat });
      try { bank = new CapacityBank(manifest, bankFile, { campaign, admission: f.options.admission, now: Date.now, storageFormat }); }
      catch (error) { campaign.close(); throw error; }
      // Exactly the production supervisor; only the transport response is a
      // local empty-series mock. Every metric still pays the original bank.
      supervisor = createCapacitySupervisor(manifest, { bank, clock: Date.now,
        port: { async request(request) { assert.equal(request.api, 'monitoring'); mockMetricRequests++;
          return { status: 200, data: { timeSeries: [] } }; } },
        file: resolve(f.directory, 'supervision.json'), stopFile: resolve(f.directory, 'STOP') });
      return { bank, campaign, supervisor };
    },
    counts: () => ({ mockMetricRequests, physicalProviderRequests: 0, registeredAccounts: 0, httpRequests: 0 }),
    async close() { await supervisor?.close(); bank?.close(); campaign?.close(); },
    async dispose() { await this.close(); await f.dispose(); },
  };
}

function verifyBeforeMockWire(f, action, fingerprint, attempt) {
  const bank = readCapacityBankCheckpoint(f.bankFile, f.manifest, { storageFormat: f.storageFormat }),
    campaign = readCapacityCampaignCheckpoint(f.definition.ledgerPath, f.definition, { storageFormat: f.storageFormat }), key = action.id + '/' + attempt;
  const operation = bank.operations[action.id], row = campaign.reservations[key];
  assert.equal(bank.digest, f.manifest.digest); assert.equal(bank.source, f.manifest.source);
  assert.equal(campaign.definitionDigest, f.definition.digest); assert.equal(campaign.run.runId, f.definition.runId);
  assert.equal(operation?.endpoint, action.endpoint); assert.equal(operation?.fingerprint, fingerprint);
  assert.equal(operation?.status, 'inflight'); assert.equal(operation?.attempts, attempt);
  assert.equal(row?.opId, action.id); assert.equal(row?.endpoint, action.endpoint); assert.equal(row?.fingerprint, fingerprint);
  assert.equal(row?.attempt, attempt); assert.equal(row?.unitsDigest, hash(f.manifest.bounds[action.endpoint]));
  assert.equal(row?.costMicros, f.manifest.bounds[action.endpoint].costMicros);
  assert.equal(row?.bankApplied, true); assert.equal(bank.campaignProofs[key], row.proof);
  assert.equal(campaign.chargedCostMicros, bank.totals.costMicros);
  const { proof, bankApplied: _ack, status: _status, resultHash: _result, ...identity } = row;
  assert.equal(proof, hash({ definitionDigest: f.definition.digest, runId: f.definition.runId, ...identity }));
}

async function parity(records) {
  const results = {};
  for (const mode of ['legacy', 'candidate']) {
    const scope = runner.beginCapacityCanonicalComparison(mode);
    try { results[mode] = records.map(({ name, value, diskSha, physicalAppendEvidence }) => {
      const checksum = hash(value), payload = JSON.stringify({ ...value, checksum });
      return { name, checksum, payloadBytes: Buffer.byteLength(payload), payloadSha256: sha(payload),
        diskBytesMatch: physicalAppendEvidence ? null : sha(payload) === diskSha,
        ...(physicalAppendEvidence ? { physicalAppendEvidence } : {}) };
    }); } finally { scope.close(); }
  }
  return { records: results.candidate, canonicalDigestsMatch: results.legacy.every((row, i) => row.checksum === results.candidate[i].checksum),
    checkpointPayloadBytesMatch: results.legacy.every((row, i) => row.payloadSha256 === results.candidate[i].payloadSha256 &&
      row.payloadBytes === results.candidate[i].payloadBytes), actualDiskBytesMatch: results.candidate.every(row => row.diskBytesMatch === true),
    physicalStorageVerified: results.candidate.every(row => row.physicalAppendEvidence ? verifiedAppendEvidence(row.physicalAppendEvidence) : row.diskBytesMatch === true),
    physicalByteScope: 'Payload bytes/SHA compare the logical sealed-JSON representation only. Append bank/campaign evidence separately verifies replay, chain receipt and physical marker; those files are not claimed byte-identical to sealed JSON.' };
}

export async function runCapacityCheckpointBurstCase(mode) {
  assert(['legacy', 'candidate', 'checkpoint-v1', 'append-v1'].includes(mode), 'capacity-burst-mode-required');
  const storageFormat = mode === 'append-v1' ? 'append-v1' : undefined;
  const encoding = runner.beginCapacityCanonicalComparison(mode === 'legacy' ? 'legacy' : 'candidate'); let f, probe, appendProbe, appendIO, bank, campaign, supervisor;
  let failure = null, completed = 0, mockWireRequests = 0, admissionBefore, beforeTotals, finalState, supervision, io,
    constructorMillis = null, primingMillis = null, burstMillis = null, postGuardHealthy = false, reopenedValidated = false,
    measurementRowsDone = 0, measurementRowsAcked = 0;
  const snapshots = [];
  let measuredAt, cpuAt, startedAt;
  try {
    f = createCapacityCheckpointBurstFixture({ storageFormat });
    // Setup was synthesized once. Neither clock nor counters can be reset
    // after the genuine constructors have opened it.
    measuredAt = performance.now(); cpuAt = process.cpuUsage(); startedAt = Date.now();
    probe = runner.beginCapacityCheckpointProbe();
    if (storageFormat) appendProbe = beginCapacityAppendProbe();
    let at = performance.now(); ({ bank, campaign, supervisor } = f.open()); constructorMillis = performance.now() - at;
    assert.equal(Object.keys(bank.state.operations).length, 2000); assert.equal(bank.state.startedAt, f.startingState.startedAt);
    assert.equal(campaign.state.chargedCostMicros, bank.state.totals.costMicros);
    at = performance.now(); await supervisor.start(); primingMillis = performance.now() - at;
    admissionBefore = bank.fence.snapshot(); beforeTotals = structuredClone(bank.state.totals);
    at = performance.now();
    try {
      // This intentionally blocks in the same macrotask: a100-action
      // reservation burst must fit the unmodified30s oversight limit.
      // No yield, heartbeat, manual tick or clock override inside this loop.
      for (const action of f.actions) {
        supervisor.beforeAttempt(action);
        const fingerprint = hash({ syntheticBurst: action.id, endpoint: action.endpoint });
        const reservation = bank.reserve({ id: action.id, endpoint: action.endpoint, fingerprint, bucket: 'measure', retryable: action.retryable });
        assert.equal(reservation.attempt, 1); assert.equal(reservation.done, false);
        verifyBeforeMockWire(f, action, fingerprint, reservation.attempt);
        mockWireRequests++; // All durable checks happened BEFORE this stand-in for a wire send.
        bank.settle(action.id, 'done', hash({ syntheticBurstAccepted: action.id }));
        supervisor.onTransport({ completedAt: Date.now() }); completed++;
      }
    } finally { burstMillis = performance.now() - at; }
    // Let the real event loop observe its actual delay, then perform the
    // ordinary health/time checks. This cannot manufacture a fresh heartbeat.
    await new Promise(ok => setImmediate(ok));
    assert.equal(supervisor.healthy(), true); bank.check(); postGuardHealthy = true;
  } catch (error) { failure = safeFailure(error); }
  finally {
    if (f) {
      try { await f.close(); }
      catch (error) { failure ??= safeFailure(error); }
      // A fresh object/process view must rehash/validate all proof rows and
      // match the durable bank. No warm proof cache survives these opens.
      try {
        const freshCampaign = new CapacityCampaign(f.definition, undefined, { storageFormat }); let freshBank;
        try { freshBank = new CapacityBank(f.manifest, f.bankFile, { campaign: freshCampaign, admission: f.admission, now: Date.now, storageFormat });
          finalState = structuredClone(freshBank.state); freshCampaign.verifyAppliedBank(); reopenedValidated = true;
          for (const [name, path] of [['bank', f.bankFile], ['campaign', f.definition.ledgerPath],
            ['supervision', resolve(f.directory, 'supervision.json')]]) {
            let value, physicalAppendEvidence;
            if (storageFormat && name !== 'supervision') {
              const view = name === 'bank' ? readCapacityBankAppendEvidence(path, f.manifest) : readCapacityCampaignAppendEvidence(path, f.definition);
              value = view.state;
              const expected = name === 'bank' ? freshBank.state : freshCampaign.state;
              const summary = view.summary(), receipt = view.receipt;
              physicalAppendEvidence = { replayVerified: true, logicalStateMatches: hash(value) === hash(expected),
                markerSha256: sha(readFileSync(path)), receipt: { seq: receipt.seq, checksum: receipt.checksum, bindingDigest: receipt.bindingDigest },
                summary: Object.fromEntries(['seq', 'checksum', 'logBytes', 'records', 'patches', 'fsyncs', 'closed', 'unknownWrite', 'readonly']
                  .filter(key => Object.hasOwn(summary, key)).map(key => [key, summary[key]])) };
            } else value = read(path);
            const diskSha = physicalAppendEvidence ? null : sha(readFileSync(path));
            snapshots.push({ name, value, diskSha, ...(physicalAppendEvidence ? { physicalAppendEvidence } : {}) });
            if (name === 'supervision') supervision = value;
          }
          const durableCampaign = snapshots.find(row => row.name === 'campaign').value;
          for (const action of f.actions) {
            const op = finalState.operations[action.id], row = durableCampaign.reservations[action.id + '/1'];
            const fingerprint = hash({ syntheticBurst: action.id, endpoint: action.endpoint });
            const matched = op?.endpoint === action.endpoint && op.fingerprint === fingerprint && op.bucket === 'measure' && op.attempts === 1;
            if (matched && op.status === 'done' && op.resultHash === hash({ syntheticBurstAccepted: action.id })) measurementRowsDone++;
            if (matched && row?.opId === action.id && row.attempt === 1 && row.endpoint === action.endpoint && row.fingerprint === fingerprint &&
              row.bankApplied === true && row.proof === finalState.campaignProofs[action.id + '/1']) measurementRowsAcked++;
          }
        } finally { freshBank?.close(); freshCampaign.close(); }
      } catch (error) { failure ??= safeFailure(error); }
    }
    if (probe) { io = probe.snapshot(); probe.close(); }
    if (appendProbe) { appendIO = appendProbe.snapshot(); appendProbe.close(); }
    encoding.close();
  }
  const elapsedMillisLocal = measuredAt === undefined ? null : performance.now() - measuredAt;
  const cpu = cpuAt ? process.cpuUsage(cpuAt) : null;
  let oracle;
  try { oracle = await parity(snapshots); } catch (error) { failure ??= safeFailure(error); }
  const bankTotals = finalState?.totals ?? null, campaignState = snapshots.find(row => row.name === 'campaign')?.value;
  const result = { mode, storageFormat: storageFormat ?? 'checkpoint-v1', acceptedLocalBurst: false, failure, startedAt,
    elapsedMillisLocal, timing: { constructorMillis, primingMillis, burstMillis },
    cpuUserMicros: cpu?.user ?? null, cpuSystemMicros: cpu?.system ?? null, rssBytesAfter: process.memoryUsage().rss,
    setup: f ? { synthetic: true, priorActionsWereNotReplayed: true, checkpointFrameCreatedBeforeOpen: true,
      initialRows: f.startingState.rows, mix: f.startingState.mix, initialTotals: f.startingState.totals,
      startedAt: f.startingState.startedAt, fullConstructorValidation: constructorMillis !== null,
      manifestLimits: structuredClone(f.manifest.limits), boundsDigest: hash(f.manifest.bounds), admissionDigest: f.admission.digest } : null,
    measured: { offered: 100, completed, mockWireRequests, synchronousMacrotask: true, beforeWireDurabilityChecked: mockWireRequests,
      guardHealthyAfterBurst: postGuardHealthy, reopenedValidated, beforeBurstTotals: beforeTotals ?? null,
      offeredScheduleDigest: f ? hash(f.actions) : null,
      admissionRequestsBeforeBurst: admissionBefore ? Object.keys(admissionBefore.requests).length : null },
    durable: finalState ? { status: finalState.status, stopReason: finalState.stopReason, startedAt: finalState.startedAt,
      heartbeatAt: finalState.heartbeatAt, totals: bankTotals, operations: Object.keys(finalState.operations).length,
      campaignChargedCostMicros: campaignState?.chargedCostMicros ?? null,
      cleanupRows: Object.keys(finalState.operations).filter(id => id.startsWith('cleanup/')).length,
      measurementRowsDone, measurementRowsAcked,
      admissionPhase: finalState.admissionState?.phase, reservationsRefunded: false } : null,
    supervision: supervision ? { stopped: supervision.stopped, reason: supervision.reason, counter: supervision.counter,
      metricPolls: supervision.metrics.length, processSamples: supervision.samples.length,
      maxRecordedEventLoopLagMs: supervision.samples.length ? Math.max(...supervision.samples.map(row => row.eventLoopLagMs)) : null } : null,
    localCheckpointIO: io ?? null, legacyOracle: oracle ?? null,
    ...(storageFormat ? { localAppendIO: appendIO ?? null,
      ioScope: 'Cumulative append log/seal/fsync IO is measured separately. Do not add overlapping digest/timing totals to checkpoint observer measurements.' } : {}),
    transport: f?.counts() ?? { physicalProviderRequests: 0, registeredAccounts: 0, httpRequests: 0 } };
  try { await f?.dispose(); result.fixtureDisposed = true; }
  catch { result.fixtureDisposed = false; result.acceptedLocalBurst = false; result.failure ??= { category: 'Error', reason: 'capacity-local-fixture-disposal-failed' }; }
  result.acceptedLocalBurst = acceptCapacityCheckpointBurstEvidence(result);
  return result;
}

export async function runCapacityCheckpointBurst(options) {
  assert(options && ['output', 'output,storageFormat'].includes(Object.keys(options).sort().join()) &&
    (!Object.hasOwn(options, 'storageFormat') || options.storageFormat === 'append-v1'), 'capacity-checkpoint-burst-usage');
  const checked = parseCapacityCheckpointBurst([...(options.storageFormat ? ['--append-journal'] : []), '--output', options.output]);
  const sourceInputs = [...capacityPreparedSourceInputs(), ...['cloud_capacity_checkpoint_burst.mjs', 'cloud_capacity_checkpoint_burst.test.mjs']
    .map(path => ({ path: 'tools/' + path, sha256: sha(readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')) }))];
  const cases = [];
  for (const mode of checked.storageFormat ? ['checkpoint-v1', 'append-v1'] : ['legacy', 'candidate']) cases.push(await runCapacityCheckpointBurstCase(mode));
  const ready = cases.every(row => row.setup !== null);
  const comparison = { sameInitialTotals: ready && hash(cases[0].setup.initialTotals) === hash(cases[1].setup.initialTotals),
    sameOriginalLimits: ready && hash(cases[0].setup.manifestLimits) === hash(cases[1].setup.manifestLimits),
    sameOriginalBounds: ready && cases[0].setup.boundsDigest === cases[1].setup.boundsDigest,
    sameOfferedSchedule: ready && cases[0].measured.offeredScheduleDigest === cases[1].measured.offeredScheduleDigest,
    bothFixturesDisposed: cases.every(row => row.fixtureDisposed === true),
    noProviderActivity: cases.every(row => row.transport.physicalProviderRequests === 0 && row.transport.registeredAccounts === 0 && row.transport.httpRequests === 0),
    bothFinalCheckpointsMatchLegacyOracle: cases.every(row => row.legacyOracle?.canonicalDigestsMatch &&
      row.legacyOracle.checkpointPayloadBytesMatch && (row.storageFormat === 'append-v1' ? row.legacyOracle.physicalStorageVerified : row.legacyOracle.actualDiskBytesMatch)) };
  const record = { v: 1, kind: 'capacity-local-checkpoint-100-burst', sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree',
    sourceInputs, executionAllowed: false, cloudCapacityVerified: false, actualInvoiceVerified: false,
    scope: 'Independent synthetic2000-row v2 bank/campaign/admission snapshots, not a resumed cloud run. Genuine constructors fully validate proofs/ACKs. Real supervisor primes10 newly financed empty-series metric requests. Then100 genuine reserve/durable-before-wire-check/settle actions execute synchronously without yielding, heartbeat injection, timer/limit changes or clock resets. Additional assertion reads are included in measured cost. No credentials, network or actual providers. This isolates a bounded host checkpoint burst and does not prove the full2113 trace or cloud readiness.',
    physicalProviderRequests: 0, registeredAccounts: 0, httpRequests: 0,
    ...(checked.storageFormat ? { comparisonKind: 'checkpoint-v1-vs-append-v1', canonicalModeForBoth: 'candidate' } : {}),
    acceptedLocalCandidateBurst: cases[1].acceptedLocalBurst && Object.values(comparison).every(Boolean), comparison, cases };
  mkdirSync(dirname(checked.output), { recursive: true });
  writeFileSync(checked.output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
  return record;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseCapacityCheckpointBurst(process.argv.slice(2)), report = await runCapacityCheckpointBurst(options);
    console.log(JSON.stringify({ kind: report.kind, acceptedLocalCandidateBurst: report.acceptedLocalCandidateBurst,
      cases: report.cases.map(row => ({ mode: row.mode, accepted: row.acceptedLocalBurst, completed: row.measured.completed,
        burstMillis: row.timing.burstMillis, reason: row.failure?.reason ?? row.supervision?.reason ?? null })), output: options.output }));
    if (!report.acceptedLocalCandidateBurst) process.exitCode = 2;
  } catch { console.error('capacity-checkpoint-burst-refused-or-report-write-failed'); process.exitCode = 1; }
}
