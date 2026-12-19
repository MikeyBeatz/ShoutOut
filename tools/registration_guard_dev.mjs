// Approved DEV controller. Explicit commands, durable common-repository state,
// exact source/full CI gates and no automatic fixture or legal acceptance.
import {execFileSync} from 'node:child_process';
import {readFileSync, existsSync, lstatSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes, createHash} from 'node:crypto';
import {prepareRegistrationGuardCandidate, verifyRegistrationGuardCandidateRelease} from './registration_guard_release.mjs';
import {registrationGuardOperatorDigest, registrationGuardJournalDirectory, prepareRegistrationGuardWindowPlan,
  runRegistrationGuardWindow} from './registration_guard_window.mjs';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest, RegistrationGuardNotSent} from './registration_guard_transition.mjs';
import {makeRegistrationGuardSetupPlan, validateRegistrationGuardSetupPlan, createRegistrationGuardSetup, completeRegistrationGuardSetup, guardRuntimeAccount} from './registration_guard_setup.mjs';
import {openRegistrationGuardSession, collectRegistrationGuardReadiness} from './registration_guard_cloud_transport.mjs';
import {collectRegistrationGuardEnvironment, bindRegistrationGuardWorkerIam, assertRegistrationGuardEnvironment,
  collectRegistrationGuardWorkerProof, observeRegistrationGuardMaintenance} from './registration_guard_workers.mjs';
import {prepareRegistrationGuardDeployment, prepareRegistrationGuardMaintenanceArtifacts, createRegistrationGuardDeployment} from './registration_guard_deployment.mjs';
import {createRegistrationGuardCloudAdapter} from './registration_guard_cloud.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {handoverRegistrationGuard, watchRegistrationGuard} from './registration_guard_lifecycle.mjs';
import {stageRegistrationGuardWorkers} from './registration_guard_worker_stage.mjs';
import {createRegistrationCliObserver, runRegistrationGuardWorkerCli} from './registration_guard_cli.mjs';
import {approvedRegistrationFollowupParent, prepareRegistrationGuardFollowupRecord, validateRegistrationGuardFollowup,
  assertRegistrationFollowupParentFiles, assertRegistrationFollowupCommandFiles} from './registration_guard_followup.mjs';
import {approvedRegistrationLogRecoveryParent, prepareRegistrationGuardLogRecoveryRecord, validateRegistrationGuardLogRecovery,
  assertRegistrationLogRecoveryParentFiles, assertRegistrationLogRecoveryCommandFiles} from './registration_guard_log_recovery.mjs';
import {prepareRegistrationGuardAttemptRecord, validateRegistrationGuardAttempt, registrationGuardAttemptFile,
  assertRegistrationAttemptParentFiles, assertRegistrationAttemptCommandFiles} from './registration_guard_attempt.mjs';
import {createRegistrationGuardReadWait, waitRegistrationGuardWorkers, assertRegistrationGuardWorkerReadiness, assertRegistrationGuardClientReadiness} from './registration_guard_preparation.mjs';
import {assertRegistrationGuardPreparedSnapshot} from './registration_guard_transition.mjs';

