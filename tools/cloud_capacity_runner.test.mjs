import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createLocalManifest, runnerDigest, startLocalCapacityFixture, runLocalCapacity } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40);
function manifest(options = {}) { return createLocalManifest({ source, sessions: 1, ...options }); }
function folder(t) {
  const base = resolve(tmpdir()), path = mkdtempSync(resolve(base, 'shoutout-capacity-'));
  t.after(() => { assert.ok(path.startsWith(base + sep)); rmSync(path, { recursive: true, force: true }); });
  return path;
}
async function setup(t, options = {}, faults = {}) {
  const directory = folder(t), m = manifest(options), fixture = await startLocalCapacityFixture(m, directory, faults);
  t.after(() => fixture.close());
  const run = extra => runLocalCapacity(m, { source, directory, capability: fixture.capability, ...extra });
  return { m, directory, fixture, run };
}
function rewriteSealed(path, mutate) {
  const { checksum, ...data } = JSON.parse(readFileSync(path)); mutate(data);
  writeFileSync(path, JSON.stringify({ ...data, checksum: runnerDigest(data) }));
}

test('100 viewers count real promo/body HTTP requests with one shared ledger', async t => {
  const { m, fixture, run } = await setup(t, { sessions: 100, maxDurationMs: 300000 });
  const report = await run({ concurrency: 16 });
  assert.equal(report.status, 'complete'); assert.equal(report.cloudCapacityVerified, false);
  assert.equal(m.plannedLogicalCalls, 1613); assert.equal(m.additionalPromoAndBodyCalls, 500);
  assert.equal(report.reservedAttempts, 2113); assert.equal(report.transport.observedRequests, 2113);
  assert.equal(report.completed, 2113); assert.equal(fixture.receipts(), 2113);
  assert.equal(report.phases['promo-context'], 100); assert.equal(report.phases['body-completion'], 400);
  assert.equal(report.phases['startup-root'], 100); assert.equal(report.phases['startup-home'], 100);
  assert.equal(report.phases['refresh-download'], 100);
  assert.ok(report.transport.peakRequests >= 1 && report.transport.peakRequests <= 16);
  assert.ok(report.transport.requestBytes > 0 && report.samples.every(s => s.responseBytes > 0));
  const totals = m.operations.flat().reduce((a, op) => ({ reads: a.reads + op.units.reads, writes: a.writes + op.units.writes }), { reads: 0, writes: 0 });
  assert.equal(report.reservedReads, totals.reads); assert.equal(report.reservedWrites, totals.writes);
  const repeat = await run(); assert.equal(repeat.transport.observedRequests, 2113);
});

for (const failure of ['before', 'after']) test(`lost response ${failure} commit retries same operation once`, async t => {
  const { m, run, fixture } = await setup(t, {}, { fault: (op, attempt) => op.id === '0:0' && attempt === 1 ? failure : null });
  const r = await run();
  assert.equal(r.status, 'complete'); assert.equal(r.reservedAttempts, m.operations.flat().length + 1);
  assert.equal(r.transport.observedRequests, r.reservedAttempts); assert.equal(fixture.receipts(), r.completed);
  assert.equal(r.reservedReads, m.operations.flat().reduce((n, op) => n + op.units.reads, 3));
});

for (const limits of [{ maxRequests: 2 }, { maxReads: 6 }, { budgetCredits: 2 }, { maxWrites: 1 }])
  test(`shared budget stops without refunds: ${JSON.stringify(limits)}`, async t => {
    const { run, directory } = await setup(t, { sessions: 4, ...limits });
    const r = await run({ concurrency: 4 });
    assert.equal(r.status, 'stopped'); assert.equal(r.stopReason, 'operation-or-credit-budget');
    for (const [k, v] of Object.entries(limits)) {
      const field = { maxRequests: 'reservedAttempts', maxReads: 'reservedReads', maxWrites: 'reservedWrites', budgetCredits: 'syntheticCredits' }[k];
      assert.ok(r[field] <= v);
    }
    const before = readFileSync(resolve(directory, 'ledger.json'), 'utf8');
    await assert.rejects(run(), /explicit-stop-is-terminal/);
    assert.equal(readFileSync(resolve(directory, 'ledger.json'), 'utf8'), before);
  });

