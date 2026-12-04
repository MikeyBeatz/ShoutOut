// Offline manifest + shared local reservation bank. Never opens a cloud connection.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { capacityProjectId, capacityEndpoints, capacityReleasePhase } from '../functions/capacity_profile.js';
import { createLocalManifest, runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint, ownCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { costEnvelope } from './cloud_capacity_plan.mjs';
import { createCapacityAdmissionFence, validateCapacityAdmission } from './cloud_capacity_admission.mjs';
import { openCapacityAppendStore, readCapacityAppendCheckpoint, freezeCapacityAppendRows,
  isCapacityAppendImmutableRow } from './cloud_capacity_append_store.mjs';
import { isCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';

export const systemEndpoints = Object.freeze(['auth.sign', 'auth.signin', 'auth.lookup', 'auth.refresh', 'appcheck.exchange',
  'operator.install', 'operator.inspect', 'operator.cleanup']);
export const allCapacityEndpoints = Object.freeze([...capacityEndpoints, ...systemEndpoints]);
export const unitNames = Object.freeze(['reads', 'indexReadBatches', 'writes', 'deletes', 'cpuMillis', 'gibMillis',
  'egressBytes', 'logBytes', 'costMicros']);
export const requireCapacity = (ok, code) => { if (!ok) throw Error(code); };
const integer = n => Number.isSafeInteger(n) && n >= 0;
export function digestCapacity(data) { return { ...data, digest: hash(data) }; }
export function verifyCapacityDigest(value) {
  const { digest, ...data } = value ?? {};
  requireCapacity(typeof digest === 'string' && digest === hash(data), 'capacity-invalid-digest'); return data;
}
export function minimumCapacityMicros(units, endpoint = '') {
  const usd = units.reads * .039 / 100000 + units.indexReadBatches * .039 / 100000 + units.writes * .117 / 100000 +
    units.deletes * .013 / 100000 + units.cpuMillis / 1000 * .0000336 + units.gibMillis / 1000 * .0000035 +
    units.egressBytes / 2 ** 30 * .30 + units.logBytes / 2 ** 30 * .50 + .4 / 1000000 + (endpoint.startsWith('auth.') ? .0055 : 0);
  return Math.ceil(usd * 25 * 1000000);
}
const proposalRates = {
  documentReads: [5000000, .039 / 100000], indexReadBatches: [10000, .039 / 100000], writes: [500000, .117 / 100000],
  deletes: [500000, .013 / 100000], cpuSeconds: [180000, .0000336], gibSeconds: [90000, .0000035],
  invocations: [10000, .4 / 1000000], egressGib: [5, .30], storageGibMonths: [10, .117], loggingGib: [1, .50],
  auth: [100, .0055], appCheck: [0, 0], provider: [0, 0], generator: [0, 0], cleanupAndTail: [1, 2],
};
export function capacityPriceProposal() {
  const input = { budgetCzk: 600, reserveFraction: .30, components: Object.entries(proposalRates)
    .map(([name, [quantity, rate]]) => ({ name, quantity, czkPerUnit: rate * 25,
      basis: 'Proposal: Frankfurt USD list prices 2026-12-01; planning FX25. Network and tail allowances not final SKUs.' })) };
  return { input, arithmetic: costEnvelope(input), billingVerified: false, spendingAuthorized: false,
    unresolved: ['billing-account-and-currency', 'actual-network-SKUs', 'deployment-tail-monitoring-breakdown', 'server-operation-upper-bounds'] };
}

export function createCapacityManifest({ source, sessions = 100, projectNumber = null, appId = null, ci = null,
  bounds = null, mock = false, seed = 1931, run = null } = {}) {
  requireCapacity(/^[a-f0-9]{40}$/.test(source ?? '') && Number.isInteger(sessions) && sessions >= 1 && sessions <= 100 &&
    Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff && typeof mock === 'boolean', 'capacity-invalid-manifest-input');
  requireCapacity(projectNumber === null || /^\d{6,15}$/.test(projectNumber), 'capacity-invalid-project-number');
  requireCapacity(appId === null || typeof projectNumber === 'string' && new RegExp(`^1:${projectNumber}:web:[a-f0-9]{20,40}$`).test(appId), 'capacity-invalid-app-id');
  if (bounds !== null) {
    requireCapacity(bounds && Object.keys(bounds).sort().join() === [...allCapacityEndpoints].sort().join(), 'capacity-incomplete-bounds');
    for (const [endpoint, units] of Object.entries(bounds)) requireCapacity(Object.keys(units).sort().join() === [...unitNames].sort().join() &&
      Object.values(units).every(integer) && units.costMicros >= minimumCapacityMicros(units, endpoint) && units.costMicros > 0, 'capacity-invalid-bounds');
  }
  if (run !== null) requireCapacity(mock === true && sessions === 100 && bounds &&
    Object.keys(run).sort().join() === 'admissionDigest,campaignDigest,id' &&
    /^[A-Za-z0-9_-]{1,80}$/.test(run.id ?? '') &&
    [run.campaignDigest, run.admissionDigest].every(value => /^[a-f0-9]{64}$/.test(value ?? '')),
  'capacity-v2-local-run-required');
  const blockers = ['live-release-off', 'live-approval-missing', ...capacityPriceProposal().unresolved];
  if (!projectNumber || !appId) blockers.push('target-metadata-missing');
  if (!ci || ci.headSha !== source || ci.status !== 'completed' || ci.conclusion !== 'success' || ci.mode !== 'full') blockers.push('exact-full-ci-missing');
  if (!bounds) blockers.push('request-bounds-missing');
  return digestCapacity({ v: run ? 2 : 1, kind: 'prepared-cloud-capacity', source, projectId: capacityProjectId, projectNumber, appId,
    ...(run ? { run: structuredClone(run) } : {}),
    sessions, seed, mock, phase: capacityReleasePhase, liveAuthorized: false, executionAllowed: false, ci, bounds,
    schedule: { rampMs: 120000, steadyMs: 600000, recoveryMs: 120000, refreshSpreadMs: 60000 },
    limits: { measureAttempts: 8000, lifecycleAttempts: 2000, attempts: 10000, perAction: 3, maxConcurrent: 100,
      durationMs: 1800000, oversightMs: 30000, reads: 5000000, indexReadBatches: 10000, writes: 500000, deletes: 500000,
      cpuMillis: 180000000, gibMillis: 90000000, egressBytes: 5 * 2 ** 30, logBytes: 2 ** 30, costMicros: run ? 330000000 : 420000000 },
    resources: { cpu: 1, memory: '512MiB', concurrency: 8, timeoutSeconds: 15, minInstances: 0,
      maxInstances: Object.fromEntries(capacityEndpoints.map(e => [e, e === 'getFeedPage' ? 5 : 2])),
      secrets: ['SHOUTOUT_FEED_CURSOR_KEY', 'SHOUTOUT_ARCHIVE_IDENTITY_KEY'],
      authAccounts: sessions, initialShouts: sessions * 2, scheduler: false, geographyProvider: false }, blockers });
}
export function validateCapacityManifest(manifest, source = manifest?.source) {
  if (isCapacityK6LiveScope(manifest)) {
    requireCapacity(manifest.source === source, 'capacity-manifest-schema-or-source-mismatch'); return manifest;
  }
  verifyCapacityDigest(manifest);
  const rebuilt = createCapacityManifest({ ...manifest, source, bounds: manifest.bounds });
  requireCapacity(manifest.digest === rebuilt.digest, 'capacity-manifest-schema-or-source-mismatch');
  return manifest;
}
export function capacityViewerId(manifest, index) {
  requireCapacity(Number.isInteger(index) && index >= 0 && index < manifest.sessions, 'capacity-viewer-outside-manifest');
  if (isCapacityK6LiveScope(manifest)) return manifest.uids[index];
  requireCapacity(manifest.v !== 3, 'capacity-live-scope-genuine-required');
  return `cap_${manifest.digest.slice(0, 12)}_${index}`;
}

export function capacitySchedule(manifest) {
  validateCapacityManifest(manifest);
  const basis = createLocalManifest({ source: manifest.source, sessions: manifest.sessions });
  let seed = manifest.seed >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const events = [];
  for (let viewer = 0; viewer < manifest.sessions; viewer++) {
    const startup = Math.floor((viewer + .5) * manifest.schedule.rampMs / manifest.sessions);
    const refresh = manifest.schedule.rampMs + manifest.schedule.steadyMs / 2 + Math.floor((random() - .5) * manifest.schedule.refreshSpreadMs);
    let startupStep = 0, previous = null;
    for (const op of basis.operations[viewer]) {
      let at;
      if (['startup-root', 'startup-home', 'promo-context', 'start', 'next', 'body-completion'].includes(op.phase)) at = startup + startupStep++ * 25;
      else if (['refresh-upload', 'refresh-download', 'refresh'].includes(op.phase)) at = refresh;
      else if (op.phase === 'movement') at = refresh + 120000;
      else at = refresh + 150000 + Math.floor(random() * 30000);
      const event = { id: op.id, viewer, endpoint: op.endpoint, phase: op.phase, plannedAtMs: at,
        after: previous, retryable: op.idempotent };
      // Dependencies may wait; the original offered time is never moved to hide load.
      previous = event.id; events.push(event);
    }
  }
  return events.sort((a, b) => a.plannedAtMs - b.plannedAtMs || a.viewer - b.viewer || a.id.localeCompare(b.id));
}

export function capacityBankAppendBinding(manifest) {
  validateCapacityManifest(manifest);
  requireCapacity(manifest.v === 2 && manifest.mock === true, 'capacity-append-local-v2-only');
  return { v: 1, kind: 'bank', source: manifest.source, manifestDigest: manifest.digest,
    runId: manifest.run.id, campaignDigest: manifest.run.campaignDigest };
}
export function initializeCapacityBankCheckpoint(file, manifest, state, { storageFormat } = {}) {
  requireCapacity(storageFormat === 'append-v1' && !existsSync(file), 'capacity-append-fresh-bank-required');
  const store = openCapacityAppendStore(file, { kind: 'bank', binding: capacityBankAppendBinding(manifest), initialState: state });
  try { return store.receipt(); } finally { store.close(); }
}
export function readCapacityBankAppendEvidence(file, manifest) {
  return readCapacityAppendCheckpoint(file, { kind: 'bank', binding: capacityBankAppendBinding(manifest) });
}
export function readCapacityBankCheckpoint(file, manifest, { storageFormat } = {}) {
  if (storageFormat === 'append-v1') return readCapacityBankAppendEvidence(file, manifest).state;
  requireCapacity(storageFormat === undefined, 'capacity-storage-format-unsupported');
  const value = readCapacityCheckpoint(file);
  requireCapacity(value.kind !== 'capacity-append-marker', 'capacity-append-opt-in-required');
  return value;
}

export class CapacityBank {
  #validatedAppendOperations = new WeakSet();
  constructor(manifest, file, { now = () => Date.now(), recoverDeadOwner = false, campaign = null, admission = null,
    storageFormat } = {}) {
    this.manifest = structuredClone(validateCapacityManifest(manifest));
    requireCapacity(manifest.bounds, 'capacity-request-bounds-missing');
    requireCapacity(manifest.v === 2 ? campaign?.definition?.digest === manifest.run.campaignDigest &&
      campaign.definition.source === manifest.source && campaign.definition.runId === manifest.run.id && admission : !campaign && !admission,
      'capacity-campaign-and-admission-required');
    if (manifest.v === 2) validateCapacityAdmission(admission, manifest);
    requireCapacity(storageFormat === undefined || storageFormat === 'append-v1' && manifest.v === 2 && manifest.mock === true,
      'capacity-storage-format-unsupported');
    requireCapacity(storageFormat === campaign?.storageFormat, 'capacity-append-format-mismatch');
    this.storageFormat = storageFormat;
    this.file = file; this.now = now; this.campaign = campaign; mkdirSync(dirname(file), { recursive: true });
    this.release = () => {};
    try {
      if (campaign?.state.run) requireCapacity(existsSync(file), 'capacity-campaign-bank-missing');
      const fresh = () => ({ digest: manifest.digest, source: manifest.source,
        startedAt: now(), status: 'running', totals: Object.fromEntries(['attempts', 'measureAttempts', 'lifecycleAttempts', ...unitNames].map(k => [k, 0])),
        ...(manifest.v === 2 ? { run: structuredClone(manifest.run), campaignProofs: {}, admissionState: null } : {}),
        operations: {}, stopReason: null, heartbeatAt: now(), scheduleStartedAt: null, scheduleSamples: {} });
      if (storageFormat === 'append-v1') {
        this.appendStore = openCapacityAppendStore(file, { kind: 'bank', binding: capacityBankAppendBinding(manifest),
          recoverDeadOwner, ...(!existsSync(file) ? { initialState: fresh() } : {}) });
        this.release = () => this.appendStore.close(); this.state = this.appendStore.read();
      } else {
        this.release = ownCapacityCheckpoint(file + '.lock', recoverDeadOwner);
        this.state = existsSync(file) ? readCapacityBankCheckpoint(file, manifest) : fresh();
      }
      this.validate(); this.persist();
      if (campaign) {
        campaign.bindRun({ runId: manifest.run.id, source: manifest.source, manifestDigest: manifest.digest, bankPath: file, bounds: manifest.bounds });
        campaign.verifyAppliedBank();
        if (this.state.status === 'stopped') campaign.stop(this.state.stopReason);
        this.fence = createCapacityAdmissionFence(admission, manifest, { startedAt: this.state.startedAt,
          now, state: this.state.admissionState, immutableRows: storageFormat === 'append-v1',
          save: value => { this.state.admissionState = value; this.persist(); } });
      }
      for (const [id, op] of Object.entries(this.state.operations)) if (op.status === 'inflight') {
        if (this.appendStore) this.state.operations[id] = { ...op, status: 'uncertain' };
        else op.status = 'uncertain';
      }
      this.persist();
    } catch (e) { this.release(); throw e; }
  }
  validate() {
    const s = this.state, m = this.manifest;
    requireCapacity(s.digest === m.digest && s.source === m.source && ['running', 'complete', 'stopped'].includes(s.status) &&
      integer(s.startedAt) && integer(s.heartbeatAt) && s.heartbeatAt >= s.startedAt, 'capacity-invalid-checkpoint');
    if (m.v === 2) requireCapacity(hash(s.run) === hash(m.run) && s.campaignProofs &&
      typeof s.campaignProofs === 'object' && !Array.isArray(s.campaignProofs) && !s.preflightRecovery && s.windowStartedAt === undefined,
    'capacity-v2-run-checkpoint-binding');
    requireCapacity(s.windowStartedAt === undefined || s.preflightRecovery?.approval === 'call_d5f17b5d7e9d48d29ca0eff1152f4489' &&
      /^[a-f0-9]{64}$/.test(s.preflightRecovery.proofDigest ?? '') && integer(s.windowStartedAt) && s.windowStartedAt >= s.startedAt,
      'capacity-invalid-recovery-window');
    requireCapacity((s.scheduleStartedAt === null || integer(s.scheduleStartedAt)) && s.scheduleSamples && typeof s.scheduleSamples === 'object', 'capacity-invalid-schedule-checkpoint');
    for (const [id, sample] of Object.entries(s.scheduleSamples)) requireCapacity(sample.id === id && s.operations[id] &&
      Object.keys(sample).sort().join() === 'actualStartMs,elapsedMs,endpoint,id,outcome,plannedAtMs,queueLagMs' &&
      sample.endpoint === s.operations[id].endpoint && ['done', 'failed'].includes(sample.outcome) &&
      ['actualStartMs', 'plannedAtMs', 'elapsedMs', 'queueLagMs'].every(key => Number.isFinite(sample[key]) && sample[key] >= 0), 'capacity-invalid-schedule-sample');
    const totals = Object.fromEntries(Object.keys(s.totals).map(k => [k, 0]));
    requireCapacity(Object.keys(totals).sort().join() === ['attempts', 'measureAttempts', 'lifecycleAttempts', ...unitNames].sort().join(), 'capacity-invalid-counters');
    for (const [id, op] of Object.entries(s.operations)) {
      requireCapacity(/^[A-Za-z0-9:/_-]{1,128}$/.test(id), 'capacity-invalid-operation');
      const cached = this.appendStore && this.#validatedAppendOperations.has(op) && isCapacityAppendImmutableRow(op);
      if (!cached) {
        requireCapacity(allCapacityEndpoints.includes(op.endpoint) &&
          /^[a-f0-9]{64}$/.test(op.fingerprint) && ['measure', 'lifecycle'].includes(op.bucket) &&
          ['inflight', 'uncertain', 'done', 'rejected'].includes(op.status) && Number.isInteger(op.attempts) && op.attempts >= 1 &&
          op.attempts <= m.limits.perAction && typeof op.retryable === 'boolean', 'capacity-invalid-operation');
        requireCapacity(op.status !== 'done' || /^[a-f0-9]{64}$/.test(op.resultHash ?? ''), 'capacity-invalid-confirmation');
        if (this.appendStore && isCapacityAppendImmutableRow(op) && typeof op.fingerprint === 'string') {
          const keys = Object.keys(op).sort().join();
          if (keys === 'attempts,bucket,endpoint,fingerprint,retryable,status' ||
            keys === 'attempts,bucket,endpoint,fingerprint,resultHash,retryable,status') this.#validatedAppendOperations.add(op);
        }
      }
      // Mutable limits, unit prices, counters and every bank proof stay fresh.
      if (cached) requireCapacity(op.attempts <= m.limits.perAction, 'capacity-invalid-operation');
      totals.attempts += op.attempts; totals[op.bucket + 'Attempts'] += op.attempts;
      for (const key of unitNames) totals[key] += m.bounds[op.endpoint][key] * op.attempts;
      if (m.v === 2) for (let attempt = 1; attempt <= op.attempts; attempt++) requireCapacity(
        /^[a-f0-9]{64}$/.test(s.campaignProofs[`${id}/${attempt}`] ?? ''), 'capacity-campaign-bank-proof-required');
    }
    requireCapacity(Object.entries(totals).every(([k, v]) => integer(v) && v === s.totals[k] && v <= m.limits[k]), 'capacity-corrupt-reservations');
    requireCapacity(s.status !== 'complete' || Object.values(s.operations).every(o => o.status === 'done'), 'capacity-incomplete-checkpoint');
  }
  persist() {
    requireCapacity(!this.closed, 'capacity-bank-closed'); this.validate();
    if (!this.appendStore) { writeCapacityCheckpoint(this.file, this.state); return; }
    try { this.appendStore.write(this.state); freezeCapacityAppendRows(this.state, 'bank'); }
    catch (error) { this.close(); throw error; }
  }
  startSchedule(at) {
    this.check(); requireCapacity(integer(at), 'capacity-invalid-schedule-clock');
    if (this.state.scheduleStartedAt === null) { this.state.scheduleStartedAt = at; this.persist(); }
    return this.state.scheduleStartedAt;
  }
  recordSample(sample) { this.state.scheduleSamples[sample.id] = structuredClone(sample); this.persist(); }
  heartbeat() { this.check(); this.state.heartbeatAt = this.now(); this.persist(); }
  check() {
    requireCapacity(!this.closed, 'capacity-bank-closed');
    if (this.state.status !== 'running') throw Error('capacity-run-not-active');
    const now = this.now();
    requireCapacity(integer(now) && now >= this.state.startedAt, 'capacity-invalid-clock');
    // Work remains bounded by the original deadline. Already-financed cleanup
    // may outlive it; this permits lease/settlement bookkeeping, never new work.
    if (this.fence?.phase === 'cleanup') { this.fence.check(); return; }
    if (now - (this.state.windowStartedAt ?? this.state.startedAt) >= this.manifest.limits.durationMs) this.stop('time-budget');
    if (now - this.state.heartbeatAt >= this.manifest.limits.oversightMs) this.stop('oversight-lost');
    requireCapacity(this.state.status === 'running', 'capacity-run-stopped');
    try { this.fence?.check(); }
    catch (error) { this.stop('admission-phase-time-budget'); throw error; }
  }
  reserve({ id, endpoint, fingerprint, bucket = 'measure', retryable = true }) {
    this.check();
    requireCapacity(this.fence?.phase !== 'cleanup' || endpoint === 'operator.cleanup',
      'capacity-admission-cleanup-only');
    requireCapacity(/^[A-Za-z0-9:/_-]{1,128}$/.test(id ?? '') && allCapacityEndpoints.includes(endpoint) &&
      /^[a-f0-9]{64}$/.test(fingerprint ?? '') && typeof retryable === 'boolean' && ['measure', 'lifecycle'].includes(bucket), 'capacity-invalid-reservation');
    const existing = this.state.operations[id];
    if (existing) {
      requireCapacity(existing.fingerprint === fingerprint && existing.endpoint === endpoint && existing.bucket === bucket &&
        existing.retryable === retryable, 'capacity-operation-identity-conflict');
      if (existing.status === 'done') return { done: true, resultHash: existing.resultHash };
      requireCapacity(existing.status !== 'inflight', 'capacity-operation-in-progress');
      requireCapacity(existing.status !== 'rejected', 'capacity-operation-rejected');
      if (!retryable || existing.attempts >= this.manifest.limits.perAction) { this.stop('unsafe-or-exhausted-replay'); throw Error('capacity-replay-stopped'); }
    }
    const totals = { ...this.state.totals }; totals.attempts++; totals[bucket + 'Attempts']++;
    for (const key of unitNames) totals[key] += this.manifest.bounds[endpoint][key];
    if (Object.entries(totals).some(([k, v]) => !integer(v) || v > this.manifest.limits[k])) {
      this.stop('operation-or-cost-budget'); throw Error('capacity-budget-exhausted');
    }
    const attempt = (existing?.attempts ?? 0) + 1;
    if (this.campaign) try {
        this.fence.reserve({ id, endpoint, bucket, attempt });
        const reserved = this.campaign.reserveAttempt({ runId: this.manifest.run.id, opId: id, attempt,
          endpoint, fingerprint, units: this.manifest.bounds[endpoint] });
        this.state.campaignProofs[`${id}/${attempt}`] = reserved.proof;
      } catch (error) { this.stop('admission-or-campaign-budget'); throw error; }
    this.state.totals = totals;
    this.state.operations[id] = { endpoint, fingerprint, bucket, retryable, attempts: attempt, status: 'inflight' };
    this.persist();
    if (this.campaign) this.campaign.confirmBankAttempt({ runId: this.manifest.run.id, opId: id, attempt,
      proof: this.state.campaignProofs[`${id}/${attempt}`] });
    return { done: false, attempt };
  }
  preallocateCleanupSlots() {
    requireCapacity(!this.closed && this.manifest.v === 2 && this.campaign && this.fence,
      'capacity-cleanup-bulk-v2-required');
    this.validate();
    const plan = this.campaign.planCleanupSlots(), admission = this.fence.snapshot();
    const cleanupUnits = this.manifest.bounds['operator.cleanup'], cleanupUnitsDigest = hash(cleanupUnits);
    requireCapacity(plan.reservations.every(row => row.unitsDigest === cleanupUnitsDigest && row.costMicros === cleanupUnits.costMicros),
      'capacity-cleanup-units-conflict');
    const cleanupIds = new Set(plan.reservations.map(row => row.opId));
    requireCapacity(Object.keys(this.state.operations).filter(id => id.startsWith('cleanup/')).every(id => cleanupIds.has(id)) &&
      Object.keys(this.state.campaignProofs).filter(id => id.startsWith('cleanup/')).every(id => cleanupIds.has(id.slice(0, -2)) && id.endsWith('/1')),
    'capacity-cleanup-reservation-conflict');
    const missing = [], totals = { ...this.state.totals }; let gap = false, admissionGap = false;
    for (const row of plan.reservations) {
      const id = row.opId, op = this.state.operations[id], key = id + '/1';
      const intent = admission.requests[hash({ id, attempt: 1 })];
      if (intent) {
        requireCapacity(!admissionGap && intent.id === id && intent.attempt === 1 && intent.endpoint === 'operator.cleanup' &&
          intent.bucket === 'lifecycle' && intent.group === 'cleanup-preallocated|lifecycle|operator.cleanup',
        'capacity-cleanup-admission-conflict');
      } else admissionGap = true;
      requireCapacity(!this.campaign.state.reservations[key] || intent, 'capacity-cleanup-admission-conflict');
      if (op) {
        requireCapacity(!gap && intent && op.endpoint === 'operator.cleanup' && op.fingerprint === row.fingerprint &&
          op.bucket === 'lifecycle' && op.retryable === false && op.attempts === 1 &&
          ['inflight', 'uncertain', 'done'].includes(op.status) && this.state.campaignProofs[key] === row.proof &&
          this.campaign.state.reservations[key]?.proof === row.proof, 'capacity-cleanup-reservation-conflict');
      } else {
        gap = true;
        requireCapacity(this.state.campaignProofs[key] === undefined &&
          this.campaign.state.reservations[key]?.bankApplied !== true, 'capacity-cleanup-reservation-conflict');
        missing.push(row); totals.attempts++; totals.lifecycleAttempts++;
        for (const name of unitNames) totals[name] += this.manifest.bounds['operator.cleanup'][name];
      }
    }
    requireCapacity(plan.reservations.length === 650 &&
      Object.entries(totals).every(([key, n]) => integer(n) && n <= this.manifest.limits[key]), 'capacity-budget-exhausted');
    // STOP can reopen an entirely funded escrow, but cannot fill a partial
    // allocation or acquire a new work window. Existing charges stay put.
    requireCapacity(!missing.length || this.state.status === 'running' && this.campaign.state.status === 'open' &&
      this.fence.phase === 'preparation', 'capacity-cleanup-partial-after-stop');
    let writing = false;
    try {
      if (missing.length) {
        writing = true; this.check();
        this.fence.reserveCleanupSlots();
        this.campaign.reserveCleanupSlots();
        const operations = { ...this.state.operations }, proofs = { ...this.state.campaignProofs };
        for (const row of missing) {
          operations[row.opId] = { endpoint: row.endpoint, fingerprint: row.fingerprint,
            bucket: 'lifecycle', retryable: false, attempts: 1, status: 'inflight' };
          proofs[row.opId + '/1'] = row.proof;
        }
        this.state = { ...this.state, totals, operations, campaignProofs: proofs };
        this.persist();
      } else {
        // A complete bank may be the durable side of a lost ACK. Re-read all
        // financial rows, never fabricate a missing charge during recovery.
        requireCapacity(plan.newReservations === 0 && !admissionGap, 'capacity-cleanup-reservation-conflict');
      }
      writing = true; this.campaign.confirmCleanupSlots();
      return { reserved: 650, newlyReserved: missing.length };
    } catch (error) {
      // Any failed write may have renamed successfully. Do not let stage
      // teardown overwrite either durable side from a stale memory view.
      if (writing || this.campaign.closed) this.close();
      throw error;
    }
  }
  settle(id, status, resultHash = null) {
    requireCapacity(!this.closed && this.state.operations[id] && ['done', 'uncertain', 'rejected'].includes(status) &&
      (resultHash === null || /^[a-f0-9]{64}$/.test(resultHash)), 'capacity-invalid-settlement');
    const op = this.state.operations[id];
    requireCapacity(op.status !== 'done' || status === 'done' && op.resultHash === resultHash, 'capacity-confirmation-conflict');
    if (this.appendStore) this.state.operations[id] = { ...op, status, ...(resultHash ? { resultHash } : {}) };
    else { op.status = status; if (resultHash) op.resultHash = resultHash; }
    this.persist();
  }
  settleUnusedCleanup(next) {
    // Only the escrow's untouched, already charged suffix may be settled in
    // bulk. Real requests keep their individual durable settlement boundary.
    requireCapacity(!this.closed && integer(next) && next <= 650, 'capacity-invalid-unused-cleanup');
    this.validate();
    const updates = [];
    for (let slot = next; slot < 650; slot++) {
      const id = 'cleanup/' + slot, op = this.state.operations[id];
      const resultHash = hash({ unused: true, slot });
      requireCapacity(op && op.endpoint === 'operator.cleanup' && op.bucket === 'lifecycle' &&
        op.fingerprint === hash({ digest: this.manifest.digest, slot }) && op.attempts === 1 && op.retryable === false &&
        ['inflight', 'uncertain', 'done'].includes(op.status) &&
        (op.status === 'done' ? op.resultHash === resultHash : op.resultHash === undefined),
      'capacity-unused-cleanup-conflict');
      if (op.status !== 'done') updates.push([id, { ...op, status: 'done', resultHash }]);
    }
    if (!updates.length) return 0;
    const previous = this.state;
    this.state = { ...previous, operations: { ...previous.operations, ...Object.fromEntries(updates) } };
    try { this.persist(); }
    catch (error) {
      // The rename may already have succeeded. Require a durable reopen rather
      // than letting this process send a slot from an uncertain memory view.
      this.state = previous; this.close(); throw error;
    }
    return updates.length;
  }
  stop(reason) {
    if (!this.closed && this.state.status === 'running') {
      this.state.status = 'stopped'; this.state.stopReason = reason;
      for (const [id, op] of Object.entries(this.state.operations)) if (op.status === 'inflight') {
        if (this.appendStore) this.state.operations[id] = { ...op, status: 'uncertain' };
        else op.status = 'uncertain';
      }
      this.persist();
      if (this.campaign && !this.campaign.closed) this.campaign.stop(reason);
    }
  }
  resumeApprovedPreflight(proof) {
    verifyCapacityDigest(proof);
    const s = this.state, m = this.manifest, metric = s.operations['metrics/0'];
    requireCapacity(m.v === 1 && !this.closed && !s.preflightRecovery && proof.kind === 'capacity-precohort-recovery' &&
      proof.approval === 'call_d5f17b5d7e9d48d29ca0eff1152f4489' && proof.manifestDigest === m.digest &&
      proof.bankStateDigest === hash(s) && /^[a-f0-9]{64}$/.test(proof.guardEvidenceDigest ?? '') &&
      /^[a-f0-9]{64}$/.test(proof.snapshotDigest ?? '') && s.status === 'stopped' && s.stopReason === 'metrics-poll-failed' &&
      s.totals.attempts === 1144 && s.totals.measureAttempts === 0 && s.scheduleStartedAt === null && Object.keys(s.scheduleSamples).length === 0 &&
      Object.entries(s.operations).every(([id, op]) => op.endpoint === 'operator.install' && /^management\/prior\/[0-9]+$/.test(id) && op.status === 'done' ||
        op.endpoint === 'operator.cleanup' && /^cleanup\/[0-9]+$/.test(id) || id === 'metrics/0' && op.endpoint === 'operator.inspect') &&
      metric?.status === 'uncertain' && proof.rejectedMetric?.status === 400 && proof.rejectedMetric.requestId === 'metrics/0' &&
      /^[a-f0-9]{64}$/.test(proof.rejectedMetric.responseHash ?? ''), 'capacity-preflight-recovery-not-authorized');
    requireCapacity(Object.values(s.operations).filter(op => op.endpoint === 'operator.cleanup').length === 650,
      'capacity-preflight-original-escrow-required');
    const at = this.now(); requireCapacity(integer(at) && at >= s.heartbeatAt && integer(proof.guardCheckedAt) &&
      at >= proof.guardCheckedAt && at - proof.guardCheckedAt < m.limits.oversightMs, 'capacity-preflight-guard-stale');
    s.preflightRecovery = { approval: proof.approval, proofDigest: proof.digest, originalStopReason: s.stopReason,
      originalStartedAt: s.startedAt, originalMetricOperation: structuredClone(metric), resumedAt: at,
      snapshotDigest: proof.snapshotDigest, guardEvidenceDigest: proof.guardEvidenceDigest };
    // A definitive HTTP400 settles the original request's outcome, not a
    // successful metric observation. Its full original reservation is retained.
    metric.status = 'done'; metric.resultHash = hash({ rejectedRequest: proof.rejectedMetric, noRefund: true });
    s.windowStartedAt = at; s.heartbeatAt = at; s.status = 'running'; s.stopReason = null; this.persist();
    return { proofDigest: proof.digest, originalCountersPreserved: true, newWindowStartedAt: at };
  }
  complete() { this.check(); requireCapacity(Object.values(this.state.operations).every(o => o.status === 'done'), 'capacity-unfinished-operations'); this.state.status = 'complete'; this.persist(); }
  close() { if (!this.closed) { this.closed = true; this.release(); } }
}
