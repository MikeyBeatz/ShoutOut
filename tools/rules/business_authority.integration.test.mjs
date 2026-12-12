import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, collectionGroup, query, where, limit, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, GeoPoint, onSnapshot } from 'firebase/firestore';
import { businessAuthorityCandidate, legacyModerationRules } from './business_authority_candidate.mjs';
import { reviewBusinessApplicationOperation as review } from '../../functions/business_review.js';
import { operationTestKey } from '../../functions/test_helpers.js';
import { premiumRulesCandidate } from '../business_premium_dev.mjs';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';
const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const sdk = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = sdk('firebase-admin/app'), { getFirestore } = sdk('firebase-admin/firestore');
const token = { email: 'fixture@example.test', email_verified: true }, roles = { member: 1, business: 2, mod: 3, senior: 4, admin: 5, owner: 6 };
let env, beforeEnv, app, db;
const client = (uid, e = env) => uid ? e.authenticatedContext(uid, token).firestore() : e.unauthenticatedContext().firestore();
const application = () => ({ userId: 'applicant', countryCode: 'CZ', registrationNumber: '12345678', submittedCompanyName: 'Synthetic Company',
  submittedAddress: 'Test 12', submittedCity: 'City', submittedPostalCode: '12345', initialLocationName: 'Branch', initialLocationAddress: 'Test 12',
  initialLocationCity: 'City', initialLocationPostalCode: '12345', initialLocationCountryCode: 'CZ', initialLocation: new GeoPoint(50.53, 14.13),
  initialLocationGeohash: 'u2fhxxx', initialLocationProviderPlaceId: 'fixture', contactEmail: token.email, status: 'checking', submittedAt: new Date() });
test('branch publication ledgers cannot be forged, reset or deleted by their owner or staff', async () => {
  const path='rateLimits/business/actions/shout_branch_fixture';
  const fake={lastAt:serverTimestamp(),lastEventId:'event',windowStartedAt:serverTimestamp(),count:1};
  for(const uid of ['business','admin','owner'])await assertFails(setDoc(doc(client(uid),path),fake));
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),path),{schemaVersion:1,mode:'active',count:50}));
  await assertSucceeds(getDoc(doc(client('business'),path)));
  for(const uid of ['business','admin','owner']){
    await assertFails(updateDoc(doc(client(uid),path),{count:1}));
    await assertFails(deleteDoc(doc(client(uid),path)));
  }
  await assertFails(getDoc(doc(client('member'),path)));
});
async function seed(e) {
  await e.withSecurityRulesDisabled(async c => {
    for (const [uid, level] of Object.entries({ ...roles, applicant: 1, legacy: 3 })) {
      await setDoc(doc(c.firestore(), `users/${uid}`), { nickname: uid });
      await setDoc(doc(c.firestore(), `users/${uid}/legal/acceptance_2026_07_25`), {});
      if (uid !== 'applicant') await setDoc(doc(c.firestore(), `${uid === 'legacy' ? 'moderators' : 'accountRoles'}/${uid}`), { role: uid === 'business' ? 'business' : uid, level });
    }
    await setDoc(doc(c.firestore(), 'businessApplications/applicant'), application());
  });
}
before(async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules: businessAuthorityCandidate(source) } });
  beforeEnv = await initializeTestEnvironment({ projectId: 'shoutout-rules-test-before', firestore: { host: '127.0.0.1', port: 8080, rules: legacyModerationRules(source) } });
  app = initializeApp({ projectId: 'shoutout-rules-test' }, 'business-authority-rules'); db = getFirestore(app);
});
beforeEach(async () => { await env.clearFirestore(); await seed(env); });
after(async () => { if (db) await db.terminate(); if (app) await deleteApp(app); if (env) await env.cleanup(); if (beforeEnv) await beforeEnv.cleanup(); });
function activation(f, uid) {
  const b = writeBatch(f), now = serverTimestamp();
  b.set(doc(f, 'accountRoles/applicant'), { role: 'business', level: 2, assignedBy: uid, createdAt: now });
  b.set(doc(f, 'businessProfiles/applicant'), { displayName: 'Synthetic Company', status: 'active', activationMethod: 'manual_admin', createdAt: now, updatedAt: now });
  b.set(doc(f, 'businessProfiles/applicant/locations/initial'), { displayName: 'Branch', address: 'Test 12', active: true, deleted: false, geocodingStatus: 'verified', createdAt: now, updatedAt: now });
  b.update(doc(f, 'businessApplications/applicant'), { status: 'active', activatedBy: uid, activatedAt: now, activationMethod: 'manual_admin' });
  b.set(doc(f, 'businessActivationAudits/activation'), { applicationId: 'applicant', administratorId: uid, action: 'activate', createdAt: now });
  return b;
}

