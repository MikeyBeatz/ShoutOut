import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { reviewBusinessApplicationOperation as review } from './business_review.js';
import { businessIdentityKey, prepareBusinessIdentityPurge } from './business_identity.js';
import { businessAuthCreatedAt } from './business_identity.js';
import { correctBusinessIdentityOperation as correct } from './business_identity_correction.js';
import { businessIdentityAdoptionRow, buildBusinessIdentityAdoptionPlan, adoptBusinessIdentities } from './business_identity_adoption.js';
import { activateBusinessAccount } from '../tools/business_activation.mjs';
import { operationTestKey } from './test_helpers.js';
import { accountPurgeJobRef, initialAccountPurgeJob, accountRetentionMillis } from './account_purge_guard.js';
import { runAccountPurgeJob } from './account_purge_job.js';
import { createShoutOperation } from './create_shout.js';
import { setBranchPremiumOperation } from './business_branch_premium.js';
import { branchPublicationRatePath, branchPublicationScope } from './business_branch_publication_limits.js';
import { legalAcceptanceId } from './callable_security.js';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'business-identity-local') : null, db = app ? getFirestore(app) : null;
after(async () => { if (db) { await db.terminate(); await deleteApp(app); } });
const opts = { identityClaimsEnabled: true };
const fields = number => ({ countryCode: 'CZ', registrationNumber: number, submittedCompanyName: 'Synthetic Business', submittedAddress: 'Synthetic 1',
  submittedCity: 'City', submittedPostalCode: '40001', initialLocationName: 'Branch', initialLocationAddress: 'Synthetic 2', initialLocationCity: 'City',
  initialLocationPostalCode: '40001', initialLocationCountryCode: 'CZ', initialLocation: new GeoPoint(50.53, 14.13), initialLocationProviderPlaceId: 'synthetic' });
