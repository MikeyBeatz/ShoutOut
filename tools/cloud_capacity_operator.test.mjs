import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityManifest, testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { planCapacityInstallation, createCapacityOperator, createCapacityMemoryStore } from './cloud_capacity_operator.mjs';
import { prepareCapacityProposal, writeCapacityProposal, main } from './cloud_capacity_prepare.mjs';

test('installation plan fixes8 wrappers, three formats, index hashes, identity intents and no live secrets', () => {
  const m = testCapacityManifest({ sessions: 100 }), plan = planCapacityInstallation(m);
  assert.equal(plan.resources.filter(r => r.kind === 'function').length, 8);
  assert.equal(plan.resources.filter(r => r.kind === 'generation').length, 3);
  assert.equal(plan.resources.filter(r => r.kind === 'identity-intent').length, 100);
  assert.equal(plan.resources.filter(r => r.kind === 'secret-intent').length, 2);
  assert.ok(plan.indexCount > 0); assert.ok(plan.fieldOverrideCount > 0); assert.equal(plan.ttlChanges, false);
  assert.ok(!JSON.stringify(plan).includes('secretValue')); assert.equal(plan.executionAllowed, false);
  assert.throws(() => createCapacityOperator(plan, m, { store: {} }), /owned-operator/);
});

test('operator can restart/synchronize batches and cleanup terminally without recreating resources', async () => {
  const m = testCapacityManifest({ sessions: 100 }), plan = planCapacityInstallation(m), store = createCapacityMemoryStore(m);
  const first = createCapacityOperator(plan, m, { store: store.capability });
  assert.equal((await first.step('install')).next, 50);
  const second = createCapacityOperator(plan, m, { store: store.capability });
  await Promise.all([first.step('install'), second.step('install')]);
  assert.equal((await second.inventory()).complete, true); assert.equal((await second.step('install')).phase, 'installed');
  assert.equal((await second.step('cleanup')).phase, 'cleaning');
  await assert.rejects(first.step('install'), /cleanup-has-started/);
  await Promise.all([first.step('cleanup'), second.step('cleanup')]);
  assert.equal((await first.inventory()).present, 0);
  assert.equal((await second.step('cleanup')).phase, 'clean');
  await assert.rejects(first.step('install'), /terminal/);
});

test('unowned or changed resource aborts before any cleanup writes', async () => {
  const m = testCapacityManifest(), plan = planCapacityInstallation(m), store = createCapacityMemoryStore(m);
  const operator = createCapacityOperator(plan, m, { store: store.capability }); await operator.step('install');
  const before = store.inspect().resources.length;
  await store.injectForeign({ key: 'unowned', kind: 'foreign', value: {}, hash: 'wrong' });
  await assert.rejects(operator.step('cleanup'), /unowned-or-changed/);
  assert.equal(store.inspect().resources.length, before + 1);
});

test('fresh install cannot adopt existing resources or silently drop additional fields', async () => {
  const m = testCapacityManifest(), plan = planCapacityInstallation(m), store = createCapacityMemoryStore(m);
  const operator = createCapacityOperator(plan, m, { store: store.capability });
  await store.injectForeign(plan.resources[0]);
  await assert.rejects(operator.step('install'), /target-not-empty/);
  assert.equal(store.inspect().journal, null);
  await store.injectForeign({ ...plan.resources[0], unexpected: 'unowned-data' });
  await assert.rejects(operator.step('install'), /unowned-or-changed/);
  assert.equal(store.inspect().resources[0].unexpected, 'unowned-data');
});

test('proposal output is local, immutable and cannot apply, deploy or write outside build', t => {
  const workspace = testCapacityFolder(t), proposal = prepareCapacityProposal('a'.repeat(40)), directory = resolve(workspace, 'build', 'proposal');
  assert.equal(writeCapacityProposal(proposal, directory, workspace).executionAllowed, false);
  assert.throws(() => writeCapacityProposal(proposal, directory, workspace), /already-exists/);
  assert.throws(() => writeCapacityProposal(proposal, resolve(workspace, 'outside'), workspace), /local-output/);
  for (const action of ['apply', 'deploy', 'login', 'run']) assert.throws(() => main([action]), /only-local/);
});
