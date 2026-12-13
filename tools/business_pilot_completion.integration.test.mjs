import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { completionUid as uid, completionNickname, planBusinessPilotRepair, repairBusinessPilotNickname } from './business_pilot_completion.mjs';
import { identityTransitionHash as hash, identityTransitionSnapshot as snapshot } from '../functions/business_identity_transition.js';
import { businessIdentityKey } from '../functions/business_identity.js';
import { maskDeletedAccountPublicIdentity } from '../functions/account_public_identity.js';
const sdk = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = sdk('firebase-admin/app'), { getFirestore, Timestamp } = sdk('firebase-admin/firestore');

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
let app, db, auth, baseline, options, authority;
const sourceCommit = 'a'.repeat(40), principal = 'operator@example.test';
const thread = '99bd5d1915148c82993c3c1eca32ba6a497523ab923762750c5db0c6e9c7304d';
const nickname = completionNickname.toLowerCase(), userPath = `users/${uid}`, publicPath = `publicProfiles/${uid}`, nickPath = `nicknames/${nickname}`;
const roots = ['users', 'publicProfiles', 'businessApplications', 'businessProfiles', 'accountRoles', 'accountDeletionRequests', 'bans', 'contentRestrictions', 'rateLimits'];
before(async () => { if (enabled) { app = initializeApp({ projectId: 'shoutout-rules-test' }, 'business-pilot-completion'); db = getFirestore(app); } });
async function clear() {
  if (!db) return;
  for (const c of [...roots, 'archiveIdentityCurrent']) await db.recursiveDelete(db.doc(`${c}/${uid}`));
  for (const path of [nickPath, 'businessIdentityControl/current', `businessIdentityClaims/${businessIdentityKey(db.projectId, 'CZ', 'MVP-926A31D2')}`,
    `contentLifecycleThreads/${thread}`, `shouts/${thread}`, 'businessActivationAudits/completion_test', 'serverOperations/completion_test',
    ...[0, 1, 2].map(n => `contentLifecycleArchive/completion_${n}`)]) await db.doc(path).delete();
}
after(async () => { if (db) { await clear(); await db.terminate(); await deleteApp(app); } });
beforeEach(async () => {
  if (!enabled) return;
  await clear();
  const at = Timestamp.fromMillis(Date.now() - 10000), adoptedAt = Timestamp.fromMillis(Date.now() - 5000);
  auth = { getUser: async () => ({ uid, email: 'synthetic@example.test', emailVerified: true, disabled: false, metadata: { creationTime: new Date(at.toMillis() - 10000).toUTCString() } }) };
  const binding = { schemaVersion: 1, key: businessIdentityKey(db.projectId, 'CZ', 'MVP-926A31D2'), applicationCreateTime: at, authCreatedAt: at };
  const batch = db.batch();
  batch.set(db.doc(userPath), { nickname: 'MVP Business 926a31d2', avatarId: 'fox', email: 'synthetic@example.test', pilotId: 'f794f930926a31d2' });
  batch.set(db.doc(publicPath), { nickname: 'MVP Business 926a31d2', avatarId: 'fox', publicRole: 'business' });
  batch.set(db.doc(`businessProfiles/${uid}`), { officialName: 'MVP Business 926a31d2', countryCode: 'CZ', registrationNumber: 'MVP-926A31D2', status: 'active', identityRevision: 2, identityBinding: binding });
  batch.set(db.doc(`businessApplications/${uid}`), { userId: uid, status: 'active', revision: 5 });
  batch.set(db.doc(`accountRoles/${uid}`), { level: 2, role: 'business' });
  batch.set(db.doc(`businessProfiles/${uid}/locations/branch`), { displayName: 'Unchanged branch' });
  batch.set(db.doc(`businessProfiles/${uid}/locations/branch/entitlements/premium`), { active: false, revision: 2 });
  batch.set(db.doc(`rateLimits/${uid}/actions/createShout`), { count: 7 });
  batch.set(db.doc('businessIdentityControl/current'), { mode: 'active', coverageAudited: true });
  batch.set(db.doc(`businessIdentityClaims/${binding.key}`), { schemaVersion: 2, userId: uid, applicationCreateTime: at, authCreatedAt: at, createdAt: adoptedAt,
    adoption: { schemaVersion: 1, projectId: db.projectId, kind: 'manual-approved', profileCreateTime: at, adoptedAt,
      ...Object.fromEntries(['planDigest', 'operationId', 'evidenceHash', 'originalIdentityHash', 'baseIdentityHash'].map(k => [k, 'b'.repeat(64)])) } });
  batch.set(db.doc(`contentLifecycleThreads/${thread}`), { sourceDrainedAt: adoptedAt, retainUntil: Timestamp.fromMillis(Date.now() + 40 * 86400000) });
  for (const n of [0, 1, 2]) batch.set(db.doc(`contentLifecycleArchive/completion_${n}`), { sourcePath: n === 0 ? `shouts/${thread}` : `shouts/${thread}/comments/completion_${n}`, subjectUserIds: [uid], content: { text: 'Preserved synthetic evidence' } });
  batch.set(db.doc('businessActivationAudits/completion_test'), { applicationId: uid, action: 'reactivate' });
  batch.set(db.doc('serverOperations/completion_test'), { applicationId: uid, action: 'correctBusinessIdentity', expiresAt: Timestamp.fromMillis(Date.now() + 7 * 86400000) });
  await batch.commit();
  const body = { projectId: db.projectId, uid, auth: { createdAt: (await auth.getUser(uid)).metadata.creationTime, emailMatchesOriginal: true },
    roots: (await db.getAll(...roots.map(c => db.doc(`${c}/${uid}`)))).map(snapshot), claim: snapshot(await db.doc(`businessIdentityClaims/${binding.key}`).get()) };
  baseline = { ...body, digest: hash(body) };
  authority = { projectId: db.projectId, sourceCommit, principal };
  options = { sourceCommit, principal };
});
const plan = () => planBusinessPilotRepair(db, auth, baseline, options);
const apply = (p, database = db, extras = {}) => repairBusinessPilotNickname(database, auth, p, { approvedDigest: p.digest, verifyAuthority: async () => authority, ...extras });
const check = (name, fn) => test(name, { skip: !enabled }, fn);

