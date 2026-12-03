import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runnerDigest } from './cloud_capacity_runner.mjs';
import { packFeedReply, unpackFeedReply } from '../functions/feed_wire.js';
import { capacityK6ProfileBasis, capacityK6ProfileCanonicalText, createCapacityK6Profile, validateCapacityK6Profile,
  validateCapacityK6LocalConfig, capacityK6Scenarios, capacityK6DispatchSlot, capacityK6CallbackDisposition, unpackCapacityK6FeedReply,
  validateCapacityK6Reply, capacityK6Utf8Bytes } from './cloud_capacity_k6_profile.mjs';

const input = { source: 'a'.repeat(40), runId: 'local-k6-profile-test' };
const profile = (fastFixture = false) => createCapacityK6Profile({ ...input, fastFixture }, runnerDigest);
const config = () => ({ gateOrigin: 'http://127.0.0.1:32123', manifestDigest: 'b'.repeat(64), profile: profile(),
  project: 'shoutout-capacity-local', uids: Array.from({ length: 100 }, (_, i) => 'local_account_' + i) });
const digest = value => createHash('sha256').update(value).digest('hex');

test('full profile has exactly4448 fixed slots,100 separate preflights and452 non-sendable prepaid reserve slots', () => {
  const p = profile();
  assert.equal(p.accounts, 100); assert.equal(p.rampMs, 120000); assert.equal(p.steadyMs, 600000);
  assert.equal(p.periodMs, 15000); assert.equal(p.offeredWindowMs, 720000); assert.equal(p.measuredOpportunities, 4448);
  assert.equal(p.preflightCalls, 100); assert.equal(p.plannedCalls, 4548); assert.equal(p.maxFeedAttempts, 5000);
  assert.equal(p.measuredColdCalls, 100); assert.equal(p.measuredWarmCalls, 4348);
  assert.equal(p.sessions[0].startMs, 600); assert.equal(p.sessions[99].startMs, 119400);
  assert.equal(p.maxConcurrent, 100); assert.equal(p.maxPerAccountConcurrent, 1);
  assert.equal(p.retries, 0); assert.equal(p.redirects, 0); assert.equal(p.continuationRequests, 0);
  let ramp = 0, steady = 0;
  for (const row of p.sessions) {
    const calls = [];
    for (let t = row.startMs; t < p.offeredWindowMs; t += p.periodMs) { calls.push(t); if (t < p.rampMs) ramp++; else steady++; }
    assert.equal(calls.length, row.slotCount); assert(row.slotCount >= 41 && row.slotCount <= 48);
    const allocations = p.feedAllocations.filter(value => value.account === row.account);
    assert.deepEqual(allocations.map(value => [value.phase, value.attempts]), [['preflight', 1], ['measure', row.slotCount], ['unused-reserve', 49 - row.slotCount]]);
    assert.equal(allocations.reduce((n, value) => n + value.attempts, 0), 50);
  }
  assert.equal(ramp, 448); assert.equal(steady, 4000);
  assert.equal(p.feedAllocations.filter(row => row.phase === 'unused-reserve').reduce((n, row) => n + row.attempts, 0), 452);
  assert.equal(p.localOnly, true); assert.equal(p.executionAllowed, false); assert.equal(p.cloudCapacityVerified, false);
});

test('fast fixture scales time100fold but preserves all accounts, slots and immutable finite allocation semantics', () => {
  const normal = profile(), fast = profile(true);
  assert.equal(fast.timingMode, 'accelerated-fixture'); assert.equal(fast.offeredWindowMs, 7200); assert.equal(fast.periodMs, 150);
  assert.equal(normal.timingMode, 'real-clock'); assert.equal(normal.maxDispatchLagMs, 250); assert.equal(fast.maxDispatchLagMs, 75);
  assert.deepEqual(fast.feedAllocations, normal.feedAllocations);
  for (let i = 0; i < 100; i++) {
    assert.equal(fast.sessions[i].startMs * 100, normal.sessions[i].startMs);
    assert.equal(fast.sessions[i].durationMs * 100, normal.sessions[i].durationMs);
    assert.equal(fast.sessions[i].slotCount, normal.sessions[i].slotCount);
  }
  const scenarios = capacityK6Scenarios(fast);
  assert.equal(Object.keys(scenarios).length, 100);
  for (const [name, row] of Object.entries(scenarios)) {
    assert.match(name, /^session_[0-9]{1,2}$/); assert.equal(row.executor, 'constant-arrival-rate');
    assert.equal(row.rate, 1); assert.equal(row.timeUnit, '150ms'); assert.equal(row.preAllocatedVUs, 1); assert.equal(row.maxVUs, 1);
  }
});

