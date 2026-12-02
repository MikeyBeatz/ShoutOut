// Emulator diagnostics only. Artifact construction rejects *_lab.js imports.
import { performance } from 'node:perf_hooks';
import { setImmediate } from 'node:timers';
import { capacityMeter, percentiles } from '../tools/capacity_metrics.mjs';
import { createCapacityWorkGuard, installCapacityRpcMeter } from './capacity_work_guard.js';
import { createArchiveIdentityRuntime, observeArchiveIdentity } from './archive_identity.js';
import { createShoutOperation } from './create_shout.js';
import { operationTestKey } from './test_helpers.js';

export function requireSeedEmulator(raw) {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' || raw?.projectId !== 'shoutout-rules-test')
    throw Error('capacity-seed-emulator-only');
}

export function observeSeedRpc(raw, { injectLostCommitResponse = false } = {}) {
  requireSeedEmulator(raw);
  const pool = raw._clientPool, original = pool?.run;
  if (typeof original !== 'function') throw Error('capacity-seed-sdk-shape');
  const rows = [], privateRollbacks = []; let injectedResponses = 0;
  // Installed AFTER the real guard: a synchronous guard refusal is visible,
  // but streams/promises are returned untouched, without consuming responses.
  pool.run = function(tag, grpc, callback) {
    return original.call(this, tag, grpc, client => callback(new Proxy(client, { get(real, method) {
      const field = real[method]; if (typeof field !== 'function') return field;
      return (request, ...args) => {
        const row = { method: String(method), invoked: false,
          documents: Array.isArray(request.documents) ? request.documents.length : 0,
          writes: Array.isArray(request.writes) ? request.writes.length : 0, blockedByDeadline: false };
        rows.push(row);
        try {
          const result = field.call(real, request, ...args); row.invoked = true;
          if (injectLostCommitResponse && method === 'commit' && request.writes?.some(write =>
            /\/documents\/shouts\/[^/]+$/.test(write.update?.name ?? ''))) {
            injectLostCommitResponse = false;
            return result.then(() => {
              injectedResponses++;
              const error = Error('capacity-seed-synthetic-lost-commit-response'); error.code = 9; throw error;
            });
          }
          return result;
        }
        catch (error) {
          row.blockedByDeadline = error?.message === 'capacity-wire-deadline';
          if (method === 'rollback' && row.blockedByDeadline) privateRollbacks.push(request);
          throw error;
        }
      };
    } })));
  };
  return {
    snapshot: () => ({ attempts: rows.length, invoked: rows.filter(r => r.invoked).length,
      documentNamesRequested: rows.filter(r => r.invoked).reduce((n, r) => n + r.documents, 0),
      commitWriteAttempts: rows.filter(r => r.invoked).reduce((n, r) => n + r.writes, 0),
      methods: Object.fromEntries([...new Set(rows.map(r => r.method))].map(method => [method, rows.filter(r => r.method === method && r.invoked).length])),
      blockedByDeadline: rows.filter(r => r.blockedByDeadline).length,
      blockedRollbacks: rows.filter(r => r.method === 'rollback' && r.blockedByDeadline).length,
      syntheticLostCommitResponses: injectedResponses }),
    reset() { rows.length = 0; injectedResponses = 0; },
    async releaseBlockedTransactions(unmetered) {
      requireSeedEmulator(unmetered);
      // Private transaction IDs never enter the report. Release the isolated
      // probe's locks using an independent emulator client, not a live bypass.
      for (const request of privateRollbacks.splice(0)) {
        if (request.database !== 'projects/shoutout-rules-test/databases/(default)' || !request.transaction)
          throw Error('capacity-seed-rollback-scope');
        await unmetered.request('rollback', request, 'capacity-seed-emulator-disposal');
      }
    },
    restore() { pool.run = original; },
  };
}

