// Separate real-cloud port. The local fixture's transport remains loopback-only.
import { request as httpsRequest, Agent } from 'node:https';
import { capacityProjectId, capacityEndpoints, capacityReleasePhase } from '../functions/capacity_profile.js';
import { capacityWorkPolicy } from '../functions/capacity_work_guard.js';
import { digestCapacity, verifyCapacityDigest, validateCapacityManifest, allCapacityEndpoints,
  minimumCapacityMicros, capacityViewerId, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint, ownCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { existsSync } from 'node:fs';

export const capacityProjectNumber = '256947301604';
export const capacitySetupReserveCzk = 115;
export function liveCapacityBounds() {
  return Object.fromEntries(allCapacityEndpoints.map(endpoint => {
    const policy = capacityEndpoints.includes(endpoint) ? capacityWorkPolicy(endpoint) : null;
    // Analyze:true Query Explain can inspect the complete202-document fixture.
    // Inspection reserves250 reads before transport; cleanup pages remain50.
    const units = { reads: policy?.reads ?? (endpoint === 'operator.inspect' ? 250 : 50),
      writes: policy?.writes ?? (endpoint === 'operator.install' ? 50 : 0),
      deletes: endpoint === 'operator.cleanup' ? 50 : 0, indexReadBatches: policy?.indexReadBatches ?? 1,
      cpuMillis: policy ? 15000 : 0, gibMillis: policy ? 7500 : 0,
      egressBytes: 512 * 1024, logBytes: 32 * 1024 };
    const actualMicros = Math.ceil(1e6 * (units.reads * .000008682 + units.writes * .000026048 + units.deletes * .000002894 +
      units.indexReadBatches * .000008682 + units.cpuMillis / 1000 * .000748063 + units.gibMillis / 1000 * .000077923 +
      units.egressBytes / 2 ** 30 * 7.5 + units.logBytes / 2 ** 30 * 11.1319 + .000008905 + (endpoint.startsWith('auth.') ? .122450899 : 0)));
    return [endpoint, { ...units, costMicros: Math.max(actualMicros, minimumCapacityMicros(units, endpoint)) }];
  }));
}
export function createCapacityLiveAuthorization(manifest, { pricingDigest, inventoryDigest, boundsEvidenceDigest } = {}) {
  validateCapacityManifest(manifest);
  const ci = manifest.ci;
  check(manifest.v === 1 && !manifest.mock && manifest.projectId === capacityProjectId && manifest.projectNumber === capacityProjectNumber &&
    manifest.sessions === 100 && manifest.appId?.startsWith('1:' + capacityProjectNumber + ':web:') &&
    ci?.headSha === manifest.source && ci.status === 'completed' && ci.conclusion === 'success' && ci.mode === 'full' &&
    /^https:\/\/github\.com\/MikeyBeatz\/ShoutOut\/actions\/runs\/\d+$/.test(ci.url ?? '') &&
    hash(manifest.bounds) === hash(liveCapacityBounds()), 'capacity-live-proof-required');
  check([pricingDigest, inventoryDigest, boundsEvidenceDigest].every(value => /^[a-f0-9]{64}$/.test(value ?? '')), 'capacity-live-evidence-required');
  return digestCapacity({ v: 1, kind: 'approved-capacity-B', manifestDigest: manifest.digest, source: manifest.source,
    projectId: capacityProjectId, projectNumber: capacityProjectNumber, appId: manifest.appId,
    approval: 'call_461fe16d71564391b486d047dfbffe6d', budgetCzkGross: 1000, planningTaxReserve: .21,
    operationCzkCeiling: 420, setupTailStorageAuthCzkReserve: capacitySetupReserveCzk, reserveFraction: .30,
    pricingDigest, inventoryDigest, boundsEvidenceDigest, ci, stage: 100,
    cleanupSlots: 650, permitHigherStage: false, permitDevProduction: false });
}
export function validateCapacityLiveAuthorization(value, manifest) {
  verifyCapacityDigest(value);
  check(value.digest === createCapacityLiveAuthorization(manifest, value).digest, 'capacity-live-authorization-changed');
  check((value.operationCzkCeiling + value.setupTailStorageAuthCzkReserve) * (1 + value.planningTaxReserve) <=
    value.budgetCzkGross * (1 - value.reserveFraction), 'capacity-live-budget-does-not-fit');
  return value;
}

// Allocate before any load: STOP forbids new reservations, but cannot prevent
// already financed, narrowly scoped cleanup. No uncertain request is refunded.
export function prepareCapacityCleanupEscrow(manifest, bank, file, { slots = 650, recoverDeadOwner = false } = {}) {
  check(bank.manifest.digest === manifest.digest && slots === 650, 'capacity-cleanup-binding-required');
  const release = ownCapacityCheckpoint(file + '.lock', recoverDeadOwner);
  try {
    const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, slots, next: 0, results: [], terminal: false };
    check(state.digest === manifest.digest && state.slots === slots && Number.isInteger(state.next) && state.next >= 0 && state.next <= slots &&
      Array.isArray(state.results) && state.results.length === state.next, 'capacity-invalid-cleanup-checkpoint');
    if (manifest.v === 2) bank.preallocateCleanupSlots();
    else for (let n = 0; n < slots; n++) {
      const id = 'cleanup/' + n, existing = bank.state.operations[id];
      if (!existing) bank.reserve({ id, endpoint: 'operator.cleanup', fingerprint: hash({ digest: manifest.digest, slot: n }), bucket: 'lifecycle', retryable: false });
      else check(existing.endpoint === 'operator.cleanup' && existing.fingerprint === hash({ digest: manifest.digest, slot: n }), 'capacity-cleanup-reservation-conflict');
    }
    writeCapacityCheckpoint(file, state);
    return {
      async request(proof, run) {
        check(!state.terminal && state.next < slots && /^[a-f0-9]{64}$/.test(proof ?? '') && !state.results.some(row => row.proof === proof), 'capacity-cleanup-reconcile-or-budget-required');
        check(!bank.closed && ['inflight', 'uncertain'].includes(bank.state.operations['cleanup/' + state.next]?.status),
          'capacity-cleanup-reconcile-or-budget-required');
        const slot = state.next++;
        const row = { proof, state: 'uncertain', resultHash: null }; state.results.push(row); writeCapacityCheckpoint(file, state);
        // A lost response remains pending until inventory proves its outcome.
        const value = await run(); const resultHash = hash(value);
        bank.settle('cleanup/' + slot, 'done', resultHash);
        Object.assign(row, { state: 'done', resultHash }); writeCapacityCheckpoint(file, state);
        return value;
      },
      reconcile(proof, inventoryProof) {
        const slot = state.results.findIndex(row => row.proof === proof);
        check(slot >= 0 && state.results[slot].state === 'uncertain' && /^[a-f0-9]{64}$/.test(inventoryProof ?? ''), 'capacity-cleanup-inventory-proof-required');
        // A crash can land after bank.settle but before the escrow's own
        // checkpoint. Preserve that original charged result rather than
        // inventing a second settlement hash on recovery.
        const existing = bank.state.operations['cleanup/' + slot];
        const resultHash = existing.status === 'done' ? existing.resultHash : hash({ reconciled: true, proof, inventoryProof });
        if (existing.status !== 'done') bank.settle('cleanup/' + slot, 'done', resultHash);
        Object.assign(state.results[slot], { state: 'done', resultHash, inventoryProof }); writeCapacityCheckpoint(file, state);
      },
      inspect(proof) { const row = state.results.find(row => row.proof === proof); return row ? { ...row } : null; },
      finish() {
        check(state.results.every(row => row.state === 'done'), 'capacity-cleanup-reconcile-required');
        bank.settleUnusedCleanup(state.next);
        if (!state.terminal) {
          // A crash after the bank write leaves an idempotently replayable
          // suffix; never publish terminal before the charged bank is durable.
          writeCapacityCheckpoint(file, { ...state, terminal: true });
          state.terminal = true;
        }
      },
      remaining: () => state.terminal ? 0 : slots - state.next,
      close: release,
    };
  } catch (error) { release(); throw error; }
}

