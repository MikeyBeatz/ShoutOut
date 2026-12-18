import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, after } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue, GeoPoint } from 'firebase-admin/firestore';
import { setNicknameOperation, nicknameNormalizationVersion } from './nickname.js';
import { nicknameCancellationRef } from './nickname_identity.js';
import { runAccountShoutHidingJob, accountDeletionJobRef } from './account_deletion_job.js';
import { accountPurgeJobRef, accountRetentionMillis } from './account_purge_guard.js';
import { runAccountPurgeJob } from './account_purge_job.js';
import { cleanupExpiredOperationReceipts } from './cleanup_operation_receipts.js';
import { legalAcceptanceId } from './callable_security.js';
import { reviewBusinessApplicationOperation } from './business_review.js';
import { businessIdentityKey } from './business_identity.js';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'registration-retention') : null, db = app ? getFirestore(app) : null;
after(async () => { if (app) { await db.terminate(); await deleteApp(app); } });
async function fixture(t) {
  const uid = 'reg_' + randomUUID().replaceAll('-', ''), born = Date.now() - 86400000;
  let millis = Date.now(), serial = 0;
  const requestRef = db.doc(`accountDeletionRequests/${uid}`), legal = db.doc(`users/${uid}/legal/${legalAcceptanceId}`), business = db.doc(`businessApplications/${uid}`);
  const paths = ['users', 'publicProfiles', 'accountRoles', 'businessProfiles', 'businessApplications', 'accountDeletionRequests', 'moderators'].map(c => db.doc(`${c}/${uid}`));
  const authRecord = { uid, email: `${uid}@example.test`, emailVerified: true, disabled: false, metadata: { creationTime: new Date(born).toISOString() } };
  const state = { alive: true, authFailure: null }, auth = { async getUser() {
    if (state.authFailure) throw state.authFailure;
    if (!state.alive) throw Object.assign(Error('missing'), { code: 'auth/user-not-found' });
    return authRecord;
  } };
  const bucket = { name: 'shoutout-rules-test.firebasestorage.app', async getMetadata() { return [{}]; }, async getFiles() { return [[]]; } };
  const options = { leaseMillis: 120000, retryDelayMillis: 10, authWaitMillis: 86400000, pageSize: 2, clock: () => new Date(millis),
    privateCleanupEnabled: true, readSyncEnabled: true, contentArchiveEnabled: true, confirmAuthDeletionEnabled: true,
    publicIdentityEnabled: true, reactionRemovalEnabled: true, retentionPurgeEnabled: true, logoBucket: bucket, bucket };
  await db.doc('nicknameAuthorityControl/current').set({ schemaVersion: 1, mode: 'ready', normalizationVersion: nicknameNormalizationVersion, registrationCancellationVersion: 1 });
  await legal.set({ accepted: true }); await business.set({ userId: uid, status: 'checking' });
  const request = () => ({ auth: { uid, token: { email: authRecord.email, email_verified: authRecord.emailVerified, auth_time: Math.floor(born / 1000) } },
    app: { appId: 'local-only' }, data: { mode: 'cancel-registration', expectedUserId: uid, expectedAuthCreatedAtMillis: born,
      idempotencyKey: `op1_${Math.floor(millis / 1000)}_${(++serial).toString(16).padStart(32, '0')}` } });
  let identity, jobRef, purgeRef;
  const f = { uid, born, auth, authRecord, state, options, paths, requestRef, legal, business,
    advance: n => { millis += n; }, time: n => { millis = n; },
    request,
    async cancel(req = request()) {
      const result = await setNicknameOperation(req, db, { auth, clock: options.clock });
      const saved = await requestRef.get();
      identity = { projectId: db.projectId, userId: uid, requestCreateTime: saved.createTime };
      millis = Math.max(millis, saved.createTime.toMillis() + 1);
      jobRef = accountDeletionJobRef(db, identity); purgeRef = accountPurgeJobRef(db, identity);
      f.identity = identity; f.jobRef = jobRef; f.purgeRef = purgeRef;
      return result;
    },
    run: (database = db) => runAccountShoutHidingJob(identity, database, auth, options),
    purge: () => runAccountPurgeJob(identity, db, auth, options),
    async close() { for (let i = 0; i < 30; i++) { const result = await f.run(); if (result.state === 'registration-closed') return result;
      assert(['cleaning-private', 'deferred'].includes(result.state), JSON.stringify(result)); f.advance(100); } assert.fail('registration did not close'); },
    async finishPurge() { options.pageSize = 50; for (let i = 0; i < 100; i++) { const result = await f.purge();
      if (result.state === 'purged') return result; assert.equal(result.state, 'purging', JSON.stringify(result)); f.advance(100); } assert.fail('purge did not finish'); },
  };
  t.after(async () => {
    for (const row of (await db.collection('serverOperations').where('userId', '==', uid).get()).docs) await row.ref.delete();
    for (const path of [...paths, ...(jobRef ? [jobRef, purgeRef] : [])]) await db.recursiveDelete(path);
    await db.doc('nicknameAuthorityControl/current').delete();
  });
  return f;
}

