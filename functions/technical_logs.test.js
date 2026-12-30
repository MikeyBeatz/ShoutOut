import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { Timestamp } from 'firebase-admin/firestore';
import { getTechnicalLogPageOperation as page } from './technical_logs.js';

const user = 'staff-test';
const key = Buffer.alloc(32, 15);
const clock = () => new Date('2026-12-30T12:00:00Z');
const request = {
  auth: { uid: user, token: { email_verified: true, email: 'synthetic@example.test' } },
  app: { appId: 'test-app' },
  data: { expectedUserId: user, requestId: 'a'.repeat(32) },
};
const noIO = { runTransaction() { assert.fail('Unexpected database access'); } };

test('technical logs require a verified account, App Check and the expected identity before IO', async () => {
  for (const extra of [{ auth: null }, { app: null }, { app: { appId: '' } }]) {
    await assert.rejects(page({ ...request, ...extra }, noIO, clock, key), { code: 'unauthenticated' });
  }
  const auth = { uid: user, token: { ...request.auth.token, email_verified: false } };
  await assert.rejects(page({ ...request, auth }, noIO, clock, key), { code: 'permission-denied' });
  for (const extra of [{ expectedUserId: 'other' }, { requestId: 'A'.repeat(32) }, { requestId: '0'.repeat(31) },
    { role: 'owner' }, { from: 0 }, { limit: 26 }, { fields: ['message'] },
    { cursor: null }, { cursor: {} }, { cursor: 'a'.repeat(2055) }, { cursor: '/'.repeat(64) }]) {
    await assert.rejects(page({ ...request, data: { ...request.data, ...extra } }, noIO, clock, key),
      { code: 'invalid-argument' });
  }
  for (const invalid of [undefined, 'a'.repeat(32), Buffer.alloc(31)]) {
    await assert.rejects(page(request, noIO, clock, invalid), { code: 'failed-precondition' });
  }
});

test('technical logs reject invalid clock and incomplete or mismatched role data before querying', async () => {
  const db = { doc: path => path, runTransaction: work => work(tx) };
  let role;
  const tx = {
    getAll: async (...paths) => paths.map(path => {
      const data = path.startsWith('accountRoles/') ? role : path.startsWith('users/') ? {} : undefined;
      return { exists: !!data, get: k => data?.[k], data: () => data, createTime: Timestamp.fromDate(clock()),
        updateTime: Timestamp.fromDate(clock()) };
    }),
  };
  await assert.rejects(page(request, db, () => new Date(NaN), key), { code: 'failed-precondition' });
  for (role of [undefined, {}, { level: 5 }, { role: 'owner' }, { level: 5, role: 'owner' },
    { level: 6, role: 'administrator' }, { level: 7, role: 'owner' }, { level: '5', role: 'administrator' },
    { level: 6, role: 'owner', accountStatus: 'deleted' }]) {
    await assert.rejects(page(request, db, clock, key), { code: 'permission-denied' });
  }
});
