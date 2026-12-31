import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {before,after,beforeEach,describe,test} from 'node:test';
import {candidate as devFirestoreRules} from '../nickname_dev_release.mjs';
import {businessLogoCandidate} from './business_logo_candidate.mjs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,deleteDoc,getDoc,getDocs,collection,query,where,limit,writeBatch,serverTimestamp,updateDoc} from 'firebase/firestore';
import {ref,uploadBytes,getBytes,getDownloadURL,getMetadata,list,updateMetadata,deleteObject} from 'firebase/storage';
const projectId='shoutout-rules-test';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST,'127.0.0.1:9199');
let env;
before(async()=>{env=await initializeTestEnvironment({projectId,
 firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')},
 storage:{host:'127.0.0.1',port:9199,rules:readFileSync(new URL('../../storage.rules',import.meta.url),'utf8')},
});});
after(async()=>{if(env){await env.clearStorage();await env.clearFirestore();await env.cleanup();}});
beforeEach(async()=>{await env.clearStorage();await env.clearFirestore();});
const actor=(uid,verified=true)=>env.authenticatedContext(uid,{email:uid+'@example.test',email_verified:verified});
const logo=context=>ref(context.storage(), 'businessLogos/owner/logo-1.png');
async function seed(){await env.withSecurityRulesDisabled(async context=>{
 const db=context.firestore();await setDoc(doc(db,'accountRoles/owner'),{role:'business',level:2});
 await setDoc(doc(db,'publicProfiles/owner'),{nickname:'Original business'});
 await uploadBytes(logo(context),new Uint8Array([1,2,3]),{contentType:'image/png'});
});}
test('verified clients still read an active Business logo; anonymous and unverified clients cannot',async()=>{
 await seed();const bytes=await assertSucceeds(getBytes(logo(actor('viewer'))));assert.equal(bytes.byteLength,3);
 await assertSucceeds(getBytes(logo(actor('owner'))));await assertFails(getBytes(logo(env.unauthenticatedContext())));await assertFails(getBytes(logo(actor('unverified',false))));
});
test('a server-side deleted identity blocks SDK logo reads for owner, ordinary users and all staff roles',async()=>{
 await seed();await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'publicProfiles/owner'),{schemaVersion:1,accountStatus:'deleted'});for(let n=1;n<=6;n++)await setDoc(doc(c.firestore(),'accountRoles/role'+n),{level:n});});
 for(const uid of ['owner','viewer',...Array.from({length:6},(_,i)=>'role'+(i+1))])await assertFails(getBytes(logo(actor(uid))));
});
test('an old owner token cannot overwrite, delete or inject a fresh download token after masking',async()=>{
 await seed();await assertSucceeds(uploadBytes(logo(actor('owner')),new Uint8Array([1,2,3]),{contentType:'image/png'}));
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'publicProfiles/owner'),{schemaVersion:1,accountStatus:'deleted'}));
 await assertFails(uploadBytes(logo(actor('owner')),new Uint8Array([4,5,6]),{contentType:'image/png'}));
 await assertFails(uploadBytes(ref(actor('owner').storage(),'businessLogos/owner/logo-2.png'),new Uint8Array([4]),{contentType:'image/png'}));
 await assertFails(updateMetadata(logo(actor('owner')),{customMetadata:{firebaseStorageDownloadTokens:'attacker-selected-token'}}));
 await assertFails(deleteObject(logo(actor('owner'))));
});
test('missing legacy public profiles keep the previous logo read behavior',async()=>{
 await seed();await env.withSecurityRulesDisabled(c=>deleteDoc(doc(c.firestore(),'publicProfiles/owner')));await assertSucceeds(getBytes(logo(actor('viewer'))));
});
test('previously issued token URLs need server-side revocation in the later integration step',async()=>{
 await seed();const url=await getDownloadURL(logo(actor('viewer')));assert.equal(new URL(url).host,'127.0.0.1:9199');
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'publicProfiles/owner'),{schemaVersion:1,accountStatus:'deleted'}));
 await assertFails(getDownloadURL(logo(actor('viewer'))));
 // Known remaining gap: an SDK rule is not revocation of a bearer URL.
 const oldUrl=await fetch(url);assert.equal(oldUrl.status,200);assert.equal((await oldUrl.arrayBuffer()).byteLength,3);
});
test('a pending request alone does not masquerade as confirmed Auth removal',async()=>{
 await seed();await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'accountDeletionRequests/owner'),{userId:'owner',status:'pending'}));await assertSucceeds(getBytes(logo(actor('viewer'))));
});
test('clients cannot forge, remove or restore a server-written deleted public identity',async()=>{
 await seed();await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();await setDoc(doc(db,'users/owner'),{nickname:'Owner',nicknameLower:'owner'});await setDoc(doc(db,'users/owner/legal/acceptance_2026_07_25'),{});await setDoc(doc(db,'accountDeletionRequests/owner'),{userId:'owner',status:'pending'});await setDoc(doc(db,'publicProfiles/owner'),{schemaVersion:1,accountStatus:'deleted'});});
 const db=actor('owner').firestore();await assertFails(setDoc(doc(db,'publicProfiles/owner'),{nickname:'Restored'}));await assertFails(deleteDoc(doc(db,'publicProfiles/owner')));await assertFails(setDoc(doc(actor('viewer').firestore(),'publicProfiles/viewer'),{schemaVersion:1,accountStatus:'deleted'}));
});
function registerSupportTests(acceptance) {
  const day = 86400000;
  test('paired report write remains valid, while all roles must use the server for text and lists', async () => {
    const users = ['user', 'business', 'moderator', 'seniorModerator', 'administrator', 'owner'];
    await env.withSecurityRulesDisabled(async c => {
      const db = c.firestore(), batch = writeBatch(db);
      for (const [i, role] of users.entries()) {
        batch.set(doc(db, 'users', role), { nickname: role });
        batch.set(doc(db, 'users', role, `legal/${acceptance}`), {});
        batch.set(doc(db, 'accountRoles', role), { role, level: i + 1 });
      }
      await batch.commit();
    });
    const reporter = actor('user'), db = reporter.firestore();
    const path = 'bugReports/user/case1/screenshot';
    const report = doc(db, 'bugReports/case1'), batch = writeBatch(db);
    batch.set(doc(db, 'rateLimits/user/actions/report'), {
      lastEventId: 'bug_case1', lastAt: serverTimestamp(), windowStartedAt: serverTimestamp(), count: 1,
    });
    batch.set(report, {
      userId: 'user', status: 'open', description: 'Synthetic issue', createdAt: serverTimestamp(),
      expiresAt: new Date(Date.now() + 60 * day), screenshotPath: path, screenshotContentType: 'image/png', screenshotSize: 3,
    });
    await assertSucceeds(batch.commit());
    const image = ref(reporter.storage(), path);
    // Only the current author can distinguish a failed upload from a lost ACK.
    await assert.rejects(getMetadata(image), error => error.code === 'storage/object-not-found');
    await assert.rejects(getMetadata(ref(actor('other').storage(), path)), error => error.code === 'storage/unauthorized');
    await assertSucceeds(uploadBytes(image, new Uint8Array([1, 2, 3]), { contentType: 'image/png' }));
    await assertSucceeds(getMetadata(image));
    for (const user of users) {
      const client = actor(user).firestore();
      await assertFails(getDoc(doc(client, 'bugReports/case1')));
      await assertFails(getDocs(query(collection(client, 'bugReports'), where('status', '==', 'open'), limit(50))));
      await assertFails(getDoc(doc(client, 'maintenanceState/bugReportCleanup')));
    }
    await assertFails(updateDoc(report, { expiresAt: new Date(Date.now() + 61 * day) }));
    await assertSucceeds(updateDoc(report, { screenshotPath: null, screenshotContentType: null, screenshotSize: null }));
    await assertFails(getMetadata(image));
    // clearStorage only deletes root-level objects. Do not leave this nested
    // file on the same path for the next rules profile.
    await assertSucceeds(deleteObject(image));
  });

  async function supportFixture(overrides = {}) {
    const name = 'bugReports/reporter/bug/screenshot', report = 'bugReports/bug';
    const base = { userId: 'reporter', status: 'open', createdAt: new Date(Date.now() - 60000),
      expiresAt: new Date(Date.now() + 60 * day), screenshotPath: name,
      screenshotContentType: 'image/png', screenshotSize: 3 };
    const write = data => env.withSecurityRulesDisabled(c =>
      setDoc(doc(c.firestore(), report), { ...base, ...data }));
    await write(overrides);
    const image = (uid = 'reporter', verified = true) => ref(actor(uid, verified).storage(), name);
    const upload = (target = image(), type = 'image/png') =>
      uploadBytes(target, new Uint8Array([1, 2, 3]), { contentType: type, cacheControl: 'private, no-store' });
    return { write, report, image, upload };
  }

  test('live reporter can reconcile metadata and remove a screenshot, direct staff and foreign reads are closed', async () => {
    const { upload, image } = await supportFixture();
    await assertFails(upload(image('other')));
    await assertFails(upload(image('reporter', false)));
    await assertFails(upload(image(), 'image/jpeg'));
    await assertSucceeds(upload());
    await assertSucceeds(getMetadata(image()));
    await assertSucceeds(getBytes(image()));
    await assertFails(upload());
    await assertFails(getBytes(image('other')));
    await assertFails(getBytes(image('reporter', false)));
    await assertFails(list(ref(actor('reporter').storage(), 'bugReports/reporter/bug')));
    await assertFails(updateMetadata(image(), { cacheControl: 'public' }));
    for (const [role, level] of [['administrator', 5], ['owner', 6]]) {
      await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'accountRoles/support'), { level, role }));
      await assertFails(getBytes(image('support')));
      await assertFails(getDownloadURL(image('support')));
      await assertFails(deleteObject(image('support')));
    }
    await assertSucceeds(deleteObject(image()));
  });

  test('expiry, missing parent, reused path and metadata removal close access independently of cleanup', async t => {
    const { report, image, upload, write } = await supportFixture();
    await assertSucceeds(upload());
    t.after(() => env.withSecurityRulesDisabled(async c => {
      try { await deleteObject(ref(c.storage(), image().fullPath)); }
      catch (error) { if (error.code !== 'storage/object-not-found') throw error; }
    }));
    const uploaded = Date.parse((await getMetadata(image())).timeCreated);
    assert.ok(Number.isFinite(uploaded));
    for (const state of [
      { expiresAt: new Date(Date.now() - 1000) },
      { createdAt: new Date(Date.now() - 60 * day - 1000), expiresAt: new Date(Date.now() + 60000) },
      { expiresAt: 'invalid' }, { status: 'closed' }, { userId: 'different' },
      { screenshotPath: null, screenshotSize: null, screenshotContentType: null },
    ]) {
      await write(state);
      await assertFails(getMetadata(image()));
      await assertFails(getBytes(image()));
    }
    // Place the next report in a distinct second on both emulator clocks.
    // Keep the new document valid so that only the old file is rejected.
    const later = uploaded + 1500;
    await new Promise(resolve => setTimeout(resolve, Math.max(0, later - Date.now())));
    await write({ createdAt: new Date(later) });
    await assertFails(getBytes(image()));
    await assertSucceeds(deleteObject(image()));
    await assertSucceeds(upload());
    await assertSucceeds(getBytes(image()));
    await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), report)));
    await assertFails(getBytes(image()));
    await assertSucceeds(deleteObject(image()));
    await assertFails(upload());
  });

  test('late upload is rejected for both deadline sources and for a cancelled attachment', async () => {
    const { upload, write } = await supportFixture();
    for (const state of [
      { createdAt: new Date(Date.now() - 60 * day - 1) },
      { expiresAt: new Date(Date.now() - 1) },
      { screenshotPath: null }, { status: 'closed' },
    ]) {
      await write(state);
      await assertFails(upload());
    }
  });
}

