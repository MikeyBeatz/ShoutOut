import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createCapacityManifest, validateCapacityManifest, capacityPriceProposal, capacitySchedule, CapacityBank } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { testCapacityManifest, testCapacityBank, testCapacitySource } from './cloud_capacity_test_helpers.mjs';
const reserve = (bank, id, extra = {}) => bank.reserve({ id, endpoint: 'getFeedPage', fingerprint: hash(id), ...extra });

test('manifest remains non-executable even with complete mock metadata and proposed prices', () => {
  const missing = createCapacityManifest({ source: testCapacitySource });
  assert.ok(missing.blockers.includes('target-metadata-missing'));
  assert.ok(missing.blockers.includes('request-bounds-missing'));
  const m = testCapacityManifest(); assert.equal(m.executionAllowed, false); assert.equal(m.liveAuthorized, false);
  assert.ok(m.blockers.includes('live-release-off')); assert.doesNotThrow(() => validateCapacityManifest(m));
  for (const change of [m => m.projectId = 'shoutout-dev-46c81', m => m.liveAuthorized = true, m => m.resources.concurrency = 100]) {
    const value = structuredClone(m); change(value); const { digest, ...data } = value; value.digest = hash(data);
    assert.throws(() => validateCapacityManifest(value));
  }
  assert.throws(() => validateCapacityManifest(m, 'b'.repeat(40)));
  const prices = capacityPriceProposal(); assert.equal(prices.spendingAuthorized, false); assert.equal(prices.billingVerified, false);
  assert.ok(Math.abs(prices.arithmetic.totalCzk - 367.2725) < 1e-8); assert.equal(prices.arithmetic.arithmeticFits, true);
});

test('schedule preserves all2113 offers, startup downloads, promo and body completion deterministically', () => {
  const m = testCapacityManifest({ sessions: 100 }), schedule = capacitySchedule(m);
  assert.equal(schedule.length, 2113); assert.equal(new Set(schedule.map(e => e.id)).size, 2113);
  assert.equal(schedule.filter(e => e.phase === 'body-completion').length, 400);
  assert.equal(schedule.filter(e => e.phase.startsWith('startup-')).length, 200);
  assert.deepEqual(capacitySchedule(m), schedule);
  assert.notDeepEqual(capacitySchedule(testCapacityManifest({ sessions: 100, seed: 1 })), schedule);
  assert.ok(schedule.every(e => e.plannedAtMs >= 0 && e.plannedAtMs < 840000));
});

test('shared reservations serialize workers and never refund uncertain attempts', async t => {
  const { bank } = testCapacityBank(t, testCapacityManifest());
  await Promise.all(Array.from({ length: 16 }, async (_, n) => reserve(bank, 'parallel/' + n)));
  assert.equal(bank.state.totals.attempts, 16);
  assert.throws(() => reserve(bank, 'parallel/0'), /in-progress/);
  bank.settle('parallel/0', 'uncertain'); reserve(bank, 'parallel/0');
  assert.equal(bank.state.totals.attempts, 17);
  bank.settle('parallel/0', 'done', hash('result'));
  assert.equal(reserve(bank, 'parallel/0').done, true); assert.equal(bank.state.totals.attempts, 17);
  assert.throws(() => reserve(bank, 'parallel/0', { fingerprint: hash('other') }), /identity-conflict/);
});

test('cold bank reopen keeps reservations, pending identity and exact source; alive owner blocks another', t => {
  const m = testCapacityManifest(), { bank, file } = testCapacityBank(t, m);
  reserve(bank, 'pending');
  assert.throws(() => new CapacityBank(m, file, { recoverDeadOwner: true }), /owner-active/);
  bank.close(); const resumed = new CapacityBank(m, file); t.after(() => resumed.close());
  assert.equal(resumed.state.operations.pending.status, 'uncertain'); reserve(resumed, 'pending');
  assert.equal(resumed.state.totals.attempts, 2);
  resumed.settle('pending', 'done', hash('done')); resumed.complete();
  assert.throws(() => reserve(resumed, 'new'), /not-active/);
});

test('STOP and expired oversight survive restart; heartbeat cannot revive them', t => {
  let time = Date.now(); const m = testCapacityManifest(), { bank, file } = testCapacityBank(t, m, { now: () => time });
  reserve(bank, 'pending'); time += 30000;
  assert.throws(() => bank.heartbeat(), /stopped/); assert.equal(bank.state.stopReason, 'oversight-lost'); bank.close();
  const resumed = new CapacityBank(m, file, { now: () => time }); t.after(() => resumed.close());
  assert.throws(() => reserve(resumed, 'pending'), /not-active/); assert.equal(resumed.state.totals.attempts, 1);
});

test('request upper bounds and cost must be known, valid and reserved before sending', t => {
  assert.throws(() => testCapacityManifest({ bounds: {} }), /incomplete-bounds/);
  const m = testCapacityManifest(), bad = structuredClone(m.bounds); bad.getFeedPage.costMicros = 1;
  assert.throws(() => testCapacityManifest({ bounds: bad }), /invalid-bounds/);
  const huge = testCapacityManifest({}, { reads: 5000001 }), { bank } = testCapacityBank(t, huge);
  assert.throws(() => reserve(bank, 'too-large'), /budget-exhausted/); assert.equal(bank.state.totals.attempts, 0);
  assert.equal(bank.state.stopReason, 'operation-or-cost-budget');
});

test('uncertain mutations cannot retry when not idempotent and attempts remain globally charged', t => {
  const { bank } = testCapacityBank(t, testCapacityManifest());
  reserve(bank, 'unsafe', { retryable: false }); bank.settle('unsafe', 'uncertain');
  assert.throws(() => reserve(bank, 'unsafe', { retryable: false }), /replay-stopped/);
  assert.equal(bank.state.totals.attempts, 1);
});

test('forged/corrupt checkpoint counters fail before new reservations', t => {
  const m = testCapacityManifest(), { bank, file } = testCapacityBank(t, m); reserve(bank, 'x'); bank.close();
  const { checksum, ...data } = JSON.parse(readFileSync(file)); data.totals.reads--;
  writeFileSync(file, JSON.stringify({ ...data, checksum: hash(data) }));
  assert.throws(() => new CapacityBank(m, file), /corrupt-reservations/);
  writeFileSync(file, '{}'); assert.throws(() => new CapacityBank(m, file), /corrupt-checkpoint/);
});