test('one cancellation intent retains legal/Business evidence for sixty days and purges roots with no profile or nickname', { skip: !enabled }, async t => {
  const f = await fixture(t);
  await db.doc(`users/${f.uid}/notifications/owned`).set({ message: 'synthetic' });
  await f.cancel(); const original = await f.requestRef.get();
  assert.equal(original.get('registrationCancellation.profileAbsent'), true);
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
  assert.equal((await f.run()).state, 'waiting-auth');
  const due = f.identity.requestCreateTime.toMillis() + accountRetentionMillis;
  assert.equal((await f.purgeRef.get()).get('retainUntil').toMillis(), due);
  f.state.alive = false; await f.close();
  const job = await f.jobRef.get(); assert.equal(job.get('schemaVersion'), 6); assert.equal(job.get('reservationKey'), undefined);
  assert.equal((await f.legal.get()).exists, true); assert.equal((await f.business.get()).get('status'), 'cancelled');
  assert.equal((await db.doc(`users/${f.uid}/notifications/owned`).get()).exists, false);
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
  assert.equal((await db.collection('nicknames').where('uid', '==', f.uid).get()).empty, true);
  f.time(due - 1); assert.equal((await f.purge()).state, 'deferred');
  f.time(due); await f.finishPurge();
  for (const ref of [f.requestRef, f.legal, f.business, f.jobRef, f.purgeRef]) assert.equal((await ref.get()).exists, false, ref.path);
});

test('lost cancellation response and receipt cleanup never renew the existing sixty-day intent', { skip: !enabled }, async t => {
  const f = await fixture(t), req = f.request();
  await assert.rejects(async () => { await f.cancel(req); throw Error('lost acknowledgement'); }, /lost acknowledgement/);
  const original = await f.requestRef.get(), fence = nicknameCancellationRef(db, f.uid, f.born), first = await fence.get();
  f.advance(1000); await f.cancel(req); assert(original.updateTime.isEqual((await f.requestRef.get()).updateTime));
  assert(first.updateTime.isEqual((await fence.get()).updateTime));
  f.advance(8 * 86400000);
  await assert.rejects(f.cancel(req), e => e.message === 'operation-expired');
  await f.cancel(); assert(first.updateTime.isEqual((await fence.get()).updateTime));
  assert(original.updateTime.isEqual((await f.requestRef.get()).updateTime));
  await cleanupExpiredOperationReceipts(db, { clock: f.options.clock });
  assert.equal((await fence.get()).exists, false);
  await f.cancel(); assert.equal((await fence.get()).exists, false); assert(original.updateTime.isEqual((await f.requestRef.get()).updateTime));
  f.state.alive = false; await f.close();
  assert.equal((await f.purgeRef.get()).get('retainUntil').toMillis(), original.createTime.toMillis() + accountRetentionMillis);
});

