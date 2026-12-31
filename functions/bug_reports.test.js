import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { getBugReports } from './content.js';
import { bugReportExpiryMs, bugReportPath, bugReportRetentionMs as period } from './bug_report_policy.js';
import { bugReportHostEnabled, serveBugReports } from './bug_report_host.js';
import { getBugReportsOperation } from './bug_reports.js';

const request = {
  auth: { uid: 'uid', token: { email_verified: true, email: 'user@example.test' } },
  app: { appId: 'fixture' }, data: { expectedUserId: 'uid' },
};
const dev = 'shoutout-dev-46c81';
const disabled = e => e.code === 'failed-precondition';
const unexpected = () => assert.fail('Unexpected access');

test('reader is opt-in only, targeting a single DEV environment before database or bucket access', async () => {
  assert.equal(getBugReports.__endpoint.timeoutSeconds, 15);
  assert.equal(getBugReports.__endpoint.maxInstances, 1);
  assert.equal(getBugReports.__endpoint.concurrency, 1);
  assert.equal(bugReportHostEnabled({ GCLOUD_PROJECT: dev }), false);
  assert.equal(bugReportHostEnabled({ GOOGLE_CLOUD_PROJECT: dev }, true), true);
  for (const env of [{}, { GCLOUD_PROJECT: 'other' }, { GCLOUD_PROJECT: dev, GOOGLE_CLOUD_PROJECT: 'other' },
    ...['FUNCTIONS_EMULATOR', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST',
      'FIREBASE_STORAGE_EMULATOR_HOST', 'STORAGE_EMULATOR_HOST'].map(key => ({ GCLOUD_PROJECT: dev, [key]: 'localhost' }))]) {
    assert.equal(bugReportHostEnabled(env, true), false);
  }
  await assert.rejects(getBugReports.run({ ...request, data: { enabled: true } }), disabled);
  await assert.rejects(serveBugReports(request, { enabled: false, database: unexpected, bucket: unexpected }), disabled);
  await assert.rejects(serveBugReports(request, {
    enabled: true, database: () => ({ projectId: 'other', runTransaction: unexpected }), bucket: unexpected,
  }), disabled);
  for (const field of ['app', 'auth']) {
    await assert.rejects(serveBugReports({ ...request, [field]: null },
      { enabled: true, database: unexpected, bucket: unexpected }), e => e.code === 'unauthenticated');
  }
});

test('unknown payload fields, raw paths, invalid cursors and mismatched account do not start a read', async () => {
  const cursor = { createdAtSeconds: 100, createdAtNanoseconds: 0, id: 'key' };
  for (const data of [{ expectedUserId: 'other' }, { path: 'image' }, { screenshotId: '../report' },
    { screenshotId: 'a', cursor }, { screenshotId: null }, { cursor: null }, { cursor: { ...cursor, extra: true } },
    { cursor: { ...cursor, id: 'x/y' } }, { cursor: { ...cursor, createdAtSeconds: 0.1 } },
    { cursor: { ...cursor, createdAtNanoseconds: 1e9 } }]) {
    await assert.rejects(getBugReportsOperation({ ...request, data: { ...request.data, ...data } },
      { runTransaction: unexpected }, { storage: unexpected }), e => e.code === 'invalid-argument');
  }
});

test('clock skew cannot extend the retention window, invalid timestamps and cross-path IDs are rejected', () => {
  const created = Date.now() - period;
  for (const offset of [-86400000, 0, 86400000]) {
    assert.equal(bugReportExpiryMs({ createdAt: Timestamp.fromMillis(created),
      expiresAt: new Date(created + period + offset) }), created + period + Math.min(offset, 0));
  }
  for (const value of [null, 1, 'invalid', new Date(NaN), {}, { toMillis: 'old' }]) {
    assert.equal(bugReportExpiryMs({ createdAt: value, expiresAt: new Date() }), null);
    assert.equal(bugReportExpiryMs({ createdAt: new Date(), expiresAt: value }), null);
  }
  assert.equal(bugReportPath('../uid', 'report'), null);
  assert.equal(bugReportPath('uid', 'unrelated/file'), null);
});
