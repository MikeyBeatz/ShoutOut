import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { teardownCapacityProject } from './cloud_capacity_teardown.mjs';

test('shutdown resumes from durable data-absence evidence without querying an already disabled database again', async t => {
  const m = testCapacityManifest({ sessions: 100 }), directory = testCapacityFolder(t), order = [];
  const options = { directory, installation: { source: m.source }, ownership: { digest: m.digest }, port: {}, escrow: {} };
  let lost = true;
  const deps = { createSession: () => ({ summary: () => ({ requests: 42 }) }),
    teardownData: async () => { order.push('data'); return { complete: true, manifestDigest: m.digest, databaseAbsent: true, identitiesAbsent: true, ownershipDigest: 'a'.repeat(64) }; },
    teardownResources: async (_m, _i, _p, _s, _f, { dataGoneProof }) => {
      order.push('resources'); assert.equal(dataGoneProof.identitiesAbsent, true);
      assert.equal(readCapacityCheckpoint(resolve(directory, 'teardown.json')).dataGoneProof.databaseAbsent, true);
      if (lost) { lost = false; throw Error('lost-project-shutdown-response'); }
      return { complete: true, manifestDigest: m.digest, billingDisabledVerified: true, projectState: 'DELETE_REQUESTED' };
    } };
  await assert.rejects(teardownCapacityProject(m, options, deps), /lost-project/);
  const result = await teardownCapacityProject(m, options, deps);
  assert.deepEqual(order, ['data', 'resources', 'resources']); assert.equal(result.complete, true);
  assert.equal(result.physicalProjectDeletionComplete, false); assert.equal(result.actualInvoiceVerified, false);
  assert.equal(readCapacityCheckpoint(resolve(directory, 'teardown.json')).complete, true);
});

test('an incomplete data phase cannot authorize resource shutdown or detach billing', async t => {
  const m = testCapacityManifest({ sessions: 100 }), directory = testCapacityFolder(t); let shutdown = 0;
  const options = { directory, installation: { source: m.source }, ownership: { digest: m.digest }, port: {}, escrow: {} };
  await assert.rejects(teardownCapacityProject(m, options, { createSession: () => ({}),
    teardownData: async () => ({ complete: false, manifestDigest: m.digest }), teardownResources: async () => shutdown++ }), /data-proof/);
  assert.equal(shutdown, 0); assert.equal(readCapacityCheckpoint(resolve(directory, 'teardown.json')).dataGoneProof, null);
});