test('a process crash after the persisted lease is recoverable without a new request or deadline', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.cancel(); f.state.alive = false;
  let crashed = false;
  const proxy = new Proxy(db, { get(target, key) {
    if (key === 'runTransaction') return async fn => { const result = await db.runTransaction(fn);
      if (!crashed && result === 'claimed') { crashed = true; throw Error('crash-after-lease'); } return result; };
    const value = target[key]; return typeof value === 'function' ? value.bind(target) : value;
  } });
  await assert.rejects(f.run(proxy), /crash-after-lease/);
  const persisted = await f.jobRef.get(); assert(persisted.get('nextAttemptAt').isEqual(persisted.get('leaseUntil')));
  assert.equal((await f.run()).state, 'busy'); f.advance(f.options.leaseMillis + 1); await f.close();
  assert.equal((await f.jobRef.get()).get('retainUntil').toMillis(), f.identity.requestCreateTime.toMillis() + accountRetentionMillis);
});

test('Auth outage is not proof of deletion and a restarted job later closes without accepting terms', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.legal.delete(); f.authRecord.emailVerified = false;
  await f.cancel(); f.state.authFailure = Object.assign(Error('Auth unavailable'), { code: 'auth/internal-error' });
  await assert.rejects(f.run(), /Auth unavailable/);
  assert.equal((await f.requestRef.get()).get('authDeletionConfirmedAt'), undefined);
  assert.equal((await db.doc(`publicProfiles/${f.uid}`).get()).exists, false);
  f.state.authFailure = null; f.state.alive = false; f.advance(100); await f.close();
  assert.equal((await f.legal.get()).exists, false);
});

test('unexpected profile, role or owned content stops registration cleanup and retains the evidence', { skip: !enabled }, async t => {
  for (const [collection, data] of [['users', { nickname: 'Unexpected' }], ['accountRoles', { level: 5 }], ['shouts', { authorId: null, status: 'active' }], ['nicknames', { uid: null }]]) {
    const f = await fixture(t); await f.cancel(); f.state.alive = false;
    const ref = db.doc(`${collection}/${f.uid}`); f.paths.push(ref);
    await ref.set({ ...data, ...(collection === 'shouts' ? { authorId: f.uid } : {}), ...(collection === 'nicknames' ? { uid: f.uid } : {}) });
    const original = await ref.get();
    assert.equal((await f.run()).state, 'needs-review');
    assert(original.updateTime.isEqual((await ref.get()).updateTime)); assert.equal((await f.legal.get()).exists, true);
  }
});

test('purge requires identical absence evidence in request, main job and purge checkpoint', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.cancel(); f.state.alive = false; await f.close();
  f.time(f.identity.requestCreateTime.toMillis() + accountRetentionMillis);
  await f.purgeRef.update({ 'registrationCancellation.authCreatedAtMillis': f.born + 1 });
  await assert.rejects(f.purge(), /purge-registration-cancellation-proof-unavailable/);
  assert.equal((await f.legal.get()).exists, true); assert.equal((await f.business.get()).exists, true);
});

test('a missing main job cannot be replaced by an inferred absence proof during purge', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.cancel(); f.state.alive = false; await f.close();
  await f.jobRef.delete(); f.time(f.identity.requestCreateTime.toMillis() + accountRetentionMillis);
  await assert.rejects(f.purge(), /purge-registration-cancellation-proof-unavailable/);
  assert.equal((await f.legal.get()).exists, true);
});

test('a replaced request obsoletes the old cancellation job instead of adopting its new createTime', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.cancel(); await f.run();
  const data = (await f.requestRef.get()).data(), oldTime = f.identity.requestCreateTime;
  await f.requestRef.delete(); await f.requestRef.set(data); f.advance(100);
  const replacement = await f.requestRef.get();
  assert.equal((await f.run()).state, 'obsolete');
  assert(replacement.updateTime.isEqual((await f.requestRef.get()).updateTime));
  assert.equal((await f.purgeRef.get()).get('retainUntil').toMillis(), oldTime.toMillis() + accountRetentionMillis);
});

test('legacy technical cancellation without a retained intent is not silently migrated or assigned a new deadline', { skip: !enabled }, async t => {
  const f = await fixture(t), ref = nicknameCancellationRef(db, f.uid, f.born), createdAt = Timestamp.fromDate(f.options.clock());
  await ref.set({ action: 'cancelNicknameRegistration', userId: f.uid, authCreatedAtMillis: f.born, keyVersion: 1, createdAt,
    expiresAt: Timestamp.fromMillis(createdAt.toMillis() + 7 * 86400000), result: { mode: 'cancel-registration', ready: true, authCreatedAtMillis: f.born } });
  const original = await ref.get();
  await assert.rejects(f.cancel(), e => e.message === 'nickname-cancellation-retention-unavailable');
  assert(original.updateTime.isEqual((await ref.get()).updateTime)); assert.equal((await f.requestRef.get()).exists, false);
});

