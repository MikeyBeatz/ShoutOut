// Inactive exclusive-window operator. Only injected transports may do RPC.
// The local lock serializes cooperating processes; it cannot lock the console.
import {execFileSync} from 'node:child_process';
import {mkdirSync, realpathSync, lstatSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {verifyRegistrationGuardCandidateRelease, verifyRegistrationGuardCandidateSource} from './registration_guard_release.mjs';
import {createRegistrationGuardAuthWriter} from './registration_guard_auth_write.mjs';
import {createRegistrationGuardAuthReader} from './registration_guard_auth_read.mjs';
import {makeRegistrationGuardTransitionPlan, validateRegistrationGuardTransitionPlan, registrationTransitionDigest,
  registrationSnapshotDigest, runRegistrationGuardTransition} from './registration_guard_transition.mjs';
import {RegistrationGuardNotSent} from './registration_guard_transition.mjs';

const fail = reason => {throw Error('registration-window-' + reason);};
const safety = ['stop', 'detach', 'pause', 'seal', 'remove-endpoint'];
const operatorFiles = ['tools/registration_guard_window.mjs', 'tools/registration_guard_auth_write.mjs',
  'tools/registration_guard_auth_read.mjs', 'tools/registration_guard_transition.mjs', 'tools/registration_guard_release.mjs',
  'tools/registration_protection_journal.mjs', 'tools/registration_protection_state.mjs', 'tools/function_artifact.mjs',
  'tools/registration_guard_cloud.mjs', 'tools/registration_guard_cloud_transport.mjs', 'tools/registration_guard_deployment.mjs',
  'tools/registration_protection_cloud.mjs',
  'functions/registration_guard_configuration.js', 'functions/registration_guard_entry.js', 'functions/registration_guard_runtime.js',
  'functions/registration_guard_maintenance.js', 'functions/shout_expiration.js', 'functions/account_deletion_dev.js'];
function operator(root, sourceCommit, exec) {
  return registrationTransitionDigest(Object.fromEntries(operatorFiles.map(file => [file,
    exec('git', ['show', `${sourceCommit}:${file}`], {cwd: root, encoding: 'utf8', windowsHide: true})])));
}
export function verifyRegistrationGuardWindowRelease({root, plan: input, offline = false, exec = execFileSync, gh}) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (plan.schemaVersion !== 2) fail('window-plan');
  const options = {root, exec, sourceCommit: plan.release.sourceCommit, ciRun: plan.release.ci.runId, gh,
    manifestPath: resolve(root, 'build/registration-guard-candidate.manifest.json'), artifactDirectory: resolve(root, 'build/registration-guard-candidate')};
  const verified = offline ? verifyRegistrationGuardCandidateSource(options) : verifyRegistrationGuardCandidateRelease(options);
  return {sourceCommit: verified.sourceCommit, artifactDigest: verified.artifactDigest,
    operatorDigest: operator(root, verified.sourceCommit, exec), full: !offline};
}
export async function prepareRegistrationGuardWindowPlan({root, inspect, scopeId, keyFingerprint, exclusiveAdministration,
  clock = Date.now, exec = execFileSync, ...releaseOptions}) {
  if (exclusiveAdministration !== true || typeof inspect !== 'function') fail('explicit-administration-ack-required');
  const verified = verifyRegistrationGuardCandidateRelease({root, exec, ...releaseOptions});
  const git = args => exec('git', args, {cwd: root, encoding: 'utf8', windowsHide: true});
  const operatorDigest = operator(root, verified.sourceCommit, exec), snapshot = await inspect();
  if (git(['rev-parse', 'HEAD']).trim() !== verified.sourceCommit || git(['status', '--porcelain', '--untracked-files=all']).trim()) fail('source-drift');
  return makeRegistrationGuardTransitionPlan({snapshot, scopeId, keyFingerprint, exclusiveAdministration: true, now: clock(),
    release: {sourceCommit: verified.sourceCommit, artifactDigest: verified.artifactDigest, operatorDigest,
      ci: {headSha: verified.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: verified.ciRun}}});
}

