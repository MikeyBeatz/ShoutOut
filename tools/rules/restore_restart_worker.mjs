// Only invoked by restore_restart.integration.test.mjs. Never use an existing
// project or an external backup, even when running this file directly.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDocFromServer } from 'firebase/firestore';
import { getMetadata, ref } from 'firebase/storage';
import { legalAcceptanceId } from '../../functions/callable_security.js';
import { bugReportPath, bugReportRetentionMs } from '../../functions/bug_report_policy.js';
import { getBugReportsOperation } from '../../functions/bug_reports.js';
import { digest, replayDecisions } from './restore_erasure_journal.mjs';

const { RESTORE_PROJECT: projectId, RESTORE_PHASE: phase } = process.env;
assert.match(projectId, /^demo-restore-[a-f0-9]{12}$/);
assert(['seed', 'restore'].includes(phase));
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIREBASE_EMULATOR_HUB, '127.0.0.1:14402');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18082');
assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1:19193');
assert.equal(process.env.STORAGE_EMULATOR_HOST, 'http://127.0.0.1:19193');
assert(!process.env.GOOGLE_APPLICATION_CREDENTIALS);
const sdk = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = sdk('firebase-admin/app');
const { getFirestore, Timestamp } = sdk('firebase-admin/firestore');
const { getStorage } = sdk('firebase-admin/storage');
const app = initializeApp({ projectId, storageBucket: projectId + '.firebasestorage.app' });
const db = getFirestore(app), bucket = getStorage(app).bucket();
const profiles = ['erased', 'restricted', 'corrected', 'active', 'staff'];
const reports = [['first', 'erased'], ['second', 'erased'], ['keep', 'active']];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const role = db.doc('accountRoles/staff');
const staffRead = (data = {}) => getBugReportsOperation({
  auth: { uid: 'staff', token: { email_verified: true, email: 'local@example.test' } },
  app: { appId: 'local' }, data: { expectedUserId: 'staff', ...data },
}, db, { storage: () => bucket });

async function seed() {
  const start = Date.now() - 1000;
  const batch = db.batch();
  profiles.forEach((uid, index) => {
    batch.create(db.doc('users/' + uid), { nickname: 'Old' + index, incarnation: index + 1 });
    batch.create(db.doc('publicProfiles/' + uid), { userId: uid, nickname: 'Old' + index });
  });
  batch.create(db.doc('users/staff/legal/' + legalAcceptanceId), { accepted: true });
  batch.create(db.doc('users/active/legal/' + legalAcceptanceId), { accepted: true });
  batch.create(role, { role: 'administrator', level: 5 });
  batch.create(db.doc('restoreDrills/source'), { projectId, sequence: 10 });
  for (const [id, userId] of reports) {
    const screenshotPath = bugReportPath(userId, id);
    batch.create(db.doc('bugReports/' + id), {
      userId, description: 'Synthetic ' + id, status: 'open', createdAt: Timestamp.fromMillis(start),
      expiresAt: Timestamp.fromMillis(start + bugReportRetentionMs), screenshotPath,
      screenshotContentType: 'image/png', screenshotSize: png.length,
    });
    await bucket.file(screenshotPath).save(png, {
      resumable: false, metadata: { contentType: 'image/png', cacheControl: 'private, no-store' },
    });
  }
  await batch.commit();
  assert.equal((await staffRead({ screenshotId: 'keep' })).imageBase64, png.toString('base64'));
}

const pair = uid => [db.doc('users/' + uid), db.doc('publicProfiles/' + uid)];
const records = reports.map(([id, uid]) => ({
  doc: db.doc('bugReports/' + id), file: bucket.file(bugReportPath(uid, id)), uid,
}));

async function attachment(file) {
  const [meta] = await file.getMetadata();
  assert.equal(meta.contentType, 'image/png');
  assert.match(meta.generation, /^[1-9][0-9]*$/);
  const [bytes] = await bucket.file(file.name, { generation: meta.generation }).download();
  assert.deepEqual(bytes, png);
  return meta.generation;
}

