import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inventoryCapacityCleanupData } from '../tools/cloud_capacity_cleanup_data.mjs';
import { capacityRestValue } from '../tools/cloud_capacity_installation.mjs';
import { testCapacityManifest } from '../tools/cloud_capacity_test_helpers.mjs';
import { capacityViewerId } from '../tools/cloud_capacity_core.mjs';

const host = process.env.FIRESTORE_EMULATOR_HOST;
test('real REST metadata scan paginates all collections and rejects unexpected descendants below a known leaf', { skip: !host }, async t => {
  assert.equal(host, '127.0.0.1:8080');
  const project = 'capacity-inventory-' + process.pid, p = 'shoutout-capacity-20261201';
  const prefix = id => `projects/${id}/databases/(default)`, root = prefix(project) + '/documents';
  const m = testCapacityManifest({ sessions: 100 });
  const users = Array.from({ length: 100 }, (_, i) => capacityViewerId(m, i));
  const paths = Array.from({ length: 61 }, (_, i) => 'shouts/' + createHash('sha256').update('inventory-' + i).digest('hex'));
  const ownership = { digest: m.digest, users, paths };
  const rows = [['capacityControl/current', { source: m.source, mode: 'paused', revision: 2 }],
    ['capacityWorkload/current', { source: m.source, published: 61, comments: 0, reports: 0 }],
    ...users.flatMap(uid => [[`users/${uid}`, { capacityManifest: m.digest, capacitySource: m.source, syntheticFixture: true }],
      [`users/${uid}/legal/acceptance`, {}]]), ...paths.map(path => [path, { authorId: users[0] }])];
  const created = new Set(rows.map(row => row[0]));
  const localRequest = async (path, method, body) => {
    const reply = await fetch('http://' + host + '/v1/' + path, { method, headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: reply.status, data: await reply.json() };
  };
  t.after(async () => { const result = await localRequest(root + ':commit', 'POST', { writes: [...created].map(path => ({ delete: root + '/' + path })) }); assert.equal(result.status, 200); });
  assert.equal((await localRequest(root + ':commit', 'POST', { writes: rows.map(([path, value]) => ({
    update: { name: root + '/' + path, fields: capacityRestValue(value).mapValue.fields }, currentDocument: { exists: false },
  })) })).status, 200);
  const database = { name: prefix(p), uid: 'owned-probe-database', etag: 'etag', createTime: new Date(Date.now() - 60000).toISOString(),
    databaseEdition: 'STANDARD', locationId: 'europe-west3', type: 'FIRESTORE_NATIVE' };
  let queries = 0;
  const request = async (_label, method, path, body) => {
    if (path === '/v1/' + prefix(p)) return { status: 200, data: database };
    assert(path.startsWith('/v1/' + prefix(p) + '/documents'));
    if (body?.structuredQuery) {
      queries++; assert.equal(body.structuredQuery.limit, 50); assert.deepEqual(body.structuredQuery.from, [{ allDescendants: true }]);
      assert(!body.structuredQuery.select.fields.some(row => row.fieldPath === 'text'));
    }
    const localPath = path.slice(4).replace(prefix(p), prefix(project));
    const localBody = body ? JSON.parse(JSON.stringify(body).replaceAll(prefix(p), prefix(project))) : undefined;
    const reply = await localRequest(localPath, method, localBody);
    return { status: reply.status, data: JSON.parse(JSON.stringify(reply.data).replaceAll(prefix(project), prefix(p))) };
  };
  const inventory = await inventoryCapacityCleanupData(m, ownership, database, request);
  assert.equal(inventory.documents, rows.length); assert.equal(inventory.publications, 61); assert.equal(inventory.fullHierarchyVerified, true);
  assert(queries >= 6);
  const hidden = `users/${users[0]}/legal/acceptance/unexpected/hidden`;
  created.add(hidden);
  assert.equal((await localRequest(root + ':commit', 'POST', { writes: [{ update: { name: root + '/' + hidden,
    fields: { text: { stringValue: 'Synthetic hidden document; must never be selected.' } } }, currentDocument: { exists: false } }] })).status, 200);
  await assert.rejects(inventoryCapacityCleanupData(m, ownership, database, request), /foreign-schema/);
});
