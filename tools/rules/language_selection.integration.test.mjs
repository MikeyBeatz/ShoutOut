import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { before, after, beforeEach, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp, getDoc, deleteField } from 'firebase/firestore';
import { archiveReleaseConfiguration } from '../archive_dev_release.mjs';
import { businessLogoCandidate } from './business_logo_candidate.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const languages = ['cs','en','de','pl','sk','uk','vi','it','fr','eo'];
const legal = 'acceptance_2026_11_27';
let env;
before(async () => {
  const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
  const rules = businessLogoCandidate(archiveReleaseConfiguration(config, source, 'active').rules);
  env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules } });
});
after(async () => env?.cleanup());
beforeEach(() => env.clearFirestore());
const db = (uid='owner', verified=true) => env.authenticatedContext(uid,{email:`${uid}@example.test`,email_verified:verified}).firestore();
const acceptance = language => ({ termsVersion:'2026-11-27',privacyVersion:'2026-11-27',communityRulesVersion:'2026-11-27',ageConfirmed:true,acceptedAt:serverTimestamp(),acceptedLanguage:language });
async function seed(entries) { await env.withSecurityRulesDisabled(async c=> {for(const [path,data] of entries)await setDoc(doc(c.firestore(),path),data);}); }
async function owner() { await seed([['users/owner',{language:'cs'}],[`users/owner/legal/${legal}`,{}]]);return doc(db(),'users/owner'); }

for(const language of languages) test(`active DEV gates permit ${language} acceptance, onboarding and own preference only`,async()=> {
  const store=db();
  await assertSucceeds(setDoc(doc(store,'users/owner/legal',legal),acceptance(language)));
  const batch=writeBatch(store);
  const avatar={avatarId:'fox',avatarBackgroundStart:'teal',avatarBackgroundEnd:'navy',avatarGradientDirection:'diagonal'};
  batch.set(doc(store,'nicknames/newuser'),{uid:'owner',nickname:'NewUser',nicknameLower:'newuser',createdAt:serverTimestamp()});
  batch.set(doc(store,'users/owner'),{nickname:'NewUser',nicknameLower:'newuser',createdAt:serverTimestamp(),nicknameChangedAt:serverTimestamp(),nicknameChangeCount:0,emailVerified:true,language,themeMode:'system',showOnboardingHelp:true,onboardingStep:0,...avatar});
  batch.set(doc(store,'publicProfiles/owner'),{nickname:'NewUser',...avatar});
  await assertSucceeds(batch.commit());
  await assertSucceeds(updateDoc(doc(store,'users/owner'),{feedMaximumDistanceKm:5}));
  await assertSucceeds(updateDoc(doc(store,'users/owner'),{language:language==='cs'?'eo':'cs'}));
  await assertSucceeds(updateDoc(doc(store,'users/owner'),{language}));
  assert.equal((await getDoc(doc(store,'users/owner'))).data().language,language);
  await assertFails(updateDoc(doc(db('other'),'users/owner'),{language}));
  await assertFails(updateDoc(doc(store,'users/owner/legal',legal),{acceptedLanguage:'cs'}));
});

for(const language of ['zz','it-IT','FR',null,42,[],{},'x'.repeat(10000)]) test(`invalid language cannot bypass profile or legal validation: ${typeof language}/${String(language).slice(0,10)}`, async()=> {
  const profile=await owner();
  await assertFails(updateDoc(profile,{language}));
  await assertFails(setDoc(doc(db('fresh'),'users/fresh/legal',legal),acceptance(language)));
});
test('a language update cannot smuggle role, email, timestamps, logo or deletion changes',async()=> {
  const profile=await owner();
  for(const patch of [{role:'owner'},{email:'other@example.test'},{createdAt:Timestamp.now()},{businessLogoPath:'foreign/path'},{accountStatus:'deleted'},{extraData:'pollution'}]) {
    await assertFails(updateDoc(profile,{language:'eo',...patch}));
  }
  await assertFails(updateDoc(profile,{language:deleteField()}));
  await assertFails(updateDoc(doc(env.unauthenticatedContext().firestore(),'users/owner'),{language:'it'}));
  await assertFails(updateDoc(doc(db('owner',false),'users/owner'),{language:'fr'}));
});
test('ban and pending deletion retain their current language-write fences',async()=> {
  const profile=await owner();
  await seed([['bans/owner',{expiresAt:null}]]);
  await assertFails(updateDoc(profile,{language:'fr'}));
  await env.clearFirestore();await owner();
  await seed([['accountDeletionRequests/owner',{userId:'owner',status:'pending'}]]);
  await assertFails(updateDoc(doc(db(),'users/owner'),{language:'it'}));
});
test('new languages do not manufacture consent or relax age and acceptedAt checks',async()=> {
  for(const patch of [{ageConfirmed:false},{acceptedAt:Timestamp.fromMillis(0)},{privacyVersion:'future'},{extra:true}]) {
    await assertFails(setDoc(doc(db(),'users/owner/legal',legal),{...acceptance('eo'),...patch}));
  }
  await assertFails(setDoc(doc(db('intruder'),'users/owner/legal',legal),acceptance('fr')));
});