test('private premium point reads allow only its Business owner/admin/owner; all client writes and lists stay closed', async () => {
  const path='businessProfiles/business/entitlements/premium';
  await env.withSecurityRulesDisabled(async c=>{
    await setDoc(doc(c.firestore(),'businessProfiles/business'),{status:'active'});
    await setDoc(doc(c.firestore(),path),{schemaVersion:1,userId:'business',active:true,revision:1,updatedAt:serverTimestamp()});
  });
  for(const uid of ['business','admin','owner']) await assertSucceeds(getDoc(doc(client(uid),path)));
  for(const uid of [null,'member','mod','senior','applicant','legacy']) await assertFails(getDoc(doc(client(uid),path)));
  for(const uid of [...Object.keys(roles),null]) {
    const f=client(uid);
    await assertFails(setDoc(doc(f,path),{schemaVersion:1,userId:uid,active:true,revision:1,updatedAt:serverTimestamp()}));
    await assertFails(updateDoc(doc(f,path),{active:false}));
    await assertFails(deleteDoc(doc(f,path)));
    await assertFails(getDocs(collection(f,'businessProfiles/business/entitlements')));
    await assertFails(getDoc(doc(f,'businessProfiles/business/entitlements/other')));
  }
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'businessProfiles/business'),{status:'suspended'}));
  await assertSucceeds(getDoc(doc(client('business'),path)));
});

test('branch premium candidate permits only exact owner/admin point reads and refuses every direct write or list', async()=>{
  const config=JSON.parse(readFileSync(new URL('../../config/dev.json',import.meta.url),'utf8'));
  const candidate=await initializeTestEnvironment({projectId:'shoutout-rules-test-branch-premium',firestore:{host:'127.0.0.1',port:8080,rules:branchPremiumRulesCandidate(config,source)}});
  const path='businessProfiles/business/locations/initial/entitlements/premium';
  try{
    await candidate.clearFirestore();await seed(candidate);
    await candidate.withSecurityRulesDisabled(async c=>{
      const f=c.firestore();for(const uid of Object.keys(roles))await setDoc(doc(f,`users/${uid}/legal/acceptance_2026_11_27`),{});
      await setDoc(doc(f,'businessProfiles/business'),{status:'active'});
      await setDoc(doc(f,'businessProfiles/business/locations/initial'),{active:true,deleted:false});
      await setDoc(doc(f,path),{schemaVersion:1,userId:'business',businessLocationId:'initial',active:true});
    });
    for(const uid of ['business','admin','owner'])await assertSucceeds(getDoc(doc(client(uid,candidate),path)));
    for(const uid of [null,'member','applicant','mod','senior','legacy'])await assertFails(getDoc(doc(client(uid,candidate),path)));
    for(const uid of [...Object.keys(roles),null]){
      const f=client(uid,candidate);
      await assertFails(setDoc(doc(f,path),{active:true}));await assertFails(updateDoc(doc(f,path),{active:false}));await assertFails(deleteDoc(doc(f,path)));
      await assertFails(getDocs(collection(f,'businessProfiles/business/locations/initial/entitlements')));
      await assertFails(getDoc(doc(f,'businessProfiles/business/locations/initial/entitlements/other')));
      const batch=writeBatch(f);batch.set(doc(f,path),{active:true});batch.set(doc(f,'businessProfiles/business/locations/two'),{active:true});await assertFails(batch.commit());
    }
    await assertFails(getDoc(doc(client('business'),path))); // Gate stays off in ordinary source.
    await candidate.withSecurityRulesDisabled(c=>deleteDoc(doc(c.firestore(),'businessProfiles/business/locations/initial')));
    await assertFails(getDoc(doc(client('business',candidate),path)));
  }finally{await candidate.cleanup();}
});

