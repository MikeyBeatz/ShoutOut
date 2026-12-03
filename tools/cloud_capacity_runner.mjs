// Local synthetic harness only. No Firebase SDK, credentials or cloud transport.
import { createServer, request as httpRequest, Agent } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync, openSync, closeSync, unlinkSync, existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { buildCloudCapacityPlan } from './cloud_capacity_plan.mjs';
import { canonicalCapacity } from './cloud_capacity_canonical.mjs';

const legacyCanonical = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
let canonicalComparison = null;
const canonical = value => canonicalComparison?.mode === 'legacy' ? legacyCanonical(value) : canonicalCapacity(value);
/** Local, exclusive comparison scope only. No disk/configuration policy changes. */
export function beginCapacityCanonicalComparison(mode) {
  insist(mode === 'legacy' || mode === 'candidate', 'capacity-canonical-comparison-mode');
  insist(!canonicalComparison, 'capacity-canonical-comparison-active');
  const scope = { mode }; canonicalComparison = scope;
  return Object.freeze({ close() { if (canonicalComparison === scope) canonicalComparison = null; } });
}
let checkpointProbe = null;
const checkpointCounterNames = ['checkpointAttempts', 'checkpointWrites', 'checkpointBytes', 'checkpointFailures',
  'checksumMillis', 'payloadSerializeMillis', 'ioMillis', 'renameRetries'];
const checkpointCounters = () => Object.fromEntries(checkpointCounterNames.map(name => [name, 0]));
const checkpointClass = file => {
  const name = typeof file === 'string' ? file.replaceAll('\\', '/').split('/').at(-1) : '';
  if (/^workflow\.json\.viewer-[0-9]+\.json$/.test(name)) return 'workflow-viewer';
  if (name === 'bank.json.campaign-claim') return 'campaign-claim';
  return ['bank', 'campaign', 'workflow', 'seed', 'stage', 'diagnostic', 'ownership', 'supervision', 'cleanup-escrow',
    'report', 'manifest', 'fixture-receipts', 'ledger'].find(label => name === label + '.json') ?? 'other';
};
function checkpointContext(file) {
  const probe = checkpointProbe;
  if (!probe) return null;
  const label = checkpointClass(file), counters = probe.data.classes[label] ??= checkpointCounters();
  const context = { probe, counters, finished: false };
  addCheckpointCounter(context, 'checkpointAttempts', 1); return context;
}
function addCheckpointCounter(context, key, amount) {
  context.probe.data[key] += amount; context.counters[key] += amount;
}
function failCheckpoint(context) {
  if (!context.finished) { context.finished = true; addCheckpointCounter(context, 'checkpointFailures', 1); }
}
function measuredDigest(value, probe, context = null) {
  const start = performance.now();
  try { return createHash('sha256').update(canonical(value)).digest('hex'); }
  finally {
    const elapsed = performance.now() - start;
    probe.data.digestCalls++; probe.data.digestMillis += elapsed;
    if (context) addCheckpointCounter(context, 'checksumMillis', elapsed);
  }
}
export const runnerDigest = value => checkpointProbe ? measuredDigest(value, checkpointProbe) :
  createHash('sha256').update(canonical(value)).digest('hex');

/** Opt-in local IO observation only. Aggregate in memory; never retain paths,
 * values or hashes, install callbacks, or change checkpoint bytes/ordering.
 * Bytes count successful atomic checkpoint replacements, not failed attempts.
 * digestMillis includes canonical serialization; checksumMillis is its subset.
 */
export function beginCapacityCheckpointProbe() {
  insist(!checkpointProbe, 'capacity-checkpoint-probe-active');
  const probe = { data: { v: 1, kind: 'capacity-local-checkpoint-io', digestCalls: 0, digestMillis: 0,
    ...checkpointCounters(), classes: {} } };
  checkpointProbe = probe;
  return Object.freeze({ snapshot: () => structuredClone(probe.data),
    close() { if (checkpointProbe === probe) checkpointProbe = null; } });
}
const owned = new WeakMap();
const unitCosts = Object.freeze({ getReadStatePage: [3, 0], syncReadBatch: [2, 1],
  getFeedPage: [4, 0], toggleShoutReaction: [3, 2], toggleShoutSave: [3, 2],
  createComment: [4, 3], createShout: [6, 8], createContentReport: [5, 4] });
