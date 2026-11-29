// Test instrumentation only; never imported by a deployed Function.
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

export function capacityMeter(raw) {
  const empty = () => ({ readCalls: 0, readUnits: 0, emptyQueries: 0, documentJsonBytes: 0,
    sourceReads: 0, archiveReads: 0, signalReads: 0, attempts: 0, commits: 0, failedTransactions: 0,
    attemptedWrites: 0, committedWrites: 0, maxTransactionWrites: 0 });
  let stats = empty();
  const paths = new Set(), originals = new WeakMap(), wrappers = new WeakMap();
  const unwrap = value => originals.get(value) ?? value;
  const note = value => {
    stats.readCalls++;
    const docs = Array.isArray(value) ? value : value.docs ?? [value];
    stats.readUnits += Math.max(1, docs.length);
    if (!docs.length) stats.emptyQueries++;
    for (const doc of docs) {
      const path = doc.ref?.path ?? '';
      if (/^shouts\//.test(path)) stats.sourceReads++;
      if (/^contentLifecycleArchive\//.test(path)) stats.archiveReads++;
      if (path.includes('/publicationHeads/')) stats.signalReads++;
      stats.documentJsonBytes += Buffer.byteLength(JSON.stringify(doc.data?.() ?? null));
    }
    return value;
  };
  const mutation = ref => { stats.attemptedWrites++; paths.add(unwrap(ref).path); };
  const wrap = target => {
    if (wrappers.has(target)) return wrappers.get(target);
    const proxy = new Proxy(target, { get(real, key) {
      if (key === 'get') return async (...args) => note(await real.get(...args.map(unwrap)));
      if (['doc', 'collection', 'where', 'orderBy', 'limit', 'startAfter', 'startAt', 'select'].includes(key)) {
        return (...args) => wrap(real[key](...args.map(unwrap)));
      }
      if (['set', 'create', 'update', 'delete'].includes(key)) return async (...args) => {
        mutation(real); const result = await real[key](...args); stats.committedWrites++; return result;
      };
      return typeof real[key] === 'function' ? real[key].bind(real) : real[key];
    } });
    originals.set(proxy, target); wrappers.set(target, proxy); return proxy;
  };
  const db = new Proxy(raw, { get(real, key) {
    if (['doc', 'collection', 'collectionGroup'].includes(key)) return (...args) => wrap(real[key](...args));
    if (key === 'getAll') return async (...args) => note(await real.getAll(...args.map(unwrap)));
    if (key === 'runTransaction') return async (operation, ...options) => {
      let committed = 0;
      try {
        const result = await real.runTransaction(async tx => {
          stats.attempts++; let writes = 0;
          const observed = new Proxy(tx, { get(transaction, method) {
            if (['get', 'getAll'].includes(method)) return async (...args) => note(await transaction[method](...args.map(unwrap)));
            if (['set', 'create', 'update', 'delete'].includes(method)) return (...args) => {
              mutation(args[0]); writes++; transaction[method](unwrap(args[0]), ...args.slice(1)); return observed;
            };
            return typeof transaction[method] === 'function' ? transaction[method].bind(transaction) : transaction[method];
          } });
          const value = await operation(observed); committed = writes; return value;
        }, ...options);
        stats.commits++; stats.committedWrites += committed;
        stats.maxTransactionWrites = Math.max(stats.maxTransactionWrites, committed); return result;
      } catch (error) { stats.failedTransactions++; throw error; }
    };
    return typeof real[key] === 'function' ? real[key].bind(real) : real[key];
  } });
  return { db, paths, reset() { stats = empty(); }, snapshot() {
    return { ...stats, retries: Math.max(0, stats.attempts - stats.commits - stats.failedTransactions) };
  } };
}

export const jsonBytes = value => Buffer.byteLength(JSON.stringify(value ?? null));
export function percentiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = p => sorted.length ? Math.round(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] * 100) / 100 : null;
  return { samples: sorted.length, p50: at(.5), p95: at(.95), p99: at(.99), max: at(1) };
}
export async function measureActions(meter, label, operations, { requestBytes = 0 } = {}) {
  meter.reset(); const latencies = [], errors = {}, started = performance.now();
  const results = await Promise.allSettled(operations.map(async run => {
    const start = performance.now();
    try { return await run(); } finally { latencies.push(performance.now() - start); }
  }));
  let responseBytes = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') responseBytes += jsonBytes(r.value);
    else { const code = String(r.reason?.code ?? 'unclassified'); errors[code] = (errors[code] ?? 0) + 1; }
  }
  return { label, offered: operations.length, completed: results.filter(r => r.status === 'fulfilled').length,
    errors, ...meter.snapshot(), requestJsonBytes: requestBytes, responseJsonBytes: responseBytes,
    elapsedMillisLocal: Math.round(performance.now() - started), latencyMillisLocal: percentiles(latencies), results };
}