test('active branch administration enumerates both companies and reads absent/present premiums without opening writes or other roles', async()=>{
  const config=JSON.parse(readFileSync(new URL('../../config/dev.json',import.meta.url),'utf8'));
  const candidate=await initializeTestEnvironment({projectId:'shoutout-rules-test-branch-admin',firestore:{host:'127.0.0.1',port:8080,rules:branchPremiumRulesCandidate(config,source)}});
  const branchData=()=>({displayName:'Synthetic branch',address:'Synthetic 12',active:true,deleted:false,geocodingStatus:'verified',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  async function seedBranches(e,activeLegal){
    await seed(e);await e.withSecurityRulesDisabled(async context=>{
      const f=context.firestore();
      if(activeLegal)for(const uid of Object.keys(roles))await setDoc(doc(f,`users/${uid}/legal/acceptance_2026_11_27`),{});
      await setDoc(doc(f,'users/otherBusiness'),{nickname:'Other synthetic Business'});
      await setDoc(doc(f,`users/otherBusiness/legal/acceptance_${activeLegal?'2026_11_27':'2026_07_25'}`),{});
      await setDoc(doc(f,'accountRoles/otherBusiness'),{role:'business',level:2});
      for(const uid of ['business','otherBusiness']){
        await setDoc(doc(f,`businessProfiles/${uid}`),{status:'active'});
        await setDoc(doc(f,`businessProfiles/${uid}/locations/initial`),branchData());
      }
      await setDoc(doc(f,'businessProfiles/business/locations/usti'),branchData());
      await setDoc(doc(f,'businessProfiles/business/locations/initial/entitlements/premium'),{schemaVersion:1,userId:'business',businessLocationId:'initial',active:true,revision:1,
        updatedAt:serverTimestamp(),profileCreateTime:serverTimestamp(),locationCreateTime:serverTimestamp()});
      await setDoc(doc(f,'businessProfiles/missingParent/locations/orphan'),branchData());
    });
  }
  // Match the real unfiltered locations.snapshots() stream, not just point reads.
  const serverSnapshot=reference=>new Promise((resolve,reject)=>{
    let unsubscribe;const timer=setTimeout(()=>{unsubscribe?.();reject(Error('branch-listener-timeout'));},10000);
    unsubscribe=onSnapshot(reference,{includeMetadataChanges:true},snapshot=>{
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
      clearTimeout(timer);unsubscribe();resolve(snapshot);
    },error=>{clearTimeout(timer);unsubscribe?.();reject(error);});
  });
  try{
    await candidate.clearFirestore();await seedBranches(candidate,true);await seedBranches(env,false);
    for(const uid of ['business','otherBusiness']){
      const f=client(uid,candidate);assert.ok((await getDocs(collection(f,`businessProfiles/${uid}/locations`))).size>0);
      await assertFails(getDocs(collection(f,`businessProfiles/${uid==='business'?'otherBusiness':'business'}/locations`)));
    }
    for(const uid of ['admin','owner']){
      const f=client(uid,candidate);
      for(const company of ['business','otherBusiness']){
        const branches=await serverSnapshot(collection(f,`businessProfiles/${company}/locations`));
        assert.equal(branches.size,company==='business'?2:1);
        for(const branch of branches.docs){
          await assertSucceeds(getDoc(branch.ref));
          const premium=await serverSnapshot(doc(f,`${branch.ref.path}/entitlements/premium`));
          assert.equal(premium.exists(),company==='business'&&branch.id==='initial');
        }
        await assertFails(setDoc(doc(f,`businessProfiles/${company}/locations/new`),branchData()));
        await assertFails(updateDoc(doc(f,`businessProfiles/${company}/locations/initial`),{displayName:'Forbidden edit',updatedAt:serverTimestamp()}));
        await assertFails(deleteDoc(doc(f,`businessProfiles/${company}/locations/initial`)));
        await assertFails(getDocs(collection(client(uid),`businessProfiles/${company}/locations`))); // Gate off.
      }
      await assertFails(getDocs(collection(f,'businessProfiles/missingParent/locations')));
      await assertFails(getDoc(doc(f,'businessProfiles/missingParent/locations/orphan')));
      await assertFails(getDocs(collectionGroup(f,'locations')));
    }
    for(const uid of [null,'member','applicant','mod','senior','legacy']){
      const f=client(uid,candidate);
      await assertFails(getDocs(collection(f,'businessProfiles/business/locations')));
      await assertFails(getDoc(doc(f,'businessProfiles/business/locations/initial')));
    }
    await assertFails(getDocs(collection(candidate.authenticatedContext('admin',{...token,email_verified:false}).firestore(),'businessProfiles/business/locations')));
    await candidate.withSecurityRulesDisabled(c=>deleteDoc(doc(c.firestore(),'users/admin/legal/acceptance_2026_11_27')));
    await assertFails(getDocs(collection(client('admin',candidate),'businessProfiles/business/locations')));
    await candidate.withSecurityRulesDisabled(async c=>{
      await setDoc(doc(c.firestore(),'users/admin/legal/acceptance_2026_11_27'),{});
      await setDoc(doc(c.firestore(),'accountRoles/admin'),{role:'mod',level:3});
    });
    await assertFails(getDocs(collection(client('admin',candidate),'businessProfiles/business/locations')));
    await candidate.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'accountDeletionRequests/owner'),{status:'pending'}));
    await assertFails(getDocs(collection(client('owner',candidate),'businessProfiles/business/locations')));
    // The existing Business owner can still edit its own branch through its validator.
    await assertSucceeds(updateDoc(doc(client('business',candidate),'businessProfiles/business/locations/initial'),{displayName:'Allowed own edit',updatedAt:serverTimestamp()}));
  }finally{await candidate.cleanup();}
});

