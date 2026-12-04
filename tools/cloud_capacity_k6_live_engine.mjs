// Native k6 process boundary only. No Firebase credentials or cloud target.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capacityK6Binary } from './cloud_capacity_k6_local.mjs';
import { validateCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { validateCapacityK6ProbeConfig } from './cloud_capacity_k6_probe_profile.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const ownedChildren = new WeakMap();
const maxText = 65536, terminateGraceMs = 2000, killGraceMs = 2000;
function localPath(value) {
  check(typeof value === 'string' && value && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^[/\\]{2}/.test(value) && !/[\r\n]/.test(value),
    'capacity-k6-engine-local-path'); return resolve(value);
}
function freshOutput(value) {
  const file = localPath(value), build = fileURLToPath(new URL('../build', import.meta.url));
  check(existsSync(build) && realpathSync(build) === build, 'capacity-k6-engine-owned-build');
  const part = relative(build, file);
  check(part && part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part) && !existsSync(file), 'capacity-k6-engine-fresh-output');
  let ancestor = dirname(file); while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const physical = relative(build, realpathSync(ancestor));
  check(physical !== '..' && !physical.startsWith('..' + sep) && !isAbsolute(physical), 'capacity-k6-engine-output-junction'); return file;
}
export function evaluateCapacityK6Engine(profile, config, engine) {
  const values = name => engine?.metrics?.[name]?.values;
  const failures = [];
  if (!engine || engine.v !== 1 || engine.kind !== 'capacity-local-k6-protocol-report' || engine.source !== profile.source ||
    engine.runId !== profile.runId || engine.profileDigest !== profile.digest || engine.manifestDigest !== profile.digest ||
    engine.probeDigest !== config.probeDigest || engine.localOnly !== true || engine.executionAllowed !== false ||
    engine.cloudCapacityVerified !== false || engine.actualInvoiceVerified !== false || engine.tokensSent !== false ||
    engine.timingMode !== profile.timingMode || engine.fastFixture !== false || engine.accounts !== 100)
    failures.push('engine-report-binding');
  for (const [name, expected] of [['capacity_k6_attempts', 4448], ['capacity_k6_completed', 4448], ['http_reqs', 4448],
    ['capacity_k6_cold_calls', 100], ['capacity_k6_warm_calls', 4348], ['capacity_k6_contract_errors', 0],
    ['capacity_k6_missed_slots', 0], ['capacity_k6_skipped_iterations', 0]])
    if (values(name)?.count !== expected) failures.push('engine-metric-' + name);
  const dropped = values('dropped_iterations'), droppedAbsent = dropped === undefined;
  if (!droppedAbsent && dropped.count !== 0) failures.push('engine-dropped-iterations');
  const dispatchMax = values('capacity_k6_dispatch_lag_ms')?.max, earlyMax = values('capacity_k6_early_dispatch_ms')?.max;
  if (!Number.isFinite(dispatchMax) || dispatchMax < 0 || dispatchMax > profile.maxDispatchLagMs) failures.push('engine-dispatch-lag');
  if (!Number.isFinite(earlyMax) || earlyMax < 0 || earlyMax > profile.dispatchPrecisionMs) failures.push('engine-early-dispatch');
  if (values('http_req_failed')?.rate !== 0) failures.push('engine-http-failed');
  return { accepted: failures.length === 0, failures, dispatchLagMaxMs: dispatchMax ?? null,
    earlyDispatchMaxMs: earlyMax ?? null, droppedIterations: droppedAbsent ? 0 : dropped.count,
    droppedMetricAbsent: droppedAbsent, httpLatencyMs: values('http_req_duration') ?? null,
    scope: 'Native loopback client metrics only; independent upstream/finance/cleanup acceptance remains required.' };
}

/** Fake process for bounded unit tests. It can never produce native acceptance. */
export function createCapacityK6EngineOwnedChild({ mode = 'complete', summary = null, exitCode = 0, stdout = '', stderr = '' } = {}) {
  check(['complete', 'hang', 'term-resistant', 'never-close', 'spawn-error'].includes(mode) &&
    Number.isInteger(exitCode) && typeof stdout === 'string' && typeof stderr === 'string', 'capacity-k6-engine-owned-child');
  const value = Object.freeze({ ownedLocalOnly: true });
  const capturedSummary = summary === null ? null : JSON.parse(JSON.stringify(summary));
  ownedChildren.set(value, ({ engineFile }) => {
    const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.pid = undefined; child.unref = () => {}; let closed = false;
    const close = (code, signal) => { if (closed) return; closed = true; child.emit('close', code, signal); };
    child.kill = signal => { if (mode === 'never-close' || mode === 'term-resistant' && signal !== 'SIGKILL') return true;
      queueMicrotask(() => close(null, signal)); return true; };
    queueMicrotask(() => {
      child.stdout.write(stdout); child.stderr.write(stderr);
      if (mode === 'spawn-error') { child.emit('error', Error('owned-spawn-failed')); return; }
      if (mode === 'complete') { if (capturedSummary !== null) writeFileSync(engineFile, JSON.stringify(capturedSummary)); close(exitCode, null); }
    }); return child;
  }); return value;
}

