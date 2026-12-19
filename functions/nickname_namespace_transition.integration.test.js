import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { initialNicknameNamespaceTransition } from './nickname_namespace_epoch.js';
import { buildNicknameNamespaceTransitionPlan, beginNicknameNamespaceTransition, stepNicknameNamespaceTransition,
  finishNicknameNamespaceTransition, pauseNicknameNamespaceTransition } from './nickname_namespace_transition.js';
import { operationTestKey } from './test_helpers.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'nickname-namespace-transition') : null;
const db = app ? getFirestore(app) : null;
after(async () => { if (db) { await db.terminate();await deleteApp(app); } });
async function fixture(t, count = 2) {
  // This audit covers entire collections. Its synthetic local fixture must be
  // isolated, never filtered to a prefix and then presented as full coverage.
  assert.equal(db.projectId, 'shoutout-rules-test');assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  for (const collection of ['users', 'publicProfiles', 'nicknames']) await db.recursiveDelete(db.collection(collection));
  await db.doc('nicknameAuthorityControl/current').delete();
  const suffix = randomUUID().replaceAll('-', '').slice(0, 8), clock = () => new Date(Date.now() + 2000), ids = [], receiptRefs = [];
  const original = new Map(), avatar = { avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'horizontal' };
  for (let i = 0;i < count;i++) {
    const uid = `synthetic_namespace_${suffix}_${i}`, nickname = `Synth_${suffix}_${i}`, key = nickname.toLowerCase(), at = Timestamp.fromMillis(Date.now() - 86400000);
    const user = { nickname, nicknameLower: key, createdAt: at, nicknameChangedAt: at, nicknameChangeCount: 0, ...avatar };
    const pub = { nickname, ...avatar }, claim = { uid, nickname, nicknameLower: key, createdAt: at };
    const batch = db.batch();batch.create(db.doc(`users/${uid}`), user);batch.create(db.doc(`publicProfiles/${uid}`), pub);batch.create(db.doc(`nicknames/${key}`), claim);await batch.commit();
    ids.push({ uid, nickname, key });original.set(uid, { user, pub, claim });
  }
  const plan = buildNicknameNamespaceTransitionPlan({ projectId: db.projectId, sourceCommit: 'a'.repeat(40), operationKey: operationTestKey(suffix, clock()) });
  const options = { apply: true, approvedDigest: plan.digest, clock,
    verifyAuthority: async () => ({ projectId: db.projectId, sourceCommit: plan.sourceCommit, compatibleWriterEpoch: 1,
      rulesGateClosed: true, drained: true, emulator: true, live: false }) };
  const control = () => db.doc('nicknameAuthorityControl/current').get();
  const step = (expectedCheckpoint, extra = {}) => stepNicknameNamespaceTransition(db, plan, { ...options, expectedCheckpoint, ...extra });
  const audit = async (checkpoint, pageSize = 1) => {
    let current = checkpoint;
    for (let i = 0;i < 1000;i++) {
      const state = (await control()).get('transition');
      if (Object.values(state.done).every(Boolean)) return current;
      const result = await step(current, { pageSize });assert(result.processed <= 50);assert(result.writes <= 450);current = result.checkpoint;
    }
    assert.fail('bounded synthetic audit did not finish');
  };
  t.after(async () => {
    const receipts = await db.collection('serverOperations').where('planDigest', '==', plan.digest).get();receiptRefs.push(...receipts.docs.map(row => row.ref));
    for (const { uid, key } of ids) for (const path of [`users/${uid}`, `publicProfiles/${uid}`, `nicknames/${key}`]) await db.doc(path).delete();
    for (const ref of receiptRefs) await ref.delete();await db.doc('nicknameAuthorityControl/current').delete();
  });
  const purge = async ({ uid, key }) => db.runTransaction(async tx => {
    const ref = db.doc('nicknameAuthorityControl/current'), snapshot = await tx.get(ref), revision = snapshot.get('namespaceRevision') + 1;
    tx.delete(db.doc(`users/${uid}`));tx.delete(db.doc(`publicProfiles/${uid}`));tx.delete(db.doc(`nicknames/${key}`));
    tx.update(ref, { namespaceRevision: revision, transition: initialNicknameNamespaceTransition(plan.digest, revision), coverageAudited: false });
  });
  return { ids, plan, options, original, control, step, audit, purge, begin: () => beginNicknameNamespaceTransition(db, plan, options) };
}
test('fenced adoption resumes exact pages, preserves source fields and only activates complete three-collection coverage', { skip: !enabled }, async t => {
  const f = await fixture(t), began = await f.begin();assert.equal((await f.control()).get('mode'), 'paused');
  assert.equal((await f.control()).get('registrationCancellationVersion'), 1);
  await assert.rejects(finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: began.checkpoint }), /coverage-incomplete/);
  const first = await f.step(began.checkpoint, { pageSize: 1 });assert.equal(first.kinds.adopt, 1);assert.equal(first.writes, 4);
  const firstSource = await db.doc(`users/${f.ids[0].uid}`).get(), updatedAt = firstSource.updateTime;
  const replay = await f.step(began.checkpoint, { pageSize: 1 });assert.equal(replay.replay, true);assert.equal(replay.checkpoint, first.checkpoint);
  assert((await firstSource.ref.get()).updateTime.isEqual(updatedAt));
  await assert.rejects(f.step(began.checkpoint, { pageSize: 2 }), /checkpoint-changed/);
  const checkpoint = (await f.control()).get('transition.checkpoint'), end = await f.audit(checkpoint);
  await assert.rejects(f.step(began.checkpoint, { pageSize: 1 }), /checkpoint-changed/);
  const ready = await finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: end });assert.equal(ready.ready, true);
  assert.deepEqual(ready.counts, { users: 2, publicProfiles: 2, nicknames: 2 });
  assert.equal((await finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: end })).replay, true);
  for (const { uid, key } of f.ids) {
    const [user, pub, claim] = await db.getAll(db.doc(`users/${uid}`), db.doc(`publicProfiles/${uid}`), db.doc(`nicknames/${key}`));
    assert.deepEqual(user.data(), { ...f.original.get(uid).user, nicknameNormalizationVersion });assert.deepEqual(pub.data(), f.original.get(uid).pub);
    assert.deepEqual(claim.data(), { ...f.original.get(uid).claim, normalizationVersion: nicknameNormalizationVersion });
  }
  const paused = await pauseNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: ready.checkpoint });assert.equal(paused.paused, true);
  assert.equal((await f.control()).get('mode'), 'paused');assert.equal((await f.control()).get('registrationCancellationVersion'), 1);
  assert.equal((await pauseNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: ready.checkpoint })).replay, true);
  await assert.rejects(f.step(paused.checkpoint), /not-building/);
});
test('two namespace mutations during auditing invalidate both old pages and the final readiness checkpoint', { skip: !enabled }, async t => {
  const f = await fixture(t, 3), began = await f.begin(), first = await f.step(began.checkpoint, { pageSize: 1 });
  await f.purge(f.ids[0]);await assert.rejects(f.step(first.checkpoint, { pageSize: 1 }), /checkpoint-changed/);
  const state = (await f.control()).get('transition');assert.equal(state.epoch, 1);assert.deepEqual(state.counts, { users: 0, publicProfiles: 0, nicknames: 0 });
  const oldComplete = await f.audit(state.checkpoint);await f.purge(f.ids[1]);
  await assert.rejects(finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: oldComplete }), /checkpoint-changed/);
  const restarted = (await f.control()).get('transition');assert.equal(restarted.epoch, 2);
  const end = await f.audit(restarted.checkpoint), ready = await finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: end });
  assert.deepEqual(ready.counts, { users: 1, publicProfiles: 1, nicknames: 1 });assert.equal(ready.epoch, 2);
});
test('a collision, orphan public source or extra claim prevents ready without deleting or guessing ownership', { skip: !enabled }, async t => {
  const f = await fixture(t, 2), first = f.ids[0], second = f.ids[1];
  await db.doc(`users/${second.uid}`).update({ nickname: first.nickname, nicknameLower: first.key });
  await db.doc(`publicProfiles/${second.uid}`).update({ nickname: first.nickname });
  const before = await db.doc(`nicknames/${first.key}`).get(), began = await f.begin(), end = await f.audit(began.checkpoint);
  assert((await f.control()).get('transition.issues') > 0);
  await assert.rejects(finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: end }), /coverage-incomplete/);
  assert.equal((await f.control()).get('mode'), 'paused');assert.equal((await before.ref.get()).get('uid'), first.uid);
  assert.equal((await db.doc(`nicknames/${second.key}`).get()).get('uid'), second.uid);
});
test('50 source rows are bounded and exact-page EOF needs a following empty page', { skip: !enabled }, async t => {
  const f = await fixture(t, 50), began = await f.begin(), first = await f.step(began.checkpoint, { pageSize: 50 });
  assert.equal(first.processed, 50);assert.equal(first.writes, 151);assert.equal((await f.control()).get('transition.done.users'), false);
  const empty = await f.step(first.checkpoint, { pageSize: 50 });assert.equal(empty.processed, 0);assert.equal(empty.writes, 1);
  assert.equal((await f.control()).get('transition.done.users'), true);
  const end = await f.audit(empty.checkpoint, 50), ready = await finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: end });
  assert.deepEqual(ready.counts, { users: 50, publicProfiles: 50, nicknames: 50 });
});
test('missing compatible-writer proof and a foreign plan cannot fence or reactivate any namespace', { skip: !enabled }, async t => {
  const f = await fixture(t, 0);
  await assert.rejects(beginNicknameNamespaceTransition(db, f.plan, { ...f.options, verifyAuthority: async () => ({ live: false }) }), /fence-unproved/);
  assert.equal((await f.control()).exists, false);const began = await f.begin();
  const changed = buildNicknameNamespaceTransitionPlan({ ...f.plan, sourceCommit: 'b'.repeat(40) });
  await assert.rejects(beginNicknameNamespaceTransition(db, changed, { ...f.options, approvedDigest: changed.digest,
    verifyAuthority: async () => ({ projectId: db.projectId, sourceCommit: changed.sourceCommit, compatibleWriterEpoch: 1,
      rulesGateClosed: true, drained: true, emulator: true, live: false }) }), /control-changed/);
  const end = await f.audit(began.checkpoint), ready = await finishNicknameNamespaceTransition(db, f.plan, { ...f.options, expectedCheckpoint: end });
  assert.deepEqual(ready.counts, { users: 0, publicProfiles: 0, nicknames: 0 });
});
