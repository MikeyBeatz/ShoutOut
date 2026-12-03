import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capacityProjectId } from '../functions/capacity_profile.js';
import { packFeedReply } from '../functions/feed_wire.js';
import { capacityViewerId } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { createCapacityK6Profile, validateCapacityK6LocalConfig, capacityK6Scenarios,
  capacityK6DispatchSlot, capacityK6CallbackDisposition, validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { validateCapacityK6ProbeConfig, capacityK6ProbeProject } from './cloud_capacity_k6_probe_profile.mjs';

const identityManifest = { sessions: 100, digest: '0123456789ab' + 'c'.repeat(52) };
const config = fastFixture => {
  const profile = createCapacityK6Profile({ source: 'a'.repeat(40), runId: 'local-probe-profile-test', fastFixture }, hash);
  return { gateOrigin: 'http://127.0.0.1:32123', manifestDigest: profile.digest, profile,
    project: capacityK6ProbeProject, uids: Array.from({ length: 100 }, (_, index) => capacityViewerId(identityManifest, index)),
    probeDigest: 'b'.repeat(64) };
};

test('probe config binds actual capacity scopes while retaining the unchanged pacing/funding profile', () => {
  const value = config(false), before = structuredClone(value);
  assert.equal(capacityK6ProbeProject, capacityProjectId);
  assert.equal(validateCapacityK6ProbeConfig(value, hash), value); assert.deepEqual(value, before);
  assert.equal(value.manifestDigest, value.profile.digest);
  assert.notEqual(value.uids[0].slice(4, 16), value.profile.digest.slice(0, 12));
  assert.equal(value.profile.fixture.project, 'shoutout-capacity-local');
  assert.equal(value.profile.credentialsAllowed, false); assert.equal(value.profile.executionAllowed, false);
  assert.equal(value.profile.cloudCapacityVerified, false);
  assert.equal(value.uids[99], 'cap_0123456789ab_99');
});

test('local and probe config validators remain separate and the old local config is unchanged', () => {
  const value = config(false), old = { gateOrigin: value.gateOrigin, manifestDigest: value.profile.digest,
    profile: value.profile, project: value.profile.fixture.project,
    uids: Array.from({ length: 100 }, (_, account) => 'local_account_' + account) };
  assert.equal(validateCapacityK6LocalConfig(old, hash), old);
  assert.throws(() => validateCapacityK6ProbeConfig(old, hash), /probe-config/);
  assert.throws(() => validateCapacityK6LocalConfig(value, hash), /local-config/);
  const probeWithoutDigest = { ...value }; delete probeWithoutDigest.probeDigest;
  assert.throws(() => validateCapacityK6ProbeConfig(probeWithoutDigest, hash), /probe-config/);
  assert.equal(validateCapacityK6LocalConfig(old, hash), old);
});

test('probe URLs remain exact IPv4 loopback and cannot configure an upstream route or cloud target', () => {
  for (const origin of ['https://127.0.0.1:123', 'http://localhost:123', 'http://127.0.0.2:123',
    'http://[::1]:123', 'http://127.0.0.1:0', 'http://127.0.0.1:65536', 'http://127.0.0.1:123/path',
    'http://127.0.0.1:123?target=cloud', 'http://127.0.0.1:123#x', 'http://user@127.0.0.1:123',
    'https://europe-west3-shoutout-capacity-20261201.cloudfunctions.net', 'https://shoutout-dev-46c81.web.app']) {
    const value = config(false); value.gateOrigin = origin;
    assert.throws(() => validateCapacityK6ProbeConfig(value, hash), /probe-loopback-only/);
  }
  for (const project of ['shoutout-dev-46c81', 'shoutout-production-a1b34', 'shoutout-capacity-local', 'other-project']) {
    const value = config(false); value.project = project;
    assert.throws(() => validateCapacityK6ProbeConfig(value, hash), /probe-scope/);
  }
});

test('credential or arbitrary config fields are rejected before invoking digest or any accessor', () => {
  const sentinel = 'PRIVATE_CREDENTIAL_SENTINEL';
  for (const key of ['idToken', 'appCheckToken', 'Authorization', 'headers', 'credentials', 'target', 'route', 'mode']) {
    const value = config(false); value[key] = sentinel; let called = false;
    assert.throws(() => validateCapacityK6ProbeConfig(value, () => { called = true; throw Error('digest-must-not-run'); }), /probe-config/);
    assert.equal(called, false);
  }
  const hidden = config(false); Object.defineProperty(hidden, 'idToken', { value: sentinel });
  assert.throws(() => validateCapacityK6ProbeConfig(hidden, hash), /probe-config/);
  const symbol = config(false); symbol[Symbol('credential')] = sentinel;
  assert.throws(() => validateCapacityK6ProbeConfig(symbol, hash), /probe-config/);
  const accessor = config(false); let reads = 0;
  Object.defineProperty(accessor, 'project', { enumerable: true, get() { reads++; return capacityProjectId; } });
  assert.throws(() => validateCapacityK6ProbeConfig(accessor, hash), /probe-config/); assert.equal(reads, 0);
});

test('manifest/probe digests and original profile flags cannot be overridden', () => {
  for (const [field, values] of [['manifestDigest', ['c'.repeat(64), '', null]], ['probeDigest', ['', 'G'.repeat(64), null, 123]]]) {
    for (const bad of values) { const value = config(false); value[field] = bad;
      assert.throws(() => validateCapacityK6ProbeConfig(value, hash), /probe-config|probe-scope/); }
  }
  for (const field of ['credentialsAllowed', 'executionAllowed', 'cloudCapacityVerified']) {
    const value = config(false); value.profile[field] = true;
    assert.throws(() => validateCapacityK6ProbeConfig(value, hash), /profile-changed/);
  }
  assert.throws(() => validateCapacityK6ProbeConfig(config(false), undefined), /profile-digest/);
});

test('100 dense capacity UIDs must share the private manifest prefix and exact account positions', () => {
  const mutations = [
    value => { value.uids[2] = value.uids[1]; }, value => { value.uids.reverse(); },
    value => { value.uids[2] = 'cap_ffffffffffff_2'; }, value => { value.uids[0] = 'it_business'; },
    value => { value.uids[0] = 'local_k6_0123456789ab_0'; }, value => { value.uids[0] = 'cap_0123456789AB_0'; },
    value => { value.uids[0] = null; }, value => { value.uids.pop(); },
    value => { value.uids.push('cap_0123456789ab_100'); }, value => { delete value.uids[2]; },
    value => { Object.defineProperty(value.uids, 'token', { value: 'PRIVATE' }); },
  ];
  for (const mutate of mutations) { const value = config(false); mutate(value);
    assert.throws(() => validateCapacityK6ProbeConfig(value, hash), /probe-scope/); }
  const value = config(false); let reads = 0;
  Object.defineProperty(value.uids, '2', { enumerable: true, get() { reads++; return 'cap_0123456789ab_2'; } });
  assert.throws(() => validateCapacityK6ProbeConfig(value, hash), /probe-scope/); assert.equal(reads, 0);
});

test('probe reuses all4448 fixed slots,100 preflights and original no-catchup pacing functions in both timing modes', () => {
  for (const fast of [false, true]) {
    const value = config(fast); validateCapacityK6ProbeConfig(value, hash);
    assert.equal(value.profile.measuredOpportunities, 4448); assert.equal(value.profile.preflightCalls, 100);
    assert.equal(value.profile.retries, 0); assert.equal(value.profile.redirects, 0); assert.equal(value.profile.continuationRequests, 0);
    assert.equal(Object.keys(capacityK6Scenarios(value.profile)).length, 100);
    let seen = 0;
    for (const session of value.profile.sessions) {
      for (let slot = 0; slot < session.slotCount; slot++) {
        const choice = capacityK6DispatchSlot(value.profile, session.account,
          session.startMs + slot * value.profile.periodMs, slot - 1);
        assert.equal(capacityK6CallbackDisposition(choice), 'send'); assert.equal(choice.slot, slot); seen++;
      }
      const end = capacityK6DispatchSlot(value.profile, session.account, value.profile.offeredWindowMs, session.slotCount - 1);
      assert.equal(capacityK6CallbackDisposition(end), 'closed-complete');
      const lost = capacityK6DispatchSlot(value.profile, session.account, value.profile.offeredWindowMs, session.slotCount - 2);
      assert.equal(capacityK6CallbackDisposition(lost), 'skipped'); assert.equal(lost.missed, 1);
    }
    assert.equal(seen, 4448);
  }
});

test('unchanged decoder validates real returned UID/project and transient page proofs with strict cold/warm body reuse', () => {
  const value = config(false), uid = value.uids[17], rows = Array.from({ length: 50 }, (_, index) => ({
    id: 'fixture_' + index, bodyVersion: 'body_' + index, selectionVersion: 'selection_' + index,
    frozenContentHash: 'content_' + index, read: false, distanceKm: index / 100,
    state: { bodyVersion: 'body_' + index, selectionVersion: 'selection_' + index, expiresAt: 2000000000000 } }));
  const reply = cold => ({ result: packFeedReply({ version: 2, state: 'ready', bodyPage: {
    project: value.project, uid, token: 'TRANSIENT_SIGNED_PAGE_PROOF', rows,
    bodies: cold ? rows.map(row => ({ id: row.id, bodyVersion: row.bodyVersion,
      body: { title: 'Synthetic title', text: 'Synthetic protocol body' } })) : [] } }) });
  const first = validateCapacityK6Reply(reply(true), { project: value.project, uid, cold: true });
  assert.equal(first.rows, 50); assert.equal(first.bodies, 50);
  const warm = validateCapacityK6Reply(reply(false), { project: value.project, uid, cold: false, cache: first.cache });
  assert.equal(warm.rows, 50); assert.equal(warm.bodies, 0);
  assert.equal(JSON.stringify(warm.cache).includes('TRANSIENT_SIGNED_PAGE_PROOF'), false);
  assert.equal(JSON.stringify(warm.cache).includes('Synthetic protocol body'), false);
  for (const expected of [{ project: 'shoutout-dev-46c81', uid }, { project: value.project, uid: value.uids[18] }])
    assert.throws(() => validateCapacityK6Reply(reply(true), { ...expected, cold: true }), /first-page-not-ready/);
});

test('new k6 entry preserves original pacing thresholds and sends only bounded loopback protocol metadata', () => {
  const script = readFileSync(new URL('./cloud_capacity_k6_probe.js', import.meta.url), 'utf8'),
    original = readFileSync(new URL('./cloud_capacity_k6.js', import.meta.url), 'utf8');
  const options = text => text.slice(text.indexOf('export const options ='), text.indexOf('// RAM is isolated per native VU.'));
  assert.equal(options(script), options(original));
  assert.match(script, /validateCapacityK6ProbeConfig/); assert.doesNotMatch(script, /validateCapacityK6LocalConfig/);
  assert.match(script, /probeDigest: config\.probeDigest/); assert.match(script, /capacity-local-k6-protocol-report/);
  assert.match(script, /name: 'probe-getFeedPage'/);
  assert.doesNotMatch(script, /https:\/\/|Authorization|idToken|appCheckToken|process\.env/);
  for (const match of script.matchAll(/from ['"]([^'"]+)['"]/g))
    assert.ok(match[1].startsWith('k6/') || ['./cloud_capacity_k6_profile.mjs', './cloud_capacity_k6_probe_profile.mjs'].includes(match[1]));
});
