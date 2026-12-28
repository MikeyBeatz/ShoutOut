import assert from 'node:assert/strict';
import test from 'node:test';
import { parseExpiryOptions, inspectExpiryEmulator, validExpiryStatus, calibrateExpiryClock } from './expiry_pilot.mjs';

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
  const dev = 'shoutout-dev-46c81', ci = '123', flag = '--client-ready';
  for (const action of ['inspect', 'status', 'seed']) {
    assert.deepEqual(parseExpiryOptions([action, dev, ci, ...(action === 'seed' ? [flag] : [])]), { action, ci });
  }
  for (const args of [['seed', dev, ci], ['seed', dev, ci, flag, 'extra'], ['status', dev, ci, flag],
    ['seed', 'shoutout-production-a1b34', ci, flag], ['seed', dev, 'invalid', flag], ['restart', dev, ci]]) {
    assert.throws(() => parseExpiryOptions(args), /usage/);
  }
  await assert.rejects(inspectExpiryEmulator({ db: { projectId: dev, databaseId: '(default)' } }), /database/);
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