async function fixture(t, number = randomUUID()) {
  const actor = randomUUID(), target = randomUUID(), issued = new Date(), email = 'synthetic@example.test';
  const application = db.doc(`businessApplications/${target}`), profile = db.doc(`businessProfiles/${target}`), claim = db.doc(`businessIdentityClaims/${businessIdentityKey(db.projectId, 'CZ', number)}`);
  await db.doc(`users/${actor}`).set({ nickname: 'Synthetic admin' }); await db.doc(`users/${actor}/legal/acceptance_2026_07_25`).set({});
  await db.doc(`accountRoles/${actor}`).set({ level: 5 });
  await application.set({ ...fields(number), userId: target, contactEmail: email, status: 'checking' });
  const authUser = { uid: target, email, emailVerified: true, disabled: false, metadata: { creationTime: new Date(issued.getTime() - 86400000).toUTCString() } };
  const auth = { getUser: async () => authUser }, clock = () => new Date(Date.now() + 2000);
  const request = (decision, revision = 0, label = decision) => ({ auth: { uid: actor, token: { email, email_verified: true } }, app: { appId: 'synthetic' }, data: {
    expectedUserId: actor, applicationId: target, expectedRevision: revision, decision, note: decision === 'suspend' ? 'Synthetic review' : '', idempotencyKey: operationTestKey(label, issued) } });
  t.after(async () => {
    for (const collection of ['businessActivationAudits', 'serverOperations']) for (const row of (await db.collection(collection).where('applicationId', '==', target).get()).docs) await row.ref.delete();
    for (const user of [actor, target]) for (const c of ['users', 'publicProfiles', 'accountRoles', 'businessApplications', 'businessProfiles', 'accountDeletionRequests']) await db.recursiveDelete(db.doc(`${c}/${user}`));
    await claim.delete();
  });
  return { actor, target, application, profile, claim, authUser, auth, clock, request,
    run: (r, database = db, options = opts) => review(r, database, auth, clock, options) };
}
test('two approved identities racing for one canonical company create exactly one role/profile/branch/claim', { skip: !enabled }, async t => {
  const number = randomUUID(), a = await fixture(t, number), b = await fixture(t, number.toUpperCase());
  const results = await Promise.allSettled([a.run(a.request('approve')), b.run(b.request('approve'))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const loser = results[0].status === 'rejected' ? a : b;
  assert.equal(results.find(r => r.status === 'rejected').reason.message, 'business-identity-in-use');
  assert.equal((await loser.profile.get()).exists, false); assert.equal((await db.doc(`accountRoles/${loser.target}`).get()).exists, false);
  assert.equal((await loser.application.get()).get('status'), 'checking');
  assert.equal((await db.collection('serverOperations').where('applicationId', '==', loser.target).get()).size, 0);
});
test('suspension retains claim, billing edits do not change it, reactivation/replay make no extra allocation', { skip: !enabled }, async t => {
  const f = await fixture(t, ' 00 ab-' + randomUUID().slice(0, 24)), request = f.request('approve');
  await f.run(request); const claim = await f.claim.get(), profile = await f.profile.get();
  assert.equal(profile.get('registrationNumber'), (await f.application.get()).get('registrationNumber').replace(/\s/g, '').toUpperCase());
  assert.equal(claim.get('registrationNumber'), undefined);
  await f.run(request); assert(claim.updateTime.isEqual((await f.claim.get()).updateTime));
  await f.profile.update({ billingCity: 'Changed billing city' });
  await f.run(f.request('suspend', 1)); assert(claim.updateTime.isEqual((await f.claim.get()).updateTime));
  const duplicate = await fixture(t, profile.get('registrationNumber'));
  await assert.rejects(duplicate.run(duplicate.request('approve')), e => e.message === 'business-identity-in-use');
  await f.run(f.request('reactivate', 2)); assert(claim.updateTime.isEqual((await f.claim.get()).updateTime));
  assert.equal((await f.profile.get()).get('billingCity'), 'Changed billing city');
});
test('off mode keeps old approval contract; enabling it cannot silently adopt an unbound legacy profile', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve'), db, {});
  assert.equal((await f.claim.get()).exists, false); assert.equal((await f.profile.get()).get('identityBinding'), undefined);
  await f.run(f.request('suspend', 1), db, {});
  await assert.rejects(f.run(f.request('reactivate', 2)), e => e.message === 'business-identity-origin-unproven');
  assert.equal((await f.profile.get()).get('status'), 'suspended');
});
test('target Auth replacement or unproven creation prevents new claims and stale receipt reuse', { skip: !enabled }, async t => {
  const f = await fixture(t), input = f.request('approve');
  const metadata = f.authUser.metadata; delete f.authUser.metadata;
  await assert.rejects(f.run(input), e => e.message === 'business-identity-origin-unproven'); assert.equal((await f.claim.get()).exists, false);
  f.authUser.metadata = metadata; await f.run(input); await f.run(f.request('suspend', 1));
  f.authUser.metadata = { creationTime: new Date().toUTCString() };
  await assert.rejects(f.run(f.request('reactivate', 2)), e => e.message === 'business-identity-origin-unproven');
  await assert.rejects(f.run(input), e => e.message === 'business-identity-origin-unproven');
  assert.equal((await f.profile.get()).get('status'), 'suspended');
});
test('role loss and deletion fence replay; audit failure rolls back identity allocation', { skip: !enabled }, async t => {
  const f = await fixture(t), input = f.request('approve');
  const broken = new Proxy(db, { get(real, key) {
    if (key === 'runTransaction') return op => real.runTransaction(tx => op(new Proxy(tx, { get(inner, method) {
      if (method === 'create') return (ref, ...args) => { if (ref.path.startsWith('businessActivationAudits/')) throw Error('injected'); return inner.create(ref, ...args); };
      return typeof inner[method] === 'function' ? inner[method].bind(inner) : inner[method];
    } })));
    return typeof real[key] === 'function' ? real[key].bind(real) : real[key];
  } });
  await assert.rejects(f.run(input, broken), /injected/); assert.equal((await f.claim.get()).exists, false); assert.equal((await f.profile.get()).exists, false);
  await f.run(input); await db.doc(`accountRoles/${f.actor}`).update({ level: 4 });
  await assert.rejects(f.run(input), e => e.code === 'permission-denied');
  await db.doc(`accountRoles/${f.actor}`).update({ level: 5 }); await db.doc(`accountDeletionRequests/${f.target}`).set({ userId: f.target });
  await assert.rejects(f.run(input), e => e.code === 'failed-precondition'); assert.equal((await f.claim.get()).get('userId'), f.target);
});
test('an old application receipt cannot acknowledge a recreated application or recreate its released claim', { skip: !enabled }, async t => {
  const f = await fixture(t), input = f.request('approve'); await f.run(input);
  const original = (await f.application.get()).data(); await f.application.delete(); await f.application.set(original);
  await f.claim.delete(); await assert.rejects(f.run(input), e => e.message === 'business-identity-origin-unproven');
  assert.equal((await f.claim.get()).exists, false);
});
test('final account purge atomically releases exact claim after the unchanged 60 days, resumes and permits a new owner', { skip: !enabled }, async t => {
  const number = randomUUID(), f = await fixture(t, number); await f.run(f.request('approve'));
  const key = 'synthetic_' + f.target.replaceAll('-', '').slice(0, 10), requestRef = db.doc(`accountDeletionRequests/${f.target}`);
  await db.doc(`users/${f.target}`).set({ nickname: key, nicknameLower: key }); await db.doc(`nicknames/${key}`).set({ uid: f.target });
  await requestRef.set({ userId: f.target, status: 'pending' });
  const request = await requestRef.get(), identity = { projectId: db.projectId, userId: f.target, requestCreateTime: request.createTime }, jobRef = accountPurgeJobRef(db, identity);
  await jobRef.set(initialAccountPurgeJob(identity, Timestamp.now()));
  let millis = request.createTime.toMillis() + accountRetentionMillis - 1;
  const missing = { getUser: async () => { throw Object.assign(Error('missing'), { code: 'auth/user-not-found' }); } };
  const options = { pageSize: 50, leaseMillis: 120000, retryDelayMillis: 1, clock: () => new Date(millis), businessIdentityEnabled: true,
    storageStep: async () => ({ complete: true }) };
  t.after(async () => { await jobRef.delete(); await db.doc(`nicknames/${key}`).delete(); });
  assert.equal((await runAccountPurgeJob(identity, db, missing, options)).state, 'deferred'); assert.equal((await f.claim.get()).exists, true);
  let stopped = false, result; millis++;
  for (let n = 0; n < 30; n++) {
    result = await runAccountPurgeJob(identity, db, missing, { ...options, beforeCommit: async event => {
      if (!stopped && event.path === f.profile.path && event.operation === 'delete') { stopped = true; throw Error('injected-restart'); }
    } }).catch(e => { assert.match(e.message, /injected-restart/); return { state: 'purging' }; });
    if (result.state === 'purged') break; assert.equal(result.state, 'purging'); millis++;
    if (stopped && (await f.profile.get()).exists) assert.equal((await f.claim.get()).exists, true);
  }
  assert(stopped); assert.equal(result.state, 'purged'); assert.equal((await f.profile.get()).exists, false); assert.equal((await f.claim.get()).exists, false);
  const next = await fixture(t, number); await next.run(next.request('approve')); assert.equal((await next.claim.get()).get('userId'), next.target);
  assert.equal((await runAccountPurgeJob(identity, db, missing, options)).state, 'purged'); assert.equal((await next.claim.get()).get('userId'), next.target);
});
test('a replaced claim and disabled cleanup cannot remove another incarnation or orphan a bound profile', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve')); const profile = await f.profile.get();
  const identity = { userId: f.target, requestCreateTime: Timestamp.fromMillis(Date.now() + 5000) };
  await assert.rejects(db.runTransaction(tx => prepareBusinessIdentityPurge(tx, db, profile, { identity })), /purge-unproven/);
  await f.claim.update({ userId: 'new-incarnation' });
  await assert.rejects(db.runTransaction(async tx => { const plan = await prepareBusinessIdentityPurge(tx, db, profile, { identity, enabled: true }); plan.apply(); } ), /purge-replaced/);
  assert.equal((await f.claim.get()).get('userId'), 'new-incarnation'); assert.equal((await f.profile.get()).exists, true);
});
test('new claim adds one point read/write, replay adds neither and suspension/reactivation only verify the same point', { skip: !enabled }, async t => {
  const f = await fixture(t), counts = { reads: 0, writes: 0 };
  const metered = new Proxy(db, { get(real, key) {
    if (key === 'runTransaction') return op => real.runTransaction(tx => op(new Proxy(tx, { get(inner, method) {
      if (['get', 'create', 'set', 'update', 'delete'].includes(method)) return (ref, ...args) => {
        if (ref.path?.startsWith('businessIdentityClaims/')) counts[method === 'get' ? 'reads' : 'writes']++;
        return inner[method](ref, ...args);
      };
      return typeof inner[method] === 'function' ? inner[method].bind(inner) : inner[method];
    } })));
    return typeof real[key] === 'function' ? real[key].bind(real) : real[key];
  } });
  const input = f.request('approve'); await f.run(input, metered); assert.deepEqual(counts, { reads: 1, writes: 1 });
  counts.reads = counts.writes = 0; await f.run(input, metered); assert.deepEqual(counts, { reads: 0, writes: 0 });
  await f.run(f.request('suspend', 1), metered); await f.run(f.request('reactivate', 2), metered);
  assert.deepEqual(counts, { reads: 2, writes: 0 });
});
test('pending/rejected applications do not reserve and corrected resubmission uses canonical registration without granting Business', { skip: !enabled }, async t => {
  const f = await fixture(t), reject = f.request('reject'); reject.data.note = 'Synthetic correction requested';
  assert.equal((await f.claim.get()).exists, false); await f.run(reject); assert.equal((await f.claim.get()).exists, false);
  const input = f.request('resubmit', 1); input.auth.uid = f.target; input.data.expectedUserId = f.target;
  input.data.application = { ...fields(' 00 ab-12 '), initialLocation: { latitude: 50.53, longitude: 14.13 } };
  await f.run(input); assert.equal((await f.application.get()).get('registrationNumber'), '00AB-12');
  assert.equal((await f.profile.get()).exists, false); assert.equal((await db.doc(`accountRoles/${f.target}`).get()).exists, false);
  assert.equal((await f.claim.get()).exists, false);
});
test('approval racing account deletion cannot allocate after the deletion fence', { skip: !enabled }, async t => {
  const f = await fixture(t), requestRef = db.doc(`accountDeletionRequests/${f.target}`);
  f.auth.getUser = async () => { await requestRef.set({ userId: f.target, status: 'pending' }); return f.authUser; };
  await assert.rejects(f.run(f.request('approve')), e => e.code === 'failed-precondition');
  assert.equal((await f.claim.get()).exists, false); assert.equal((await f.profile.get()).exists, false);
});

