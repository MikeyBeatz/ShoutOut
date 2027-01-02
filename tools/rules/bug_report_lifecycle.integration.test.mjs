import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { legalAcceptanceId } from '../../functions/callable_security.js';
import { bugReportExpiryMs, bugReportPath } from '../../functions/bug_report_policy.js';
import { getBugReportsOperation } from '../../functions/bug_reports.js';
import { runBugReportCleanup } from '../../functions/bug_report_cleanup.js';
import { measureBugReportLifecycle } from '../bug_report_lifecycle.mjs';

const sdk = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = sdk('firebase-admin/app');
const { getFirestore, Timestamp } = sdk('firebase-admin/firestore');
const { getStorage } = sdk('firebase-admin/storage');
const projectId = 'shoutout-rules-test';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function generation(file) {
  try { return (await file.getMetadata())[0].generation; }
  catch (error) { if (error.code === 404) return null; throw error; }
}

test('one support report: hide before maintenance, resume after budget, verify deletion intervals', async t => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1:9199');
  const writer = 'support-' + randomUUID();
  const app = initializeApp({ projectId, storageBucket: projectId + '.firebasestorage.app' }, writer);
  const db = getFirestore(app, writer), bucket = getStorage(app).bucket();
  const report = db.doc('bugReports/one'), control = db.doc('maintenanceState/retentionControl');
  const checkpoint = db.doc('maintenanceState/bugReportCleanup');
  const attachment = bugReportPath(writer, report.id), orphan = bugReportPath(writer, 'orphan');
  const documents = [report, control, checkpoint], uploaded = new Map();
  t.after(async () => {
    try {
      for (const [name, original] of uploaded) {
        await bucket.file(name).delete({ ifGenerationMatch: original, ignoreNotFound: true });
      }
      const cleanup = db.batch();
      for (const doc of documents) cleanup.delete(doc);
      await cleanup.commit();
    } finally { await db.terminate(); await deleteApp(app); }
  });
  const start = Date.now() - 1000;
  const row = {
    userId: writer, description: 'Synthetic local report', status: 'open',
    createdAt: Timestamp.fromMillis(start), expiresAt: Timestamp.fromMillis(start + 5 * 60000),
    screenshotPath: attachment, screenshotContentType: 'image/png', screenshotSize: png.length,
  };
  const expiresAtMs = bugReportExpiryMs(row);
  const batch = db.batch().create(report, row).create(control, { v: 1, revision: 1, mode: 'active' });
  for (const [role, level] of [['moderator', 3], ['administrator', 5]]) {
    const user = db.doc('users/' + role), legal = user.collection('legal').doc(legalAcceptanceId);
    const assignment = db.doc('accountRoles/' + role);
    documents.push(user, legal, assignment);
    batch.create(user, { nickname: role }).create(legal, {}).create(assignment, { role, level });
  }
  await batch.commit();
  for (const name of [attachment, orphan]) {
    const file = bucket.file(name);
    await file.save(png, { resumable: false, metadata: { contentType: 'image/png', cacheControl: 'private, no-store' } });
    uploaded.set(name, await generation(file));
  }
  const orphanCreatedAtMs = Date.parse((await bucket.file(orphan).getMetadata())[0].timeCreated);
  let atMs = expiresAtMs - 1;
  const read = (uid, data = {}) => getBugReportsOperation({
    auth: { uid, token: { email_verified: true, email: 'local@example.test' } },
    app: { appId: 'local' }, data: { expectedUserId: uid, ...data },
  }, db, { clock: () => atMs, storage: () => bucket });
  const image = uid => read(uid, { screenshotId: report.id });
  const observations = [];
  async function observe(extra) {
    const doc = await report.get();
    observations.push({
      atMs, report: doc.exists ? [doc.updateTime.seconds, doc.updateTime.nanoseconds].join(':') : null,
      attachment: await generation(bucket.file(attachment)), orphan: await generation(bucket.file(orphan)),
      ...extra,
    });
    return measureBugReportLifecycle({ expiresAtMs, orphanCreatedAtMs, observations });
  }
  const list = await read('moderator');
  assert.equal(list.serverTimeMs, atMs);
  assert.deepEqual(list.reports, [{ id: report.id, userId: writer, description: row.description,
    createdAtMs: start, expiresAtMs, hasScreenshot: true }]);
  await assert.rejects(image('moderator'), { code: 'permission-denied' });
  assert.equal((await image('administrator')).imageBase64, png.toString('base64'));
  await observe({ access: 'visible' });

  atMs = expiresAtMs;
  for (const role of ['moderator', 'administrator']) assert.deepEqual((await read(role)).reports, []);
  await assert.rejects(image('administrator'), { code: 'not-found' });
  await observe({ access: 'hidden' });

  // Only bucket policy and clocks are simulated. Bound the Storage scan to
  // this unique fixture, even if a different test left another file behind.
  let elapsed = 0;
  const storage = () => ({
    name: bucket.name, getMetadata: async () => [{}],
    getFiles: opts => bucket.getFiles({ ...opts, prefix: 'bugReports/' + writer + '/' }),
    file(path) {
      assert.ok(uploaded.has(path));
      const file = bucket.file(path);
      return {
        getMetadata: () => file.getMetadata(),
        async delete(options) {
          await file.delete(options);
          // Exhaust this turn after one actual deletion, before the next phase.
          if (path === attachment) elapsed = 10000;
        },
      };
    },
  });
  async function sweep(delayMs, interrupt = false) {
    atMs = expiresAtMs + delayMs;
    elapsed = 0;
    const result = await runBugReportCleanup(db, storage, {
      enabled: true, clock: () => new Date(atMs),
      monotonic: () => elapsed,
    });
    assert.equal(result.status, interrupt ? 'deferred-budget' : 'checked');
    return observe({ sweep: result });
  }
  const stopped = await sweep(12000, true);
  assert.equal(stopped.status, 'pending');
  assert.equal(stopped.orphanAfterUpload, null);
  assert.equal((await checkpoint.get()).exists, true);
  assert.equal((await sweep(72000)).status, 'pending');
  assert.equal((await checkpoint.get()).exists, false);
  const final = await sweep(132000);
  const initialAge = expiresAtMs - orphanCreatedAtMs;
  assert.deepEqual(final, {
    status: 'verified', accessLossObservedAfterMs: 0,
    reportAfterExpiry: { afterMs: 0, byMs: 12000 },
    attachmentAfterExpiry: { afterMs: 0, byMs: 12000 },
    orphanAfterUpload: { afterMs: initialAge + 12000, byMs: initialAge + 72000 },
  });
});
