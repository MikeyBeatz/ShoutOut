import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { transitionReconciledMode } from './business_logo_pilot_reconcile.mjs';
import { fixture, object, receipt } from './business_logo_pilot_reconcile_test_fixture.mjs';
import { logoHash } from './business_logo_dev_release.mjs';
import { logoServerPlan, logoServerSource } from './business_logo_read_dev.mjs';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
let app, db, f;
const controlPath = 'businessLogoMaintenance/current';
const receiptPath = n => `serverOperations/reconcile-test-operation-${n}`;
async function clear() {
  const batch = db.batch();
  for (const path of [controlPath, 'users/fixture', 'publicProfiles/fixture', ...Array.from({ length: 7 }, (_, i) => receiptPath(i + 1))]) batch.delete(db.doc(path));
  await batch.commit();
}
before(async () => {
  if (!enabled) return;
  app = initializeApp({ projectId: 'shoutout-rules-test' }, 'reconciled-logo-pilot-tests'); db = getFirestore(app);
});
beforeEach(async () => {
  if (!enabled) return;
  await clear(); f = fixture();
  // Receipt IDs are the real document IDs throughout the bound observation.
  for (const r of [...f.proposal.observation.receipts, f.second.receipts[5]]) r.id = `reconcile-test-${r.id}`;
  f.second.receipts = [...f.proposal.observation.receipts, f.second.receipts[5]];
  const { digest: _, ...body } = f.proposal; f.proposal.digest = logoHash(body);
  f.state.reconciliationDigest = f.proposal.digest;
  Object.assign(f.state, { phase: 'probe', conditionalCreateRejected: true, B: object(6), BReceipt: f.second.receipts[5] });
  const batch = db.batch();
  batch.set(db.doc(controlPath), { schemaVersion: 1, planDigest: logoServerPlan, sourceCommit: logoServerSource, mode: 'active', revision: 2, retainedField: 'unchanged' });
  for (const path of ['users/fixture', 'publicProfiles/fixture']) batch.set(db.doc(path), f.second.profile);
  for (let n = 1; n <= 6; n++) {
    const r = f.second.receipts[n - 1];
    batch.set(db.doc(receiptPath(n)), { userId: 'fixture', action: 'updateBusinessLogo', keyVersion: 1, result: r.result,
      createdAt: Timestamp.fromMillis(r.createdAt), expiresAt: Timestamp.fromMillis(r.expiresAt) });
  }
  await batch.commit();
});
after(async () => { if (enabled) { await clear(); await db.terminate(); await deleteApp(app); } });
test('real transaction handles concurrent pause workers and lost resume replies while preserving every profile and receipt updateTime', { skip: !enabled }, async () => {
  const refs = ['users/fixture', 'publicProfiles/fixture', ...Array.from({ length: 6 }, (_, i) => receiptPath(i + 1))].map(p => db.doc(p));
  const before = await db.getAll(...refs);
  const run = action => transitionReconciledMode(db, f.proposal, f.original, f.state, f.second.objects, action);
  const paused = await Promise.all([run('pause'), run('pause')]);
  assert.equal(paused.filter(r => r.changed).length, 1); assert(paused.every(r => r.revision === 3));
  f.state.phase = 'paused';
  assert.equal((await run('resume')).revision, 4); assert.equal((await run('resume')).changed, false);
  const after = await db.getAll(...refs);
  after.forEach((r, n) => assert(r.updateTime.isEqual(before[n].updateTime)));
  const control = await db.doc(controlPath).get();
  assert.equal(control.get('mode'), 'active'); assert.equal(control.get('revision'), 4); assert.equal(control.get('retainedField'), 'unchanged');
});
test('a real pending publication or an unapproved seventh operation blocks pause with unchanged control', { skip: !enabled }, async () => {
  const before = await db.doc(controlPath).get();
  await db.doc(receiptPath(7)).set({ userId: 'fixture', action: 'updateBusinessLogo', keyVersion: 1,
    result: { status: 'pending' }, createdAt: Timestamp.fromMillis(7000), expiresAt: Timestamp.fromMillis(7000 + 7 * 86400000) });
  const run = () => transitionReconciledMode(db, f.proposal, f.original, f.state, f.second.objects, 'pause');
  await assert.rejects(run());
  await db.doc(receiptPath(7)).update({ result: receipt(7).result }); await assert.rejects(run());
  assert((await db.doc(controlPath).get()).updateTime.isEqual(before.updateTime));
});
test('an exception after transaction reads rolls back the control and never touches the selected avatar', { skip: !enabled }, async () => {
  const before = await db.doc(controlPath).get();
  const wrapped = { projectId: db.projectId, doc: p => db.doc(p), collection: p => db.collection(p),
    runTransaction: work => db.runTransaction(tx => work({ get: ref => tx.get(ref), update: () => { throw Error('forced-before-commit'); } })) };
  await assert.rejects(transitionReconciledMode(wrapped, f.proposal, f.original, f.state, f.second.objects, 'pause'), /forced-before-commit/);
  assert((await db.doc(controlPath).get()).updateTime.isEqual(before.updateTime));
  assert.equal((await db.doc('users/fixture').get()).get('avatarId'), 'owl');
});