async function correctionInput(f, overrides = {}) {
  const [profile, application] = await Promise.all([f.profile.get(), f.application.get()]), authTime = businessAuthCreatedAt(f.authUser);
  return { ...f.request('approve'), data: { expectedUserId: f.actor, businessId: f.target, expectedRevision: profile.get('identityRevision') ?? 0,
    expectedOrigin: [profile.createTime.seconds, profile.createTime.nanoseconds, application.createTime.seconds, application.createTime.nanoseconds, authTime.seconds, authTime.nanoseconds],
    officialName: 'Corrected synthetic company', countryCode: 'SK', registrationNumber: randomUUID(), note: 'Synthetic documented correction',
    idempotencyKey: operationTestKey(randomUUID(), new Date()), ...overrides } };
}
async function corrected(t, f, input) {
  const next = db.doc(`businessIdentityClaims/${businessIdentityKey(db.projectId, input.data.countryCode, input.data.registrationNumber)}`);
  t.after(() => next.delete());
  return { value: await correct(input, db, f.auth, f.clock, { enabled: true }), next };
}
test('identity correction swaps the exact claim and preserves original application, public name, role, branches, premium and content', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve'));
  const premium = f.profile.collection('entitlements').doc('premium'); await premium.set({ active: true, revision: 3 });
  const shout = db.doc(`shouts/${randomUUID()}`); t.after(() => db.recursiveDelete(shout));
  await shout.set({ authorId: f.target, title: 'Preserved original', businessName: 'Original public name' });
  const comment = shout.collection('comments').doc('original'); await comment.set({ authorId: f.actor, text: 'Preserve original comment' });
  const before = await Promise.all([f.application.get(), db.doc(`accountRoles/${f.target}`).get(), f.profile.collection('locations').doc('initial').get(), premium.get(), shout.get(), comment.get()]);
  const old = await f.profile.get(), input = await correctionInput(f), change = await corrected(t, f, input), current = await f.profile.get();
  assert.deepEqual(change.value, { revision: 1 }); assert.equal((await f.claim.get()).exists, false); assert.equal((await change.next.get()).get('userId'), f.target);
  assert.equal(current.get('officialName'), input.data.officialName); assert.equal(current.get('displayName'), old.get('displayName')); assert(current.createTime.isEqual(old.createTime));
  for (const snapshot of before) assert(snapshot.updateTime.isEqual((await snapshot.ref.get()).updateTime));
  const time = current.updateTime; await correct(input, db, f.auth, f.clock, { enabled: true }); assert(time.isEqual((await f.profile.get()).updateTime));
  assert.deepEqual(await correct(input, db, f.auth, f.clock, { enabled: false, acceptReplay: true }), { revision: 1 });
  await assert.rejects(correct(await correctionInput(f), db, f.auth, f.clock, { enabled: false, acceptReplay: true }), e => e.code === 'unavailable');
  assert(time.isEqual((await f.profile.get()).updateTime));
  await f.run(f.request('suspend', 1)); await f.run(f.request('reactivate', 2));
  assert.equal((await f.profile.get()).get('registrationNumber'), input.data.registrationNumber.toUpperCase());
  await f.run(f.request('suspend', 3, 'legacy-suspend'), db, {}); await f.run(f.request('reactivate', 4, 'legacy-reactivate'), db, {});
  assert.equal((await f.profile.get()).get('officialName'), input.data.officialName);
  const audit = (await db.doc(`businessActivationAudits/${current.get('identityOperationId')}`).get()).data();
  assert.equal(JSON.stringify(audit).includes(input.data.registrationNumber), false); assert.equal(audit.reason, input.data.note);
});
test('identity correction preserves branch premium and quota incarnations while other branches remain independent', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve'));
  const branch = f.profile.collection('locations').doc('initial'), second = f.profile.collection('locations').doc('second');
  const firstProfile = await f.profile.get(), firstBranch = await branch.get();
  await second.set({ ...firstBranch.data(), displayName: 'Second branch' });
  await db.doc(`users/${f.target}`).set({ nickname: 'Synthetic author', avatarId: 'fox', avatarBackgroundStart: 'teal',
    avatarBackgroundEnd: 'navy', avatarGradientDirection: 'topLeftBottomRight' });
  await db.doc(`users/${f.target}/legal/${legalAcceptanceId}`).set({});
  const premium = branch.collection('entitlements').doc('premium');
  await setBranchPremiumOperation({ auth: { uid: f.actor, token: { email: f.authUser.email, email_verified: true } }, app: { appId: 'synthetic' }, data: {
    expectedUserId: f.actor, businessId: f.target, businessLocationId: branch.id, active: true, expectedRevision: 0,
    idempotencyKey: operationTestKey('integration-grant', f.clock()) } }, db, f.clock);
  const ids = []; let now = f.clock();
  t.after(async () => {
    for (const id of ids) await db.recursiveDelete(db.doc(`shouts/${id}`));
    for (const field of ['userId', 'authorId']) for (const row of (await db.collection('serverOperations').where(field, '==', f.target).get()).docs) await row.ref.delete();
    await db.recursiveDelete(db.doc(`rateLimits/${f.target}`));
  });
  const publish = async (locationId, extended = false) => {
    const result = await createShoutOperation({ auth: { uid: f.target, token: { email: f.authUser.email, email_verified: true } }, app: { appId: 'synthetic' }, data: {
      expectedUserId: f.target, idempotencyKey: operationTestKey(randomUUID(), now), title: 'Preserved branch publication', text: 'Synthetic integration',
      categories: ['Dotaz'], publicationPolicyVersion: 3, businessLocationId: locationId,
      durationMinutes: extended ? 4320 : 2880, ...(extended ? { businessExtendedDuration: true } : {}) } }, db, () => now, {
      businessPremiumEnabled: true, businessBranchPremiumEnabled: true, businessBranchPublicationEnabled: true,
      businessBranchPublicationCaptureEnabled: true });
    ids.push(result.shoutId); return db.doc(`shouts/${result.shoutId}`).get();
  };
  const originalShout = await publish(branch.id);
  const rate = db.doc(branchPublicationRatePath(branchPublicationScope(f.target, branch.id, firstProfile.createTime, firstBranch.createTime)));
  const unchanged = await Promise.all([rate.get(), premium.get(), branch.get(), originalShout.ref.get()]);
  const input = await correctionInput(f); await corrected(t, f, input);
  assert((await f.profile.get()).createTime.isEqual(firstProfile.createTime));
  for (const snapshot of unchanged) assert(snapshot.updateTime.isEqual((await snapshot.ref.get()).updateTime));
  now = f.clock();
  await assert.rejects(publish(branch.id, true), e => e.code === 'resource-exhausted' && e.message === 'rate-shout-branch-cooldown');
  await publish(second.id); assert.equal((await rate.get()).get('count'), 1);
  now = new Date(now.getTime() + 120000);
  const extended = await publish(branch.id, true); assert.equal(extended.get('expiresAt').toMillis() - extended.get('createdAt').toMillis(), 3 * 86400000);
  assert.equal((await rate.get()).get('count'), 2); assert.equal((await db.doc(`rateLimits/${f.target}/actions/shout`).get()).get('count'), 3);
  assert.equal((await premium.get()).get('active'), true);
  assert.deepEqual((await originalShout.ref.get()).data(), originalShout.data());
});