function insist(ok, message) { if (!ok) throw Error(message); }
function atomicPayload(file, temporary, payload, context) {
  writeFileSync(temporary, payload);
  for (let attempt = 0; ; attempt++) {
    try { renameSync(temporary, file); return; }
    catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 10) throw error;
      // Short-lived Windows scanner/editor handles must not turn a durable write into a send.
      if (context) addCheckpointCounter(context, 'renameRetries', 1);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
}
function atomic(file, value, context = checkpointContext(file)) {
  if (!context) { atomicPayload(file, file + '.tmp', JSON.stringify(value), null); return; }
  try {
    const temporary = file + '.tmp';
    let payload, start = performance.now();
    try { payload = JSON.stringify(value); }
    finally { addCheckpointCounter(context, 'payloadSerializeMillis', performance.now() - start); }
    const bytes = typeof payload === 'string' ? Buffer.byteLength(payload, 'utf8') : 0;
    start = performance.now();
    try { atomicPayload(file, temporary, payload, context); }
    finally { addCheckpointCounter(context, 'ioMillis', performance.now() - start); }
    context.finished = true;
    addCheckpointCounter(context, 'checkpointWrites', 1); addCheckpointCounter(context, 'checkpointBytes', bytes);
  } catch (error) { failCheckpoint(context); throw error; }
}
function read(file) { return JSON.parse(readFileSync(file, 'utf8')); }
function sealed(file, value) {
  const context = checkpointContext(file);
  if (!context) { atomic(file, { ...value, checksum: runnerDigest(value) }, null); return; }
  try { atomic(file, { ...value, checksum: measuredDigest(value, context.probe, context) }, context); }
  catch (error) { failCheckpoint(context); throw error; }
}
function unseal(file) { const { checksum, ...data } = read(file); insist(checksum === runnerDigest(data), 'corrupt-checkpoint'); return data; }
function bodyCost(op) { const [reads, writes] = unitCosts[op.endpoint]; return { reads, writes }; }
// Reuse the proven local checkpoint/ownership primitives; no new network capability.
export { sealed as writeCapacityCheckpoint, unseal as readCapacityCheckpoint, acquire as ownCapacityCheckpoint };

export function createLocalManifest({ source, sessions = 100, maxAttempts = 3,
  maxDurationMs = 120000, budgetCredits = 1000000, creditPerAttempt = 1,
  maxRequests = 10000, maxReads = 100000, maxWrites = 100000 } = {}) {
  insist(/^[a-f0-9]{40}$/.test(source ?? ''), 'exact-source-required');
  insist(Number.isInteger(sessions) && sessions > 0 && sessions <= 100, 'local-sessions-limit');
  insist(Number.isInteger(maxAttempts) && maxAttempts >= 1 && maxAttempts <= 3, 'local-attempts-limit');
  for (const n of [maxDurationMs, maxRequests, maxReads, maxWrites]) insist(Number.isSafeInteger(n) && n > 0, 'known-operation-budget-required');
  for (const n of [budgetCredits, creditPerAttempt]) insist(Number.isSafeInteger(n) && n > 0, 'known-synthetic-credit-budget-required');
  const plan = buildCloudCapacityPlan({ stages: [sessions], maxExternalAttempts: maxAttempts });
  const sequences = Array.from({ length: sessions }, () => []);
  const add = (i, endpoint, phase) => sequences[i].push({ endpoint, phase, idempotent: true });
  for (let i = 0; i < sessions; i++) {
    add(i, 'getReadStatePage', 'startup-root'); add(i, 'getReadStatePage', 'startup-home');
    add(i, 'getFeedPage', 'promo-context');
    for (let page = 0; page < 4; page++) {
      add(i, 'getFeedPage', page ? 'next' : 'start');
      add(i, 'getFeedPage', 'body-completion');
    }
    add(i, 'syncReadBatch', 'refresh-upload'); add(i, 'getReadStatePage', 'refresh-download');
    add(i, 'getFeedPage', 'refresh');
    for (let j = 0; j < 4; j++) add(i, 'getFeedPage', 'movement');
    for (let j = 0; j < 2; j++) add(i, 'toggleShoutReaction', 'reaction');
    add(i, 'toggleShoutSave', 'save');
  }
  for (const [endpoint, phase] of [['createComment', 'comment'], ['createShout', 'publication'], ['createContentReport', 'report']]) {
    for (let i = 0; i < plan.stages[0].endpointActions[endpoint]; i++) add(i, endpoint, phase);
  }
  const operations = sequences.map((steps, viewer) => steps.map((step, index) => {
    const id = `${viewer}:${index}`, units = bodyCost(step);
    return { ...step, id, viewer, units, payloadHash: runnerDigest({ id, endpoint: step.endpoint, phase: step.phase }) };
  }));
  const data = { version: 1, kind: 'local-synthetic-only', executionAllowed: false, source,
    fixtureId: randomUUID(), sessions, operations, plannedLogicalCalls: plan.totals.logicalActions,
    additionalPromoAndBodyCalls: sessions * 5,
    limits: { maxAttempts, maxDurationMs, maxRequests, maxReads, maxWrites, budgetCredits, creditPerAttempt },
    prices: 'synthetic credits; no cloud prices or cost estimate', pacing: 'accelerated; not a cloud latency or throughput test' };
  return { ...data, digest: runnerDigest(data) };
}
function validate(m, source) {
  const { digest, ...data } = m;
  insist(digest === runnerDigest(data) && m.source === source && m.kind === 'local-synthetic-only' && m.executionAllowed === false, 'manifest-source-or-digest-mismatch');
  const expected = createLocalManifest({ source, sessions: m.sessions, ...m.limits });
  insist(/^[0-9a-f-]{36}$/.test(m.fixtureId), 'invalid-fixture-id');
  // Only an explicit refusal of automatic replay may differ from the fixed scenario.
  const normalized = structuredClone(m);
  for (const op of normalized.operations.flat()) { insist(typeof op.idempotent === 'boolean', 'invalid-replay-policy'); op.idempotent = true; }
  normalized.fixtureId = expected.fixtureId; normalized.digest = expected.digest;
  insist(canonical(normalized) === canonical(expected), 'invalid-local-scenario');
}

