// Explicit local-only generator laboratory. Never creates Firebase identities,
// calls a provider, or grants authority for a cloud experiment.
import { createServer, request } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { packFeedReply } from '../functions/feed_wire.js';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as readCheckpoint } from './cloud_capacity_runner.mjs';
import { createCapacityK6Profile, validateCapacityK6Profile, validateCapacityK6LocalConfig,
  capacityK6LocalUid, validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid, isCapacityPrepaid } from './cloud_capacity_prepaid.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
export const capacityK6Binary = Object.freeze({ version: '2.4.0',
  sha256: '6b68dbae8de12ae761da8722f1a182ee3ff47fe68e829b89e74a2796ded83fcb',
  archiveSha256: 'aaa90b3afc336faf90172c7addf45c4f41305f6f188e3d564f79466e80ac68e3',
  officialRelease: 'https://github.com/grafana/k6/releases/tag/v2.4.0' });
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const ownKeys = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join() === [...names].sort().join();
const safeReason = error => /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-k6-local-failed';
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };
function localPath(value) {
  check(typeof value === 'string' && value.length > 0 && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) &&
    !/^[/\\]{2}/.test(value) && !/[\r\n]/.test(value), 'capacity-k6-local-path');
  return resolve(value);
}
function outputPath(value) {
  const path = localPath(value), workspace = realpathSync(fileURLToPath(new URL('../', import.meta.url))),
    build = resolve(workspace, 'build');
  check(existsSync(build) && realpathSync(build) === build, 'capacity-k6-owned-build-required');
  const rel = relative(build, path);
  check(rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel), 'capacity-k6-owned-output-required');
  let ancestor = dirname(path); while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const physical = realpathSync(ancestor), physicalRel = relative(build, physical);
  check(physicalRel !== '..' && !physicalRel.startsWith('..' + sep) && !isAbsolute(physicalRel), 'capacity-k6-output-junction');
  check(!existsSync(path), 'capacity-k6-fresh-output-required'); return path;
}

export function capacityK6SourceInputs() {
  return ['tools/cloud_capacity_k6.js', 'tools/cloud_capacity_k6_profile.mjs', 'tools/cloud_capacity_k6_local.mjs',
    'tools/cloud_capacity_prepaid.mjs', 'tools/cloud_capacity_campaign.mjs', 'tools/cloud_capacity_runner.mjs',
    'tools/cloud_capacity_live.mjs', 'tools/cloud_capacity_prepared_fixture.mjs', 'functions/feed_wire.js',
    'functions/feed_body_contract.js', 'tools/cloud_capacity_core.mjs', 'tools/cloud_capacity_admission.mjs',
    'tools/cloud_capacity_canonical.mjs', 'functions/capacity_work_guard.js', 'functions/capacity_profile.js'].map(path => ({ path,
      sha256: byteHash(new URL('../' + path, import.meta.url)) }));
}

/** Real current transport packing; deliberately synthetic RAM content. This
 * verifies generator/protocol performance, never Firestore or app capacity. */
export function capacityK6LocalReply(profile, uid, cold, sources, now = Date.now()) {
  const rows = sources.slice(0, 50).map((id, index) => {
    const bodyVersion = hash({ id, content: 'frozen-synthetic' }), selectionVersion = hash({ id, index });
    return { id, bodyVersion, selectionVersion, frozenContentHash: hash({ id }), read: false,
      distanceKm: index / 100, state: { bodyVersion, selectionVersion, expiresAt: now + 86400000,
        likeCount: 0, dislikeCount: 0, savesCount: 0, commentsCount: 0 } };
  });
  return { result: packFeedReply({ version: 2, state: 'ready', next: 'local-only-next-proof',
    bodyPage: { project: profile.fixture.project, uid, token: 'local-only-page-proof', rows,
      bodies: cold ? rows.map(row => ({ id: row.id, bodyVersion: row.bodyVersion,
        body: { title: 'Synthetic local fixture', text: 'Local generator measurement only.' } })) : [] } }) };
}

/** Admission and transport share this process, so no additional proxy HTTP
 * request is hidden from the report. Every actual request obtains a RAM ticket
 * BEFORE the local target constructs its response. */