test('collision, unchanged input and stale revision cause no partial correction', { skip: !enabled }, async t => {
  const f = await fixture(t), other = await fixture(t); await f.run(f.request('approve')); await other.run(other.request('approve'));
  const before = await f.profile.get(), foreign = await other.profile.get();
  for (const override of [{ countryCode: 'CZ', registrationNumber: foreign.get('registrationNumber') },
    { countryCode: 'CZ', registrationNumber: before.get('registrationNumber'), officialName: before.get('officialName') }, { expectedRevision: 7 }]) {
    await assert.rejects(correct(await correctionInput(f, override), db, f.auth, f.clock, { enabled: true }), e => e.code === 'failed-precondition');
    assert(before.updateTime.isEqual((await f.profile.get()).updateTime)); assert.equal((await f.claim.get()).exists, true);
  }
});
test('two competing corrections keep one revision and leave no losing or obsolete claim', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve')); const a = await correctionInput(f), b = await correctionInput(f);
  const refs = [a, b].map(v => db.doc(`businessIdentityClaims/${businessIdentityKey(db.projectId, v.data.countryCode, v.data.registrationNumber)}`));
  t.after(async () => { for (const ref of refs) await ref.delete(); });
  const results = await Promise.allSettled([correct(a, db, f.auth, f.clock, { enabled: true }), correct(b, db, f.auth, f.clock, { enabled: true })]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal((await f.profile.get()).get('identityRevision'), 1);
  assert.equal((await Promise.all(refs.map(r => r.get()))).filter(r => r.exists).length, 1); assert.equal((await f.claim.get()).exists, false);
});
test('correction requires current role, exact account incarnation and a live target throughout transaction retries', { skip: !enabled }, async t => {
  for (const scenario of ['role', 'incarnation', 'deletion', 'missing-auth', 'auth-outage']) {
    const f = await fixture(t); await f.run(f.request('approve')); const before = await f.profile.get(), input = await correctionInput(f);
    if (scenario === 'role') await db.doc(`accountRoles/${f.actor}`).update({ level: 4 });
    if (scenario === 'incarnation') input.data.expectedOrigin[1]++;
    if (scenario === 'deletion') f.auth.getUser = async () => { await db.doc(`accountDeletionRequests/${f.target}`).set({ userId: f.target }); return f.authUser; };
    if (scenario === 'missing-auth') f.auth.getUser = async () => { throw Object.assign(Error('missing'), { code: 'auth/user-not-found' }); };
    if (scenario === 'auth-outage') f.auth.getUser = async () => { throw Error('temporary Auth outage'); };
    await assert.rejects(correct(input, db, f.auth, f.clock, { enabled: true })); assert(before.updateTime.isEqual((await f.profile.get()).updateTime));
    assert.equal((await f.claim.get()).exists, true);
  }
});
test('a tampered correction audit prevents reactivation instead of restoring the original identity', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve')); await corrected(t, f, await correctionInput(f));
  await f.run(f.request('suspend', 1)); const profile = await f.profile.get();
  await db.doc(`businessActivationAudits/${profile.get('identityOperationId')}`).update({ 'after.identityHash': 'f'.repeat(64) });
  await assert.rejects(f.run(f.request('reactivate', 2)), e => e.message === 'business-identity-origin-unproven');
  assert.equal((await f.profile.get()).get('status'), 'suspended');
});
async function legacyRow(f) {
  const [profile, application, role, audits] = await Promise.all([f.profile.get(), f.application.get(), db.doc(`accountRoles/${f.target}`).get(),
    db.collection('businessActivationAudits').where('applicationId', '==', f.target).get()]);
  const matches = audits.docs.filter(a => a.get('action') === 'approve' && a.createTime.isEqual(profile.createTime));
  assert.equal(matches.length, 1);
  return businessIdentityAdoptionRow(db, { profile, application, role, approval: matches[0], authUser: f.authUser });
}
test('bounded local adoption resumes after lost response without rewriting application/entitlements and blocks the old SDK writer', { skip: !enabled }, async t => {
  const a = await fixture(t), b = await fixture(t), pending = await fixture(t);
  await a.run(a.request('approve'), db, {}); await b.run(b.request('approve'), db, {});
  t.after(() => db.doc('businessIdentityControl/current').delete());
  const baseline = await Promise.all([a.application.get(), b.application.get(), a.profile.collection('locations').doc('initial').get()]);
  const plan = JSON.parse(JSON.stringify(buildBusinessIdentityAdoptionPlan(db.projectId, [await legacyRow(a), await legacyRow(b)])));
  const request = { ...a.request('approve'), data: { expectedUserId: a.actor, idempotencyKey: operationTestKey('local-adoption', new Date()) } };
  const auth = { getUser: async uid => uid === a.target ? a.authUser : b.authUser };
  await assert.rejects(adoptBusinessIdentities(request, db, auth, plan, { enabled: true, clock: a.clock, afterRow: async () => { throw Error('lost-response'); } }), /lost-response/);
  await assert.rejects(activateBusinessAccount(db, pending.authUser, () => Timestamp.now()), /managed-business-identity-review-required/);
  assert.equal((await pending.profile.get()).exists, false);
  assert.deepEqual(await adoptBusinessIdentities(request, db, auth, plan, { enabled: true, clock: a.clock }), { adopted: 1, replayed: 1 });
  assert.deepEqual(await adoptBusinessIdentities(request, db, auth, plan, { enabled: true, clock: a.clock }), { adopted: 0, replayed: 2 });
  for (const snapshot of baseline) assert(snapshot.updateTime.isEqual((await snapshot.ref.get()).updateTime));
  assert.equal((await db.doc('businessIdentityControl/current').get()).get('mode'), 'building');
  for (const f of [a, b]) { const p = await f.profile.get(); assert(p.get('identityProfileCreateTime').isEqual(p.createTime)); assert.equal((await f.claim.get()).get('userId'), f.target); }
  await corrected(t, a, await correctionInput(a));
  await assert.rejects(adoptBusinessIdentities(request, db, auth, plan, { enabled: true, clock: a.clock }), /replay-changed/);
});
test('adoption stops on changed source or digest and disabled mode performs no setup writes', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve'), db, {}); t.after(() => db.doc('businessIdentityControl/current').delete());
  const plan = buildBusinessIdentityAdoptionPlan(db.projectId, [await legacyRow(f)]), request = { ...f.request('approve'), data: { expectedUserId: f.actor, idempotencyKey: operationTestKey('adoption-change', new Date()) } };
  await assert.rejects(adoptBusinessIdentities(request, db, f.auth, plan), /local-only/);
  assert.equal((await db.doc('businessIdentityControl/current').get()).exists, false);
  await assert.rejects(adoptBusinessIdentities(request, db, f.auth, { ...plan, digest: 'f'.repeat(64) }, { enabled: true }), /plan-changed/);
  assert.equal((await db.doc('businessIdentityControl/current').get()).exists, false);
  await f.profile.update({ billingCity: 'Changed after plan' });
  await assert.rejects(adoptBusinessIdentities(request, db, f.auth, plan, { enabled: true, clock: f.clock }), /target-changed/);
  assert.equal((await f.claim.get()).exists, false); assert.equal((await f.profile.get()).get('identityBinding'), undefined);
});
test('name-only correction preserves claim storage, audit failure rolls back a swap, and receipt expiry never releases the company', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve')); const original = await f.claim.get(), p = await f.profile.get();
  await corrected(t, f, await correctionInput(f, { countryCode: p.get('countryCode'), registrationNumber: p.get('registrationNumber') }));
  assert(original.updateTime.isEqual((await f.claim.get()).updateTime));
  const input = await correctionInput(f), next = db.doc(`businessIdentityClaims/${businessIdentityKey(db.projectId, input.data.countryCode, input.data.registrationNumber)}`);
  t.after(() => next.delete()); const current = await f.profile.get();
  const broken = new Proxy(db, { get(real, key) {
    if (key === 'runTransaction') return op => real.runTransaction(tx => op(new Proxy(tx, { get(inner, method) {
      if (method === 'create') return (ref, ...args) => { if (ref.path.startsWith('businessActivationAudits/')) throw Error('injected-correction-audit'); return inner.create(ref, ...args); };
      return typeof inner[method] === 'function' ? inner[method].bind(inner) : inner[method];
    } })));
    return typeof real[key] === 'function' ? real[key].bind(real) : real[key];
  } });
  await assert.rejects(correct(input, broken, f.auth, f.clock, { enabled: true }), /injected-correction-audit/);
  assert(current.updateTime.isEqual((await f.profile.get()).updateTime)); assert.equal((await next.get()).exists, false); assert.equal((await f.claim.get()).exists, true);
  await correct(input, db, f.auth, f.clock, { enabled: true });
  const updated = await f.profile.get(), receipt = await db.doc(`serverOperations/${updated.get('identityOperationId')}`).get();
  const expiry = receipt.get('expiresAt');
  await assert.rejects(correct(input, db, f.auth, () => expiry.toDate(), { enabled: true }), e => e.message === 'operation-expired');
  assert.equal((await next.get()).exists, true);
});
test('ordinary final purge releases corrected identity even after correction audits have already drained', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve')); const change = await corrected(t, f, await correctionInput(f));
  const key = 'correct_' + f.target.replaceAll('-', '').slice(0, 10), request = db.doc(`accountDeletionRequests/${f.target}`);
  await db.doc(`users/${f.target}`).set({ nickname: key, nicknameLower: key }); await db.doc(`nicknames/${key}`).set({ uid: f.target });
  await request.set({ userId: f.target, status: 'pending' });
  const identity = { projectId: db.projectId, userId: f.target, requestCreateTime: (await request.get()).createTime }, job = accountPurgeJobRef(db, identity);
  await job.set(initialAccountPurgeJob(identity, Timestamp.now())); t.after(async () => { await job.delete(); await db.doc(`nicknames/${key}`).delete(); });
  let millis = identity.requestCreateTime.toMillis() + accountRetentionMillis, result;
  for (let n = 0; n < 30; n++) {
    result = await runAccountPurgeJob(identity, db, { getUser: async () => { throw Object.assign(Error('missing'), { code: 'auth/user-not-found' }); } },
      { pageSize: 50, leaseMillis: 120000, retryDelayMillis: 1, clock: () => new Date(millis), businessIdentityEnabled: true, storageStep: async () => ({ complete: true }) });
    if (result.state === 'purged') break; assert.equal(result.state, 'purging'); millis++;
  }
  assert.equal(result.state, 'purged'); assert.equal((await change.next.get()).exists, false); assert.equal((await f.profile.get()).exists, false);
});
test('runtime control requires an audited exact plan and fenced off mode cannot bypass an installed migration', { skip: !enabled }, async t => {
  const f = await fixture(t), control = db.doc('businessIdentityControl/current'), digest = 'a'.repeat(64);
  t.after(() => control.delete()); await control.set({ schemaVersion: 1, mode: 'building', planDigest: digest });
  await assert.rejects(f.run(f.request('approve'), db, { identityClaimsEnabled: false, legacyControlFence: true }), e => e.code === 'unavailable');
  await assert.rejects(f.run(f.request('approve'), db, { identityClaimsEnabled: true, controlDigest: digest }), e => e.code === 'unavailable');
  assert.equal((await f.profile.get()).exists, false);
  await control.update({ mode: 'active', coverageAudited: true });
  await assert.rejects(f.run(f.request('approve'), db, { identityClaimsEnabled: true, controlDigest: 'b'.repeat(64) }), e => e.code === 'unavailable');
  await f.run(f.request('approve'), db, { identityClaimsEnabled: true, controlDigest: digest });
  const input = await correctionInput(f), outcome = await corrected(t, f, input);
  await control.update({ mode: 'rollback' });
  assert.deepEqual(await correct(input, db, f.auth, f.clock, { enabled: false, acceptReplay: true, controlDigest: digest }), { revision: 1 });
  assert.equal((await outcome.next.get()).exists, true);
});
test('correction racing deletion either commits before its fence or leaves the original identity untouched', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.run(f.request('approve')); const input = await correctionInput(f), before = await f.profile.get();
  const next = db.doc(`businessIdentityClaims/${businessIdentityKey(db.projectId, input.data.countryCode, input.data.registrationNumber)}`); t.after(() => next.delete());
  const request = db.doc(`accountDeletionRequests/${f.target}`);
  const [change, deletion] = await Promise.allSettled([correct(input, db, f.auth, f.clock, { enabled: true }), request.set({ userId: f.target, status: 'pending' })]);
  assert.equal(deletion.status, 'fulfilled'); const current = await f.profile.get(), fence = (await request.get()).createTime;
  if (change.status === 'fulfilled') {
    assert(current.updateTime.seconds < fence.seconds || current.updateTime.seconds === fence.seconds && current.updateTime.nanoseconds <= fence.nanoseconds);
    assert.equal((await next.get()).get('userId'), f.target);
  } else {
    assert(before.updateTime.isEqual(current.updateTime)); assert.equal((await next.get()).exists, false); assert.equal((await f.claim.get()).exists, true);
  }
});
