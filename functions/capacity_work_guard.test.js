import test from 'node:test';
import assert from 'node:assert/strict';
import { createCapacityWorkGuard, guardCapacityRequest, capacityWorkPolicy, installCapacityRpcMeter } from './capacity_work_guard.js';

function fixture(retries = 1) {
  const calls = { gets: 0, writes: 0, commits: 0, options: null };
  const db = { projectId: 'shoutout-capacity-20261201', _clientPool: { run: (_tag, _grpc, fn) => fn({}) },
    doc: path => reference(path, false), collection: path => reference(path, true),
    getAll: async (...refs) => Promise.all(refs.map(ref => ref.get())),
    runTransaction: async (run, options) => {
      calls.options = options; let result;
      for (let n = 0; n < retries; n++) result = await run({ get: ref => ref.get(), getAll: (...refs) => db.getAll(...refs),
        set() { calls.writes++; }, update() { calls.writes++; }, create() { calls.writes++; }, delete() { calls.writes++; } });
      calls.commits++; return result;
    } };
  function reference(path, query, limit = null) {
    const ref = { path, ...(query ? { _queryOptions: {} } : {}),
      doc: id => reference(path + '/' + id, false), collection: id => reference(path + '/' + id, true),
      where: () => reference(path, query, limit), orderBy: () => reference(path, query, limit), limit: n => reference(path, query, n),
      get: async () => { calls.gets++; return query ? { docs: [], size: 0, empty: true } : { ref, exists: true, data: () => ({ value: 1 }) }; },
      set: async () => { calls.writes++; } };
    return ref;
  }
  return { db, calls };
}
const budgetFailure = error => error.details?.reason === 'capacity-work-budget';

test('work guard never attaches to DEV/production/foreign projects; disabled wrapper is transparent', async () => {
  const f = fixture();
  for (const projectId of ['shoutout-dev-46c81', 'shoutout-production-a1b34', 'foreign-project']) {
    assert.throws(() => createCapacityWorkGuard({ ...f.db, projectId }, 'getFeedPage'), /exact-project/);
    const db = { ...f.db, projectId };
    assert.equal(await guardCapacityRequest('other', {}, raw => raw, { database: db, configuration: { enabled: false } }), db);
  }
  assert.equal(f.calls.gets, 0);
});

test('bounded queries are reserved before wire; unexpected, unbounded and third index batch are refused', async () => {
  const f = fixture(), work = createCapacityWorkGuard(f.db, 'getFeedPage'), db = work.db;
  await assert.rejects(db.collection('users/u/readBuckets').get(), /unbounded-query/);
  await assert.rejects(db.collection('foreign').limit(1).get(), /query-shape/);
  assert.equal(f.calls.gets, 0);
  await db.collection('users/u/readBuckets').limit(32).get(); await db.collection('users/u/readBuckets').limit(32).get();
  await assert.rejects(db.collection('users/u/readBuckets').limit(32).get(), budgetFailure);
  assert.equal(f.calls.gets, 2); assert.equal(work.metrics().reservedReadUnits, 64);
  assert.equal(work.metrics().observedReadUnits, 2);
  assert.throws(() => db.collection('users/u/readBuckets').count(), /unobserved-query/);
});

test('transaction retries share the same write budget and cannot reach an extra commit', async () => {
  const f = fixture(2), work = createCapacityWorkGuard(f.db, 'createShout');
  await assert.rejects(work.db.runTransaction(async tx => {
    await tx.get(work.db.doc('users/u'));
    for (let n = 0; n < 300; n++) tx.set(work.db.doc('shouts/' + n), {});
  }, { maxAttempts: 100 }), budgetFailure);
  assert.equal(f.calls.writes, 450); assert.equal(f.calls.commits, 0); assert.equal(f.calls.options.maxAttempts, 5);
  assert.equal(work.metrics().transactionAttempts, 2); assert.equal(work.metrics().reservedReadUnits, 2);
});

test('snapshot reference traversal stays metered; read API allows bounded rate credits only', async () => {
  const f = fixture(), work = createCapacityWorkGuard(f.db, 'getReadStatePage');
  const value = await work.db.doc('users/u').get(); await value.ref.get();
  assert.equal(f.calls.gets, 2); assert.equal(work.metrics().reservedReadUnits, 2);
  for (let i = 0; i < 10; i++) await value.ref.set({});
  await assert.rejects(value.ref.set({}), budgetFailure); assert.equal(f.calls.writes, 10);
  assert.throws(() => work.db.collectionGroup('readBuckets'), /unobserved-rpc/);
});

test('SDK wire boundary charges each retry, disables hidden GAX retry and isolates concurrent scopes', async () => {
  let wireCalls = 0;
  const f = fixture();
  f.db._clientPool.run = (_tag, _grpc, fn) => fn({ async batchGetDocuments(_request, options) {
    assert.equal(options.retry, null); wireCalls++; return [];
  } });
  installCapacityRpcMeter(f.db);
  assert.throws(() => f.db._clientPool.run('tag', false, () => {}), /outside-request/);
  const first = createCapacityWorkGuard(f.db, 'getReadStatePage'), second = createCapacityWorkGuard(f.db, 'getFeedPage');
  const rpc = n => f.db._clientPool.run('tag', false, client => client.batchGetDocuments({ documents: Array.from({ length: n }, () => 'doc') }, { retry: {} }));
  await Promise.all([first.run(async () => { await rpc(300); await assert.rejects(async () => rpc(201), budgetFailure); }), second.run(() => rpc(2000))]);
  assert.equal(wireCalls, 2); assert.equal(first.metrics().wireReadUnits, 300); assert.equal(second.metrics().wireReadUnits, 2000);
});

test('complete request binding is checked before work and emits only numeric/source metadata', async () => {
  const f = fixture(), headers = {}, env = { SHOUTOUT_CAPACITY_SOURCE: 'a'.repeat(40),
    SHOUTOUT_CAPACITY_PROJECT_NUMBER: '256947301604', SHOUTOUT_CAPACITY_APP_ID: '1:256947301604:web:' + 'b'.repeat(22),
    SHOUTOUT_CAPACITY_UID_PREFIX: 'cap_0123456789ab_' };
  const request = { auth: { uid: env.SHOUTOUT_CAPACITY_UID_PREFIX + '0' }, app: { appId: env.SHOUTOUT_CAPACITY_APP_ID },
    rawRequest: { res: { setHeader: (name, value) => { headers[name] = value; } } } };
  const options = { database: f.db, configuration: { enabled: true }, env };
  await assert.rejects(guardCapacityRequest('getFeedPage', { ...request, app: { appId: 'other' } }, () => {}, options));
  assert.equal(f.calls.gets, 0);
  assert.equal(await guardCapacityRequest('getFeedPage', request, async db => (await db.doc('users/u').get()).data().value, options), 1);
  assert.equal(headers['X-Capacity-Source'], env.SHOUTOUT_CAPACITY_SOURCE);
  assert.equal(headers['X-Capacity-Work-reservedReadUnits'], '1');
  assert(!JSON.stringify(headers).includes(request.auth.uid));
  assert.equal(capacityWorkPolicy('getFeedPage').reads, 2000);
});
