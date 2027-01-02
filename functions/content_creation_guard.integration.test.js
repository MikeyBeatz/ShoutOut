import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { creationWindowPath } from './content_creation_guard.js';
import { createShoutOperation } from './create_shout.js';
import { createCommentOperation } from './create_comment.js';
import { createPrivateReplyOperation } from './create_private_reply.js';
import { currentLegalPolicy } from './legal_policy.js';
import { operationTestKey } from './test_helpers.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'creation-window-tests') : null;
const db = app && getFirestore(app);
const windowRef = db && db.doc(creationWindowPath);
after(async () => {
  if (app) {
    await windowRef.delete();
    await db.terminate();
    await deleteApp(app);
  }
});

const startMs = Date.parse('2026-12-01T10:00:00Z');
const creationPolicy = { windowMs: 60000, limit: 2 };
const windowState = count => ({ schemaVersion: 1, startMs, count, ...creationPolicy });
const options = { creationPolicy, businessPromoEnabled: false, businessBranchPremiumEnabled: true };
const full = { code: 'resource-exhausted', message: 'content-creation-window-full' };

async function fixture() {
  const owner = randomUUID(), shoutId = randomUUID();
  const batch = db.batch();
  batch.set(db.doc(`users/${owner}`), { nickname: 'Owner' });
  batch.set(db.doc(`shouts/${shoutId}`), { authorId: owner, title: 'Target', status: 'active',
    commentsCount: 0, expiresAt: Timestamp.fromMillis(startMs + 3600000) });
  function actor(action, operation, data) {
    const uid = randomUUID();
    batch.set(db.doc(`users/${uid}`), { nickname: 'Tester', avatarId: 'avatar_01',
      avatarBackgroundStart: 1, avatarBackgroundEnd: 2, avatarGradientDirection: 'horizontal' });
    batch.set(db.doc(`users/${uid}/legal/${currentLegalPolicy().acceptanceDocument}`), {});
    const request = { auth: { uid, token: { email_verified: true, email: 'lab@example.test' } },
      app: { appId: 'test-app' }, data: { idempotencyKey: operationTestKey(action, new Date(startMs)), text: 'Test', ...data } };
    return {
      run: (overrides = {}, offset = 0, patch = {}) => operation({ ...request, data: { ...request.data, ...patch } },
        db, () => new Date(startMs + offset), { ...options, ...overrides }),
      rate: db.doc(`rateLimits/${uid}/actions/${action}`),
      receipts: db.collection('serverOperations').where('userId', '==', uid),
    };
  }
  const shout = actor('shout', createShoutOperation, { title: 'Test', categories: ['Dotaz'],
    durationMinutes: 2880, location: { latitude: 50, longitude: 14 } });
  const comment = actor('comment', createCommentOperation, { shoutId });
  const reply = actor('privateReply', createPrivateReplyOperation, { shoutId, targetType: 'shout' });
  await batch.commit();
  return { shout, comment, reply, target: db.doc(`shouts/${shoutId}`), notices: db.collection(`users/${owner}/notifications`) };
}

test('three accounts and three operation types compete for the same last two slots', { skip: !enabled }, async () => {
  const { shout, comment, reply, target, notices } = await fixture();
  await windowRef.set(windowState(0));
  const actors = [shout, comment, reply];
  const outcomes = await Promise.allSettled(actors.map(actor => actor.run()));
  const accepted = index => Number(outcomes[index].status === 'fulfilled');
  assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 2);
  assert.deepEqual((await windowRef.get()).data(), windowState(2));
  for (const [i, actor] of actors.entries()) {
    if (accepted(i)) assert.deepEqual(await actor.run(), outcomes[i].value);
    else assert.equal(outcomes[i].reason.message, full.message);
    assert.equal((await actor.receipts.get()).size, accepted(i));
    assert.equal((await actor.rate.get()).get('count') ?? 0, accepted(i));
  }
  assert.equal((await target.get()).get('commentsCount'), accepted(1));
  assert.equal((await target.collection('comments').get()).size, accepted(1));
  assert.equal((await target.collection('privateReplies').get()).size, accepted(2));
  assert.equal((await notices.get()).size, accepted(1) + accepted(2));
  const denied = actors[outcomes.findIndex(item => item.status === 'rejected')];
  await assert.rejects(denied.run({}, 59999), full);
  await denied.run({}, 60000);
  assert.deepEqual((await windowRef.get()).data(), { ...windowState(1), startMs: startMs + 60000 });
});

test('duplicate submissions cost one slot per operation and individual cooldowns remain independent', { skip: !enabled }, async () => {
  const { shout, comment, reply } = await fixture();
  for (const actor of [shout, comment, reply]) {
    await windowRef.set(windowState(0));
    const [first, second] = await Promise.all([actor.run(), actor.run()]);
    assert.deepEqual(first, second);
    await assert.rejects(actor.run({}, 0, { text: 'Conflict' }), { code: 'already-exists' });
    await assert.rejects(actor.run({}, 0, { idempotencyKey: operationTestKey('cooldown', new Date(startMs)) }),
      error => error.code === 'resource-exhausted' && error.message.endsWith('-cooldown'));
    assert.deepEqual((await windowRef.get()).data(), windowState(1));
  }
});

test('disabled paths ignore missing state, and callers cannot supply or bypass the policy', { skip: !enabled }, async () => {
  const { shout, comment, reply } = await fixture();
  await windowRef.delete();
  for (const actor of [shout, comment, reply]) {
    await assert.rejects(actor.run(), { code: 'failed-precondition', message: 'invalid-content-creation-window' });
    await assert.rejects(actor.run({}, 0, { creationPolicy: null }), { code: 'invalid-argument' });
    assert.equal((await actor.rate.get()).exists, false);
    const result = await actor.run({ creationPolicy: undefined });
    assert.deepEqual(await actor.run(), result);
  }
  assert.equal((await windowRef.get()).exists, false);
});

test('a later failure rolls back the aggregate, rate, source and receipt together', { skip: !enabled }, async () => {
  const { shout } = await fixture();
  await windowRef.set(windowState(1));
  let id;
  const indexWriter = { async prepare(tx, key, before, after, plan) {
    assert.equal(plan.additionalWrites, 3);
    id = key;
    return { apply() { throw new Error('injected-index-failure'); } };
  } };
  await assert.rejects(shout.run({ indexWriter }), /injected-index-failure/);
  assert.deepEqual((await windowRef.get()).data(), windowState(1));
  assert.equal((await db.doc(`shouts/${id}`).get()).exists, false);
  assert.equal((await shout.rate.get()).exists, false);
  assert.equal((await shout.receipts.get()).empty, true);
  assert.equal((await shout.run()).shoutId, id);
  assert.deepEqual((await windowRef.get()).data(), windowState(2));
});
