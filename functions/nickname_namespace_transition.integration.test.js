import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { accountDeletionJobRef } from './account_deletion_job.js';
import { accountPurgeJobRef, initialAccountPurgeJob } from './account_purge_guard.js';
import { maskDeletedAccountPublicIdentity } from './account_public_identity.js';
import { retainedFixtureDigest } from './nickname_retained_fixture.js';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { initialNicknameNamespaceTransition } from './nickname_namespace_epoch.js';
import { buildNicknameNamespaceTransitionPlan, beginNicknameNamespaceTransition, stepNicknameNamespaceTransition,
  finishNicknameNamespaceTransition, pauseNicknameNamespaceTransition } from './nickname_namespace_transition.js';
import { operationTestKey } from './test_helpers.js';
import { inspectMissingNicknameProfile, repairMissingNicknameProfile } from './nickname_reconciliation.js';
import { nicknameCancellationRef } from './nickname_identity.js';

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
async function recovery(t, count = 1) {
  const f = await fixture(t, count);
  const born = Date.now() - 3 * 86400000;
  const options = { ...f.options, readMockUser: async uid => ({uid, disabled: false, emailVerified: true,
    metadata: {creationTime: new Date(born).toUTCString()}}) };
  for (const {uid} of f.ids) await db.doc('publicProfiles/' + uid).delete();
  const {uid, key} = f.ids[0];
  const inspect = (id = uid, override = {}) => inspectMissingNicknameProfile(db, f.plan, id, {...options, ...override});
  const repair = (proof, id = uid, override = {}) => repairMissingNicknameProfile(db, f.plan, id, proof, {...options, ...override});
  const user = db.doc('users/' + uid), claim = db.doc('nicknames/' + key), pub = db.doc('publicProfiles/' + uid);
  return {...f, uid, key, inspect, repair, user, pub, claim, options};
}

test('ten missing profiles recover with limited public fields, reset coverage and allow a fresh three-way audit', {skip: !enabled}, async t => {
  const f = await recovery(t, 10), role = db.doc('accountRoles/' + f.uid);
  t.after(() => role.delete());
  await role.create({role: 'business', level: 2});
  await f.user.update({email: 'private@example.test', themeMode: 'dark', publicRole: 'owner'});
  const before = await f.user.get(), claim = await f.claim.get();
  const first = await f.begin();
  const step = await f.step(first.checkpoint, {pageSize: 10});
  assert.equal(step.issues, 10);
  for (const {uid} of f.ids) {
    const observed = await f.inspect(uid);
    assert.deepEqual(Object.keys(observed).sort(), ['checkpoint', 'digest', 'epoch']);
    assert.equal((await f.repair(observed, uid)).writes, 2);
  }
  assert.deepEqual((await f.pub.get()).data(), {...f.original.get(f.uid).pub, publicRole: 'business'});
  assert((await f.user.get()).updateTime.isEqual(before.updateTime));
  assert((await f.claim.get()).updateTime.isEqual(claim.updateTime));
  const control = await f.control();
  assert.equal(control.get('namespaceRevision'), 10);
  assert.equal(control.get('transition.issues'), 0);
  assert.equal(control.get('coverageAudited'), false);
  await assert.rejects(f.step(step.checkpoint), /checkpoint-changed/);
  const end = await f.audit(control.get('transition.checkpoint'), 10);
  const ready = await finishNicknameNamespaceTransition(db, f.plan, {...f.options, expectedCheckpoint: end});
  assert.deepEqual(ready.counts, {users: 10, publicProfiles: 10, nicknames: 10});
  await assert.rejects(f.inspect(), /not-paused/);
});

test('two repairs create one document, repeat confirms only, an old plan cannot recreate a removed profile', {skip: !enabled}, async t => {
  const f = await recovery(t);
  await f.begin();
  const proof = await f.inspect();
  const results = await Promise.all([f.repair(proof), f.repair(proof)]);
  assert.deepEqual(results.map(r => r.writes).sort(), [0, 2]);
  const before = await f.pub.get();
  assert.equal((await f.repair(JSON.parse(JSON.stringify(proof)))).status, 'present');
  assert((await f.pub.get()).updateTime.isEqual(before.updateTime));
  await f.pub.update({nickname: 'Changed'});
  await assert.rejects(f.repair(proof), /already-exists/);
  assert.equal((await f.pub.get()).get('nickname'), 'Changed');
  await f.pub.delete();
  await assert.rejects(f.repair(proof), /checkpoint-changed/);
  const changed = (await f.control()).get('transition');
  await assert.rejects(f.repair({...proof, checkpoint: changed.checkpoint, epoch: changed.epoch}), /source-changed/);
  assert.equal((await f.pub.get()).exists, false);
  assert.equal((await f.control()).get('namespaceRevision'), 1);
});

