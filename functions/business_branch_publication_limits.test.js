import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Timestamp } from 'firebase-admin/firestore';
import { branchPublicationProfile, branchPublicationIndex, branchPublicationQuery, latestBranchPublication,
  branchPublicationScope, branchPublicationRatePath, validateBranchPublicationRate } from './business_branch_publication_limits.js';
import { nextShoutRate } from './create_shout.js';

test('branch spacing is opt-in DEV only and rollback retains the new semantics', () => {
  assert.equal(branchPublicationProfile({}).enabled, false);
  for (const phase of ['off', 'compatibility', 'active', 'rollback']) {
    const env = { GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE: phase };
    assert.equal(branchPublicationProfile(env).enabled, ['active', 'rollback'].includes(phase));
    assert.equal(branchPublicationProfile(env).capture, phase!=='off');
    assert.equal(branchPublicationProfile({ ...env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }).enabled, false);
    assert.equal(branchPublicationProfile({ ...env, GCLOUD_PROJECT: 'shoutout-production-a1b34' }).enabled, false);
  }
  assert.throws(() => branchPublicationProfile({ SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE: 'typo' }));
  assert.throws(() => branchPublicationProfile({ GCLOUD_PROJECT: 'one', GOOGLE_CLOUD_PROJECT: 'two' }));
});

test('branch ledgers bind both parent incarnations and reject foreign, corrupt or future state', () => {
  const time=Timestamp.fromMillis(123), scope=branchPublicationScope('user','one',time,time);
  const data={schemaVersion:1,mode:'active',...scope,lastAt:time,windowStartedAt:time,count:1,lastEventId:'event'};
  assert.equal(validateBranchPublicationRate(data,scope),data);
  assert.equal(validateBranchPublicationRate(undefined,scope),null);
  for(const patch of [{userId:'other'},{businessLocationId:'two'},{count:51},{mode:'future'},{lastAt:null},{extra:true},{profileCreateTime:Timestamp.fromMillis(124)}])
    assert.throws(()=>validateBranchPublicationRate({...data,...patch},scope));
  assert.notEqual(branchPublicationRatePath(scope),branchPublicationRatePath({...scope,locationCreateTime:Timestamp.fromMillis(124)}));
  assert.notEqual(branchPublicationRatePath(scope),branchPublicationRatePath({...scope,businessLocationId:'two'}));
  assert.throws(()=>branchPublicationScope('u','b',null,time));
});

test('new spacing preserves the existing daily ledger and validates corrupt old state', () => {
  const now = Timestamp.fromMillis(200000), old = { lastAt: now, windowStartedAt: Timestamp.fromMillis(0), count: 7 };
  const ready = nextShoutRate(old, false, now, 'new', { branchLastAt: null });
  assert.equal(ready.count, 8);
  assert(ready.windowStartedAt.isEqual(old.windowStartedAt));
  assert.throws(() => nextShoutRate(old, false, now, 'new', { branchLastAt: now }), e => e.message === 'rate-shout-branch-cooldown');
  assert.equal(nextShoutRate(old, false, Timestamp.fromMillis(320000), 'new', { branchLastAt: now }).count, 8);
  assert.throws(() => nextShoutRate({ ...old, count: 50 }, false, now, 'new', { branchLastAt: null }), e => e.message === 'rate-shout-daily-limit');
  assert.throws(() => nextShoutRate({ ...old, count: 50 }, false, now, 'new', { branchLastAt: now, branchDaily: true }), e => e.message === 'rate-shout-branch-daily-limit');
  assert.throws(() => nextShoutRate({ ...old, count: '7' }, false, now, 'new', { branchLastAt: null }));
  assert.throws(() => nextShoutRate(old, false, now, 'new', { branchLastAt: 'bad' }));
  assert.throws(() => nextShoutRate(old, false, now, 'new'), e => e.message === 'rate-shout-cooldown');
});

test('the exact bounded metadata query has a matching selective index and no status filter', async () => {
  const operations = [], chain = {};
  for (const method of ['where', 'orderBy', 'limit', 'select']) chain[method] = (...args) => { operations.push([method, ...args]); return chain; };
  const db = { collection: name => { assert.equal(name, 'shouts'); return chain; } };
  assert.equal(branchPublicationQuery(db, 'account', 'branch'), chain);
  assert.deepEqual(operations, [['where', 'authorId', '==', 'account'], ['where', 'businessLocationId', '==', 'branch'],
    ['orderBy', 'createdAt', 'desc'], ['limit', 1], ['select', 'createdAt']]);
  const indexes = JSON.parse(readFileSync(new URL('./../docs/plans/BUSINESS_BRANCH_PUBLICATION_INDEX_PLAN.json', import.meta.url))).indexes;
  assert.equal(indexes.filter(i => JSON.stringify(i) === JSON.stringify(branchPublicationIndex)).length, 1);
  const shared = JSON.parse(readFileSync(new URL('./../firestore.indexes.json', import.meta.url)));
  assert.equal(shared.indexes.some(i => JSON.stringify(i) === JSON.stringify(branchPublicationIndex)), false);
  const date = Timestamp.fromMillis(123);
  assert.equal(await latestBranchPublication({ get: async () => ({ empty: true }) }, db, 'account', 'branch'), null);
  assert.equal(await latestBranchPublication({ get: async () => ({ empty: false, docs: [{ get: () => date }] }) }, db, 'account', 'branch'), date);
  await assert.rejects(latestBranchPublication({ get: async () => ({ empty: false, docs: [{ get: () => 'invalid' }] }) }, db, 'account', 'branch'), e => e.code === 'failed-precondition');
});