test('deployed archive/legal/logo Rules candidate keeps premium authorization and direct-write fences', async () => {
  const config=JSON.parse(readFileSync(new URL('../../config/dev.json',import.meta.url),'utf8'));
  const rules=premiumRulesCandidate(config,source).after;
  const candidate=await initializeTestEnvironment({projectId:'shoutout-rules-test-premium',firestore:{host:'127.0.0.1',port:8080,rules}});
  try {
    await candidate.clearFirestore();await seed(candidate);
    const path='businessProfiles/business/entitlements/premium';
    await candidate.withSecurityRulesDisabled(async c=>{
      for(const uid of Object.keys(roles))await setDoc(doc(c.firestore(),`users/${uid}/legal/acceptance_2026_11_27`),{});
      await setDoc(doc(c.firestore(),'businessProfiles/business'),{status:'active'});
      await setDoc(doc(c.firestore(),path),{schemaVersion:1,userId:'business',active:true,revision:1,updatedAt:serverTimestamp()});
    });
    for(const uid of ['business','admin','owner'])await assertSucceeds(getDoc(doc(client(uid,candidate),path)));
    for(const uid of [null,'member','mod','senior'])await assertFails(getDoc(doc(client(uid,candidate),path)));
    for(const uid of ['business','admin','owner']){
      const f=client(uid,candidate);await assertFails(setDoc(doc(f,path),{active:true}));
      await assertFails(getDocs(collection(f,'businessProfiles/business/entitlements')));
      await assertFails(deleteDoc(doc(f,path)));
    }
  }finally{await candidate.cleanup();}
});
test('historical activation remains a valid before case; active candidate is strict, idempotent and leaves source unchanged', async () => {
  await beforeEnv.clearFirestore(); await seed(beforeEnv); await assertSucceeds(activation(client('admin', beforeEnv), 'admin').commit());
  assert.equal(businessAuthorityCandidate(businessAuthorityCandidate(source)), businessAuthorityCandidate(source));
  assert.throws(() => businessAuthorityCandidate(source + source), /source-drift/);
  assert.throws(() => legacyModerationRules('unrelated'), /source-drift/);
  assert.equal(readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), source);
});
test('all client roles, legacy and anonymous cannot activate, forge audit, elevate role or bypass by batch', async () => {
  for (const uid of [...Object.keys(roles), 'applicant', 'legacy', null]) {
    const f = client(uid); await assertFails(activation(f, uid ?? 'anonymous').commit());
    for (const path of ['accountRoles/applicant', 'businessProfiles/applicant', 'businessProfiles/applicant/locations/initial', 'businessActivationAudits/forged']) {
      await assertFails(setDoc(doc(f, path), { role: 'owner', level: 6, userId: uid, text: 'x'.repeat(20000), administratorId: uid, status: 'active' }));
    }
    for (const patch of [{ status: 'active' }, { status: 'rejected', revision: 1 }, { userId: uid }, { submittedCompanyName: 7 }, { reviewReason: 'x'.repeat(20000) }, { status: 'checking', emailVerificationMethod: 'manual_admin', emailVerifiedBy: uid, emailVerifiedAt: serverTimestamp() }]) {
      await assertFails(updateDoc(doc(f, 'businessApplications/applicant'), patch));
    }
  }
});
test('private reads and real admin queue queries are preserved; anonymous and cross-account reads fail', async () => {
  await assertSucceeds(getDoc(doc(client('applicant'), 'businessApplications/applicant')));
  for (const status of [['pending_email', 'checking'], ['active'], ['suspended']]) await assertSucceeds(getDocs(query(collection(client('admin'), 'businessApplications'), where('status', 'in', status), limit(50))));
  await assertSucceeds(getDocs(collection(client('admin'), 'businessActivationAudits')));
  for (const uid of [null, 'member', 'business']) {
    await assertFails(getDoc(doc(client(uid), 'businessApplications/applicant')));
    await assertFails(getDocs(collection(client(uid), 'businessApplications')));
    await assertFails(getDocs(collection(client(uid), 'businessActivationAudits')));
  }
});

