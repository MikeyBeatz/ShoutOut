import test from 'node:test';
import assert from 'node:assert/strict';
import { testCapacityManifest, testCapacityBank } from './cloud_capacity_test_helpers.mjs';
import { withCapacitySdkFixture } from './cloud_capacity_sdk_fixture.mjs';
import { capacityViewerId } from './cloud_capacity_core.mjs';
import { createCapacityAdapter, startCapacityCallableFixture } from './cloud_capacity_adapter.mjs';

test('real Firebase Auth/AppCheck SDK use owned providers, refresh, share reservations and invoke local callable', async t => {
  const manifest = testCapacityManifest(), { bank } = testCapacityBank(t, manifest), before = globalThis.fetch;
  await withCapacitySdkFixture(manifest, bank, async ({ identity, verifyIdentity, verifyAppCheck, metrics }) => {
    const uid = capacityViewerId(manifest, 0), first = await identity.get(uid);
    assert.ok(first.idToken.endsWith('.local-fixture'));
    assert.equal(metrics.signins, 1); assert.equal(metrics.lookups, 1); assert.equal(metrics.appchecks, 1);
    await Promise.all([identity.get(uid), identity.get(uid)]); assert.equal(metrics.signins, 1);
    await identity.get(uid, { forceRefresh: true }); assert.equal(metrics.refreshes, 1); assert.equal(metrics.appchecks, 2);
    assert.equal(metrics.wireRequests, metrics.signins + metrics.lookups + metrics.refreshes + metrics.appchecks);
    const fixture = await startCapacityCallableFixture(manifest, { verifyIdentity, verifyAppCheck, handler: async (_, data, viewer) => ({ id: data.id, viewer }) });
    const adapter = createCapacityAdapter(manifest, { source: manifest.source, bank, fixture: fixture.capability, identity });
    try {
      const reply = await adapter.invoke({ id: 'real-sdk', endpoint: 'getFeedPage', data: { id: 'real-sdk' }, viewer: uid });
      assert.equal(reply.result.viewer, uid); assert.equal(bank.state.totals.lifecycleAttempts, metrics.wireRequests);
      await assert.rejects(fetch('https://example.invalid'), /external-target-denied/);
      await assert.rejects(identity.get('it_business'), /viewer-outside/);
    } finally { adapter.close(); await fixture.close(); }
  });
  assert.equal(globalThis.fetch, before);
});

test('SDK lost identity response stops before any retry or additional wire exchange', async t => {
  const manifest = testCapacityManifest(), { bank } = testCapacityBank(t, manifest);
  await withCapacitySdkFixture(manifest, bank, async ({ identity, metrics }) => {
    await assert.rejects(identity.get(capacityViewerId(manifest, 0)));
    const sent = metrics.wireRequests;
    assert.ok(sent >= 1);
    assert.equal(bank.state.status, 'stopped');
    assert.ok(Object.values(bank.state.operations).some(op => op.status === 'uncertain'));
    await assert.rejects(identity.get(capacityViewerId(manifest, 0)));
    assert.equal(metrics.wireRequests, sent);
  }, { fault: path => path.endsWith('/accounts:signInWithCustomToken') ? 'after' : null });
});

test('SDK checkpoint failure is not classified as network uncertainty or retried on wire', async t => {
  const manifest = testCapacityManifest(), { bank } = testCapacityBank(t, manifest), calls = [];
  bank.settle = (_, status) => { calls.push(status); throw Error('fixture-disk-failed'); };
  await withCapacitySdkFixture(manifest, bank, async ({ identity, metrics }) => {
    await assert.rejects(identity.get(capacityViewerId(manifest, 0)));
    assert.deepEqual(calls, ['done']);
    assert.equal(metrics.wireRequests, 1);
    assert.equal(bank.state.status, 'stopped');
  });
});
