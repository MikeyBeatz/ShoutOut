import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { runScheduledRetention, retentionLogSummary } from './receipt_cleanup_handler.js';
import { runBugReportCleanup } from './bug_report_cleanup.js';

const db = { projectId: 'shoutout-dev-46c81' };
const schedule = { moderationQueueEnabled: false, logoEnabled: false, geographyEnabled: false,
  runRetention: async () => ({ state: 'checked' }) };
const unexpected = () => assert.fail('inactive cleanup must not perform work');

test('scheduled cleanup defaults to the explicit DEV host only and can be stopped independently', async t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  const dev = { GCLOUD_PROJECT: db.projectId };
  for (const env of [{}, { GCLOUD_PROJECT: 'other' }, { ...dev, GOOGLE_CLOUD_PROJECT: 'other' },
    ...['FUNCTIONS_EMULATOR', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST',
      'FIREBASE_STORAGE_EMULATOR_HOST', 'STORAGE_EMULATOR_HOST'].map(key => ({ ...dev, [key]: 'localhost' }))]) {
    process.env = env;
    const result = await runScheduledRetention(db, { ...schedule, runBugReports: unexpected });
    assert.equal(result.bugReports, undefined);
  }
  const paused = { ...db, doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }) };
  for (const env of [dev, { GOOGLE_CLOUD_PROJECT: db.projectId }, { ...dev, GOOGLE_CLOUD_PROJECT: db.projectId }]) {
    process.env = env;
    const result = await runScheduledRetention(paused, { ...schedule,
      runBugReports: (database, options) => runBugReportCleanup(database, unexpected, options) });
    assert.deepEqual(result.bugReports, { status: 'paused', examined: 0 });
    const off = await runScheduledRetention(db, { ...schedule, bugReportsEnabled: false, runBugReports: unexpected });
    assert.equal(off.bugReports, undefined);
  }
});

test('parent stop and explicit project guard prevent any file access', async () => {
  for (const state of ['off', 'paused', 'interrupted']) {
    const result = await runScheduledRetention(db, { ...schedule, bugReportsEnabled: true,
      runRetention: async () => ({ state }), runBugReports: unexpected });
    assert.equal(result.bugReports, undefined);
  }
  await assert.rejects(runScheduledRetention(db, { bugReportsEnabled: 'true' }), /invalid/);
  assert.equal((await runBugReportCleanup(db, unexpected)).status, 'off');
  for (const projectId of ['shoutout-production-a1b34', 'foreign', undefined]) {
    await assert.rejects(runBugReportCleanup({ projectId }, unexpected, { enabled: true }), { code: 'failed-precondition' });
  }
});

test('unknown bucket, recoverable versions and retention lock prevent all deletion', async () => {
  const active = { ...db, doc: path => ({ get: async () => path === 'maintenanceState/retentionControl'
    ? { exists: true, updateTime: Timestamp.fromMillis(1), data: () => ({ v: 1, revision: 1, mode: 'active' }) }
    : { exists: false } }) };
  for (const policy of [null, { versioning: { enabled: true } }, { retentionPolicy: { retentionPeriod: '86400' } },
    { softDeletePolicy: { retentionDurationSeconds: '604800' } }]) {
    const bucket = () => ({ name: policy ? db.projectId + '.firebasestorage.app' : 'foreign.firebasestorage.app',
      getMetadata: policy ? async () => [policy] : unexpected, getFiles: unexpected, file: unexpected });
    await assert.rejects(runBugReportCleanup(active, bucket, { enabled: true }), { code: 'failed-precondition' });
  }
});

test('geography and report cleanup share the existing tail with the same admission reserve', async () => {
  for (const [before, spent, expected] of [[35000, 0, 0], [34999, 5000, 5000], [0, 10500, 0], [0, 1300, 8700]]) {
    let ms = 0, used = 0;
    const result = await runScheduledRetention(db, { ...schedule, monotonic: () => ms,
      runRetention: async () => { ms = before; return { state: 'checked' }; },
      geographyEnabled: true, bugReportsEnabled: true,
      runGeography: async (_, options) => {
        assert.equal(options.workMillis, 5000);
        ms += spent;
        return { status: 'checked' };
      },
      runBugReports: async (_, options) => {
        assert.equal(options.enabled, true);
        used = options.workMillis;
        return { status: 'checked' };
      },
    });
    assert.equal(used, expected);
    assert.equal(result.bugReports.status, expected > 0 ? 'checked' : 'deferred-budget');
  }
});

test('report errors interrupt maintenance without disclosing paths or cursors', async () => {
  const result = await runScheduledRetention(db, { ...schedule, bugReportsEnabled: true,
    runBugReports: async () => { throw Error('private-child-path'); } });
  assert.equal(result.state, 'interrupted');
  assert.equal(result.bugReports.needsContinuation, true);
  assert.equal(JSON.stringify(result).includes('private'), false);
  const summary = retentionLogSummary({ ...result, bugReports: { ...result.bugReports, status: 'private error',
    cursor: 'private', examined: 18, deleted: -1, filesDeleted: 'private' } });
  assert.equal(summary.bugReports.status, 'unknown');
  assert.equal(summary.bugReports.examined, 18);
  assert.equal(summary.bugReports.filesDeleted, 0);
  assert.equal(JSON.stringify(summary).includes('private'), false);
});