export async function createCapacityK6LocalGate(profile, prepaid, { fault = null } = {}) {
  validateCapacityK6Profile(profile, hash);
  check(isCapacityPrepaid(prepaid) && prepaid.definition.profileDigest === profile.digest &&
    prepaid.definition.source === profile.source && prepaid.definition.runId === profile.runId &&
    prepaid.summary().claimed && !prepaid.summary().cleanupOnly, 'capacity-k6-funded-profile-required');
  check(fault === null || fault && Number.isInteger(fault.account) && fault.account >= 0 && fault.account < 100 &&
    Object.keys(fault).every(key => ['account', 'delayMs', 'disconnect', 'malformed'].includes(key)) &&
    (fault.delayMs === undefined || Number.isSafeInteger(fault.delayMs) && fault.delayMs >= 0 && fault.delayMs <= 15000) &&
    (fault.disconnect === undefined || typeof fault.disconnect === 'boolean') &&
    (fault.malformed === undefined || typeof fault.malformed === 'boolean'), 'capacity-k6-bounded-fault-required');
  profile = freeze(structuredClone(profile));
  const sources = Array.from({ length: 200 }, (_, index) => hash({ profile: profile.digest, index }));
  const uids = Array.from({ length: 100 }, (_, index) => capacityK6LocalUid(profile, index));
  const seen = new Set(), measuredAccounts = new Set(), activeAccounts = new Set(), rows = [], pending = new Set();
  let peak = 0, active = 0, cleaned = false, closed = false, rejected = 0, cleanupRequests = 0;
  const server = createServer(async (req, res) => {
    let ticket, timer;
    const work = (async () => {
      try {
        check(req.socket.remoteAddress === '127.0.0.1' && req.method === 'POST' &&
          req.headers['content-type'] === 'application/json', 'capacity-k6-gate-request');
        let raw = '';
        for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) <= 4096, 'capacity-k6-gate-size'); }
        const body = JSON.parse(raw);
        if (req.url === '/cleanup') {
          check(ownKeys(body, ['runId', 'manifestDigest']) && body.runId === profile.runId &&
            body.manifestDigest === profile.digest && active === 0, 'capacity-k6-cleanup-scope');
          ticket = prepaid.take({ phase: 'cleanup', endpoint: 'operator.cleanup', account: null });
          cleanupRequests++; sources.length = 0; cleaned = true;
          prepaid.settle(ticket, 'done'); ticket = null;
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ complete: true, remaining: 0 })); return;
        }
        check(req.url === '/getFeedPage' && !cleaned, 'capacity-k6-gate-route');
        const keys = ['runId', 'manifestDigest', 'phase', 'account', 'slot', 'cold'];
        check(ownKeys(body, keys) || ownKeys(body, [...keys, 'runStartedAt']), 'capacity-k6-gate-shape');
        const session = profile.sessions[body.account];
        check(body.runId === profile.runId && body.manifestDigest === profile.digest && session &&
          Number.isInteger(body.account) && body.account >= 0 && body.account < 100 &&
          ['preflight', 'measure'].includes(body.phase) && typeof body.cold === 'boolean', 'capacity-k6-gate-scope');
        check(body.phase === 'preflight' ? body.slot === -1 && body.cold :
          Number.isInteger(body.slot) && body.slot >= 0 && body.slot < session.slotCount,
        'capacity-k6-gate-slot');
        const key = `${body.phase}/${body.account}/${body.slot}`;
        check(!seen.has(key), 'capacity-k6-gate-replay');
        check(!activeAccounts.has(body.account) && active < 100, 'capacity-k6-gate-concurrency');
        check(body.phase === 'preflight' || body.cold === !measuredAccounts.has(body.account), 'capacity-k6-gate-cache-phase');
        ticket = prepaid.take({ phase: body.phase, endpoint: 'getFeedPage', account: body.account });
        seen.add(key); activeAccounts.add(body.account); active++; peak = Math.max(peak, active);
        if (body.phase === 'measure') measuredAccounts.add(body.account);
        const startedAt = Date.now();
        try {
          if (fault?.account === body.account && body.phase === 'measure') {
            if (fault.delayMs) await new Promise(ok => { timer = setTimeout(ok, fault.delayMs); });
            if (fault.disconnect) { req.socket.destroy(); prepaid.settle(ticket, 'uncertain'); ticket = null; return; }
          }
          const result = capacityK6LocalReply(profile, uids[body.account], body.cold, sources, startedAt);
          if (fault?.malformed && body.phase === 'measure' && fault.account === body.account) result.result.state = 'preparing';
          const encoded = JSON.stringify(result);
          prepaid.settle(ticket, 'done'); ticket = null;
          rows.push({ phase: body.phase, account: body.account, slot: body.slot, cold: body.cold,
            startedAt, durationMs: Date.now() - startedAt, responseBytes: Buffer.byteLength(encoded) });
          res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(encoded) }).end(encoded);
        } finally { active--; activeAccounts.delete(body.account); }
      } catch (error) {
        rejected++;
        if (ticket) { try { prepaid.settle(ticket, 'uncertain'); } catch { /* full reservation remains charged */ } }
        if (!res.headersSent && !res.destroyed) res.writeHead(403, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ error: { status: 'FAILED_PRECONDITION', message: safeReason(error) } }));
      } finally { clearTimeout(timer); }
    })();
    pending.add(work); try { await work; } finally { pending.delete(work); }
  });
  server.requestTimeout = 20000; server.headersTimeout = 20000;
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const config = freeze({ gateOrigin: 'http://127.0.0.1:' + server.address().port, manifestDigest: profile.digest,
    profile, project: profile.fixture.project, uids });
  validateCapacityK6LocalConfig(config, hash);
  return { config,
    summary: () => ({ workloadRequests: rows.filter(row => row.phase === 'measure').length,
      preflightRequests: rows.filter(row => row.phase === 'preflight').length, rejectedRequests: rejected,
      cleanupRequests, peakConcurrent: peak, active, remainingSources: sources.length, cleaned,
      missingSlots: profile.measuredOpportunities - rows.filter(row => row.phase === 'measure').length,
      coldResponses: rows.filter(row => row.phase === 'measure' && row.cold).length,
      warmResponses: rows.filter(row => row.phase === 'measure' && !row.cold).length,
      responseBytes: rows.reduce((sum, row) => sum + row.responseBytes, 0), rows: structuredClone(rows) }),
    async close() { if (closed) return; closed = true; server.closeAllConnections();
      await Promise.allSettled([...pending]); await new Promise(ok => server.close(ok)); },
  };
}

