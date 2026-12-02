import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore } from 'firebase-admin/firestore';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { capacityFixture } from './capacity_current_lab.js';
import { createCapacityWorkGuard, installCapacityRpcMeter } from './capacity_work_guard.js';
import { requireSeedEmulator, observeSeedRpc, measureSeedCase } from './capacity_seed_lab.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
const report = { kind: 'capacity-seed-emulator-diagnostics', version: 1,
  sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree', cloudCapacityVerified: false,
  sourceInputs: Object.fromEntries(['capacity_seed_lab.js', 'capacity_seed_diagnostics.integration.test.js',
    'capacity_current_lab.js', 'capacity_work_guard.js', '../tools/capacity_metrics.mjs'].map(name =>
    [name, createHash('sha256').update(readFileSync(new URL(name, import.meta.url))).digest('hex')])),
  scope: 'Actual SDK and existing writer; synthetic Auth/AppCheck; no external provider. Fresh SDK is not a cold Cloud Run container. GAPIC invocations and logical reads are not a network trace or invoice. Local latency cannot size cloud instances.',
  initialPublicationsPerCase: 1, cases: [], rollbackProbe: null, ambiguousCommitProbe: null };
after(async () => {
  if (raw) await raw.terminate();
  if (process.env.CAPACITY_SEED_REPORT) {
    assert(enabled, 'Seed measurement must use the exact emulator');
    mkdirSync(dirname(process.env.CAPACITY_SEED_REPORT), { recursive: true });
    writeFileSync(process.env.CAPACITY_SEED_REPORT, JSON.stringify(report, null, 2) + '\n');
    assert.equal(report.cases.length, 18); assert(report.rollbackProbe); assert(report.ambiguousCommitProbe);
  }
});

test('a deliberately lost response after a real commit replays the same operation without another source or ledger increment', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 1, actors: 1, authors: 1 });
  await f.put([['capacityControl/current', { v: 1, source: 'a'.repeat(40), revision: 1, mode: 'active' }],
    ['capacityWorkload/current', { v: 1, published: 1, comments: 0, reports: 0 }]]);
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' }); let measured;
  try { measured = await measureSeedCase(f, sdk, { mode: 'guard-ledger', concurrency: 1, primed: true, injectLostCommitResponse: true }); }
  finally { await sdk.terminate(); }
  assert.equal(measured.completed, 0); assert.equal(measured.gapic.syntheticLostCommitResponses, 1);
  assert.equal(measured.verification.committedSources, 1);
  assert.equal(measured.verification.committedWithoutSuccessfulResponse, 1);
  assert.equal(measured.verification.idempotentReplays, 1); assert.equal(measured.verification.ledgerPublished, 2);
  assert.equal(measured.verification.uniqueSourcePerActor, true);
  assert.equal(measured.verification.sourceArchiveThreadCardCoherent, true);
  assert.equal(measured.verification.replayGapic.commitWriteAttempts, 0);
  report.ambiguousCommitProbe = { fault: 'synthetic-response-loss-after-real-emulator-commit', ...measured };
});

test('seed diagnostics refuses live/default projects before a database operation', () => {
  assert.throws(() => requireSeedEmulator({ projectId: 'shoutout-capacity-20261201' }), /emulator-only/);
  assert.throws(() => requireSeedEmulator({ projectId: 'shoutout-dev-46c81' }), /emulator-only/);
});

test('seed compares existing writer, wire guard and shared dataset ledger at1/4/8 with fresh/primed SDK', { skip: !enabled }, async t => {
  for (const mode of ['raw-writer', 'guard-only', 'guard-ledger']) for (const primed of [false, true]) for (const concurrency of [1, 4, 8]) {
    await t.test(`${mode}/${primed ? 'primed' : 'fresh'}/${concurrency}`, async t => {
      const f = await capacityFixture(raw, t, { count: 1, actors: 8, authors: 1 });
      await f.put([['capacityControl/current', { v: 1, source: 'a'.repeat(40), revision: 1, mode: 'active' }],
        ['capacityWorkload/current', { v: 1, published: 1, comments: 0, reports: 0 }]]);
      const sdk = new Firestore({ projectId: 'shoutout-rules-test' });
      let measured;
      try { measured = await measureSeedCase(f, sdk, { mode, primed, concurrency }); }
      finally { await sdk.terminate(); }
      report.cases.push(measured);
      assert.equal(measured.completed + Object.values(measured.errors).reduce((a, b) => a + b, 0), concurrency);
      // This is a diagnosis, not an acceptance gate: zero completions and
      // blocked rollback attempts are findings to retain, not hide or retry.
      for (const code of Object.keys(measured.errors)) assert(['1', '4', '9', '10', 'aborted', 'deadline-exceeded',
        'failed-precondition', 'resource-exhausted'].includes(code), JSON.stringify(measured.errors));
      assert.equal(measured.verification.ledgerPublished, mode === 'guard-ledger' ? 1 + measured.verification.committedSources : 1);
      assert.equal(measured.verification.committedWithoutSuccessfulResponse, measured.verification.committedSources - measured.completed);
      assert.equal(measured.verification.uniqueSourcePerActor, true);
      assert.equal(measured.verification.sourceArchiveThreadCardCoherent, true);
      if (mode === 'guard-ledger') assert(measured.guard.wireWrites >= measured.logicalCoreSdk.committedWrites);
      console.log('CAPACITY_SEED_CASE ' + JSON.stringify({ mode, primed, concurrency, completed: measured.completed, errors: measured.errors }));
    });
  }
});

test('the real SDK best-effort rollback is refused by the unchanged guard after its request deadline', { skip: !enabled }, async t => {
  const ref = raw.doc('capacitySeedDiagnostics/deadline'); await ref.set({ n: 0 });
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' });
  installCapacityRpcMeter(sdk); const rpc = observeSeedRpc(sdk); let monotonic = 0;
  const work = createCapacityWorkGuard(sdk, 'createShout', { allowEmulator: true, monotonic: () => monotonic });
  try {
    await assert.rejects(work.run(() => work.db.runTransaction(async tx => {
      await tx.get(work.db.doc(ref.path)); monotonic = 12001;
      throw Error('capacity-seed-synthetic-after-deadline');
    }, { maxAttempts: 1 })), /synthetic-after-deadline/);
    await new Promise(ok => setImmediate(ok));
    const measured = rpc.snapshot(); assert.equal(measured.blockedRollbacks, 1);
    assert.equal(measured.methods.rollback, 0);
    report.rollbackProbe = { deadlineMillis: 12000, advancedToMillis: monotonic,
      ...measured, productionGuardChanged: false, locksReleasedByIndependentEmulatorDisposal: false };
  } finally {
    await rpc.releaseBlockedTransactions(raw);
    if (report.rollbackProbe) report.rollbackProbe.locksReleasedByIndependentEmulatorDisposal = true;
    rpc.restore(); await sdk.terminate(); await ref.delete();
  }
});
