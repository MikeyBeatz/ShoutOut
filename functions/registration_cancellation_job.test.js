import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Timestamp } from 'firebase-admin/firestore';
import { registrationCancellationProof, registrationCancellationAt, sameRegistrationCancellation } from './registration_cancellation_proof.js';
import { validateRegistrationCancellationJob } from './registration_cancellation_job.js';
test('absence evidence is explicit and versioned, never inferred from null or a missing nickname', () => {
  const proof = { schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: 1000 };
  assert.equal(registrationCancellationProof(undefined), null);
  assert.deepEqual(registrationCancellationProof(proof), proof);
  assert.equal(sameRegistrationCancellation(undefined, proof), false);
  for (const bad of [null, {}, { ...proof, schemaVersion: 2 }, { ...proof, profileAbsent: false }, { ...proof, authCreatedAtMillis: -1 }, { ...proof, nickname: null }]) {
    assert.throws(() => registrationCancellationProof(bad), /invalid-registration-cancellation-proof/);
  }
});
test('v6 cancellation job cannot impersonate a legacy nickname job or extend its original retention', () => {
  const time = Timestamp.fromMillis(2000), identity = { userId: 'owner', requestCreateTime: time };
  const job = { schemaVersion: 6, userId: 'owner', requestCreateTime: time,
    registrationCancellation: { schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: 1000 },
    retainUntil: Timestamp.fromMillis(2000 + 60 * 86400000), retentionPurgeEnabled: true, phase: 'waiting-auth', attempts: 1,
    createdAt: time, updatedAt: time, registrationClosedAt: null, privateDeletedCount: 0, privatePreferencesDisabled: false,
    leaseToken: null, leaseUntil: null, nextAttemptAt: null };
  validateRegistrationCancellationJob(job, identity);
  for (const patch of [{ schemaVersion: 5 }, { registrationCancellation: undefined }, { reservationKey: null }, { retainUntil: Timestamp.fromMillis(1) },
    { attempts: 0 }, { registrationClosedAt: Timestamp.fromMillis(1000) }, { phase: 'registration-closed' }]) {
    assert.throws(() => validateRegistrationCancellationJob({ ...job, ...patch }, identity), /invalid-registration-cancellation/);
  }
});

test('known Business attachment is bound to both committed incarnations before the original request', () => {
  const plain = { schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: 1000 };
  const business = { ...plain, businessProfileCreateTime: Timestamp.fromMillis(2000), businessRoleCreateTime: Timestamp.fromMillis(2100) };
  assert.equal(sameRegistrationCancellation(business, { ...business }), true);
  assert.equal(sameRegistrationCancellation(business, plain), false);
  assert.equal(sameRegistrationCancellation(plain, business), false);
  registrationCancellationAt(business, Timestamp.fromMillis(3000));
  assert.throws(() => registrationCancellationAt(business, Timestamp.fromMillis(2050)), /origin-invalid/);
  assert.throws(() => registrationCancellationProof({ ...business, businessRoleCreateTime: undefined }), /invalid-registration/);
});
