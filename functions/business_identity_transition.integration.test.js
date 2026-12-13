import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { businessIdentityTransitionRow, buildBusinessIdentityTransitionPlan, applyBusinessIdentityTransition, auditBusinessIdentityTransition } from './business_identity_transition.js';
import { businessIdentityKey, businessAuthCreatedAt, prepareBusinessIdentity, prepareBusinessIdentityPurge } from './business_identity.js';
import { correctBusinessIdentityOperation } from './business_identity_correction.js';
import { operationTestKey } from './test_helpers.js';
import { operationRetryWindowMillis } from './operation_retention.js';
import { legalAcceptanceId } from './callable_security.js';
import { initialAccountPurgeJob, accountPurgeJobRef, accountRetentionMillis } from './account_purge_guard.js';
import { runAccountPurgeJob } from './account_purge_job.js';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'business-identity-transition') : null, db = app ? getFirestore(app) : null;
after(async () => { if (db) { await db.terminate(); await deleteApp(app); } });
async function fixture(t) {
  const suffix = randomUUID(), seed = 'a_' + suffix, manual = 'z_' + suffix, actor = 'admin_' + suffix;
  const number = randomUUID(), principal = 'operator@example.test', sourceCommit = 'a'.repeat(40), clock = () => new Date(Date.now() + 2000);
  const authUsers = new Map(), claimIds = new Set([businessIdentityKey(db.projectId, 'CZ', number), businessIdentityKey(db.projectId, 'CZ', 'MVP-926A31D2')]);
  t.after(async () => {
    for (const id of claimIds) await db.doc(`businessIdentityClaims/${id}`).delete();
    for (const user of [seed, manual, actor]) {
      for (const c of ['businessProfiles', 'businessApplications', 'accountRoles', 'users', 'publicProfiles', 'accountDeletionRequests', 'moderators', 'bans', 'rateLimits']) await db.recursiveDelete(db.doc(`${c}/${user}`));
      for (const collection of ['businessActivationAudits', 'serverOperations']) for (const s of (await db.collection(collection).where('applicationId', '==', user).get()).docs) await s.ref.delete();
    }
    for (const prefix of ['a', 'z']) await db.doc(`nicknames/synth_${prefix}_${suffix.slice(0, 8)}`).delete();
    await db.doc('businessIdentityControl/current').delete();
  });
  for (const [user, kind] of [[seed, 'integration-seed'], [manual, 'manual-approved']]) {
    const method = kind === 'integration-seed' ? 'reset_integration_scenario' : 'manual_admin', at = Timestamp.now();
    const profile = db.doc(`businessProfiles/${user}`), application = db.doc(`businessApplications/${user}`);
    const p = { officialName: 'Synthetic company', displayName: 'Public company', countryCode: 'CZ', registrationNumber: number, status: 'active', activationMethod: method };
    const a = { userId: user, submittedCompanyName: p.officialName, countryCode: 'CZ', registrationNumber: number, status: 'active', revision: 0,
      contactEmail: 'synthetic@example.test', activationMethod: method, activatedAt: at };
    await db.doc(`accountRoles/${user}`).set({ role: 'business', level: 2 });
    const nickname = `synth_${user[0]}_${suffix.slice(0, 8)}`;
    await db.doc(`users/${user}`).set({ nickname, nicknameLower: nickname }); await db.doc(`nicknames/${nickname}`).set({ uid: user });
    if (kind === 'integration-seed') { await profile.set(p); await application.set(a); }
    else {
      await application.set(a); const b = db.batch(); b.create(profile, p);
      b.create(db.doc(`businessActivationAudits/approval_${user}`), { applicationId: user, action: 'approve', administratorId: actor, createdAt: at }); await b.commit();
    }
    authUsers.set(user, { uid: user, email: a.contactEmail, emailVerified: true, disabled: false, metadata: { creationTime: new Date(Date.now() - 86400000).toUTCString() } });
    await profile.collection('locations').doc('branch').set({ active: true, displayName: 'Original branch' });
    await profile.collection('locations').doc('branch').collection('entitlements').doc('premium').set({ active: false, revision: 2 });
    await db.doc(`rateLimits/${user}/actions/shout_branch_fixture`).set({ count: user === seed ? 2 : 3 });
  }
  await db.doc(`users/${actor}`).set({ nickname: 'Synthetic admin' }); await db.doc(`users/${actor}/legal/${legalAcceptanceId}`).set({});
  await db.doc(`accountRoles/${actor}`).set({ level: 5 });
  const rows = [];
  for (const [user, kind] of [[seed, 'integration-seed'], [manual, 'manual-approved']]) {
    const [profile, application, role] = await db.getAll(db.doc(`businessProfiles/${user}`), db.doc(`businessApplications/${user}`), db.doc(`accountRoles/${user}`));
    const paths = [`businessProfiles/${user}/locations/branch`, `businessProfiles/${user}/locations/branch/entitlements/premium`, `rateLimits/${user}/actions/shout_branch_fixture`,
      ...['users', 'publicProfiles', 'moderators', 'bans', 'accountDeletionRequests'].map(c => `${c}/${user}`)];
    rows.push(businessIdentityTransitionRow(db, { profile, application, role, kind, authUser: authUsers.get(user),
      registrationNumber: kind === 'manual-approved' ? 'MVP-926A31D2' : null, approval: kind === 'manual-approved' ? await db.doc(`businessActivationAudits/approval_${user}`).get() : null,
      protectedSnapshots: await db.getAll(...paths.map(p => db.doc(p))) }));
  }
  const plan = buildBusinessIdentityTransitionPlan({ projectId: db.projectId, sourceCommit, principal, operationKey: operationTestKey(suffix, clock()), rows });
  const auth = { getUser: async user => authUsers.get(user) };
  const options = { approvedDigest: plan.digest, clock, verifyAuthority: async () => ({ projectId: db.projectId, sourceCommit, principal, live: false }) };
  const run = more => applyBusinessIdentityTransition(db, auth, plan, { ...options, ...more });
  const audit = more => auditBusinessIdentityTransition(db, auth, plan, { ...options, ...more });
  return { seed, manual, actor, plan, rows, auth, authUsers, options, clock, claimIds, run, audit };
}
test('controlled adoption preserves source times, original application, branch premium and quota; audit activates only complete coverage', { skip: !enabled }, async t => {
  const f = await fixture(t); await assert.rejects(f.audit({ activate: true }), /control-changed/);
  assert.deepEqual(await f.run(), { adopted: 2, replayed: 0, writes: 9 });
  const control = await db.doc('businessIdentityControl/current').get(); assert.equal(control.get('mode'), 'building'); assert.equal(control.get('coverageAudited'), false);
  assert.equal(JSON.stringify(control.data()).includes(f.plan.principal), false); assert.equal(control.get('principal'), undefined);
  const first = await db.doc(f.rows[0].profile.path).get(); const originalAt = first.updateTime;
  assert.deepEqual(await f.run(), { adopted: 0, replayed: 2, writes: 0 }); assert((await first.ref.get()).updateTime.isEqual(originalAt));
  const checked = await f.audit({ activate: true }); assert.equal(checked.profiles, 2); assert.equal(checked.claims, 2);
  assert.equal((await control.ref.get()).get('coverageAudited'), true);
  for (const row of f.rows) {
    const profile = await db.doc(row.profile.path).get(), application = await db.doc(row.application.path).get();
    assert.deepEqual([profile.createTime.seconds, profile.createTime.nanoseconds], row.profile.createTime);
    assert.deepEqual([application.updateTime.seconds, application.updateTime.nanoseconds], row.application.updateTime);
    assert.equal(profile.get('registrationNumber'), row.registrationNumber ?? application.get('registrationNumber'));
    assert.equal((await db.doc(`rateLimits/${row.userId}/actions/shout_branch_fixture`).get()).get('count'), row.userId === f.seed ? 2 : 3);
    const proof = await db.runTransaction(tx => prepareBusinessIdentity(tx, db, { profile, application, authUser: f.authUsers.get(row.userId), now: Timestamp.fromDate(f.clock()), decision: 'reactivate' }));
    assert.equal(proof.claim.get('schemaVersion'), 2); assert.equal(proof.claim.get('adoption.kind'), row.kind);
    assert(proof.claim.get('adoption.adoptedAt').toMillis() > profile.createTime.toMillis());
  }
});
test('lost response and restart resume the original adoption without duplicate audits or a new seven-day deadline', { skip: !enabled }, async t => {
  const f = await fixture(t); let lost = false;
  await assert.rejects(f.run({ afterRow: async () => { if (!lost) { lost = true; throw Error('lost-response'); } } }), /lost-response/);
  assert.equal((await db.collection('businessIdentityClaims').get()).size, 1);
  const first = await db.collection('serverOperations').where('applicationId', '==', f.seed).get(), saved = first.docs[0];
  assert.deepEqual(await f.run(), { adopted: 1, replayed: 1, writes: 4 });
  assert(saved.updateTime.isEqual((await saved.ref.get()).updateTime)); assert.equal(saved.get('expiresAt').toMillis() - saved.get('createdAt').toMillis(), operationRetryWindowMillis);
  await f.audit({ activate: true });
});
test('expired plan, changed sources, unexpected scope and lost operator authority stop before target writes', { skip: !enabled }, async t => {
  for (const kind of ['expired', 'role', 'auth', 'profile', 'deletion', 'extra-profile', 'authority', 'digest']) await t.test(kind, async t => {
    const f = await fixture(t); let more = {};
    if (kind === 'expired') more.clock = () => new Date(f.clock().getTime() + operationRetryWindowMillis);
    if (kind === 'role') await db.doc(f.rows[0].role.path).update({ level: 5 });
    if (kind === 'auth') f.authUsers.get(f.seed).email = 'changed@example.test';
    if (kind === 'profile') await db.doc(f.rows[0].profile.path).update({ displayName: 'Changed' });
    if (kind === 'deletion') await db.doc(`accountDeletionRequests/${f.seed}`).set({ userId: f.seed });
    if (kind === 'extra-profile') { const ref = db.doc(`businessProfiles/extra_${f.seed}`); await ref.set({}); t.after(() => ref.delete()); }
    if (kind === 'authority') more.verifyAuthority = async () => ({ ...await f.options.verifyAuthority(), principal: 'other@example.test' });
    if (kind === 'digest') more.approvedDigest = 'b'.repeat(64);
    await assert.rejects(f.run(more)); assert.equal((await db.collection('businessIdentityClaims').get()).size, 0);
    for (const row of f.rows) assert.equal((await db.doc(row.profile.path).get()).get('identityBinding'), undefined);
    assert.equal((await db.doc('businessIdentityControl/current').get()).exists, false);
  });
});
test('audit-write failure rolls back the entire row and restart completes safely', { skip: !enabled }, async t => {
  const f = await fixture(t);
  const broken = new Proxy(db, { get(real, key) {
    if (key === 'runTransaction') return op => real.runTransaction(tx => op(new Proxy(tx, { get(inner, method) {
      if (method === 'create') return (ref, ...args) => { if (ref.path.startsWith('businessActivationAudits/')) throw Error('injected-audit-failure'); return inner.create(ref, ...args); };
      return typeof inner[method] === 'function' ? inner[method].bind(inner) : inner[method];
    } })));
    return typeof real[key] === 'function' ? real[key].bind(real) : real[key];
  } });
  await assert.rejects(applyBusinessIdentityTransition(broken, f.auth, f.plan, f.options), /injected-audit-failure/);
  assert.equal((await db.collection('businessIdentityClaims').get()).size, 0); assert.equal((await db.doc(f.rows[0].profile.path).get()).get('identityBinding'), undefined);
  assert.equal((await f.run()).adopted, 2);
});
test('role loss or Auth replacement between rows stops the second adoption and cannot activate partial coverage', { skip: !enabled }, async t => {
  for (const kind of ['role', 'auth']) await t.test(kind, async t => {
    const f = await fixture(t); let changed = false;
    await assert.rejects(f.run({ afterRow: async () => {
      if (changed) return; changed = true;
      if (kind === 'role') await db.doc(f.rows[1].role.path).update({ level: 1 });
      else f.authUsers.get(f.manual).metadata.creationTime = new Date(Date.now() + 10000).toUTCString();
    } }));
    assert.equal((await db.doc(`businessIdentityClaims/${f.rows[0].afterKey}`).get()).exists, true);
    assert.equal((await db.doc(`businessIdentityClaims/${f.rows[1].afterKey}`).get()).exists, false);
    await assert.rejects(f.audit({ activate: true })); assert.equal((await db.doc('businessIdentityControl/current').get()).get('coverageAudited'), false);
  });
});
test('two operators cannot double-adopt; changed principal, receipt and provenance cannot acknowledge corrupted state', { skip: !enabled }, async t => {
  const f = await fixture(t), results = await Promise.all([f.run(), f.run()]);
  assert.equal(results.reduce((n, r) => n + r.adopted, 0), 2);
  assert.equal((await db.collection('businessActivationAudits').where('action', '==', 'adoptBusinessIdentity').get()).size, 2);
  const claim = db.doc(`businessIdentityClaims/${f.rows[0].afterKey}`), original = await claim.get();
  await claim.update({ 'adoption.evidenceHash': 'b'.repeat(64) });
  await assert.rejects(f.run(), /replay-changed/); await assert.rejects(f.audit({ activate: true }), /coverage-unproven/);
  await claim.set(original.data());
  const other = buildBusinessIdentityTransitionPlan({ ...f.plan, principal: 'other@example.test' });
  await assert.rejects(applyBusinessIdentityTransition(db, f.auth, other, { ...f.options, approvedDigest: other.digest,
    verifyAuthority: async () => ({ ...await f.options.verifyAuthority(), principal: other.principal }) }), /control-changed/);
});
test('adopted reverse-order seed remains correctable and purgeable after adoption audit removal without forging historical approval', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(); await f.audit({ activate: true });
  for (const row of f.rows) {
    const profile = await db.doc(row.profile.path).get(), application = await db.doc(row.application.path).get();
    const claim = await db.doc(`businessIdentityClaims/${row.afterKey}`).get();
    await db.doc(`businessActivationAudits/${claim.get('adoption.operationId')}`).delete();
    const targetAuth = f.authUsers.get(row.userId), authTime = businessAuthCreatedAt(targetAuth);
    const input = { auth: { uid: f.actor, token: { email: 'admin@example.test', email_verified: true } }, app: { appId: 'synthetic' }, data: {
      expectedUserId: f.actor, businessId: row.userId, expectedRevision: 0, expectedOrigin: [profile.createTime.seconds, profile.createTime.nanoseconds,
        application.createTime.seconds, application.createTime.nanoseconds, authTime.seconds, authTime.nanoseconds], officialName: 'Corrected synthetic',
      countryCode: 'SK', registrationNumber: randomUUID(), note: 'Documented correction', idempotencyKey: operationTestKey(randomUUID(), f.clock()) } };
    const result = await correctBusinessIdentityOperation(input, db, f.auth, f.clock, { enabled: true, controlDigest: f.plan.digest }); assert.equal(result.revision, 1);
    const newKey = businessIdentityKey(db.projectId, 'SK', input.data.registrationNumber); f.claimIds.add(newKey);
    const corrected = await profile.ref.get();
    const proof = await db.runTransaction(tx => prepareBusinessIdentity(tx, db, { application, profile: corrected, authUser: targetAuth,
      now: Timestamp.fromDate(f.clock()), decision: 'reactivate' }));
    assert.equal(proof.claim.get('adoption.operationId'), claim.get('adoption.operationId'));
    const identity = { userId: row.userId, requestCreateTime: Timestamp.fromMillis(Date.now() + 5000) };
    await db.runTransaction(async tx => { const p = await prepareBusinessIdentityPurge(tx, db, corrected, { identity, enabled: true }); p.apply(); tx.delete(corrected.ref); });
    assert.equal((await db.doc(`businessIdentityClaims/${newKey}`).get()).exists, false);
  }
});
test('full retained account purge resumes a seeded adoption at its original deadline, retaining the foreign adopted company', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(); const ref = db.doc(`accountDeletionRequests/${f.seed}`); await ref.set({ userId: f.seed, status: 'pending' });
  const request = await ref.get(), identity = { projectId: db.projectId, userId: f.seed, requestCreateTime: request.createTime }, jobRef = accountPurgeJobRef(db, identity);
  await jobRef.set(initialAccountPurgeJob(identity, Timestamp.now())); t.after(() => jobRef.delete());
  let millis = request.createTime.toMillis() + accountRetentionMillis - 1;
  const missing = { getUser: async () => { throw Object.assign(Error('missing'), { code: 'auth/user-not-found' }); } };
  const options = { pageSize: 50, leaseMillis: 120000, retryDelayMillis: 1, clock: () => new Date(millis), businessIdentityEnabled: true, storageStep: async () => ({ complete: true }) };
  assert.equal((await runAccountPurgeJob(identity, db, missing, options)).state, 'deferred'); millis++;
  let stopped = false, result;
  for (let n = 0; n < 35; n++) {
    result = await runAccountPurgeJob(identity, db, missing, { ...options, beforeCommit: async event => {
      if (!stopped && event.path === f.rows[0].profile.path && event.operation === 'delete') { stopped = true; throw Error('injected-restart'); }
    } }).catch(e => { assert.match(e.message, /injected-restart/); return { state: 'purging' }; });
    if (result.state === 'purged') break; assert.equal(result.state, 'purging'); millis++;
  }
  assert(stopped); assert.equal(result.state, 'purged'); assert.equal((await db.doc(`businessIdentityClaims/${f.rows[0].afterKey}`).get()).exists, false);
  assert.equal((await db.doc(f.rows[1].profile.path).get()).exists, true); assert.equal((await db.doc(`businessIdentityClaims/${f.rows[1].afterKey}`).get()).exists, true);
});
