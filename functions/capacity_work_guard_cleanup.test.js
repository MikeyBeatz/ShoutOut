import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { setImmediate } from 'node:timers';
import { createCapacityWorkGuard, installCapacityRpcMeter } from './capacity_work_guard.js';

const database = 'projects/shoutout-capacity-20261201/databases/(default)';
const deferred = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject }; };

// Models the pinned SDK's lazy transaction ID and fire-and-forget rollback.
// Real SDK/emulator coverage remains separate; no network or credentials here.
function fixture() {
  const f = { calls: [], nextToken: 0, beforeCommit: null, rollbackGate: null, rollbackFailure: null, commitFailure: null };
  const client = Object.fromEntries(['batchGetDocuments', 'commit', 'rollback'].map(method => [method, async (request, options) => {
    f.calls.push({ method, request, options });
    if (method === 'rollback') { if (f.rollbackGate) await f.rollbackGate.promise; if (f.rollbackFailure) throw f.rollbackFailure; }
    if (method === 'commit' && f.commitFailure) throw f.commitFailure;
    return [{ ok: true }];
  }]));
  const raw = { projectId: 'shoutout-capacity-20261201', formattedName: database,
    _clientPool: { run: (_tag, _grpc, callback) => callback(client) },
    doc: path => ({ path }),
    request(method, request, tag) { return this._clientPool.run(tag, false, async client => {
      const [result] = await client[method](request, { retry: { retryCodes: [14] } }); return result;
    }); },
    async runTransaction(callback, options) {
      const token = Buffer.from('PRIVATE-TRANSACTION-' + ++f.nextToken);
      f.lastToken = token;
      const tx = { _transactionIdPromise: undefined,
        async get(ref) {
          this._transactionIdPromise = Promise.resolve(token);
          await raw.request('batchGetDocuments', { database, documents: [database + '/documents/' + ref.path],
            newTransaction: options?.readOnly ? { readOnly: {} } : { readWrite: {} } }, 'mock-read');
          return { ref, exists: true, get: () => 1 };
        } };
      try {
        const result = await callback(tx);
        if (!options?.readOnly) {
          await f.beforeCommit?.(token);
          await raw.request('commit', { database, transaction: await tx._transactionIdPromise, writes: [] }, 'mock-commit');
        }
        return result;
      } catch (error) {
        if (tx._transactionIdPromise && !options?.readOnly) {
          // Deliberately do not await: same ownership/drain race as SDK9.4.0.
          raw.request('rollback', { database, transaction: await tx._transactionIdPromise }, 'mock-rollback').catch(() => {});
        }
        throw error;
      }
    } };
  f.raw = raw; installCapacityRpcMeter(raw);
  return f;
}
const afterCallback = () => new Promise(resolve => setImmediate(resolve));
const denied = error => /^capacity-/.test(error?.message ?? '');

test('owned rollback after12s stays counted, disables hidden retry and drains before the original failure returns', async () => {
  const f = fixture(); f.rollbackGate = deferred(); let now = 0;
  const work = createCapacityWorkGuard(f.raw, 'createShout', { monotonic: () => now }), original = Error('original-operation-failure');
  let settled = false;
  const running = work.run(() => work.db.runTransaction(async tx => {
    await tx.get(work.db.doc('users/one')); now = 12001; throw original;
  })).finally(() => { settled = true; });
  // Attach the rejection observer before unblocking the asynchronous cleanup.
  const rejected = assert.rejects(running, error => error === original);
  await afterCallback();
  const rollback = f.calls.find(call => call.method === 'rollback');
  assert(rollback); assert.equal(settled, false);
  assert.equal(rollback.options.retry, null); assert(rollback.options.timeout > 0 && rollback.options.timeout <= 2999);
  assert.equal(work.metrics().wireRequests, 2);
  for (const method of ['beginTransaction', 'batchGetDocuments', 'commit']) {
    assert.throws(() => work.wire(method, { database, transaction: f.lastToken, documents: ['doc'], writes: [] }), denied);
  }
  f.rollbackGate.resolve(); await rejected;
  assert.equal(f.calls.filter(call => call.method === 'rollback').length, 1);
});