test('intervening registration, source edits, conflicting owners and account deletion stop recovery atomically', {skip: !enabled}, async t => {
  const f = await recovery(t), request = db.doc('accountDeletionRequests/' + f.uid), other = db.doc('users/another_' + f.uid);
  const duplicate = db.doc('nicknames/another_' + f.key);
  t.after(async () => {for (const ref of [request, other, duplicate]) await ref.delete();});
  await f.begin();
  const proof = await f.inspect();
  await f.pub.create(f.original.get(f.uid).pub);
  await assert.rejects(f.repair(proof), /already-exists/);
  await f.pub.delete();
  await other.create({nicknameLower: f.key});
  await assert.rejects(f.repair(proof), /ambiguous-owner/);
  await other.delete();
  await duplicate.create({uid: f.uid});
  await assert.rejects(f.repair(proof), /unproved-pair/);
  await duplicate.delete();
  await f.user.update({avatarBackgroundStart: 'aqua'});
  await assert.rejects(f.repair(proof), /source-changed/);
  const fresh = await f.inspect();
  await request.create({userId: f.uid, status: 'pending'});
  await assert.rejects(f.repair(fresh), /deleting/);
  await request.delete();
  await f.claim.update({uid: 'other'});
  await assert.rejects(f.repair(fresh), /unproved-pair/);
  assert.equal((await f.pub.get()).exists, false);
  assert.equal((await f.control()).get('namespaceRevision'), 0);
});

test('missing proof, changed Auth, archive drift, cancellation, invalid role and unverified fence stop the write', {skip: !enabled}, async t => {
  const f = await recovery(t), archive = db.doc('archiveIdentityCurrent/' + f.uid), role = db.doc('accountRoles/' + f.uid);
  const record = await f.options.readMockUser(f.uid), born = Date.parse(record.metadata.creationTime);
  const cancel = nicknameCancellationRef(db, f.uid, born);
  t.after(async () => {for (const ref of [archive, role, cancel]) await ref.delete();});
  await assert.rejects(inspectMissingNicknameProfile({projectId: 'shoutout-dev-46c81'}, f.plan, f.uid, f.options), /local-only/);
  await assert.rejects(f.inspect(), /control|checkpoint/);
  await f.begin();
  const proof = await f.inspect();
  await assert.rejects(f.repair(proof, f.uid, {verifyAuthority: async () => ({})}), /fence-unproved/);
  await assert.rejects(f.repair(proof, f.uid, {apply: false}), /authority-required/);
  await assert.rejects(f.repair(proof, f.uid, {clock: () => new Date(Date.now() + 8 * 86400000)}), /operation-expired/);
  await assert.rejects(f.repair(proof, f.uid, {readMockUser: async () => null}), /auth-origin/);
  await assert.rejects(f.repair(proof, f.uid, {readMockUser: async () => ({...record, disabled: true})}), /auth-origin/);
  await assert.rejects(f.repair(proof, f.uid, {readMockUser: async () => ({...record,
    metadata: {creationTime: new Date(born + 1000).toUTCString()}})}), /source-changed/);
  await archive.create({profileCreateTime: (await f.user.get()).createTime, authCreatedAtMillis: born + 1});
  await assert.rejects(f.repair(proof), /archive-origin/);
  await archive.delete();
  await cancel.create({action: 'cancelNicknameRegistration'});
  await assert.rejects(f.repair(proof), /cancelled/);
  await cancel.delete();
  await role.create({role: 'owner', level: 1});
  await assert.rejects(f.repair(proof), /role-state-invalid/);
  assert.equal((await f.pub.get()).exists, false);
  assert.equal((await f.control()).get('namespaceRevision'), 0);
});

