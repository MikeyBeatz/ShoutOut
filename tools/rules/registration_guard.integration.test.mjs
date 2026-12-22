import {before, after, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment, assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, getDocs, collection, query, limit, setDoc, updateDoc, deleteDoc} from 'firebase/firestore';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
let env;
before(async () => {
  env = await initializeTestEnvironment({projectId: 'shoutout-rules-test', firestore: {host: '127.0.0.1', port: 8080,
    rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8')}});
  await env.withSecurityRulesDisabled(async context => {
    for (const [uid, level, role] of [
      ['normal', 1, 'user'], ['moderator', 3, 'moderator'], ['admin', 5, 'administrator'], ['owner', 6, 'owner'],
    ]) {
      await setDoc(doc(context.firestore(), 'accountRoles/' + uid), {level, role, accountStatus: 'active'});
    }
    await setDoc(doc(context.firestore(), 'registrationGuardScopes/synthetic/control/current'), {schemaVersion: 1, mode: 'enforce'});
    await setDoc(doc(context.firestore(), 'registrationGuardScopes/synthetic'), {schemaVersion: 1, retiredAt: 'synthetic'});
    await setDoc(doc(context.firestore(), 'registrationGuardScopes/synthetic/ips/synthetic'), {count: 1});
  });
});
after(async () => {if (env) {await env.clearFirestore();await env.cleanup();}});
for (const uid of [null, 'normal', 'moderator', 'admin', 'owner']) test(`registration bookkeeping is inaccessible to ${uid ?? 'unauthenticated'} client`, async () => {
  const db = uid ? env.authenticatedContext(uid, {email_verified: true}).firestore() : env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'registrationGuardScopes/synthetic/control/current')));
  await assertFails(getDoc(doc(db, 'registrationGuardScopes/synthetic')));
  await assertFails(setDoc(doc(db, 'registrationGuardScopes/synthetic'), {schemaVersion: 1}));
  await assertFails(getDocs(collection(db, 'registrationGuardScopes/synthetic/ips')));
  await assertFails(setDoc(doc(db, 'registrationGuardScopes/synthetic/counters/global'), {count: 0}));
  await assertFails(deleteDoc(doc(db, 'registrationGuardScopes/synthetic/ips/synthetic')));
});

for (const uid of [null, 'normal', 'owner']) {
  test(`native registration recovery metadata is inaccessible to ${uid ?? 'unauthenticated'} client`, async () => {
    const path = 'registrationNativeRecovery/pilotV1';
    const pin = {runId: 'a'.repeat(32), sequence: 1, checksum: 'b'.repeat(64), generation: '1'};
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await deleteDoc(doc(db, path));
      if (uid) {
        await setDoc(doc(db, 'users', uid), {nickname: uid});
        await setDoc(doc(db, 'users', uid, 'legal', 'acceptance_2026_07_25'), {});
      }
    });
    const db = uid
      ? env.authenticatedContext(uid, {email: uid + '@example.test', email_verified: true}).firestore()
      : env.unauthenticatedContext().firestore();
    const metadata = doc(db, path);
    await assertFails(setDoc(metadata, pin));
    await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), path), pin));
    await assertFails(getDoc(metadata));
    await assertFails(getDocs(query(collection(db, 'registrationNativeRecovery'), limit(1))));
    await assertFails(updateDoc(metadata, {sequence: 2, checksum: 'c'.repeat(64), generation: '2'}));
    await assertFails(deleteDoc(metadata));
  });
}