test('missing checkpoint evidence is never inferred from a missing nickname or copied from the request', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.cancel(); f.state.alive = false; await f.close();
  await f.purgeRef.update({ registrationCancellation: FieldValue.delete() });
  f.time(f.identity.requestCreateTime.toMillis() + accountRetentionMillis);
  await assert.rejects(f.purge(), /purge-registration-cancellation-proof-unavailable/);
  assert.equal((await f.legal.get()).exists, true);
});

test('a worker without required retention support refuses the new job rather than selecting a legacy identity phase', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.cancel(); f.state.alive = false;
  f.state.authFailure = Error('disabled worker must not contact Auth');
  const result = await runAccountShoutHidingJob(f.identity, db, f.auth, { ...f.options, retentionPurgeEnabled: false });
  assert.equal(result.state, 'registration-cancellation-disabled');
  assert.equal((await f.jobRef.get()).get('schemaVersion'), 6); assert.equal((await f.purgeRef.get()).exists, true);
  assert.equal((await f.legal.get()).exists, true);
  const original = (await f.purgeRef.get()).get('retainUntil');
  f.state.authFailure = null; f.advance(100); await f.close();
  assert(original.isEqual((await f.purgeRef.get()).get('retainUntil')));
});

test('admission requires the explicit retention capability; withdrawal does not abandon an already admitted cleanup', { skip: !enabled }, async t => {
  const f = await fixture(t), control = db.doc('nicknameAuthorityControl/current');
  await control.update({ registrationCancellationVersion: FieldValue.delete() });
  await assert.rejects(f.cancel(), e => e.message === 'nickname-authority-not-ready');
  assert.equal((await f.requestRef.get()).exists, false);
  await control.update({ registrationCancellationVersion: 1 }); await f.cancel();
  await control.update({ registrationCancellationVersion: FieldValue.delete(), mode: 'paused' });
  f.state.alive = false; await f.close();
  assert.equal((await f.jobRef.get()).get('phase'), 'registration-closed');
});

test('Business approval and registration cancellation use the actual shared transactional guards in both orders and concurrently', { skip: !enabled }, async t => {
  for (const order of ['cancel', 'approve', 'concurrent']) {
    const f = await fixture(t), actor = 'admin_' + randomUUID().replaceAll('-', '');
    await db.doc(`users/${actor}`).set({ nickname: 'Synthetic admin' });
    await db.doc(`users/${actor}/legal/${legalAcceptanceId}`).set({});
    await db.doc(`accountRoles/${actor}`).set({ level: 5 });
    f.paths.push(db.doc(`users/${actor}`), db.doc(`accountRoles/${actor}`));
    t.after(async () => {
      for (const row of (await db.collection('serverOperations').where('userId', '==', actor).get()).docs) await row.ref.delete();
      for (const row of (await db.collection('businessActivationAudits').where('applicationId', '==', f.uid).get()).docs) await row.ref.delete();
    });
    await f.business.set({ userId: f.uid, contactEmail: f.authRecord.email, countryCode: 'CZ', registrationNumber: '12345678',
      submittedCompanyName: 'Synthetic Business', submittedAddress: 'Synthetic 1', submittedCity: 'Usti', submittedPostalCode: '40001',
      initialLocationName: 'Synthetic branch', initialLocationAddress: 'Synthetic 2', initialLocationCity: 'Usti', initialLocationPostalCode: '40001',
      initialLocationCountryCode: 'CZ', initialLocation: new GeoPoint(50.53, 14.13), initialLocationGeohash: 'u2fhxxx',
      initialLocationProviderPlaceId: 'synthetic-place', status: 'checking', submittedAt: Timestamp.fromDate(f.options.clock()) });
    const reviewRequest = { auth: { uid: actor, token: { email: 'admin@example.test', email_verified: true } }, app: { appId: 'local-only' },
      data: { expectedUserId: actor, applicationId: f.uid, expectedRevision: 0, decision: 'approve', note: '', idempotencyKey: f.request().data.idempotencyKey } };
    const approve = () => reviewBusinessApplicationOperation(reviewRequest, db, f.auth, f.options.clock);
    if (order === 'cancel') {
      await f.cancel(); await assert.rejects(approve()); assert.equal((await db.doc(`businessProfiles/${f.uid}`).get()).exists, false);
    } else if (order === 'approve') {
      await approve(); await f.cancel();
      assert((await f.requestRef.get()).get('registrationCancellation.businessProfileCreateTime'));
    } else {
      const results = await Promise.allSettled([f.cancel(), approve()]);
      assert.equal(results[0].status, 'fulfilled');
      const profile = await db.doc(`businessProfiles/${f.uid}`).get(), intent = await f.requestRef.get();
      assert.equal(intent.get('registrationCancellation.businessProfileCreateTime') !== undefined, profile.exists);
      if (profile.exists) assert(profile.createTime.isEqual(intent.get('registrationCancellation.businessProfileCreateTime')));
    }
  }
});

