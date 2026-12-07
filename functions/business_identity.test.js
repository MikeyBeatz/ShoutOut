import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { normalizeBusinessIdentity as normalize, businessIdentityKey as key, auditBusinessIdentities, businessIdentityEnabled } from './business_identity.js';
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
