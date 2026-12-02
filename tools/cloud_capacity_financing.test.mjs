import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { CapacityBank } from './cloud_capacity_core.mjs';
import { financeCapacityBootstrap, financedCapacityManagementPort } from './cloud_capacity_financing.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

test('historical requests consume the final shared bank exactly once while retaining unknown responses explicitly', t => {
  const m = testCapacityManifest(), bank = new CapacityBank(m, resolve(testCapacityFolder(t), 'bank')); t.after(() => bank.close());
  const history = [{ id: 'install/0', fingerprint: hash('install0'), state: 'done', responseHash: hash('response') },
    { id: 'install/1', fingerprint: hash('install1'), state: 'uncertain', responseHash: null }];
  const first = financeCapacityBootstrap(bank, history); assert.equal(first.responsesStillHistoricallyUnknown, 1);
  assert.equal(bank.state.totals.attempts, 2); financeCapacityBootstrap(bank, history); assert.equal(bank.state.totals.attempts, 2);
  assert.throws(() => financeCapacityBootstrap(bank, [{ ...history[0], state: 'rejected' }]), /identity-conflict/);
});
test('live management reserves before wire, charges absence as an observation and does not re-send a settled request', async t => {
  const m = testCapacityManifest(), bank = new CapacityBank(m, resolve(testCapacityFolder(t), 'bank')); t.after(() => bank.close());
  let calls = 0;
  const port = financedCapacityManagementPort(bank, { request: async () => { calls++; assert.equal(bank.state.totals.attempts, calls); return { status: 404, data: {} }; } });
  const request = { id: 'inspect/0', api: 'firestore', path: '/owned' };
  assert.equal((await port.request(request)).status, 404); assert.equal(calls, 1);
  await assert.rejects(port.request(request), /readback-before-replay/); assert.equal(calls, 1);
  assert.equal(bank.state.totals.attempts, 1);
});
test('lost management response retains its charge and cannot be automatically repeated under the original ID', async t => {
  const m = testCapacityManifest(), bank = new CapacityBank(m, resolve(testCapacityFolder(t), 'bank')); t.after(() => bank.close());
  let calls = 0; const port = financedCapacityManagementPort(bank, { request: async () => { calls++; throw Error('lost'); } });
  const r = { id: 'inspect/0', api: 'firestore', path: '/owned' };
  await assert.rejects(port.request(r), /lost/); await assert.rejects(port.request(r), /replay-stopped/);
  assert.equal(calls, 1); assert.equal(bank.state.totals.attempts, 1);
});
