import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { normalizeBusinessIdentity as normalize, businessIdentityKey as key, auditBusinessIdentities, businessIdentityEnabled } from './business_identity.js';
import { businessIdentityClaimMatches } from './business_identity.js';
import { businessIdentityProfileOriginMatches } from './business_identity_origin.js';

test('only typed private DEV adoption can prove a reverse-order seed and it remains tied to the exact profile incarnation', () => {
  const project = 'shoutout-dev-46c81', profileAt = Timestamp.fromMillis(1000), applicationAt = Timestamp.fromMillis(2000), adoptedAt = Timestamp.fromMillis(3000);
  const binding = { schemaVersion: 1, key: key(project, 'CZ', '123'), applicationCreateTime: applicationAt, authCreatedAt: Timestamp.fromMillis(0) };
  const adoption = { schemaVersion: 1, projectId: project, kind: 'integration-seed', profileCreateTime: profileAt, adoptedAt,
    planDigest: 'a'.repeat(64), operationId: 'b'.repeat(64), evidenceHash: 'c'.repeat(64), originalIdentityHash: 'd'.repeat(64), baseIdentityHash: 'e'.repeat(64) };
  const claim = { schemaVersion: 2, userId: 'owner', applicationCreateTime: applicationAt, authCreatedAt: binding.authCreatedAt, createdAt: adoptedAt, adoption };
  assert(businessIdentityClaimMatches(claim, binding, 'owner')); assert(businessIdentityProfileOriginMatches(claim, binding, profileAt, project));
  for (const [at, target] of [[Timestamp.fromMillis(1001), project], [profileAt, 'foreign']]) assert.equal(businessIdentityProfileOriginMatches(claim, binding, at, target), false);
  assert.equal(businessIdentityProfileOriginMatches({ ...claim, adoption: { ...adoption, kind: 'manual-approved' } }, binding, profileAt, project), false);
  const plain = { ...claim, schemaVersion: 1 }; delete plain.adoption;
  assert(businessIdentityClaimMatches(plain, binding, 'owner')); assert.equal(businessIdentityProfileOriginMatches(plain, binding, profileAt, project), false);
  for (const patch of [{ schemaVersion: 1 }, { adoption: { ...adoption, extra: true } }, { adoption: { ...adoption, adoptedAt: profileAt } }])
    assert.equal(businessIdentityClaimMatches({ ...claim, ...patch }, binding, 'owner'), false);
});
test('identity normalization matches registration whitespace/case, keeps zeros/punctuation and namespaces the project/country', () => {
  assert.equal(businessIdentityEnabled, false);
  assert.deepEqual(normalize(' cz ', ' 00 ab-12\t\n'), { countryCode: 'CZ', registrationNumber: '00AB-12' });
  assert.equal(key('test', 'CZ', ' 00 ab-12 '), key('test', 'cz', '00AB-12'));
  for (const [project, country, number] of [['other', 'CZ', '00AB-12'], ['test', 'SK', '00AB-12'], ['test', 'CZ', 'AB-12'], ['test', 'CZ', '00AB12']]) assert.notEqual(key(project, country, number), key('test', 'CZ', '00AB-12'));
  for (const [country, number] of [['CZ', ' \t '], ['C1', '123'], ['CZ', 123], ['CZ', 'x'.repeat(41)]]) assert.throws(() => normalize(country, number));
});
test('audit requires explicit completion and matching private claim proof; duplicate pages and mixed projects fail closed', () => {
  const at = Timestamp.fromMillis(1000), binding = { schemaVersion: 1, key: key('test', 'CZ', '123'), applicationCreateTime: at, authCreatedAt: at };
  const row = { userId: 'owner', profile: { status: 'active', countryCode: 'CZ', registrationNumber: '123', identityBinding: binding },
    profileCreateTime: at, applicationCreateTime: at, authCreatedAt: at,
    claim: { schemaVersion: 1, userId: 'owner', applicationCreateTime: at, authCreatedAt: at, createdAt: at } };
  const page = auditBusinessIdentities('test', [row]); assert.equal(page.ready, false);
  assert.equal(auditBusinessIdentities('test', [], { previous: page, complete: true }).ready, true);
  assert.throws(() => auditBusinessIdentities('test', [row], { previous: page }), /duplicate-source/);
  assert.throws(() => auditBusinessIdentities('other', [], { previous: page }), /state-invalid/);
  assert.equal(auditBusinessIdentities('test', [{ ...row, claim: null }], { complete: true }).ready, false);
  assert.equal(auditBusinessIdentities('test', [{ ...row, claim: { ...row.claim, userId: 'other' } }], { complete: true }).ready, false);
});
test('synthetic audit never assigns a claim and flags collisions, missing provenance and adoption', () => {
  const at = Timestamp.fromMillis(1000), row = { userId: 'old', profile: { status: 'suspended', countryCode: 'CZ', registrationNumber: '00123' },
    profileCreateTime: Timestamp.fromMillis(2000), applicationCreateTime: at, authCreatedAt: at };
  const original = JSON.stringify(row), page = auditBusinessIdentities('test', [row]);
  const result = auditBusinessIdentities('test', [{ ...row, userId: 'new' }, { ...row, userId: 'unknown', authCreatedAt: null }], { previous: page, complete: true });
  assert.equal(page.ready, false);
  assert.equal(result.ready, false); assert.equal(result.examined, 3);
  assert.equal(result.issues.filter(i => i.code === 'adoption-required').length, 2);
  assert(result.issues.some(i => i.code === 'identity-collision')); assert(result.issues.some(i => i.code === 'origin-unproven'));
  assert.equal(JSON.stringify(row), original); assert.equal(JSON.stringify(result).includes('00123'), false);
  assert.throws(() => auditBusinessIdentities('test', Array(51).fill(row)), /page-invalid/);
});