test('STOP between durable reservation and send preserves uncertainty, sends nothing', async t => {
  const { run } = await setup(t); const controller = new AbortController();
  const r = await run({ signal: controller.signal, afterReservation: () => controller.abort() });
  assert.equal(r.stopReason, 'manual-stop'); assert.equal(r.reservedAttempts, 1);
  assert.equal(r.transport.observedRequests, 0); assert.equal(r.uncertain, 1);
});

test('STOP while HTTP request is in flight drains workers and forbids new retries', async t => {
  const { run, fixture } = await setup(t, { sessions: 4 }, { delayMs: 100 });
  const controller = new AbortController();
  const pending = run({ concurrency: 4, signal: controller.signal });
  while (fixture.metrics().observedRequests < 4) await new Promise(ok => setTimeout(ok, 5));
  assert.equal(fixture.metrics().peakRequests, 4);
  controller.abort(); const r = await pending;
  assert.equal(r.stopReason, 'manual-stop'); assert.equal(r.reservedAttempts, 4); assert.equal(r.uncertain, 4);
  await new Promise(ok => setTimeout(ok, 120));
  assert.equal(fixture.metrics().observedRequests, 4);
  // Aborting a client cannot revoke work already accepted by a server.
  assert.equal(fixture.receipts(), 4);
});

test('oversight exception and active-time limit fail closed', async t => {
  const first = await setup(t);
  assert.equal((await first.run({ oversight: () => { throw Error('monitor unavailable'); } })).stopReason, 'oversight-lost');
  const ambiguous = await setup(t);
  assert.equal((await ambiguous.run({ oversight: () => Promise.resolve(true) })).stopReason, 'oversight-lost');
  const second = await setup(t, { maxDurationMs: 10 }); let time = 0;
  const r = await second.run({ clock: () => time, afterReservation: () => { time = 10; } });
  assert.equal(r.stopReason, 'time-budget'); assert.equal(r.transport.observedRequests, 0);
});

test('a live owner blocks concurrent and recovery runs', async t => {
  const { run } = await setup(t); let release;
  const gate = new Promise(ok => { release = ok; }); let reserved;
  const ready = new Promise(ok => { reserved = ok; });
  const first = run({ afterReservation: async () => { reserved(); await gate; } });
  await ready;
  await assert.rejects(run(), /runner-owner-active/); await assert.rejects(run({ recoverDeadOwner: true }), /runner-owner-active/);
  release(); assert.equal((await first).status, 'complete');
});

test('unexpected worker failure drains peers before releasing ownership', async t => {
  const { run, directory, fixture } = await setup(t, { sessions: 4 }, { delayMs: 10 });
  await assert.rejects(run({ concurrency: 4, afterReservation: op => { if (op.viewer === 1) throw Error('injected failure'); } }), /injected failure/);
  const before = readFileSync(resolve(directory, 'ledger.json'), 'utf8');
  assert.equal(JSON.parse(before).status, 'stopped'); assert.equal(existsSync(resolve(directory, 'owner.lock')), false);
  const observed = fixture.metrics().observedRequests; await new Promise(ok => setTimeout(ok, 30));
  assert.equal(fixture.metrics().observedRequests, observed); assert.equal(readFileSync(resolve(directory, 'ledger.json'), 'utf8'), before);
});

test('source/digest/schema and owned capability reject arbitrary transport', async t => {
  const { m, run, directory } = await setup(t);
  await assert.rejects(run({ source: 'b'.repeat(40) }), /manifest-source-or-digest/);
  await assert.rejects(run({ capability: { origin: 'https://example.invalid' } }), /owned-local-fixture/);
  const invalid = structuredClone(m); invalid.operations[0][0].units.reads = -1;
  const { digest, ...data } = invalid; invalid.digest = runnerDigest(data);
  await assert.rejects(startLocalCapacityFixture(invalid, directory), /invalid-local-scenario/);
  const changed = structuredClone(m); changed.sessions = 100;
  await assert.rejects(startLocalCapacityFixture(changed, directory), /manifest-source-or-digest/);
  for (const input of [{ budgetCredits: null }, { creditPerAttempt: 0 }, { sessions: 101 }, { maxDurationMs: null }]) assert.throws(() => manifest(input));
});