test('only an owned token and exact database can be rolled back, once, including before the work deadline', async () => {
  const f = fixture(), work = createCapacityWorkGuard(f.raw, 'createShout');
  const original = Error('end-after-cleanup-test');
  f.beforeCommit = async token => {
    for (const request of [{ database: database + '-foreign', transaction: token },
      { database, transaction: Buffer.from('unknown') }, { database, transaction: Buffer.alloc(0) }]) {
      await assert.rejects(async () => f.raw.request('rollback', request, 'forbidden'), denied);
    }
    await f.raw.request('rollback', { database, transaction: token }, 'owned');
    await assert.rejects(async () => f.raw.request('rollback', { database, transaction: token }, 'duplicate'), denied);
    throw original;
  };
  await assert.rejects(work.run(() => work.db.runTransaction(async tx => { await tx.get(work.db.doc('users/one')); })), error => error === original);
  assert.equal(f.calls.filter(call => call.method === 'rollback').length, 1);
  assert.equal(work.metrics().wireRequests, 2);
});

test('a read-only transaction token never grants cleanup permission', async () => {
  const f = fixture(); let now = 0;
  const work = createCapacityWorkGuard(f.raw, 'getFeedPage', { monotonic: () => now }), original = Error('read-only-failed');
  await assert.rejects(work.run(() => work.db.runTransaction(async tx => {
    await tx.get(work.db.doc('users/one')); now = 12001; throw original;
  }, { readOnly: true })), error => error === original);
  assert.throws(() => work.wire('rollback', { database, transaction: f.lastToken }), denied);
  assert.equal(f.calls.filter(call => call.method === 'rollback').length, 0);
});

test('confirmed commit retires ownership, while a failed commit keeps one safe rollback available', async () => {
  const success = fixture(), work = createCapacityWorkGuard(success.raw, 'createShout');
  await work.run(() => work.db.runTransaction(async tx => { await tx.get(work.db.doc('users/one')); }));
  assert.throws(() => work.wire('rollback', { database, transaction: success.lastToken }), denied);
  const failed = fixture(), error = Object.assign(Error('lost-confirmation'), { code: 9 }); failed.commitFailure = error;
  const retryWork = createCapacityWorkGuard(failed.raw, 'createShout');
  await assert.rejects(retryWork.run(() => retryWork.db.runTransaction(async tx => {
    await tx.get(retryWork.db.doc('users/two'));
  })), result => result === error);
  assert.equal(failed.calls.filter(call => call.method === 'rollback').length, 1);
  assert.equal(retryWork.metrics().wireRequests, 3);
});

test('rollback at the15s outer deadline is refused without extending the work or sending another RPC', async () => {
  const f = fixture(); let now = 0;
  const work = createCapacityWorkGuard(f.raw, 'createShout', { monotonic: () => now }), original = Error('expired-outer-deadline');
  await assert.rejects(work.run(() => work.db.runTransaction(async tx => {
    await tx.get(work.db.doc('users/one')); now = 15000; throw original;
  })), error => error === original);
  assert.equal(f.calls.filter(call => call.method === 'rollback').length, 0);
  assert.equal(work.metrics().wireRequests, 1);
});

test('shared SDK concurrent scopes cannot borrow another request transaction token', async () => {
  const f = fixture(), first = createCapacityWorkGuard(f.raw, 'createShout'), second = createCapacityWorkGuard(f.raw, 'createShout');
  let attempts = 0;
  f.beforeCommit = async token => {
    const ownerIsFirst = token.toString().endsWith('-1'); const other = ownerIsFirst ? second : first;
    await other.run(() => assert.rejects(async () => f.raw.request('rollback', { database, transaction: token }, 'borrowed'), denied));
    attempts++;
  };
  await Promise.all([first.run(() => first.db.runTransaction(async tx => { await tx.get(first.db.doc('users/one')); })),
    second.run(() => second.db.runTransaction(async tx => { await tx.get(second.db.doc('users/two')); }))]);
  assert.equal(attempts, 2); assert.equal(f.calls.filter(call => call.method === 'rollback').length, 0);
  assert.equal(first.metrics().wireRequests, 2); assert.equal(second.metrics().wireRequests, 2);
});

test('best-effort rollback failure preserves the original error and exports no transaction IDs', async () => {
  const f = fixture(); f.rollbackFailure = Error('PRIVATE-PROVIDER-FAILURE');
  let now = 0; const work = createCapacityWorkGuard(f.raw, 'createShout', { monotonic: () => now }), original = Error('keep-original');
  await assert.rejects(work.run(() => work.db.runTransaction(async tx => {
    await tx.get(work.db.doc('users/one')); now = 12001; throw original;
  })), result => result === original);
  assert.equal(f.calls.filter(call => call.method === 'rollback').length, 1);
  assert(!JSON.stringify(work.metrics()).includes('PRIVATE'));
  assert.throws(() => work.wire('rollback', { database, transaction: f.lastToken }), denied);
});
