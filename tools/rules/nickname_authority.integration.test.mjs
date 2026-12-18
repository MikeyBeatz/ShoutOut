import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, deleteField, writeBatch, Timestamp, serverTimestamp } from 'firebase/firestore';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';
import { nicknameRulesCandidate } from './nickname_candidate.mjs';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
const source = branchPremiumRulesCandidate(config, readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'));
const avatar = { avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' };
const legal = 'users/owner/legal/acceptance_2026_11_27';
for (const enabled of [false, true]) describe(`nickname cutover ${enabled ? 'active / compatible rollback' : 'off'}`, { concurrency: false }, () => {
  let env;
  before(async () => { env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: {
    host: '127.0.0.1', port: 8080, rules: nicknameRulesCandidate(source, enabled) } }); });
  after(async () => { await env.clearFirestore(); await env.cleanup(); });
  beforeEach(() => env.clearFirestore());
  const db = (uid = 'owner') => env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true }).firestore();
  async function seed(entries) { await env.withSecurityRulesDisabled(async context => {
    for (const [path, data] of entries) await setDoc(doc(context.firestore(), path), data);
  }); }
  async function owner(name = 'BeforeName') {
    await seed([[legal, {}], ['users/owner', { nickname: name, nicknameLower: name.toLowerCase(), nicknameChangedAt: Timestamp.now(),
      nicknameChangeCount: 0, nicknameNormalizationVersion: 'web-u17-v1', language: 'cs', themeMode: 'system', ...avatar }],
    ['publicProfiles/owner', { nickname: name, ...avatar }],
    [`nicknames/${name.toLowerCase()}`, { uid: 'owner', nickname: name, nicknameLower: name.toLowerCase(), createdAt: Timestamp.now() }]]);
  }
  test('legacy onboarding is unchanged while off and atomically closed when enabled', async () => {
    await seed([[legal, {}]]);
    const store = db(), b = writeBatch(store);
    b.set(doc(store, 'users/owner'), { nickname: 'NewName', nicknameLower: 'newname', createdAt: serverTimestamp(), nicknameChangedAt: serverTimestamp(),
      nicknameChangeCount: 0, emailVerified: true, language: 'cs', themeMode: 'system', showOnboardingHelp: true, onboardingStep: 0, ...avatar });
    b.set(doc(store, 'publicProfiles/owner'), { nickname: 'NewName', ...avatar });
    b.set(doc(store, 'nicknames/newname'), { uid: 'owner', nickname: 'NewName', nicknameLower: 'newname', createdAt: serverTimestamp() });
    await (enabled ? assertFails(b.commit()) : assertSucceeds(b.commit()));
  });
  test('legacy complete rename is closed, with no reopened direct-write rollback', async () => {
    await owner(); const store = db(), b = writeBatch(store);
    b.delete(doc(store, 'nicknames/beforename'));
    b.set(doc(store, 'nicknames/aftername'), { uid: 'owner', nickname: 'AfterName', nicknameLower: 'aftername', createdAt: serverTimestamp() });
    b.update(doc(store, 'users/owner'), { nickname: 'AfterName', nicknameLower: 'aftername', nicknameChangedAt: serverTimestamp(), nicknameChangeCount: 1 });
    b.update(doc(store, 'publicProfiles/owner'), { nickname: 'AfterName' });
    await (enabled ? assertFails(b.commit()) : assertSucceeds(b.commit()));
  });
  test('preferences and synchronized avatar remain writable, including expanded server Unicode keys', async () => {
    await owner('İstanbul'); const store = db();
    for (const patch of [{ language: 'eo' }, { themeMode: 'dark' }, { feedMaximumDistanceKm: 3 }])
      await assertSucceeds(updateDoc(doc(store, 'users/owner'), patch));
    const b = writeBatch(store); b.update(doc(store, 'users/owner'), { avatarId: 'owl' }); b.update(doc(store, 'publicProfiles/owner'), { avatarId: 'owl' });
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(store, 'nicknames/i̇stanbul')));
    await assertFails(updateDoc(doc(store, 'publicProfiles/owner'), { publicRole: 'owner' }));
  });
  test('private readiness is neither readable nor writable by users or administrators', async () => {
    await owner(); await seed([['accountRoles/owner', { role: 'administrator', level: 5 }]]);
    for (const store of [db(), env.unauthenticatedContext().firestore()]) {
      for (const path of ['nicknameAuthorityControl/current', 'serverOperations/' + 'c'.repeat(64)]) {
        const ref = doc(store, path);
        await assertFails(getDoc(ref));
        await assertFails(setDoc(ref, { schemaVersion: 1, mode: 'ready', normalizationVersion: 'web-u17-v1' }));
        await assertFails(deleteDoc(ref));
      }
    }
  });
  test('clients cannot fabricate absence evidence on an account deletion request', async () => {
    await owner();
    const ref = doc(db(), 'accountDeletionRequests/owner');
    const payload = { userId: 'owner', email: 'owner@example.test', status: 'pending', requestedAt: serverTimestamp(),
      retainUntil: Timestamp.fromMillis(Date.now() + 60 * 86400000),
      registrationCancellation: { schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: Date.now() - 86400000 } };
    await assertFails(setDoc(ref, payload));
    await seed([['accountRoles/owner', { role: 'administrator', level: 5 }]]);
    await assertFails(setDoc(ref, payload));
  });
  test('retained control keeps a compatible rollback closed even with its source switch off', async () => {
    await owner(); await seed([['nicknameAuthorityControl/current', { schemaVersion: 1, mode: 'paused', normalizationVersion: 'web-u17-v1' }]]);
    await assertFails(updateDoc(doc(db(), 'users/owner'), { nickname: 'ForgedName' }));
    await assertFails(updateDoc(doc(db(), 'publicProfiles/owner'), { nickname: 'ForgedName' }));
    await assertFails(deleteDoc(doc(db(), 'nicknames/beforename')));
    await assertSucceeds(updateDoc(doc(db(), 'users/owner'), { language: 'eo' }));
  });
  if (enabled) test('forged key, reused old key, isolated public rename and authority metadata edits are all closed', async () => {
    await owner(); const store = db();
    for (const patch of [{ nickname: 'VictimName' }, { nicknameLower: 'forged' }, { nicknameNormalizationVersion: 'forged' },
      { nicknameNormalizationVersion: deleteField() }, { nicknameChangeCount: 999 }]) await assertFails(updateDoc(doc(store, 'users/owner'), patch));
    await assertFails(updateDoc(doc(store, 'publicProfiles/owner'), { nickname: 'VictimName' }));
    await assertFails(setDoc(doc(store, 'nicknames/forged'), { uid: 'owner', nickname: 'VictimName', nicknameLower: 'forged', createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(store, 'nicknames/beforename')));
  });
});
