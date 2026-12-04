// Owned local test evidence and HTTP responses. Never a live inventory proof.
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, createCapacityK6LiveBootstrapAuthorization,
  createCapacityK6LiveAuthorization, capacityK6LiveSeed } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveOwnedMock, createCapacityK6LiveUpstream } from './cloud_capacity_k6_live_transport.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { packFeedReply } from '../functions/feed_wire.js';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = value => encode({ alg: 'none' }) + '.' + encode(value) + '.owned-live-test';
const claims = value => JSON.parse(Buffer.from(value.split('.')[1], 'base64url'));
let counter = 0;
export async function setupCapacityK6LiveTest(t, { fault = null, source = 'b'.repeat(40), runId } = {}) {
  const fixture = createCapacityPreparedFixture({ deferCampaign: true });
  let prepaid, upstream, ownedMock;
  t.after(async () => { try { upstream?.close(); await ownedMock?.close(); } finally { prepaid?.close(); await fixture.dispose(); } });
  const profile = createCapacityK6Profile({ source, runId: runId ?? 'live-owned-test-' + counter++ }, hash);
  const campaign = createCapacityCampaignDefinition({ ...fixture.definition, source, runId: profile.runId, evidence: fixture.evidence });
  const definition = createCapacityK6LiveDefinition(profile, campaign, {
    projectId: 'shoutout-capacity-20261201', projectNumber: '256947301604',
    ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' },
    pricingDigest: 'a'.repeat(64), inventoryDigest: 'b'.repeat(64), boundsEvidenceDigest: 'c'.repeat(64),
  });
  prepaid = initializeCapacityK6LivePrepaid(definition); const proof = prepaid.claim();
  const bootstrap = createCapacityK6LiveBootstrapAuthorization(definition, prepaid, proof);
  const appId = '1:256947301604:web:0123456789abcdef01234567';
  const serverEnvelope = capacityK6LiveServerEnvelope({ source, appId, runId: profile.runId, manifestDigest: definition.digest,
    uidPrefix: bootstrap.uidPrefix, uids: bootstrap.uids, openedAt: prepaid.summary().fundedAt });
  const cap = createCapacityK6LiveAuthorization(definition, prepaid, proof,
    { appId, serverEnvelopeDigest: serverEnvelope.run.digest });
  const seeds = new Map(), mockIdentities = new Set(cap.uids), observations = []; let faultUsed = false;
  const idToken = (uid, kind) => jwt({ sub: kind === 'wrong-uid' ? cap.uids[(cap.uids.indexOf(uid) + 1) % 100] : uid,
    user_id: uid, aud: kind === 'wrong-project' ? 'foreign-project' : cap.project,
    iss: 'https://securetoken.google.com/' + cap.project, email: uid + '@example.invalid', email_verified: true,
    auth_time: Math.floor(Date.now() / 1000), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + (kind === 'expired' ? -60 : 3600),
    firebase: { sign_in_provider: 'custom' } });
  ownedMock = await createCapacityK6LiveOwnedMock(async input => {
    const url = new URL(input.target), body = input.body, headers = input.headers;
    const route = url.pathname.endsWith(':signJwt') ? 'sign' : url.pathname.endsWith(':signInWithCustomToken') ? 'signin' :
      url.pathname.endsWith(':lookup') ? 'lookup' : url.pathname.endsWith('/v1/token') ? 'refresh' :
      url.pathname.endsWith(':exchangeDebugToken') ? 'appcheck' : url.pathname.slice(1);
    const selected = fault && !faultUsed && fault.route === route ? fault : null; if (selected) faultUsed = true;
    const sample = { route, admission: headers['X-Capacity-Run'] ? JSON.parse(headers['X-Capacity-Run']) : null }; observations.push(sample);
    if (selected?.kind === 'disconnect') return { disconnect: true };
    if (selected?.kind === 'redirect') return { status: 302, headers: { location: 'https://example.invalid' }, data: {} };
    let data, uid;
    if (route === 'sign') { data = { signedJwt: jwt(JSON.parse(body.payload)) }; }
    else if (route === 'signin') {
      uid = claims(body.token).uid; if (!mockIdentities.has(uid)) throw Error('owned-identity-absent');
      data = { idToken: idToken(uid, selected?.kind), refreshToken: 'owned-live-refresh-' + uid,
        expiresIn: '3600', localId: uid, isNewUser: false };
    } else if (route === 'lookup') {
      uid = claims(body.idToken).sub; if (!mockIdentities.has(uid)) throw Error('owned-identity-absent');
      data = { users: [{ localId: uid, email: uid + '@example.invalid', emailVerified: true,
        createdAt: String(Date.now()), lastLoginAt: String(Date.now()), providerUserInfo: [] }] };
    } else if (route === 'refresh') {
      uid = new URLSearchParams(input.rawBody).get('refresh_token').replace('owned-live-refresh-', '');
      if (!mockIdentities.has(uid)) throw Error('owned-identity-absent');
      data = { access_token: idToken(uid, selected?.kind), refresh_token: 'owned-live-refresh-' + uid, expires_in: '3600', user_id: uid, project_id: cap.project };
    } else if (route === 'appcheck') {
      data = { token: jwt({ sub: selected?.kind === 'wrong-app' ? 'invalid-app' : cap.appId,
        aud: ['projects/' + cap.projectNumber], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + (selected?.kind === 'expired' ? -60 : 3600) }) };
    } else if (route === 'createShout') {
      const index = Number(body.data.title.replace('Synthetic capacity ', '')), token = claims(headers.Authorization.replace('Bearer ', ''));
      const expected = capacityK6LiveSeed(cap, index, token.iat);
      if (body.data.idempotencyKey !== expected.idempotencyKey || body.data.expectedUserId !== expected.uid) throw Error('owned-seed-mismatch');
      seeds.set(index, { id: expected.shoutId, data: body.data }); data = { result: { shoutId: expected.shoutId } };
    } else if (route === 'getFeedPage') {
      const pageSeeds = [...seeds.values()].slice(0, 50), rows = pageSeeds.map((seed, index) => {
        const bodyVersion = hash(seed.data), selectionVersion = hash({ id: seed.id, index });
        return { id: seed.id, bodyVersion, selectionVersion, frozenContentHash: hash({ id: seed.id }), read: false, distanceKm: index / 100,
          state: { bodyVersion, selectionVersion, expiresAt: Date.now() + 86400000, likeCount: 0, dislikeCount: 0, savesCount: 0, commentsCount: 0 } };
      });
      data = { result: packFeedReply({ version: 2, state: selected?.kind === 'preparing' ? 'preparing' : 'ready', bodyPage: {
        project: selected?.kind === 'wrong-project' ? 'foreign-project' : cap.project, uid: body.data.expectedUserId, token: 'owned-live-page-proof', rows,
        bodies: body.data.cold && selected?.kind !== 'missing-body' ? rows.map((row, index) => ({ id: row.id, bodyVersion: row.bodyVersion,
          body: { title: pageSeeds[index].data.title, text: pageSeeds[index].data.text } })) : [],
      } }) };
    } else throw Error('unexpected-owned-route');
    const responseHeaders = route === 'getFeedPage' || route === 'createShout' ? {
      'x-capacity-source': selected?.kind === 'wrong-source' ? '0'.repeat(40) : cap.source,
      'x-capacity-project': cap.project, 'x-capacity-app': cap.appId,
      'x-capacity-work-wirereadunits': '50', 'x-capacity-work-wirewrites': '1', 'x-capacity-work-wireindexreadbatches': '1',
    } : {};
    if (selected?.kind === 'missing-work') delete responseHeaders['x-capacity-work-wireindexreadbatches'];
    if (selected?.kind === 'stop-before-response') prepaid.stop('owned-stop-after-feed');
    return { status: 200, data, headers: responseHeaders };
  });
  const config = { projectId: cap.project, appId: cap.appId, apiKey: 'A'.repeat(39), debugToken: '11111111-2222-4333-8444-555555555555' };
  upstream = createCapacityK6LiveUpstream(cap, prepaid, config, { ownedMock });
  return { fixture, profile, definition, prepaid, cap, config, upstream, ownedMock, seeds, observations, serverEnvelope,
    mockDataSummary: () => ({ identities: mockIdentities.size, sources: seeds.size }),
    cleanupOwnedData() { seeds.clear(); mockIdentities.clear(); return { identities: mockIdentities.size, sources: seeds.size }; } };
}
