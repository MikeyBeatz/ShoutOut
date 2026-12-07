import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessIdentityDeploymentProfile as profile } from './business_identity_runtime.js';
import { validateBusinessIdentityCorrection as validate, correctBusinessIdentityOperation, businessIdentityCorrectionsEnabled } from './business_identity_correction.js';
import { receiptMayBePurged } from './cleanup_operation_receipts.js';
import { Timestamp } from 'firebase-admin/firestore';
import { operationRetryWindowMillis } from './operation_retention.js';
test('correction and adoption receipts retain exactly the existing seven days', () => {
  const createdAt = Timestamp.fromMillis(1000), expiresAt = Timestamp.fromMillis(1000 + operationRetryWindowMillis);
  for (const action of ['correctBusinessIdentity', 'adoptBusinessIdentity']) {
    const receipt = { action, userId: 'admin', createdAt, keyVersion: 1, expiresAt };
    assert.equal(receiptMayBePurged(receipt, Timestamp.fromMillis(expiresAt.toMillis() - 1)), false);
    assert.equal(receiptMayBePurged(receipt, expiresAt), true);
  }
});
test('identity runtime defaults off, is DEV-only and rollback retains claims/cleanup while disabling new corrections', () => {
  assert.equal(businessIdentityCorrectionsEnabled, false);
  for (const phase of ['off', 'paused', 'active', 'rollback']) {
    const v = profile({ GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_BUSINESS_IDENTITY_PHASE: phase, SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST: 'a'.repeat(64) });
    assert.equal(v.enabled, ['active', 'rollback'].includes(phase)); assert.equal(v.correctionsEnabled, phase === 'active');
    assert.equal(v.cleanupEnabled, phase !== 'off'); assert.equal(v.paused, phase === 'paused');
    assert.equal(v.acceptCorrectionReplay, phase !== 'off');
    for (const project of ['shoutout-production-a1b34', 'other', undefined]) assert.equal(profile({ GCLOUD_PROJECT: project, SHOUTOUT_BUSINESS_IDENTITY_PHASE: phase }).enabled, false);
  }
  assert.equal(profile({}).enabled, false);
  assert.equal(profile({ GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_BUSINESS_IDENTITY_PHASE: 'active', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }).enabled, false);
  assert.throws(() => profile({ SHOUTOUT_BUSINESS_IDENTITY_PHASE: 'true' }));
  assert.throws(() => profile({ GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_BUSINESS_IDENTITY_PHASE: 'active' }), /digest-required/);
  assert.throws(() => profile({ GCLOUD_PROJECT: 'one', GOOGLE_CLOUD_PROJECT: 'two' }));
});
test('correction validates exact incarnation/revision, canonical identity and mandatory reason', async () => {
  const value = { expectedUserId: 'admin', businessId: 'business', expectedRevision: 0, expectedOrigin: [1000, 0, 900, 0, 800, 0],
    officialName: ' Corrected Company ', countryCode: ' cz ', registrationNumber: '00 ab-12', note: ' Proven correction ', idempotencyKey: 'fixture' };
  assert.equal(validate(value).registrationNumber, '00AB-12'); assert.equal(validate(value).officialName, 'Corrected Company');
  for (const patch of [{ note: '' }, { expectedRevision: -1 }, { expectedOrigin: [1000, 1e9, 900, 0, 800, 0] },
    { expectedOrigin: [] }, { expectedUserId: 'business' }, { officialName: 'a' }, { role: 'owner' }]) assert.throws(() => validate({ ...value, ...patch }));
  await assert.rejects(correctBusinessIdentityOperation({}, null, null), e => e.message === 'business-identity-corrections-disabled');
});