export async function measureSeedCase(f, sdk, { mode, concurrency, primed, injectLostCommitResponse = false }) {
  requireSeedEmulator(sdk);
  if (!['raw-writer', 'guard-only', 'guard-ledger'].includes(mode) || ![1, 4, 8].includes(concurrency) || typeof primed !== 'boolean')
    throw Error('capacity-seed-case');
  const guarded = mode !== 'raw-writer'; if (guarded) installCapacityRpcMeter(sdk);
  const rpc = observeSeedRpc(sdk, { injectLostCommitResponse }), workMetrics = [], core = [], elapsed = [], phases = [], paths = new Set();
  const replayCore = [], replayWork = [];
  const inputs = f.actors.slice(0, concurrency).map((uid, i) => ({ uid,
    request: f.request(uid, { title: 'Synthetic seed diagnosis', text: 'Synthetic emulator content', categories: ['Dotaz'],
      durationMinutes: 1440, location: f.point, idempotencyKey: operationTestKey(`seed-${mode}-${i}-${f.generation}`, f.clock()) }) }));
  if (primed) {
    if (guarded) { const warm = createCapacityWorkGuard(sdk, 'createShout', { allowEmulator: true });
      await warm.run(() => warm.db.doc('capacityControl/current').get()); }
    else await sdk.doc('capacityControl/current').get();
  }
  rpc.reset();
  const invoke = async ({ uid, request }, measured) => {
      const admission = { source: 'a'.repeat(40), snapshot: null };
      const work = guarded ? createCapacityWorkGuard(sdk, 'createShout', {
        allowEmulator: true, datasetLimits: mode === 'guard-ledger', controlAdmission: admission,
      }) : null;
      const meter = capacityMeter(work?.db ?? sdk), phase = { controlMs: null, identityMs: null, writerMs: null, failedAt: null };
      const start = performance.now();
      const step = async (name, fn) => { const at = performance.now(); try { return await fn(); }
        catch (error) { phase.failedAt = name; throw error; } finally { phase[name + 'Ms'] = Math.round((performance.now() - at) * 100) / 100; } };
      try {
        const run = async () => {
          admission.snapshot = await step('control', () => meter.db.doc('capacityControl/current').get());
          const identity = createArchiveIdentityRuntime(meter.db, { enabled: true, key: f.key, clock: f.clock });
          const proof = await step('identity', () => observeArchiveIdentity(request, identity, f.auth));
          const runtime = f.runtime({ userId: uid, accountKey: proof.accountKey }, meter.db, identity);
          return step('writer', () => createShoutOperation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter }));
        };
        return await (work ? work.run(run) : run());
      } finally {
        if (measured) { elapsed.push(performance.now() - start); phases.push(phase); core.push(meter.snapshot()); }
        else replayCore.push(meter.snapshot());
        for (const path of meter.paths) paths.add(path);
        if (work) { (measured ? workMetrics : replayWork).push(work.metrics()); for (const path of work.paths) paths.add(path); }
      }
  };
  const verify = async () => f.raw.runTransaction(async tx => {
    const sourceRefs = [...paths].filter(path => /^shouts\/[^/]+$/.test(path)).map(path => f.raw.doc(path));
    const docs = await tx.getAll(f.raw.doc('capacityWorkload/current'), ...sourceRefs);
    const sources = docs.slice(1).filter(doc => doc.exists), byAuthor = new Map();
    for (const doc of sources) {
      const source = doc.data();
      if (!inputs.some(input => input.uid === source.authorId) || byAuthor.has(source.authorId) ||
          source.title !== 'Synthetic seed diagnosis' || source.text !== 'Synthetic emulator content') throw Error('capacity-seed-source-verification');
      byAuthor.set(source.authorId, doc.id);
      const archive = await tx.get(f.raw.doc('contentLifecycleArchive/' + source.contentArchiveKey));
      const thread = await tx.get(f.raw.doc('contentLifecycleThreads/' + doc.id));
      const card = await tx.get(f.raw.doc(`feedIndexGenerations/${f.generation}/publicStates/${doc.id}`));
      if (!archive.exists || archive.get('sourcePath') !== doc.ref.path || archive.get('contentHash') !== source.contentHash ||
          !thread.exists || !card.exists) throw Error('capacity-seed-atomic-verification');
    }
    if (docs[0].get('published') !== (mode === 'guard-ledger' ? 1 + sources.length : 1)) throw Error('capacity-seed-ledger-verification');
    return { committed: sources.length, byAuthor, ledgerPublished: docs[0].get('published') };
  }, { readOnly: true });
  const started = performance.now();
  try {
    const results = await Promise.allSettled(inputs.map(input => invoke(input, true)));
    // Let best-effort SDK rollback callbacks reach the observed GAPIC client.
    await new Promise(ok => setImmediate(ok));
    const errors = {};
    for (const result of results) if (result.status === 'rejected') {
      const code = typeof result.reason?.code === 'number' ? String(result.reason.code) :
        ['aborted', 'deadline-exceeded', 'resource-exhausted', 'failed-precondition'].includes(result.reason?.code) ? result.reason.code : 'unclassified';
      errors[code] = (errors[code] ?? 0) + 1;
    }
    const sum = (rows, key) => rows.reduce((n, row) => n + (row[key] ?? 0), 0);
    const measured = { mode, concurrency, sdk: primed ? 'primed' : 'fresh', offered: concurrency,
      completed: results.filter(r => r.status === 'fulfilled').length, errors,
      elapsedMillisLocal: Math.round(performance.now() - started), latencyMillisLocal: percentiles(elapsed), phases,
      logicalCoreSdk: Object.fromEntries(['readUnits', 'attempts', 'commits', 'committedWrites', 'retries', 'failedTransactions'].map(key => [key, sum(core, key)])),
      guard: guarded ? Object.fromEntries(['transactionAttempts', 'wireReadUnits', 'wireWrites', 'wireRequests'].map(key => [key, sum(workMetrics, key)])) : null,
      gapic: rpc.snapshot() };
    // Strongly consistent, unmetered verification is OUTSIDE the measured
    // operation. A rejected RPC can still have committed, so response counts
    // must not stand in for source/ledger truth or authorize a new action.
    await rpc.releaseBlockedTransactions(f.raw);
    const before = await verify(); rpc.reset(); let replays = 0;
    for (const [i, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        if (before.byAuthor.get(inputs[i].uid) !== result.value.shoutId) throw Error('capacity-seed-response-verification');
      } else if (before.byAuthor.has(inputs[i].uid)) {
        const replay = await invoke(inputs[i], false);
        if (replay.shoutId !== before.byAuthor.get(inputs[i].uid)) throw Error('capacity-seed-replay-verification');
        replays++;
      }
    }
    await new Promise(ok => setImmediate(ok)); await rpc.releaseBlockedTransactions(f.raw);
    const after = await verify();
    if (after.committed < measured.completed || after.committed > concurrency) throw Error('capacity-seed-count-verification');
    return { ...measured, verification: { committedSources: after.committed,
      committedWithoutSuccessfulResponse: after.committed - measured.completed,
      lateCommitsDuringVerification: after.committed - before.committed, ledgerPublished: after.ledgerPublished,
      uniqueSourcePerActor: true, sourceArchiveThreadCardCoherent: true, idempotentReplays: replays,
      replayGapic: rpc.snapshot(), replayLogicalSdk: Object.fromEntries(['readUnits', 'committedWrites', 'attempts'].map(key => [key, sum(replayCore, key)])),
      replayGuard: Object.fromEntries(['wireReadUnits', 'wireWrites', 'wireRequests'].map(key => [key, sum(replayWork, key)])),
      replayAndVerificationExcludedFromMeasurement: true } };
  } finally {
    for (const path of paths) f.meter.paths.add(path);
    await rpc.releaseBlockedTransactions(f.raw); rpc.restore();
  }
}
