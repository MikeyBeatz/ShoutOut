import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { evaluateCapacityK6Engine, createCapacityK6EngineOwnedChild, runCapacityK6Engine } from './cloud_capacity_k6_live_engine.mjs';

const profile = () => createCapacityK6Profile({ source: 'a'.repeat(40), runId: 'native-engine-owned-test' }, hash);
const config = p => ({ gateOrigin: 'http://127.0.0.1:32123', manifestDigest: p.digest, profile: p,
  project: 'shoutout-capacity-20261201', uids: Array.from({ length: 100 }, (_, i) => 'cap_' + 'b'.repeat(12) + '_' + i), probeDigest: 'c'.repeat(64) });
function summary(p, c) {
  const counts = { capacity_k6_attempts: 4448, capacity_k6_completed: 4448, http_reqs: 4448,
    capacity_k6_cold_calls: 100, capacity_k6_warm_calls: 4348, capacity_k6_contract_errors: 0,
    capacity_k6_missed_slots: 0, capacity_k6_skipped_iterations: 0 };
  return { v: 1, kind: 'capacity-local-k6-protocol-report', source: p.source, runId: p.runId,
    profileDigest: p.digest, manifestDigest: p.digest, probeDigest: c.probeDigest, localOnly: true,
    executionAllowed: false, cloudCapacityVerified: false, actualInvoiceVerified: false, tokensSent: false,
    timingMode: p.timingMode, fastFixture: false, accounts: 100,
    metrics: { ...Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, { values: { count } }])),
      capacity_k6_dispatch_lag_ms: { values: { max: 47 } }, capacity_k6_early_dispatch_ms: { values: { max: 1 } },
      http_req_failed: { values: { rate: 0 } }, http_req_duration: { values: { max: 12, 'p(95)': 3 } } } };
}
function output(t) {
  const build = fileURLToPath(new URL('../build', import.meta.url)); mkdirSync(build, { recursive: true });
  const target = resolve(build, 'k6-engine-unit-' + randomUUID());
  t.after(() => { const part = relative(build, target); assert(part && part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part));
    rmSync(target, { recursive: true, force: true }); }); return target;
}
const run = (t, options = {}) => {
  const p = profile(), c = config(p);
  return runCapacityK6Engine({ profile: p, config: c, k6Path: 'owned-fake-k6', outputDirectory: output(t),
    ownedChild: createCapacityK6EngineOwnedChild({ summary: summary(p, c) }), ...options });
};

test('engine metrics require exact protocol/run/config binding and every fixed opportunity', () => {
  const p = profile(), c = config(p), good = summary(p, c);
  assert.equal(evaluateCapacityK6Engine(p, c, good).accepted, true);
  for (const change of [r => { r.kind = 'other'; }, r => { r.source = 'b'.repeat(40); }, r => { r.probeDigest = 'd'.repeat(64); },
    r => { delete r.metrics.capacity_k6_completed; }, r => { r.metrics.http_reqs.values.count--; },
    r => { r.metrics.capacity_k6_skipped_iterations.values.count = 1; }, r => { r.metrics.capacity_k6_dispatch_lag_ms.values.max = 251; },
    r => { r.metrics.capacity_k6_early_dispatch_ms.values.max = 2; }, r => { r.metrics.http_req_failed.values.rate = .1; }]) {
    const bad = structuredClone(good); change(bad); assert.equal(evaluateCapacityK6Engine(p, c, bad).accepted, false);
  }
  assert.equal(evaluateCapacityK6Engine(p, c, null).accepted, false);
});

