import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDocFromServer, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { archiveReleaseConfiguration } from '../archive_dev_release.mjs';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
const avatar = { avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' };
const day = 86400000;
const samples = [
  ['cs', 'Žluťoučký'], ['en', 'Reader_123'], ['de', 'Äußerst'], ['pl', 'Łukasz'],
  ['sk', 'Ľuboš'], ['uk', 'Українська_Зірка'], ['vi', 'Đặng'], ['it', 'Città'],
  ['fr', 'Étoile'], ['eo', 'Ŝaŭmo'],
];

// Branch-premium compatibility/rollback retains this active Rules candidate.
// Also test the older archive reader rollback and the unmaterialized template.
for (const [mode, rules, legalId] of [
  ['active-branch', branchPremiumRulesCandidate(config, source), 'acceptance_2026_11_27'],
  ['archive-rollback', archiveReleaseConfiguration(config, source, 'rollback').rules, 'acceptance_2026_11_27'],
  ['template', source, 'acceptance_2026_07_25'],
]) describe(`nickname reservation authority: ${mode}`, { concurrency: false }, () => {
  let env;
  before(async () => {
    env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules } });
  });
  after(async () => { if (env) { await env.clearFirestore(); await env.cleanup(); } });
  beforeEach(() => env.clearFirestore());

  const db = (uid = 'owner', verified = true) => env.authenticatedContext(uid, {
    email: `${uid}@example.test`, email_verified: verified,
  }).firestore();
  async function seed(entries) {
    await env.withSecurityRulesDisabled(async context => {
      for (const [path, data] of entries) await setDoc(doc(context.firestore(), path), data);
    });
  }
  async function stored(path) {
    let result;
    await env.withSecurityRulesDisabled(async context => {
      const snap = await getDocFromServer(doc(context.firestore(), path));
      result = snap.exists() ? snap.data() : null;
    });
    return result;
  }
  const legal = uid => seed([[`users/${uid}/legal/${legalId}`, {}]]);
  function onboarding(uid, nickname, { key = nickname.toLowerCase(), store = db(uid), language = 'cs', claimPatch = {}, profilePatch = {}, publicPatch = {} } = {}) {
    const batch = writeBatch(store);
    batch.set(doc(store, `nicknames/${key}`), { uid, nickname, nicknameLower: key, createdAt: serverTimestamp(), ...claimPatch });
    batch.set(doc(store, `users/${uid}`), { nickname, nicknameLower: key, createdAt: serverTimestamp(),
      nicknameChangedAt: serverTimestamp(), nicknameChangeCount: 0, emailVerified: true, language,
      themeMode: 'system', showOnboardingHelp: true, onboardingStep: 0, ...avatar, ...profilePatch });
    batch.set(doc(store, `publicProfiles/${uid}`), { nickname, ...avatar, ...publicPatch });
    return batch.commit();
  }
  async function registered(uid = 'owner', nickname = 'BeforeName') {
    await legal(uid); await assertSucceeds(onboarding(uid, nickname));
  }
  async function rename(uid = 'owner', nickname = 'AfterName', { key = nickname.toLowerCase(), oldKey = 'beforename',
    release = true, count = 1, claim = true, publicName = nickname, store = db(uid), profilePatch = {}, claimPatch = {} } = {}) {
    const batch = writeBatch(store);
    if (release && oldKey !== key) batch.delete(doc(store, `nicknames/${oldKey}`));
    if (claim) batch.set(doc(store, `nicknames/${key}`), { uid, nickname, nicknameLower: key, createdAt: serverTimestamp(), ...claimPatch });
    batch.update(doc(store, `users/${uid}`), { nickname, nicknameLower: key, nicknameChangedAt: serverTimestamp(), nicknameChangeCount: count, ...profilePatch });
    batch.update(doc(store, `publicProfiles/${uid}`), { nickname: publicName });
    return batch.commit();
  }
  async function unchanged(uid = 'owner', key = 'aftername') {
    assert.equal((await stored(`users/${uid}`)).nickname, 'BeforeName');
    assert.equal((await stored(`publicProfiles/${uid}`)).nickname, 'BeforeName');
    assert.equal((await stored('nicknames/beforename')).uid, uid);
    assert.equal(await stored(`nicknames/${key}`), null);
  }

  for (const [language, name] of samples) test(`existing ${language} Unicode contract permits onboarding, rename and released-name reuse`, async () => {
    await legal('owner');
    await assertSucceeds(onboarding('owner', name, { language }));
    const next = `${name}2`;
    await assertSucceeds(rename('owner', next, { oldKey: name.toLowerCase() }));
    assert.equal(await stored(`nicknames/${name.toLowerCase()}`), null);
    assert.equal((await stored(`users/owner`)).nicknameChangeCount, 1);
    await legal('replacement');
    await assertSucceeds(onboarding('replacement', name, { language }));
    assert.equal((await stored(`nicknames/${name.toLowerCase()}`)).uid, 'replacement');
  });

  test('canonical case-insensitive duplicate cannot overwrite a reservation', async () => {
    await registered('keeper', 'KeptName'); await legal('owner');
    await assertFails(onboarding('owner', 'KEPTNAME'));
    assert.equal((await stored('nicknames/keptname')).nickname, 'KeptName');
    assert.equal(await stored('users/owner'), null);
  });

  test('AU-02 rejects retaining the former claim; a normal atomic rename releases it', async () => {
    await registered();
    await assertFails(rename('owner', 'AfterName', { release: false }));
    await unchanged();
    await assertSucceeds(rename());
    assert.equal(await stored('nicknames/beforename'), null);
    assert.equal((await stored('nicknames/aftername')).uid, 'owner');
  });

  test('claim UID, display name and public profile must agree with the new private profile', async () => {
    await registered();
    for (const options of [{ claimPatch: { uid: 'other' } }, { claimPatch: { nickname: 'Different' } },
      { publicName: 'Different' }, { claimPatch: { nicknameLower: 'different' } }]) {
      await assertFails(rename('owner', 'AfterName', options)); await unchanged();
    }
    await assertFails(rename('owner', 'AfterName', { store: db('intruder') })); await unchanged();
  });

  test('rename cannot omit the new reservation or either matching profile', async () => {
    await registered();
    await assertFails(rename('owner', 'AfterName', { claim: false })); await unchanged();
    const store = db(), batch = writeBatch(store);
    batch.delete(doc(store, 'nicknames/beforename'));
    batch.set(doc(store, 'nicknames/aftername'), { uid: 'owner', nickname: 'AfterName', nicknameLower: 'aftername', createdAt: serverTimestamp() });
    batch.update(doc(store, 'users/owner'), { nickname: 'AfterName', nicknameLower: 'aftername', nicknameChangeCount: 1, nicknameChangedAt: serverTimestamp() });
    await assertFails(batch.commit()); await unchanged();
    await assertFails(updateDoc(doc(store, 'publicProfiles/owner'), { nickname: 'AfterName' }));
  });

  test('first rename and existing 30-day interval/count rules are preserved', async () => {
    await registered(); await assertSucceeds(rename());
    await assertFails(rename('owner', 'ThirdName', { oldKey: 'aftername', count: 2 }));
    assert.equal((await stored('users/owner')).nicknameChangeCount, 1);
    const current = await stored('users/owner');
    await seed([['users/owner', { ...current, nicknameChangedAt: Timestamp.fromMillis(Date.now() - 30 * day - 5000) }]]);
    await assertFails(rename('owner', 'ThirdName', { oldKey: 'aftername', count: 1 }));
    await assertSucceeds(rename('owner', 'ThirdName', { oldKey: 'aftername', count: 2 }));
    assert.equal(await stored('nicknames/aftername'), null);
  });

  test('legacy missing count preserves the first change when its original key is known', async () => {
    await registered();
    const current = await stored('users/owner'); delete current.nicknameChangeCount;
    await seed([['users/owner', current]]);
    await assertSucceeds(rename());
    assert.equal(await stored('nicknames/beforename'), null);
  });

  test('missing legacy key or reservation requires reconciliation, without fabricating or rewriting identity', async () => {
    await registered();
    const current = await stored('users/owner'); delete current.nicknameLower;
    await seed([['users/owner', current]]);
    await assertFails(rename());
    assert.equal((await stored('users/owner')).nickname, 'BeforeName');
    await assertSucceeds(updateDoc(doc(db(), 'users/owner'), { language: 'eo' }));
    await env.clearFirestore(); await registered();
    await env.withSecurityRulesDisabled(async context => {
      await deleteDoc(doc(context.firestore(), 'nicknames/beforename'));
    });
    // The existing client deletes its old reservation; a missing resource cannot satisfy its owner fence.
    await assertFails(rename());
    assert.equal((await stored('users/owner')).nickname, 'BeforeName');
    assert.equal(await stored('nicknames/aftername'), null);
  });

  test('an inconsistent old claim owned by someone else is not deleted or silently repaired', async () => {
    await registered(); await seed([['nicknames/beforename', { uid: 'someone-else', nickname: 'BeforeName', nicknameLower: 'beforename' }]]);
    await assertFails(rename());
    assert.equal((await stored('users/owner')).nickname, 'BeforeName');
    assert.equal((await stored('nicknames/beforename')).uid, 'someone-else');
    assert.equal(await stored('nicknames/aftername'), null);
    await assertSucceeds(updateDoc(doc(db(), 'users/owner'), { language: 'eo' }));
  });

  test('two real client transactions racing for the same key leave exactly one coherent owner', async () => {
    await registered('first', 'FirstName'); await registered('second', 'SecondName');
    const attempt = (uid, oldKey) => {
      const store = db(uid);
      return runTransaction(store, async transaction => {
        const claimRef = doc(store, 'nicknames/contested');
        const [claim, user] = await Promise.all([transaction.get(claimRef), transaction.get(doc(store, `users/${uid}`))]);
        if (claim.exists()) throw Error('nickname-taken');
        transaction.set(claimRef, { uid, nickname: 'Contested', nicknameLower: 'contested', createdAt: serverTimestamp() });
        transaction.delete(doc(store, `nicknames/${oldKey}`));
        transaction.update(doc(store, `users/${uid}`), { nickname: 'Contested', nicknameLower: 'contested', nicknameChangeCount: user.data().nicknameChangeCount + 1, nicknameChangedAt: serverTimestamp() });
        transaction.update(doc(store, `publicProfiles/${uid}`), { nickname: 'Contested' });
      });
    };
    const outcomes = await Promise.allSettled([attempt('first', 'firstname'), attempt('second', 'secondname')]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
    const winner = (await stored('nicknames/contested')).uid, loser = winner === 'first' ? 'second' : 'first';
    assert.equal((await stored(`users/${winner}`)).nickname, 'Contested');
    assert.equal((await stored(`publicProfiles/${winner}`)).nickname, 'Contested');
    assert.equal(await stored(`nicknames/${winner}name`), null);
    assert.equal((await stored(`users/${loser}`)).nickname, `${loser === 'first' ? 'First' : 'Second'}Name`);
    assert.equal((await stored(`nicknames/${loser}name`)).uid, loser);
  });

  test('lost acknowledgement followed by replay cannot reserve twice or increment twice', async () => {
    await registered();
    await assert.rejects(async () => { await rename(); throw Error('simulated-lost-ack'); }, /simulated-lost-ack/);
    const committed = await stored('users/owner');
    // Replaying the same batch is denied; the durable matching profile/claim proves completion.
    await assertFails(rename());
    assert.deepEqual(await stored('users/owner'), committed);
    assert.equal((await stored('nicknames/aftername')).uid, 'owner');
    assert.equal(await stored('nicknames/beforename'), null);
    assert.equal((await stored('publicProfiles/owner')).nickname, 'AfterName');
  });

  for (const fence of ['anonymous', 'unverified', 'missing-legal', 'banned', 'deleting']) test(`${fence} cannot rename or release its reservation`, async () => {
    await registered(); let store = db();
    if (fence === 'anonymous') store = env.unauthenticatedContext().firestore();
    if (fence === 'unverified') store = db('owner', false);
    if (fence === 'banned') await seed([['bans/owner', { expiresAt: null }]]);
    if (fence === 'deleting') await seed([['accountDeletionRequests/owner', { userId: 'owner', status: 'pending' }]]);
    if (fence === 'missing-legal') await env.withSecurityRulesDisabled(async context => {
      await deleteDoc(doc(context.firestore(), `users/owner/legal/${legalId}`));
    });
    await assertFails(rename('owner', 'AfterName', { store })); await unchanged();
  });

  test('nickname writes cannot smuggle roles, timestamps, account fields or public authority', async () => {
    await registered();
    for (const patch of [{ role: 'owner' }, { createdAt: serverTimestamp() }, { accountStatus: 'deleted' },
      { emailVerified: false }, { language: 'eo' }, { nicknameChangedAt: Timestamp.fromMillis(0) }]) {
      await assertFails(rename('owner', 'AfterName', { profilePatch: patch })); await unchanged();
    }
    await assertFails(updateDoc(doc(db(), 'publicProfiles/owner'), { publicRole: 'owner' }));
    await assertFails(setDoc(doc(db(), 'accountRoles/owner'), { role: 'owner', level: 6 }));
    await assertSucceeds(updateDoc(doc(db(), 'users/owner'), { themeMode: 'dark' }));
    await assertSucceeds(updateDoc(doc(db(), 'users/owner'), { feedMaximumDistanceKm: 5 }));
    await assertSucceeds(updateDoc(doc(db(), 'users/owner'), { language: 'eo' }));
  });

  test('existing length, character, type and creation schema limits still reject malformed profiles', async () => {
    await legal('owner');
    for (const name of ['ab', 'a'.repeat(25), '-start', 'end_', 'two__parts', 'has space', 'emoji😀'])
      await assertFails(onboarding('owner', name));
    for (const profilePatch of [{ nicknameLower: 42 }, { nickname: null }, { nicknameChangeCount: 1 }, { extra: 'unexpected' }])
      await assertFails(onboarding('owner', 'ValidName', { profilePatch }));
    await assertSucceeds(onboarding('owner', 'a'.repeat(24)));
  });
});
