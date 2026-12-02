import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { capacityViewerId } from './cloud_capacity_core.mjs';
import { capacityRestValue } from './cloud_capacity_installation.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';
import { teardownCapacityData } from './cloud_capacity_teardown_data.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', database = `projects/${p}/databases/(default)`;
function fixture(t) {
  const folder = testCapacityFolder(t), m = testCapacityManifest({ sessions: 100 }), born = Date.now() - 60000;
  const users = Array.from({ length: 100 }, (_, i) => capacityViewerId(m, i));
  const ownership = { digest: m.digest, users, paths: ['shouts/owned'] };
  const db = { name: database, uid: 'original-uid', createTime: new Date(born).toISOString(), etag: 'etag',
    databaseEdition: 'STANDARD', locationId: 'europe-west3', type: 'FIRESTORE_NATIVE' };
  const doc = (path, data) => ({ name: database + '/documents/' + path, fields: capacityRestValue(data).mapValue.fields,
    createTime: new Date(born + 1000).toISOString(), updateTime: new Date(born + 2000).toISOString() });
  const docs = [doc('capacityControl/current', { source: m.source, mode: 'active', revision: 1 }),
    doc('capacityWorkload/current', { source: m.source, published: 1, comments: 0, reports: 0 }),
    doc('shouts/owned', { authorId: users[0] }), doc('users/' + users[0], { capacityManifest: m.digest, capacitySource: m.source, syntheticFixture: true })];
  const incarnations = users.map(uid => ({ uid, createdAt: String(born) }));
  const cohort = { digest: m.digest, authIncarnations: incarnations, authProof: hash(incarnations) };
  let identities = users.map(uid => ({ localId: uid, email: uid + '@example.invalid', emailVerified: true, createdAt: String(born) }));
  let present = true, lostDelete = false, foreignDb = false;
  const calls = [], slots = new Map(), port = { request: async r => {
    calls.push(r);
    if (r.api === 'project') return { status: 200, data: { projectId: p, name: 'projects/' + n, state: 'ACTIVE' } };
    if (r.api === 'auth') {
      if (r.method === 'POST') { identities = []; return { status: 200, data: {} }; }
      return { status: 200, data: { users: identities } };
    }
    if (r.path.endsWith('/databases')) return { status: 200, data: { databases: foreignDb ? [{ ...db, name: database.replace('(default)', 'foreign') }] : present ? [db] : [] } };
    if (r.method === 'DELETE') {
      assert(r.path.endsWith('?etag=etag')); present = false; if (lostDelete) { lostDelete = false; throw Error('lost-database-delete'); }
      return { status: 200, data: {} };
    }
    if (r.path === '/v1/' + database) return { status: present ? 200 : 404, data: present ? db : {} };
    if (r.path.endsWith('/capacityControl/current')) return { status: 200, data: docs[0] };
    if (r.path.endsWith(':commit')) { docs[0] = doc('capacityControl/current', { source: m.source, mode: 'paused', revision: 2 }); return { status: 200, data: {} }; }
    if (r.path.endsWith(':listCollectionIds')) return { status: 200, data: { collectionIds: ['capacityControl', 'capacityWorkload', 'shouts', 'users'] } };
    if (r.path.endsWith(':runQuery')) return { status: 200, data: docs.map(document => ({ document })) };
    throw Error('unexpected-mock');
  } };
  const escrow = { async request(proof, run) { slots.set(proof, { state: 'uncertain' }); const reply = await run(); slots.get(proof).state = 'done'; return reply; },
    inspect: key => slots.get(key), reconcile(key) { slots.get(key).state = 'done'; } };
  const open = () => createCapacityTeardownSession(m, port, escrow, resolve(folder, 'transport'), { wait: async () => {} });
  const run = () => teardownCapacityData(m, { source: m.source, private: { database: db } }, ownership, cohort, open(), resolve(folder, 'data'), { wait: async () => {} });
  return { m, calls, docs, run, users, lose: () => { lostDelete = true; }, foreignDb: () => { foreignDb = true; }, slots,
    unseeded: () => { delete cohort.authIncarnations; delete cohort.authProof; identities = []; docs.splice(2);
      docs[1] = doc('capacityWorkload/current', { source: m.source, published: 0, comments: 0, reports: 0 }); } };
}
test('complete hierarchy/ownership precedes Auth and etag-conditional DB deletion; fresh absence proves completion', async t => {
  const f = fixture(t), result = await f.run();
  assert.equal(result.complete, true); assert.equal(result.databaseAbsent, true); assert.equal(result.identitiesAbsent, true);
  assert.equal(result.documentsObserved, 4); assert.equal(result.priorInventoryAvailable, true);
  const scan = f.calls.findIndex(r => r.path.endsWith(':runQuery')), authDelete = f.calls.findIndex(r => r.api === 'auth' && r.method === 'POST');
  assert(scan < authDelete); assert(authDelete < f.calls.findIndex(r => r.method === 'DELETE'));
  assert.equal((await f.run()).complete, true); assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 1);
});
test('unexpected descendant or secondary database stops before Auth/DB deletion', async t => {
  const f = fixture(t); f.docs.push({ name: database + '/documents/users/' + f.users[0] + '/legal/accepted/hidden/foreign', fields: {} });
  await assert.rejects(f.run(), /foreign-schema/); assert.equal(f.calls.filter(r => r.api === 'auth' || r.method === 'DELETE').length, 0);
  const g = fixture(t); g.foreignDb(); await assert.rejects(g.run(), /foreign-database/);
  assert.equal(g.calls.filter(r => r.api === 'auth' || r.method === 'DELETE').length, 0);
});
test('lost DB deletion is recovered from fresh404, preserving original inventory and without another destructive request', async t => {
  const f = fixture(t); f.lose(); await assert.rejects(f.run(), /lost-database-delete/);
  const result = await f.run(); assert.equal(result.complete, true); assert.equal(result.documentsObserved, 4);
  assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 1); assert([...f.slots.values()].every(row => row.state === 'done'));
});

test('interrupted bootstrap before Auth import removes only initial controls and original empty cohort without inventing account births', async t => {
  const f = fixture(t); f.unseeded(); const result = await f.run();
  assert.equal(result.complete, true); assert.equal(result.documentsObserved, 2);
  assert.equal(f.calls.filter(r => r.api === 'auth' && r.method === 'POST').length, 0);
  assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 1);
});