test('profile digest agrees with the existing canonical implementation and binds every fixed field', () => {
  const p = profile();
  assert.equal(validateCapacityK6Profile(p, runnerDigest), p);
  assert.equal(p.digest, digest(capacityK6ProfileCanonicalText(capacityK6ProfileBasis(input))));
  for (const mutate of [row => { row.maxFeedAttempts++; }, row => { row.accounts--; }, row => { row.periodMs++; },
    row => { row.sessions[0].slotCount++; }, row => { row.feedAllocations[0].attempts++; }, row => { row.localOnly = false; },
    row => { row.executionAllowed = true; }, row => { row.tokens = ['not-allowed']; }]) {
    const changed = structuredClone(p); mutate(changed); const { digest: _old, ...basis } = changed; changed.digest = runnerDigest(basis);
    assert.throws(() => validateCapacityK6Profile(changed, runnerDigest), /profile-changed/);
  }
  for (const bad of [{ ...input, durationMs: 1 }, { ...input, source: 'secret' }, { ...input, runId: 'has/token' },
    { ...input, fastFixture: 'true' }]) assert.throws(() => createCapacityK6Profile(bad, runnerDigest), /profile-input/);
});

test('even forged configuration cannot choose a remote URL, credentials, another project or unknown fields', () => {
  const good = config(); assert.equal(validateCapacityK6LocalConfig(good, runnerDigest), good);
  for (const origin of ['https://example.invalid', 'http://localhost:1234', 'http://127.0.0.2:1234', 'http://[::1]:1234',
    'https://127.0.0.1:1234', 'http://127.0.0.1:0', 'http://127.0.0.1:65536', 'http://127.0.0.1:1234/path',
    'http://user:password@127.0.0.1:1234', 'http://127.0.0.1:1234?token=secret']) {
    const bad = config(); bad.gateOrigin = origin; assert.throws(() => validateCapacityK6LocalConfig(bad, runnerDigest), /loopback-only/);
  }
  for (const mutate of [row => { row.token = 'secret'; }, row => { row.project = 'actual-cloud-project'; },
    row => { row.uids[0] = 'aaa.bbb.ccc'; }, row => { row.uids[1] = row.uids[0]; }, row => { row.uids.pop(); }]) {
    const bad = config(); mutate(bad); assert.throws(() => validateCapacityK6LocalConfig(bad, runnerDigest), /local-config|local-scope/);
  }
});

test('absolute slot identity exposes missed opportunities instead of relabeling completion count as offered time', () => {
  const p = profile(), s = p.sessions[0];
  const first = capacityK6DispatchSlot(p, 0, s.startMs);
  assert.equal(first.slot, 0); assert.equal(first.missed, 0); assert.equal(first.dispatchLagMs, 0);
  const afterDrop = capacityK6DispatchSlot(p, 0, s.startMs + 2 * p.periodMs + 37, 0);
  assert.equal(afterDrop.slot, 2); assert.equal(afterDrop.missed, 1); assert.equal(afterDrop.dispatchLagMs, 37);
  assert.equal(capacityK6DispatchSlot(p, 0, afterDrop.actualStartMs, 2).state, 'duplicate');
  assert.equal(capacityK6DispatchSlot(p, 0, s.startMs - 1.01).state, 'early');
  const quantized = capacityK6DispatchSlot(p, 0, s.startMs - 1);
  assert.equal(quantized.slot, 0); assert.equal(quantized.earlyByMs, 1); assert.equal(quantized.actualStartMs, s.startMs - 1);
  assert.equal(capacityK6DispatchSlot(p, 0, p.offeredWindowMs, 2).state, 'closed');
  const closed = capacityK6DispatchSlot(p, 0, p.offeredWindowMs, 2);
  assert.equal(closed.missed, s.slotCount - 3);
});

test('native end callbacks after the final planned slot are classified separately without changing the offered schedule', () => {
  for (const fast of [false, true]) {
    const p = profile(fast);
    const integralCycles = p.sessions.filter(row => row.durationMs % p.periodMs === 0).map(row => row.account);
    assert.deepEqual(integralCycles, [12, 37, 62, 87]);
    let offered = 0;
    for (const row of p.sessions) {
      let previous = -1;
      for (let slot = 0; slot < row.slotCount; slot++) {
        const choice = capacityK6DispatchSlot(p, row.account, row.startMs + slot * p.periodMs, previous);
        assert.equal(capacityK6CallbackDisposition(choice), 'send');
        assert.equal(choice.slot, slot); assert.equal(choice.missed, 0);
        previous = choice.slot; offered++;
      }
      for (const time of [p.offeredWindowMs, p.offeredWindowMs + p.periodMs]) {
        const choice = capacityK6DispatchSlot(p, row.account, time, previous);
        assert.deepEqual(choice, { state: 'closed', missed: 0 });
        assert.equal(capacityK6CallbackDisposition(choice), 'closed-complete');
      }
    }
    assert.equal(offered, 4448);
    assert.equal(p.measuredOpportunities, 4448); assert.equal(p.maxFeedAttempts, 5000);
    assert.equal(p.retries, 0); assert.equal(p.continuationRequests, 0);
  }
});

