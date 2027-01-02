import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { bindContentCreationGuard, creationWindowPath } from './content_creation_guard.js';

const policy = { windowMs: 1000, limit: 2 };
const db = { projectId: 'shoutout-rules-test', doc: path => path };
const seed = { schemaVersion: 1, ...policy, count: 1, startMs: 1000 };

function local(t) {
  const saved = process.env.FIRESTORE_EMULATOR_HOST;
  t.after(() => {
    if (saved === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;
    else process.env.FIRESTORE_EMULATOR_HOST = saved;
  });
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
}

test('OFF needs no Firestore access and no production or remote target accepts a policy', t => {
  assert.equal(bindContentCreationGuard(null, null), null);
  local(t);
  for (const projectId of ['shoutout-dev-46c81', 'shoutout-production-a1b34', '']) {
    assert.throws(() => bindContentCreationGuard({ projectId }, policy), /emulator-only/);
  }
  for (const bad of [false, {}, { ...policy, limit: 0 }, { ...policy, windowMs: 0.1 }, { ...policy, path: 'other' }]) {
    assert.throws(() => bindContentCreationGuard(db, bad), /invalid-content-creation-policy/);
  }
  process.env.FIRESTORE_EMULATOR_HOST = 'remote.invalid:8080';
  assert.throws(() => bindContentCreationGuard(db, policy), /emulator-only/);
  delete process.env.FIRESTORE_EMULATOR_HOST;
  assert.throws(() => bindContentCreationGuard(db, policy), /emulator-only/);
});

test('invalid, future or incompatible saved totals fail closed even across a window boundary', async t => {
  local(t);
  const reserve = bindContentCreationGuard(db, policy);
  for (const saved of [undefined, null, {}, ...[
    { count: -1 }, { count: 3 }, { count: 0.5 }, { count: '1' },
    { startMs: 3000 }, { startMs: -1000 }, { startMs: 1 }, { schemaVersion: 2 },
    { windowMs: 500 }, { limit: 1 }, { unexpected: true },
  ].map(patch => ({ ...seed, ...patch }))]) {
    const tx = { get: async () => ({ data: () => saved }) };
    await assert.rejects(reserve(tx, Timestamp.fromMillis(2000)), { code: 'failed-precondition' });
  }
});

test('one shared fixed window rolls at the exact boundary, with no identity or content', async t => {
  local(t);
  const reserve = bindContentCreationGuard(db, policy);
  let state = { ...seed };
  const tx = {
    get: async path => { assert.equal(path, creationWindowPath); return { data: () => state }; },
    update: (path, changes) => { assert.equal(path, creationWindowPath); state = { ...state, ...changes }; },
  };
  await reserve(tx, Timestamp.fromMillis(1999));
  await assert.rejects(reserve(tx, Timestamp.fromMillis(1999)), { code: 'resource-exhausted' });
  assert.deepEqual(state, { ...seed, count: 2 });
  await reserve(tx, Timestamp.fromMillis(2000));
  assert.deepEqual(state, { ...seed, startMs: 2000 });
  await reserve(tx, Timestamp.fromMillis(5401));
  assert.deepEqual(state, { ...seed, startMs: 5000 });
});
