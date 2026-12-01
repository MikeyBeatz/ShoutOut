import test from 'node:test';
import assert from 'node:assert/strict';
import { testCapacityAdapter, testCapacityManifest, testCapacityBank } from './cloud_capacity_test_helpers.mjs';
import { createCapacityAdapter, cloudCapacityEndpoint } from './cloud_capacity_adapter.mjs';
import { runCapacitySchedule } from './cloud_capacity_schedule.mjs';

test('no URL, fake capability or matching target metadata can activate a live connection', t => {
  const m = testCapacityManifest(), { bank } = testCapacityBank(t, m);
  assert.throws(() => createCapacityAdapter(m, { source: m.source, bank, fixture: { origin: 'https://example.invalid' } }), /live-transport-disabled/);
  assert.ok(cloudCapacityEndpoint(m, 'getFeedPage').includes(m.projectId));
  assert.throws(() => cloudCapacityEndpoint(m, 'deleteShout'));
});

test('real local HTTP callable replay retains identity and charges each transport attempt', async t => {
  const receipts = new Map(); let effects = 0;
  const f = await testCapacityAdapter(t, { handler: async (_, data) => {
    if (!receipts.has(data.id)) receipts.set(data.id, { count: ++effects }); return receipts.get(data.id);
  }, fault: (_, data, attempt) => data.id === 'mutation' && attempt === 1 ? 'after' : null });
  const request = { id: 'mutation', data: { id: 'mutation' }, endpoint: 'toggleShoutSave', viewer: f.viewer(0) };
  const response = await f.adapter.invoke(request); assert.equal(response.result.count, 1); assert.equal(effects, 1);
  assert.equal(f.fixture.metrics().requests, 2); assert.equal(f.bank.state.totals.measureAttempts, 2);
  assert.equal(f.bank.state.totals.lifecycleAttempts, 2); // Auth + App Check, separately charged.
  assert.equal((await f.adapter.invoke(request)).replayed, true); assert.equal(f.fixture.metrics().requests, 2);
});

test('token refresh coalesces same-user concurrency and all exchanges share the bank', async t => {
  let time = Date.now(), lookups = 0;
  const f = await testCapacityAdapter(t, { clock: () => time, resolveUser: async uid => {
    lookups++; return { uid, projectId: 'shoutout-capacity-20261201', emailVerified: true };
  } });
  await Promise.all(Array.from({ length: 16 }, () => f.identity.get(f.viewer(0))));
  assert.equal(lookups, 1); assert.equal(f.bank.state.totals.lifecycleAttempts, 2);
  time += 40000; await Promise.all([f.identity.get(f.viewer(0)), f.identity.get(f.viewer(0))]);
  assert.equal(lookups, 2); assert.equal(f.bank.state.totals.lifecycleAttempts, 4);
  await assert.rejects(f.identity.get('it_business'), /viewer-outside/);
});

for (const fault of ['source', 'redirect']) test(`${fault} response cannot be accepted as a measured result`, async t => {
  const f = await testCapacityAdapter(t, { fault: () => fault });
  await assert.rejects(f.adapter.invoke({ id: 'x', data: {}, endpoint: 'getFeedPage', viewer: f.viewer(0) }));
  assert.equal(f.bank.state.status, 'stopped'); assert.ok(f.fixture.metrics().requests <= 3);
});

test('wrong identity rejects before measurement; request STOP retains uncertainty', async t => {
  const bad = await testCapacityAdapter(t, { resolveUser: async uid => ({ uid, emailVerified: true, projectId: 'foreign-project' }) });
  await assert.rejects(bad.adapter.invoke({ id: 'x', data: {}, endpoint: 'getFeedPage', viewer: bad.viewer(0) }), /identity-mismatch/);
  assert.equal(bad.fixture.metrics().requests, 0);
  const f = await testCapacityAdapter(t, { delayMs: 100 }); const stop = new AbortController();
  const pending = f.adapter.invoke({ id: 'x', data: {}, endpoint: 'getFeedPage', viewer: f.viewer(0) }, stop.signal);
  while (!f.fixture.metrics().requests) await new Promise(ok => setTimeout(ok, 5)); stop.abort();
  await assert.rejects(pending, /stopped/); assert.equal(f.bank.state.operations.x.status, 'uncertain');
});

test('fixed offered schedule completes locally without hiding queue delay or changing times', async t => {
  const f = await testCapacityAdapter(t); let time = 0;
  const result = await runCapacitySchedule(f.manifest, { bank: f.bank, adapter: f.adapter, payload: async event => ({ id: event.id }),
    viewerId: f.viewer, clock: () => time, wait: async () => { time += 1000; await new Promise(ok => setImmediate(ok)); } });
  assert.equal(result.complete, true); assert.equal(result.started, result.offered); assert.equal(result.skipped, 0);
  assert.ok(result.samples.some(s => s.queueLagMs > 0)); assert.equal(result.cloudCapacityVerified, false);
  assert.equal(result.transport.requests, result.offered);
});

test('STOP during offered schedule drains active requests and records unstarted actions', async t => {
  const f = await testCapacityAdapter(t, { delayMs: 100 }); let time = 60000; const stop = new AbortController();
  const pending = runCapacitySchedule(f.manifest, { bank: f.bank, adapter: f.adapter, payload: async event => ({ id: event.id }),
    viewerId: f.viewer, signal: stop.signal, clock: () => time, wait: async () => {
      time += 1000; await new Promise(ok => setTimeout(ok, 1)); if (f.fixture.metrics().requests) stop.abort();
    } });
  const result = await pending; assert.equal(result.complete, false); assert.ok(result.skipped > 0);
  const attempts = f.bank.state.totals.attempts; await new Promise(ok => setTimeout(ok, 120));
  assert.equal(f.bank.state.totals.attempts, attempts);
});

test('STOP during identity acquisition cannot start App Check or measurement afterward', async t => {
  let release, started;
  const gate = new Promise(ok => { release = ok; }), ready = new Promise(ok => { started = ok; });
  const f = await testCapacityAdapter(t, { resolveUser: async uid => {
    started(); await gate; return { uid, projectId: 'shoutout-capacity-20261201', emailVerified: true };
  } });
  const stop = new AbortController();
  const request = f.adapter.invoke({ id: 'x', data: {}, endpoint: 'getFeedPage', viewer: f.viewer(0) }, stop.signal);
  await ready; stop.abort(); release(); await assert.rejects(request);
  assert.equal(f.bank.state.totals.lifecycleAttempts, 1); assert.equal(f.bank.state.totals.measureAttempts, 0);
  assert.equal(f.fixture.metrics().requests, 0); assert.equal(f.bank.state.status, 'stopped');
});

test('restart reports a confirmed action with lost timing without replay or zero latency', async t => {
  const f = await testCapacityAdapter(t); let time = 0;
  const args = { bank: f.bank, adapter: f.adapter, payload: async event => ({ id: event.id }), viewerId: f.viewer,
    clock: () => time, wait: async () => { time += 1000; await new Promise(ok => setImmediate(ok)); } };
  const first = await runCapacitySchedule(f.manifest, args); assert.equal(first.complete, true);
  const expectedRequests = f.fixture.metrics().requests;
  const id = first.samples[0].id; delete f.bank.state.scheduleSamples[id]; f.bank.persist();
  const repeated = await runCapacitySchedule(f.manifest, args);
  assert.equal(repeated.complete, true); assert.equal(repeated.timingMissingAfterRestart, 1);
  assert.equal(repeated.samples.find(s => s.id === id).elapsedMs, null);
  assert.equal(f.fixture.metrics().requests, expectedRequests);
});
