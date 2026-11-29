import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGeographyInventoryArguments, geographyInventoryMain, collectGeographyInventory } from './geography_dev_inventory.mjs';
const source = 'a'.repeat(40);
test('inventory accepts only exact DEV read arguments and refuses mutation or escaping output before credentials', async () => {
  const args = ['--project', 'shoutout-dev-46c81', '--source-commit', source, '--output', 'build/geography-inventory-test.json'];
  assert.equal(parseGeographyInventoryArguments(args).sourceCommit, source);
  for (const bad of [['--apply'], [...args, '--apply', 'true'], [...args.slice(0, -1), '../outside.json'],
    args.map(v => v === 'shoutout-dev-46c81' ? 'shoutout-production-a1b34' : v)]) {
    await assert.rejects(geographyInventoryMain(bad, { openDatabase: () => assert.fail('no credentials for invalid arguments') }), /geography-inventory/);
  }
  await assert.rejects(collectGeographyInventory({ projectId: 'production' }, { sourceCommit: source }), /explicit-target/);
});

test('inventory resumes beyond one bounded thousand-row pass and never calls an incomplete pass complete', async () => {
  const stamp = { seconds: 1, nanoseconds: 0, toMillis: () => 1000 };
  const docs = Array.from({ length: 1001 }, (_, n) => ({ id: `row-${String(n).padStart(4, '0')}`, createTime: stamp, updateTime: stamp,
    ref: { path: `shouts/row-${String(n).padStart(4, '0')}` }, get: k => k === 'status' ? 'expired' : k === 'expiresAt' ? stamp : undefined }));
  const query = (offset = 0, size = 50) => ({
    orderBy: name => { assert.equal(name, '__name__'); return query(offset, size); },
    select: (...fields) => { for (const forbidden of ['text', 'title', 'authorId', 'email', 'phone']) assert(!fields.includes(forbidden)); return query(offset, size); },
    limit: n => { assert.equal(n, 50); return query(offset, n); },
    startAfter: id => query(docs.findIndex(d => d.id === id) + 1, size),
    get: async () => ({ docs: docs.slice(offset, offset + size), size: docs.slice(offset, offset + size).length }),
  });
  const db = { projectId: 'shoutout-dev-46c81', collection: name => { assert.equal(name, 'shouts'); return query(); },
    doc: () => ({ get: async () => ({ exists: false }) }) };
  const first = await collectGeographyInventory(db, { sourceCommit: source });
  assert.equal(first.counts.scanned, 1000); assert.equal(first.complete, false); assert.equal(first.nextAfter, 'row-0999');
  const last = await collectGeographyInventory(db, { sourceCommit: source, after: first.nextAfter });
  assert.equal(last.counts.scanned, 1); assert.equal(last.complete, true); assert.equal(last.after, first.nextAfter);
  assert.equal(new Set([...first.rows, ...last.rows].map(r => r.path)).size, 1001);
});
