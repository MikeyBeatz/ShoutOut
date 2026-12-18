import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeNickname, nicknameNormalizationVersion, validateNicknameRequest } from './nickname.js';
import { nicknameDeploymentProfile, nicknameConfiguration, setNickname, handleNickname } from './nickname_host.js';
import { receiptMayBePurged } from './cleanup_operation_receipts.js';
import { Timestamp } from 'firebase-admin/firestore';
import { secureCallableOptions } from './callable_security.js';
import { validNicknameReservationKey, validStoredNicknameIdentity } from './nickname_normalization.js';
import { setNicknameOperation } from './nickname.js';
const fixture = JSON.parse(readFileSync(new URL('../test/fixtures/nickname_unicode.json', import.meta.url)));

test('cancellation mode rejects caller profile, ownership and legacy-key fields before database or Auth access', async () => {
  const valid = { mode: 'cancel-registration', expectedUserId: 'owner', expectedAuthCreatedAtMillis: 1000,
    idempotencyKey: 'op1_1800000000_' + 'b'.repeat(32) };
  const db = new Proxy({}, { get: () => { throw Error('unexpected-database'); } });
  for (const patch of [{ nickname: 'Reader' }, { initialProfile: {} }, { expectedUserId: 'foreign/user' },
    { expectedAuthCreatedAtMillis: '1000' }, { idempotencyKey: 'legacy' }]) {
    await assert.rejects(setNicknameOperation({ data: { ...valid, ...patch } }, db), e => e.code === 'invalid-argument');
  }
});
test('one pinned Unicode contract includes all ten language samples, contextual casing and supplementary letters', () => {
  assert.equal(fixture.version, nicknameNormalizationVersion);
  for (const [name, key] of fixture.cases) assert.equal(normalizeNickname(name), key);
  for (const name of ['', 'ab', 'a'.repeat(25), 'has space', '-bad', 'bad_', 'two__parts', 'E\u0301toile', 'emoji😀', 'Reader\n', 'Reader\u2028', null, 42]) {
    assert.throws(() => normalizeNickname(name), e => e.code === 'invalid-argument');
  }
});
test('request schema excludes caller keys, timestamps, role, consent and unknown profile data', () => {
  const body = { expectedUserId: 'owner', idempotencyKey: 'op1_1800000000_' + 'a'.repeat(32), mode: 'create', nickname: 'Reader',
    initialProfile: { language: 'cs', avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' } };
  assert.equal(validateNicknameRequest(body).nicknameLower, 'reader');
  for (const patch of [{ nicknameLower: 'forged' }, { createdAt: 0 }, { publicRole: 'owner' }, { termsAccepted: true },
    { initialProfile: { ...body.initialProfile, extra: true } }, { initialProfile: { ...body.initialProfile, language: 'XX' } },
    { initialProfile: { ...body.initialProfile, avatarId: 42 } }, { mode: 'future' }]) {
    assert.throws(() => validateNicknameRequest({ ...body, ...patch }), e => e.code === 'invalid-argument');
  }
  const parsed = validateNicknameRequest(body); body.initialProfile.language = 'eo';
  assert.equal(parsed.initialProfile.language, 'cs');
});
test('retained Unicode keys require their explicit version and legacy validation stays strict', () => {
  const nickname = 'İ'.repeat(24), key = normalizeNickname(nickname);
  assert.equal(validNicknameReservationKey(key), false);
  assert.equal(validNicknameReservationKey(key, nicknameNormalizationVersion), true);
  assert.equal(validNicknameReservationKey(key, 'unknown'), false);
  assert.equal(validStoredNicknameIdentity({ nickname, nicknameLower: key, nicknameNormalizationVersion }), true);
  assert.equal(validStoredNicknameIdentity({ nickname: 'Reader', nicknameLower: 'different', nicknameNormalizationVersion }), false);
  for (const bad of ['../../foreign', 'read\ner', 'a'.repeat(97)]) assert.equal(validNicknameReservationKey(bad, nicknameNormalizationVersion), false);
});
test('isolated wrapper stays off, preserves App Check/resource profile, and fails closed outside explicit DEV', async () => {
  assert.equal(nicknameConfiguration.enabled, false);
  assert.equal(nicknameDeploymentProfile({}).enabled, false);
  for (const phase of ['compatibility', 'active', 'rollback']) {
    assert.equal(nicknameDeploymentProfile({ GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_NICKNAME_PHASE: phase }).enabled, true);
    for (const extra of [{ GCLOUD_PROJECT: 'production' }, { FIRESTORE_EMULATOR_HOST: 'localhost:8080' }, { FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' }])
      assert.equal(nicknameDeploymentProfile({ GCLOUD_PROJECT: 'shoutout-dev-46c81', SHOUTOUT_NICKNAME_PHASE: phase, ...extra }).enabled, false);
  }
  assert.throws(() => nicknameDeploymentProfile({ SHOUTOUT_NICKNAME_PHASE: 'typo' }));
  assert.throws(() => nicknameDeploymentProfile({ GCLOUD_PROJECT: 'first', GOOGLE_CLOUD_PROJECT: 'second' }));
  assert.equal(secureCallableOptions.enforceAppCheck, true);
  assert.deepEqual(setNickname.__endpoint.region, ['europe-west3']);
  assert.equal(setNickname.__endpoint.maxInstances, 1);
  assert.equal(setNickname.__endpoint.concurrency, 1);
  assert.equal(setNickname.__endpoint.availableMemoryMb, 256);
  assert.equal(setNickname.__endpoint.timeoutSeconds, 15);
  await assert.rejects(setNickname.run({}), e => e.code === 'failed-precondition' && e.message === 'nickname-authority-disabled');
  await assert.rejects(handleNickname({}, { configuration: { enabled: true }, database: { projectId: 'foreign-project' } }),
    e => e.code === 'failed-precondition' && e.message === 'nickname-database-project-mismatch');
  const createdAt = Timestamp.fromMillis(1800000000000);
  assert.equal(receiptMayBePurged({ userId: 'owner', action: 'setNickname', keyVersion: 1, createdAt,
    expiresAt: Timestamp.fromMillis(createdAt.toMillis() + 7 * 86400000) }, Timestamp.fromMillis(createdAt.toMillis() + 7 * 86400000)), true);
});
