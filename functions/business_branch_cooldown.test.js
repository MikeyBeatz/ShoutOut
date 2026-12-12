import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Timestamp } from 'firebase-admin/firestore';
import { branchCooldownProfile, branchCooldownIndex, branchCooldownQuery, latestBranchPublication } from './business_branch_cooldown.js';
import { nextShoutRate } from './create_shout.js';

test('branch spacing is opt-in DEV only and rollback retains the new semantics', () => {
  assert.equal(branchCooldownProfile({}).enabled, false);
  for (const phase of ['off', 'compatibility', 'active', 'rollback']) {
    const env = { GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_BUSINESS_BRANCH_COOLDOWN_PHASE: phase };
    assert.equal(branchCooldownProfile(env).enabled, ['active', 'rollback'].includes(phase));
    assert.equal(branchCooldownProfile({ ...env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }).enabled, false);
    assert.equal(branchCooldownProfile({ ...env, GCLOUD_PROJECT: 'shoutout-production-a1b34' }).enabled, false);
  }
  assert.throws(() => branchCooldownProfile({ SHOUTOUT_BUSINESS_BRANCH_COOLDOWN_PHASE: 'typo' }));
  assert.throws(() => branchCooldownProfile({ GCLOUD_PROJECT: 'one', GOOGLE_CLOUD_PROJECT: 'two' }));
});

test('new spacing preserves the existing daily ledger and validates corrupt old state', () => {
  const now = Timestamp.fromMillis(200000), old = { lastAt: now, windowStartedAt: Timestamp.fromMillis(0), count: 7 };
  const ready = nextShoutRate(old, false, now, 'new', { branchLastAt: null });
  assert.equal(ready.count, 8);
  assert(ready.windowStartedAt.isEqual(old.windowStartedAt));
  assert.throws(() => nextShoutRate(old, false, now, 'new', { branchLastAt: now }), e => e.message === 'rate-shout-branch-cooldown');
  assert.equal(nextShoutRate(old, false, Timestamp.fromMillis(320000), 'new', { branchLastAt: now }).count, 8);
  assert.throws(() => nextShoutRate({ ...old, count: 50 }, false, now, 'new', { branchLastAt: null }), e => e.message === 'rate-shout-daily-limit');
  assert.throws(() => nextShoutRate({ ...old, count: '7' }, false, now, 'new', { branchLastAt: null }));
  assert.throws(() => nextShoutRate(old, false, now, 'new', { branchLastAt: 'bad' }));
  assert.throws(() => nextShoutRate(old, false, now, 'new'), e => e.message === 'rate-shout-cooldown');
});

test('the exact bounded metadata query has a matching committed index and no status filter', async () => {
  const operations = [], chain = {};
  for (const method of ['where', 'orderBy', 'limit', 'select']) chain[method] = (...args) => { operations.push([method, ...args]); return chain; };
  const db = { collection: name => { assert.equal(name, 'shouts'); return chain; } };
  assert.equal(branchCooldownQuery(db, 'account', 'branch'), chain);
  assert.deepEqual(operations, [['where', 'authorId', '==', 'account'], ['where', 'businessLocationId', '==', 'branch'],
    ['orderBy', 'createdAt', 'desc'], ['limit', 1], ['select', 'createdAt']]);
  const indexes = JSON.parse(readFileSync(new URL('./../firestore.indexes.json', import.meta.url))).indexes;
  assert.equal(indexes.filter(i => JSON.stringify(i) === JSON.stringify(branchCooldownIndex)).length, 1);
  const date = Timestamp.fromMillis(123);
  assert.equal(await latestBranchPublication({ get: async () => ({ empty: true }) }, db, 'account', 'branch'), null);
  assert.equal(await latestBranchPublication({ get: async () => ({ empty: false, docs: [{ get: () => date }] }) }, db, 'account', 'branch'), date);
  await assert.rejects(latestBranchPublication({ get: async () => ({ empty: false, docs: [{ get: () => 'invalid' }] }) }, db, 'account', 'branch'), e => e.code === 'failed-precondition');
});
