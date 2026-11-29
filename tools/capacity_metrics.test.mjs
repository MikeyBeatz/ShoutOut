import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityMeter, measureActions } from './capacity_metrics.mjs';

test('operation meter counts retried attempts and empty queries but commits only final mutations', async () => {
  const ref = { path: 'shouts/synthetic' }, snap = { ref, data: () => ({ title: 'Synthetic' }) };
  const raw = { async runTransaction(run) {
    const tx = { async get() { return snap; }, create() {} };
    await run(tx); return run(tx); // Simulated SDK conflict/retry.
  }, collection() { return { async get() { return { docs: [] }; } }; } };
  const meter = capacityMeter(raw);
  await meter.db.runTransaction(async tx => { await tx.get(ref); tx.create(ref, {}); });
  await meter.db.collection('empty-synthetic-query').get();
  const m = meter.snapshot();
  assert.equal(m.readUnits, 3); assert.equal(m.emptyQueries, 1); assert.equal(m.sourceReads, 2);
  assert.equal(m.attemptedWrites, 2); assert.equal(m.committedWrites, 1); assert.equal(m.retries, 1);
  assert.deepEqual([...meter.paths], [ref.path]);
});

test('failed work remains visible, with no invented successful write or hidden error', async () => {
  const raw = { async runTransaction(run) { return run({ create() {} }); } }, meter = capacityMeter(raw);
  const report = await measureActions(meter, 'failure', [() => meter.db.runTransaction(tx => {
    tx.create({ path: 'fixture/rolled-back' }, {}); throw Object.assign(Error('synthetic'), { code: 'aborted' });
  })]);
  assert.equal(report.completed, 0); assert.equal(report.errors.aborted, 1);
  assert.equal(report.attemptedWrites, 1); assert.equal(report.committedWrites, 0); assert.equal(report.failedTransactions, 1);
  assert.equal(report.latencyMillisLocal.samples, 1);
});