async function restore(env) {
  const manifest = JSON.parse(process.env.RESTORE_MANIFEST);
  assert.equal(manifest.project, projectId);
  const source = (await db.doc('restoreDrills/source').get()).data();
  assert.deepEqual(source, { projectId, sequence: 10 });
  const assignment = await role.get();
  assert.deepEqual(assignment.data(), { role: 'administrator', level: 5 });
  const original = await db.getAll(...profiles.flatMap(pair), ...records.map(r => r.doc));
  const accounts = profiles.map((uid, index) => {
    const user = original[index * 2], visible = original[index * 2 + 1];
    assert.deepEqual(user.data(), { nickname: 'Old' + index, incarnation: index + 1 });
    assert.deepEqual(visible.data(), { userId: uid, nickname: user.get('nickname') });
    return { uid, ...user.data(), role: uid === 'staff' ? assignment.get('role') : null };
  });
  for (const [i, record] of records.entries()) {
    const entry = original[2 * profiles.length + i];
    assert.equal(entry.get('userId'), record.uid);
    assert.equal(entry.get('screenshotPath'), record.file.name);
    assert(entry.get('createdAt') instanceof Timestamp);
    assert.equal(entry.get('expiresAt').toMillis() - entry.get('createdAt').toMillis(), bugReportRetentionMs);
    record.generation = await attachment(record.file);
  }
  const control = records[2];
  const context = env.authenticatedContext('active', { email_verified: true, email: 'local@example.invalid' });
  const client = context.firestore();
  const viewer = uid => getDocFromServer(doc(client, 'publicProfiles', uid));
  const image = ref(context.storage('gs://' + bucket.name), control.file.name);
  async function quarantined() {
    await assertFails(viewer('active'));
    await assert.rejects(getMetadata(image), { code: 'storage/unauthorized' });
  }
  await quarantined();
  const receipt = db.doc('restoreDrills/receipt'), held = db.doc('restoreDrills/restricted');
  const decisions = readFileSync('decisions.json', 'utf8');
  async function reconcile(journal, stop = false) {
    const allowed = replayDecisions({ profiles: accounts, sequence: source.sequence }, journal, manifest);
    const erased = new Set(JSON.parse(journal).filter(e => e.kind === 'erase').map(e => e.uid));
    const removed = records.filter(record => erased.has(record.uid));
    assert.equal(removed.length, 2);
    const prior = await receipt.get();
    if (prior.exists) {
      assert.deepEqual(prior.data(), manifest, 'different restore');
      return verify();
    }
    // File deletion is outside the database transaction. Never publish while
    // files remain, and never delete a replaced generation while resuming.
    for (const { file, generation } of removed) {
      if ((await file.exists())[0]) {
        assert.equal(await attachment(file), generation);
        await file.delete({ ifGenerationMatch: generation });
      }
      assert.equal((await file.exists())[0], false);
      if (stop) throw Error('interrupted after file removal');
    }
    const batch = db.batch();
    for (const { uid, nickname } of accounts) {
      const [user, visible] = pair(uid);
      const after = allowed.get(uid);
      if (!after) {
        if (!erased.has(uid)) batch.create(held, { uid, nickname });
        batch.delete(user).delete(visible);
      } else if (after.nickname !== nickname) {
        batch.update(user, { nickname: after.nickname }).update(visible, { nickname: after.nickname });
      }
    }
    assert.equal(allowed.get('staff').role, 'moderator');
    batch.update(role, { role: 'moderator', level: 3 });
    for (const record of removed) batch.delete(record.doc);
    await batch.create(receipt, manifest).commit();
    return verify();
  }
  async function verify() {
    const current = await db.getAll(...original.map(d => d.ref), role, receipt, held);
    const byPath = new Map(current.map(d => [d.ref.path, d]));
    const at = path => byPath.get(path).data();
    assert.equal(at('users/erased'), undefined);
    assert.equal(at('publicProfiles/erased'), undefined);
    assert.equal(at('publicProfiles/restricted'), undefined);
    assert.equal(at('users/restricted'), undefined);
    assert.deepEqual(at(held.path), { uid: 'restricted', nickname: 'Old1' });
    assert.equal(at('users/corrected').nickname, 'Corrected');
    assert.deepEqual(at('publicProfiles/corrected'), { userId: 'corrected', nickname: 'Corrected' });
    assert.deepEqual(at(role.path), { role: 'moderator', level: 3 });
    assert.deepEqual(at(receipt.path), manifest);
    for (const { file, doc } of records.slice(0, 2)) {
      assert.equal(at(doc.path), undefined);
      assert.equal((await file.exists())[0], false);
    }
    for (const originalDoc of original.filter(d => d.id === 'active' || d.id === 'keep')) {
      const preserved = byPath.get(originalDoc.ref.path);
      assert.deepEqual(preserved.data(), originalDoc.data());
      assert(preserved.updateTime.isEqual(originalDoc.updateTime));
    }
    assert.equal(await attachment(control.file), control.generation);
    return current.map(d => d.updateTime);
  }

  const events = JSON.parse(decisions);
  await assert.rejects(reconcile(undefined), /incomplete decisions/);
  await assert.rejects(reconcile(JSON.stringify(events.slice(0, -1))), /incomplete decisions/);
  await assert.rejects(reconcile(decisions.replace('Corrected', 'Altered')), /incomplete decisions/);
  assert.equal(await attachment(records[0].file), records[0].generation);
  await assert.rejects(reconcile(decisions, true), /interrupted after file removal/);
  assert.equal((await records[0].file.exists())[0], false);
  assert.equal(await attachment(records[1].file), records[1].generation);
  assert.equal((await receipt.get()).exists, false);
  assert.equal((await db.doc('publicProfiles/erased').get()).exists, true);
  await quarantined();
  const revisions = await reconcile(decisions);
  assert.deepEqual(await reconcile(decisions), revisions);
  await quarantined();

  // Only release the synthetic target to test users after reconciliation.
  // The actual server operation must enforce the new role even for an
  // attachment the old administrator could download before the export.
  const list = await staffRead();
  assert.deepEqual(list.reports.map(r => r.id), ['keep']);
  await assert.rejects(staffRead({ screenshotId: 'keep' }), { code: 'permission-denied' });
  const released = await initializeTestEnvironment({ projectId,
    firestore: { host: '127.0.0.1', port: 18082,
      rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
    storage: { host: '127.0.0.1', port: 19193,
      rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8') },
  });
  try {
    assert.equal((await viewer('erased')).exists(), false);
    assert.equal((await viewer('restricted')).exists(), false);
    assert.equal((await viewer('corrected')).data().nickname, 'Corrected');
    assert.equal((await viewer('active')).data().nickname, 'Old3');
    await assertFails(getDocFromServer(doc(client, receipt.path)));
    await assertFails(getDocFromServer(doc(client, held.path)));
    assert.equal((await getMetadata(image)).generation, control.generation);
    const staff = env.authenticatedContext('staff', { email_verified: true, email: 'staff@example.invalid' });
    const hidden = ref(staff.storage('gs://' + bucket.name), control.file.name);
    await assert.rejects(getMetadata(hidden), { code: 'storage/unauthorized' });
  } finally { await released.cleanup(); }
}

try {
  if (phase === 'seed') await seed();
  else {
    const env = await initializeTestEnvironment({ projectId,
      firestore: { host: '127.0.0.1', port: 18082 }, storage: { host: '127.0.0.1', port: 19193 },
    });
    try { await restore(env); }
    finally { await env.cleanup(); }
  }
  console.log('RESTORE_OK ' + phase);
} finally {
  await db.terminate();
  await deleteApp(app);
}
