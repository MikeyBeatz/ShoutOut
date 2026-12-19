import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { archiveReleaseConfiguration } from '../archive_dev_release.mjs';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';
import { nicknameClientCandidate, nicknameRulesCandidate } from './nickname_candidate.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const avatar = { avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' };
const normalizationVersion = 'web-u17-v1';
const fence = { schemaVersion: 1, mode: 'paused', normalizationVersion, registrationCancellationVersion: 1 };
const roles = { member: 1, business: 2, moderator: 3, seniorModerator: 4, administrator: 5, owner: 6 };

test('active and compatible rollback clients retain the server path, with no implicit production or off activation', () => {
  for (const phase of ['off', 'compatibility']) assert.equal(nicknameClientCandidate(config, phase).serverNickname, false);
  for (const phase of ['active', 'rollback']) assert.equal(nicknameClientCandidate(config, phase).serverNickname, true);
  assert.throws(() => nicknameClientCandidate({ ...config, environment: 'prod' }, 'active'));
  const withoutAppCheck = { ...config };delete withoutAppCheck.appCheckSiteKey;
  assert.throws(() => nicknameClientCandidate(withoutAppCheck, 'active'));
});

for (const [mode, rules] of [
  ['active-branch', branchPremiumRulesCandidate(config, source)],
  ['archive-rollback', archiveReleaseConfiguration(config, source, 'rollback').rules],
]) describe(`nickname namespace: ${mode}, retained marker with source gate off`, { concurrency: false }, () => {
  let env;
  before(async () => { env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: {
    host: '127.0.0.1', port: 8080, rules: nicknameRulesCandidate(rules, false) } }); });
  after(async () => { if (env) { await env.clearFirestore();await env.cleanup(); } });
  beforeEach(() => env.clearFirestore());
  const client = (uid = 'member') => env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true }).firestore();
  const legalPath = uid => `users/${uid}/legal/acceptance_2026_11_27`;
  async function seed(entries) {
    await env.withSecurityRulesDisabled(async context => {
      for (const [path, data] of entries) await setDoc(doc(context.firestore(), path), data);
    });
  }
  async function stored(path) {
    let value;
    await env.withSecurityRulesDisabled(async context => {
      const snapshot = await getDoc(doc(context.firestore(), path));value = snapshot.exists() ? snapshot.data() : null;
    });
    return value;
  }
  async function identity(uid = 'member', name = 'BeforeName') {
    const now = Timestamp.now(), key = name.toLowerCase();
    await seed([[legalPath(uid), {}], [`users/${uid}`, { nickname: name, nicknameLower: key,
      nicknameChangedAt: now, nicknameChangeCount: 0, createdAt: now, language: 'cs', themeMode: 'system', ...avatar }],
    [`publicProfiles/${uid}`, { nickname: name, ...avatar }],
    [`nicknames/${key}`, { uid, nickname: name, nicknameLower: key, createdAt: now }]]);
  }
  function createBatch(uid = 'newperson', name = 'NewName') {
    const store = client(uid), batch = writeBatch(store), key = name.toLowerCase();
    batch.set(doc(store, `users/${uid}`), { nickname: name, nicknameLower: key, createdAt: serverTimestamp(), nicknameChangedAt: serverTimestamp(),
      nicknameChangeCount: 0, emailVerified: true, language: 'cs', themeMode: 'system', showOnboardingHelp: true, onboardingStep: 0, ...avatar });
    batch.set(doc(store, `publicProfiles/${uid}`), { nickname: name, ...avatar });
    batch.set(doc(store, `nicknames/${key}`), { uid, nickname: name, nicknameLower: key, createdAt: serverTimestamp() });
    return batch;
  }
  function renameBatch(name = 'AfterName') {
    const store = client(), batch = writeBatch(store), key = name.toLowerCase();
    batch.delete(doc(store, 'nicknames/beforename'));
    batch.set(doc(store, `nicknames/${key}`), { uid: 'member', nickname: name, nicknameLower: key, createdAt: serverTimestamp() });
    batch.update(doc(store, 'users/member'), { nickname: name, nicknameLower: key, nicknameChangeCount: 1, nicknameChangedAt: serverTimestamp() });
    batch.update(doc(store, 'publicProfiles/member'), { nickname: name });
    return batch;
  }
  async function unchangedIdentity() {
    assert.equal((await stored('users/member')).nickname, 'BeforeName');
    assert.equal((await stored('users/member')).nicknameChangeCount, 0);
    assert.equal((await stored('publicProfiles/member')).nickname, 'BeforeName');
    assert.equal((await stored('nicknames/beforename')).uid, 'member');
    assert.equal(await stored('nicknames/aftername'), null);
  }

  test('legacy complete onboarding and rename remain usable without any control marker', async () => {
    await seed([[legalPath('newperson'), {}]]);
    await assertSucceeds(createBatch().commit());
    assert.equal((await stored('users/newperson')).nicknameLower, 'newname');
    assert.equal((await stored('publicProfiles/newperson')).nickname, 'NewName');
    assert.equal((await stored('nicknames/newname')).uid, 'newperson');
    await identity();await assertSucceeds(renameBatch().commit());
    assert.equal((await stored('users/member')).nickname, 'AfterName');
    assert.equal((await stored('publicProfiles/member')).nickname, 'AfterName');
    assert.equal(await stored('nicknames/beforename'), null);
    assert.equal((await stored('nicknames/aftername')).uid, 'member');
  });

  test('paused, ready and malformed markers close every legacy identity write without partial changes', async () => {
    for (const control of [fence, { ...fence, mode: 'ready' }, {}, { schemaVersion: 'invalid', mode: 'unknown' }]) {
      await env.clearFirestore();await identity();await seed([[legalPath('newperson'), {}], ['nicknameAuthorityControl/current', control]]);
      await assertFails(createBatch().commit());await assertFails(renameBatch().commit());
      for (const path of ['users/newperson', 'publicProfiles/newperson', 'nicknames/newname']) assert.equal(await stored(path), null);
      await unchangedIdentity();
      await assertFails(deleteDoc(doc(client(), 'nicknames/beforename')));
      await assertFails(updateDoc(doc(client(), 'publicProfiles/member'), { nickname: 'ForgedName' }));
      for (const patch of [{ nicknameLower: 'forged' }, { nicknameChangeCount: 1 }, { nicknameNormalizationVersion: normalizationVersion }]) {
        await assertFails(updateDoc(doc(client(), 'users/member'), patch));
      }
    }
  });

  test('a legacy onboarding batch prepared before the fence is denied at commit without leaving roots', async () => {
    await seed([[legalPath('newperson'), {}]]);const prepared = createBatch();
    await seed([['nicknameAuthorityControl/current', fence]]);
    await assertFails(prepared.commit());
    for (const path of ['users/newperson', 'publicProfiles/newperson', 'nicknames/newname']) assert.equal(await stored(path), null);
  });

  test('a legacy rename transaction already read before the fence cannot commit afterward', { timeout: 30000 }, async t => {
    await identity();const store = client();
    let arrive, release;const entered = new Promise(resolve => arrive = resolve), gate = new Promise(resolve => release = resolve);
    t.after(() => release());let announced = false;
    const pending = runTransaction(store, async transaction => {
      const old = await transaction.get(doc(store, 'users/member'));
      await transaction.get(doc(store, 'nicknames/aftername'));
      if (!announced) { announced = true;arrive();await gate; }
      assert.equal(old.data().nicknameLower, 'beforename');
      transaction.delete(doc(store, 'nicknames/beforename'));
      transaction.set(doc(store, 'nicknames/aftername'), { uid: 'member', nickname: 'AfterName', nicknameLower: 'aftername', createdAt: serverTimestamp() });
      transaction.update(doc(store, 'users/member'), { nickname: 'AfterName', nicknameLower: 'aftername', nicknameChangeCount: 1, nicknameChangedAt: serverTimestamp() });
      transaction.update(doc(store, 'publicProfiles/member'), { nickname: 'AfterName' });
    }).then(() => null, error => error);
    await Promise.race([entered, pending.then(error => { throw error ?? Error('transaction-completed-before-fence'); })]);
    await seed([['nicknameAuthorityControl/current', fence]]);release();
    assert.equal((await pending)?.code, 'permission-denied');await unchangedIdentity();
  });

  test('fenced identity keeps preferences, synchronized avatar and intended reads working', async () => {
    await identity('member', 'İstanbul');const store = client();
    for (const control of [fence, { ...fence, mode: 'ready' }, {}]) {
      await seed([['nicknameAuthorityControl/current', control]]);
      for (const patch of [{ language: 'eo' }, { themeMode: 'dark' }, { feedMaximumDistanceKm: 3 }]) {
        await assertSucceeds(updateDoc(doc(store, 'users/member'), patch));
      }
      const batch = writeBatch(store);batch.update(doc(store, 'users/member'), { avatarId: 'owl' });
      batch.update(doc(store, 'publicProfiles/member'), { avatarId: 'owl' });await assertSucceeds(batch.commit());
      await assertSucceeds(getDoc(doc(store, 'users/member')));await assertSucceeds(getDoc(doc(store, 'publicProfiles/member')));
      await assertSucceeds(getDoc(doc(store, 'nicknames/i̇stanbul')));
      await assertFails(getDocs(collection(store, 'nicknames')));
      await assertFails(updateDoc(doc(store, 'publicProfiles/member'), { publicRole: 'owner' }));
    }
    assert.equal((await stored('users/member')).nickname, 'İstanbul');
    assert.equal((await stored('publicProfiles/member')).avatarId, 'owl');
  });

  test('anonymous and every actual client role cannot read, enumerate, forge or remove the private control', async () => {
    for (const [uid, level] of Object.entries(roles)) {
      await identity(uid, 'Name_' + uid);
      await seed([[`accountRoles/${uid}`, { role: uid === 'member' ? 'member' : uid, level }]]);
    }
    await seed([['nicknameAuthorityControl/current', fence]]);
    for (const store of [env.unauthenticatedContext().firestore(), ...Object.keys(roles).map(uid => client(uid))]) {
      const ref = doc(store, 'nicknameAuthorityControl/current');
      await assertFails(getDoc(ref));await assertFails(getDocs(collection(store, 'nicknameAuthorityControl')));
      await assertFails(setDoc(ref, { ...fence, mode: 'ready' }));await assertFails(updateDoc(ref, { mode: 'ready' }));await assertFails(deleteDoc(ref));
      await assertFails(setDoc(doc(store, 'nicknameAuthorityControl/foreign'), fence));
    }
  });
});