test('deleting ten legacy accounts without public profiles holds all names and resets an unfinished audit', {skip: !enabled}, async t => {
  const f = await recovery(t, 10), first = await f.begin();
  const stale = await f.step(first.checkpoint, {pageSize: 10});
  assert.equal(stale.issues, 10);
  const auth = {getUser: async () => { throw Object.assign(Error(), {code: 'auth/user-not-found'}); }};
  for (const {uid, key} of f.ids) {
    const request = db.doc('accountDeletionRequests/' + uid);
    t.after(() => request.delete());
    await request.create({userId: uid, status: 'pending'});
    const identity = {projectId: db.projectId, userId: uid, requestCreateTime: (await request.get()).createTime};
    const claim = db.doc('nicknames/' + key), before = await claim.get();
    const result = await maskDeletedAccountPublicIdentity(identity, db, auth, {clock: f.options.clock,
      transactionGuard: async (_tx, change) => {
        assert.equal(change.reservationKey, key);
        return () => {};
      }});
    assert.equal(result.changed, true);
    assert.deepEqual((await db.doc('publicProfiles/' + uid).get()).data(), {schemaVersion: 1, accountStatus: 'deleted'});
    assert((await claim.get()).updateTime.isEqual(before.updateTime));
    await assert.rejects(f.inspect(uid), /deleting/);
  }
  await assert.rejects(f.step(stale.checkpoint), /checkpoint-changed/);
  const state = (await f.control()).get('transition');
  assert.equal(state.epoch, 10);
  const end = await f.audit(state.checkpoint, 10);
  assert.equal((await f.control()).get('transition.kinds.retained'), 30);
  assert.equal((await finishNicknameNamespaceTransition(db, f.plan, {...f.options, expectedCheckpoint: end})).ready, true);
});

async function lateFixture(t, count = 1, active = 0) {
  const f = await fixture(t, count + active);
  const refs = [];
  for (const {uid, key} of f.ids.slice(0, count)) {
    const user = db.doc('users/' + uid), claim = db.doc('nicknames/' + key), pub = db.doc('publicProfiles/' + uid);
    // Both the normalized key and reservation were missing before the repair.
    await user.update({nicknameLower: FieldValue.delete()});
    await claim.delete();
    const request = db.doc('accountDeletionRequests/' + uid);
    await request.create({userId: uid, status: 'pending'});
    const identity = {projectId: db.projectId, userId: uid, requestCreateTime: (await request.get()).createTime};
    const main = accountDeletionJobRef(db, identity), purge = accountPurgeJobRef(db, identity);
    t.after(async () => {await Promise.all([request.delete(), main.delete(), purge.delete()]);});
    const scheduled = initialAccountPurgeJob(identity, identity.requestCreateTime);
    await purge.create(scheduled);
    await main.create({...identity, schemaVersion: 5, phase: 'needs-review', retentionPurgeEnabled: true,
      createdAt: identity.requestCreateTime, retainUntil: scheduled.retainUntil});
    await delay(5);
    await request.update({authDeletionConfirmedAt: Timestamp.now()});
    await delay(5);
    const at = Timestamp.now();
    await delay(5);
    const batch = db.batch();
    batch.update(user, {nicknameLower: key});
    batch.create(claim, {...f.original.get(uid).claim, createdAt: at});
    await batch.commit();
    await delay(5);
    await pub.set({schemaVersion: 1, accountStatus: 'deleted'});
    const masked = (await pub.get()).updateTime;
    await main.update({phase: 'content-archived', reservationKey: key, publicIdentityMaskedAt: masked, updatedAt: masked, lastErrorCode: null});
    refs.push([user, pub, claim, request, main, purge]);
    const [updated, created] = await db.getAll(user, claim);
    assert(updated.updateTime.isEqual(created.createTime), 'fixture must model a single atomic repair');
  }
  const digest = async () => retainedFixtureDigest(db.projectId, await db.getAll(...refs[0]));
  const proofDigest = await digest();
  const plan = buildNicknameNamespaceTransitionPlan({...f.plan, retainedFixture: {uid: f.ids[0].uid, proofDigest}});
  const options = {...f.options, approvedDigest: plan.digest, reviewedFixtureDigest: proofDigest, readMockUser: async () => null};
  const begin = extra => beginNicknameNamespaceTransition(db, plan, {...options, ...extra});
  const step = expectedCheckpoint => stepNicknameNamespaceTransition(db, globalThis.structuredClone(plan), {...options, expectedCheckpoint});
  const finish = expectedCheckpoint => finishNicknameNamespaceTransition(db, plan, {...options, expectedCheckpoint});
  return {...f, plan, options, refs, digest, begin, step, finish};
}