// Exact owned loopback only; no fetch redirect, automatic retry or credentials.
export function capacityK6LocalPost(origin, path, body) {
  check(/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin) &&
    ['/getFeedPage', '/cleanup'].includes(path), 'capacity-k6-loopback-only');
  const target = new URL(origin), encoded = JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: target.port, path, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(encoded) } }, res => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; if (Buffer.byteLength(raw) > 1024 * 1024) req.destroy(Error('capacity-k6-reply-size')); });
      res.on('error', fail); res.on('end', () => {
        try { ok({ status: res.statusCode, data: JSON.parse(raw) }); } catch { fail(Error('capacity-k6-invalid-json')); }
      });
    });
    req.setTimeout(15000, () => req.destroy(Error('capacity-k6-request-timeout')));
    req.on('error', fail); req.end(encoded);
  });
}

export function evaluateCapacityK6Local(profile, engine, gate) {
  const values = name => engine?.metrics?.[name]?.values ?? {};
  const failures = [];
  if (!engine || engine.source !== profile.source || engine.runId !== profile.runId ||
    engine.profileDigest !== profile.digest || engine.manifestDigest !== profile.digest ||
    engine.timingMode !== profile.timingMode || engine.localOnly !== true || engine.cloudCapacityVerified !== false)
    failures.push('engine-report-binding');
  const dropped = values('dropped_iterations').count ?? 0;
  const missed = values('capacity_k6_missed_slots').count ?? 0;
  const dispatchMax = values('capacity_k6_dispatch_lag_ms').max;
  const lagLimit = profile.fastFixture ? 75 : 250;
  if (gate.workloadRequests !== profile.measuredOpportunities || gate.missingSlots !== 0) failures.push('missing-opportunities');
  if (gate.preflightRequests !== 100) failures.push('preflight-incomplete');
  if (gate.coldResponses !== 100 || gate.warmResponses !== 4348) failures.push('cold-warm-mismatch');
  if (dropped || missed || (values('capacity_k6_skipped_iterations').count ?? 0)) failures.push('generator-dropped-or-missed');
  if (!Number.isFinite(dispatchMax) || dispatchMax > lagLimit) failures.push('generator-dispatch-lag');
  if ((values('http_reqs').count ?? -1) !== gate.workloadRequests) failures.push('transport-count-mismatch');
  if ((values('http_req_failed').rate ?? 1) !== 0 || (values('capacity_k6_contract_errors').count ?? 1) !== 0 ||
    (values('capacity_k6_completed').count ?? -1) !== profile.measuredOpportunities ||
    (values('capacity_k6_attempts').count ?? -1) !== profile.measuredOpportunities) failures.push('http-or-contract-failed');
  if (gate.rejectedRequests || gate.active || gate.peakConcurrent > 100) failures.push('gate-rejected-or-active');
  return { accepted: failures.length === 0, failures, droppedIterations: dropped, missedSlots: missed,
    dispatchLagMaxMs: dispatchMax ?? null, dispatchLagLimitMs: lagLimit,
    httpLatencyMs: values('http_req_duration'), cloudCapacityVerified: false };
}