/** Server capability cannot be replaced with a URL (including other localhost services). */
export async function startLocalCapacityFixture(manifest, directory, { fault, delayMs = 0 } = {}) {
  manifest = structuredClone(manifest);
  validate(manifest, manifest.source); mkdirSync(directory, { recursive: true });
  const release = acquire(resolve(directory, 'fixture.lock'), true);
  try {
    const fixture = await startFixture(manifest, directory, { fault, delayMs });
    return { ...fixture, close: async () => { try { await fixture.close(); } finally { release(); } } };
  } catch (error) { release(); throw error; }
}
async function startFixture(manifest, directory, { fault, delayMs }) {
  const receiptFile = resolve(directory, 'fixture-receipts.json');
  const saved = existsSync(receiptFile) ? unseal(receiptFile) : { digest: manifest.digest, receipts: {}, observedRequests: 0, requestBytes: 0 };
  insist(saved.digest === manifest.digest, 'fixture-manifest-mismatch');
  const expected = new Map(manifest.operations.flat().map(op => [op.id, op]));
  for (const [id, receipt] of Object.entries(saved.receipts)) {
    const op = expected.get(id);
    insist(op && canonical(receipt) === canonical({ id, payloadHash: op.payloadHash, units: op.units }), 'invalid-fixture-receipt');
  }
  insist(Number.isSafeInteger(saved.observedRequests) && saved.observedRequests >= Object.keys(saved.receipts).length &&
    Number.isSafeInteger(saved.requestBytes) && saved.requestBytes >= 0, 'invalid-fixture-counts');
  const attempts = new Map(), controllers = new Set();
  let open = true, activeRequests = 0, peakRequests = 0;
  const server = createServer(async (req, res) => {
    activeRequests++; peakRequests = Math.max(peakRequests, activeRequests);
    try {
      insist(req.method === 'POST' && req.url === '/operation', 'fixture-route');
      let raw = ''; for await (const chunk of req) { raw += chunk; insist(raw.length <= 2048, 'fixture-payload-limit'); }
      const request = JSON.parse(raw), op = expected.get(request.id);
      insist(op && request.digest === manifest.digest && request.payloadHash === op.payloadHash, 'fixture-operation-mismatch');
      saved.observedRequests++; saved.requestBytes += Buffer.byteLength(raw); sealed(receiptFile, saved);
      const attempt = (attempts.get(op.id) ?? 0) + 1; attempts.set(op.id, attempt);
      if (delayMs) await new Promise(ok => setTimeout(ok, delayMs));
      if (!open) { req.socket.destroy(); return; }
      const failure = fault?.(op, attempt);
      if (failure === 'redirect') { res.writeHead(302, { Location: 'https://example.invalid/' }).end(); return; }
      if (failure === 'invalid') { res.writeHead(200).end('{"id":"wrong"}'); return; }
      if (failure === 'oversized') { res.writeHead(200).end('x'.repeat(9000)); return; }
      if (failure === 'before') { req.socket.destroy(); return; }
      if (!saved.receipts[op.id]) {
        saved.receipts[op.id] = { id: op.id, payloadHash: op.payloadHash, units: op.units };
        sealed(receiptFile, saved);
      }
      if (failure === 'after') { req.socket.destroy(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(saved.receipts[op.id]));
    } catch { if (!res.headersSent) res.writeHead(400); res.end(); }
    finally { activeRequests--; }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const capability = Object.freeze({}), agent = new Agent({ keepAlive: true, maxSockets: 16 });
  const metrics = () => ({ observedRequests: saved.observedRequests, requestBytes: saved.requestBytes,
    receipts: Object.keys(saved.receipts).length, peakRequests });
  owned.set(capability, { port: server.address().port, agent, directory: resolve(directory), digest: manifest.digest, controllers, metrics });
  return { capability, receipts: () => Object.keys(saved.receipts).length,
    metrics,
    close: async () => { open = false; owned.delete(capability); for (const c of controllers) c.abort(); agent.destroy(); server.closeAllConnections(); await new Promise(ok => server.close(ok)); } };
}

function localPost(transport, payload, signal) {
  // Explicit loopback IP and own Agent: no DNS, proxy, global fetch dispatcher or redirects.
  return new Promise((ok, fail) => {
    const body = JSON.stringify(payload);
    const request = httpRequest({ host: '127.0.0.1', port: transport.port, path: '/operation', method: 'POST',
      agent: transport.agent, signal, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, response => {
      if (response.statusCode !== 200 || Number(response.headers['content-length'] ?? 0) > 8192) {
        response.destroy(); fail(Error('invalid-local-response')); return;
      }
      const chunks = []; let bytes = 0;
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 8192) response.destroy(Error('response-too-large')); else chunks.push(chunk);
      });
      response.on('error', fail);
      response.on('end', () => { try { ok({ reply: JSON.parse(Buffer.concat(chunks).toString('utf8')), bytes }); } catch (e) { fail(e); } });
    });
    request.on('error', fail); request.end(body);
  });
}

function acquire(file, recoverDeadOwner) {
  const token = randomUUID();
  try { const fd = openSync(file, 'wx'); writeFileSync(fd, JSON.stringify({ pid: process.pid, token })); closeSync(fd); }
  catch (error) {
    if (error.code !== 'EEXIST' || !recoverDeadOwner) throw Error('runner-owner-active');
    let fd;
    try { fd = openSync(file + '.recovery', 'wx'); }
    catch { throw Error('runner-recovery-active'); }
    try {
      const owner = read(file); insist(Number.isInteger(owner.pid) && owner.pid > 0, 'invalid-runner-owner');
      let dead = false; try { process.kill(owner.pid, 0); } catch (e) { dead = e.code === 'ESRCH'; }
      insist(dead, 'runner-owner-active'); unlinkSync(file); return acquire(file, false);
    } finally { closeSync(fd); unlinkSync(file + '.recovery'); }
  }
  return () => { if (existsSync(file) && read(file).token === token) unlinkSync(file); };
}

export async function runLocalCapacity(manifest, { source, directory, capability, concurrency = 8,
  signal, oversight = () => true, recoverDeadOwner = false, requestTimeoutMs = 2000,
  clock = () => performance.now(), wallClock = () => Date.now(), afterReservation } = {}) {
  manifest = structuredClone(manifest);
  validate(manifest, source);
  const transport = owned.get(capability);
  insist(transport?.digest === manifest.digest && transport.directory === resolve(directory), 'owned-local-fixture-required');
  insist(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 16, 'local-concurrency-limit');
  insist(Number.isFinite(requestTimeoutMs) && requestTimeoutMs > 0 && requestTimeoutMs <= 10000, 'request-timeout-required');
  mkdirSync(directory, { recursive: true });
  const ledgerFile = resolve(directory, 'ledger.json'), release = acquire(resolve(directory, 'owner.lock'), recoverDeadOwner);
  let state;
  try {
    state = existsSync(ledgerFile) ? unseal(ledgerFile) : { digest: manifest.digest, source, status: 'running',
      requests: 0, reads: 0, writes: 0, credits: 0, elapsedMs: 0, firstStartedAt: wallClock(), outcomes: {}, samples: [], phases: {} };
    insist(state.digest === manifest.digest && state.source === source, 'ledger-manifest-mismatch');
    validateLedger(state, manifest);
    insist(state.status !== 'stopped', 'explicit-stop-is-terminal');
    if (state.status === 'complete') return reportFor(state, manifest, transport);
    const start = clock(), previousElapsed = state.elapsedMs;
    let stopReason = null;
    const active = new Set(), persist = () => {
      state.elapsedMs = Math.max(state.elapsedMs, previousElapsed + Math.max(0, clock() - start), wallClock() - state.firstStartedAt);
      sealed(ledgerFile, state);
    };
    const stop = reason => { if (!stopReason) { stopReason = reason; for (const c of active) c.abort(); } };
    const check = () => {
      if (signal?.aborted) stop('manual-stop');
      try { if (oversight() !== true) stop('oversight-lost'); } catch { stop('oversight-lost'); }
      if (Math.max(previousElapsed + clock() - start, wallClock() - state.firstStartedAt) >= manifest.limits.maxDurationMs) stop('time-budget');
      if (!owned.has(capability)) stop('fixture-closed');
      return !stopReason;
    };
    const onAbort = () => stop('manual-stop'); signal?.addEventListener('abort', onAbort);
    const watcher = setInterval(check, 25);
    const execute = async op => {
      let outcome = state.outcomes[op.id];
      if (outcome?.status === 'done') return true;
      if (outcome?.status === 'inflight') outcome.status = 'uncertain';
      if (outcome && !op.idempotent) { stop('unsafe-replay'); return false; }
      for (let attempt = (outcome?.attempts ?? 0); attempt < manifest.limits.maxAttempts; attempt++) {
        if (!check()) return false;
        const l = manifest.limits;
        if (state.requests + 1 > l.maxRequests || state.reads + op.units.reads > l.maxReads ||
            state.writes + op.units.writes > l.maxWrites || state.credits + l.creditPerAttempt > l.budgetCredits) {
          stop('operation-or-credit-budget'); return false;
        }
        // Synchronous persistence serializes all workers before any HTTP send.
        state.requests++; state.reads += op.units.reads; state.writes += op.units.writes; state.credits += l.creditPerAttempt;
        state.phases[op.phase] = (state.phases[op.phase] ?? 0) + 1;
        outcome = state.outcomes[op.id] = { status: 'inflight', attempts: attempt + 1, payloadHash: op.payloadHash };
        persist();
        await afterReservation?.(op);
        if (!check()) { outcome.status = 'uncertain'; persist(); return false; }
        const controller = new AbortController(); active.add(controller); transport.controllers.add(controller);
        const timeout = setTimeout(() => controller.abort(), requestTimeoutMs), began = clock();
        let confirmed;
        try {
          const { reply, bytes } = await localPost(transport, { id: op.id, digest: manifest.digest, payloadHash: op.payloadHash }, controller.signal);
          insist(reply.id === op.id && reply.payloadHash === op.payloadHash && canonical(reply.units) === canonical(op.units), 'invalid-operation-confirmation');
          confirmed = { id: op.id, phase: op.phase, elapsedMs: Math.max(0, clock() - began), responseBytes: bytes };
        } catch { controller.abort(); }
        finally { clearTimeout(timeout); active.delete(controller); transport.controllers.delete(controller); }
        outcome.status = confirmed ? 'done' : 'uncertain';
        if (confirmed) state.samples.push(confirmed);
        // Checkpoint failures are fatal worker errors, never transport retries.
        persist();
        if (confirmed) return true;
        if (!op.idempotent) { stop('unsafe-replay'); return false; }
      }
      stop('attempts-exhausted'); return false;
    };
    let next = 0, fatal;
    try {
      await Promise.allSettled(Array.from({ length: Math.min(concurrency, manifest.sessions) }, async () => {
        try {
          for (;;) { const index = next++; if (index >= manifest.operations.length || !check()) return;
            for (const op of manifest.operations[index]) if (!await execute(op)) return;
          }
        } catch (error) { fatal ??= error; stop('runner-error'); }
      }));
    } finally { clearInterval(watcher); signal?.removeEventListener('abort', onAbort); }
    for (const outcome of Object.values(state.outcomes)) if (outcome.status === 'inflight') outcome.status = 'uncertain';
    state.status = stopReason ? 'stopped' : 'complete'; state.stopReason = stopReason;
    persist();
    if (fatal) throw fatal;
    return reportFor(state, manifest, transport);
  } finally { release(); }
}

function reportFor(state, manifest, transport) {
  return { kind: 'local-synthetic-report', executionAllowed: false, source: manifest.source, digest: manifest.digest,
    status: state.status, stopReason: state.stopReason, reservedAttempts: state.requests, transport: transport.metrics(),
    reservedReads: state.reads, reservedWrites: state.writes, syntheticCredits: state.credits,
    completed: Object.values(state.outcomes).filter(o => o.status === 'done').length,
    uncertain: Object.values(state.outcomes).filter(o => o.status !== 'done').length, phases: state.phases,
    samples: state.samples, elapsedMs: state.elapsedMs, cloudCapacityVerified: false };
}

function validateLedger(state, manifest) {
  insist(['running', 'complete', 'stopped'].includes(state.status) && Number.isFinite(state.elapsedMs) && state.elapsedMs >= 0 &&
    Number.isSafeInteger(state.firstStartedAt) && state.firstStartedAt > 0, 'invalid-ledger');
  const expected = new Map(manifest.operations.flat().map(op => [op.id, op]));
  const total = { requests: 0, reads: 0, writes: 0, credits: 0 }, phases = {};
  for (const [id, outcome] of Object.entries(state.outcomes)) {
    const op = expected.get(id);
    insist(op && outcome.payloadHash === op.payloadHash && ['inflight', 'uncertain', 'done'].includes(outcome.status) &&
      Number.isInteger(outcome.attempts) && outcome.attempts > 0 && outcome.attempts <= manifest.limits.maxAttempts, 'invalid-ledger-outcome');
    total.requests += outcome.attempts; total.reads += op.units.reads * outcome.attempts;
    total.writes += op.units.writes * outcome.attempts; total.credits += manifest.limits.creditPerAttempt * outcome.attempts;
    phases[op.phase] = (phases[op.phase] ?? 0) + outcome.attempts;
  }
  for (const [key, value] of Object.entries(total)) insist(state[key] === value, 'invalid-ledger-reservations');
  insist(canonical(state.phases) === canonical(phases), 'invalid-ledger-phases');
  const samples = new Set();
  for (const sample of state.samples) {
    insist(!samples.has(sample.id) && state.outcomes[sample.id]?.status === 'done' &&
      sample.phase === expected.get(sample.id)?.phase && Number.isFinite(sample.elapsedMs) && sample.elapsedMs >= 0 &&
      Number.isSafeInteger(sample.responseBytes) && sample.responseBytes > 0 && sample.responseBytes <= 8192, 'invalid-ledger-samples');
    samples.add(sample.id);
  }
  const done = Object.values(state.outcomes).filter(o => o.status === 'done').length;
  insist(samples.size === done && (state.status !== 'complete' || done === expected.size), 'incomplete-ledger');
  const l = manifest.limits;
  insist(state.requests <= l.maxRequests && state.reads <= l.maxReads && state.writes <= l.maxWrites && state.credits <= l.budgetCredits, 'ledger-over-budget');
}

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  insist(process.argv.length === 2, 'no-target-or-credential-arguments-supported');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const source = git(['rev-parse', 'HEAD']); insist(git(['status', '--porcelain', '--untracked-files=all']) === '', 'clean-source-required');
  const directory = resolve(root, 'build/capacity-runner', Date.now() + '-' + randomUUID());
  insist(directory.startsWith(resolve(root, 'build') + sep), 'local-output-required');
  const manifest = createLocalManifest({ source }); mkdirSync(directory, { recursive: true }); atomic(resolve(directory, 'manifest.json'), manifest);
  const fixture = await startLocalCapacityFixture(manifest, directory);
  const controller = new AbortController(), stop = () => controller.abort();
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try { const report = await runLocalCapacity(manifest, { source, directory, capability: fixture.capability, signal: controller.signal });
    atomic(resolve(directory, 'report.json'), report); console.log(JSON.stringify({ ...report, samples: undefined, output: directory }));
    if (report.status !== 'complete') process.exitCode = 1;
  } finally { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); await fixture.close(); }
}