export async function runCapacityK6Engine({ profile, config, k6Path, outputDirectory, signal, onStart = () => {}, ownedChild } = {}) {
  validateCapacityK6Profile(profile, hash); validateCapacityK6ProbeConfig(config, hash);
  check(profile.fastFixture === false && hash(config.profile) === hash(profile), 'capacity-k6-engine-original-profile');
  check(typeof onStart === 'function', 'capacity-k6-engine-start-callback');
  check(ownedChild === undefined || ownedChildren.has(ownedChild), 'capacity-k6-engine-genuine-owned-child');
  check(!signal?.aborted, 'capacity-k6-engine-aborted');
  const binary = localPath(k6Path);
  check(ownedChild || existsSync(binary) && byteHash(binary) === capacityK6Binary.sha256, 'capacity-k6-engine-binary-proof');
  const output = freshOutput(outputDirectory); mkdirSync(output, { recursive: true });
  const files = Object.fromEntries(['config.json', 'runtime-config.json', 'engine.json', 'metrics.jsonl', 'engine-stdout.txt', 'engine-stderr.txt']
    .map(name => [name, resolve(output, name)]));
  writeFileSync(files['config.json'], JSON.stringify(config)); writeFileSync(files['runtime-config.json'], '{}');
  const script = fileURLToPath(new URL('./cloud_capacity_k6_probe.js', import.meta.url));
  const environment = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATH'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
  const env = { ...environment, K6_NO_USAGE_REPORT: 'true', CAPACITY_K6_CONFIG: files['config.json'], CAPACITY_K6_REPORT: files['engine.json'] };
  const args = ['run', '--quiet', '--no-usage-report', '--config', files['runtime-config.json'], '--out', 'json=' + files['metrics.jsonl'], script];
  let child, exit = null, failure = null, stdout = '', stderr = '', engine = null, closed = false, termSent = false, killSent = false,
    watchdog, termTimer, killTimer, settle, done = false;
  const startedAt = Date.now();
  const completed = new Promise(ok => { settle = value => { if (!done) { done = true; ok(value); } }; });
  const stop = reason => {
    failure ??= reason;
    if (!child || closed || termSent) return;
    termSent = true; try { child.kill('SIGTERM'); } catch { failure ??= 'capacity-k6-engine-term-failed'; }
    termTimer = setTimeout(() => {
      if (closed) return; killSent = true; try { child.kill('SIGKILL'); } catch { /* Evidence remains unconfirmed. */ }
      killTimer = setTimeout(() => settle(null), killGraceMs);
    }, terminateGraceMs);
  };
  const abort = () => stop('capacity-k6-engine-aborted'); signal?.addEventListener('abort', abort, { once: true });
  try {
    child = ownedChild ? ownedChildren.get(ownedChild)({ engineFile: files['engine.json'], args, env }) :
      spawn(binary, args, { env, windowsHide: true, cwd: dirname(script), stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => { if (stdout.length < maxText) stdout += String(data).slice(0, maxText - stdout.length); });
    child.stderr.on('data', data => { if (stderr.length < maxText) stderr += String(data).slice(0, maxText - stderr.length); });
    child.once('error', () => { failure ??= 'capacity-k6-engine-spawn-failed'; stop(failure); });
    child.once('close', (code, sig) => { closed = true; exit = { code, signal: sig }; settle(exit); });
    watchdog = setTimeout(() => stop('capacity-k6-engine-watchdog'), profile.offeredWindowMs + 60000);
    if (signal?.aborted) abort();
    try { await Promise.race([Promise.resolve(onStart({ startedAt, native: !ownedChild, pid: child.pid ?? null })), completed]); }
    catch { stop('capacity-k6-engine-start-callback-failed'); }
    await completed;
  } catch { failure ??= 'capacity-k6-engine-launch-failed'; stop(failure); if (child) await completed; }
  finally {
    clearTimeout(watchdog); clearTimeout(termTimer); clearTimeout(killTimer); signal?.removeEventListener('abort', abort);
    if (!closed && child) { child.stdout.destroy(); child.stderr.destroy(); child.unref?.(); }
    writeFileSync(files['engine-stdout.txt'], stdout); writeFileSync(files['engine-stderr.txt'], stderr);
  }
  if (existsSync(files['engine.json'])) {
    try { engine = JSON.parse(readFileSync(files['engine.json'], 'utf8')); } catch { failure ??= 'capacity-k6-engine-invalid-summary'; }
  } else failure ??= 'capacity-k6-engine-summary-missing';
  const evaluation = evaluateCapacityK6Engine(profile, config, engine);
  if (!closed) failure ??= 'capacity-k6-engine-termination-unconfirmed';
  if (exit?.code !== 0) failure ??= 'capacity-k6-engine-exit-rejected';
  if (!evaluation.accepted) failure ??= 'capacity-k6-engine-metrics-rejected';
  return { native: !ownedChild, accepted: !ownedChild && failure === null && evaluation.accepted, failure, exit, engine, evaluation,
    startedAt, endedAt: Date.now(), elapsedMs: Date.now() - startedAt,
    termination: { closed, termSent, killSent, failure: closed ? null : 'capacity-k6-engine-termination-unconfirmed' }, files, stdout, stderr,
    binary: ownedChild ? null : capacityK6Binary, binaryVerified: !ownedChild,
    launch: { args, environmentKeys: Object.keys(env).sort(), usageReporting: false, inheritedRuntimeConfig: false },
    executionScope: ownedChild ? 'owned-fake-child; never native proof' : 'native k6, loopback-only client' };
}
