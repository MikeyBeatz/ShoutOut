import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { setNicknameOperation, nicknameNormalizationVersion } from './nickname.js';
import { maskDeletedAccountPublicIdentity } from './account_public_identity.js';
import { accountDeletionJobRef, runAccountShoutHidingJob } from './account_deletion_job.js';
import { accountPurgeJobRef, accountRetentionMillis, initialAccountPurgeJob } from './account_purge_guard.js';
import { runAccountPurgeJob } from './account_purge_job.js';
import { legalAcceptanceId } from './callable_security.js';
import { initialNicknameNamespaceTransition, nicknameNamespaceCheckpoint } from './nickname_namespace_epoch.js';
import { buildNicknameNamespaceTransitionPlan, beginNicknameNamespaceTransition, stepNicknameNamespaceTransition,
  finishNicknameNamespaceTransition, pauseNicknameNamespaceTransition } from './nickname_namespace_transition.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'nickname-namespace-mutations') : null;
const db = app ? getFirestore(app) : null;
const avatar = { avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' };
const missing = { async getUser() { throw Object.assign(Error('missing'), { code: 'auth/user-not-found' }); } };
after(async () => { if (app) { await db.terminate();await deleteApp(app); } });

function auditControl(revision = 7, phase = 'building') {
  const transition = initialNicknameNamespaceTransition('a'.repeat(64), revision);
  if (phase === 'ready') {
    transition.phase = 'ready';transition.done = { users: true, publicProfiles: true, nicknames: true };
  } else {
    transition.cursors.users = 'previously_scanned';transition.counts.users = 1;transition.kinds.current = 1;
  }
  transition.checkpoint = nicknameNamespaceCheckpoint(transition);
  return { schemaVersion: 1, mode: phase === 'ready' ? 'ready' : 'paused', normalizationVersion: nicknameNormalizationVersion,
    registrationCancellationVersion: 1, namespaceRevision: revision, coverageAudited: phase === 'ready', transition };
}
function invalidated(saved, revision) {
  assert.equal(saved.get('namespaceRevision'), revision);assert.equal(saved.get('coverageAudited'), false);
  const transition = saved.get('transition');assert.equal(transition.phase, 'building');assert.equal(transition.epoch, revision);
  assert.deepEqual(transition.cursors, { users: null, publicProfiles: null, nicknames: null });
  assert.deepEqual(transition.counts, { users: 0, publicProfiles: 0, nicknames: 0 });
  assert.deepEqual(transition.done, { users: false, publicProfiles: false, nicknames: false });
  assert.equal(transition.previousCheckpoint, null);assert.equal(transition.lastStep, null);
  assert.equal(transition.checkpoint, nicknameNamespaceCheckpoint(transition));
}
async function fixture(t) {
  const uid = 'mutation_' + randomUUID().replaceAll('-', ''), name = 'Name_' + uid.slice(-12), key = name.toLowerCase();
  const control = db.doc('nicknameAuthorityControl/current'), user = db.doc(`users/${uid}`), pub = db.doc(`publicProfiles/${uid}`),
    claim = db.doc(`nicknames/${key}`), requestRef = db.doc(`accountDeletionRequests/${uid}`), progress = db.doc(`namespaceMutationProgress/${uid}`);
  const roots = new Set([user, pub, claim, requestRef, progress, db.doc(`businessApplications/${uid}`), db.doc(`accountRoles/${uid}`)]);
  let millis = Date.now(), serial = 0;
  const born = millis - 86400000;
  const authRecord = { uid, email: `${uid}@example.test`, emailVerified: true, disabled: false, metadata: { creationTime: new Date(born).toISOString() } };
  const auth = { getUser: async () => authRecord }, clock = () => new Date(millis);
  const request = (mode = 'create', nickname = name) => {
    roots.add(db.doc(`nicknames/${nickname.toLowerCase()}`));
    return { auth: { uid, token: { email_verified: true, email: authRecord.email, auth_time: Math.floor(born / 1000) } }, app: { appId: 'local-only' },
      data: { expectedUserId: uid, idempotencyKey: `op1_${Math.floor(millis / 1000)}_${(++serial).toString(16).padStart(32, '0')}`,
        mode, nickname, ...(mode === 'create' ? { initialProfile: { language: 'cs', ...avatar } } : {}) } };
  };
  await user.collection('legal').doc(legalAcceptanceId).set({ accepted: true });
  t.after(async () => {
    for (const receipt of (await db.collection('serverOperations').where('userId', '==', uid).get()).docs) await receipt.ref.delete();
    for (const ref of roots) await db.recursiveDelete(ref);
    await control.delete();
  });
  return { uid, name, key, control, user, pub, claim, requestRef, progress, roots, born, authRecord, auth, clock, request,
    time: value => millis = value, advance: amount => millis += amount,
    run: req => setNicknameOperation(req, db, { auth, clock }),
    async seedIdentity() {
      const createdAt = Timestamp.fromMillis(born);
      await user.set({ nickname: name, nicknameLower: key, createdAt, nicknameChangedAt: createdAt, nicknameChangeCount: 0, language: 'cs', ...avatar });
      await pub.set({ nickname: name, ...avatar });await claim.set({ uid, nickname: name, nicknameLower: key, createdAt });
    },
    async pendingDeletion() {
      await requestRef.set({ userId: uid, status: 'pending', email: authRecord.email });
      const saved = await requestRef.get();millis = Math.max(millis, saved.createTime.toMillis() + 1);
      return { projectId: db.projectId, userId: uid, requestCreateTime: saved.createTime };
    } };
}

test('real profile create and rename advance the same transaction epoch; replay and paused writes do not', { skip: !enabled }, async t => {
  const f = await fixture(t);await f.control.set(auditControl(7, 'ready'));
  const create = f.request(), created = await f.run(create);
  assert.equal((await f.control.get()).get('namespaceRevision'), 8);
  assert.equal((await f.user.get()).get('nickname'), created.nickname);
  assert.equal((await f.pub.get()).get('nickname'), created.nickname);
  assert.equal((await f.claim.get()).get('uid'), f.uid);
  const afterCreate = await f.control.get();await f.run(create);
  assert(afterCreate.updateTime.isEqual((await f.control.get()).updateTime));
  const rename = f.request('rename', f.name + '2');await f.run(rename);
  const afterRename = await f.control.get();assert.equal(afterRename.get('namespaceRevision'), 9);
  assert.equal((await f.claim.get()).exists, false);assert.equal((await f.user.get()).get('nicknameChangeCount'), 1);
  await f.run(rename);assert(afterRename.updateTime.isEqual((await f.control.get()).updateTime));
  await f.control.set(auditControl(9));const paused = await f.control.get(), before = await f.user.get();
  await assert.rejects(f.run(f.request('rename', f.name + '3')), error => error.message === 'nickname-authority-not-ready');
  assert(paused.updateTime.isEqual((await f.control.get()).updateTime));assert(before.updateTime.isEqual((await f.user.get()).updateTime));
});

test('corrupt namespace control rolls back all actual profile and claim creation', { skip: !enabled }, async t => {
  const f = await fixture(t), malformed = auditControl(7, 'ready');malformed.transition.epoch = 6;
  await f.control.set(malformed);const before = await f.control.get();
  await assert.rejects(f.run(f.request()), /nickname-namespace-epoch-invalid/);
  for (const ref of [f.user, f.pub, f.claim]) assert.equal((await ref.get()).exists, false);
  assert.equal((await db.collection('serverOperations').where('userId', '==', f.uid).get()).size, 0);
  assert(before.updateTime.isEqual((await f.control.get()).updateTime));
});

async function masking(f) {
  await f.seedIdentity();const identity = await f.pendingDeletion();await f.progress.set({ count: 0 });
  const options = { clock: f.clock, transactionGuard: async (tx, change) => {
    const saved = await tx.get(f.progress);
    return () => { if (change.changed) tx.update(f.progress, { count: saved.get('count') + 1 }); };
  } };
  return { identity, options, run: () => maskDeletedAccountPublicIdentity(identity, db, missing, options) };
}
test('actual public masking invalidates a partial namespace audit once without moving the sixty-day deadline', { skip: !enabled }, async t => {
  const f = await fixture(t), mask = await masking(f);await f.control.set(auditControl());
  const originalRequest = await f.requestRef.get(), originalClaim = await f.claim.get(), originalUser = await f.user.get();
  const result = await mask.run();invalidated(await f.control.get(), 8);
  assert.equal(result.retainUntil.toMillis(), mask.identity.requestCreateTime.toMillis() + accountRetentionMillis);
  assert.deepEqual((await f.pub.get()).data(), { schemaVersion: 1, accountStatus: 'deleted' });
  assert(originalClaim.updateTime.isEqual((await f.claim.get()).updateTime));assert(originalUser.updateTime.isEqual((await f.user.get()).updateTime));
  assert(originalRequest.updateTime.isEqual((await f.requestRef.get()).updateTime));
  const once = await f.control.get();assert.equal((await mask.run()).changed, false);
  assert(once.updateTime.isEqual((await f.control.get()).updateTime));assert.equal((await f.progress.get()).get('count'), 1);
});
test('corrupt control cannot commit public masking or its actual progress callback', { skip: !enabled }, async t => {
  const f = await fixture(t), mask = await masking(f), malformed = auditControl();malformed.namespaceRevision++;
  await f.control.set(malformed);const before = await f.pub.get(), control = await f.control.get();
  await assert.rejects(mask.run(), /nickname-namespace-epoch-invalid/);
  assert(before.updateTime.isEqual((await f.pub.get()).updateTime));assert(control.updateTime.isEqual((await f.control.get()).updateTime));
  assert.equal((await f.progress.get()).get('count'), 0);
});

const emptyBucket = { name: 'shoutout-rules-test.firebasestorage.app', async getMetadata() { return [{}]; }, async getFiles() { return [[]]; } };
test('real account purge invalidates the partial audit at ingress and at final owned-claim removal, with no deadline extension', { skip: !enabled }, async t => {
  const f = await fixture(t);await f.seedIdentity();const identity = await f.pendingDeletion();
  const jobRef = accountPurgeJobRef(db, identity), mainRef = accountDeletionJobRef(db, identity);f.roots.add(jobRef);f.roots.add(mainRef);
  await mainRef.set({ reservationKey: f.key, leaseToken: null, leaseUntil: null, nextAttemptAt: null, phase: 'content-archived' });
  await jobRef.set(initialAccountPurgeJob(identity, Timestamp.fromDate(f.clock())));
  const deadline = identity.requestCreateTime.toMillis() + accountRetentionMillis;f.time(deadline);await f.control.set(auditControl());
  const options = { pageSize: 1, leaseMillis: 120000, retryDelayMillis: 10, bucket: emptyBucket, clock: f.clock };
  assert.equal((await runAccountPurgeJob(identity, db, missing, options)).state, 'purging');
  invalidated(await f.control.get(), 8);assert.equal((await f.user.get()).exists, false);
  assert.equal((await jobRef.get()).get('retainUntil').toMillis(), deadline);assert.equal((await f.claim.get()).exists, true);
  await f.control.set(auditControl(8));options.pageSize = 50;
  let completed = false;
  for (let i = 0; i < 50; i++) {
    f.advance(100);const result = await runAccountPurgeJob(identity, db, missing, options);
    if (result.state === 'purged') { completed = true;break; }
    assert.equal(result.state, 'purging', JSON.stringify(result));assert.equal((await jobRef.get()).get('retainUntil').toMillis(), deadline);
  }
  assert(completed, 'bounded real purge must complete');assert.equal((await f.claim.get()).exists, false);
  invalidated(await f.control.get(), 9);const done = await f.control.get();
  assert.equal((await runAccountPurgeJob(identity, db, missing, options)).state, 'purged');
  assert(done.updateTime.isEqual((await f.control.get()).updateTime));
});

test('actual incomplete-registration closure creates its public tombstone and invalidates the audit only once', { skip: !enabled }, async t => {
  const f = await fixture(t);await f.control.set(auditControl());
  const request = f.request();request.data = { expectedUserId: f.uid, idempotencyKey: request.data.idempotencyKey,
    mode: 'cancel-registration', expectedAuthCreatedAtMillis: f.born };
  await f.run(request);const saved = await f.requestRef.get();
  const identity = { projectId: db.projectId, userId: f.uid, requestCreateTime: saved.createTime };
  const jobRef = accountDeletionJobRef(db, identity), purgeRef = accountPurgeJobRef(db, identity);f.roots.add(jobRef);f.roots.add(purgeRef);
  f.time(saved.createTime.toMillis() + 1);
  const options = { pageSize: 50, leaseMillis: 120000, retryDelayMillis: 10, authWaitMillis: 86400000,
    privateCleanupEnabled: true, readSyncEnabled: true, contentArchiveEnabled: true, confirmAuthDeletionEnabled: true,
    publicIdentityEnabled: true, reactionRemovalEnabled: true, retentionPurgeEnabled: true, clock: f.clock, logoBucket: emptyBucket, bucket: emptyBucket };
  let completed = false;
  for (let i = 0; i < 20; i++) {
    const result = await runAccountShoutHidingJob(identity, db, missing, options);
    if (result.state === 'registration-closed') { completed = true;break; }
    assert(['cleaning-private', 'deferred'].includes(result.state), JSON.stringify(result));f.advance(100);
  }
  assert(completed);invalidated(await f.control.get(), 8);
  assert.deepEqual((await f.pub.get()).data(), { schemaVersion: 1, accountStatus: 'deleted' });
  const deadline = saved.createTime.toMillis() + accountRetentionMillis;
  assert.equal((await jobRef.get()).get('retainUntil').toMillis(), deadline);assert.equal((await purgeRef.get()).get('retainUntil').toMillis(), deadline);
  const confirmed = await f.requestRef.get();assert(confirmed.createTime.isEqual(saved.createTime));
  assert(confirmed.get('retainUntil').isEqual(saved.get('retainUntil')));assert(confirmed.get('authDeletionConfirmedAt') instanceof Timestamp);
  const once = await f.control.get();assert.equal((await runAccountShoutHidingJob(identity, db, missing, options)).state, 'registration-closed');
  assert(once.updateTime.isEqual((await f.control.get()).updateTime));
});

test('real namespace adoption and activation compose with new profile writers and cancellation after pause', { skip: !enabled }, async t => {
  const legacy = await fixture(t);await legacy.seedIdentity();
  const plan = buildNicknameNamespaceTransitionPlan({ projectId: db.projectId, sourceCommit: 'b'.repeat(40),
    operationKey: `op1_${Math.floor(legacy.clock().getTime() / 1000)}_${'c'.repeat(32)}` });
  const options = { apply: true, approvedDigest: plan.digest, clock: legacy.clock,
    verifyAuthority: async () => ({ projectId: db.projectId, sourceCommit: plan.sourceCommit,
      compatibleWriterEpoch: 1, rulesGateClosed: true, drained: true, emulator: true, live: false }) };
  let step = await beginNicknameNamespaceTransition(db, plan, options);
  const collections = [];
  for (let i = 0; i < 3; i++) {
    step = await stepNicknameNamespaceTransition(db, plan, { ...options, expectedCheckpoint: step.checkpoint });
    collections.push(step.collection);assert.equal(step.issues, 0);
  }
  assert.deepEqual(collections, ['users', 'publicProfiles', 'nicknames']);
  const audited = await legacy.control.get();assert.equal(audited.get('transition.kinds.adopt'), 1);
  assert.equal((await legacy.user.get()).get('nicknameNormalizationVersion'), nicknameNormalizationVersion);
  await finishNicknameNamespaceTransition(db, plan, { ...options, expectedCheckpoint: step.checkpoint });
  assert.equal((await legacy.control.get()).get('mode'), 'ready');
  const newcomer = await fixture(t);await newcomer.run(newcomer.request());
  await legacy.run(legacy.request('rename', legacy.name + '2'));
  const written = await legacy.control.get();assert.equal(written.get('namespaceRevision'), 2);
  assert.equal((await newcomer.pub.get()).get('nickname'), newcomer.name);
  assert.equal((await legacy.claim.get()).exists, false);
  await pauseNicknameNamespaceTransition(db, plan, { ...options, expectedCheckpoint: written.get('transition.checkpoint') });
  const paused = await legacy.control.get();assert.equal(paused.get('mode'), 'paused');
  assert.equal(paused.get('registrationCancellationVersion'), 1);
  const incomplete = await fixture(t), cancellation = incomplete.request();
  cancellation.data = { expectedUserId: incomplete.uid, idempotencyKey: cancellation.data.idempotencyKey,
    mode: 'cancel-registration', expectedAuthCreatedAtMillis: incomplete.born };
  assert.equal((await incomplete.run(cancellation)).ready, true);
  assert.equal((await incomplete.requestRef.get()).get('status'), 'pending');
  assert.equal((await incomplete.user.get()).exists, false);
  assert(paused.updateTime.isEqual((await legacy.control.get()).updateTime));
});
