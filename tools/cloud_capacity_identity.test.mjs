import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createCapacityManifest, CapacityBank, capacityViewerId } from './cloud_capacity_core.mjs';
import { createCapacityLiveAuthorization, liveCapacityBounds } from './cloud_capacity_live.mjs';
import { withCapacityCloudIdentity } from './cloud_capacity_identity.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';

const source = 'a'.repeat(40), p = 'shoutout-capacity-20261201', n = '256947301604', appId = `1:${n}:web:` + 'b'.repeat(22);
const m = () => createCapacityManifest({ source, projectNumber: n, appId, sessions: 100, mock: false, bounds: liveCapacityBounds(),
  ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = claims => encode({ alg: 'none' }) + '.' + encode(claims) + '.owned-mock';
const decode = value => JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8'));
const config = { projectId: p, appId, apiKey: 'A'.repeat(39), debugToken: '11111111-2222-4333-8444-555555555555' };
const authorization = manifest => createCapacityLiveAuthorization(manifest, { pricingDigest: 'a'.repeat(64), inventoryDigest: 'b'.repeat(64), boundsEvidenceDigest: 'c'.repeat(64) });

test('real SDK live route adapter against owned mocks: shared App Check, per-user identity, all wire requests reserved', async t => {
  const manifest = m(), file = resolve(testCapacityFolder(t), 'bank.json'), bank = new CapacityBank(manifest, file);
  t.after(() => bank.close()); let requests = 0;
  const idToken = uid => jwt({ sub: uid, user_id: uid, aud: p, iss: 'https://securetoken.google.com/' + p,
    email: uid + '@example.invalid', email_verified: true, auth_time: Math.floor(Date.now() / 1000),
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, firebase: { sign_in_provider: 'custom' } });
  const network = async (target, options) => {
    requests++; assert(bank.state.totals.attempts >= requests);
    assert.equal(Object.values(bank.state.operations).filter(row => row.status === 'inflight').length >= 1, true);
    const url = new URL(target); let data;
    if (url.hostname === 'iamcredentials.googleapis.com') {
      assert.equal(options.headers.Authorization, 'Bearer private-operator-token');
      const payload = JSON.parse(options.body.payload);
      assert(payload.iss.endsWith('@' + p + '.iam.gserviceaccount.com')); data = { signedJwt: jwt(payload) };
    } else if (url.pathname.endsWith(':signInWithCustomToken')) {
      const uid = decode(options.body.token).uid; data = { idToken: idToken(uid), refreshToken: 'private-refresh-' + uid, expiresIn: '3600', localId: uid, isNewUser: false };
    } else if (url.pathname.endsWith(':lookup')) {
      const uid = decode(options.body.idToken).sub; data = { users: [{ localId: uid, email: uid + '@example.invalid', emailVerified: true,
        createdAt: String(Date.now()), lastLoginAt: String(Date.now()), providerUserInfo: [] }] };
    } else if (url.hostname === 'firebaseappcheck.googleapis.com') {
      assert.equal(options.body.debugToken, config.debugToken);
      data = { token: jwt({ sub: appId, aud: ['projects/' + n], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }), ttl: '3600s' };
    } else throw Error('unexpected-mock-route');
    return { status: 200, data, bytes: JSON.stringify(data).length, headers: {} };
  };
  const previous = globalThis.fetch;
  await withCapacityCloudIdentity(manifest, authorization(manifest), bank, config, async ({ identity, metrics }) => {
    const uids = [capacityViewerId(manifest, 0), capacityViewerId(manifest, 1)];
    const values = await Promise.all(uids.map(uid => identity.get(uid)));
    assert.deepEqual(values.map(row => row.uid), uids); assert.equal(metrics.appchecks, 1);
    const before = requests; await identity.get(uids[0]); assert.equal(requests, before);
    await assert.rejects(identity.get('it_business'), /binding-required/);
    assert.equal(metrics.signings, 2); assert.equal(metrics.signins, 2); assert.equal(metrics.lookups, 2); assert.equal(metrics.wireRequests, 7);
  }, { network, operatorAccessToken: async () => 'private-operator-token' });
  assert.equal(globalThis.fetch, previous);
  const journal = readFileSync(file, 'utf8');
  for (const secret of ['private-operator-token', 'private-refresh-', config.debugToken, 'owned-mock']) assert(!journal.includes(secret));
});

test('lost signing response stops identity exchange without an unsafe retry or SDK escape', async t => {
  const manifest = m(), bank = new CapacityBank(manifest, resolve(testCapacityFolder(t), 'bank.json'));
  t.after(() => bank.close()); let calls = 0;
  await assert.rejects(withCapacityCloudIdentity(manifest, authorization(manifest), bank, config,
    async ({ identity }) => identity.get(capacityViewerId(manifest, 0)), {
      operatorAccessToken: async () => 'private-operator-token', network: async () => { calls++; throw Error('lost'); },
    }), /identity-network-failed/);
  assert.equal(calls, 1); assert.equal(bank.state.status, 'stopped'); assert.equal(bank.state.totals.attempts, 1);
});
