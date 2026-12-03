import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCapacityK6Profile, validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { createCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { createCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';
import { withCapacityK6ProbeIdentity } from './cloud_capacity_k6_probe_identity.mjs';
import { createCapacityK6ProbeBridge } from './cloud_capacity_k6_probe_bridge.mjs';
import { capacityK6LocalPost } from './cloud_capacity_k6_local.mjs';

async function setup(t, fault) {
  const f = createCapacityPreparedFixture({ deferCampaign: true }), profile = createCapacityK6Profile({
    source: f.definition.source, runId: f.definition.runId, fastFixture: true }, hash),
    prepaid = initializeCapacityPrepaid(createCapacityPrepaidDefinition(profile, f.definition));
  const contract = createCapacityK6ProbeContract(profile, prepaid, prepaid.claim()), upstream = await createCapacityK6ProbeUpstream(contract, { fault });
  t.after(async () => { await upstream.close(); prepaid.close(); await f.dispose(); }); await upstream.prepare(prepaid);
  return { f, profile, prepaid, contract, upstream };
}
async function withBridge(t, fault, run) {
  const s = await setup(t, fault);
  return withCapacityK6ProbeIdentity(s.contract, s.prepaid, s.upstream, async ({ identity, metrics }) => {
    const bridge = createCapacityK6ProbeBridge(s.contract, s.prepaid, s.upstream, identity);
    t.after(() => bridge.close()); await bridge.seed({ fastSetup: true }); const config = await bridge.listen();
    const send = (account, slot, cold, phase = 'measure', extra = {}) => capacityK6LocalPost(config.gateOrigin, '/getFeedPage', {
      runId: s.profile.runId, manifestDigest: s.profile.digest, probeDigest: s.contract.digest, phase, account, slot, cold, ...extra });
    return run({ ...s, bridge, config, send, metrics });
  });
}
test('real SDK,200 validated callable seeds,100 independent preflights and cold/warm first pages; no per-read disk writes', async t => {
  await withBridge(t, null, async ({ prepaid, contract, upstream, bridge, config, send, metrics }) => {
    assert.equal(metrics.signings, 100); assert.equal(metrics.signins, 100); assert.equal(metrics.lookups, 100); assert.equal(metrics.appchecks, 1);
    assert.equal(metrics.wireRequests, 301); assert.equal(upstream.summary().routes.seed, 200);
    const before = [prepaid.definition.claimPath, prepaid.definition.ledgerPath].map(file => readFileSync(file));
    for (let account = 0; account < 100; account++) assert.equal((await send(account, -1, true, 'preflight')).status, 200);
    const cold = await send(0, 0, true); assert.equal(cold.status, 200);
    const accepted = validateCapacityK6Reply(cold.data, { project: contract.project, uid: contract.uids[0], cold: true });
    const warm = await send(0, 1, false); assert.equal(warm.status, 200);
    assert.equal(validateCapacityK6Reply(warm.data, { project: contract.project, uid: contract.uids[0], cold: false, cache: accepted.cache }).bodies, 0);
    assert.deepEqual([prepaid.definition.claimPath, prepaid.definition.ledgerPath].map(file => readFileSync(file)), before);
    assert.equal(bridge.summary().preflightRequests, 100); assert.equal(bridge.summary().workloadRequests, 2);
    assert.equal(upstream.summary().routes.feed, 102); assert.equal(upstream.summary().physicalProviderRequests, 0);
    for (const encoded of [JSON.stringify(config), JSON.stringify(bridge.summary()), JSON.stringify(upstream.summary()), ...before.map(b => b.toString())])
      for (const forbidden of ['owned-refresh-', 'owned-mock-operator', 'owned-mock-page-proof', 'Synthetic body.', 'idToken', 'appCheckToken'])
        assert(!encoded.includes(forbidden));
    prepaid.finish(); assert.deepEqual(await upstream.cleanup(prepaid), { complete: true, identities: 0, sources: 0 });
    prepaid.finishCleanup(hash({ empty: true })); assert.equal(prepaid.summary().unresolvedWorkTickets, 0);
  });
});
test('caller cannot override callable data or add credentials; rejection sends no upstream RPC', async t => {
  await withBridge(t, null, async ({ send, upstream, prepaid }) => {
    assert.equal((await send(0, 0, true, 'measure', { data: { expectedUserId: 'other' }, authorization: 'caller-value' })).status, 403);
    assert.equal(upstream.summary().routes.feed, 0); assert.equal(prepaid.summary().status, 'stopped');
    assert.equal((await send(0, 0, true)).status, 403); assert.equal(upstream.summary().routes.feed, 0);
  });
});
test('target,scope,work and first-page faults fail closed after one funded transport', async t => {
  for (const kind of ['wrong-project', 'wrong-uid', 'wrong-source', 'wrong-app', 'missing-work', 'preparing', 'bad-body', 'disconnect', 'redirect'])
    await t.test(kind, async t => withBridge(t, { route: 'feed', kind, once: true }, async ({ send, upstream, prepaid, bridge }) => {
      assert.equal((await send(0, 0, true)).status, 403); assert.equal(upstream.summary().routes.feed, 1);
      assert.equal((await send(0, 0, true)).status, 403); assert.equal(upstream.summary().routes.feed, 1);
      assert.equal(prepaid.summary().status, 'stopped'); assert.equal(bridge.summary().workloadRequests, 0);
      assert.equal(prepaid.summary().unresolvedWorkTickets, 1);
      assert.equal((await upstream.cleanup(prepaid)).complete, true);
    }));
});
test('STOP during pending upstream preserves uncertain charge and forbids follow-up transport', async t => {
  await withBridge(t, { route: 'feed', kind: 'delay', delayMs: 120, once: true }, async ({ send, upstream, prepaid }) => {
    const pending = send(0, 0, true);
    while (!upstream.summary().routes.feed) await new Promise(ok => setTimeout(ok, 2));
    prepaid.stop('test-stop-during-feed'); assert.equal((await pending).status, 403);
    assert.equal(prepaid.summary().unresolvedWorkTickets, 1); assert.equal((await send(1, 0, true)).status, 403);
    assert.equal(upstream.summary().routes.feed, 1); assert.equal((await upstream.cleanup(prepaid)).complete, true);
  });
});
test('forged cleanup object cannot clear owned fixtures or consume a fake ticket', async t => {
  const s = await setup(t); let called = false;
  await assert.rejects(s.upstream.cleanup({ definition: { digest: s.contract.prepaidDefinitionDigest },
    take() { called = true; }, settle() {} }), /cleanup-binding/);
  assert.equal(called, false); assert.equal(s.upstream.summary().mockAccounts, 100);
  s.prepaid.stop('test-cleanup'); assert.equal((await s.upstream.cleanup(s.prepaid)).complete, true);
});
test('STOP aborts the real120s preparation gap without a second seed round', async t => {
  const s = await setup(t), controller = new AbortController();
  await withCapacityK6ProbeIdentity(s.contract, s.prepaid, s.upstream, async ({ identity }) => {
    const bridge = createCapacityK6ProbeBridge(s.contract, s.prepaid, s.upstream, identity); t.after(() => bridge.close());
    const run = bridge.seed({ signal: controller.signal });
    const rejected = assert.rejects(run, /seed-stopped/);
    while (bridge.summary().seedCalls < 100) await new Promise(ok => setTimeout(ok, 2));
    const at = Date.now(); controller.abort(); await rejected;
    assert(Date.now() - at < 1000); assert.equal(s.upstream.summary().routes.seed, 100);
    assert.equal((await s.upstream.cleanup(s.prepaid)).complete, true);
  });
});