async function devFixture(t) {
  const {membership, rehearseNicknameDev} = await import('../tools/nickname_dev.mjs');
  const f = await lateFixture(t, 1, 2);
  // The DEV path uses Firestore readTime, not the fixture's future clock.
  const plan = buildNicknameNamespaceTransitionPlan({...f.plan,
    operationKey: operationTestKey('dev_' + f.ids[0].uid, new Date(Date.now() - 5000))});
  const scope = {active: 2, held: 1};
  for (const name of ['users','publicProfiles','nicknames']) {
    scope[name] = membership((await db.collection(name).orderBy('__name__').get()).docs);
  }
  const run = (action, onPage, confirm = async () => {}) =>
    rehearseNicknameDev(db, {...plan, scope}, action, confirm, onPage);
  return {...f, run};
}

test('bounded DEV transition adopts once, rechecks all pages and never retains cursors', {skip: !enabled}, async t => {
  const f = await devFixture(t);
  assert.equal((await f.run('inspect')).phase, 'absent');
  await assert.rejects(f.run('adopt', p => { if (p.writes) throw Error('lost-response'); }), /lost-response/);
  const saved = await f.control();
  assert.equal(saved.get('mode'), 'paused');
  assert.equal((await f.run('adopt')).results.reduce((n,r) => n + r.writes,0),0);
  assert.equal((await f.run('activate')).phase,'ready');
  const done = await f.control();
  assert.equal(done.get('transition.kinds.current'),6);
  assert.equal(done.get('transition.kinds.retained'),3);
  assert.deepEqual(done.get('transition.cursors'), {users:null, publicProfiles:null, nicknames:null});
  assert.equal((await f.run('activate')).phase,'ready');
  assert.equal((await f.run('verify')).phase,'ready');
  assert.equal((await f.run('pause')).phase,'paused');
  await assert.rejects(f.run('activate'), /not-prepared/);
  assert.equal(await f.digest(), f.plan.retainedFixture.proofDigest);
});

test('bounded DEV transition stops on ownership, proof or revision drift', {skip: !enabled}, async t => {
  const f = await devFixture(t);
  await assert.rejects(f.run('adopt', null, async () => { throw Error('proof'); }), /proof/);
  const ref = db.doc('nicknames/' + f.ids[1].key);
  await ref.update({uid:f.ids[2].uid});
  await assert.rejects(f.run('adopt'), /classification|population/);
  assert.equal((await f.control()).exists,false);
  await ref.update({uid:f.ids[1].uid});
  await f.run('adopt');
  await assert.rejects(f.run('activate', async p => {
    if (p.collection === 'users') await f.purge(f.ids[1]);
  }), /revision-changed/);
  assert.equal((await f.control()).get('mode'),'paused');
});

test('one reviewed late fixture is held read-only across three collections and restart, never adopted', {skip: !enabled}, async t => {
  const f = await lateFixture(t);
  await assert.rejects(f.begin({readMockUser: async () => ({})}), /fixture-unproved/);
  await assert.rejects(f.begin({readMockUser: async () => undefined}), /fixture-unproved/);
  await assert.rejects(f.begin({reviewedFixtureDigest: undefined}), /fixture-unproved/);
  await assert.rejects(f.begin({approvedDigest: 'a'.repeat(64)}), /authority-required/);
  await assert.rejects(f.begin({clock: () => new Date(Date.now() + 61 * 86400000)}), /fixture-changed/);
  assert.equal((await f.control()).exists, false);
  const first = await f.begin(), users = await f.step(first.checkpoint);
  assert.equal((await f.step(first.checkpoint)).replay, true);
  const reopened = await f.begin();
  assert.equal(reopened.checkpoint, users.checkpoint);
  const pub = await f.step(reopened.checkpoint), claims = await f.step(pub.checkpoint);
  for (const page of [users, pub, claims]) {
    assert.equal(page.kinds.retained, 1);
    assert.equal(page.writes, 1); // checkpoint only
  }
  const ready = await f.finish(claims.checkpoint);
  assert.equal(ready.ready, true);
  assert.equal((await f.finish(claims.checkpoint)).replay, true);
  assert.equal(await f.digest(), f.plan.retainedFixture.proofDigest);
});

test('one proof never covers a second late account', {skip: !enabled}, async t => {
  const f = await lateFixture(t, 2);
  let state = await f.begin();
  for (let i = 0; i < 3; i++) state = await f.step(state.checkpoint);
  assert.equal((await f.control()).get('transition.issues'), 3);
  await assert.rejects(f.finish(state.checkpoint), /coverage-incomplete/);
});

