import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FetchProvider } from '@firebase/auth/internal';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { createCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { createCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';
import { withCapacityK6ProbeIdentity, isCapacityK6ProbeIdentity, validateCapacityK6ProbeIdentity } from './cloud_capacity_k6_probe_identity.mjs';

async function setup(t, fault = null, delayMs = 0) {
  const fixture = createCapacityPreparedFixture({ deferCampaign: true });
  let upstream, prepaid;
  t.after(async () => { try { await upstream?.close(); } finally { prepaid?.close(); await fixture.dispose(); } });
  const profile = createCapacityK6Profile({ source: 'b'.repeat(40), runId: 'local-probe-identity-test', fastFixture: true }, hash);
  const campaign = createCapacityCampaignDefinition({ ...fixture.definition, source: profile.source, runId: profile.runId, evidence: fixture.evidence });
  const definition = createCapacityPrepaidDefinition(profile, campaign);
  prepaid = initializeCapacityPrepaid(definition);
  const claim = prepaid.claim(), contract = createCapacityK6ProbeContract(profile, prepaid, claim);
  upstream = await createCapacityK6ProbeUpstream(contract, { fault, delayMs });
  await upstream.prepare(prepaid);
  return { fixture, profile, definition, prepaid, contract, upstream,
    run: fn => withCapacityK6ProbeIdentity(contract, prepaid, upstream, fn) };
}
const hooks = () => [globalThis.fetch, FetchProvider.fetch(), FetchProvider.headers(), FetchProvider.response()];

test('real SDK identity stays in RAM, collapses per-UID concurrency and shares one App Check exchange', async t => {
  const f = await setup(t), beforeHooks = hooks(); let retained;
  const result = await f.run(async ({ identity, metrics }) => {
    retained = identity; assert.equal(isCapacityK6ProbeIdentity(identity), true);
    const uids = f.contract.uids.slice(0, 2);
    const values = await Promise.all([identity.get(uids[0]), identity.get(uids[1]), identity.get(uids[0])]);
    assert.deepEqual(values.map(row => row.uid), [uids[0], uids[1], uids[0]]);
    assert.equal(values[0], values[2]);
    for (const value of values) {
      assert.equal(value.projectId, f.contract.project); assert.equal(value.appId, f.contract.appId);
      assert(value.expiresAt > Date.now() + 1000); assert(Number.isSafeInteger(value.serverIssuedSeconds));
      assert.equal(typeof value.idToken, 'string'); assert.equal(typeof value.appCheckToken, 'string');
    }
    const count = metrics.wireRequests;
    await identity.get(uids[0]); assert.equal(metrics.wireRequests, count);
    assert.deepEqual(metrics, { wireRequests: 7, signings: 2, signins: 2, lookups: 2, refreshes: 0, appchecks: 1 });
    return { ...metrics };
  });
  assert.deepEqual(hooks(), beforeHooks);
  assert.equal(result.wireRequests, f.upstream.summary().requests);
  assert.equal(f.prepaid.summary().phaseCounts.identity.issued, 7);
  assert.equal(f.upstream.summary().physicalProviderRequests, 0);
  assert.equal(isCapacityK6ProbeIdentity(retained), false);
  await assert.rejects(retained.get(f.contract.uids[0]), /identity-stopped/);
  const text = readFileSync(f.definition.ledgerPath, 'utf8') + readFileSync(f.definition.claimPath, 'utf8') + JSON.stringify(result);
  for (const secret of ['owned-mock-operator', 'owned-refresh-', 'owned-mock', f.upstream.mockConfig.debugToken])
    assert(!text.includes(secret));
});

test('forceRefresh uses the real SDK refresh route and another prepaid identity ticket without resigning', async t => {
  const f = await setup(t);
  await f.run(async ({ identity, metrics }) => {
    const uid = f.contract.uids[0]; await identity.get(uid);
    const value = await identity.get(uid, { forceRefresh: true });
    assert.equal(value.uid, uid);
    assert.deepEqual(metrics, { wireRequests: 5, signings: 1, signins: 1, lookups: 1, refreshes: 1, appchecks: 1 });
    assert.equal(f.upstream.summary().routes.refresh, 1);
  });
  assert.equal(f.prepaid.summary().phaseCounts.identity.issued, 5);
});

test('forged contract, prepaid or upstream capabilities fail before SDK hooks or transport', async t => {
  const f = await setup(t), beforeHooks = hooks(), requests = f.upstream.summary().requests;
  for (const args of [[{ ...f.contract }, f.prepaid, f.upstream],
    [f.contract, { ...f.prepaid }, f.upstream], [f.contract, f.prepaid, { ...f.upstream }]]) {
    await assert.rejects(withCapacityK6ProbeIdentity(...args, async () => assert.fail('must not enter')),
      /owner-binding|required|funding/);
    assert.deepEqual(hooks(), beforeHooks); assert.equal(f.upstream.summary().requests, requests);
  }
  assert.equal(isCapacityK6ProbeIdentity({ get: () => {} }), false);
});

test('process-global SDK hook ownership rejects a nested scope without replacing the outer owner', async t => {
  const f = await setup(t), initial = hooks();
  await f.run(async ({ identity }) => {
    const scoped = hooks();
    await assert.rejects(f.run(async () => assert.fail('nested callback')), /scope-already-active/);
    assert.deepEqual(hooks(), scoped);
    assert.equal((await identity.get(f.contract.uids[0])).uid, f.contract.uids[0]);
  });
  assert.deepEqual(hooks(), initial);
});

test('an unexpected SDK route stops funding before any wire and always restores fetch/provider', async t => {
  const f = await setup(t), beforeHooks = hooks();
  await assert.rejects(f.run(async () => {
    await globalThis.fetch('https://example.invalid/credentials', { method: 'POST', body: '{}' });
  }), /route-refused/);
  assert.equal(f.prepaid.summary().status, 'stopped'); assert.equal(f.upstream.summary().requests, 0);
  assert.equal(f.prepaid.summary().phaseCounts.identity.issued, 0); assert.deepEqual(hooks(), beforeHooks);
});

test('a foreign UID and an unknown refresh token cannot request signing or SDK wire work', async t => {
  for (const kind of ['uid', 'refresh']) {
    const f = await setup(t);
    await assert.rejects(f.run(async ({ identity }) => {
      if (kind === 'uid') await identity.get('it_business');
      else await globalThis.fetch('https://securetoken.googleapis.com/v1/token?key=' + f.upstream.mockConfig.apiKey,
        { method: 'POST', body: 'grant_type=refresh_token&refresh_token=unknown-owned-token' });
    }), /binding-required|refresh-owner-mismatch/);
    assert.equal(f.upstream.summary().requests, 0); assert.equal(f.prepaid.summary().phaseCounts.identity.issued, 0);
  }
});

test('a lost signing response remains charged, stops all SDK follow-ups and cannot be retried', async t => {
  const f = await setup(t, { route: 'sign', kind: 'disconnect', once: true }), beforeHooks = hooks();
  await f.run(async ({ identity, metrics }) => {
    await assert.rejects(identity.get(f.contract.uids[0]), /wire-uncertain/);
    await assert.rejects(identity.get(f.contract.uids[0]), /stopped/);
    assert.equal(metrics.wireRequests, 1);
  });
  assert.equal(f.upstream.summary().requests, 1); assert.equal(f.upstream.summary().routes.signin, 0);
  assert.equal(f.prepaid.summary().phaseCounts.identity.issued, 1);
  assert.equal(f.prepaid.summary().unresolvedWorkTickets, 1);
  assert.equal(f.prepaid.summary().status, 'stopped'); assert.deepEqual(hooks(), beforeHooks);
});

test('expired sign-in token fails before SDK lookup or implicit refresh, with no wire after failure', async t => {
  const f = await setup(t, { route: 'signin', kind: 'expired-token', once: true });
  await f.run(async ({ identity, metrics }) => {
    await assert.rejects(identity.get(f.contract.uids[0]), /identity-/);
    assert.equal(metrics.signings, 1); assert.equal(metrics.signins, 1);
    // Auth itself requests App Check before sign-in. That is a real, counted
    // prerequisite, not a follow-up after the rejected sign-in response.
    assert.equal(metrics.lookups, 0); assert.equal(metrics.refreshes, 0); assert.equal(metrics.appchecks, 1);
    const failedRequests = metrics.wireRequests;
    await assert.rejects(identity.get(f.contract.uids[1]), /stopped/);
    assert.equal(metrics.wireRequests, failedRequests);
  });
  assert.equal(f.upstream.summary().requests, 3); assert.equal(f.prepaid.summary().status, 'stopped');
});

test('an identity from another funded run with the same project and UIDs cannot be used by a different bridge', async t => {
  const first = await setup(t), second = await setup(t);
  assert.deepEqual(first.contract.uids, second.contract.uids);
  assert.notEqual(first.contract.digest, second.contract.digest);
  await first.run(async ({ identity }) => {
    assert.equal(validateCapacityK6ProbeIdentity(identity, first.contract, first.prepaid, first.upstream), identity);
    assert.throws(() => validateCapacityK6ProbeIdentity(identity, second.contract, second.prepaid, second.upstream), /owner-binding-required/);
    assert.throws(() => validateCapacityK6ProbeIdentity({ ...identity }, first.contract, first.prepaid, first.upstream), /owner-binding-required/);
    assert.equal(first.upstream.summary().requests, 0); assert.equal(second.upstream.summary().requests, 0);
    await identity.get(first.contract.uids[0]);
  });
  assert.equal(second.prepaid.summary().phaseCounts.identity.issued, 0);
});

test('wrong Auth project/UID or App Check app/expiry stops the SDK before any later exchange', async t => {
  for (const [route, kind] of [['signin', 'wrong-project'], ['signin', 'wrong-uid'],
    ['appcheck', 'wrong-app'], ['appcheck', 'expired-token'], ['refresh', 'wrong-uid'], ['refresh', 'wrong-project']]) {
    const f = await setup(t, { route, kind, once: true }), beforeHooks = hooks();
    await f.run(async ({ identity, metrics }) => {
      if (route === 'refresh') await identity.get(f.contract.uids[0]);
      await assert.rejects(identity.get(f.contract.uids[0], { forceRefresh: route === 'refresh' }), /identity-/);
      const failedRequests = metrics.wireRequests;
      await assert.rejects(identity.get(f.contract.uids[1]), /stopped/);
      assert.equal(metrics.wireRequests, failedRequests);
      assert.equal(f.upstream.summary().requests, failedRequests);
    });
    assert.equal(f.prepaid.summary().status, 'stopped'); assert.deepEqual(hooks(), beforeHooks);
    assert.equal(f.upstream.summary().physicalProviderRequests, 0);
  }
});

test('external STOP and an already aborted request prevent every later wire without refunding the allocation', async t => {
  for (const abortInstead of [false, true]) {
    const f = await setup(t), charge = f.prepaid.summary().chargedCostMicros;
    await f.run(async ({ identity }) => {
      const controller = new AbortController();
      if (abortInstead) controller.abort(); else f.prepaid.stop('unit-external-stop');
      await assert.rejects(identity.get(f.contract.uids[0], { signal: controller.signal }), /stopped|funding/);
    });
    assert.equal(f.upstream.summary().requests, 0);
    assert.equal(f.prepaid.summary().chargedCostMicros, charge);
  }
});

test('aborting in-flight SDK preparation settles uncertainty and restores hooks without another send', async t => {
  const f = await setup(t, { route: 'sign', kind: 'delay', once: true, delayMs: 100 }), beforeHooks = hooks();
  await f.run(async ({ identity, metrics }) => {
    const controller = new AbortController();
    const request = identity.get(f.contract.uids[0], { signal: controller.signal });
    const timer = setTimeout(() => controller.abort(), 20);
    try { await assert.rejects(request, /identity-/); } finally { clearTimeout(timer); }
    assert.equal(metrics.wireRequests, 1);
    await assert.rejects(identity.get(f.contract.uids[1]), /stopped/);
  });
  assert.equal(f.prepaid.summary().status, 'stopped'); assert.deepEqual(hooks(), beforeHooks);
});

test('even a callback failure closes all apps and restores the original process-global fetch hooks', async t => {
  const f = await setup(t), beforeHooks = hooks(); let retained;
  await assert.rejects(f.run(async ({ identity }) => {
    retained = identity; await identity.get(f.contract.uids[0]); throw Error('unit-callback-failed');
  }), /unit-callback-failed/);
  assert.equal(f.prepaid.summary().status, 'stopped'); assert.deepEqual(hooks(), beforeHooks);
  assert.equal(isCapacityK6ProbeIdentity(retained), false);
});