test('owned fake child captures bounded output/config but can never count as a pinned native success', async t => {
  const p = profile(), c = config(p);
  const result = await run(t, { ownedChild: createCapacityK6EngineOwnedChild({ summary: summary(p, c), stdout: 'x'.repeat(70000), stderr: 'owned stderr' }) });
  assert.equal(result.native, false); assert.equal(result.accepted, false); assert.equal(result.binaryVerified, false);
  assert.equal(result.evaluation.accepted, true); assert.equal(result.exit.code, 0); assert.equal(result.termination.closed, true);
  assert.equal(result.stdout.length, 65536); assert.equal(readFileSync(result.files['runtime-config.json'], 'utf8'), '{}');
  assert.equal(result.launch.usageReporting, false); assert.equal(result.launch.inheritedRuntimeConfig, false);
  assert(result.launch.args.includes('--no-usage-report')); assert(result.launch.args.includes('--out'));
  assert.deepEqual(result.launch.environmentKeys.filter(key => key.startsWith('K6_')), ['K6_NO_USAGE_REPORT']);
});

test('native mode rejects an unpinned binary before creating output and copied child cannot bypass it', async t => {
  const p = profile(), c = config(p), target = output(t);
  await assert.rejects(runCapacityK6Engine({ profile: p, config: c, k6Path: 'missing-k6.exe', outputDirectory: target }), /binary-proof/);
  assert.equal(existsSync(target), false);
  await assert.rejects(runCapacityK6Engine({ profile: p, config: c, k6Path: 'missing-k6.exe', outputDirectory: target,
    ownedChild: { ...createCapacityK6EngineOwnedChild() } }), /genuine-owned-child/);
  assert.equal(existsSync(target), false);
});

test('exit rejection and an absent native summary remain failures rather than synthesized metrics', async t => {
  const p = profile(), c = config(p);
  const exit = await run(t, { ownedChild: createCapacityK6EngineOwnedChild({ summary: summary(p, c), exitCode: 99 }) });
  assert.equal(exit.exit.code, 99); assert.equal(exit.evaluation.accepted, true); assert.match(exit.failure, /exit-rejected/);
  const missing = await run(t, { ownedChild: createCapacityK6EngineOwnedChild() });
  assert.equal(missing.engine, null); assert.equal(missing.evaluation.dispatchLagMaxMs, null); assert.match(missing.failure, /summary-missing/);
});

test('STOP terminates a hung child even if onStart never resolves', async t => {
  const controller = new AbortController(); const began = Date.now();
  const result = await run(t, { signal: controller.signal, ownedChild: createCapacityK6EngineOwnedChild({ mode: 'hang' }),
    onStart: () => { setTimeout(() => controller.abort(), 5); return new Promise(() => {}); } });
  assert.match(result.failure, /aborted/); assert.equal(result.termination.termSent, true);
  assert.equal(result.termination.closed, true); assert(Date.now() - began < 2000);
});

test('a child resisting SIGTERM is killed after the fixed bounded grace', async t => {
  const controller = new AbortController(); const began = Date.now();
  const result = await run(t, { signal: controller.signal, ownedChild: createCapacityK6EngineOwnedChild({ mode: 'term-resistant' }),
    onStart: () => controller.abort() });
  assert.equal(result.termination.killSent, true); assert.equal(result.termination.closed, true);
  assert(Date.now() - began >= 1900 && Date.now() - began < 6000);
});

test('unconfirmed termination is reported honestly and cannot hang the controller forever', async t => {
  const controller = new AbortController(); const began = Date.now();
  const result = await run(t, { signal: controller.signal, ownedChild: createCapacityK6EngineOwnedChild({ mode: 'never-close' }),
    onStart: () => controller.abort() });
  assert.equal(result.termination.closed, false); assert.match(result.termination.failure, /unconfirmed/);
  assert.equal(result.accepted, false); assert(Date.now() - began < 7000);
});

test('an aborted caller or a changed pacing profile cannot create the engine session', async t => {
  const p = profile(), c = config(p), controller = new AbortController(); controller.abort();
  await assert.rejects(run(t, { signal: controller.signal }), /aborted/);
  const changed = structuredClone(p); changed.periodMs = 1;
  await assert.rejects(run(t, { profile: changed, config: c }), /profile-changed/);
});