test('end callbacks with remaining slots and early or duplicate callbacks retain skipped failure classification', () => {
  for (const fast of [false, true]) {
    const p = profile(fast);
    for (const account of [12, 37, 62, 87]) {
      const row = p.sessions[account];
      const missingLast = capacityK6DispatchSlot(p, account, p.offeredWindowMs, row.slotCount - 2);
      assert.deepEqual(missingLast, { state: 'closed', missed: 1 });
      assert.equal(capacityK6CallbackDisposition(missingLast), 'skipped');
      const noneVisited = capacityK6DispatchSlot(p, account, p.offeredWindowMs, -1);
      assert.equal(noneVisited.missed, row.slotCount);
      assert.equal(capacityK6CallbackDisposition(noneVisited), 'skipped');
      const duplicate = capacityK6DispatchSlot(p, account, row.startMs, 0);
      assert.equal(duplicate.state, 'duplicate');
      assert.equal(capacityK6CallbackDisposition(duplicate), 'skipped');
      const early = capacityK6DispatchSlot(p, account, row.startMs - p.dispatchPrecisionMs - 0.1);
      assert.equal(early.state, 'early');
      assert.equal(capacityK6CallbackDisposition(early), 'skipped');
    }
  }
  for (const bad of [null, {}, { state: 'closed' }, { state: 'closed', missed: -1 },
    { state: 'closed', missed: NaN }, { state: 'unknown', missed: 0 }])
    assert.throws(() => capacityK6CallbackDisposition(bad), /callback-input/);
});

function page(cold = true) {
  const rows = Array.from({ length: 50 }, (_, i) => ({ id: i.toString(16).padStart(64, '0'), bodyVersion: digest('body-' + i),
    selectionVersion: digest('selection-' + i), frozenContentHash: digest('content-' + i), read: false, distanceKm: i / 10,
    state: { bodyVersion: digest('body-' + i), selectionVersion: digest('selection-' + i), expiresAt: 1796400000000 } }));
  return { version: 2, state: 'ready', next: null, bodyPage: { project: 'shoutout-capacity-local', uid: 'local_account_0',
    token: 'local-fixture-proof', rows, bodies: cold ? rows.map(row => ({ id: row.id, bodyVersion: row.bodyVersion,
      body: { title: 'Synthetic local fixture', text: 'Žluťoučký 🦉' } })) : [] } };
}
const scope = cold => ({ project: 'shoutout-capacity-local', uid: 'local_account_0', cold });

test('pure decoder matches the real packed codec and cold/warm caches retain only IDs and versions', () => {
  const cold = packFeedReply(page());
  assert.deepEqual(unpackCapacityK6FeedReply(cold), unpackFeedReply(cold));
  const accepted = validateCapacityK6Reply({ result: cold }, scope(true));
  assert.equal(accepted.rows, 50); assert.equal(accepted.bodies, 50); assert.equal(Object.keys(accepted.cache).length, 50);
  assert(!JSON.stringify(accepted).includes('Žluťoučký')); assert(!JSON.stringify(accepted).includes('local-fixture-proof'));
  const warm = validateCapacityK6Reply({ result: packFeedReply(page(false)) }, { ...scope(false), cache: accepted.cache });
  assert.equal(warm.bodies, 0); assert.deepEqual(warm.cache, accepted.cache);
});

test('unknown/preparing/reset/missing bodies or scope changes fail strictly without callbacks or another RPC', () => {
  const cache = validateCapacityK6Reply({ result: packFeedReply(page()) }, scope(true)).cache;
  for (const mutate of [row => { row.state = 'preparing'; row.next = 'never-follow'; }, row => { row.state = 'reset'; },
    row => { row.state = 'unknown'; }, row => { row.bodyPage.bodies.pop(); }, row => { row.bodyPage.uid = 'other'; },
    row => { delete row.bodyPage.bodies[0].body; }, row => { row.bodyPage.bodies[0].body = {}; },
    row => { row.bodyPage.project = 'other'; }, row => { row.bodyPage.rows.pop(); },
    row => { row.bodyPage.rows[1].id = row.bodyPage.rows[0].id; }]) {
    const value = page(); mutate(value);
    assert.throws(() => validateCapacityK6Reply({ result: value }, scope(true)), /capacity-k6-/);
  }
  const warm = page(false); warm.bodyPage.rows[0].bodyVersion = 'unknown-new-body';
  const before = JSON.stringify(cache);
  assert.throws(() => validateCapacityK6Reply({ result: warm }, { ...scope(false), cache }), /missing-body/);
  assert.equal(JSON.stringify(cache), before);
  assert.throws(() => validateCapacityK6Reply({ error: { status: 'OK' }, result: page() }, scope(true)), /callable-reply/);
});

test('body byte observations are UTF-8 bytes rather than character counts', () => {
  for (const value of ['', 'ASCII', 'Žluťoučký 🦉', '\ud800', JSON.stringify({ text: 'Český text 🦉' })])
    assert.equal(capacityK6Utf8Bytes(value), Buffer.byteLength(value, 'utf8'));
});
