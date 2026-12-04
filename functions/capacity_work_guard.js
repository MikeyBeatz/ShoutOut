// Financial work envelope for the isolated, synthetic project only.
// It is not a new product quota and is never enabled in DEV/production.
import { getFirestore } from 'firebase-admin/firestore';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';
import { HttpsError } from 'firebase-functions/v2/https';
import { capacityConfiguration, capacityProjectId, capacityEndpoints } from './capacity_profile.js';
import { capacityLive100RequestHeader, prepareCapacityLive100Admission, reserveCapacityLive100Slot,
  checkCapacityLive100Deadline } from './capacity_run_admission.js';

// Read APIs may atomically reserve their existing per-account rate credit.
const rpcScope = new AsyncLocalStorage(), instrumented = new WeakSet();
// The lockfile pins Firestore9.4.0. Its veneer retries streams/transactions;
// observe each GAPIC invocation as well, and disable hidden GAX retries there.
// This private hook is deliberately confined to the synthetic project. A
// changed SDK shape fails closed; the emulator test exercises the real SDK.
export function installCapacityRpcMeter(raw) {
  if (instrumented.has(raw)) return;
  if (raw.projectId !== capacityProjectId && !(raw.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080')) throw Error('capacity-rpc-project-required');
  const pool = raw._clientPool;
  if (!pool || typeof pool.run !== 'function') throw Error('capacity-rpc-sdk-shape-changed');
  const original = pool.run;
  pool.run = function(tag, grpc, callback) {
    const meter = rpcScope.getStore();
    if (!meter) throw Error('capacity-rpc-outside-request');
    return original.call(this, tag, grpc, client => callback(new Proxy(client, { get(real, method) {
      const field = real[method];
      if (typeof field !== 'function') return field;
      return (request, options, ...args) => {
        const remaining = meter(String(method), request);
        return field.call(real, request, { ...options, retry: null, timeout: Math.min(3000, remaining) }, ...args);
      };
    } })));
  };
  // SDK rollback() deliberately does not await request(). Track that promise
  // at its synchronous entry, so the callable drains its own cleanup before
  // emitting final work counters. No extra RPC or retry is introduced here.
  if (typeof raw.request === 'function') {
    const request = raw.request;
    raw.request = function(method, payload, ...args) {
      const meter = rpcScope.getStore();
      if (!meter) throw Error('capacity-rpc-outside-request');
      const result = request.call(this, method, payload, ...args);
      return meter.observe(method, payload, result);
    };
  }
  instrumented.add(raw);
}
export function capacityWorkPolicy(endpoint) {
  if (!capacityEndpoints.includes(endpoint)) throw Error('capacity-work-endpoint-required');
  return Object.freeze({ reads: endpoint === 'getReadStatePage' ? 500 : 2000,
    writes: ['getFeedPage', 'getReadStatePage'].includes(endpoint) ? 10 : 450,
    indexReadBatches: endpoint === 'getReadStatePage' ? 5 : 2, transactionMaxAttempts: 5 });
}
const fail = () => { throw new HttpsError('resource-exhausted', 'Capacity work envelope exhausted.', { reason: 'capacity-work-budget' }); };

export function createCapacityWorkGuard(raw, endpoint, { allowEmulator = false, datasetLimits = false, controlAdmission = null, monotonic = () => performance.now() } = {}) {
  if (raw?.projectId !== capacityProjectId && !(allowEmulator && raw?.projectId === 'shoutout-rules-test' &&
      process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080')) throw Error('capacity-work-exact-project-required');
  const policy = capacityWorkPolicy(endpoint), original = new WeakMap(), metadata = new WeakMap();
  const started = monotonic(), deadline = started + 12000, cleanupDeadline = started + 15000;
  const ownedTransactions = new Set(), pendingRollbacks = new Set();
  const database = `projects/${raw.projectId}/databases/(default)`;
  const tokenKey = token => (Buffer.isBuffer(token) || token instanceof Uint8Array) && token.length
    ? Buffer.from(token).toString('base64') : null;
  const metrics = { reservedReadUnits: 0, observedReadUnits: 0, indexReadBatches: 0,
    attemptedWrites: 0, transactionAttempts: 0, queryCalls: 0,
    wireReadUnits: 0, wireWrites: 0, wireIndexReadBatches: 0, wireRequests: 0 };
  const paths = new Set();
  const unwrap = value => original.get(value) ?? value;
  function charge(reads, batches = 0) {
    if (metrics.reservedReadUnits + reads > policy.reads || metrics.indexReadBatches + batches > policy.indexReadBatches) fail();
    metrics.reservedReadUnits += reads; metrics.indexReadBatches += batches;
  }
  function note(value) {
    metrics.observedReadUnits += Array.isArray(value) ? value.length : value?.docs ? Math.max(1, value.docs.length) : 1;
    const snapshot = item => new Proxy(item, { get(real, key) {
      if (key === 'ref') return real.ref ? wrap(real.ref, { kind: 'doc', path: real.ref.path, limit: null }) : undefined;
      if (key === 'docs') return real.docs?.map(snapshot);
      if (key === 'query') throw Error('capacity-snapshot-query-refused');
      if (key === 'forEach' && real.docs) return fn => real.docs.forEach(item => fn(snapshot(item)));
      const field = Reflect.get(real, key, real); return typeof field === 'function' ? field.bind(real) : field;
    } });
    return Array.isArray(value) ? value.map(snapshot) : snapshot(value);
  }
  function queryCost(meta) {
    // The existing spatial directory intentionally has no LIMIT. This one
    // isolated fixture has <=202 published sources, hence <=202 distinct cells.
    if (meta?.kind === 'query' && /^feedIndexGenerations\/[^/]+\/cells$/.test(meta.path) && meta.limit == null) return [202, 1];
    if (!meta || meta.kind !== 'query' || !Number.isSafeInteger(meta.limit) || meta.limit < 1) throw Error('capacity-unbounded-query-refused');
    const path = meta.path;
    // Audited shapes of the eight endpoints. Block lists have one range field
    // (document ID) and no billed index-entry reads. The other shapes use a
    // fresh, owned dataset: <=202 public states, <=32 fresh markers per UID,
    // <=1 report membership. Their scan ceiling is below1000 scalar entries.
    if (/^users\/[^/]+\/(?:blocked|following)$/.test(path) && meta.limit <= 200) return [meta.limit, 0];
    if (/^users\/[^/]+\/readBuckets$/.test(path) && meta.limit <= 32) return [meta.limit, 1];
    if (/^feedIndexGenerations\/[^/]+\/publicStates$/.test(path) && meta.limit <= 50) return [meta.limit, 1];
    if (/^moderationCases\/[^/]+\/members$/.test(path) && meta.limit <= 51) return [meta.limit, 1];
    throw Error('capacity-query-shape-refused');
  }
  function beforeGet(ref) {
    const meta = metadata.get(ref);
    if (meta?.kind === 'doc' || unwrap(ref)?.path && !unwrap(ref)?._queryOptions) charge(1);
    else { const [reads, entries] = queryCost(meta); charge(reads, entries); metrics.queryCalls++; }
  }
  function write() { if (metrics.attemptedWrites >= policy.writes) fail(); metrics.attemptedWrites++; }
  const chains = new Set(['where', 'orderBy', 'limit', 'startAfter', 'startAt', 'endAt', 'endBefore', 'select', 'withConverter']);
  function wrap(target, meta) {
    const proxy = new Proxy(target, { get(real, key) {
      if (key === 'get') return async (...args) => { beforeGet(proxy); return note(await real.get(...args.map(unwrap))); };
      if (key === 'doc' || key === 'collection') return (...args) => {
        const next = real[key](...args.map(unwrap)); return wrap(next, { kind: key === 'doc' ? 'doc' : 'query', path: next.path, limit: null });
      };
      if (chains.has(key)) return (...args) => wrap(real[key](...args.map(unwrap)),
        { ...meta, ...(key === 'limit' ? { limit: args[0] } : {}) });
      if (key === 'offset' || key === 'limitToLast' || key === 'count' || key === 'stream' || key === 'onSnapshot') {
        return () => { throw Error('capacity-unobserved-query-refused'); };
      }
      if (['set', 'create', 'update', 'delete'].includes(key)) return async (...args) => {
        if (controlAdmission) throw Error('capacity-direct-write-refused');
        write(); return real[key](...args.map(unwrap));
      };
      if (key === 'firestore') return db;
      if (key === 'parent' && real.parent) return wrap(real.parent, { kind: meta.kind === 'doc' ? 'query' : 'doc', path: real.parent.path, limit: null });
      const value = Reflect.get(real, key, real); return typeof value === 'function' ? value.bind(real) : value;
    } });
    original.set(proxy, target); metadata.set(proxy, meta); return proxy;
  }
  const db = new Proxy(raw, { get(real, key) {
    if (key === 'doc' || key === 'collection') return (...args) => {
      const ref = real[key](...args); return wrap(ref, { kind: key === 'doc' ? 'doc' : 'query', path: ref.path, limit: null });
    };
    if (key === 'getAll') return async (...args) => { args.filter(ref => unwrap(ref)?.path).forEach(beforeGet); return note(await real.getAll(...args.map(unwrap))); };
    if (key === 'runTransaction') return async (operation, options = {}) => {
      const bounded = options.readOnly ? options : { ...options, maxAttempts: Math.min(options.maxAttempts ?? 5, policy.transactionMaxAttempts) };
      return real.runTransaction(async tx => {
        try {
        metrics.transactionAttempts++;
        if (controlAdmission) {
          charge(1); const control = await tx.get(raw.doc('capacityControl/current')); metrics.observedReadUnits++;
          if (control.get('v') !== 1 || control.get('mode') !== 'active' || control.get('source') !== controlAdmission.source ||
            !control.updateTime?.isEqual(controlAdmission.snapshot?.updateTime)) throw new HttpsError('failed-precondition', 'Capacity experiment paused.');
          if (controlAdmission.live) {
            const live = controlAdmission.live;
            checkCapacityLive100Deadline(live.run, live.clock);
            charge(1); const run = await tx.get(raw.doc(live.path)); metrics.observedReadUnits++;
            if (!run.exists || !run.updateTime?.isEqual(live.snapshot.updateTime))
              throw new HttpsError('failed-precondition', 'Capacity run changed.');
          }
        }
        const field = { createShout: 'published', createComment: 'comments', createContentReport: 'reports' }[endpoint];
        let ledger, additions = 0;
        if (datasetLimits && field && !options.readOnly) {
          charge(1); ledger = await tx.get(raw.doc('capacityWorkload/current')); metrics.observedReadUnits++;
          if (ledger.get('v') !== 1 || !Number.isSafeInteger(ledger.get(field)) || ledger.get(field) < 0) throw Error('capacity-dataset-ledger-required');
        }
        const observed = new Proxy(tx, { get(transaction, method) {
          if (method === 'get') return async (ref, ...args) => { beforeGet(ref); return note(await transaction.get(unwrap(ref), ...args)); };
          if (method === 'getAll') return async (...args) => { args.filter(ref => unwrap(ref)?.path).forEach(beforeGet); return note(await transaction.getAll(...args.map(unwrap))); };
          if (['set', 'create', 'update', 'delete'].includes(method)) return (...args) => {
            if (datasetLimits && method === 'create' &&
              (field === 'published' && /^shouts\/[^/]+$/.test(unwrap(args[0]).path) ||
                field === 'comments' && /^shouts\/[^/]+\/comments\/[^/]+$/.test(unwrap(args[0]).path) ||
                field === 'reports' && /^(?:reports|commentReports|privateReplyReports)\/[^/]+$/.test(unwrap(args[0]).path))) additions++;
            write(); transaction[method](...args.map(unwrap)); return observed;
          };
          const value = transaction[method]; return typeof value === 'function' ? value.bind(transaction) : value;
        } });
        const value = await operation(observed);
        if (additions) {
          const next = ledger.get(field) + additions;
          if (next > ({ published: 202, comments: 10, reports: 1 })[field]) fail();
          write(); tx.update(raw.doc('capacityWorkload/current'), { [field]: next });
        }
        return value;
        } finally {
          // Pinned SDK9.4.0 starts transactions lazily through the first read.
          // Capture only the token of the actual read/write attempt handed to
          // this callback, including admission errors. Never learn ownership
          // from a caller-supplied rollback request or a different ALS scope.
          if (!options.readOnly && tx._transactionIdPromise) {
            try {
              const key = tokenKey(await tx._transactionIdPromise);
              if (key) ownedTransactions.add(key);
            } catch { /* An initial read failure minted no usable token. */ }
          }
        }
      }, bounded);
    };
    if (['batch', 'bulkWriter', 'recursiveDelete', 'collectionGroup', 'listCollections'].includes(key)) return () => { throw Error('capacity-unobserved-rpc-refused'); };
    const value = Reflect.get(real, key, real); return typeof value === 'function' ? value.bind(real) : value;
  } });
  const wire = (method, request) => {
    const cleanup = method === 'rollback';
    if (!cleanup && controlAdmission?.live) checkCapacityLive100Deadline(controlAdmission.live.run, controlAdmission.live.clock);
    const remaining = Math.floor((cleanup ? cleanupDeadline : deadline) - monotonic());
    if (remaining <= 0) { const error = Error('capacity-wire-deadline'); error.code = 9; throw error; }
    if (cleanup) {
      const key = tokenKey(request.transaction);
      if (request.database !== database || !key || !ownedTransactions.has(key)) throw Error('capacity-rollback-ownership-required');
      // One attempt per owned token, including an unknown/failed response.
      // Never restore permission or charge a second rollback after failure.
      ownedTransactions.delete(key);
    }
    let reads = 0, writes = 0, batches = 0;
    if (method === 'batchGetDocuments') {
      if (!Array.isArray(request.documents) || !request.documents.length) throw Error('capacity-rpc-document-shape');
      reads = request.documents.length;
    } else if (method === 'runQuery') {
      const query = request.structuredQuery;
      if (query?.from?.length !== 1 || query.from[0].allDescendants || !request.parent?.includes('/documents')) throw Error('capacity-rpc-query-shape');
      const parent = request.parent.split('/documents')[1].replace(/^\//, '');
      [reads, batches] = queryCost({ kind: 'query', path: [parent, query.from[0].collectionId].filter(Boolean).join('/'), limit: query.limit == null ? null : Number(query.limit?.value ?? query.limit) });
    } else if (method === 'commit') {
      writes = request.writes?.length ?? 0;
      for (const write of request.writes ?? []) {
        const name = write.update?.name ?? write.delete ?? write.transform?.document;
        if (typeof name === 'string') paths.add(name.split('/documents/')[1]);
      }
    }
    else if (!['beginTransaction', 'rollback'].includes(method)) throw Error('capacity-rpc-method-refused');
    if (metrics.wireReadUnits + reads > policy.reads || metrics.wireWrites + writes > policy.writes || metrics.wireIndexReadBatches + batches > policy.indexReadBatches) fail();
    metrics.wireReadUnits += reads; metrics.wireWrites += writes;
    metrics.wireIndexReadBatches += batches; metrics.wireRequests++;
    return remaining;
  };
  wire.observe = (method, request, result) => {
    if (method === 'commit') return result.then(value => {
      ownedTransactions.delete(tokenKey(request.transaction)); return value;
    });
    if (method === 'rollback') {
      pendingRollbacks.add(result);
      result.then(() => pendingRollbacks.delete(result), () => pendingRollbacks.delete(result));
    }
    return result;
  };
  return { db, policy, wire, paths, run: fn => rpcScope.run(wire, async () => {
    try { return await fn(); }
    finally { await Promise.allSettled([...pendingRollbacks]); }
  }), metrics: () => ({ ...metrics }) };
}

export async function guardCapacityRequest(endpoint, request, run, {
  database = getFirestore(), configuration = capacityConfiguration, env = process.env, clock = () => Date.now(),
} = {}) {
  if (!configuration.enabled) return run(database);
  if (database.projectId !== capacityProjectId || !/^[a-f0-9]{40}$/.test(env.SHOUTOUT_CAPACITY_SOURCE ?? '') ||
      !/^1:256947301604:web:[a-f0-9]{20,40}$/.test(env.SHOUTOUT_CAPACITY_APP_ID ?? '') ||
      !/^cap_[a-f0-9]{12}_$/.test(env.SHOUTOUT_CAPACITY_UID_PREFIX ?? '') ||
      env.SHOUTOUT_CAPACITY_PROJECT_NUMBER !== '256947301604' || request.app?.appId !== env.SHOUTOUT_CAPACITY_APP_ID ||
      !/^cap_[a-f0-9]{12}_(?:0|[1-9][0-9]?)$/.test(request.auth?.uid ?? '') ||
      request.auth.token?.email_verified !== true || request.auth.token.email !== request.auth.uid + '@example.invalid' ||
      request.data?.expectedUserId !== request.auth.uid ||
      !request.auth.uid.startsWith(env.SHOUTOUT_CAPACITY_UID_PREFIX)) throw new HttpsError('permission-denied', 'Capacity binding required.');
  const header = capacityLive100RequestHeader(request);
  const controlAdmission = { source: env.SHOUTOUT_CAPACITY_SOURCE, snapshot: null };
  const work = createCapacityWorkGuard(database, endpoint, { datasetLimits: true, controlAdmission });
  installCapacityRpcMeter(database);
  try {
    const result = await work.run(async () => {
      const control = await work.db.doc('capacityControl/current').get();
      if (control.get('v') !== 1 || control.get('mode') !== 'active' || control.get('source') !== controlAdmission.source) throw new HttpsError('failed-precondition', 'Capacity experiment paused.');
      controlAdmission.snapshot = control;
      controlAdmission.live = await prepareCapacityLive100Admission(work.db, control, header, endpoint, request, env, clock);
      if (controlAdmission.live) await reserveCapacityLive100Slot(work.db, controlAdmission.live);
      if (endpoint === 'syncReadBatch') {
        const items = request.data?.items;
        if (!Array.isArray(items) || items.length > 32) throw new HttpsError('invalid-argument', 'Capacity read batch required.');
        await work.db.runTransaction(async tx => {
          const ref = work.db.doc('capacityReadUploads/' + request.auth.uid), snapshot = await tx.get(ref);
          const keys = new Set(snapshot.get('keys') ?? []);
          for (const item of items) keys.add(String(item.shoutId) + ':' + String(item.contentHash));
          if (keys.size > 32) fail();
          tx.set(ref, { v: 1, keys: [...keys].sort() });
        });
      }
      return run(work.db);
    });
    if (Buffer.byteLength(JSON.stringify(result)) > 256 * 1024) throw new HttpsError('resource-exhausted', 'Capacity response envelope exhausted.');
    return result;
  }
  finally {
    const response = request.rawRequest?.res;
    response?.setHeader('X-Capacity-Source', env.SHOUTOUT_CAPACITY_SOURCE);
    response?.setHeader('X-Capacity-Project', capacityProjectId);
    response?.setHeader('X-Capacity-App', env.SHOUTOUT_CAPACITY_APP_ID);
    for (const [name, value] of Object.entries(work.metrics())) response?.setHeader('X-Capacity-Work-' + name, String(value));
  }
}
