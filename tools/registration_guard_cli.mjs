// Bounded local evidence, never authority to retry a deployment. Raw CLI
// output, arguments, credentials and environment values are not persisted.
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {RegistrationGuardNotSent, validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';

const phases = ['preflight-rejected', 'pending-written', 'cli-start-requested', 'cli-spawned', 'cli-exited', 'cli-failed',
  'run-rejected', 'poststate-rejected', 'reconcile-rejected', 'group-confirmed', 'all-proof-rejected'];
const reasons = ['registration-dev-source-drift', 'registration-dev-watch-not-ready', 'registration-dev-watch-owner-unproven',
  'registration-window-ownership-or-clock', 'registration-workers-worker-environment', 'registration-workers-worker-state',
  'registration-workers-worker-resource-drift', 'registration-workers-worker-build-drift', 'registration-workers-worker-trigger-or-secret-drift',
  'registration-workers-worker-preserved-environment', 'registration-workers-worker-invoker-drift', 'registration-workers-source-bytes',
  'registration-workers-source-files', 'registration-workers-maintenance-tick-pending', 'registration-workers-maintenance-log-http-400',
  'registration-workers-maintenance-log-http-429', 'registration-workers-maintenance-log-http-503',
  'registration-workers-metadata-http-429', 'registration-workers-metadata-http-503',
  'registration-preparation-read-wait-exceeds-window', 'registration-preparation-expired-or-clock',
  'registration-preparation-worker-readiness-drift', 'registration-worker-stage-expired', 'registration-cli-failed'];
const outputPatterns = [
  ['firebase-auth-required', /not yet authenticated|firebase login|auth login|login required|authentication error/i],
  ['permission-denied', /permission.denied|does not have permission|missing permissions?|insufficient permissions?/i],
  ['source-analysis-failed', /could not be analyzed|failed to load function|cannot find module|syntaxerror/i],
  ['unsupported-runtime', /incompatible with node|unsupported runtime|unsupported node/i],
  ['package-install-failed', /npm err!|npm error|failed to install|build failed/i],
  ['functions-skipped', /skipped \(no changes\)|no changes detected|skipping unchanged/i],
  ['deploy-complete', /deploy complete!/i],
];
const fail = reason => {throw Error('registration-cli-' + reason);};
export const registrationCliReason = error => reasons.includes(error?.message) ? error.message : 'unclassified';
function outputSummary(value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : '');
  const text = bytes.toString('utf8');
  return {bytes: bytes.length, digest: createHash('sha256').update(bytes).digest('hex'), codes: outputPatterns.filter(([, pattern]) => pattern.test(text)).map(([code]) => code)};
}
function validateEvent(event) {
  const allowed = ['phase', 'at', 'names', 'bundleDigest', 'reason', 'pid', 'started', 'exitCode', 'signal', 'systemCode', 'stdout', 'stderr'];
  if (!event || Object.keys(event).some(key => !allowed.includes(key)) || !phases.includes(event.phase) ||
      !Number.isSafeInteger(event.at) || event.at < 0 || !Array.isArray(event.names) || event.names.length < 1 || event.names.length > 2 ||
      new Set(event.names).size !== event.names.length || event.names.some(name => !['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].includes(name)) ||
      !/^[a-f0-9]{64}$/.test(event.bundleDigest ?? '') || event.reason !== undefined && !['unclassified', ...reasons].includes(event.reason) ||
      event.pid !== undefined && (!Number.isSafeInteger(event.pid) || event.pid < 1) ||
      event.started !== undefined && typeof event.started !== 'boolean' ||
      event.exitCode !== undefined && event.exitCode !== null && (!Number.isSafeInteger(event.exitCode) || event.exitCode < 0) ||
      event.signal !== undefined && event.signal !== null && !['SIGTERM', 'SIGKILL', 'SIGINT', 'SIGABRT'].includes(event.signal) ||
      event.systemCode !== undefined && !['ENOENT', 'EACCES', 'EPERM', 'ETIMEDOUT', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', 'unclassified'].includes(event.systemCode)) fail('diagnostic-event');
  if (event.phase === 'cli-spawned' && !Number.isSafeInteger(event.pid) ||
      event.phase === 'cli-exited' && (event.started !== true || event.exitCode !== 0) ||
      event.phase === 'cli-failed' && typeof event.started !== 'boolean') fail('diagnostic-phase');
  for (const key of ['stdout', 'stderr']) if (event[key] !== undefined) {
    const row = event[key];
    if (!row || Object.keys(row).sort().join(',') !== 'bytes,codes,digest' || !Number.isSafeInteger(row.bytes) || row.bytes < 0 ||
        !/^[a-f0-9]{64}$/.test(row.digest ?? '') || !Array.isArray(row.codes) || row.codes.length > outputPatterns.length ||
        row.codes.some(code => !outputPatterns.some(([known]) => known === code))) fail('diagnostic-output');
  }
}
export function createRegistrationCliObserver({directory, plan: input, clock = Date.now}) {
  const plan = validateRegistrationGuardTransitionPlan(input), file = resolve(directory, plan.policy.scopeId + '-worker-diagnostics.json');
  return async event => {
    const row = {...event, at: clock()};validateEvent(row);if (row.at < plan.createdAt) fail('diagnostic-clock');
    const store = openRegistrationJournal(file, {allowedRoot: directory, recover: true});
    try {
      const state = await store.load() ?? {version: 1, planDigest: plan.digest, events: []};
      if (Object.keys(state).sort().join(',') !== 'events,planDigest,version' || state.version !== 1 || state.planDigest !== plan.digest ||
          !Array.isArray(state.events) || state.events.length >= 64) fail('diagnostic-journal');
      state.events.forEach(validateEvent);
      if (state.events.at(-1)?.at > row.at) fail('diagnostic-clock');
      await store.save({...state, events: [...state.events, row]});
    } finally {store.close();}
  };
}
export async function runRegistrationGuardWorkerCli({file, args, cwd, expiresAt, authorize, observe, exec = execFile, clock = Date.now}) {
  if (typeof authorize !== 'function' || typeof observe !== 'function' || !Number.isSafeInteger(expiresAt) || expiresAt <= 0 || typeof clock !== 'function') fail('arguments');
  await observe({phase: 'cli-start-requested'});
  try {await authorize();} catch (error) {
    await observe({phase: 'preflight-rejected', reason: registrationCliReason(error)});
    throw new RegistrationGuardNotSent('worker-cli-preflight');
  }
  const at = clock(), timeout = expiresAt - at;
  if (!Number.isSafeInteger(at) || !Number.isSafeInteger(timeout) || timeout <= 0) {
    await observe({phase: 'preflight-rejected', reason: 'registration-worker-stage-expired'});
    throw new RegistrationGuardNotSent('worker-cli-expired');
  }
  return new Promise((resolveRun, rejectRun) => {
    let started = false, startedEvidence = Promise.resolve();
    const complete = async (error, stdout, stderr) => {
      try {
        await startedEvidence;
        const signal = ['SIGTERM', 'SIGKILL', 'SIGINT', 'SIGABRT'].includes(error?.signal) ? error.signal : null;
        const status = {started, exitCode: error ? Number.isSafeInteger(error.code) && error.code >= 0 ? error.code : null : 0,
          signal, stdout: outputSummary(stdout), stderr: outputSummary(stderr)};
        if (typeof error?.code === 'string') status.systemCode = ['ENOENT', 'EACCES', 'EPERM', 'ETIMEDOUT', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'].includes(error.code) ? error.code : 'unclassified';
        await observe({phase: error || !started ? 'cli-failed' : 'cli-exited', ...status});
        if (error || !started) throw Error('registration-cli-failed');
        resolveRun(status);
      } catch (failure) {rejectRun(failure);}
    };
    try {
      const child = exec(file, args, {cwd, windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024, encoding: 'buffer'},
        (error, stdout, stderr) => {void complete(error, stdout, stderr);});
      child.once('spawn', () => {
        started = true;
        startedEvidence = Promise.resolve().then(() => observe({phase: 'cli-spawned', pid: child.pid}));
        // A failed evidence write never authorizes a retry. The callback still
        // awaits it and leaves the original worker checkpoint pending.
        void startedEvidence.catch(() => {});
      });
    } catch (error) {void complete(error, null, null);}
  });
}