test('redirect cannot send to another target; retry budget remains bounded', async t => {
  const { run, fixture } = await setup(t, {}, { fault: () => 'redirect' });
  const r = await run(); assert.equal(r.stopReason, 'attempts-exhausted');
  assert.equal(r.reservedAttempts, 3); assert.equal(r.transport.observedRequests, 3); assert.equal(fixture.receipts(), 0);
});

for (const failure of ['invalid', 'oversized']) test(`${failure} confirmation is not treated as success`, async t => {
  const { run } = await setup(t, {}, { fault: () => failure });
  const r = await run(); assert.equal(r.stopReason, 'attempts-exhausted');
  assert.equal(r.completed, 0); assert.equal(r.uncertain, 1); assert.equal(r.reservedAttempts, 3);
});

test('closing the owned fixture aborts transport and prevents late commits', async t => {
  const directory = folder(t), m = manifest();
  const f = await startLocalCapacityFixture(m, directory, { delayMs: 100 });
  const run = runLocalCapacity(m, { source, directory, capability: f.capability });
  while (!f.metrics().observedRequests) await new Promise(ok => setTimeout(ok, 5));
  await f.close(); const r = await run;
  assert.equal(r.stopReason, 'fixture-closed'); assert.equal(r.reservedAttempts, 1);
  await new Promise(ok => setTimeout(ok, 120)); assert.equal(f.receipts(), 0);
});

test('completed checkpoint stays complete after its original deadline without new requests', async t => {
  const { run, fixture } = await setup(t); const first = await run();
  const second = await run({ wallClock: () => Date.now() + 1000000 });
  assert.equal(second.status, 'complete'); assert.equal(second.reservedAttempts, first.reservedAttempts);
  assert.equal(fixture.metrics().observedRequests, first.transport.observedRequests);
});

test('uncertain non-idempotent action is never automatically repeated', async t => {
  const directory = folder(t), m = manifest(); m.operations[0][0].idempotent = false;
  const { digest, ...data } = m; m.digest = runnerDigest(data);
  const f = await startLocalCapacityFixture(m, directory, { fault: () => 'after' }); t.after(() => f.close());
  const r = await runLocalCapacity(m, { source, directory, capability: f.capability });
  assert.equal(r.stopReason, 'unsafe-replay'); assert.equal(r.reservedAttempts, 1); assert.equal(f.receipts(), 1);
});

test('corrupt persisted ledger is refused before any new send', async t => {
  const { run, directory, fixture } = await setup(t); await run();
  const path = resolve(directory, 'ledger.json');
  rewriteSealed(path, data => { data.requests--; });
  const before = fixture.metrics().observedRequests;
  await assert.rejects(run(), /invalid-ledger-reservations/); assert.equal(fixture.metrics().observedRequests, before);
  writeFileSync(path, '{}'); await assert.rejects(run(), /corrupt-checkpoint/);
});

test('transient checkpoint file locks retry locally before transport', async t => {
  const { run } = await setup(t), original = fs.renameSync; let blocked = 0;
  const mock = t.mock.method(fs, 'renameSync', (...args) => {
    if (args[1].endsWith('ledger.json') && blocked++ < 2) throw Object.assign(Error('scanner lock'), { code: 'EPERM' });
    return original(...args);
  });
  syncBuiltinESMExports();
  try { const r = await run(); assert.equal(r.status, 'complete'); assert.equal(r.reservedAttempts, r.transport.observedRequests); }
  finally { mock.mock.restore(); syncBuiltinESMExports(); }
});

