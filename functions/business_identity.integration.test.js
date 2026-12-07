import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { reviewBusinessApplicationOperation as review } from './business_review.js';
import { businessIdentityKey, prepareBusinessIdentityPurge } from './business_identity.js';
import { operationTestKey } from './test_helpers.js';
import { accountPurgeJobRef, initialAccountPurgeJob, accountRetentionMillis } from './account_purge_guard.js';
import { runAccountPurgeJob } from './account_purge_job.js';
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
