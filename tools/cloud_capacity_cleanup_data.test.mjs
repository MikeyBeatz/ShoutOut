import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { capacityRestValue, capacityDatabaseIdentity } from './cloud_capacity_installation.mjs';
import { testCapacityManifest, testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { capacityViewerId } from './cloud_capacity_core.mjs';
import { inventoryCapacityCleanupData, inventoryCapacityBootstrapData, verifyCapacityCleanupDocument, pauseCapacityWriters, deleteCapacityOwnedDatabase } from './cloud_capacity_cleanup_data.mjs';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', base = `projects/${p}/databases/(default)`;
const db = { name: base, uid: 'original-uid', createTime: '2026-12-01T10:00:00Z', etag: 'etag',
  locationId: 'europe-west3', databaseEdition: 'STANDARD', type: 'FIRESTORE_NATIVE' };
function fixture() {
  const m = testCapacityManifest({ sessions: 100 }), uid = capacityViewerId(m, 0), ownership = { digest: m.digest,
    users: Array.from({ length: 100 }, (_, i) => capacityViewerId(m, i)), paths: ['shouts/owned'] };
  const doc = (path, fields) => ({ name: base + '/documents/' + path, fields: capacityRestValue(fields).mapValue.fields,
    createTime: '2026-12-01T10:01:00Z', updateTime: '2026-12-01T10:02:00Z' });
  const docs = [doc('capacityControl/current', { source: m.source, mode: 'paused', revision: 2 }),
    doc('capacityWorkload/current', { source: m.source, published: 1, comments: 0, reports: 0 }),
    doc('shouts/owned', { authorId: uid }), doc('users/' + uid, { capacityManifest: m.digest, capacitySource: m.source, syntheticFixture: true }),
    doc('users/' + uid + '/legal/acceptance', {}), doc('contentLifecycleArchive/owned', { sourcePath: 'shouts/owned', subjectUserIds: [uid] })];
  const queries = [], request = async (_label, method, path, body) => {
    if (path === '/v1/' + base) return { status: 200, data: db };
    if (path.endsWith(':listCollectionIds')) return { status: 200, data: { collectionIds: [...new Set(docs.map(row => row.name.split('/documents/')[1].split('/')[0]))] } };
    assert.equal(method, 'POST'); assert(path.endsWith(':runQuery'));
    const q = body.structuredQuery; queries.push(q); assert.equal(q.limit, 50);
    assert(!q.select.fields.some(row => ['text', 'content', 'token', 'reason'].includes(row.fieldPath)));
    const group = q.from[0].collectionId, after = q.startAt?.values[0].referenceValue;
    return { status: 200, data: docs.filter(row => {
      const parts = row.name.split('/documents/')[1].split('/');
      return (!group || parts.at(-2) === group) && (q.from[0].allDescendants || parts.length === 2) && (!after || row.name > after);
    }).sort((a, b) => a.name < b.name ? -1 : 1).slice(0, 50).map(document => ({ document })) };
  };
  return { m, ownership, uid, doc, docs, queries, request };
}

test('database incarnation proof refuses absent UID, reused ID, wrong project/edition and predating installation', () => {
  assert.equal(capacityDatabaseIdentity(db).uid, db.uid);
  for (const patch of [{ uid: undefined }, { etag: undefined }, { name: base.replace(p, 'shoutout-dev-46c81') }, { databaseEdition: 'ENTERPRISE' }]) {
    assert.throws(() => capacityDatabaseIdentity({ ...db, ...patch }), /incarnation/);
  }
  assert.throws(() => capacityDatabaseIdentity(db, Date.parse(db.createTime) + 1), /incarnation/);
});

test('metadata-only inventory binds source, ownership, ledger, descendants and original database', async () => {
  const f = fixture(), result = await inventoryCapacityCleanupData(f.m, f.ownership, db, f.request);
  assert.equal(result.documents, 6); assert.equal(result.publications, 1); assert.equal(result.comments, 0);
  assert.match(result.metadataDigest, /^[a-f0-9]{64}$/); assert.equal(result.fullHierarchyVerified, true);
  assert(f.queries.every(q => q.from[0].allDescendants && !q.from[0].collectionId));
  assert(!JSON.stringify(result).includes(f.uid));
  await assert.rejects(inventoryCapacityCleanupData(f.m, f.ownership, { ...db, uid: 'replacement-uid' }, f.request), /recreated/);
});

test('interrupted bootstrap accepts only initial controls, including absent controls, and refuses any content or hidden descendant', async () => {
  const f = fixture(); f.docs.splice(2); f.docs[1] = f.doc('capacityWorkload/current', { source: f.m.source, published: 0, comments: 0, reports: 0 });
  const proof = await inventoryCapacityBootstrapData(f.m, db, f.request);
  assert.equal(proof.unseededBootstrapOnly, true); assert.equal(proof.documents, 2);
  f.docs.splice(0); assert.equal((await inventoryCapacityBootstrapData(f.m, db, f.request)).documents, 0);
  for (const doc of [f.doc('users/' + f.uid, { capacityManifest: f.m.digest }), f.doc('shouts/owned', { authorId: f.uid }),
    f.doc('capacityControl/current/hidden/child', {})]) {
    f.docs.push(doc); await assert.rejects(inventoryCapacityBootstrapData(f.m, db, f.request), /unexpected-data/); f.docs.pop();
  }
});

test('foreign content, profiles, parent, generation, schema or unpaused writes stop cleanup before deletion', async () => {
  const f = fixture(), checkDoc = doc => verifyCapacityCleanupDocument(f.m, f.ownership, doc, db.createTime);
  for (const doc of [f.doc('shouts/foreign', { authorId: f.uid }), f.doc('shouts/owned', { authorId: 'it_business' }),
    f.doc('users/' + f.uid, { capacityManifest: 'other', capacitySource: f.m.source, syntheticFixture: true }),
    f.doc('contentLifecycleArchive/foreign', { sourcePath: 'shouts/foreign', subjectUserIds: [f.uid] }),
    f.doc('feedIndexGenerations/feed-v4/nodes/a', {}), f.doc('users/' + f.uid + '/unknown/a', {})]) assert.throws(() => checkDoc(doc), /capacity-cleanup-/);
  f.docs[0] = f.doc('capacityControl/current', { source: f.m.source, mode: 'active' });
  await assert.rejects(inventoryCapacityCleanupData(f.m, f.ownership, db, f.request), /not-paused/);
  f.docs.push(f.doc('foreignRoot/foreign', {}));
  await assert.rejects(inventoryCapacityCleanupData(f.m, f.ownership, db, f.request), /foreign-root/);
});
test('full hierarchy query discovers foreign data below an otherwise allowed leaf and orphan parent', async () => {
  const f = fixture(); f.docs.push(f.doc('users/' + f.uid + '/legal/acceptance/unexpected/orphan', {}));
  await assert.rejects(inventoryCapacityCleanupData(f.m, f.ownership, db, f.request), /foreign-schema/);
  f.docs.pop(); f.docs.push(f.doc('shouts/absent/comments/orphan', { authorId: f.uid }));
  await assert.rejects(inventoryCapacityCleanupData(f.m, f.ownership, db, f.request), /unregistered-content/);
});

test('pause uses exact updateTime CAS, drains15seconds and does not rewrite an already paused control', async () => {
  const f = fixture(); let current = f.doc('capacityControl/current', { source: f.m.source, mode: 'active', revision: 1 }), writes = 0, waited = 0;
  const request = async (_id, method, _path, body) => {
    if (method === 'GET') return { status: 200, data: current };
    writes++; assert.equal(body.writes[0].currentDocument.updateTime, current.updateTime);
    current = f.doc('capacityControl/current', { source: f.m.source, mode: 'paused', revision: 2 }); return { status: 200, data: {} };
  };
  await pauseCapacityWriters(f.m, request, async ms => { waited += ms; });
  await pauseCapacityWriters(f.m, request, async ms => { waited += ms; });
  assert.equal(writes, 1); assert.equal(waited, 30000);
});

test('database deletion is etag conditional, single intent, and only a later observed404 completes it', async t => {
  const f = fixture(), path = resolve(testCapacityFolder(t), 'cleanup-db'), calls = []; let absent = false;
  const inventory = { manifestDigest: f.m.digest, database: db, fullHierarchyVerified: true, writersPaused: true };
  const port = { summary: () => ({ requests: calls.length }), request: async r => { calls.push(r); return r.method === 'DELETE' ?
    { status: 200, data: { name: base + '/operations/delete' } } : { status: absent ? 404 : 200, data: absent ? {} : db }; } };
  const escrow = { request: async (_proof, send) => send() };
  const first = await deleteCapacityOwnedDatabase(f.m, db, inventory, port, escrow, path); assert.equal(first.complete, false);
  assert.equal(calls.at(-1).method, 'DELETE'); assert(calls.at(-1).path.endsWith('?etag=etag'));
  await assert.rejects(deleteCapacityOwnedDatabase(f.m, db, inventory, port, escrow, path), /reconcile/);
  absent = true; assert.equal((await deleteCapacityOwnedDatabase(f.m, db, inventory, port, escrow, path)).complete, true);
  assert.equal(readCapacityCheckpoint(path).complete, true); assert.equal(calls.filter(r => r.method === 'DELETE').length, 1);
  const binding = capacityManagementBinding({ dirty: '', commit: f.m.source, ci: { headSha: f.m.source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
  assert.throws(() => capacityManagementRequest(binding, 'firestore', 'DELETE', '/v1/' + base), /precondition/);
  assert(capacityManagementRequest(binding, 'firestore', 'DELETE', '/v1/' + base + '?etag=etag'));
});