test('feed distance is private, owner-only, integer enum, and cannot smuggle profile changes',async()=> {
  const profile=await owner();
  for(const km of [1,3,5,10,20,50]) {
    await assertSucceeds(updateDoc(profile,{feedMaximumDistanceKm:km}));
    assert.equal((await getDoc(profile)).data().feedMaximumDistanceKm,km);
  }
  for(const value of [0,-1,2,51,100000,1.5,'5',null,true,[],{},'x'.repeat(10000),deleteField()])
    await assertFails(updateDoc(profile,{feedMaximumDistanceKm:value}));
  for(const patch of [{role:'owner'},{email:'foreign@example.test'},{createdAt:Timestamp.now()},
    {businessLogoPath:'foreign/path'},{accountStatus:'deleted'},{extraData:'pollution'},{language:'eo'}])
    await assertFails(updateDoc(profile,{feedMaximumDistanceKm:3,...patch}));
  await seed([['users/other',{language:'cs'}],[`users/other/legal/${legal}`,{}]]);
  await assertFails(updateDoc(doc(db('other'),'users/owner'),{feedMaximumDistanceKm:3}));
  await assertFails(getDoc(doc(db('other'),'users/owner')));
  await assertFails(updateDoc(doc(env.unauthenticatedContext().firestore(),'users/owner'),{feedMaximumDistanceKm:3}));
  await assertFails(updateDoc(doc(db('owner',false),'users/owner'),{feedMaximumDistanceKm:3}));
  await assertFails(setDoc(doc(db(),'publicProfiles/owner'),{nickname:'Owner',avatarId:'fox',
    avatarBackgroundStart:'teal',avatarBackgroundEnd:'navy',avatarGradientDirection:'diagonal',feedMaximumDistanceKm:3}));
});

test('feed distance preserves ban, deletion, and legal acceptance fences',async()=> {
  const profile=await owner();
  await seed([['bans/owner',{expiresAt:null}]]);
  await assertFails(updateDoc(profile,{feedMaximumDistanceKm:3}));
  await env.clearFirestore();await owner();
  await seed([['accountDeletionRequests/owner',{userId:'owner',status:'pending'}]]);
  await assertFails(updateDoc(doc(db(),'users/owner'),{feedMaximumDistanceKm:3}));
  await env.clearFirestore();await seed([['users/owner',{language:'cs'}]]);
  await assertFails(updateDoc(doc(db(),'users/owner'),{feedMaximumDistanceKm:3}));
});

test('optional feed distance is validated on profile creation as well as update',async()=> {
  await assertSucceeds(setDoc(doc(db(),'users/owner/legal',legal),acceptance('cs')));
  for(const km of ['5',null,2,51,1.5,true,3]) {
    const store=db(),b=writeBatch(store), avatar={avatarId:'fox',avatarBackgroundStart:'teal',avatarBackgroundEnd:'navy',avatarGradientDirection:'diagonal'};
    b.set(doc(store,'nicknames/newuser'),{uid:'owner',nickname:'NewUser',nicknameLower:'newuser',createdAt:serverTimestamp()});
    b.set(doc(store,'users/owner'),{nickname:'NewUser',nicknameLower:'newuser',createdAt:serverTimestamp(),nicknameChangedAt:serverTimestamp(),
      nicknameChangeCount:0,emailVerified:true,language:'cs',themeMode:'system',showOnboardingHelp:true,onboardingStep:0,...avatar,feedMaximumDistanceKm:km});
    b.set(doc(store,'publicProfiles/owner'),{nickname:'NewUser',...avatar});
    if(km===3)await assertSucceeds(b.commit());else await assertFails(b.commit());
  }
});