export function capacityHttpsJson(url, { body, rawBody, headers = {}, signal, agent = false, maxBytes = 512 * 1024, method = 'POST' } = {}) {
  const target = new URL(url); check(target.protocol === 'https:' && !target.username && !target.password && !target.port && !target.hash, 'capacity-https-target-required');
  const raw = rawBody ?? (body === undefined ? null : JSON.stringify(body));
  return new Promise((ok, fail) => {
    const req = httpsRequest(target, { method, signal, agent, headers: { ...headers,
      ...(raw ? { 'Content-Type': headers['Content-Type'] ?? 'application/json', 'Content-Length': Buffer.byteLength(raw) } : {}) } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400) { res.destroy(); fail(Error('capacity-redirect-denied')); return; }
      const chunks = []; let bytes = 0;
      res.on('data', chunk => { bytes += chunk.length; if (bytes > maxBytes) res.destroy(Error('capacity-response-too-large')); else chunks.push(chunk); });
      res.on('error', fail); res.on('end', () => {
        try { ok({ status: res.statusCode, data: bytes ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null, bytes, headers: res.headers }); }
        catch { fail(Error('capacity-invalid-cloud-json')); }
      });
    });
    req.setTimeout(15000, () => req.destroy(Error('capacity-http-timeout'))); req.on('error', fail); req.end(raw);
  });
}

