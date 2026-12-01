import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore, Timestamp } from 'firebase-admin/firestore';
import { capacityFixture } from './capacity_current_lab.js';
import { createRetentionRuntime, retentionRuntimePolicy } from './retention_runtime.js';
import { createRetentionChildProbe } from './retention_child_probe.js';
import { log } from 'node:console';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (raw) await raw.terminate(); });

test('real retention runner: sustained arrivals, outage, cold restart and completed-pass cooldown', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 1, actors: 1 });
  const probe = createRetentionChildProbe(f.meter.db); t.after(() => probe.close());
  let created = 0, deleted = 0; const samples = [], minute = 60000, week = 7 * 86400000;
  const add = async count => {
    const records = Array.from({ length: count }, () => [`serverOperations/${f.author}-arrival-${created++}`, {
      userId: f.author, action: 'toggleShoutSave', keyVersion: 1,
      createdAt: Timestamp.fromMillis(f.now - week - 1000), expiresAt: Timestamp.fromMillis(f.now - 1000),
    }]);
    await f.put(records);
  };
  const tick = async phase => {
    // Recreate the runtime every invocation: only Firestore holds the cursor.
    f.meter.reset();
    const result = await createRetentionRuntime(f.meter.db, { enabled: true, clock: f.clock, childProbe: probe }).run();
    assert.equal(result.state, 'checked');
    assert(result.phases.receipts.scanned <= 500); assert(result.phases.reads.scanned <= 500);
    deleted += result.phases.receipts.deleted;
    samples.push({ phase, at: f.now, created, deleted, debt: created - deleted,
      receipt: result.phases.receipts, operations: f.meter.snapshot() });
    return result.phases.receipts;
  };
  await add(1001);
  // 600/min exceeds even the nominal500 scanned/min. Actual time limits may
  // lower throughput further; do not turn an emulator timing into cloud capacity.
  for (let n = 0; n < 3; n++) {
    const debtBefore = created - deleted;
    await add(600); await tick('arrivals-over-ceiling');
    assert(created - deleted >= debtBefore + 100); f.now += minute;
  }
  const outageDebt = created - deleted;
  await add(1200); f.now += 2 * minute;
  assert.equal(created - deleted, outageDebt + 1200);
  for (let n = 0; n < 20; n++) {
    const phase = await tick('quiescent-drain-current-cutoff'); f.now += minute;
    if (['complete', 'idle'].includes(phase.state)) break;
  }
  // Arrivals after the frozen pass cutoff remain debt even when that pass is
  // complete. They cannot enter the next pass during the current24h cooldown.
  assert(created > deleted);
  const heldDebt = created - deleted;
  assert.equal((await tick('post-cutoff-debt-during-cooldown')).state, 'idle');
  assert.equal(created - deleted, heldDebt);
  f.now += retentionRuntimePolicy.completedCooldownMillis;
  for (let n = 0; created !== deleted && n < 20; n++) { await tick('next-cutoff-after-cooldown'); f.now += minute; }
  assert.equal(created, deleted, 'Bounded continuation must drain once arrivals cease');
  const completed = await tick('completed-pass');
  assert(['complete', 'idle'].includes(completed.state));
  await add(1); f.now += minute;
  const idle = await tick('new-debt-during-cooldown');
  assert.equal(idle.state, 'idle'); assert.equal(created - deleted, 1);
  f.now += retentionRuntimePolicy.completedCooldownMillis;
  await tick('cooldown-elapsed'); assert.equal(created, deleted);
  log('CAPACITY_RETENTION_ARRIVALS ' + JSON.stringify({
    source: 'current-runtime', wallTimesAreCloudEvidence: false, newPerBusyMinute: 600,
    nominalScannedPerMinute: 500, completedCooldownMillis: retentionRuntimePolicy.completedCooldownMillis,
    created, deleted, finalDebt: created - deleted, samples,
  }));
});