test('persistent checkpoint lock fails closed without sending the reserved operation', async t => {
  const { run, fixture, directory } = await setup(t), original = fs.renameSync;
  const mock = t.mock.method(fs, 'renameSync', (...args) => {
    if (args[1].endsWith('ledger.json')) throw Object.assign(Error('persistent lock'), { code: 'EPERM' });
    return original(...args);
  });
  syncBuiltinESMExports();
  try { await assert.rejects(run(), /persistent lock/); assert.equal(fixture.metrics().observedRequests, 0); }
  finally { mock.mock.restore(); syncBuiltinESMExports(); }
  assert.equal(existsSync(resolve(directory, 'owner.lock')), false);
  const second = await setup(t); let writes = 0;
  const late = t.mock.method(fs, 'renameSync', (...args) => {
    if (args[1].endsWith('ledger.json') && ++writes === 2) throw Object.assign(Error('disk failed after response'), { code: 'EIO' });
    return original(...args);
  });
  syncBuiltinESMExports();
  try { await assert.rejects(second.run(), /disk failed after response/); }
  finally { late.mock.restore(); syncBuiltinESMExports(); }
  assert.equal(second.fixture.metrics().observedRequests, 1);
  const checkpoint = JSON.parse(readFileSync(resolve(second.directory, 'ledger.json')));
  assert.equal(checkpoint.status, 'stopped'); assert.equal(checkpoint.outcomes['0:0'].status, 'done');
  assert.equal(checkpoint.samples.length, 1);
});

test('corrupt fixture receipts cannot become accepted confirmations', async t => {
  const directory = folder(t), m = manifest(); const f = await startLocalCapacityFixture(m, directory);
  await runLocalCapacity(m, { source, directory, capability: f.capability }); await f.close();
  rewriteSealed(resolve(directory, 'fixture-receipts.json'), data => { data.receipts['0:0'].payloadHash = 'wrong'; });
  await assert.rejects(startLocalCapacityFixture(m, directory), /invalid-fixture-receipt/);
});

test('real process death resumes durable attempts and receipts without duplicating effects', async t => {
  const directory = folder(t), m = manifest();
  const moduleUrl = new URL('./cloud_capacity_runner.mjs', import.meta.url).href;
  const script = `import { startLocalCapacityFixture, runLocalCapacity } from ${JSON.stringify(moduleUrl)};
    const m = ${JSON.stringify(m)}, directory = ${JSON.stringify(directory)};
    const f = await startLocalCapacityFixture(m, directory);
    await runLocalCapacity(m, { source: m.source, directory, capability: f.capability,
      afterReservation: async op => { if (op.id === '0:1') { process.send('reserved'); await new Promise(() => {}); } } });`;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let errors = ''; child.stderr.on('data', b => { errors += b; });
  const ready = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('child failed: ' + errors); })]);
  assert.equal(ready[0], 'reserved'); const exited = once(child, 'exit'); child.kill(); await exited;
  const checkpoint = JSON.parse(readFileSync(resolve(directory, 'ledger.json')));
  assert.equal(checkpoint.requests, 2); assert.equal(checkpoint.outcomes['0:0'].status, 'done');
  const f = await startLocalCapacityFixture(m, directory); t.after(() => f.close());
  await assert.rejects(runLocalCapacity(m, { source, directory, capability: f.capability }), /runner-owner-active/);
  const r = await runLocalCapacity(m, { source, directory, capability: f.capability, recoverDeadOwner: true });
  assert.equal(r.status, 'complete'); assert.equal(r.reservedAttempts, m.operations.flat().length + 1);
  assert.equal(r.transport.observedRequests, m.operations.flat().length); assert.equal(f.receipts(), r.completed);
});

test('downtime consumes the original wall deadline on restart', async t => {
  const { run, directory } = await setup(t, { maxDurationMs: 1000 }); await run();
  rewriteSealed(resolve(directory, 'ledger.json'), data => {
    data.status = 'running'; data.firstStartedAt -= 2000;
  });
  const r = await run(); assert.equal(r.stopReason, 'time-budget');
});
