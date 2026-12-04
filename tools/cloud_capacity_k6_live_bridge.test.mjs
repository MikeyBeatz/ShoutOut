import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupCapacityK6LiveTest } from './cloud_capacity_k6_live_test_helpers.mjs';
import { withCapacityK6LiveIdentity } from './cloud_capacity_k6_live_identity.mjs';
import { createCapacityK6LiveBridge } from './cloud_capacity_k6_live_bridge.mjs';
import { capacityK6LocalPost } from './cloud_capacity_k6_local.mjs';
import { validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { createCapacityK6LiveUpstream } from './cloud_capacity_k6_live_transport.mjs';

const quickOwnedWait = async milliseconds => assert.equal(milliseconds, 120000);
async function seedBridge(f, identity, options = {}) {
  const bridge = createCapacityK6LiveBridge(f.cap, f.prepaid, f.upstream, identity);
  const seeded = await bridge.seed({ wait: quickOwnedWait, ...options });
  return { bridge, seeded };
}
const send = (f, config, account, slot, cold, phase = 'measure', extra = {}) =>
  capacityK6LocalPost(config.gateOrigin, '/getFeedPage', { runId: f.cap.runId, manifestDigest: f.profile.digest,
    probeDigest: f.cap.digest, phase, account, slot, cold, ...extra });

test('real SDK seed binds 200 actual writer IDs before first-page cold/warm reads with exact private server headers', async t => {
  const f = await setupCapacityK6LiveTest(t);
  assert.equal(f.cap.serverEnvelopeDigest, f.serverEnvelope.run.digest);
  assert.equal(f.serverEnvelope.run.openedAt, f.prepaid.summary().fundedAt);
  await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity, metrics }) => {
    const journal = [], { bridge, seeded } = await seedBridge(f, identity, {
      async onPrepared(row) {
        assert.equal(f.seeds.size, row.index); assert.equal(row.uid, f.cap.uids[row.index % 100]);
        assert.match(row.expectedShoutId, /^[a-f0-9]{64}$/); assert.equal(row.data.expectedUserId, row.uid);
        journal.push({ kind: 'prepared', index: row.index });
      },
      async onConfirmed(row) { assert.equal(f.seeds.size, row.index + 1); assert.equal(row.result.shoutId, row.expectedShoutId);
        journal.push({ kind: 'confirmed', index: row.index }); },
    });
    t.after(() => bridge.close());
    assert.equal(seeded.publications, 200); assert.equal(seeded.records.length, 200);
    assert.equal(new Set(seeded.records.map(row => row.shoutId)).size, 200); assert.equal(seeded.ownedMockTransport, true);
    assert.equal(journal.length, 400); assert(journal.every((row, i) => row.kind === (i % 2 ? 'confirmed' : 'prepared') && row.index === Math.floor(i / 2)));
    assert.deepEqual(metrics, { wireRequests: 301, signings: 100, signins: 100, lookups: 100, refreshes: 0, appchecks: 1 });
    const config = await bridge.listen(), scope = { project: f.cap.project, uid: f.cap.uids[0] };
    const before = readFileSync(f.prepaid.fundingDefinition.ledgerPath);
    const preflight = await send(f, config, 0, -1, true, 'preflight'); assert.equal(preflight.status, 200, preflight.data?.error?.message);
    assert.equal(validateCapacityK6Reply(preflight.data, { ...scope, cold: true }).bodies, 50);
    const cold = await send(f, config, 0, 0, true); assert.equal(cold.status, 200);
    const cache = validateCapacityK6Reply(cold.data, { ...scope, cold: true }).cache;
    const warm = await send(f, config, 0, 1, false); assert.equal(warm.status, 200);
    assert.equal(validateCapacityK6Reply(warm.data, { ...scope, cold: false, cache }).bodies, 0);
    assert.deepEqual(readFileSync(f.prepaid.fundingDefinition.ledgerPath), before);
    assert.deepEqual(f.observations.filter(row => row.route === 'getFeedPage').map(row => row.admission), [
      { protocol: 'live100-v1', runId: f.cap.runId, manifestDigest: f.cap.definitionDigest, phase: 'preflight', slot: 0 },
      { protocol: 'live100-v1', runId: f.cap.runId, manifestDigest: f.cap.definitionDigest, phase: 'measure', slot: 0 },
      { protocol: 'live100-v1', runId: f.cap.runId, manifestDigest: f.cap.definitionDigest, phase: 'measure', slot: 1 },
    ]);
    const seedHeaders = f.observations.filter(row => row.route === 'createShout').map(row => row.admission);
    assert.equal(seedHeaders.length, 200);
    assert(seedHeaders.every((row, index) => row.phase === 'seed' && row.slot === Math.floor(index / 100) && row.manifestDigest === f.cap.definitionDigest));
    assert.equal(bridge.summary().workloadRequests, 2); assert.equal(f.upstream.summary().physicalProviderRequests, 0);
    const publicText = JSON.stringify(bridge.summary()) + JSON.stringify(f.upstream.summary());
    for (const secret of ['owned-live-refresh-', 'owned-live-test', 'owned-live-mock-operator', 'owned-live-page-proof', 'Synthetic body.', f.config.apiKey, f.config.debugToken])
      assert(!publicText.includes(secret));
  });
});