test('a concurrent purge or a rewritten reservation invalidates the proof even after the last page', {skip: !enabled}, async t => {
  for (const index of [2, 4, 5]) {
    const f = await lateFixture(t);
    let state = await f.begin();
    for (let i = 0; i < 3; i++) state = await f.step(state.checkpoint);
    const ref = f.refs[0][index];
    if (index === 5) {
      // Start cleanup between the Auth observation and the final transaction.
      await assert.rejects(finishNicknameNamespaceTransition(db, f.plan, {...f.options, expectedCheckpoint: state.checkpoint,
        readMockUser: async () => {
          await ref.update({phase: 'purging', ingressClosedAt: (await ref.get()).get('retainUntil')});
          return null;
        }}), /fixture-changed/);
    } else if (index === 4) {
      // Even if all eligibility fields still agree, this is a new revision.
      await ref.update({unrelated: true});
      await assert.rejects(f.finish(state.checkpoint), /fixture-changed-version/);
    } else {
      const saved = await ref.get();
      await ref.delete();await ref.create(saved.data());
      await assert.rejects(f.finish(state.checkpoint), /fixture-changed/);
    }
    assert.equal((await f.control()).get('mode'), 'paused');
    await pauseNicknameNamespaceTransition(db, f.plan, {...f.options, expectedCheckpoint: state.checkpoint});
  }
});

test('a plan cannot transfer its reviewed fixture to a different source or UID', {skip: !enabled}, async t => {
  const f = await lateFixture(t);
  const proof = f.plan.retainedFixture;
  assert.throws(() => buildNicknameNamespaceTransitionPlan({...f.plan, projectId: 'shoutout-dev-46c81'}), /transition-plan/);
  assert.throws(() => buildNicknameNamespaceTransitionPlan({...f.plan, retainedFixture: [proof]}), /fixture-plan/);
  await assert.rejects(beginNicknameNamespaceTransition(db, {...f.plan, sourceCommit: 'c'.repeat(40)}, f.options), /plan-changed/);
  const other = buildNicknameNamespaceTransitionPlan({...f.plan, retainedFixture: {...proof, uid: 'another_fixture'}});
  await assert.rejects(beginNicknameNamespaceTransition(db, other, {...f.options, approvedDigest: other.digest}), /fixture-changed/);
  assert.equal((await f.control()).exists, false);
});

test('a late claim prevents activation even after a successful independent profile repair', {skip: !enabled}, async t => {
  const f = await recovery(t, 2), {uid, key} = f.ids[1];
  const request = db.doc('accountDeletionRequests/' + uid), claim = db.doc('nicknames/' + key);
  t.after(() => request.delete());
  await request.create({userId: uid, status: 'pending'});
  await db.doc('publicProfiles/' + uid).create({schemaVersion: 1, accountStatus: 'deleted'});
  await claim.delete();
  await claim.create({...f.original.get(uid).claim, createdAt: Timestamp.now()});
  const before = await claim.get();
  await f.begin();
  await assert.rejects(f.inspect(uid), /deleting/);
  await f.repair(await f.inspect());
  const end = await f.audit((await f.control()).get('transition.checkpoint'), 2);
  assert.equal((await f.control()).get('transition.issues'), 3);
  await assert.rejects(finishNicknameNamespaceTransition(db, f.plan, {...f.options, expectedCheckpoint: end}), /coverage-incomplete/);
  assert.equal((await f.control()).get('mode'), 'paused');
  assert((await claim.get()).updateTime.isEqual(before.updateTime));
});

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
  assert.deepEqual((await f.control()).get('transition.cursors'), {users: null, publicProfiles: null, nicknames: null});
  assert.deepEqual((await f.control()).get('transition.lastStep.sourceIds'), []);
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
test('pause after an interrupted page clears identifiers and preserves replay and counts', {skip: !enabled}, async t => {
  const f = await fixture(t), began = await f.begin();
  const page = await f.step(began.checkpoint, {pageSize: 1});
  const options = {...f.options, expectedCheckpoint: page.checkpoint};
  await pauseNicknameNamespaceTransition(db, f.plan, options);
  const state = (await f.control()).get('transition');
  assert.deepEqual(state.cursors, {users: null, publicProfiles: null, nicknames: null});
  assert.deepEqual(state.lastStep.sourceIds, []);
  assert.equal(state.counts.users, 1);
  assert.equal((await pauseNicknameNamespaceTransition(db, f.plan, options)).replay, true);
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
