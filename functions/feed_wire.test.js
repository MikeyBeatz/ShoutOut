import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packFeedReply, unpackFeedReply } from './feed_wire.js';
const vectors = JSON.parse(readFileSync(new URL('../test/fixtures/feed_wire_vectors.json', import.meta.url)));
const clone = value => JSON.parse(JSON.stringify(value));

test('packed descriptors reconstruct exact mixed state keysets, nulls, bodies and checkpoint placement', () => {
  for (const { legacy, packed } of vectors) {
    assert.deepEqual(packFeedReply(legacy), packed);
    assert.deepEqual(unpackFeedReply(packed), legacy);
    assert.equal(unpackFeedReply(legacy), legacy);
  }
  for (const value of [{ version: 2, state: 'preparing', next: 'opaque' }, { version: 1, rows: [] }]) assert.equal(packFeedReply(value), value);
});

test('packing never silently drops a new row field or conflicting state identity', () => {
  for (const mutate of [r => r.bodyPage.rows[0].extra = 1, r => delete r.bodyPage.rows[0].read,
    r => r.bodyPage.rows[0].state.bodyVersion = 'wrong', r => r.bodyPage.rows[0].state.selectionVersion = 'wrong']) {
    const value = clone(vectors[0].legacy); mutate(value); assert.throws(() => packFeedReply(value), /invalid-pack-row/);
  }
});

test('malformed column schemas and ambiguous rows fail before any client cache use', () => {
  for (const mutate of [r => r.wireFormat = 'unknown', r => r.bodyPage.stateSchemas = null,
    r => r.bodyPage.stateSchemas[0] = ['__proto__'], r => r.bodyPage.stateSchemas[0] = ['status', 'status'],
    r => r.bodyPage.stateSchemas[0] = ['bodyVersion'], r => r.bodyPage.rows[0][0] = -1,
    r => r.bodyPage.rows[0].pop(), r => r.bodyPage.rows.push(r.bodyPage.rows[0]),
    r => delete r.bodyPage.newsCheckpoint]) {
    const value = clone(vectors[0].packed); mutate(value); assert.throws(() => unpackFeedReply(value));
  }
});
