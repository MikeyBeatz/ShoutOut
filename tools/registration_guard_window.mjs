// Inactive exclusive-window operator. Only injected transports may do RPC.
// The local lock serializes cooperating processes; it cannot lock the console.
import {execFileSync} from 'node:child_process';
import {mkdirSync, realpathSync, lstatSync, readFileSync, existsSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {verifyRegistrationGuardCandidateRelease, verifyRegistrationGuardCandidateSource} from './registration_guard_release.mjs';
import {createRegistrationGuardAuthWriter} from './registration_guard_auth_write.mjs';
import {createRegistrationGuardAuthReader} from './registration_guard_auth_read.mjs';
import {makeRegistrationGuardTransitionPlan, validateRegistrationGuardTransitionPlan, registrationTransitionDigest,
  registrationSnapshotDigest, runRegistrationGuardTransition, validateRegistrationGuardSteady} from './registration_guard_transition.mjs';
import {RegistrationGuardNotSent} from './registration_guard_transition.mjs';

const fail = reason => {throw Error('registration-window-' + reason);};
const safety = ['stop', 'detach', 'pause', 'seal', 'remove-endpoint'];
export const registrationGuardOperatorFiles = Object.freeze(['tools/registration_guard_window.mjs', 'tools/registration_guard_auth_write.mjs',
  'tools/registration_guard_auth_read.mjs', 'tools/registration_guard_transition.mjs', 'tools/registration_guard_release.mjs',
  'tools/registration_protection_journal.mjs', 'tools/registration_protection_state.mjs', 'tools/function_artifact.mjs',
  'tools/registration_guard_cloud.mjs', 'tools/registration_guard_cloud_transport.mjs', 'tools/registration_guard_deployment.mjs',
  'tools/registration_guard_setup.mjs', 'tools/registration_guard_lifecycle.mjs', 'tools/registration_guard_workers.mjs',
  'tools/registration_guard_dev.mjs', 'tools/registration_guard_worker_stage.mjs', 'tools/registration_guard_cli.mjs', 'tools/registration_guard_followup.mjs',
  'tools/registration_guard_log_recovery.mjs', 'tools/registration_guard_attempt.mjs', 'tools/registration_guard_preparation.mjs', 'tools/feed_revision_drain.mjs',
  'tools/registration_protection_cloud.mjs',
  'functions/registration_guard_configuration.js', 'functions/registration_guard_entry.js', 'functions/registration_guard_runtime.js',
  'functions/registration_guard_installation.js',
  'functions/registration_guard_maintenance.js', 'functions/shout_expiration.js', 'functions/account_deletion_dev.js']);
export function registrationGuardOperatorDigest(root, sourceCommit, exec = execFileSync) {
  return registrationTransitionDigest(Object.fromEntries(registrationGuardOperatorFiles.map(file => [file,
    exec('git', ['show', `${sourceCommit}:${file}`], {cwd: root, encoding: 'utf8', windowsHide: true})])));
}
export function verifyRegistrationGuardWindowRelease({root, plan: input, offline = false, exec = execFileSync, gh}) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (plan.schemaVersion !== 2) fail('window-plan');
  const options = {root, exec, sourceCommit: plan.release.sourceCommit, ciRun: plan.release.ci.runId, gh,
    manifestPath: resolve(root, 'build/registration-guard-candidate.manifest.json'), artifactDirectory: resolve(root, 'build/registration-guard-candidate')};
  const verified = offline ? verifyRegistrationGuardCandidateSource(options) : verifyRegistrationGuardCandidateRelease(options);
  return {sourceCommit: verified.sourceCommit, artifactDigest: verified.artifactDigest,
    operatorDigest: registrationGuardOperatorDigest(root, verified.sourceCommit, exec), full: !offline};
}
export async function prepareRegistrationGuardWindowPlan({root, inspect, scopeId, keyFingerprint, exclusiveAdministration,
  clock = Date.now, exec = execFileSync, ...releaseOptions}) {
  if (exclusiveAdministration !== true || typeof inspect !== 'function') fail('explicit-administration-ack-required');
  const verified = verifyRegistrationGuardCandidateRelease({root, exec, ...releaseOptions});
  const git = args => exec('git', args, {cwd: root, encoding: 'utf8', windowsHide: true});
  const operatorDigest = registrationGuardOperatorDigest(root, verified.sourceCommit, exec), snapshot = await inspect();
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

export function registrationGuardJournalDirectory(root) {
  let project = realpathSync(root);
  // All worktrees of this repository share the durable primary-workspace
  // journal, including a frozen release checkout inside disposable build/.
  try {const common = existsSync(resolve(root, '.git')) ? execFileSync('git', ['rev-parse', '--git-common-dir'], {cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']}).trim() : null;
    if (common !== null) {
    const gitDir = realpathSync(resolve(root, common));if (!gitDir.endsWith(sep + '.git')) fail('repository-layout');project = realpathSync(resolve(gitDir, '..'));
    }
  } catch (error) {if (existsSync(resolve(root, '.git')) || error.message === 'registration-window-repository-layout') throw Error('registration-window-repository-layout');}
  let path = project;
  // Keep durable receipts outside Flutter's disposable build directory.
  for (const part of ['docs', 'local', 'registration-guard-window']) {
    path = resolve(path, part);mkdirSync(path, {recursive: true});
    if (lstatSync(path).isSymbolicLink() || !realpathSync(path).startsWith(project + sep)) fail('directory');
  }
  return path;
}
function steadySafety(allowedRoot, plan) {
  const file = resolve(allowedRoot, plan.policy.scopeId + '-steady.json');
  try {if (lstatSync(file).isSymbolicLink()) fail('steady-symlink');const row = validateRegistrationGuardSteady(JSON.parse(readFileSync(file, 'utf8')), plan);
    return ['prepared', 'active', 'withdrawn'].includes(row.phase);
  } catch (error) {if (error.code === 'ENOENT') return false;throw error;}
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
  const allowedRoot = registrationGuardJournalDirectory(root), window = openRegistrationJournal(resolve(allowedRoot, 'window.json'), {allowedRoot, recover});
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
      if (current.planDigest !== plan.digest || current.operatorDigest !== plan.release.operatorDigest || current.closedAt !== null &&
          (!safety.includes(command) || !steadySafety(allowedRoot, plan)) ||
          !Number.isSafeInteger(now) || now < current.lastObservedAt || !safety.includes(command) && now >= plan.expiresAt) fail('ownership-or-clock');
      // Even an unchanged checkpoint verifies the live lock nonce and fsyncs.
      await window.save({...current, lastObservedAt: now, closedAt: current.closedAt === null ? null : now});
    };
    const original = command === 'stop' ? {} : await createAdapter({plan, authorize});
    const adapter = {...original, async mutate(operation, activePlan, expected) {
      try {await authorize(operation, activePlan);} catch (error) {throw new RegistrationGuardNotSent(error.message);}
      return original.mutate(operation, activePlan, expected);
    }};
    const result = await runRegistrationGuardTransition({file: resolve(allowedRoot, plan.policy.scopeId + '.json'), allowedRoot,
      recover, plan, adapter, command, clock});
    if (command === 'detach' && steadySafety(allowedRoot, plan)) {
      const steady = openRegistrationJournal(resolve(allowedRoot, plan.policy.scopeId + '-steady.json'), {allowedRoot, recover});
      try {const record = validateRegistrationGuardSteady(await steady.load(), plan);
        if (record.phase !== 'withdrawn') {const withdrawn = {...record, phase: 'withdrawn', completedAt: clock()};
          validateRegistrationGuardSteady(withdrawn, plan);await steady.save(withdrawn);}
      } finally {steady.close();}
    }
    if (command === 'remove-endpoint') {
      const now = clock(), current = validateWindow(await window.load());
      if (!Number.isSafeInteger(now) || now < current.lastObservedAt) fail('clock');
      await window.save({...current, lastObservedAt: now, closedAt: now});
    }
    return result;
  } finally {window.close();}
}
