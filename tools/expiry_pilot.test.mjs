import assert from 'node:assert/strict';
import test from 'node:test';
import { parseExpiryOptions, inspectExpiryEmulator, validExpiryStatus } from './expiry_pilot.mjs';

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