check('three-document repair preserves evidence and enables the actual account identity-masking phase', async () => {
  const p = await plan(), result = await apply(p);
  assert.equal(result.writes, 3);
  const u = await db.doc(userPath).get(), pub = await db.doc(publicPath).get(), nick = await db.doc(nickPath).get();
  assert.equal(u.get('nickname'), completionNickname);
  assert.deepEqual(snapshot(u).createTime, p.before.rows.find(r => r.path === userPath).createTime);
  assert.equal(pub.get('nickname'), completionNickname);
  assert.ok(nick.get('createdAt').toMillis() >= p.issuedAt - 1000);
  assert.ok(nick.get('createdAt').toMillis() <= nick.createTime.toMillis());
  assert.equal((await apply(p)).writes, 0);
  const ref = db.doc(`accountDeletionRequests/${uid}`);
  await ref.set({ userId: uid, status: 'pending' });
  const request = await ref.get();
  const masked = await maskDeletedAccountPublicIdentity({ projectId: db.projectId, userId: uid, requestCreateTime: request.createTime }, db,
    { getUser: async () => { throw Object.assign(Error('deleted'), { code: 'auth/user-not-found' }); } }, { transactionGuard: async () => () => {} });
  assert.equal(masked.state, 'public-identity-masked');
  assert.equal((await db.doc(publicPath).get()).get('accountStatus'), 'deleted');
  assert.equal((await db.doc(nickPath).get()).get('uid'), uid);
  assert.equal((await db.doc('contentLifecycleArchive/completion_0').get()).get('content.text'), 'Preserved synthetic evidence');
});
check('concurrent retries commit one repair and recover after a lost commit response', async () => {
  const p = await plan();
  let committed = false;
  const lostAck = { projectId: db.projectId, doc: (...a) => db.doc(...a), collection: (...a) => db.collection(...a),
    runTransaction: async fn => { await db.runTransaction(fn); committed = true; throw Error('lost-response'); } };
  await assert.rejects(apply(p, lostAck), /lost-response/);
  assert.ok(committed);
  const birth = snapshot(await db.doc(nickPath).get());
  assert.deepEqual((await Promise.all([apply(p), apply(p)])).map(r => r.writes), [0, 0]);
  assert.deepEqual(snapshot(await db.doc(nickPath).get()), birth);
});
check('two workers race safely from an unrepaired fixture', async () => {
  const p = await plan(), results = await Promise.all([apply(p), apply(p)]);
  assert.deepEqual(results.map(r => r.writes).sort(), [0, 3]);
});
check('nickname collision aborts without changing either profile', async () => {
  const p = await plan(); await db.doc(nickPath).set({ uid: 'another-user', nicknameLower: nickname });
  await assert.rejects(apply(p), /business-completion-replay-changed/);
  assert.equal((await db.doc(userPath).get()).get('nickname'), 'MVP Business 926a31d2');
});
check('deleted or reincarnated Auth and wrong authority cannot repair the fixture', async () => {
  const p = await plan(), original = await auth.getUser(uid);
  authority.sourceCommit = 'c'.repeat(40); await assert.rejects(apply(p), /business-completion-authority/); authority.sourceCommit = sourceCommit;
  auth.getUser = async () => ({ ...original, metadata: { creationTime: new Date(Date.now() + 1000).toUTCString() } });
  await assert.rejects(apply(p), /business-completion-auth-changed/);
  auth.getUser = async () => { throw Object.assign(Error('deleted'), { code: 'auth/user-not-found' }); };
  await assert.rejects(apply(p), /deleted/);
  assert.equal((await db.doc(nickPath).get()).exists, false);
});
check('fresh deletion request prevents repair rather than resurrecting a deleting account', async () => {
  const p = await plan(); await db.doc(`accountDeletionRequests/${uid}`).set({ userId: uid, status: 'pending' });
  await assert.rejects(apply(p), /business-completion-account-unavailable/);
  assert.equal((await db.doc(nickPath).get()).exists, false);
});
check('profile change between planning and apply is never overwritten', async () => {
  const p = await plan(); await db.doc(userPath).update({ avatarId: 'owl' });
  await assert.rejects(apply(p), /business-completion-source-changed/);
  assert.equal((await db.doc(userPath).get()).get('avatarId'), 'owl');
  assert.equal((await db.doc(nickPath).get()).exists, false);
});
for (const [label, path] of [['retention', `contentLifecycleThreads/${thread}`], ['quota', `rateLimits/${uid}/actions/createShout`],
  ['audit', 'businessActivationAudits/completion_test'], ['branch premium', `businessProfiles/${uid}/locations/branch/entitlements/premium`],
  ['identity claim', `businessIdentityClaims/${businessIdentityKey('shoutout-rules-test', 'CZ', 'MVP-926A31D2')}`]]) {
  check(`${label} drift stops the transaction without partial profile writes`, async () => {
    const p = await plan(); await db.doc(path).update({ concurrentMarker: true });
    await assert.rejects(apply(p), /business-completion-(protected-changed|identity-claim)/);
    assert.equal((await db.doc(nickPath).get()).exists, false);
  });
}
check('modified plans and expired plans cannot write, but an old confirmed repair can be inspected', async () => {
  const p = await plan(); await assert.rejects(apply({ ...p, uid: 'other' }), /business-completion-plan/);
  await assert.rejects(apply(p, db, { clock: () => new Date(p.issuedAt + 31 * 60000) }), /business-completion-plan-expired/);
  assert.equal((await db.doc(nickPath).get()).exists, false);
  await apply(p);
  assert.equal((await apply(p, db, { clock: () => new Date(p.issuedAt + 31 * 60000) })).writes, 0);
});
check('post-repair changes are not mistaken for an idempotent success', async () => {
  const p = await plan(); await apply(p); await db.doc(userPath).update({ avatarId: 'owl' });
  await assert.rejects(apply(p), /business-completion-replay-changed/);
});
