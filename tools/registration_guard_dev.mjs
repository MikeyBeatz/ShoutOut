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

const rootDefault = fileURLToPath(new URL('..', import.meta.url));
const fail = reason => {throw Error('registration-dev-' + reason);};
const equal = (a, b) => digest(a) === digest(b);
const git = (root, args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', windowsHide: true}).trim();
function exactSource(root, source) {if (git(root, ['rev-parse', 'HEAD']) !== source || git(root, ['status', '--porcelain', '--untracked-files=all'])) fail('source-drift');}
function stateStore(root, recover = false, followup = false) {
  if (typeof followup !== 'boolean') fail('attempt-selector');
  const directory = registrationGuardJournalDirectory(root), store = openRegistrationJournal(resolve(directory, followup ? 'followup.json' : 'setup.json'), {allowedRoot: directory, recover});
  return {...store, load() {const row = store.load();if (row && !!row.followup !== followup) fail('attempt-selector');return row;}};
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
  effectiveRegistrationGuardSetupRelease(row);const {digest: hash, ...body} = row.before;if (hash !== digest(body)) fail('baseline-drift');return row;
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
  if (envelope.followup) {
    assertRegistrationFollowupParentFiles({directory: registrationGuardJournalDirectory(root), envelope, beforeWindow: true});
    const parent = validateEnvelope(JSON.parse(readFileSync(resolve(registrationGuardJournalDirectory(root), 'setup.json'), 'utf8')));
    await closedParentCloud(session, parent, privatePilot(root));
  }
  await verifySetupState(session, envelope);
  const {context, keyFingerprint} = runtimeContext(envelope), manifest = JSON.parse(readFileSync(resolve(root, 'build/registration-guard-candidate.manifest.json'), 'utf8'));
  const readiness = await collectRegistrationGuardReadiness(session.send), before = await bindRegistrationGuardWorkerIam(session.send, await collectRegistrationGuardEnvironment(session.send));
  assertRegistrationGuardEnvironment(envelope.before, before, {webMayChange: true, guardPresent: false});
  if (readiness.auth.hook || readiness.guardSecretPresent !== true) fail('window-baseline');
  const currentRelease = effectiveRegistrationGuardSetupRelease(envelope), scopeId = 'dev-' + randomBytes(16).toString('hex'), release = {...currentRelease,
    ci: {headSha: currentRelease.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: currentRelease.ciRun}};
  delete release.ciRun;
  const draft = makeRegistrationGuardTransitionPlan({snapshot: {...readiness.auth, appCheckMode: readiness.appCheckMode, endpoint: null, installation: null},
    scopeId, keyFingerprint, release, exclusiveAdministration: true});
  const guard = prepareRegistrationGuardDeployment({root, plan: draft, manifest, context});
  const bundles = prepareRegistrationGuardMaintenanceArtifacts({root, plan: draft, context, workers: before.workers});
  if (installDependencies) for (const source of [guard.source, ...bundles.map(row => row.source)]) dependencyInstall(root, source);
  return {draft, context, keyFingerprint, manifest, before, bundles};
}
export async function prepareRegistrationGuardDevDependencies({root = rootDefault, setupDigest, followup = false}) {
  const store = stateStore(root, false, followup);let session;
  try {const envelope = validateEnvelope(await store.load());if (envelope.plan.digest !== setupDigest || envelope.window) fail('setup-binding');
    verifyRegistrationGuardSetupRelease({root, plan: envelope.plan, readyRelease: envelope.readyRelease});session = await openRegistrationGuardSession({root});
    await localWindowArtifacts({root, envelope, session, installDependencies: true});return {prepared: true, timedWindowStarted: false};
  } finally {await session?.close();store.close();}
}
export async function prepareRegistrationGuardDevWindow({root = rootDefault, setupDigest, clientReady = false, exclusiveAdministration = false, followup = false}) {
  if (clientReady !== true || exclusiveAdministration !== true) fail('client-and-exclusive-administration-required');const store = stateStore(root, false, followup);let session;
  try {let envelope = validateEnvelope(await store.load());if (envelope.plan.digest !== setupDigest || envelope.window) fail('setup-binding');
    verifyRegistrationGuardSetupRelease({root, plan: envelope.plan, readyRelease: envelope.readyRelease});session = await openRegistrationGuardSession({root});
    const prepared = await localWindowArtifacts({root, envelope, session}), {draft, context, manifest, before} = prepared;
    const probe = createRegistrationGuardCloudAdapter({plan: draft, send: session.send, installation: session.installation, deployment: {}, manifest, context, authorize: async () => fail('read-only-probe')});
    const activeRelease = effectiveRegistrationGuardSetupRelease(envelope);
    const plan = await prepareRegistrationGuardWindowPlan({root, sourceCommit: activeRelease.sourceCommit, ciRun: activeRelease.ciRun,
      artifactDirectory: resolve(root, 'build/registration-guard-candidate'), manifestPath: resolve(root, 'build/registration-guard-candidate.manifest.json'),
      inspect: () => probe.inspect(draft), scopeId: draft.policy.scopeId, keyFingerprint: prepared.keyFingerprint, exclusiveAdministration: true});
    prepareRegistrationGuardDeployment({root, plan, manifest, context});
    const bundles = prepareRegistrationGuardMaintenanceArtifacts({root, plan, context, workers: before.workers});
    envelope = {...envelope, window: {plan, context, before, bundles}};validateEnvelope(envelope);await store.save(envelope);
    return {planDigest: plan.digest, scopeId: plan.policy.scopeId, expiresAt: plan.expiresAt};
  } finally {await session?.close();store.close();}
}
async function loadWindow(root, setupDigest, followup = false) {
  const store = stateStore(root, false, followup);try {
    const row = validateEnvelope(await store.load());if (row.plan.digest !== setupDigest || !row.window) fail('window-missing');
    const {plan, context, before} = row.window, expected = runtimeContext(row), release = effectiveRegistrationGuardSetupRelease(row);
    if (!equal(context, expected.context) || plan.policy.keyFingerprint !== expected.keyFingerprint ||
        !['sourceCommit', 'artifactDigest', 'operatorDigest'].every(key => plan.release[key] === release[key]) ||
        String(plan.release.ci.runId) !== release.ciRun) fail('window-binding');
    assertRegistrationGuardEnvironment(row.before, before, {webMayChange: true, guardPresent: false});return row;
  } finally {store.close();}
}
async function workerProof(session, window, guardPresent = true, names, maintenance = true) {
  const result = await collectRegistrationGuardWorkerProof({send: session.send, plan: window.plan, before: window.before, context: window.context, bundles: window.bundles, guardPresent, names});
  if (!maintenance) return result;
  const revision = result.workers.find(row => row.name === 'resumeAccountDeletionJobsDev').revision;
  const tick = await observeRegistrationGuardMaintenance({send: session.send, plan: window.plan, revision});
  if (!tick.observed) fail('maintenance-tick-pending');return result;
}
export async function openRegistrationGuardDevAdapter({root, window, authorize, command}) {
  const {plan, context, before, bundles} = window;
  const check = async () => {await authorize(command, plan);exactSource(root, plan.release.sourceCommit);
    if (['install', 'stage', 'arm', 'attach'].includes(command)) assertWatcher(root, plan);};
  const session = await openRegistrationGuardSession({root, apply: true, authorizeWrite: check, authorizeDatabase: async (operation, active) => {await authorize(operation, active);await check();}});
  const manifest = JSON.parse(readFileSync(resolve(root, 'build/registration-guard-candidate.manifest.json'), 'utf8'));
  const base = createRegistrationGuardDeployment({root, context, manifest, apply: true, authorize});
  const deployment = {mutate: (operation, active) => base.mutate(operation, active)};
  const prepare = async operation => {
    if (operation !== 'stage') return;
    const directory = registrationGuardJournalDirectory(root);
    const store = openRegistrationJournal(resolve(directory, plan.policy.scopeId + '-workers.json'), {allowedRoot: directory, recover: true});
    try {
      const current = await collectRegistrationGuardEnvironment(session.send);assertRegistrationGuardEnvironment(before, current, {webMayChange: true, guardPresent: false});
      // Reconstruct both exact CLI configs/selectors from the verified source
      // and original worker metadata, rather than trusting editable build files.
      const rebuilt = prepareRegistrationGuardMaintenanceArtifacts({root, plan, context, workers: before.workers});
      if (!equal(rebuilt, bundles)) fail('worker-artifact-binding');
      for (const bundle of bundles) {
        for (const [file, hash] of Object.entries(bundle.hashes)) {
          const bytes = readFileSync(resolve(bundle.source, file));if (createHash('sha256').update(bytes).digest('hex') !== hash) fail('worker-artifact-drift');
        }
        if (!existsSync(resolve(bundle.source, 'node_modules/firebase-functions/package.json'))) fail('worker-dependencies');
      }
      const observed = async (names, maintenance) => {
        for (;;) {try {return await workerProof(session, window, false, names, maintenance);} catch (error) {
          if (!/b4-drain|maintenance-tick-pending/.test(error.message) || Date.now() >= plan.expiresAt) throw error;
          await new Promise(r => setTimeout(r, 5000));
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
    authorize: async (operation, active) => {await authorize(operation, active);await check();if (operation === 'arm' || operation === 'attach') await workerProof(session, window);}});
  return {adapter: {...adapter, prepare}, session};
}
export async function runRegistrationGuardDevStep({root = rootDefault, setupDigest, command, apply = false, recover = false, followup = false}) {
  if (apply !== true) throw new RegistrationGuardNotSent('window-disabled');const envelope = await loadWindow(root, setupDigest, followup);let opened;
  if (followup) assertRegistrationFollowupCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
  if (['install', 'stage', 'arm', 'attach'].includes(command)) assertWatcher(root, envelope.window.plan);
  try {return await runRegistrationGuardWindow({root, plan: envelope.window.plan, command, recover,
    createAdapter: async ({authorize}) => {opened = await openRegistrationGuardDevAdapter({root, window: envelope.window, authorize, command});return opened.adapter;}});
  } finally {await opened?.session.close();}
}
export function parseRegistrationGuardDevArguments(argv) {
  const [command, ...args] = argv, options = {};
  if (!['plan-setup', 'setup', 'complete-setup-readonly', 'prepare-followup', 'dependencies', 'begin', 'step', 'watch', 'handover'].includes(command)) fail('command');
  for (const row of args) {const match = /^--(source|ci|setup|step|apply|client-ready|exclusive-admin|recover|followup)(?:=(.+))?$/.exec(row);
    if (!match || Object.hasOwn(options, match[1])) fail('arguments');options[match[1]] = match[2] ?? true;}
  const allowed = { 'plan-setup': ['source', 'ci'], setup: ['setup', 'apply', 'recover'], 'complete-setup-readonly': ['setup', 'source', 'ci'],
    'prepare-followup': ['setup', 'source', 'ci', 'recover'], dependencies: ['setup', 'followup'], begin: ['setup', 'client-ready', 'exclusive-admin', 'followup'],
    step: ['setup', 'step', 'apply', 'recover', 'followup'], watch: ['setup', 'apply', 'followup'], handover: ['setup', 'apply', 'followup'] };
  if (Object.keys(options).some(key => !allowed[command].includes(key)) ||
      ['apply', 'client-ready', 'exclusive-admin', 'recover', 'followup'].some(key => options[key] !== undefined && options[key] !== true) ||
      ['plan-setup', 'complete-setup-readonly', 'prepare-followup'].includes(command) && (!/^[a-f0-9]{40}$/.test(options.source ?? '') || !/^[1-9][0-9]*$/.test(String(options.ci))) ||
      command !== 'plan-setup' && !/^[a-f0-9]{64}$/.test(options.setup ?? '')) fail('arguments');
  return {command, options};
}
export async function registrationGuardDevMain(argv) {
  const {command, options: o} = parseRegistrationGuardDevArguments(argv), root = rootDefault;
  if (command === 'plan-setup') return prepareRegistrationGuardDevSetup({root, sourceCommit: o.source, ciRun: o.ci});
  if (command === 'setup') return runRegistrationGuardDevSetup({root, setupDigest: o.setup, apply: o.apply, recover: o.recover});
  if (command === 'complete-setup-readonly') return completeRegistrationGuardDevSetupReadOnly({root, setupDigest: o.setup, sourceCommit: o.source, ciRun: o.ci});
  if (command === 'prepare-followup') return prepareRegistrationGuardDevFollowup({root, setupDigest: o.setup, sourceCommit: o.source, ciRun: o.ci, recover: o.recover});
  if (command === 'dependencies') return prepareRegistrationGuardDevDependencies({root, setupDigest: o.setup, followup: o.followup});
  if (command === 'begin') return prepareRegistrationGuardDevWindow({root, setupDigest: o.setup, clientReady: o['client-ready'], exclusiveAdministration: o['exclusive-admin'], followup: o.followup});
  if (command === 'step') return runRegistrationGuardDevStep({root, setupDigest: o.setup, command: o.step, apply: o.apply, recover: o.recover, followup: o.followup});
  const envelope = await loadWindow(root, o.setup, o.followup), window = envelope.window, plan = window.plan;
  if (o.followup) assertRegistrationFollowupCommandFiles({directory: registrationGuardJournalDirectory(root), envelope, command});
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
    }, inspectWorkers: async () => {const session = await openRegistrationGuardSession({root});try {return await workerProof(session, window);} finally {await session.close();}}});
  } finally {for (const session of active) await session.close();}
}
export function registrationGuardDevFailureReason(error) {
  return /^registration-(?:dev|setup|window|transition|lifecycle|workers|worker-stage|cli|followup|not-sent)-[a-z0-9-]+$/.test(error?.message) ? error.message : 'registration-dev-unconfirmed';
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  registrationGuardDevMain(process.argv.slice(2)).then(result => process.stdout.write(JSON.stringify(result) + '\n')).catch(error => {
    process.stderr.write(registrationGuardDevFailureReason(error) + '\n');process.exitCode = 1;
  });
}
