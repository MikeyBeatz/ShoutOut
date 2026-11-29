import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDocFromServer, getDocsFromServer, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { currentLegalPolicy } from '../../functions/legal_policy.js';
test('existing Rules protect all geography control/cache/job/usage/plan documents from every client role', async t => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080,
    rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
  const nonce = randomUUID(), paths = ['geographyControl/current', ...['geographyCache', 'geographyJobs', 'geographyUsage', 'geographyBackfills'].map(c => `${c}/${nonce}`)], fixtures = [...paths];
  t.after(async () => { await env.withSecurityRulesDisabled(async c => { for (const p of fixtures) await deleteDoc(doc(c.firestore(), p)); }); await env.cleanup(); });
  await env.withSecurityRulesDisabled(async c => { for (const p of paths) await setDoc(doc(c.firestore(), p), { fixture: true }); });
  const clients = [env.unauthenticatedContext().firestore()];
  for (let level = 1; level <= 6; level++) {
    const uid = `${nonce}-${level}`, db = env.authenticatedContext(uid, { email_verified: true, email: 'fixture@example.test' }).firestore();
    const rows = [[`users/${uid}`, { nickname: 'Synthetic eligible user' }], [`accountRoles/${uid}`, { level }],
      [`users/${uid}/legal/${currentLegalPolicy().acceptanceDocument}`, { accepted: true }]];
    await env.withSecurityRulesDisabled(async c => { for (const [p, d] of rows) { fixtures.push(p); await setDoc(doc(c.firestore(), p), d); } });
    await assertSucceeds(getDocFromServer(doc(db, `users/${uid}`))); clients.push(db);
  }
  for (const db of clients) {
    for (const p of paths) { await assertFails(getDocFromServer(doc(db, p))); await assertFails(setDoc(doc(db, p), { changed: true }));
      await assertFails(updateDoc(doc(db, p), { changed: true })); await assertFails(deleteDoc(doc(db, p))); }
    await assertFails(getDocsFromServer(collection(db, 'geographyCache')));
  }
});
