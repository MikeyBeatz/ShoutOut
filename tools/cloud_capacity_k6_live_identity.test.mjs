import test from 'node:test';
import assert from 'node:assert/strict';
import { FetchProvider } from '@firebase/auth/internal';
import { setupCapacityK6LiveTest } from './cloud_capacity_k6_live_test_helpers.mjs';
import { withCapacityK6LiveIdentity, isCapacityK6LiveIdentity, validateCapacityK6LiveIdentity } from './cloud_capacity_k6_live_identity.mjs';
import { createCapacityK6LiveUpstream } from './cloud_capacity_k6_live_transport.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { createCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { createCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';
import { withCapacityK6ProbeIdentity } from './cloud_capacity_k6_probe_identity.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
const hooks = () => [globalThis.fetch, FetchProvider.fetch(), FetchProvider.headers(), FetchProvider.response()];

test('live SDK uses the exact prepaid owner, RAM identity cache and one shared App Check against owned HTTP only', async t => {
  const f = await setupCapacityK6LiveTest(t), before = hooks(); let retained;
  await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity, metrics }) => {
    retained = identity; assert.equal(isCapacityK6LiveIdentity(identity), true);
    assert.equal(validateCapacityK6LiveIdentity(identity, f.cap, f.prepaid, f.upstream), identity);
    const [a, b, same] = await Promise.all([identity.get(f.cap.uids[0]), identity.get(f.cap.uids[1]), identity.get(f.cap.uids[0])]);
    assert.equal(a, same); assert.equal(a.uid, f.cap.uids[0]); assert.equal(b.uid, f.cap.uids[1]);
    assert.equal(a.projectId, f.cap.project); assert.equal(a.appId, f.cap.appId);
    assert.deepEqual(metrics, { wireRequests: 7, signings: 2, signins: 2, lookups: 2, refreshes: 0, appchecks: 1 });
    await identity.get(f.cap.uids[0], { forceRefresh: true }); assert.equal(metrics.refreshes, 1);
    assert.equal(f.upstream.summary().requests, 8); assert.equal(f.upstream.summary().physicalProviderRequests, 0);
  });
  assert.deepEqual(hooks(), before); assert.equal(isCapacityK6LiveIdentity(retained), false);
  await assert.rejects(retained.get(f.cap.uids[0]), /identity-stopped/);
});

test('copied authority, owner or upstream cannot enter the SDK scope or obtain credentials', async t => {
  const f = await setupCapacityK6LiveTest(t), before = hooks();
  for (const [cap, prepaid, upstream] of [[{ ...f.cap }, f.prepaid, f.upstream],
    [f.cap, { ...f.prepaid }, f.upstream], [f.cap, f.prepaid, { ...f.upstream }]]) {
    await assert.rejects(withCapacityK6LiveIdentity(cap, prepaid, upstream, async () => assert.fail('must not enter')),
      /genuine|funding|owner/);
    assert.deepEqual(hooks(), before); assert.equal(f.ownedMock.summary().requests, 0);
  }
  assert.throws(() => createCapacityK6LiveUpstream(f.cap, f.prepaid, f.config, { network: () => {} }), /explicit-owned-mock/);
});

test('identity binding refuses a different run and an unexpected SDK route stops before wire', async t => {
  const f = await setupCapacityK6LiveTest(t), other = await setupCapacityK6LiveTest(t);
  await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity }) => {
    assert.throws(() => validateCapacityK6LiveIdentity(identity, other.cap, other.prepaid, other.upstream), /owner-binding/);
    await assert.rejects(globalThis.fetch('https://example.invalid/token', { method: 'POST' }), /route-refused/);
  });
  assert.equal(f.ownedMock.summary().requests, 0); assert.equal(other.ownedMock.summary().requests, 0);
});

test('live and unchanged probe wrappers share one exclusive process-global SDK hook owner', async t => {
  const f = await setupCapacityK6LiveTest(t), before = hooks();
  const local = createCapacityPreparedFixture({ deferCampaign: true }); let prepaid, upstream;
  t.after(async () => { try { await upstream?.close(); } finally { prepaid?.close(); await local.dispose(); } });
  const profile = createCapacityK6Profile({ source: 'a'.repeat(40), runId: 'live-probe-hook-test', fastFixture: true }, hash);
  const campaign = createCapacityCampaignDefinition({ ...local.definition, source: profile.source, runId: profile.runId, evidence: local.evidence });
  prepaid = initializeCapacityPrepaid(createCapacityPrepaidDefinition(profile, campaign));
  const contract = createCapacityK6ProbeContract(profile, prepaid, prepaid.claim());
  upstream = await createCapacityK6ProbeUpstream(contract); await upstream.prepare(prepaid);
  await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity }) => {
    const active = hooks();
    await assert.rejects(withCapacityK6ProbeIdentity(contract, prepaid, upstream, async () => assert.fail('must not nest')), /scope-already-active/);
    assert.deepEqual(hooks(), active); await identity.get(f.cap.uids[0]);
  });
  assert.deepEqual(hooks(), before); assert.equal(upstream.summary().requests, 0);
});

test('SDK lost response, expired or wrong-scope tokens are charged once and STOP every later exchange', async t => {
  for (const fault of [{ route: 'sign', kind: 'disconnect' }, { route: 'signin', kind: 'expired' },
    { route: 'signin', kind: 'wrong-project' }, { route: 'signin', kind: 'wrong-uid' }, { route: 'appcheck', kind: 'wrong-app' }]) {
    const f = await setupCapacityK6LiveTest(t, { fault }), before = hooks();
    await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity, metrics }) => {
      await assert.rejects(identity.get(f.cap.uids[0]), /identity-/);
      const requests = metrics.wireRequests;
      await assert.rejects(identity.get(f.cap.uids[1]), /stopped/); assert.equal(metrics.wireRequests, requests);
      assert.equal(f.ownedMock.summary().requests, requests);
    });
    assert.deepEqual(hooks(), before); assert.equal(f.prepaid.summary().status, 'stopped');
    assert.equal(f.upstream.summary().physicalProviderRequests, 0);
  }
});

test('direct live transport requires a genuine unused ticket matching its derived route', async t => {
  const f = await setupCapacityK6LiveTest(t), signer = `capacity-signer@${f.cap.project}.iam.gserviceaccount.com`;
  const payload = JSON.stringify({ iss: signer, sub: signer, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    uid: f.cap.uids[0], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
  const target = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${signer}:signJwt`;
  await assert.rejects(f.upstream.request(target, { body: { payload } }), /ticket-ownership/);
  const foreign = f.prepaid.take({ phase: 'identity', endpoint: 'auth.lookup', account: null });
  await assert.rejects(f.upstream.request(target, { body: { payload }, ticket: foreign }), /ticket-ownership/);
  assert.equal(f.ownedMock.summary().requests, 0);
  const ticket = f.prepaid.take({ phase: 'identity', endpoint: 'auth.sign', account: null });
  await f.upstream.request(target, { body: { payload }, ticket });
  f.prepaid.settle(ticket, 'done');
  await assert.rejects(f.upstream.request(target, { body: { payload }, ticket }), /ticket-ownership/);
  assert.equal(f.ownedMock.summary().requests, 1);
  for (const target of ['http://127.0.0.1:1234', 'https://europe-west3-shoutout-dev-46c81.cloudfunctions.net/getFeedPage',
    'https://iamcredentials.googleapis.com:444/invalid']) await assert.rejects(f.upstream.request(target, { ticket }), /scope/);
  assert.equal(f.ownedMock.summary().requests, 1);
});
