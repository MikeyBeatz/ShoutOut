import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { prepareNicknameNamespaceRow } from './nickname_namespace_rows.js';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { accountDeletionJobRef } from './account_deletion_job.js';
import { accountPurgeJobRef, accountRetentionMillis } from './account_purge_guard.js';
import { receiptMayBePurged } from './cleanup_operation_receipts.js';
import { inspectNicknameSnapshot } from '../tools/nickname_inventory.mjs';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({projectId: 'shoutout-rules-test'}, 'namespace-' + randomUUID()) : null;
const db = app ? getFirestore(app) : null;
after(async () => {if (app) await deleteApp(app);});
const avatar = {avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal'};
const planDigest = 'a'.repeat(64), day = 86400000;
test('preflight counts all three sources across pages without writing or exposing identity', {skip: !enabled}, async t => {
  const f = await fixture(t);
  const before = await inspectNicknameSnapshot(db, 'b'.repeat(40));
  const markers = Array.from({length: 51}, () => db.collection('publicProfiles').doc());
  const batch = db.batch();
  for (const ref of markers) batch.set(ref, {schemaVersion: 1, accountStatus: 'deleted'});
  t.after(async () => {
    const cleanup = db.batch();
    for (const ref of markers) cleanup.delete(ref);
    await cleanup.commit();
  });
  await batch.commit();
  const summary = await inspectNicknameSnapshot(db, 'b'.repeat(40));
  for (const name of ['users', 'nicknames', 'publicProfiles']) assert(summary.collections[name].adopt >= 1);
  assert.equal(summary.collections.publicProfiles.empty - before.collections.publicProfiles.empty, 51);
  assert(!JSON.stringify(summary).includes(f.uid));
  assert(!JSON.stringify(summary).includes(f.nickname));
  assert.equal((await db.doc('users/' + f.uid).get()).get('nicknameNormalizationVersion'), undefined);
  assert.equal((await f.receipts()).size, 0);
  await db.doc('publicProfiles/' + f.uid).update({nickname: 'Mismatched'});
  const changed = await inspectNicknameSnapshot(db, 'b'.repeat(40));
  assert.equal(changed.issues, summary.issues + 3);
});
async function fixture(t) {
  const uid = 'ns_' + randomUUID().replaceAll('-', ''), nickname = 'Reader_' + uid.slice(-15), key = nickname.toLowerCase();
  const old = Timestamp.fromMillis(Date.now() - day), createdAt = Timestamp.now();
  const operationKey = `op1_${createdAt.seconds}_${randomUUID().replaceAll('-', '')}`;
  const paths = new Set([`users/${uid}`, `publicProfiles/${uid}`, `nicknames/${key}`, `accountDeletionRequests/${uid}`]);
  const initial = {nickname, nicknameLower: key, createdAt: old, nicknameChangedAt: old, nicknameChangeCount: 0, ...avatar};
  await db.doc(`users/${uid}`).set(initial);await db.doc(`publicProfiles/${uid}`).set({nickname, ...avatar});
  await db.doc(`nicknames/${key}`).set({uid, nickname, nicknameLower: key, createdAt: old});
  const sourceId = collection => collection === 'nicknames' ? key : uid;
  const prepare = async (tx, collection = 'users', extra = {}) => prepareNicknameNamespaceRow(tx, db, {collection,
    source: await tx.get(db.doc(`${collection}/${sourceId(collection)}`)), planDigest, operationKey, now: Timestamp.now(), ...extra});
  const run = (collection = 'users', extra = {}) => db.runTransaction(async tx => {const row = await prepare(tx, collection, extra);row.apply();return row.kind;});
  const receipts = () => db.collection('serverOperations').where('userId', '==', uid).get();
  t.after(async () => {for (const row of (await receipts()).docs) await row.ref.delete();for (const path of paths) await db.doc(path).delete();});
  const deletion = async ({jobs = true} = {}) => {
    const requestRef = db.doc(`accountDeletionRequests/${uid}`);await requestRef.set({userId: uid, status: 'pending'});
    const requestTime = (await requestRef.get()).createTime;
    const identity = {projectId: db.projectId, userId: uid, requestCreateTime: requestTime};
    const main = accountDeletionJobRef(db, identity), purge = accountPurgeJobRef(db, identity);
    paths.add(main.path);paths.add(purge.path);
    const common = {userId: uid, requestCreateTime: requestTime, retainUntil: Timestamp.fromMillis(requestTime.toMillis() + accountRetentionMillis),
      createdAt: requestTime, updatedAt: requestTime};
    if (jobs) {
      await main.set({...common, schemaVersion: 5, phase: 'content-archived', reservationKey: key});
      await purge.set({...common, schemaVersion: 1, phase: 'scheduled', reservationKey: null});
    }
    return {requestRef, identity, main, purge, common};
  };
  return {uid, nickname, key, initial, paths, operationKey, prepare, run, receipts, deletion};
}

test('namespace adoption changes only two versions and one seven-day receipt; lost-response replay is current', {skip: !enabled}, async t => {
  const f = await fixture(t), beforeUser = await db.doc(`users/${f.uid}`).get(), beforeClaim = await db.doc(`nicknames/${f.key}`).get();
  const beforePublic = await db.doc(`publicProfiles/${f.uid}`).get();
  assert.equal(await f.run(), 'adopt');
  const user = await db.doc(`users/${f.uid}`).get(), claim = await db.doc(`nicknames/${f.key}`).get(), pub = await db.doc(`publicProfiles/${f.uid}`).get();
  assert.deepEqual(user.data(), {...beforeUser.data(), nicknameNormalizationVersion});
  assert.deepEqual(claim.data(), {...beforeClaim.data(), normalizationVersion: nicknameNormalizationVersion});
  assert(pub.updateTime.isEqual(beforePublic.updateTime));assert(user.createTime.isEqual(beforeUser.createTime));
  const receipt = (await f.receipts()).docs[0];assert.equal((await f.receipts()).size, 1);
  assert.equal(receipt.get('action'), 'adoptNicknameNamespace');assert.equal(receipt.get('planDigest'), planDigest);
  assert(receipt.get('profileCreateTime').isEqual(beforeUser.createTime));
  assert.equal(receipt.get('expiresAt').toMillis(), receipt.get('createdAt').toMillis() + 7 * day);
  assert.equal(receiptMayBePurged(receipt.data(), receipt.get('expiresAt')), true);
  for (const collection of ['users', 'publicProfiles', 'nicknames']) assert.equal(await f.run(collection), 'current');
  assert((await receipt.ref.get()).updateTime.isEqual(receipt.updateTime));assert((await db.doc(`users/${f.uid}`).get()).updateTime.isEqual(user.updateTime));
  await receipt.ref.delete();assert.equal(await f.run(), 'current');assert.equal((await f.receipts()).size, 0);
});

test('two overlapping operators commit a single adoption receipt and retain one account owner', {skip: !enabled}, async t => {
  const f = await fixture(t), results = await Promise.all([f.run(), f.run('publicProfiles')]);
  assert.deepEqual(results.sort(), ['adopt', 'current']);assert.equal((await f.receipts()).size, 1);
  assert.equal((await db.doc(`nicknames/${f.key}`).get()).get('uid'), f.uid);
  assert.equal((await db.doc(`users/${f.uid}`).get()).get('nicknameChangeCount'), 0);
});

test('a whole page is read before apply, and a cross-owner canonical collision leaves both rows untouched', {skip: !enabled}, async t => {
  const first = await fixture(t), other = await fixture(t);
  await db.doc(`users/${other.uid}`).update({nickname: first.nickname});
  await db.doc(`publicProfiles/${other.uid}`).update({nickname: first.nickname});
  const kinds = await db.runTransaction(async tx => {
    const rows = [await first.prepare(tx), await other.prepare(tx)];
    assert.deepEqual(rows.map(row => row.kind), ['adopt', 'issue']);
    return rows.map(row => row.kind); // A rejected page applies no prepared row.
  });
  assert.deepEqual(kinds, ['adopt', 'issue']);
  for (const f of [first, other]) {assert.equal((await db.doc(`users/${f.uid}`).get()).get('nicknameNormalizationVersion'), undefined);assert.equal((await f.receipts()).size, 0);}
});

test('missing, foreign and second claims never get replaced or automatically released', {skip: !enabled}, async t => {
  const f = await fixture(t), extraKey = 'Extra_' + f.uid.slice(-15);f.paths.add(`nicknames/${extraKey.toLowerCase()}`);
  await db.doc(`nicknames/${extraKey.toLowerCase()}`).set({uid: f.uid, nickname: extraKey, nicknameLower: extraKey.toLowerCase(), createdAt: Timestamp.now()});
  let row = await db.runTransaction(tx => f.prepare(tx));assert.equal(row.kind, 'issue');
  await db.doc(`nicknames/${extraKey.toLowerCase()}`).delete();await db.doc(`nicknames/${f.key}`).update({uid: 'another_owner'});
  row = await db.runTransaction(tx => f.prepare(tx));assert.equal(row.kind, 'issue');
  await db.doc(`nicknames/${f.key}`).delete();row = await db.runTransaction(tx => f.prepare(tx));assert.equal(row.kind, 'issue');
  assert.equal((await f.receipts()).size, 0);assert.equal((await db.doc(`users/${f.uid}`).get()).get('nicknameNormalizationVersion'), undefined);
});

test('ordinary pending deletion is read-only before workers plan their checkpoints and after masking', {skip: !enabled}, async t => {
  const f = await fixture(t);await f.deletion({jobs: false});
  assert.equal(await f.run(), 'retained');assert.equal((await f.receipts()).size, 0);
  await db.doc(`publicProfiles/${f.uid}`).set({schemaVersion: 1, accountStatus: 'deleted'});
  assert.equal(await f.run('nicknames'), 'retained');assert.equal(await f.run('publicProfiles'), 'retained');
  assert.equal((await db.doc(`nicknames/${f.key}`).get()).get('normalizationVersion'), undefined);
});

test('only an already masked legacy profile with both matching jobs may lack createdAt, without reconstructing it', {skip: !enabled}, async t => {
  const f = await fixture(t), user = db.doc('users/' + f.uid), pub = db.doc('publicProfiles/' + f.uid);
  await user.update({createdAt: FieldValue.delete()});
  const row = () => db.runTransaction(tx => f.prepare(tx));
  assert.equal((await row()).kind, 'issue');
  const r = await f.deletion();
  assert.equal((await row()).kind, 'issue');
  await pub.set({schemaVersion: 1, accountStatus: 'deleted'});
  await r.purge.update({ingressClosedAt: null});
  assert.equal((await row()).kind, 'issue');
  const at = (await pub.get()).updateTime;
  await r.main.update({publicIdentityMaskedAt: at, updatedAt: at, retentionPurgeEnabled: true});
  const refs = [user, pub, r.main, r.purge, r.requestRef, db.doc('nicknames/' + f.key)];
  const before = await db.getAll(...refs);
  for (const source of ['users', 'publicProfiles', 'nicknames']) assert.equal(await f.run(source), 'retained');
  (await db.getAll(...refs)).forEach((doc, i) => assert(doc.updateTime.isEqual(before[i].updateTime)));
  assert.equal((await user.get()).get('createdAt'), undefined);
  assert.equal((await f.receipts()).size, 0);
  await r.main.update({reservationKey: 'different'});
  assert.equal((await row()).kind, 'issue');
  await r.main.update({reservationKey: f.key});
  const pending = (await r.purge.get()).data();
  await r.purge.delete();
  assert.equal((await row()).kind, 'issue');
  await r.purge.create(pending);
  assert.equal((await row()).kind, 'retained');
  await user.update({createdAt: null});
  assert.equal((await row()).kind, 'issue');
  await user.update({createdAt: FieldValue.delete()});
  assert.equal((await row()).kind, 'issue');
});

test('a later reservation is never accepted, backdated or released, even after the retention deadline', {skip: !enabled}, async t => {
  const f = await fixture(t), r = await f.deletion(), claim = db.doc('nicknames/' + f.key);
  const original = (await claim.get()).data(), requestTime = r.identity.requestCreateTime;
  await db.doc('publicProfiles/' + f.uid).set({schemaVersion: 1, accountStatus: 'deleted'});
  // Use one stored microsecond, including rollover to the next second.
  const nanos = requestTime.nanoseconds + 1000;
  const later = new Timestamp(requestTime.seconds + Math.floor(nanos / 1e9), nanos % 1e9);
  await claim.update({createdAt: later});
  assert((await claim.get()).get('createdAt').isEqual(later));
  const check = async () => {
    const before = await claim.get();
    for (const source of ['users', 'publicProfiles', 'nicknames']) {
      const row = await db.runTransaction(tx => f.prepare(tx, source, {now: Timestamp.fromMillis(r.common.retainUntil.toMillis() + day)}));
      assert.equal(row.reason, 'retained-claim-after-request');
      assert.throws(() => row.apply(), /row-issue/);
    }
    assert((await claim.get()).updateTime.isEqual(before.updateTime));
  };
  await check();
  await claim.delete();
  await claim.create(original); // Same owner and old payload, newer Firestore creation time.
  await check();
});

test('orphan-looking held reservation requires its exact retained request/checkpoint and survives the deadline', {skip: !enabled}, async t => {
  const f = await fixture(t), r = await f.deletion();
  await db.doc(`users/${f.uid}`).delete();await db.doc(`publicProfiles/${f.uid}`).set({schemaVersion: 1, accountStatus: 'deleted'});
  const afterDeadline = Timestamp.fromMillis(r.common.retainUntil.toMillis() + day);
  assert.equal(await f.run('nicknames', {now: afterDeadline}), 'retained');
  assert.equal(await f.run('publicProfiles', {now: afterDeadline}), 'retained');
  await r.main.update({retainUntil: Timestamp.fromMillis(r.common.retainUntil.toMillis() + day)});
  const rejected = await db.runTransaction(tx => f.prepare(tx, 'nicknames', {now: afterDeadline}));
  assert.equal(rejected.kind, 'issue');assert.equal((await db.doc(`nicknames/${f.key}`).get()).get('uid'), f.uid);assert.equal((await f.receipts()).size, 0);
});

test('complete purge anonymous markers need no deleted ownership history and remain unwritten', {skip: !enabled}, async t => {
  const f = await fixture(t);await db.doc(`users/${f.uid}`).delete();await db.doc(`nicknames/${f.key}`).delete();
  await db.doc(`publicProfiles/${f.uid}`).set({schemaVersion: 1, accountStatus: 'deleted'});
  const before = await db.doc(`publicProfiles/${f.uid}`).get();assert.equal(await f.run('publicProfiles'), 'empty');
  assert((await before.ref.get()).updateTime.isEqual(before.updateTime));assert.equal((await f.receipts()).size, 0);
  await before.ref.update({nickname: f.nickname});assert.equal((await db.runTransaction(tx => f.prepare(tx, 'publicProfiles'))).kind, 'issue');
});

test('a cancellation tombstone requires matching immutable proof and refuses any surviving owned content', {skip: !enabled}, async t => {
  const f = await fixture(t);await db.doc(`users/${f.uid}`).delete();await db.doc(`nicknames/${f.key}`).delete();
  await db.doc(`publicProfiles/${f.uid}`).set({schemaVersion: 1, accountStatus: 'deleted'});
  const r = await f.deletion({jobs: false}), proof = {schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: r.identity.requestCreateTime.toMillis() - day};
  await r.requestRef.update({registrationCancellation: proof});
  await r.main.set({...r.common, schemaVersion: 6, phase: 'registration-closed', registrationCancellation: proof,
    attempts: 1, privateDeletedCount: 0, privatePreferencesDisabled: true, registrationClosedAt: r.common.createdAt,
    leaseToken: null, leaseUntil: null, nextAttemptAt: null, retentionPurgeEnabled: true});
  await r.purge.set({...r.common, schemaVersion: 1, phase: 'scheduled', reservationKey: null, ingressClosedAt: null, registrationCancellation: proof});
  assert.equal(await f.run('publicProfiles'), 'empty');
  const shoutRef = db.doc('shouts/ns_' + randomUUID().replaceAll('-', ''));f.paths.add(shoutRef.path);await shoutRef.set({authorId: f.uid});
  assert.equal((await db.runTransaction(tx => f.prepare(tx, 'publicProfiles'))).kind, 'issue');assert.equal((await f.receipts()).size, 0);
});