/** Always explicit, no default cloud target or automatic workload resume. */
export async function runCapacityK6Local({ k6Path, outputDirectory, source, runId,
  fastFixture = false, fault = null, signal } = {}) {
  k6Path = localPath(k6Path);
  check(existsSync(k6Path) && byteHash(k6Path) === capacityK6Binary.sha256,
    'capacity-k6-binary-proof');
  outputDirectory = outputPath(outputDirectory);
  const sourceInputs = capacityK6SourceInputs();
  mkdirSync(outputDirectory, { recursive: true });
  const profile = createCapacityK6Profile({ source, runId, fastFixture }, hash);
  const fixture = createCapacityPreparedFixture({ deferCampaign: true });
  let definition;
  try {
    const campaign = createCapacityCampaignDefinition({ ...fixture.definition, source, runId, evidence: fixture.evidence });
    definition = createCapacityPrepaidDefinition(profile, campaign);
  } catch (error) { await fixture.dispose(); throw error; }
  let prepaid, gate, child, watchdog, failure = null, engine = null, exit = null, cleanupComplete = false;
  const startedAt = Date.now(), cpuStart = process.cpuUsage(), loop = monitorEventLoopDelay({ resolution: 20 }); loop.enable();
  const stop = () => { try { prepaid?.stop('local-generator-stopped'); }
    catch { failure ??= 'capacity-k6-stop-write-unknown'; } finally { child?.kill(); } };
  const abort = () => stop();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    check(!signal?.aborted, 'capacity-k6-aborted');
    prepaid = initializeCapacityPrepaid(definition); prepaid.claim();
    gate = await createCapacityK6LocalGate(profile, prepaid, { fault });
    for (let account = 0; account < 100; account++) {
      const reply = await capacityK6LocalPost(gate.config.gateOrigin, '/getFeedPage', {
        runId, manifestDigest: profile.digest, phase: 'preflight', account, slot: -1, cold: true });
      check(reply.status === 200, 'capacity-k6-preflight-failed');
      validateCapacityK6Reply(reply.data, { project: gate.config.project, uid: gate.config.uids[account], cold: true });
    }
    const configFile = resolve(outputDirectory, 'config.json'), engineFile = resolve(outputDirectory, 'engine.json'),
      runtimeConfig = resolve(outputDirectory, 'runtime-config.json');
    writeFileSync(configFile, JSON.stringify(gate.config));
    writeFileSync(runtimeConfig, '{}'); // Never inherit a user's cloud/output configuration.
    const environment = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATH'].filter(key => process.env[key])
      .map(key => [key, process.env[key]]));
    const env = { ...environment, K6_NO_USAGE_REPORT: 'true', CAPACITY_K6_CONFIG: configFile,
      CAPACITY_K6_REPORT: engineFile };
    const script = fileURLToPath(new URL('./cloud_capacity_k6.js', import.meta.url));
    let stdout = '', stderr = '';
    child = spawn(k6Path, ['run', '--quiet', '--no-usage-report', '--config', runtimeConfig, '--out',
      'json=' + resolve(outputDirectory, 'metrics.jsonl'), script], { env, windowsHide: true,
      cwd: dirname(script), stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => { if (stdout.length < 65536) stdout += data; });
    child.stderr.on('data', data => { if (stderr.length < 65536) stderr += data; });
    watchdog = setTimeout(stop, profile.offeredWindowMs + 60000);
    exit = await new Promise((ok, fail) => { child.once('error', fail); child.once('close', (code, sig) => ok({ code, signal: sig })); });
    clearTimeout(watchdog); watchdog = null;
    writeFileSync(resolve(outputDirectory, 'engine-stdout.txt'), stdout);
    writeFileSync(resolve(outputDirectory, 'engine-stderr.txt'), stderr);
    if (existsSync(engineFile)) engine = JSON.parse(readFileSync(engineFile, 'utf8'));
    check(exit.code === 0 && engine, 'capacity-k6-engine-rejected');
    const evaluated = evaluateCapacityK6Local(profile, engine, gate.summary());
    check(evaluated.accepted, 'capacity-k6-measured-profile-rejected');
    prepaid.finish();
  } catch (error) { failure ??= safeReason(error); try { prepaid?.stop(failure); } catch { /* unknown write is not a refund */ } }
  finally {
    clearTimeout(watchdog); child?.kill(); signal?.removeEventListener('abort', abort);
    if (gate && prepaid) {
      // Wait for bounded already-issued local work before inventory. No new
      // measured requests are admitted once STOP/finish has been recorded.
      for (let n = 0; gate.summary().active && n < 180; n++) await wait(100);
      try {
        const result = await capacityK6LocalPost(gate.config.gateOrigin, '/cleanup', { runId, manifestDigest: profile.digest });
        check(result.status === 200 && result.data.complete && result.data.remaining === 0, 'capacity-k6-cleanup-failed');
        prepaid.finishCleanup(hash({ sources: 0, runId, profileDigest: profile.digest })); cleanupComplete = true;
      } catch (error) { failure ??= safeReason(error); }
    }
    loop.disable();
  }
  let gateReport, funding, fundingEvidence = null, evaluation, disposalComplete = false;
  try {
    gateReport = gate?.summary() ?? null; funding = prepaid?.summary() ?? null;
    if (prepaid) {
      // Private local witness survives fixture disposal; contains synthetic
      // financial metadata, never credentials or Shout bodies. Publication
      // uses a separate scalar/hash whitelist rather than these local paths.
      fundingEvidence = { definition: prepaid.definition, claim: readCheckpoint(definition.claimPath),
        ledger: readCheckpoint(definition.ledgerPath), historical: Object.fromEntries(
          Object.entries(fixture.evidence).map(([name, row]) => [name, { sha256: byteHash(row.path),
            value: readCheckpoint(row.path) }])) };
    }
    evaluation = gateReport ? evaluateCapacityK6Local(profile, engine, gateReport) : { accepted: false, failures: ['gate-unavailable'] };
    if (hash(sourceInputs) !== hash(capacityK6SourceInputs())) failure ??= 'capacity-k6-source-changed';
  } finally {
    try { await gate?.close(); } finally { try { prepaid?.close(); } finally { await fixture.dispose(); } }
    disposalComplete = true;
  }
  const report = { v: 1, kind: 'capacity-local-k6-generator-report', localOnly: true,
    cloudCapacityVerified: false, actualInvoiceVerified: false, actualAuthAccountsCreated: 0, providerRequests: 0,
    source, sourceInputs, runId, profile, binary: capacityK6Binary,
    timingMode: profile.timingMode, startedAt, endedAt: Date.now(), elapsedMs: Date.now() - startedAt,
    accepted: failure === null && evaluation.accepted && cleanupComplete, failure, engineExit: exit,
    evaluation, funding, fundingEvidence, gate: gateReport, cleanupComplete, disposalComplete,
    host: { cpu: process.cpuUsage(cpuStart), eventLoopMaxMs: loop.max / 1e6,
      eventLoopP99Ms: loop.percentile(99) / 1e6, processUptimeSeconds: performance.now() / 1000 },
    engine, limitations: ['Synthetic loopback target and identities; not app/server/cloud capacity.',
      'Reserved maximum is not an invoice. Original cloud read/index limits do not authorize this new profile.',
      'Reads first-page cold/warm only; no pagination, mutations, B2, movement, promo or browser rendering.'] };
  writeFileSync(resolve(outputDirectory, 'report.json'), JSON.stringify(report, null, 2));
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), [mode, binary, output] = args;
  check(['--local', '--local-fast-fixture'].includes(mode) && binary && output && args.length === 3,
    'usage-local-k6-binary-new-output-directory-required');
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const controller = new AbortController(); process.once('SIGINT', () => controller.abort());
  const report = await runCapacityK6Local({ k6Path: resolve(binary), outputDirectory: resolve(output), source,
    runId: 'local-k6-' + Date.now(), fastFixture: mode === '--local-fast-fixture', signal: controller.signal });
  console.log(JSON.stringify({ accepted: report.accepted, failure: report.failure, elapsedMs: report.elapsedMs,
    workloadRequests: report.gate?.workloadRequests, cleanupComplete: report.cleanupComplete,
    cloudCapacityVerified: false, output: resolve(output) }));
  process.exitCode = report.accepted ? 0 : 1;
}