test('approved Business without personal profile can delete without terms; company claim and branches retain their original sixty days', { skip: !enabled }, async t => {
  const f = await fixture(t), actor = 'admin_' + randomUUID().replaceAll('-', ''), number = randomUUID();
  await f.legal.delete();
  await db.doc(`users/${actor}`).set({ nickname: 'Synthetic admin' }); await db.doc(`users/${actor}/legal/${legalAcceptanceId}`).set({});
  await db.doc(`accountRoles/${actor}`).set({ level: 5 }); f.paths.push(db.doc(`users/${actor}`), db.doc(`accountRoles/${actor}`));
  await f.business.set({ userId: f.uid, contactEmail: f.authRecord.email, countryCode: 'CZ', registrationNumber: number,
    submittedCompanyName: 'Synthetic Business', submittedAddress: 'Synthetic 1', submittedCity: 'Usti', submittedPostalCode: '40001',
    initialLocationName: 'Synthetic branch', initialLocationAddress: 'Synthetic 2', initialLocationCity: 'Usti', initialLocationPostalCode: '40001',
    initialLocationCountryCode: 'CZ', initialLocation: new GeoPoint(50.53, 14.13), initialLocationGeohash: 'u2fhxxx',
    initialLocationProviderPlaceId: 'synthetic-place', status: 'checking', submittedAt: Timestamp.fromDate(f.options.clock()) });
  const claim = db.doc(`businessIdentityClaims/${businessIdentityKey(db.projectId, 'CZ', number)}`); f.paths.push(claim);
  // The trusted review clock must follow the committed application metadata.
  f.time((await f.business.get()).createTime.toMillis() + 2000);
  t.after(async () => {
    for (const row of (await db.collection('serverOperations').where('userId', '==', actor).get()).docs) await row.ref.delete();
    for (const row of (await db.collection('businessActivationAudits').where('applicationId', '==', f.uid).get()).docs) await row.ref.delete();
  });
  await reviewBusinessApplicationOperation({ auth: { uid: actor, token: { email: 'admin@example.test', email_verified: true } }, app: { appId: 'local-only' },
    data: { expectedUserId: actor, applicationId: f.uid, expectedRevision: 0, decision: 'approve', note: '', idempotencyKey: f.request().data.idempotencyKey } },
  db, f.auth, f.options.clock, { identityClaimsEnabled: true });
  await f.cancel(); f.state.alive = false; await f.close();
  assert.equal((await db.doc(`accountRoles/${f.uid}`).get()).get('accountStatus'), 'deleted');
  assert.equal((await claim.get()).exists, true); assert.equal((await f.legal.get()).exists, false);
  assert.equal((await db.doc(`users/${f.uid}`).get()).exists, false);
  f.options.businessIdentityEnabled = true;
  f.time(f.identity.requestCreateTime.toMillis() + accountRetentionMillis); await f.finishPurge();
  assert.equal((await claim.get()).exists, false); assert.equal((await f.business.get()).exists, false);
  assert.equal((await db.doc(`businessProfiles/${f.uid}/locations/initial`).get()).exists, false);
});