export function createCapacityLiveAdapter(manifest, authorization, { bank, identity, network = capacityHttpsJson,
  beforeAttempt = async () => {}, onTransport = () => {}, onResult = async (_action, result) => result } = {}) {
  validateCapacityLiveAuthorization(authorization, manifest);
  check(capacityReleasePhase === 'active' && bank.manifest.digest === manifest.digest, 'capacity-live-release-off');
  const viewers = new Set(Array.from({ length: 100 }, (_, i) => capacityViewerId(manifest, i)));
  const agent = new Agent({ keepAlive: true, maxSockets: 100 });
  const active = new Set(), metrics = { requests: 0, requestBytes: 0, responseBytes: 0, wireReadsReserved: 0, wireWrites: 0, attempts: [] };
  let closed = false;
  return {
    async invoke({ id, endpoint, data, viewer, retryable = true, bucket = 'measure' }, signal) {
      check(!closed && viewers.has(viewer) && capacityEndpoints.includes(endpoint) && data?.expectedUserId === viewer, 'capacity-live-request-binding');
      const fingerprint = hash({ endpoint, data, viewer });
      for (;;) {
        check(!closed && !signal?.aborted, 'capacity-request-stopped');
        // Ownership intent and oversight precede even identity/transport work.
        await beforeAttempt({ id, endpoint, data, viewer, retryable, bucket });
        const tokens = await identity.get(viewer, { signal });
        check(tokens.uid === viewer && tokens.projectId === capacityProjectId && tokens.appId === manifest.appId && tokens.expiresAt > Date.now() + 1000, 'capacity-live-identity-mismatch');
        const reservation = bank.reserve({ id, endpoint, fingerprint, retryable, bucket });
        if (reservation.done) return { replayed: true, resultHash: reservation.resultHash };
        const controller = new AbortController(); active.add(controller);
        const abort = () => controller.abort(); signal?.addEventListener('abort', abort); if (signal?.aborted) abort();
        let sample, started;
        try {
          const body = { data }; metrics.requests++; metrics.requestBytes += Buffer.byteLength(JSON.stringify(body));
          started = performance.now();
          sample = { id, endpoint, startedAt: Date.now(), elapsedMs: null, status: null, outcome: 'unknown', responseBytes: null };
          metrics.attempts.push(sample);
          const response = await network(`https://europe-west3-${capacityProjectId}.cloudfunctions.net/${endpoint}`, {
            body, signal: controller.signal, agent, headers: { Authorization: 'Bearer ' + tokens.idToken, 'X-Firebase-AppCheck': tokens.appCheckToken } });
          sample.elapsedMs = performance.now() - started; sample.completedAt = Date.now(); sample.status = response.status;
          sample.outcome = response.status === 200 && !response.data?.error ? 'response' : 'rejected-response'; sample.responseBytes = response.bytes;
          onTransport({ id, endpoint, completedAt: sample.completedAt, status: response.status });
          metrics.responseBytes += response.bytes;
          check(response.headers['x-capacity-source'] === manifest.source && response.headers['x-capacity-project'] === capacityProjectId &&
            response.headers['x-capacity-app'] === manifest.appId, 'capacity-live-target-proof-mismatch');
          const reads = Number(response.headers['x-capacity-work-wirereadunits']), writes = Number(response.headers['x-capacity-work-wirewrites']);
          check(Number.isSafeInteger(reads) && reads >= 0 && reads <= manifest.bounds[endpoint].reads &&
            Number.isSafeInteger(writes) && writes >= 0 && writes <= manifest.bounds[endpoint].writes, 'capacity-live-work-proof-mismatch');
          metrics.wireReadsReserved += reads; metrics.wireWrites += writes;
          if (response.status !== 200 || response.data?.error) { bank.settle(id, 'rejected'); throw Error('capacity-live-callable-rejected'); }
          check(Object.hasOwn(response.data ?? {}, 'result'), 'capacity-invalid-callable-response');
          const result = await onResult({ id, endpoint, data, viewer, retryable, bucket }, response.data.result, signal);
          bank.settle(id, 'done', hash(result)); return { result, responseBytes: response.bytes };
        } catch (error) {
          if (sample?.elapsedMs === null) {
            sample.elapsedMs = Math.max(0, performance.now() - started); sample.completedAt = Date.now(); sample.outcome = 'transport-or-parse-failed';
            onTransport({ id, endpoint, completedAt: sample.completedAt, status: null });
          }
          if (bank.state.operations[id].status === 'done') throw error;
          if (bank.state.operations[id].status === 'rejected') throw error;
          bank.settle(id, 'uncertain');
          if (/proof-mismatch/.test(error.message)) { bank.stop('target-or-work-proof-mismatch'); throw error; }
          if (error.message.startsWith('capacity-workflow-')) { bank.stop('workflow-contract'); throw error; }
          if (!retryable || signal?.aborted || closed) { bank.stop('unsafe-or-manual-stop'); throw Error('capacity-live-request-stopped'); }
        } finally { signal?.removeEventListener('abort', abort); active.delete(controller); }
      }
    },
    close() { closed = true; for (const controller of active) controller.abort(); agent.destroy(); },
    metrics: () => ({ ...metrics, attempts: metrics.attempts.map(row => ({ ...row })) }),
  };
}
