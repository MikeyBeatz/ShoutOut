import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { getApps, initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { setNicknameOperation, nicknameNormalizationVersion } from './nickname.js';
import { legalAcceptanceId } from './callable_security.js';
import { accountPurgeStages } from './account_purge_policy.js';
import { nicknameCancellationRef } from './nickname_identity.js';
import { cleanupExpiredOperationReceipts, receiptMayBePurged } from './cleanup_operation_receipts.js';
import { Timestamp } from 'firebase-admin/firestore';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? getApps()[0] ?? initializeApp({ projectId: 'shoutout-rules-test' }) : null;
const db = app ? getFirestore(app) : null;
after(async () => { if (app) await deleteApp(app); });
const avatar = { avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' };
const code = wanted => e => e.code === wanted;
async function fixture(t) {
  const uid = 'nick_' + randomUUID().replaceAll('-', ''), now = new Date('2026-12-18T12:00:00Z');
  const born = now.getTime() - 86400000, paths = new Set([`users/${uid}`, `publicProfiles/${uid}`, `bans/${uid}`, `accountDeletionRequests/${uid}`, `accountRoles/${uid}`, `businessApplications/${uid}`, `businessProfiles/${uid}`]);
  await db.doc('nicknameAuthorityControl/current').set({ schemaVersion: 1, mode: 'ready', normalizationVersion: nicknameNormalizationVersion, registrationCancellationVersion: 1 });
  await db.doc(`users/${uid}/legal/${legalAcceptanceId}`).set({ accepted: true });
  let serial = 0;
  const name = 'Name_' + uid.slice(-15);
  const request = (mode = 'create', nickname = name) => {
    paths.add(`nicknames/${nickname.toLowerCase()}`);
    return { auth: { uid, token: { email_verified: true, email: `${uid}@example.test`, auth_time: Math.floor(born / 1000) } }, app: { appId: 'local-test' },
      data: { expectedUserId: uid, idempotencyKey: `op1_${Math.floor(now.getTime() / 1000)}_${(++serial).toString(16).padStart(32, '0')}`,
        mode, nickname, ...(mode === 'create' ? { initialProfile: { language: 'cs', ...avatar } } : {}) } };
  };
  const authRecord = { uid, email: `${uid}@example.test`, emailVerified: true, disabled: false, metadata: { creationTime: new Date(born).toISOString() } };
  const auth = { getUser: async () => authRecord }, options = { auth, clock: () => now };
  const run = (r, database = db) => setNicknameOperation(r, database, options);
  t.after(async () => {
    for (const row of (await db.collection('serverOperations').where('userId', '==', uid).get()).docs) await row.ref.delete();
    for (const path of paths) await db.recursiveDelete(db.doc(path));
    await db.doc('nicknameAuthorityControl/current').delete();
  });
  return { uid, now, name, request, run, authRecord, options, paths };
}

const cancellation = f => {
  const req = f.request();
  req.data = { expectedUserId: f.uid, idempotencyKey: req.data.idempotencyKey, mode: 'cancel-registration',
    expectedAuthCreatedAtMillis: Date.parse(f.authRecord.metadata.creationTime) };
  return req;
};
function pausedTransaction() {
  let arrived, release;
  const ready = new Promise(r => arrived = r), gate = new Promise(r => release = r);
  let once = false;
  const database = new Proxy(db, { get(target, key) {
    if (key === 'runTransaction') return fn => db.runTransaction(async tx => {
      if (!once) { once = true; arrived(); await gate; }
      return fn(tx);
    });
    const value = target[key]; return typeof value === 'function' ? value.bind(target) : value;
  } });
  return { database, ready, release: () => release() };
}

test('cancellation wins after profile writer Auth lookup: no orphan profile, claim or creation receipt', { skip: !enabled }, async t => {
  const f = await fixture(t), pause = pausedTransaction(), create = f.request(), cancel = cancellation(f);
  const flight = f.run(create, pause.database).then(() => null, error => error);
  await pause.ready;
  await f.run(cancel); // This must precede the client's Auth delete.
  pause.release();
  assert.equal((await flight).message, 'nickname-registration-cancellation-pending');
  for (const path of [`users/${f.uid}`, `publicProfiles/${f.uid}`, `nicknames/${f.name.toLowerCase()}`]) assert.equal((await db.doc(path).get()).exists, false);
  assert.equal((await db.collection('serverOperations').where('userId', '==', f.uid).get()).size, 1);
});

test('profile creation wins: delayed cancellation refuses and leaves Auth and Business application untouched', { skip: !enabled }, async t => {
  const f = await fixture(t), pause = pausedTransaction();
  await db.doc(`businessApplications/${f.uid}`).set({ userId: f.uid, status: 'checking' });
  const flight = f.run(cancellation(f), pause.database).then(() => null, error => error);
  await pause.ready; await f.run(f.request()); pause.release();
  assert.equal((await flight).message, 'nickname-registration-already-completed');
  assert.equal((await db.doc(`businessApplications/${f.uid}`).get()).get('status'), 'checking');
  assert.equal((await nicknameCancellationRef(db, f.uid, Date.parse(f.authRecord.metadata.creationTime)).get()).exists, false);
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, true);
});

test('overlapping creation and cancellation transactions have exactly one winner', { skip: !enabled }, async t => {
  for (let i = 0; i < 4; i++) {
    const f = await fixture(t), requests = [f.request(), cancellation(f)];
    if (i % 2) requests.reverse();
    const results = await Promise.allSettled(requests.map(r => f.run(r)));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const profile = await db.doc(`users/${f.uid}`).get(), fence = await nicknameCancellationRef(db, f.uid, Date.parse(f.authRecord.metadata.creationTime)).get();
    assert.notEqual(profile.exists, fence.exists);
  }
});

test('unverified cancellation needs no legal acceptance, works while paused, and preserves one immutable seven-day receipt across restarts', { skip: !enabled }, async t => {
  const f = await fixture(t), req = cancellation(f);
  req.auth.token.email_verified = false; f.authRecord.emailVerified = false;
  await db.doc(`users/${f.uid}/legal/${legalAcceptanceId}`).delete();
  await db.doc('nicknameAuthorityControl/current').update({ mode: 'paused' });
  await db.doc(`businessApplications/${f.uid}`).set({ userId: f.uid, status: 'pending_email' });
  const result = await f.run(req), ref = nicknameCancellationRef(db, f.uid, req.data.expectedAuthCreatedAtMillis), first = await ref.get();
  assert.equal(result.ready, true); assert.equal((await db.doc(`businessApplications/${f.uid}`).get()).get('status'), 'cancelled');
  f.now.setTime(f.now.getTime() + 3600000);
  await setNicknameOperation(cancellation(f), db, f.options); // New process / op1, same registration.
  assert(first.updateTime.isEqual((await ref.get()).updateTime));
  assert.equal(first.get('expiresAt').toMillis(), first.get('createdAt').toMillis() + 7 * 86400000);
  assert.equal((await db.collection('serverOperations').where('userId', '==', f.uid).get()).size, 1);
  assert.equal(receiptMayBePurged(first.data(), Timestamp.fromMillis(first.get('expiresAt').toMillis() - 1)), false);
  f.now.setTime(first.get('expiresAt').toMillis());
  await assert.rejects(f.run(req), e => e.message === 'operation-expired');
  assert.equal(receiptMayBePurged(first.data(), Timestamp.fromDate(f.now)), true);
  await cleanupExpiredOperationReceipts(db, { clock: () => f.now });
  assert.equal((await ref.get()).exists, false);
  f.options.auth = { getUser: async () => { throw Object.assign(Error('deleted'), { code: 'auth/user-not-found' }); } };
  await assert.rejects(setNicknameOperation(f.request(), db, f.options), code('unauthenticated'));
});

test('cancellation refuses incomplete identity, forged fields and completed or retained account states without writes', { skip: !enabled }, async t => {
  const f = await fixture(t), req = cancellation(f);
  for (const patch of [{ auth: null }, { app: null }, { data: { ...req.data, expectedUserId: 'foreign' } },
    { data: { ...req.data, expectedAuthCreatedAtMillis: req.data.expectedAuthCreatedAtMillis + 1 } }, { data: { ...req.data, extra: true } }]) {
    await assert.rejects(f.run({ ...req, ...patch }));
  }
  await db.doc('nicknameAuthorityControl/current').delete(); await assert.rejects(f.run(req), code('failed-precondition'));
  await db.doc('nicknameAuthorityControl/current').set({ schemaVersion: 1, mode: 'ready', normalizationVersion: nicknameNormalizationVersion, registrationCancellationVersion: 1 });
  for (const [path, data] of [[`users/${f.uid}`, {}], [`publicProfiles/${f.uid}`, {}], [`accountRoles/${f.uid}`, { role: 'owner', level: 6 }],
    [`businessProfiles/${f.uid}`, { status: 'active' }], [`accountDeletionRequests/${f.uid}`, { userId: f.uid }],
    [`businessApplications/${f.uid}`, { userId: f.uid, status: 'approved' }]]) {
    await db.doc(path).set(data);
    await assert.rejects(f.run(req), e => e.message === (path.startsWith('accountDeletionRequests/') ? 'nickname-cancellation-retention-invalid' : 'nickname-registration-already-completed'));
    await db.doc(path).delete();
  }
  assert.equal((await db.collection('serverOperations').where('userId', '==', f.uid).get()).size, 0);
});

test('cancellation fence is bound to the Auth incarnation and rejects corrupt replay', { skip: !enabled }, async t => {
  const f = await fixture(t), req = cancellation(f); await f.run(req);
  const ref = nicknameCancellationRef(db, f.uid, req.data.expectedAuthCreatedAtMillis);
  await ref.update({ userId: 'foreign' }); await assert.rejects(f.run(req), e => e.message === 'nickname-cancellation-invalid');
  await ref.update({ userId: f.uid });
  f.authRecord.metadata.creationTime = new Date(f.now.getTime() - 1000).toISOString();
  await assert.rejects(f.run(req), code('unauthenticated'));
  const fresh = f.request(); fresh.auth.token.auth_time = Math.floor(Date.parse(f.authRecord.metadata.creationTime) / 1000);
  // The new durable deletion intent also protects the retained UID. A reused
  // Auth UID must not silently adopt or overwrite that old account's data.
  await assert.rejects(f.run(fresh), e => e.message === 'nickname-registration-cancellation-pending');
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
});
test('atomic create and rename, preserved server role/logo/preferences, durable replay after subsequent change', { skip: !enabled }, async t => {
  const f = await fixture(t), first = f.request();
  const created = await f.run(first); assert.equal(created.nicknameLower, f.name.toLowerCase());
  const before = await db.doc(`users/${f.uid}`).get();
  await db.doc(`users/${f.uid}`).update({ themeMode: 'dark', feedMaximumDistanceKm: 3, businessLogoPath: 'server/path', businessLogoVersion: 5 });
  await db.doc(`publicProfiles/${f.uid}`).update({ publicRole: 'business', businessLogoPath: 'server/path', businessLogoVersion: 5 });
  const change = f.request('rename', f.name + '2'); await f.run(change);
  assert.equal((await db.doc(`nicknames/${f.name.toLowerCase()}`).get()).exists, false);
  assert.equal((await db.doc(`users/${f.uid}`).get()).get('nicknameChangeCount'), 1);
  assert.equal((await db.doc(`users/${f.uid}`).get()).get('themeMode'), 'dark');
  assert.equal((await db.doc(`publicProfiles/${f.uid}`).get()).get('publicRole'), 'business');
  assert.equal((await db.doc(`publicProfiles/${f.uid}`).get()).get('businessLogoVersion'), 5);
  assert.deepEqual(await f.run(first), created);
  assert.equal((await db.doc(`users/${f.uid}`).get()).get('nickname'), f.name + '2');
  assert(before.get('createdAt').isEqual((await db.doc(`users/${f.uid}`).get()).get('createdAt')));
  await assert.rejects(f.run(f.request('rename', f.name + '3')), code('failed-precondition'));
  f.now.setTime(f.now.getTime() + 30 * 86400000);
  await f.run(f.request('rename', f.name + '3'));
  assert.equal((await db.doc(`users/${f.uid}`).get()).get('nicknameChangeCount'), 2);
});
test('two competing claim transactions have one winner and no partial profiles or extra receipts', { skip: !enabled }, async t => {
  const a = await fixture(t), b = await fixture(t), name = a.name;
  const results = await Promise.allSettled([a.run(a.request('create', name)), b.run(b.request('create', name))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const winner = (await db.doc(`nicknames/${name.toLowerCase()}`).get()).get('uid'), loser = winner === a.uid ? b.uid : a.uid;
  assert.equal((await db.doc(`users/${loser}`).get()).exists, false);
  assert.equal((await db.doc(`publicProfiles/${loser}`).get()).exists, false);
  assert.equal((await db.collection('serverOperations').where('userId', '==', loser).get()).size, 0);
});
test('approved Business profile receives only its trusted public role; the caller cannot supply one', { skip: !enabled }, async t => {
  const f = await fixture(t);
  await db.doc(`accountRoles/${f.uid}`).set({ role: 'business', level: 2 });
  const request = f.request();
  await assert.rejects(f.run({ ...request, data: { ...request.data, publicRole: 'owner' } }), code('invalid-argument'));
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
  await f.run(request);
  assert.equal((await db.doc(`publicProfiles/${f.uid}`).get()).get('publicRole'), 'business');
  assert.equal((await db.doc(`accountRoles/${f.uid}`).get()).get('level'), 2);
});
test('lost response and process restart replay exactly once; edited payload and expired receipt are refused', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request());
  const rename = f.request('rename', f.name + '2');
  await assert.rejects(async () => { await f.run(rename); throw Error('lost-response'); }, /lost-response/);
  const before = await db.doc(`users/${f.uid}`).get();
  await setNicknameOperation(rename, db, { ...f.options });
  assert(before.updateTime.isEqual((await db.doc(`users/${f.uid}`).get()).updateTime));
  await assert.rejects(f.run({ ...rename, data: { ...rename.data, nickname: f.name + '3' } }), code('already-exists'));
  f.now.setTime(f.now.getTime() + 7 * 86400000);
  await assert.rejects(f.run(rename), e => e.code === 'failed-precondition' && e.message === 'operation-expired');
});
test('identity, legal acceptance, readiness, ban, deletion and current Auth incarnation precede all writes and replay', { skip: !enabled }, async t => {
  const f = await fixture(t), req = f.request();
  for (const patch of [{ auth: null }, { app: null }, { auth: { ...req.auth, token: { ...req.auth.token, email_verified: false } } },
    { data: { ...req.data, expectedUserId: 'another' } }]) await assert.rejects(f.run({ ...req, ...patch }));
  await db.doc('nicknameAuthorityControl/current').update({ mode: 'paused' }); await assert.rejects(f.run(req), code('failed-precondition'));
  await db.doc('nicknameAuthorityControl/current').update({ mode: 'ready' });
  await db.doc(`users/${f.uid}/legal/${legalAcceptanceId}`).delete(); await assert.rejects(f.run(req), code('failed-precondition'));
  await db.doc(`users/${f.uid}/legal/${legalAcceptanceId}`).set({ accepted: true });
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
  await f.run(req);
  for (const path of [`bans/${f.uid}`, `accountDeletionRequests/${f.uid}`]) {
    await db.doc(path).set({ expiresAt: null }); await assert.rejects(f.run(req)); await db.doc(path).delete();
  }
  f.authRecord.metadata.creationTime = new Date(f.now.getTime() - 1000).toISOString();
  await assert.rejects(f.run(req), code('unauthenticated'));
  assert.equal((await db.doc(`users/${f.uid}`).get()).get('nicknameChangeCount'), 0);
  f.now.setTime(f.now.getTime() + 2000);
  f.authRecord.metadata.creationTime = new Date(f.now.getTime() - 500).toISOString();
  const fresh = f.request('rename', f.name + '2');
  fresh.auth.token.auth_time = Math.floor(Date.parse(f.authRecord.metadata.creationTime) / 1000);
  await assert.rejects(f.run(fresh), code('unauthenticated'));
});
test('unknown legacy keys, foreign old reservations and broken public identity are never guessed or repaired', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request());
  const old = db.doc(`nicknames/${f.name.toLowerCase()}`), change = f.request('rename', f.name + '2');
  await old.update({ uid: 'foreign' }); await assert.rejects(f.run(change), code('failed-precondition'));
  await old.update({ uid: f.uid }); await db.doc(`users/${f.uid}`).update({ nicknameLower: 'unknown' });
  await assert.rejects(f.run(change), code('failed-precondition'));
  assert.equal((await old.get()).get('uid'), f.uid);
  assert.equal((await db.doc(`nicknames/${(f.name + '2').toLowerCase()}`).get()).exists, false);
  await db.doc(`users/${f.uid}`).update({ nicknameLower: f.name.toLowerCase(), nicknameNormalizationVersion: 'unknown-version' });
  await assert.rejects(f.run(change), code('failed-precondition'));
  await db.doc(`users/${f.uid}`).update({ nicknameNormalizationVersion });
  await old.update({ normalizationVersion: 'unknown-version' });
  await assert.rejects(f.run(change), code('failed-precondition'));
  assert(accountPurgeStages(f.uid).some(s => s.collection === 'serverOperations' && s.field === 'userId'));
});
test('account-deletion marker committed during an in-flight write wins before profile publication', { skip: !enabled }, async t => {
  const f = await fixture(t), req = f.request();
  let reached, release, once = false;
  const ready = new Promise(r => reached = r), gate = new Promise(r => release = r);
  const wrapped = new Proxy(db, { get(target, key) {
    if (key === 'runTransaction') return fn => db.runTransaction(tx => fn(new Proxy(tx, { get(reader, name) {
      if (name === 'getAll') return async (...refs) => { if (!once) { once = true; reached(); await gate; } return reader.getAll(...refs); };
      const method = reader[name]; return typeof method === 'function' ? method.bind(reader) : method;
    } })));
    const value = target[key]; return typeof value === 'function' ? value.bind(target) : value;
  } });
  const flight = f.run(req, wrapped).then(() => null, error => error);
  await ready; await db.doc(`accountDeletionRequests/${f.uid}`).set({ userId: f.uid }); release();
  assert.equal((await flight).code, 'failed-precondition');
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
});
