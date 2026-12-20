// Narrow withdrawal of one already-stopped pilot. The corrected reader has its
// own verified release; it never impersonates the original operator digest.
import {execFileSync} from 'node:child_process';
import {readFileSync, lstatSync, realpathSync, existsSync} from 'node:fs';
import {resolve, isAbsolute} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {verifyRegistrationGuardCandidateRelease, verifyRegistrationGuardCandidateSource} from './registration_guard_release.mjs';
import {registrationGuardOperatorDigest, registrationGuardJournalDirectory} from './registration_guard_window.mjs';
import {validateRegistrationGuardAttempt, registrationGuardAttemptFile} from './registration_guard_attempt.mjs';
import {validateRegistrationGuardTransitionPlan, registrationTransitionDigest as digest, registrationInstallationProof} from './registration_guard_transition.mjs';
import {createRegistrationGuardCloudAdapter} from './registration_guard_cloud.mjs';
import {openRegistrationGuardSession} from './registration_guard_cloud_transport.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {assertRegistrationGuardEnvironment} from './registration_guard_workers.mjs';

const rootDefault = fileURLToPath(new URL('..', import.meta.url));
const safety = ['detach', 'pause', 'seal', 'remove-endpoint'];
const commands = ['reconcile-stage', ...safety];
const fail = reason => {throw Error('registration-cleanup-' + reason);};
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
const same = (a, b) => digest(a) === digest(b);
export const registrationGuardCleanupOriginal = Object.freeze({
  attemptId: '298436d68b819d36234dbf02b74d52c7',
  planDigest: '03af3f69e9d77ffd0e63abbbe367106f62fd3197dd0d9f93ec7c2d4b68c99ad2',
  setupDigest: '9dde69e2699b0930561104d056cb67d9e745d8603ee3d94727fac9195942eb9d',
  sourceCommit: '3941f166abf411ac8a8b823508e59dc69e85a299', ciRun: '50478888853',
  artifactDigest: 'be4f4fb31dccee158e491565a1db110892b50ad25d17776002fae6df478f772b',
  operatorDigest: '3d55e727eaf4047f17912b6791b2243f2cb63b6a135fea1b1d32b58bab2e4d10',
});
function readPrivate(directory, file) {
  if (!/^(?:attempt-[a-f0-9]{32}|window|dev-[a-f0-9]{32}(?:-steady)?)\.json$/.test(file)) fail('private-path');
  const path = resolve(directory, file), info = lstatSync(path);
  if (info.isSymbolicLink() || !info.isFile() || info.size > 262144) fail('private-file');return JSON.parse(readFileSync(path, 'utf8'));
}
export function assertRegistrationGuardCleanupBinding(envelope, {attemptId, planDigest}, original = registrationGuardCleanupOriginal) {
  validateRegistrationGuardAttempt(envelope);
  const plan = validateRegistrationGuardTransitionPlan(envelope.window?.plan), r = plan.release;
  const account = envelope.steps.receipts.find(row => row.action === 'account')?.proof;
  const version = envelope.steps.receipts.find(row => row.action === 'version')?.proof;
  const expectedContext = account && version ? {runtimeAccount: account.runtimeAccount, runtimeUniqueId: account.runtimeUniqueId, secretVersion: version.secretVersion} : null;
  if (attemptId !== original.attemptId || planDigest !== original.planDigest || envelope.attempt.id !== original.attemptId ||
      envelope.plan.digest !== original.setupDigest || plan.digest !== original.planDigest || envelope.window.clientReadyAt !== null ||
      r.sourceCommit !== original.sourceCommit || String(r.ci.runId) !== original.ciRun || r.artifactDigest !== original.artifactDigest ||
      r.operatorDigest !== original.operatorDigest || plan.target.projectId !== 'shoutout-dev-46c81' || plan.target.number !== '696035472864' ||
      plan.target.region !== 'europe-west3' || !expectedContext || !same(envelope.window.context, expectedContext) ||
      plan.policy.keyFingerprint !== version.keyFingerprint) fail('original-binding');
  const previous = envelope.window.previousRegistration;
  if (previous?.plan?.digest !== envelope.attempt.parentWindowDigest || previous.plan.policy.scopeId !== envelope.attempt.parentScopeId ||
      !same(previous.context, expectedContext)) fail('previous-registration-binding');
  assertRegistrationGuardEnvironment(envelope.before, envelope.window.before, {webMayChange: true, guardPresent: false});
  return plan;
}
export function assertRegistrationGuardCleanupSources({newProof, oldProof}, {sourceCommit, ciRun}, original = registrationGuardCleanupOriginal) {
  if (!/^[a-f0-9]{40}$/.test(sourceCommit ?? '') || sourceCommit === original.sourceCommit || !/^[1-9][0-9]*$/.test(String(ciRun)) ||
      newProof?.sourceCommit !== sourceCommit || String(newProof?.ciRun) !== String(ciRun) || newProof?.full !== true ||
      !hash(newProof?.artifactDigest) || !hash(newProof?.operatorDigest) ||
      oldProof?.sourceCommit !== original.sourceCommit || String(oldProof?.ciRun) !== original.ciRun || oldProof?.full !== true ||
      oldProof?.artifactDigest !== original.artifactDigest || oldProof?.operatorDigest !== original.operatorDigest) fail('dual-source-proof');
  return true;
}
export function assertRegistrationGuardCleanupJournal(journal, plan, command) {
  if (!commands.includes(command) || journal?.version !== 1 || journal.planDigest !== plan.digest || journal.stopped !== true ||
      typeof journal.closed !== 'boolean' || !Array.isArray(journal.receipts) || journal.receipts.length > 32 ||
      journal.receipts.some((row, i) => row.sequence !== i + 1 || !Number.isSafeInteger(row.at) || row.at < plan.createdAt ||
        !['install', 'stage', ...safety].includes(row.command))) fail('original-journal');
  const pending = journal.pending, stages = journal.receipts.filter(row => row.command === 'stage');
  if (command === 'reconcile-stage') {
    if (pending === null) {
      if (stages.length !== 1 || stages[0].reconciled !== true) fail('stage-not-pending');return {reconciled: true};
    }
    if (journal.closed || stages.length || pending.command !== 'stage' || pending.sequence !== journal.receipts.length + 1 ||
        !Number.isSafeInteger(pending.startedAt) || pending.startedAt < plan.createdAt || pending.startedAt >= plan.expiresAt) fail('stage-not-pending');
    return {reconciled: false};
  }
  if (stages.length !== 1 || stages[0].reconciled !== true || pending !== null && (pending.command !== command ||
      pending.sequence !== journal.receipts.length + 1 || !Number.isSafeInteger(pending.startedAt))) fail('stage-not-reconciled');
  return {reconciled: true};
}
function assertUnused(installation, plan, command) {
  if (!installation || !same(installation.proof, registrationInstallationProof(plan)) || installation.mode !== 'paused' ||
      installation.unused !== true || typeof installation.retired !== 'boolean' ||
      command === 'reconcile-stage' && installation.retired !== false || command === 'remove-endpoint' && installation.retired !== true) fail('scope-not-unused-paused');
}
function assertSnapshot(snapshot, plan, command, now) {
  if (!snapshot || snapshot.projectId !== plan.target.projectId || snapshot.number !== plan.target.number ||
      !Number.isSafeInteger(snapshot.observedAt) || !Number.isSafeInteger(now) || snapshot.observedAt > now || now - snapshot.observedAt > 60000 ||
      snapshot.emailMode !== 'OFF' || snapshot.hook !== null && !(command === 'detach' && snapshot.hook === plan.endpointUri)) fail('auth-not-withdrawn');
  // The concrete adapter intentionally skips App Check during restoration.
  // Null means not read; it is never promoted into an OFF/enforcement proof.
  if (command === 'reconcile-stage' ? snapshot.appCheckMode !== 'OFF' : ![null, 'OFF'].includes(snapshot.appCheckMode)) fail('appcheck-changed');
  if (command === 'reconcile-stage' && (!snapshot.endpoint || snapshot.endpoint.uri !== plan.endpointUri ||
      snapshot.endpoint.artifactDigest !== plan.release.artifactDigest || snapshot.installation?.mode !== 'paused' || snapshot.installation?.retired !== false)) fail('stage-not-visible');
}
// Ports are ordinary in-process test seams. The CLI exposes no replacement for
// gates, cloud session, the reader, or the original transition/window kernel.
export function createRegistrationGuardCleanupAdapter({base, installation, plan, command, check, clock = Date.now}) {
  if (!commands.includes(command) || typeof base?.inspect !== 'function' || typeof installation?.inspectUnused !== 'function' || typeof check !== 'function') fail('adapter');
  const kernelCommand = command === 'reconcile-stage' ? 'stage' : command;
  return {...base, async inspect(active, context) {
    if (active.digest !== plan.digest || context.command !== kernelCommand) fail('operation-binding');
    await check();const unused = await installation.inspectUnused(plan);assertUnused(unused, plan, command);
    const snapshot = await base.inspect(active, context);assertSnapshot(snapshot, plan, command, clock());return snapshot;
  }, async mutate(operation, active, expected) {
    if (command === 'reconcile-stage' || operation !== command || !safety.includes(operation) || active.digest !== plan.digest) fail('mutation-forbidden');
    await check();return base.mutate(operation, active, expected);
  }, async prepare() {fail('deployment-forbidden');}};
}
const exec = (root, args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', windowsHide: true}).trim();
function paths(root) {return {manifestPath: resolve(root, 'build/registration-guard-candidate.manifest.json'), artifactDirectory: resolve(root, 'build/registration-guard-candidate')};}
async function verifySources({root, oldRoot, sourceCommit, ciRun, attemptId, planDigest}) {
  if (realpathSync(root) !== realpathSync(rootDefault) || !isAbsolute(oldRoot) || realpathSync(root) === realpathSync(oldRoot)) fail('source-roots');
  const newRelease = verifyRegistrationGuardCandidateRelease({root, sourceCommit, ciRun, ...paths(root)});
  // The helper and its tests are not part of the Functions artifact. Bind their
  // actual tracked bytes explicitly to the new successful tools CI commit.
  for (const file of ['tools/registration_guard_cleanup.mjs', 'tools/registration_guard_cleanup.test.mjs']) {
    if (readFileSync(resolve(root, file), 'utf8').replaceAll('\r\n', '\n') !== execFileSync('git', ['show', `${sourceCommit}:${file}`],
      {cwd: root, encoding: 'utf8', windowsHide: true}).replaceAll('\r\n', '\n')) fail('helper-source');
  }
  const old = registrationGuardCleanupOriginal;
  verifyRegistrationGuardCandidateSource({root: oldRoot, sourceCommit: old.sourceCommit, ...paths(oldRoot)});
  // Import only after checking the exact clean original commit. Its original
  // operatorFiles list is authoritative for the old operator, not the new list.
  const originalWindow = await import(pathToFileURL(resolve(oldRoot, 'tools/registration_guard_window.mjs')).href);
  const originalDeployment = await import(pathToFileURL(resolve(oldRoot, 'tools/registration_guard_deployment.mjs')).href);
  const directory = originalWindow.registrationGuardJournalDirectory(oldRoot);
  if (realpathSync(registrationGuardJournalDirectory(root)) !== realpathSync(directory)) fail('common-journal');
  const envelope = readPrivate(directory, registrationGuardAttemptFile(attemptId)), plan = assertRegistrationGuardCleanupBinding(envelope, {attemptId, planDigest});
  const verifiedOld = await originalWindow.verifyRegistrationGuardWindowRelease({root: oldRoot, plan});
  const newProof = {...newRelease, operatorDigest: registrationGuardOperatorDigest(root, sourceCommit), full: true};
  const oldProof = {...verifiedOld, ciRun: String(plan.release.ci.runId)};
  assertRegistrationGuardCleanupSources({newProof, oldProof}, {sourceCommit, ciRun});
  const check = async () => {
    const current = verifyRegistrationGuardCandidateSource({root, sourceCommit, ...paths(root)});
    const prior = await originalWindow.verifyRegistrationGuardWindowRelease({root: oldRoot, plan, offline: true});
    if (current.artifactDigest !== newProof.artifactDigest || registrationGuardOperatorDigest(root, sourceCommit) !== newProof.operatorDigest ||
        prior.sourceCommit !== oldProof.sourceCommit || prior.artifactDigest !== oldProof.artifactDigest || prior.operatorDigest !== oldProof.operatorDigest ||
        exec(root, ['rev-parse', 'HEAD']) !== sourceCommit) fail('source-drift');
  };
  return {envelope, plan, directory, newProof, oldProof, check, originalWindow, originalDeployment,
    manifest: JSON.parse(readFileSync(paths(oldRoot).manifestPath, 'utf8'))};
}
export async function runRegistrationGuardCleanup({root = rootDefault, oldRoot, sourceCommit, ciRun, attemptId, planDigest, command, apply = false, recover = false},
  {verify = verifySources, openSession = openRegistrationGuardSession, createAdapter = createRegistrationGuardCloudAdapter,
    original = registrationGuardCleanupOriginal, clock = Date.now} = {}) {
  if (apply !== true || !commands.includes(command) || attemptId !== original.attemptId || planDigest !== original.planDigest) fail('explicit-cleanup-required');
  const verified = await verify({root, oldRoot, sourceCommit, ciRun, attemptId, planDigest});
  assertRegistrationGuardCleanupSources(verified, {sourceCommit, ciRun}, original);
  const {envelope, plan, directory, originalWindow, originalDeployment, manifest, check} = verified;
  assertRegistrationGuardCleanupBinding(envelope, {attemptId, planDigest}, original);
  const scope = plan.policy.scopeId, transitionFile = scope + '.json', attemptFile = registrationGuardAttemptFile(attemptId);
  const originalEnvelopeDigest = digest(envelope);
  const localCheck = async () => {
    await check();
    if (digest(readPrivate(directory, attemptFile)) !== originalEnvelopeDigest || existsSync(resolve(directory, scope + '-steady.json'))) fail('attempt-drift-or-handover');
    const global = readPrivate(directory, 'window.json');
    if (global.planDigest !== plan.digest || global.operatorDigest !== plan.release.operatorDigest) fail('window-changed');
    return assertRegistrationGuardCleanupJournal(readPrivate(directory, transitionFile), plan, command);
  };
  await localCheck();let session, authorized;
  try {
    const authorize = async (operation, active) => {
      if (command === 'reconcile-stage' || operation !== command || active?.digest !== plan.digest || typeof authorized !== 'function') fail('mutation-forbidden');
      await localCheck();await authorized(operation, active);
    };
    session = await openSession({root: oldRoot, apply: command !== 'reconcile-stage', authorizeWrite: () => authorize(command, plan), authorizeDatabase: authorize});
    const make = async ({authorize: windowAuthorize}) => {
      authorized = windowAuthorize;
      const mutation = originalDeployment.createRegistrationGuardDeployment({root: oldRoot, manifest, context: envelope.window.context,
        apply: command === 'remove-endpoint', authorize});
      const deployment = {async mutate(operation, active) {
        if (command !== 'remove-endpoint' || operation !== 'remove-endpoint') fail('deployment-forbidden');return mutation.mutate(operation, active);
      }};
      const base = createAdapter({plan, send: session.send, installation: session.installation, deployment, manifest, context: envelope.window.context, authorize, clock});
      return createRegistrationGuardCleanupAdapter({base, installation: session.installation, plan, command, check: localCheck, clock});
    };
    const journal = readPrivate(directory, transitionFile), globalState = readPrivate(directory, 'window.json');
    const replayedStage = command === 'reconcile-stage' && journal.pending === null;
    const alreadyClosed = command === 'remove-endpoint' && journal.closed === true && journal.pending === null && Number.isSafeInteger(globalState.closedAt) &&
      journal.receipts.some(row => row.command === 'remove-endpoint');
    let result;
    if (replayedStage || alreadyClosed) {
      // The old kernel cannot re-run stage after STOP. Verify its exact already
      // reconciled receipt and full live poststate instead, without a write.
      const global = openRegistrationJournal(resolve(directory, 'window.json'), {allowedRoot: directory, recover});let scoped;
      try {
        scoped = openRegistrationJournal(resolve(directory, transitionFile), {allowedRoot: directory, recover});
        await localCheck();const adapter = await make({authorize: async () => fail('mutation-forbidden')});
        const snapshot = await adapter.inspect(plan, {command: replayedStage ? 'stage' : command, restoring: !replayedStage});await localCheck();
        if (alreadyClosed && (snapshot.endpoint !== null || snapshot.hook !== null || snapshot.installation?.retired !== true)) fail('closed-state-changed');
        result = replayedStage ? {reconciled: true, replay: true, command: 'stage'} : {unchanged: true, replay: true, closed: true, command};
      } finally {scoped?.close();global.close();}
    } else result = await originalWindow.runRegistrationGuardWindow({root: oldRoot, plan, command: command === 'reconcile-stage' ? 'stage' : command,
      recover, createAdapter: make, clock, verifyRelease: async ({offline}) => {await localCheck();return {...verified.oldProof, full: !offline};}});
    const final = readPrivate(directory, transitionFile);
    if (final.stopped !== true) fail('stop-lost');
    return {command, result, cleanupSource: sourceCommit, cleanupCiRun: String(ciRun), cleanupOperatorDigest: verified.newProof.operatorDigest,
      originalSource: verified.oldProof.sourceCommit, originalCiRun: verified.oldProof.ciRun, originalOperatorDigest: verified.oldProof.operatorDigest,
      originalPlanDigest: plan.digest, correctedReader: true, stopped: true};
  } finally {await session?.close();}
}
export function parseRegistrationGuardCleanupArguments(argv) {
  const options = {};
  for (const value of argv) {
    const match = /^--(source|ci|old-root|attempt|plan|step|apply|recover)(?:=(.+))?$/.exec(value);
    if (!match || Object.hasOwn(options, match[1])) fail('arguments');options[match[1]] = match[2] ?? true;
  }
  if (!/^[a-f0-9]{40}$/.test(options.source ?? '') || !/^[1-9][0-9]*$/.test(String(options.ci)) ||
      typeof options['old-root'] !== 'string' || !isAbsolute(options['old-root']) || options.attempt !== registrationGuardCleanupOriginal.attemptId ||
      options.plan !== registrationGuardCleanupOriginal.planDigest || !commands.includes(options.step) || options.apply !== true ||
      options.recover !== undefined && options.recover !== true) fail('arguments');
  return {sourceCommit: options.source, ciRun: String(options.ci), oldRoot: options['old-root'], attemptId: options.attempt,
    planDigest: options.plan, command: options.step, apply: true, recover: options.recover === true};
}
export function registrationGuardCleanupFailureReason(error) {
  return /^registration-(?:cleanup|window|transition|cloud|deployment|not-sent)-[a-z0-9-]+$/.test(error?.message) ? error.message : 'registration-cleanup-unconfirmed';
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runRegistrationGuardCleanup(parseRegistrationGuardCleanupArguments(process.argv.slice(2)))
    .then(result => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch(error => {process.stderr.write(registrationGuardCleanupFailureReason(error) + '\n');process.exitCode = 1;});
}
