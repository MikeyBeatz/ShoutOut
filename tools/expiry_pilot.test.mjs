import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { parseExpiryOptions, inspectExpiryEmulator, validExpiryStatus, calibrateExpiryClock,
  expiryPaths, classifyOpenExpiry } from './expiry_pilot.mjs';

test('bounded Firestore clock offset survives a repeat, excessive uncertainty and drift stop the probe', () => {
  assert.equal(calibrateExpiryClock([2581, 2668]), 2625);
  assert.equal(calibrateExpiryClock([-2900, -2700]), -2800);
  assert.equal(calibrateExpiryClock([2577, 2654], 2625), 2625);
  for (const bounds of [[0, 2000], [1, 0], [NaN, 0], [Infinity, Infinity]]) {
    assert.throws(() => calibrateExpiryClock(bounds), /clock/);
  }
  assert.throws(() => calibrateExpiryClock([0, 100], 2625), /clock/);
});

test('strict action, target, release and readiness contract, no custom paths or dates', async () => {
  const dev = 'shoutout-dev-46c81', ci = '123', flag = '--client-ready=8c0d12e';
  for (const action of ['inspect', 'status', 'seed']) {
    assert.deepEqual(parseExpiryOptions([action, dev, ci, ...(action === 'seed' ? [flag] : [])]), { action, ci });
  }
  for (const args of [['seed', dev, ci], ['seed', dev, ci, flag, 'extra'], ['status', dev, ci, flag],
    ['seed', dev, ci, '--client-ready'], ['seed', dev, ci, '--client-ready=bb2281f'],
    ['seed', 'shoutout-production-a1b34', ci, flag], ['seed', dev, 'invalid', flag], ['restart', dev, ci]]) {
    assert.throws(() => parseExpiryOptions(args), /usage/);
  }
  await assert.rejects(inspectExpiryEmulator({ db: { projectId: dev, databaseId: '(default)' } }), /database/);
});

test('one distinct fixed pair with both children under A, disjoint from the original pilot', () => {
  const ids = trial => ['A', 'B', 'comment', 'private'].map(slot => createHash('sha256')
    .update(JSON.stringify(['shoutout-dev-46c81', trial, slot])).digest('hex'));
  const [a, b, comment, reply] = ids('expiry-8c0d12e-v2');
  assert.deepEqual(expiryPaths, ['shouts/' + a, 'shouts/' + b, 'shouts/' + a + '/comments/' + comment,
    'shouts/' + a + '/privateReplies/' + reply]);
  assert.ok(ids('expiry-bb2281f-v1').every(old => expiryPaths.every(path => !path.includes(old))));
});

test('an unchanged server snapshot must follow the end of public reads with clock margin on both sides', () => {
  const expiresAtMs = 1800000000000;
  const status = {pilot: '8c0d12e', state: 'elapsed', serverMs: expiresAtMs + 8825, expiresAtMs,
    unchanged: true, roots: [{status: 'active'}, {status: 'active'}], clockVerified: true,
    createdAtMs: expiresAtMs - 900000, archives: 4};
  const report = {phase: 'open', pilot: '8c0d12e', expiresAtMs, msAfter: 2000, publicFinishedAfterMs: 7324,
    secondsRemaining: 90, cacheB: 'miss', txParticipant: 'server', b: 'denied', a: 'denied',
    comment: 'denied', page: 'denied', txA: 'denied', txComment: 'denied', outcome: 'public-denied'};
  assert.equal(classifyOpenExpiry(status, report), 'public-denied');
  for (const key of ['b', 'a', 'comment', 'page', 'txA', 'txComment']) {
    assert.equal(classifyOpenExpiry(status, {...report, [key]: undefined}), 'inconclusive');
    assert.equal(classifyOpenExpiry(status, {...report, [key]: 'server'}), 'inconclusive');
    assert.equal(classifyOpenExpiry(status, {...report, [key]: 'server', outcome: 'public-readable'}), 'public-readable');
  }
  for (const change of [{state: 'open'}, {serverMs: undefined}, {unchanged: false}, {clockVerified: false},
    {createdAtMs: expiresAtMs - 600000}, {archives: 3},
    {roots: [{status: 'active'}, {status: 'expired'}]}, {pilot: 'bb2281f'}, {expiresAtMs: expiresAtMs + 1}]) {
    assert.equal(classifyOpenExpiry({...status, ...change}, report), 'inconclusive');
  }
  for (const change of [{phase: 'fresh'}, {reason: 'interrupted'}, {outcome: 'inconclusive'}, {msAfter: 1500},
    {secondsRemaining: undefined}, {cacheB: 'cache'}, {txParticipant: 'denied'}, {outcome: 'public-readable'},
    {publicFinishedAfterMs: undefined}, {publicFinishedAfterMs: 1999}, {publicFinishedAfterMs: 7325},
    {publicFinishedAfterMs: 10100}, {pilot: undefined}, {expiresAtMs: expiresAtMs - 1}]) {
    assert.equal(classifyOpenExpiry(status, {...report, ...change}), 'inconclusive');
  }
});

test('natural deadline and maintenance are independent, with no reset on delayed status update', () => {
  for (const at of [999, 1000, 1001]) {
    assert.equal(validExpiryStatus('active', 'active', at, 1000), true);
    assert.equal(validExpiryStatus('expired', 'expired', at, 1000), at >= 1000);
    for (const states of [['deleted', 'deleted'], ['expired', 'active'], ['active', 'expired']]) {
      assert.equal(validExpiryStatus(...states, at, 1000), false);
    }
  }
});