test('promo slot bookkeeping stays server-only for the owner, staff and anonymous clients', async () => {
  const path = 'businessProfiles/business/serverState/promo';
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'businessProfiles/business'), { status: 'active' });
    await setDoc(doc(context.firestore(), path), {
      v: 1, authorId: 'business', slots: [{ shoutId: 'fixture', expiresAt: new Date() }],
    });
  });
  for (const uid of [null, ...Object.keys(roles), 'applicant', 'legacy']) {
    const f = client(uid), ref = doc(f, path);
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { v: 1, authorId: uid, slots: [] }));
    await assertFails(writeBatch(f).delete(ref).commit());
  }
  for (const uid of ['business', 'owner'])
    await assertFails(getDocs(collection(client(uid), 'businessProfiles/business/serverState')));
});
test('company identity claims stay private and cannot be forged, overwritten, enumerated or deleted by any client role', async () => {
  const path = 'businessIdentityClaims/' + 'a'.repeat(64);
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), { schemaVersion: 1, userId: 'business', applicationCreateTime: serverTimestamp() }));
  for (const uid of [null, ...Object.keys(roles), 'applicant', 'legacy']) {
    const f = client(uid), ref = doc(f, path);
    await assertFails(getDoc(ref)); await assertFails(getDocs(collection(f, 'businessIdentityClaims')));
    await assertFails(setDoc(ref, { userId: uid })); await assertFails(updateDoc(ref, { userId: uid })); await assertFails(deleteDoc(ref));
    await assertFails(setDoc(doc(f, 'businessIdentityClaims/' + 'b'.repeat(64)), { userId: uid }));
  }
  const control = 'businessIdentityControl/current';
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), control), { schemaVersion: 1, mode: 'building' }));
  for (const uid of [null, ...Object.keys(roles), 'applicant', 'legacy']) {
    const f = client(uid), ref = doc(f, control);
    await assertFails(getDoc(ref)); await assertFails(getDocs(collection(f, 'businessIdentityControl')));
    await assertFails(setDoc(ref, { mode: 'active' })); await assertFails(deleteDoc(ref));
  }
});
test('ordinary Business edits stay usable but identity, revision and incarnation cannot be changed directly by owner or staff', async () => {
  const path = 'businessProfiles/business';
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), { displayName: 'Synthetic business', registryAddress: 'Synthetic address',
    billingCity: 'City', billingPostalCode: '40001', billingEmail: 'synthetic@example.test', officialName: 'Original company', countryCode: 'CZ', registrationNumber: '12345678', status: 'active' }));
  await assertSucceeds(updateDoc(doc(client('business'), path), { displayName: 'Updated public name', updatedAt: serverTimestamp() }));
  for (const uid of ['business', 'admin', 'owner', 'mod']) for (const patch of [{ officialName: 'New company' }, { registrationNumber: '87654321' },
    { countryCode: 'SK' }, { identityRevision: 7 }, { identityOperationId: 'a'.repeat(64) }, { identityBinding: {} }, { identityProfileCreateTime: serverTimestamp() }]) {
    await assertFails(updateDoc(doc(client(uid), path), { ...patch, updatedAt: serverTimestamp() }));
  }
});
test('own registration email transition and cancellation stay usable while manual admin confirmation is closed', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'businessApplications/applicant'), { ...application(), status: 'pending_email' }));
  await assertFails(updateDoc(doc(client('admin'), 'businessApplications/applicant'), { status: 'checking', emailVerificationMethod: 'manual_admin', emailVerifiedBy: 'admin', emailVerifiedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(client('applicant'), 'businessApplications/applicant'), { status: 'checking', emailVerifiedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(client('applicant'), 'businessApplications/applicant'), { status: 'cancelled', cancelledAt: serverTimestamp() }));
});
test('server Business lifecycle succeeds through active Rules; suspended owner retains legitimate data/branch edits and cannot restore status', async () => {
  const clock = new Date(), request = (decision, revision, uid = 'admin') => ({ auth: { uid, token }, app: { appId: 'fixture' }, data: {
    expectedUserId: uid, applicationId: 'applicant', decision, expectedRevision: revision, note: ['reject', 'suspend'].includes(decision) ? 'Synthetic reason' : '', idempotencyKey: operationTestKey(`${decision}-${revision}`, clock),
    ...(decision === 'resubmit' ? { application: { ...Object.fromEntries(Object.entries(application()).filter(([k]) => !['userId', 'contactEmail', 'initialLocationGeohash', 'status', 'submittedAt'].includes(k))), initialLocation: { latitude: 50.53, longitude: 14.13 } } } : {}) } });
  const auth = { getUser: async () => ({ uid: 'applicant', email: token.email, emailVerified: true }) };
  await review(request('reject', 0), db, auth); await review(request('resubmit', 1, 'applicant'), db, auth);
  await review(request('approve', 2), db, auth); await review(request('suspend', 3), db, auth);
  const f = client('applicant'); await assertSucceeds(getDoc(doc(f, 'businessProfiles/applicant')));
  await assertSucceeds(getDocs(collection(f, 'businessProfiles/applicant/locations')));
  await assertSucceeds(updateDoc(doc(f, 'businessProfiles/applicant'), { displayName: 'Updated display', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(f, 'businessProfiles/applicant/locations/initial'), { displayName: 'Updated branch', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(f, 'businessProfiles/applicant'), { status: 'active', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(f, 'accountRoles/applicant'), { level: 6 }));
  await review(request('reactivate', 4), db, auth); assert.equal((await db.doc('accountRoles/applicant').get()).get('level'), 2);
  assert.equal((await db.doc('businessProfiles/applicant').get()).get('status'), 'active');
});