test('no listener or k6 work is available before complete seed ownership and journal failure sends no publication', async t => {
  const f = await setupCapacityK6LiveTest(t);
  await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity }) => {
    const bridge = createCapacityK6LiveBridge(f.cap, f.prepaid, f.upstream, identity); t.after(() => bridge.close());
    await assert.rejects(bridge.listen(), /complete-seed-required/);
    await assert.rejects(bridge.seed({ wait: quickOwnedWait, onPrepared: async () => { throw Error('owned-journal-failed'); } }), /owned-journal-failed/);
    assert.equal(f.seeds.size, 0); assert.equal(f.observations.filter(row => row.route === 'createShout').length, 0);
    assert.equal(f.prepaid.summary().status, 'stopped');
  });
});

test('already-funded real transport cannot use a mock wait shortcut', async t => {
  const f = await setupCapacityK6LiveTest(t);
  // Construction sends nothing. The forbidden shortcut is rejected before
  // SDK/token acquisition or the default physical transport can be called.
  const actual = createCapacityK6LiveUpstream(f.cap, f.prepaid, f.config); t.after(() => actual.close());
  await withCapacityK6LiveIdentity(f.cap, f.prepaid, actual, async ({ identity }) => {
    const bridge = createCapacityK6LiveBridge(f.cap, f.prepaid, actual, identity); t.after(() => bridge.close());
    await assert.rejects(bridge.seed({ wait: quickOwnedWait }), /test-wait/);
    assert.equal(actual.summary().requests, 0); assert.equal(f.ownedMock.summary().requests, 0);
  });
});

test('bad target/work proof, preparing state, missing body and uncertain upstream each stop after one feed attempt', async t => {
  for (const kind of ['wrong-source', 'missing-work', 'preparing', 'missing-body', 'disconnect', 'stop-before-response']) {
    const f = await setupCapacityK6LiveTest(t, { fault: { route: 'getFeedPage', kind } });
    await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity }) => {
      const { bridge } = await seedBridge(f, identity); t.after(() => bridge.close());
      const config = await bridge.listen(), reply = await send(f, config, 0, 0, true);
      assert.equal(reply.status, 403); assert.equal(f.prepaid.summary().status, 'stopped');
      const expected = { 'wrong-source': /source-proof/, 'missing-work': /work-proof/, preparing: /first-page-not-ready/,
        'missing-body': /missing-body/, disconnect: /mock-uncertain/, 'stop-before-response': /active-owner-required/ };
      assert.match(reply.data.error.message, expected[kind]);
      assert.equal(f.observations.filter(row => row.route === 'getFeedPage').length, 1);
      assert.equal((await send(f, config, 0, 1, false)).status, 403);
      assert.equal(f.observations.filter(row => row.route === 'getFeedPage').length, 1);
      assert.equal(bridge.summary().workloadRequests, 0); assert.equal(f.upstream.summary().physicalProviderRequests, 0);
    });
  }
});

test('a repeated slot or an injected credential field is rejected without another upstream RPC', async t => {
  for (const badShape of [false, true]) {
    const f = await setupCapacityK6LiveTest(t);
    await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity }) => {
      const { bridge } = await seedBridge(f, identity); t.after(() => bridge.close()); const config = await bridge.listen();
      assert.equal((await send(f, config, 0, 0, true)).status, 200);
      assert.equal((await send(f, config, 0, badShape ? 1 : 0, badShape ? false : true, 'measure', badShape ? { authorization: 'never-forward' } : {})).status, 403);
      assert.equal(f.observations.filter(row => row.route === 'getFeedPage').length, 1);
    });
  }
});
