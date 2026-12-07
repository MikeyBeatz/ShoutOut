import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertBusinessInventoryCi, collectBusinessIdentityInventory } from './business_identity_inventory.mjs';
import { businessIdentityWebConfig, loadConfig, validateConfig } from './web_environment.mjs';
test('identity web phases are opt-in and rollback hides corrections while keeping managed identity', () => {
  const dev = loadConfig('dev'); assert.notEqual(dev.serverBusinessIdentityCorrections, true);
  assert.notEqual(dev.serverBusinessIdentityClaims, true);
  for (const phase of ['off', 'paused', 'active', 'rollback']) {
    const config = businessIdentityWebConfig(dev, phase);
    assert.equal(config.serverBusinessIdentityClaims, ['active', 'rollback'].includes(phase)); assert.equal(config.serverBusinessIdentityCorrections, phase === 'active');
  }
  for (const value of [null, 'true', 1]) assert.throws(() => validateConfig({ ...dev, serverBusinessIdentityCorrections: value }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverBusinessIdentityCorrections: true }, 'dev'));
});
test('inventory requires successful exact full CI and refuses lightweight, failed or mismatched proofs', () => {
  const source = 'a'.repeat(40), proof = { headSha: source, status: 'completed', conclusion: 'success', jobs: [{ conclusion: 'success', steps:
    ['Analyze', 'Test', 'Test prepared Business review', 'Test final account retention cleanup', 'Build web'].map(name => ({ name, conclusion: 'success' })) }] };
  assert.doesNotThrow(() => assertBusinessInventoryCi(proof, source));
  for (const patch of [{ headSha: 'b'.repeat(40) }, { status: 'in_progress' }, { conclusion: 'failure' }, { jobs: [] }, { jobs: [{ conclusion: 'success', steps: [] }] }]) assert.throws(() => assertBusinessInventoryCi({ ...proof, ...patch }, source));
});
test('inventory refuses foreign projects before credentials, performs only bounded reads and does not invent an empty migration', async () => {
  let reads = 0;
  const absent = { exists: false, get: () => undefined };
  const db = { projectId: 'shoutout-dev-46c81', collection(name) {
    assert(['businessProfiles', 'accountRoles', 'businessApplications', 'businessIdentityClaims'].includes(name));
    const query = { orderBy(field) { assert.equal(field, '__name__'); return query; }, where() { return query; }, limit(n) { assert.equal(n, 51); return { async get() { reads++; return { size: 0, docs: [] }; } }; } }; return query;
  }, doc(path) { assert.equal(path, 'businessIdentityControl/current'); return { async get() { reads++; return absent; } }; } };
  await assert.rejects(collectBusinessIdentityInventory({ projectId: 'shoutout-production-a1b34' }, null, { source: 'a'.repeat(40) }), /dev-only/);
  assert.equal(reads, 0);
  const result = await collectBusinessIdentityInventory(db, { getUser: () => assert.fail('No account to probe') }, { source: 'a'.repeat(40) });
  assert.equal(reads, 5); assert.equal(result.profileCount, 0); assert.equal(result.cloudWrites, 0); assert.equal(result.authWrites, 0);
  assert.equal(result.controlPresent, false); assert.deepEqual(result.profiles, []);
});