const rootDefault = fileURLToPath(new URL('..', import.meta.url));
const fail = reason => {throw Error('registration-dev-' + reason);};
const equal = (a, b) => digest(a) === digest(b);
const git = (root, args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', windowsHide: true}).trim();
function exactSource(root, source) {if (git(root, ['rev-parse', 'HEAD']) !== source || git(root, ['status', '--porcelain', '--untracked-files=all'])) fail('source-drift');}
function stateStore(root, recover = false, followup = false, logRecovery = false, attempt) {
  if (typeof followup !== 'boolean' || typeof logRecovery !== 'boolean' || Number(followup) + Number(logRecovery) + Number(attempt !== undefined) > 1) fail('attempt-selector');
  const directory = registrationGuardJournalDirectory(root), file = attempt !== undefined ? registrationGuardAttemptFile(attempt) : logRecovery ? 'log-recovery.json' : followup ? 'followup.json' : 'setup.json';
  const store = openRegistrationJournal(resolve(directory, file), {allowedRoot: directory, recover});
  return {...store, load() {const row = store.load();if (row && (!!row.followup !== followup || !!row.logRecovery !== logRecovery || !!row.attempt !== (attempt !== undefined) || row.attempt && row.attempt.id !== attempt)) fail('attempt-selector');return row;}};
}
export function effectiveRegistrationGuardSetupRelease({plan, readyRelease}) {
  validateRegistrationGuardSetupPlan(plan);if (!readyRelease) return plan.release;
  const {digest: hash, ...body} = readyRelease, r = readyRelease.release;
  if (Object.keys(readyRelease).sort().join(',') !== 'checkedAt,digest,previousReleaseDigest,release,setupDigest,version' ||
      body.version !== 1 || body.setupDigest !== plan.digest || body.previousReleaseDigest !== digest(plan.release) || hash !== digest(body) ||
      !Number.isSafeInteger(body.checkedAt) || body.checkedAt < plan.createdAt || body.checkedAt > Date.now() ||
      !r || Object.keys(r).sort().join(',') !== 'artifactDigest,ciRun,operatorDigest,sourceCommit' ||
      !/^[a-f0-9]{40}$/.test(r.sourceCommit ?? '') || !['artifactDigest', 'operatorDigest'].every(key => /^[a-f0-9]{64}$/.test(r[key] ?? '')) ||
      !/^[1-9][0-9]*$/.test(String(r.ciRun))) fail('setup-release-binding');return r;
}
function validateEnvelope(row) {
  if (!row || row.version !== 1 || !row.plan || !row.before || row.plan.baselineDigest !== row.before.digest) fail('setup-state');
  if (row.followup) validateRegistrationGuardFollowup(row);
  if (row.logRecovery) validateRegistrationGuardLogRecovery(row);
  if (row.attempt) validateRegistrationGuardAttempt(row);
  effectiveRegistrationGuardSetupRelease(row);const {digest: hash, ...body} = row.before;if (hash !== digest(body)) fail('baseline-drift');return row;
}
async function closedRecoveryCloud(session, parent, pilot, root) {
  await verifySetupState(session, parent);
  const ready = await collectRegistrationGuardReadiness(session.send);
  const after = await bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send));
  if (ready.auth.hook || ready.auth.emailMode !== 'OFF' || ready.appCheckMode !== 'OFF' || !ready.guardSecretPresent ||
      ready.functions.length !== 38 || ready.functions.some(row => row.state !== 'ACTIVE' || row.name === 'registrationCreateGuardDev')) fail('recovery-baseline');
  assertRegistrationGuardEnvironment(parent.window.before, after, {webMayChange: false, guardPresent: false});
  const {plan, before, context, bundles} = parent.window;
  const proof = await collectRegistrationGuardWorkerProof({send: session.send, plan, before, context, bundles, guardPresent: false});
  if (proof.ready !== true || proof.workers.some(row => row.sourceDigest !== approvedRegistrationLogRecoveryParent.workerBundleDigest ||
      row.revision !== approvedRegistrationLogRecoveryParent.workerRevisions[row.name])) fail('recovery-worker-proof');
  for (const previous of [parent.window.plan, JSON.parse(readFileSync(resolve(registrationGuardJournalDirectory(root), 'setup.json'), 'utf8')).window.plan]) {
    const installed = await session.installation.inspectUnused(previous);
    if (installed?.mode !== 'paused' || installed.retired !== true || installed.unused !== true) fail('recovery-scope-used');
  }
  const accounts = await session.inspectPilotAddresses(pilot.addresses);
  if (accounts.length !== 2 || accounts.some(row => row.present !== false)) fail('recovery-address-used');
  const revision = proof.workers.find(row => row.name === 'resumeAccountDeletionJobsDev').revision;
  const tick = await observeRegistrationGuardMaintenance({send: session.send, plan, revision});
  if (!tick.observed) fail('recovery-maintenance-unproved');
  return {proof, tick, after, ready};
}
export async function prepareRegistrationGuardDevLogRecovery({root = rootDefault, setupDigest, sourceCommit, ciRun, recover = false}) {
  if (setupDigest !== approvedRegistrationFollowupParent.setupDigest) fail('recovery-setup');
  exactSource(root, sourceCommit);const artifact = prepareRegistrationGuardCandidate({root});
  const proof = verifyRegistrationGuardCandidateRelease({root, sourceCommit, ciRun, manifestPath: artifact.manifestPath, artifactDirectory: artifact.directory});
  git(root, ['merge-base', '--is-ancestor', approvedRegistrationLogRecoveryParent.sourceCommit, sourceCommit]);
  const release = {sourceCommit, ciRun: String(ciRun), artifactDigest: proof.artifactDigest, operatorDigest: registrationGuardOperatorDigest(root, sourceCommit)};
  const pilot = privatePilot(root);let session;
  try {
    const result = await prepareRegistrationGuardLogRecoveryRecord({directory: registrationGuardJournalDirectory(root), release, pilotInputDigest: pilot.digest, recover,
      verifyParent: async ({parent}) => {
        validateEnvelope(parent);session = await openRegistrationGuardSession({root});await closedRecoveryCloud(session, parent, pilot, root);
        if (privatePilot(root).digest !== pilot.digest) fail('pilot-drift');exactSource(root, sourceCommit);
      }});
    return {prepared: true, replay: result.replay, recoveryDigest: result.envelope.logRecovery.digest, setupDigest, sourceCommit,
      freshReadOnly: !result.replay, cloudWrites: 0, timedWindowStarted: !!result.envelope.window};
  } finally {await session?.close();}
}
export async function prepareRegistrationGuardDevAttempt({root = rootDefault, setupDigest, sourceCommit, ciRun, parentFile, attemptId, recover = false}) {
  if (setupDigest !== approvedRegistrationFollowupParent.setupDigest) fail('attempt-setup');
  exactSource(root, sourceCommit);const artifact = prepareRegistrationGuardCandidate({root});
  const proof = verifyRegistrationGuardCandidateRelease({root, sourceCommit, ciRun, manifestPath: artifact.manifestPath, artifactDirectory: artifact.directory});
  const release = {sourceCommit, ciRun: String(ciRun), artifactDigest: proof.artifactDigest, operatorDigest: registrationGuardOperatorDigest(root, sourceCommit)};
  const pilot = privatePilot(root);let session;
  try {
    const result = await prepareRegistrationGuardAttemptRecord({directory: registrationGuardJournalDirectory(root), release, parentFile, attemptId,
      pilotInputDigest: pilot.digest, recover, verifyParent: async ({parent}) => {
        validateEnvelope(parent);git(root, ['merge-base', '--is-ancestor', parent.window.plan.release.sourceCommit, sourceCommit]);
        session = await openRegistrationGuardSession({root});await closedAttemptCloud(session, parent, pilot, root);
        if (privatePilot(root).digest !== pilot.digest) fail('pilot-drift');exactSource(root, sourceCommit);
      }});
    return {prepared: true, replay: result.replay, attemptId, setupDigest, sourceCommit, cloudWrites: 0, timedWindowStarted: !!result.envelope.window};
  } finally {await session?.close();}
}
async function closedAttemptCloud(session, parent, pilot, root) {
  await verifySetupState(session, parent);
  const ready = await collectRegistrationGuardReadiness(session.send);
  const after = await bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send));
  if (ready.auth.hook || ready.auth.emailMode !== 'OFF' || ready.appCheckMode !== 'OFF' || !ready.guardSecretPresent ||
      ready.functions.length !== 38 || ready.functions.some(row => row.state !== 'ACTIVE' || row.name === 'registrationCreateGuardDev')) fail('attempt-baseline');
  assertRegistrationGuardEnvironment(parent.window.before, after, {webMayChange: false, guardPresent: false});
  const proof = await collectRegistrationGuardWorkerProof({send: session.send, ...parent.window, guardPresent: false});
  if (proof.ready !== true) fail('attempt-worker-proof');
  const directory = registrationGuardJournalDirectory(root), files = new Set(['setup.json']);
  if (parent.followup || parent.logRecovery || parent.attempt) files.add('followup.json');
  if (parent.logRecovery || parent.attempt) files.add('log-recovery.json');
  for (const reference of parent.attempt?.references ?? []) if (/^(?:setup|followup|log-recovery|attempt-[a-f0-9]{32})\.json$/.test(reference.file)) files.add(reference.file);
  const plans = new Map([[parent.window.plan.digest, parent.window.plan]]);
  for (const file of files) {
    if (!existsSync(resolve(directory, file))) continue;
    if (lstatSync(resolve(directory, file)).isSymbolicLink()) fail('attempt-parent-file');
    const record = JSON.parse(readFileSync(resolve(directory, file), 'utf8'));
    if (record.window) plans.set(record.window.plan.digest, record.window.plan);
  }
  for (const plan of plans.values()) {
    const installed = await session.installation.inspectUnused(plan);
    if (installed?.mode !== 'paused' || installed.retired !== true || installed.unused !== true) fail('attempt-scope-used');
  }
  const accounts = await session.inspectPilotAddresses(pilot.addresses);
  if (accounts.length !== 2 || accounts.some(row => row.present !== false)) fail('attempt-address-used');
  return {proof, after, ready};
}
function privatePilot(root) {
  const path = resolve(registrationGuardJournalDirectory(root), 'pilot-input.json');
  if (lstatSync(path).isSymbolicLink() || !lstatSync(path).isFile()) fail('pilot-file');
  const input = JSON.parse(readFileSync(path, 'utf8'));
  if (input.version !== 1 || input.projectId !== 'shoutout-dev-46c81' || input.setupDigest !== approvedRegistrationFollowupParent.setupDigest || input.maxAccounts !== 2 ||
      typeof input.addresses?.personalEmail !== 'string' || typeof input.addresses?.businessEmail !== 'string') fail('pilot-binding');
  return {digest: digest(input), addresses: [input.addresses.personalEmail, input.addresses.businessEmail]};
}
export function assertRegistrationGuardFollowupCloud({parent, ready, after, installation, accounts}) {
  const before = parent.window.before;
  if (ready.auth.hook || ready.auth.emailMode !== 'OFF' || ready.appCheckMode !== 'OFF' || !ready.guardSecretPresent ||
      ready.functions.length !== 38 || ready.functions.some(row => row.state !== 'ACTIVE' || row.name === 'registrationCreateGuardDev')) fail('followup-baseline');
  assertRegistrationGuardEnvironment(before, after, {webMayChange: false, guardPresent: false});
  for (const worker of after.workers) {
    const old = before.functions.find(row => row.name === worker.name), current = after.functions.find(row => row.name === worker.name);
    if (!old || !(current.metadataDigest === old.metadataDigest || current.equivalentMetadataDigests.includes(old.metadataDigest)) ||
        worker.iamDigest !== before.workers.find(row => row.name === worker.name)?.iamDigest) fail('followup-worker-drift');
  }
  if (installation?.mode !== 'paused' || installation.retired !== true || installation.unused !== true) fail('followup-parent-not-retired');
  if (!Array.isArray(accounts) || accounts.length !== 2 || !equal(accounts.map(row => row.kind).sort(), ['business', 'personal']) ||
      accounts.some(row => row.present !== false)) fail('followup-address-used');
  return true;
}
export function assertRegistrationGuardWorkerBaseline(before, current) {
  for (const name of ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev']) {
    const old = before.functions.find(row => row.name === name), fresh = current.functions.find(row => row.name === name);
    const oldIam = before.workers.find(row => row.name === name)?.iamDigest;
    if (!old || !fresh || !(fresh.metadataDigest === old.metadataDigest || fresh.equivalentMetadataDigests?.includes(old.metadataDigest)) ||
        !oldIam || current.workers.find(row => row.name === name)?.iamDigest !== oldIam) fail('worker-baseline-drift');
  }
}
async function closedParentCloud(session, parent, pilot) {
  await verifySetupState(session, parent);
  const ready = await collectRegistrationGuardReadiness(session.send);
  const after = await bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send));
  let installation;
  try {installation = await session.installation.inspectUnused(parent.window.plan);} catch (error) {
    if (error.message === 'registration-install-used') fail('followup-parent-used');throw error;
  }
  const accounts = await session.inspectPilotAddresses(pilot.addresses);
  assertRegistrationGuardFollowupCloud({parent, ready, after, installation, accounts});
}
export async function prepareRegistrationGuardDevFollowup({root = rootDefault, setupDigest, sourceCommit, ciRun, recover = false}) {
  if (setupDigest !== approvedRegistrationFollowupParent.setupDigest) fail('followup-setup');
  exactSource(root, sourceCommit);const artifact = prepareRegistrationGuardCandidate({root});
  const proof = verifyRegistrationGuardCandidateRelease({root, sourceCommit, ciRun, manifestPath: artifact.manifestPath, artifactDirectory: artifact.directory});
  git(root, ['merge-base', '--is-ancestor', approvedRegistrationFollowupParent.sourceCommit, sourceCommit]);
  const release = {sourceCommit, ciRun: String(ciRun), artifactDigest: proof.artifactDigest, operatorDigest: registrationGuardOperatorDigest(root, sourceCommit)};
  const pilot = privatePilot(root);let session;
  try {
    const result = await prepareRegistrationGuardFollowupRecord({directory: registrationGuardJournalDirectory(root), release, pilotInputDigest: pilot.digest, recover,
      verifyParent: async ({parent}) => {
        validateEnvelope(parent);session = await openRegistrationGuardSession({root});await closedParentCloud(session, parent, pilot);
        if (privatePilot(root).digest !== pilot.digest) fail('pilot-drift');exactSource(root, sourceCommit);
      }});
    return {prepared: true, replay: result.replay, followupDigest: result.envelope.followup.digest, setupDigest, sourceCommit, cloudWrites: 0, timedWindowStarted: !!result.envelope.window};
  } finally {await session?.close();}
}
export function verifyRegistrationGuardSetupRelease({root, plan, readyRelease}) {
  const release = effectiveRegistrationGuardSetupRelease({plan, readyRelease});
  const result = verifyRegistrationGuardCandidateRelease({root, sourceCommit: release.sourceCommit, ciRun: release.ciRun,
    manifestPath: resolve(root, 'build/registration-guard-candidate.manifest.json'), artifactDirectory: resolve(root, 'build/registration-guard-candidate')});
  if (result.artifactDigest !== release.artifactDigest || registrationGuardOperatorDigest(root, result.sourceCommit) !== release.operatorDigest) fail('release-drift');
  return result;
}
export async function prepareRegistrationGuardDevSetup({root = rootDefault, sourceCommit, ciRun}) {
  exactSource(root, sourceCommit);const artifact = prepareRegistrationGuardCandidate({root});
  const release = verifyRegistrationGuardCandidateRelease({root, sourceCommit, ciRun, manifestPath: artifact.manifestPath, artifactDirectory: artifact.directory});
  const store = stateStore(root);let session;
  try {
    if (await store.load()) fail('setup-already-exists');session = await openRegistrationGuardSession({root});
    const readiness = await collectRegistrationGuardReadiness(session.send);
    if (readiness.functions.some(row => row.name === 'registrationCreateGuardDev') || readiness.guardSecretPresent ||
        readiness.runtimeAccounts.some(row => row.email === guardRuntimeAccount) || readiness.auth.hook || readiness.auth.emailMode !== 'OFF' || readiness.appCheckMode !== 'OFF') fail('baseline-not-empty');
    const before = await bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send));
    if (before.functions.length !== 38) fail('baseline-function-count');
    const plan = makeRegistrationGuardSetupPlan({baselineDigest: before.digest, release: {sourceCommit, artifactDigest: release.artifactDigest,
      operatorDigest: registrationGuardOperatorDigest(root, sourceCommit), ciRun: String(ciRun)}});
    exactSource(root, sourceCommit);await store.save({version: 1, plan, before, steps: null, window: null});
    return {setupDigest: plan.digest, baselineDigest: before.digest, sourceCommit};
  } finally {await session?.close();store.close();}
}
export async function runRegistrationGuardDevSetup({root = rootDefault, setupDigest, apply = false, recover = false}) {
  if (apply !== true) throw new RegistrationGuardNotSent('setup-disabled');const store = stateStore(root, recover);let session;
  try {
    let envelope = validateEnvelope(await store.load());if (envelope.plan.digest !== setupDigest) fail('setup-digest');
    verifyRegistrationGuardSetupRelease({root, plan: envelope.plan, readyRelease: envelope.readyRelease});
    const authorize = async () => {exactSource(root, effectiveRegistrationGuardSetupRelease(envelope).sourceCommit);await session.verifyOperator();};
    session = await openRegistrationGuardSession({root, apply, authorizeSetup: async ({sensitive}) => {
      await authorize();if (sensitive && envelope.steps?.pending?.action !== 'version') fail('key-recovery-without-pending');
    }});
    const port = createRegistrationGuardSetup({send: session.setupSend, apply: envelope.readyRelease ? false : apply, authorize, operatorMember: session.operatorMember});
    const inner = {load: async () => envelope.steps, save: async steps => {envelope = {...envelope, steps};await store.save(envelope);}};
    await completeRegistrationGuardSetup({plan: envelope.plan, store: inner, port});
    const account = envelope.steps.receipts.find(row => row.action === 'account').proof, version = envelope.steps.receipts.find(row => row.action === 'version').proof;
    return {setupDigest, runtimeAccount: account.runtimeAccount, runtimeUniqueId: account.runtimeUniqueId, secretVersion: version.secretVersion, keyFingerprint: version.keyFingerprint};
  } finally {await session?.close();store.close();}
}
// A later protocol correction may finish this unstarted setup by READS ONLY.
// Original resource markers, receipts, key/version and plan digest never move.
export async function completeRegistrationGuardDevSetupReadOnly({root = rootDefault, setupDigest, sourceCommit, ciRun}) {
  exactSource(root, sourceCommit);const artifact = prepareRegistrationGuardCandidate({root});
  const current = verifyRegistrationGuardCandidateRelease({root, sourceCommit, ciRun, manifestPath: artifact.manifestPath, artifactDirectory: artifact.directory});
  const store = stateStore(root);let session;
  try {
    let envelope = validateEnvelope(await store.load());
    if (envelope.plan.digest !== setupDigest || envelope.window || envelope.steps?.pending ||
        !Array.isArray(envelope.steps?.receipts) || ![6, 7].includes(envelope.steps.receipts.length) ||
        envelope.plan.release.sourceCommit !== '1fc57b08635bf40306115bfafeca9dc2216b3fcd' || envelope.plan.release.ciRun !== '50196273109') fail('read-only-completion-binding');
    git(root, ['merge-base', '--is-ancestor', envelope.plan.release.sourceCommit, sourceCommit]);
    session = await openRegistrationGuardSession({root}); // No write capability.
    const readiness = await collectRegistrationGuardReadiness(session.send);
    if (readiness.auth.hook || readiness.auth.emailMode !== 'OFF' || readiness.appCheckMode !== 'OFF') fail('read-only-completion-active');
    const before = await collectRegistrationGuardEnvironment(session.send);
    assertRegistrationGuardEnvironment(envelope.before, before, {webMayChange: true, guardPresent: false});
    const port = createRegistrationGuardSetup({send: session.setupSend, operatorMember: session.operatorMember});
    const inner = {load: async () => envelope.steps, save: async steps => {envelope = {...envelope, steps};await store.save(envelope);}};
    await completeRegistrationGuardSetup({plan: envelope.plan, store: inner, port});runtimeContext(envelope);
    const release = {sourceCommit, artifactDigest: current.artifactDigest, operatorDigest: registrationGuardOperatorDigest(root, sourceCommit), ciRun: String(ciRun)};
    const body = {version: 1, setupDigest, previousReleaseDigest: digest(envelope.plan.release), release, checkedAt: Date.now()};
    envelope = {...envelope, readyRelease: {...body, digest: digest(body)}};validateEnvelope(envelope);exactSource(root, sourceCommit);await store.save(envelope);
    return {setupDigest, sourceCommit, cloudReadOnly: true, steps: envelope.steps.receipts.length, timedWindowStarted: false};
  } finally {await session?.close();store.close();}
}
function runtimeContext(envelope) {
  const rows = envelope.steps?.receipts ?? [], account = rows.find(row => row.action === 'account')?.proof, version = rows.find(row => row.action === 'version')?.proof;
  if (rows.length !== 7 || !account || !version) fail('setup-incomplete');
  return {context: {runtimeAccount: account.runtimeAccount, runtimeUniqueId: account.runtimeUniqueId, secretVersion: version.secretVersion}, keyFingerprint: version.keyFingerprint};
}
async function verifySetupState(session, envelope) {
  const port = createRegistrationGuardSetup({send: session.setupSend, operatorMember: session.operatorMember});
  const store = {load: async () => envelope.steps, save: async () => fail('setup-incomplete')};
  runtimeContext(envelope);
  for (const action of ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access']) await port.step({plan: envelope.plan, store, action});
}
function watcherFile(root, plan) {return resolve(registrationGuardJournalDirectory(root), plan.policy.scopeId + '-watch.json');}
function assertWatcher(root, plan) {
  const file = watcherFile(root, plan);if (lstatSync(file).isSymbolicLink()) fail('watch-symlink');const row = JSON.parse(readFileSync(file, 'utf8')), now = Date.now();
  if (row.planDigest !== plan.digest || row.status !== 'watching' || !Number.isSafeInteger(row.pid) || row.pid <= 0 ||
      !Number.isSafeInteger(row.lastObservedAt) || row.lastObservedAt > now || now - row.lastObservedAt > 15000) fail('watch-not-ready');
  try {process.kill(row.pid, 0);} catch {fail('watch-owner-unproven');}
}
async function saveWatcher(root, plan, status) {
  const allowedRoot = registrationGuardJournalDirectory(root), store = openRegistrationJournal(watcherFile(root, plan), {allowedRoot});
  try {const old = await store.load();if (old && old.planDigest !== plan.digest) fail('watch-plan');
    if (old?.pid !== process.pid && old?.status === 'watching') {try {process.kill(old.pid, 0);fail('watch-already-running');} catch (error) {if (error.code !== 'ESRCH') throw error;}}
    await store.save({version: 1, planDigest: plan.digest, pid: process.pid, status, startedAt: old?.startedAt ?? Date.now(), lastObservedAt: Date.now()});
  } finally {store.close();}
}
function dependencyInstall(root, source) {
  let npm = process.env.npm_execpath;
  if (!npm && process.platform === 'win32') {const found = execFileSync('where.exe', ['npm.cmd'], {encoding: 'utf8', windowsHide: true}).trim().split(/\r?\n/)[0];npm = resolve(dirname(found), 'node_modules/npm/bin/npm-cli.js');}
  if (!npm) npm = resolve(dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js');
  if (!lstatSync(npm).isFile()) fail('npm-cli');
  execFileSync(process.execPath, [npm, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--prefix', source],
    {cwd: root, windowsHide: true, timeout: 300000, maxBuffer: 8 * 1024 * 1024, stdio: 'pipe'});
}
async function localWindowArtifacts({root, envelope, session, installDependencies = false}) {
  let recoveryState;
  if (envelope.attempt) {
    assertRegistrationAttemptParentFiles({directory: registrationGuardJournalDirectory(root), envelope, beforeWindow: true});
    const parent = validateEnvelope(JSON.parse(readFileSync(resolve(registrationGuardJournalDirectory(root), envelope.attempt.parentFile), 'utf8')));
    recoveryState = await closedAttemptCloud(session, parent, privatePilot(root), root);
  }
  if (envelope.logRecovery) {
    assertRegistrationLogRecoveryParentFiles({directory: registrationGuardJournalDirectory(root), envelope, beforeWindow: true});
    recoveryState = await closedRecoveryCloud(session, envelope.logRecovery.parentEnvelope, privatePilot(root), root);
  }
  if (envelope.followup) {
    assertRegistrationFollowupParentFiles({directory: registrationGuardJournalDirectory(root), envelope, beforeWindow: true});
    const parent = validateEnvelope(JSON.parse(readFileSync(resolve(registrationGuardJournalDirectory(root), 'setup.json'), 'utf8')));
    await closedParentCloud(session, parent, privatePilot(root));
  }
  await verifySetupState(session, envelope);
  const {context, keyFingerprint} = runtimeContext(envelope), manifest = JSON.parse(readFileSync(resolve(root, 'build/registration-guard-candidate.manifest.json'), 'utf8'));
  const readiness = recoveryState?.ready ?? await collectRegistrationGuardReadiness(session.send);
  const before = recoveryState?.after ?? await bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send));
  assertRegistrationGuardEnvironment(envelope.before, before, {webMayChange: true, guardPresent: false});
  if (readiness.auth.hook || readiness.guardSecretPresent !== true) fail('window-baseline');
  const currentRelease = effectiveRegistrationGuardSetupRelease(envelope), scopeId = 'dev-' + randomBytes(16).toString('hex'), release = {...currentRelease,
    ci: {headSha: currentRelease.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: currentRelease.ciRun}};
  delete release.ciRun;
  const draft = makeRegistrationGuardTransitionPlan({snapshot: {...readiness.auth, appCheckMode: readiness.appCheckMode, endpoint: null, installation: null},
    scopeId, keyFingerprint, release, exclusiveAdministration: true});
  const guard = prepareRegistrationGuardDeployment({root, plan: draft, manifest, context});
  const parentWindow = envelope.attempt ? JSON.parse(readFileSync(resolve(registrationGuardJournalDirectory(root), envelope.attempt.parentFile), 'utf8')).window : envelope.logRecovery?.parentEnvelope.window;
  const previousRegistration = parentWindow ? {plan: parentWindow.plan, context: parentWindow.context} : undefined;
  const bundles = prepareRegistrationGuardMaintenanceArtifacts({root, plan: draft, context, workers: before.workers, previousRegistration});
  if (installDependencies) for (const source of [guard.source, ...bundles.map(row => row.source)]) dependencyInstall(root, source);
  return {draft, context, keyFingerprint, manifest, before, bundles, previousRegistration};
}
export async function prepareRegistrationGuardDevDependencies({root = rootDefault, setupDigest, followup = false, logRecovery = false, attempt}) {
  const store = stateStore(root, false, followup, logRecovery, attempt);let session;
  try {const envelope = validateEnvelope(await store.load());if (envelope.plan.digest !== setupDigest || envelope.window) fail('setup-binding');
    verifyRegistrationGuardSetupRelease({root, plan: envelope.plan, readyRelease: envelope.readyRelease});session = await openRegistrationGuardSession({root});
    await localWindowArtifacts({root, envelope, session, installDependencies: true});return {prepared: true, timedWindowStarted: false};
  } finally {await session?.close();store.close();}
}
export async function prepareRegistrationGuardDevWindow({root = rootDefault, setupDigest, clientReady = false, exclusiveAdministration = false, followup = false, logRecovery = false, attempt}) {
  if (exclusiveAdministration !== true || attempt === undefined && clientReady !== true) fail('client-and-exclusive-administration-required');
  const store = stateStore(root, false, followup, logRecovery, attempt);let session;
  try {let envelope = validateEnvelope(await store.load());if (envelope.plan.digest !== setupDigest || envelope.window) fail('setup-binding');
    verifyRegistrationGuardSetupRelease({root, plan: envelope.plan, readyRelease: envelope.readyRelease});session = await openRegistrationGuardSession({root});
    const prepared = await localWindowArtifacts({root, envelope, session}), {draft, context, manifest, before} = prepared;
    const probe = createRegistrationGuardCloudAdapter({plan: draft, send: session.send, installation: session.installation, deployment: {}, manifest, context, authorize: async () => fail('read-only-probe')});
    const activeRelease = effectiveRegistrationGuardSetupRelease(envelope);
    const plan = await prepareRegistrationGuardWindowPlan({root, sourceCommit: activeRelease.sourceCommit, ciRun: activeRelease.ciRun,
      artifactDirectory: resolve(root, 'build/registration-guard-candidate'), manifestPath: resolve(root, 'build/registration-guard-candidate.manifest.json'),
      inspect: () => probe.inspect(draft), scopeId: draft.policy.scopeId, keyFingerprint: prepared.keyFingerprint, exclusiveAdministration: true});
    prepareRegistrationGuardDeployment({root, plan, manifest, context});
    const bundles = prepareRegistrationGuardMaintenanceArtifacts({root, plan, context, workers: before.workers, previousRegistration: prepared.previousRegistration});
    envelope = {...envelope, window: {plan, context, before, bundles, ...(attempt !== undefined ? {clientReadyAt: null} : {}), ...(prepared.previousRegistration ? {previousRegistration: prepared.previousRegistration} : {})}};validateEnvelope(envelope);await store.save(envelope);
    return {planDigest: plan.digest, scopeId: plan.policy.scopeId, expiresAt: plan.expiresAt, ...(attempt !== undefined ? {clientReady: false} : {})};
  } finally {await session?.close();store.close();}
}
async function loadWindow(root, setupDigest, followup = false, logRecovery = false, attempt) {
  const store = stateStore(root, false, followup, logRecovery, attempt);try {
    const row = validateEnvelope(await store.load());if (row.plan.digest !== setupDigest || !row.window) fail('window-missing');
    const {plan, context, before} = row.window, expected = runtimeContext(row), release = effectiveRegistrationGuardSetupRelease(row);
    if (!equal(context, expected.context) || plan.policy.keyFingerprint !== expected.keyFingerprint ||
        !['sourceCommit', 'artifactDigest', 'operatorDigest'].every(key => plan.release[key] === release[key]) ||
        String(plan.release.ci.runId) !== release.ciRun) fail('window-binding');
    if (row.attempt) {
      const previous = row.window.previousRegistration;
      if (previous?.plan?.digest !== row.attempt.parentWindowDigest || previous.plan.policy.scopeId !== row.attempt.parentScopeId ||
          !equal(previous.context, context)) fail('previous-registration-binding');
      if (!Object.hasOwn(row.window, 'clientReadyAt') || row.window.clientReadyAt !== null &&
          (!Number.isSafeInteger(row.window.clientReadyAt) || row.window.clientReadyAt < plan.createdAt || row.window.clientReadyAt >= plan.expiresAt)) fail('client-readiness-binding');
      // Emergency commands depend on this self-contained binding, not on
      // availability of any historical parent file.
    } else {
      const parentWindow = row.logRecovery?.parentEnvelope.window;
      if (parentWindow && !equal(row.window.previousRegistration, {plan: parentWindow.plan, context: parentWindow.context}) ||
          !parentWindow && row.window.previousRegistration !== undefined) fail('previous-registration-binding');
    }
    assertRegistrationGuardEnvironment(row.before, before, {webMayChange: true, guardPresent: false});return row;
  } finally {store.close();}
}
async function workerProof(session, window, guardPresent = true, names, maintenance = true, root, wait) {
  const inspect = () => collectRegistrationGuardWorkerProof({send: session.send, plan: window.plan, before: window.before, context: window.context, bundles: window.bundles, guardPresent, names, previousRegistration: window.previousRegistration});
  const result = wait ? await wait.read(inspect) : await inspect();
  if (!maintenance) return result;
  if (root && wait) {
    const directory = registrationGuardJournalDirectory(root), store = openRegistrationJournal(resolve(directory, window.plan.policy.scopeId + '-readiness.json'), {allowedRoot: directory, recover: true});
    try {
      const saved = await store.load();
      if (saved) {assertRegistrationGuardWorkerReadiness(saved, window.plan, result);return result;}
      const ready = await waitRegistrationGuardWorkers({plan: window.plan, inspect: async () => result, wait,
        maintenance: revision => observeRegistrationGuardMaintenance({send: session.send, plan: window.plan, revision})});
      await store.save(ready);return result;
    } finally {store.close();}
  }
  const revision = result.workers.find(row => row.name === 'resumeAccountDeletionJobsDev').revision;
  const tick = await observeRegistrationGuardMaintenance({send: session.send, plan: window.plan, revision});
  if (!tick.observed) fail('maintenance-tick-pending');return result;
}
async function observeReadWait(root, plan, event) {
  const directory = registrationGuardJournalDirectory(root), store = openRegistrationJournal(resolve(directory, plan.policy.scopeId + '-reads.json'), {allowedRoot: directory, recover: true});
  try {
    const state = await store.load() ?? {version: 1, planDigest: plan.digest, events: []};
    if (state.version !== 1 || state.planDigest !== plan.digest || !Array.isArray(state.events) || state.events.length >= 32) fail('read-diagnostic-binding');
    await store.save({...state, events: [...state.events, {...event, at: Date.now()}]});
  } finally {store.close();}
}
export async function confirmRegistrationGuardDevClientReady({root = rootDefault, setupDigest, attempt, clientReady = false, exclusiveAdministration = false}) {
  if (clientReady !== true || exclusiveAdministration !== true || attempt === undefined) fail('client-and-exclusive-administration-required');
  const envelope = await loadWindow(root, setupDigest, false, false, attempt), {plan} = envelope.window;
  assertRegistrationAttemptCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command: 'arm'});
  verifyRegistrationGuardSetupRelease({root, plan: envelope.plan, readyRelease: envelope.readyRelease});assertWatcher(root, plan);
  const session = await openRegistrationGuardSession({root});
  try {
    const check = async () => {exactSource(root, plan.release.sourceCommit);assertWatcher(root, plan);};
    const wait = createRegistrationGuardReadWait({expiresAt: plan.expiresAt, check, observe: event => observeReadWait(root, plan, event)});
    await workerProof(session, envelope.window, true, undefined, true, root, wait);
    const manifest = JSON.parse(readFileSync(resolve(root, 'build/registration-guard-candidate.manifest.json'), 'utf8'));
    const adapter = createRegistrationGuardCloudAdapter({plan, send: session.send, installation: session.installation, deployment: {}, manifest,
      context: envelope.window.context, authorize: async () => fail('client-readiness-is-read-only')});
    const snapshot = await adapter.inspect(plan, {command: 'arm'});
    assertRegistrationGuardPreparedSnapshot(snapshot, plan, Date.now());await check();
    const directory = registrationGuardJournalDirectory(root), global = openRegistrationJournal(resolve(directory, 'window.json'), {allowedRoot: directory});
    let transition, store;
    try {
      transition = openRegistrationJournal(resolve(directory, plan.policy.scopeId + '.json'), {allowedRoot: directory});
      const state = await global.load(), journal = await transition.load();
      if (state?.planDigest !== plan.digest || state.operatorDigest !== plan.release.operatorDigest || state.closedAt !== null ||
          journal?.planDigest !== plan.digest || journal.pending !== null || journal.closed !== false || journal.stopped !== false ||
          !journal.receipts.some(row => row.command === 'stage')) fail('client-readiness-not-staged');
      store = stateStore(root, false, false, false, attempt);
      const current = validateEnvelope(await store.load());if (!equal(current, envelope)) fail('client-readiness-drift');
      const now = Date.now();if (now >= plan.expiresAt) fail('client-readiness-expired');
      await store.save({...current, window: {...current.window, clientReadyAt: now}});
      return {clientReady: true, planDigest: plan.digest, expiresAt: plan.expiresAt};
    } finally {store?.close();transition?.close();global.close();}
  } finally {await session.close();}
}
export async function openRegistrationGuardDevAdapter({root, window, authorize, command}) {
  const {plan, context, before, bundles} = window;
  const check = async () => {await authorize(command, plan);exactSource(root, plan.release.sourceCommit);
    if (['install', 'stage', 'arm', 'attach'].includes(command)) assertWatcher(root, plan);};
  const wait = createRegistrationGuardReadWait({expiresAt: plan.expiresAt, check, observe: event => observeReadWait(root, plan, event)});
  const session = await openRegistrationGuardSession({root, apply: true, authorizeWrite: check, authorizeDatabase: async (operation, active) => {await authorize(operation, active);await check();}});
  const manifest = JSON.parse(readFileSync(resolve(root, 'build/registration-guard-candidate.manifest.json'), 'utf8'));
  const base = createRegistrationGuardDeployment({root, context, manifest, apply: true, authorize});
  const deployment = {mutate: (operation, active) => base.mutate(operation, active)};
  const prepare = async operation => {
    if (operation !== 'stage') return;
    const directory = registrationGuardJournalDirectory(root);
    const store = openRegistrationJournal(resolve(directory, plan.policy.scopeId + '-workers.json'), {allowedRoot: directory, recover: true});
    try {
      const current = await wait.read(async () => bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send)));
      assertRegistrationGuardEnvironment(before, current, {webMayChange: true, guardPresent: false});
      const ledger = await store.load();
      if (!ledger || ledger.pending === null && ledger.receipts?.length === 0) assertRegistrationGuardWorkerBaseline(before, current);
      // Reconstruct both exact CLI configs/selectors from the verified source
      // and original worker metadata, rather than trusting editable build files.
      const rebuilt = prepareRegistrationGuardMaintenanceArtifacts({root, plan, context, workers: before.workers, previousRegistration: window.previousRegistration});
      if (!equal(rebuilt, bundles)) fail('worker-artifact-binding');
      for (const bundle of bundles) {
        for (const [file, hash] of Object.entries(bundle.hashes)) {
          const bytes = readFileSync(resolve(bundle.source, file));if (createHash('sha256').update(bytes).digest('hex') !== hash) fail('worker-artifact-drift');
        }
        if (!existsSync(resolve(bundle.source, 'node_modules/firebase-functions/package.json'))) fail('worker-dependencies');
      }
      const observed = async (names, maintenance) => {
        for (;;) {try {return await workerProof(session, window, false, names, maintenance, root, wait);} catch (error) {
          if (!['b4-drain-traffic-not-settled', 'b4-drain-old-infrastructure-not-retired'].includes(error.message)) throw error;
          await wait.wait(20000);
        }}
      };
      await stageRegistrationGuardWorkers({plan, bundles, store, authorize: check, observe: createRegistrationCliObserver({directory, plan}),
        verifyGroup: names => observed(names, false), verifyAll: () => observed(undefined, true), run: async (bundle, {observe}) =>
          runRegistrationGuardWorkerCli({file: process.execPath, args: [resolve(root, 'tools/node_modules/firebase-tools/lib/bin/firebase.js'), 'deploy', '--only', bundle.selector,
            '--config', bundle.config, '--project', plan.target.projectId, '--non-interactive'], cwd: root,
          expiresAt: plan.expiresAt, authorize: check, observe})});
    } finally {store.close();}
  };
  const adapter = createRegistrationGuardCloudAdapter({plan, send: session.send, installation: session.installation, deployment, manifest, context,
    authorize: async (operation, active) => {await authorize(operation, active);await check();if (operation === 'arm' || operation === 'attach') {
      if (Object.hasOwn(window, 'clientReadyAt')) assertRegistrationGuardClientReadiness(window, Date.now());
      await workerProof(session, window, true, undefined, true, root, wait);
    }}});
  return {adapter: {...adapter, prepare}, session};
}
export async function runRegistrationGuardDevStep({root = rootDefault, setupDigest, command, apply = false, recover = false, followup = false, logRecovery = false, attempt}) {
  if (apply !== true) throw new RegistrationGuardNotSent('window-disabled');const envelope = await loadWindow(root, setupDigest, followup, logRecovery, attempt);let opened;
  if (followup) assertRegistrationFollowupCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (logRecovery) assertRegistrationLogRecoveryCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (attempt !== undefined) assertRegistrationAttemptCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (['install', 'stage', 'arm', 'attach'].includes(command)) assertWatcher(root, envelope.window.plan);
  try {return await runRegistrationGuardWindow({root, plan: envelope.window.plan, command, recover,
    createAdapter: async ({authorize}) => {opened = await openRegistrationGuardDevAdapter({root, window: envelope.window, authorize, command});return opened.adapter;}});
  } finally {await opened?.session.close();}
}
export function parseRegistrationGuardDevArguments(argv) {
  const [command, ...args] = argv, options = {};
  if (!['plan-setup', 'setup', 'complete-setup-readonly', 'prepare-followup', 'prepare-log-recovery', 'prepare-attempt', 'dependencies', 'begin', 'client-ready', 'step', 'watch', 'handover'].includes(command)) fail('command');
  for (const row of args) {const match = /^--(source|ci|setup|step|apply|client-ready|exclusive-admin|recover|followup|log-recovery|attempt|parent)(?:=(.+))?$/.exec(row);
    if (!match || Object.hasOwn(options, match[1])) fail('arguments');options[match[1]] = match[2] ?? true;}
  const allowed = { 'plan-setup': ['source', 'ci'], setup: ['setup', 'apply', 'recover'], 'complete-setup-readonly': ['setup', 'source', 'ci'],
    'prepare-followup': ['setup', 'source', 'ci', 'recover'], 'prepare-log-recovery': ['setup', 'source', 'ci', 'recover'],
    'prepare-attempt': ['setup', 'source', 'ci', 'recover', 'parent', 'attempt'],
    dependencies: ['setup', 'followup', 'log-recovery', 'attempt'], begin: ['setup', 'client-ready', 'exclusive-admin', 'followup', 'log-recovery', 'attempt'],
    'client-ready': ['setup', 'attempt', 'client-ready', 'exclusive-admin'],
    step: ['setup', 'step', 'apply', 'recover', 'followup', 'log-recovery', 'attempt'], watch: ['setup', 'apply', 'followup', 'log-recovery', 'attempt'], handover: ['setup', 'apply', 'followup', 'log-recovery', 'attempt'] };
  if (Object.keys(options).some(key => !allowed[command].includes(key)) ||
      ['apply', 'client-ready', 'exclusive-admin', 'recover', 'followup', 'log-recovery'].some(key => options[key] !== undefined && options[key] !== true) ||
      Number(options.followup === true) + Number(options['log-recovery'] === true) + Number(options.attempt !== undefined) > 1 ||
      options.attempt !== undefined && !/^[a-f0-9]{32}$/.test(options.attempt) ||
      command === 'prepare-attempt' && (!options.attempt || !/^(?:setup|followup|log-recovery|attempt-[a-f0-9]{32})\.json$/.test(options.parent ?? '')) ||
      ['plan-setup', 'complete-setup-readonly', 'prepare-followup', 'prepare-log-recovery', 'prepare-attempt'].includes(command) && (!/^[a-f0-9]{40}$/.test(options.source ?? '') || !/^[1-9][0-9]*$/.test(String(options.ci))) ||
      command !== 'plan-setup' && !/^[a-f0-9]{64}$/.test(options.setup ?? '')) fail('arguments');
  return {command, options};
}
export async function registrationGuardDevMain(argv) {
  const {command, options: o} = parseRegistrationGuardDevArguments(argv), root = rootDefault;
  if (command === 'plan-setup') return prepareRegistrationGuardDevSetup({root, sourceCommit: o.source, ciRun: o.ci});
  if (command === 'setup') return runRegistrationGuardDevSetup({root, setupDigest: o.setup, apply: o.apply, recover: o.recover});
  if (command === 'complete-setup-readonly') return completeRegistrationGuardDevSetupReadOnly({root, setupDigest: o.setup, sourceCommit: o.source, ciRun: o.ci});
  if (command === 'prepare-followup') return prepareRegistrationGuardDevFollowup({root, setupDigest: o.setup, sourceCommit: o.source, ciRun: o.ci, recover: o.recover});
  if (command === 'prepare-log-recovery') return prepareRegistrationGuardDevLogRecovery({root, setupDigest: o.setup, sourceCommit: o.source, ciRun: o.ci, recover: o.recover});
  if (command === 'prepare-attempt') return prepareRegistrationGuardDevAttempt({root, setupDigest: o.setup, sourceCommit: o.source, ciRun: o.ci, parentFile: o.parent, attemptId: o.attempt, recover: o.recover});
  if (command === 'dependencies') return prepareRegistrationGuardDevDependencies({root, setupDigest: o.setup, followup: o.followup, logRecovery: o['log-recovery'], attempt: o.attempt});
  if (command === 'begin') return prepareRegistrationGuardDevWindow({root, setupDigest: o.setup, clientReady: o['client-ready'], exclusiveAdministration: o['exclusive-admin'], followup: o.followup, logRecovery: o['log-recovery'], attempt: o.attempt});
  if (command === 'client-ready') return confirmRegistrationGuardDevClientReady({root, setupDigest: o.setup, attempt: o.attempt, clientReady: o['client-ready'], exclusiveAdministration: o['exclusive-admin']});
  if (command === 'step') return runRegistrationGuardDevStep({root, setupDigest: o.setup, command: o.step, apply: o.apply, recover: o.recover, followup: o.followup, logRecovery: o['log-recovery'], attempt: o.attempt});
  const envelope = await loadWindow(root, o.setup, o.followup, o['log-recovery'], o.attempt), window = envelope.window, plan = window.plan;
  if (o.followup) assertRegistrationFollowupCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (o['log-recovery']) assertRegistrationLogRecoveryCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (o.attempt) assertRegistrationAttemptCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (o.apply !== true) throw new RegistrationGuardNotSent('lifecycle-disabled');
  const open = async ({authorize}) => openRegistrationGuardDevAdapter({root, window, authorize, command: 'detach'});
  const active = [];
  const createAdapter = async input => {const row = await open(input);active.push(row.session);return row.adapter;};
  try {
    if (command === 'watch') {
      await saveWatcher(root, plan, 'watching');
      const control = new AbortController();const stop = () => control.abort();process.on('SIGINT', stop);process.on('SIGTERM', stop);
      try {const result = await watchRegistrationGuard({root, plan, createAdapter, signal: control.signal,
        observe: async row => saveWatcher(root, plan, row.event === 'watching' ? 'watching' : row.event)});
        await saveWatcher(root, plan, result.reason === 'handover' ? 'handed-over' : 'detached');return result;
      } catch (error) {await saveWatcher(root, plan, 'unconfirmed');throw error;}
      finally {process.off('SIGINT', stop);process.off('SIGTERM', stop);}
    }
    const directory = registrationGuardJournalDirectory(root), path = resolve(directory, plan.policy.scopeId + '-pilot.json');
    if (lstatSync(path).isSymbolicLink()) fail('pilot-symlink');const acceptance = JSON.parse(readFileSync(path, 'utf8'));
    return await handoverRegistrationGuard({root, plan, acceptance, createAdapter: async ({authorize}) => {
      const row = await openRegistrationGuardDevAdapter({root, window, authorize, command: 'attach'});active.push(row.session);return row.adapter;
    }, inspectWorkers: async () => {const session = await openRegistrationGuardSession({root});try {
      const wait = createRegistrationGuardReadWait({expiresAt: plan.expiresAt, check: async () => {exactSource(root, plan.release.sourceCommit);assertWatcher(root, plan);}, observe: event => observeReadWait(root, plan, event)});
      return await workerProof(session, window, true, undefined, true, root, wait);
    } finally {await session.close();}}});
  } finally {for (const session of active) await session.close();}
}
export function registrationGuardDevFailureReason(error) {
  return /^registration-(?:dev|setup|window|transition|lifecycle|workers|worker-stage|cli|deployment|cloud|followup|log-recovery|attempt|preparation|not-sent)-[a-z0-9-]+$/.test(error?.message) ? error.message : 'registration-dev-unconfirmed';
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  registrationGuardDevMain(process.argv.slice(2)).then(result => process.stdout.write(JSON.stringify(result) + '\n')).catch(error => {
    process.stderr.write(registrationGuardDevFailureReason(error) + '\n');process.exitCode = 1;
  });
}