registerSupportTests('acceptance_2026_07_25');

for (const [uid, level, role] of [[null, null, null], ['normal', 1, 'user'], ['owner', 6, 'owner']]) {
  test(`native registration recovery objects are inaccessible to ${uid ?? 'unauthenticated'} client`, async () => {
    const folder = `registrationNativeRecovery/v1/${'a'.repeat(32)}`;
    const path = `${folder}/1-${'b'.repeat(64)}.json`;
    const upload = (target, sequence) => uploadBytes(target,
      Buffer.from(JSON.stringify({sequence})), {contentType: 'application/json', cacheControl: 'private, no-store'});
    if (uid) {
      await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'accountRoles', uid),
        {level, role, accountStatus: 'active'}));
    }
    const storage = (uid ? actor(uid) : env.unauthenticatedContext()).storage();
    const object = ref(storage, path);
    await assertFails(upload(object, 1));
    await env.withSecurityRulesDisabled(context => upload(ref(context.storage(), path), 1));
    for (const prefix of ['registrationNativeRecovery', 'registrationNativeRecovery/v1', folder]) {
      await assertFails(list(ref(storage, prefix), {maxResults: 1}));
    }
    await assertFails(getBytes(object));
    await assertFails(getMetadata(object));
    await assertFails(getDownloadURL(object));
    await assertFails(upload(object, 2));
    await assertFails(updateMetadata(object, {cacheControl: 'public'}));
    await assertFails(deleteObject(object));
  });
}

// Install the DEV combination last. The earlier logo fixtures deliberately
// exercise the legacy write path, which the active candidate closes.
describe('support with composed DEV rules', () => {
  before(async () => {
    await env.cleanup();
    env = await initializeTestEnvironment({ projectId,
      firestore: { host: '127.0.0.1', port: 8080, rules: devFirestoreRules() },
      storage: { host: '127.0.0.1', port: 9199, rules: businessLogoCandidate(
        readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8')) },
    });
  });
  registerSupportTests('acceptance_2026_11_27');
});
