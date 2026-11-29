import test from 'node:test';
import assert from 'node:assert/strict';
import { runScheduledRetention, retentionLogSummary } from './receipt_cleanup_handler.js';
import { preparedGeographyRuntime, geographySecretOptions } from './geography_host_runtime.js';

const db = { projectId: 'shoutout-dev-46c81' };
const base = { moderationQueueEnabled: false, logoEnabled: false, runRetention: async () => ({ state: 'checked' }) };
test('disabled geography mounts no secret and constructs neither DB nor provider even in maintenance', async () => {
  assert.deepEqual(geographySecretOptions, {});
  const untouched = new Proxy({}, { get() { assert.fail('disabled DB'); } });
  assert.equal((await preparedGeographyRuntime(untouched).maintenance()).status, 'off');
  assert.throws(() => preparedGeographyRuntime(untouched, { enabled: 'true' }), /enabled-required/);
  assert.throws(() => preparedGeographyRuntime({ projectId: 'production' }, { enabled: true }), /explicit-dev/);
  const result = await runScheduledRetention(db, { ...base, geographyEnabled: false,
    runGeography: async () => assert.fail('disabled phase') });
  assert.equal(result.geography, undefined);
});
test('shared maintenance preserves old phases and admits geography only before the soft deadline reserve', async () => {
  for (const elapsed of [0, 34999, 35000, 45000, 59000]) {
    let now = 0; const calls = [];
    const result = await runScheduledRetention(db, { ...base, logoEnabled: true, geographyEnabled: true, monotonic: () => now,
      runRetention: async () => { calls.push('retention'); return { state: 'checked' }; },
      runLogo: async () => { calls.push('logo'); now = elapsed; return { status: 'checked' }; },
      runGeography: async (_, options) => { calls.push('geography'); assert.equal(options.workMillis, 10000);
        assert.equal(options.monotonic(), elapsed); return { status: 'checked', steps: 1 }; } });
    assert.deepEqual(calls, elapsed < 35000 ? ['retention', 'logo', 'geography'] : ['retention', 'logo']);
    assert.equal(result.geography.status, elapsed < 35000 ? 'checked' : 'deferred-budget');
  }
});
test('paused/failed parent phases suppress geography; logo-disabled does not suppress enabled geography', async () => {
  for (const state of ['off', 'paused', 'interrupted']) {
    const result = await runScheduledRetention(db, { ...base, geographyEnabled: true, runRetention: async () => ({ state }),
      runGeography: async () => assert.fail('parent suppressed') });
    assert.equal(result.geography, undefined);
  }
  assert.equal((await runScheduledRetention(db, { ...base, geographyEnabled: true,
    runGeography: async () => ({ status: 'paused' }) })).geography.status, 'paused');
  const failed = await runScheduledRetention(db, { ...base, geographyEnabled: true,
    runGeography: async () => { throw Error('private provider URL'); } });
  assert.equal(failed.state, 'interrupted'); assert.equal(failed.geography.needsReview, true);
  assert(!JSON.stringify(failed).includes('private'));
  await assert.rejects(runScheduledRetention(db, { ...base, geographyEnabled: 'true' }), /invalid-/);
});
test('geography logs contain only enum status, validated counts and booleans', () => {
  const result = retentionLogSummary({ state: 'checked', geography: { status: 'private URL', providerCalls: 'secret',
    steps: 2, deleted: -1, needsReview: true, userId: 'secret', location: 'secret', payload: 'secret' } });
  assert.equal(result.geography.status, 'unknown'); assert.equal(result.geography.providerCalls, 0);
  assert.equal(result.geography.deleted, 0); assert.equal(result.geography.steps, 2);
  assert(!JSON.stringify(result).includes('secret')); assert(!JSON.stringify(result).includes('private'));
});