export function createRegistrationGuardWindowAdapter({plan: input, inspectOther, mutateOther, send, authorize, clock = Date.now}) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (plan.schemaVersion !== 2 || typeof inspectOther !== 'function' || typeof mutateOther !== 'function' || typeof authorize !== 'function') fail('adapter');
  const writer = createRegistrationGuardAuthWriter({send, authorize, clock});
  const reader = createRegistrationGuardAuthReader({send, clock});
  const inspect = async (_, {restoring = false, command} = {}) => {
    const [auth, other] = await Promise.all([reader.inspect({restoring}), inspectOther(plan, {restoring, command})]), now = clock();
    if (!other || Object.keys(other).sort().join(',') !== 'appCheckMode,endpoint,installation,number,observedAt,projectId' ||
        other.projectId !== plan.target.projectId || other.number !== plan.target.number || !Number.isSafeInteger(other.observedAt) ||
        !Number.isSafeInteger(now) || other.observedAt > now || now - other.observedAt > 60000 ||
        auth.observedAt > now || now - auth.observedAt > 60000) fail('other-inventory');
    return {...other, ...auth, observedAt: Math.min(auth.observedAt, other.observedAt)};
  };
  return {consistency: 'exclusive-admin-window', windowDigest: plan.digest, inspect,
    async mutate(command, _, {expectedDigest}) {
      let current;
      try {
        current = await inspect(plan, {restoring: safety.includes(command), command});
        if (registrationSnapshotDigest(current) !== expectedDigest) fail('snapshot-drift');
        await authorize(command, plan);
      } catch (error) {throw new RegistrationGuardNotSent(error.message);}
      if (['attach', 'detach'].includes(command)) return writer.mutate(command, plan, current);
      return mutateOther(command, plan, {expectedDigest});
    }};
}

function directory(root) {
  const project = realpathSync(root);let path = project;
  // Keep durable receipts outside Flutter's disposable build directory.
  for (const part of ['docs', 'local', 'registration-guard-window']) {
    path = resolve(path, part);mkdirSync(path, {recursive: true});
    if (lstatSync(path).isSymbolicLink() || !realpathSync(path).startsWith(project + sep)) fail('directory');
  }
  return path;
}
function validateWindow(value) {
  if (!value || Object.keys(value).sort().join(',') !== 'closedAt,lastObservedAt,operatorDigest,planDigest,version' || value.version !== 1 ||
      !/^[a-f0-9]{64}$/.test(value.planDigest ?? '') || !/^[a-f0-9]{64}$/.test(value.operatorDigest ?? '') ||
      !Number.isSafeInteger(value.lastObservedAt) || value.lastObservedAt < 0 ||
      value.closedAt !== null && (!Number.isSafeInteger(value.closedAt) || value.closedAt !== value.lastObservedAt)) fail('state');
  return value;
}
export async function runRegistrationGuardWindow({root, plan: input, command, createAdapter, recover = false, clock = Date.now,
  verifyRelease = verifyRegistrationGuardWindowRelease}) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (plan.schemaVersion !== 2 || typeof createAdapter !== 'function' ||
      !['install', 'stage', 'arm', 'attach', 'pause', 'detach', 'seal', 'remove-endpoint', 'stop'].includes(command)) fail('explicit-window-plan-required');
  const allowedRoot = directory(root), window = openRegistrationJournal(resolve(allowedRoot, 'window.json'), {allowedRoot, recover});
  try {
    let state = await window.load();
    if (state) validateWindow(state);
    if (state && state.planDigest !== plan.digest && (state.closedAt === null || state.closedAt > plan.createdAt)) fail('owned-by-another-plan');
    const release = await verifyRelease({root, plan, offline: safety.includes(command)});
    if (!release || release.sourceCommit !== plan.release.sourceCommit || release.artifactDigest !== plan.release.artifactDigest ||
        release.operatorDigest !== plan.release.operatorDigest || !safety.includes(command) && release.full !== true) fail('release-drift');
    if (!state || state.planDigest !== plan.digest) {
      state = {version: 1, planDigest: plan.digest, operatorDigest: plan.release.operatorDigest, lastObservedAt: plan.createdAt, closedAt: null};
      await window.save(state);
    }
    if (state.operatorDigest !== plan.release.operatorDigest) fail('operator-drift');
    const authorize = async (operation, activePlan) => {
      if (activePlan.digest !== plan.digest || operation !== command) fail('operation-binding');
      const current = validateWindow(await window.load()), now = clock();
      if (current.planDigest !== plan.digest || current.operatorDigest !== plan.release.operatorDigest || current.closedAt !== null ||
          !Number.isSafeInteger(now) || now < current.lastObservedAt || !safety.includes(command) && now >= plan.expiresAt) fail('ownership-or-clock');
      // Even an unchanged checkpoint verifies the live lock nonce and fsyncs.
      await window.save({...current, lastObservedAt: now});
    };
    const original = command === 'stop' ? {} : await createAdapter({plan, authorize});
    const adapter = {...original, async mutate(operation, activePlan, expected) {
      try {await authorize(operation, activePlan);} catch (error) {throw new RegistrationGuardNotSent(error.message);}
      return original.mutate(operation, activePlan, expected);
    }};
    const result = await runRegistrationGuardTransition({file: resolve(allowedRoot, plan.policy.scopeId + '.json'), allowedRoot,
      recover, plan, adapter, command, clock});
    if (command === 'remove-endpoint') {
      const now = clock(), current = validateWindow(await window.load());
      if (!Number.isSafeInteger(now) || now < current.lastObservedAt) fail('clock');
      await window.save({...current, lastObservedAt: now, closedAt: now});
    }
    return result;
  } finally {window.close();}
}
