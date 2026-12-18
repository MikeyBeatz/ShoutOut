// Exactly one approved successor after the closed, confirmed worker deployment.
// Every prior envelope/journal is evidence, never authority to replay a write.
import {readFileSync, lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {registrationTransitionDigest as digest, validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';
import {approvedRegistrationFollowupParent, validateRegistrationGuardFollowup, assertRegistrationFollowupParentFiles,
  registrationGuardWatcherAlive} from './registration_guard_followup.mjs';

export const approvedRegistrationLogRecoveryParent = Object.freeze({
  setupDigest: '9dde69e2699b0930561104d056cb67d9e745d8603ee3d94727fac9195942eb9d',
  windowDigest: '9f0611fe8e2795dff57d62267ed266325bd78031233105915a0207682c215939',
  scopeId: 'dev-f54836857a9c63dd77394f7686aa3aab',
  sourceCommit: 'dae2480c9b5c927b4fde584337b31122a6d64e7a',
  closedAt: 1797634117606,
  workerBundleDigest: '3d97a7903f307ab977e87520b383efea887f7ee2fbf3a74e40b5825ce4c83ab7',
  proofDigest: '021908d1f37a3c4d5670f66c9648aa33e2eae9eb50919df199d9f2306a5562ae',
  watcherPid: 10724,
  workerRevisions: Object.freeze({accountDeletionRequestCreatedDev: 'accountdeletionrequestcreateddev-00028-hop',
    resumeAccountDeletionJobsDev: 'resumeaccountdeletionjobsdev-00033-voj'}),
});
const fail = reason => {throw Error('registration-log-recovery-' + reason);};
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
const same = (a, b) => digest(a) === digest(b);
const exact = (row, keys) => row && Object.keys(row).sort().join(',') === [...keys].sort().join(',');
const names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
function releaseValid(row) {
  return exact(row, ['sourceCommit', 'ciRun', 'operatorDigest', 'artifactDigest']) && /^[a-f0-9]{40}$/.test(row.sourceCommit ?? '') &&
    /^[1-9][0-9]*$/.test(String(row.ciRun)) && hash(row.operatorDigest) && hash(row.artifactDigest);
}
function parentValid(parent, expected, original) {
  if (!exact(parent, ['version', 'plan', 'before', 'steps', 'readyRelease', 'followup', 'window']) || parent.version !== 1) fail('parent-shape');
  validateRegistrationGuardFollowup(parent, original);
  const plan = validateRegistrationGuardTransitionPlan(parent.window?.plan), r = parent.readyRelease?.release;
  if (parent.plan.digest !== expected.setupDigest || plan.digest !== expected.windowDigest || plan.policy.scopeId !== expected.scopeId ||
      plan.release.sourceCommit !== expected.sourceCommit || !releaseValid(r) ||
      !['sourceCommit', 'operatorDigest', 'artifactDigest'].every(key => plan.release[key] === r[key]) || String(plan.release.ci.runId) !== String(r.ciRun) ||
      parent.steps.pending !== null || parent.steps.receipts?.length !== 7) fail('parent-binding');
  const bundles = parent.window.bundles;
  if (!Array.isArray(bundles) || bundles.length !== 2 || !same(bundles.map(row => row.name).sort(), names) ||
      !same(bundles[0].hashes, bundles[1].hashes) || digest(bundles[0].hashes) !== expected.workerBundleDigest) fail('parent-worker-bundles');
  return plan;
}
function closedParent(parent, records, expected, original, now, watcherAlive) {
  const plan = parentValid(parent, expected, original), {windowState, transition, workers, watcher} = records;
  if (!Number.isSafeInteger(now) || now < plan.expiresAt || now < expected.closedAt) fail('parent-clock');
  if (!exact(windowState, ['version', 'planDigest', 'operatorDigest', 'lastObservedAt', 'closedAt']) || windowState.version !== 1 ||
      windowState.planDigest !== plan.digest || windowState.operatorDigest !== plan.release.operatorDigest ||
      windowState.closedAt !== expected.closedAt || windowState.lastObservedAt !== expected.closedAt || expected.closedAt < plan.createdAt) fail('parent-window-not-closed');
  if (!exact(transition, ['version', 'planDigest', 'pending', 'receipts', 'stopped', 'closed']) || transition.version !== 1 ||
      transition.planDigest !== plan.digest || transition.pending !== null || transition.stopped !== false || transition.closed !== true ||
      !Array.isArray(transition.receipts) || transition.receipts.length !== 2 || transition.receipts.some((row, i) =>
        !exact(row, ['sequence', 'command', 'at']) || row.sequence !== i + 1 || row.command !== ['install', 'seal'][i] ||
        !Number.isSafeInteger(row.at) || row.at < plan.createdAt || row.at > expected.closedAt) ||
      transition.receipts[0].at > transition.receipts[1].at) fail('parent-transition');
  const receipt = workers?.receipts?.[0];
  if (!exact(workers, ['version', 'planDigest', 'pending', 'receipts']) || workers.version !== 1 || workers.planDigest !== plan.digest ||
      workers.pending !== null || !Array.isArray(workers.receipts) || workers.receipts.length !== 1 ||
      !exact(receipt, ['names', 'bundleDigest', 'at', 'proofDigest']) || !same([...receipt.names ?? []].sort(), names) ||
      receipt.bundleDigest !== expected.workerBundleDigest || receipt.proofDigest !== expected.proofDigest ||
      !Number.isSafeInteger(receipt.at) || receipt.at < plan.createdAt || receipt.at > expected.closedAt) fail('parent-worker-checkpoint');
  if (!exact(watcher, ['version', 'planDigest', 'pid', 'status', 'startedAt', 'lastObservedAt']) || watcher.version !== 1 ||
      watcher.planDigest !== plan.digest || watcher.pid !== expected.watcherPid || !['watching', 'detached', 'unconfirmed'].includes(watcher.status) ||
      !Number.isSafeInteger(watcher.startedAt) || !Number.isSafeInteger(watcher.lastObservedAt) || watcher.startedAt < plan.createdAt ||
      watcher.lastObservedAt < watcher.startedAt || watcher.lastObservedAt > now || watcherAlive !== false) fail('parent-watcher-unproven');
  return plan;
}
export function makeRegistrationGuardLogRecovery({parent, records, release, pilotInputDigest, watcherAlive, now = Date.now(),
  expectedParent = approvedRegistrationLogRecoveryParent, expectedOriginalParent = approvedRegistrationFollowupParent}) {
  const plan = closedParent(parent, records, expectedParent, expectedOriginalParent, now, watcherAlive);
  if (!releaseValid(release) || release.sourceCommit === plan.release.sourceCommit || !hash(pilotInputDigest) ||
      pilotInputDigest !== parent.followup.pilotInputDigest) fail('new-release');
  const ready = {version: 1, setupDigest: parent.plan.digest, previousReleaseDigest: digest(parent.plan.release), release, checkedAt: now};
  const origin = {version: 1, parentEnvelope: structuredClone(parent), parentEnvelopeDigest: digest(parent),
    parentWindowState: structuredClone(records.windowState), parentTransitionDigest: digest(records.transition),
    parentWorkerDigest: digest(records.workers), parentWatchDigest: digest(records.watcher),
    resourceDigest: digest({plan: parent.plan, before: parent.before, steps: parent.steps}), pilotInputDigest,
    releaseDigest: digest(release), preparedAt: now};
  const row = {version: 1, plan: structuredClone(parent.plan), before: structuredClone(parent.before), steps: structuredClone(parent.steps),
    readyRelease: {...ready, digest: digest(ready)}, logRecovery: {...origin, digest: digest(origin)}, window: null};
  validateRegistrationGuardLogRecovery(row, expectedParent, expectedOriginalParent);return row;
}
export function validateRegistrationGuardLogRecovery(row, expected = approvedRegistrationLogRecoveryParent, original = approvedRegistrationFollowupParent) {
  if (!exact(row, ['version', 'plan', 'before', 'steps', 'readyRelease', 'logRecovery', 'window']) || row.version !== 1) fail('origin-missing');
  const value = row.logRecovery;
  if (!value) fail('origin-missing');
  const {digest: hashValue, ...body} = value;
  if (!exact(body, ['version', 'parentEnvelope', 'parentEnvelopeDigest', 'parentWindowState', 'parentTransitionDigest', 'parentWorkerDigest',
    'parentWatchDigest', 'resourceDigest', 'pilotInputDigest', 'releaseDigest', 'preparedAt']) || value.version !== 1 || hashValue !== digest(body)) fail('origin-binding');
  const plan = parentValid(value.parentEnvelope, expected, original), r = row.readyRelease;
  if (!['parentEnvelopeDigest', 'parentTransitionDigest', 'parentWorkerDigest', 'parentWatchDigest', 'resourceDigest', 'pilotInputDigest', 'releaseDigest'].every(key => hash(value[key])) ||
      value.parentEnvelopeDigest !== digest(value.parentEnvelope) || value.resourceDigest !== digest({plan: row.plan, before: row.before, steps: row.steps}) ||
      value.resourceDigest !== digest({plan: value.parentEnvelope.plan, before: value.parentEnvelope.before, steps: value.parentEnvelope.steps}) ||
      value.pilotInputDigest !== value.parentEnvelope.followup.pilotInputDigest ||
      !Number.isSafeInteger(value.preparedAt) || value.preparedAt < expected.closedAt || value.preparedAt < plan.expiresAt ||
      !exact(r, ['version', 'setupDigest', 'previousReleaseDigest', 'release', 'checkedAt', 'digest']) || r.version !== 1 ||
      r.setupDigest !== row.plan.digest || r.previousReleaseDigest !== digest(row.plan.release) || !releaseValid(r.release) ||
      r.release.sourceCommit === expected.sourceCommit || r.checkedAt !== value.preparedAt || value.releaseDigest !== digest(r.release) ||
      r.digest !== digest(Object.fromEntries(Object.entries(r).filter(([key]) => key !== 'digest'))) ||
      !exact(value.parentWindowState, ['version', 'planDigest', 'operatorDigest', 'lastObservedAt', 'closedAt']) || value.parentWindowState.version !== 1 ||
      value.parentWindowState.planDigest !== plan.digest || value.parentWindowState.operatorDigest !== plan.release.operatorDigest ||
      value.parentWindowState.closedAt !== expected.closedAt || value.parentWindowState.lastObservedAt !== expected.closedAt) fail('origin-binding');
  if (row.window) {
    const active = validateRegistrationGuardTransitionPlan(row.window.plan);
    if ([plan.digest, original.windowDigest].includes(active.digest) || [plan.policy.scopeId, original.scopeId].includes(active.policy.scopeId) ||
        active.createdAt < value.preparedAt || !['sourceCommit', 'operatorDigest', 'artifactDigest'].every(key => active.release[key] === r.release[key]) ||
        String(active.release.ci.runId) !== String(r.release.ciRun)) fail('window-reused');
  }
  if (Buffer.byteLength(JSON.stringify(row, null, 2) + '\n') > 262144) fail('record-too-large');
  return value;
}
function readPrivate(directory, file) {
  const path = resolve(directory, file), info = lstatSync(path);
  if (info.isSymbolicLink() || !info.isFile()) fail('parent-file');
  return JSON.parse(readFileSync(path, 'utf8'));
}
function immutableFiles(origin) {
  const parent = origin.parentEnvelope, first = parent.followup, scope = parent.window.plan.policy.scopeId;
  return [['followup.json', origin.parentEnvelopeDigest], [scope + '.json', origin.parentTransitionDigest],
    [scope + '-workers.json', origin.parentWorkerDigest], [scope + '-watch.json', origin.parentWatchDigest],
    ['setup.json', first.parentEnvelopeDigest], [first.parentScopeId + '.json', first.parentTransitionDigest],
    [first.parentScopeId + '-workers.json', first.parentWorkerDigest], [first.parentScopeId + '-watch.json', first.parentWatchDigest],
    ['pilot-input.json', origin.pilotInputDigest]];
}
export function assertRegistrationLogRecoveryParentFiles({directory, envelope, expectedParent = approvedRegistrationLogRecoveryParent,
  expectedOriginalParent = approvedRegistrationFollowupParent, isAlive = registrationGuardWatcherAlive, beforeWindow = false}) {
  const origin = validateRegistrationGuardLogRecovery(envelope, expectedParent, expectedOriginalParent), parent = origin.parentEnvelope;
  // The earlier helper verifies its fixed original chain and both its old
  // resource copy and ready release. The active global slot now belongs here.
  assertRegistrationFollowupParentFiles({directory, envelope: parent, expectedParent: expectedOriginalParent, isAlive});
  for (const [file, hashValue] of immutableFiles(origin)) {
    try {lstatSync(resolve(directory, file + '.lock'));fail('parent-busy');} catch (error) {if (error.code !== 'ENOENT') throw error;}
    if (digest(readPrivate(directory, file)) !== hashValue) fail('parent-drift');
  }
  if (isAlive(readPrivate(directory, parent.window.plan.policy.scopeId + '-watch.json'))) fail('parent-watcher-unproven');
  if (beforeWindow && !same(readPrivate(directory, 'window.json'), origin.parentWindowState)) fail('other-window');
  return true;
}
export async function prepareRegistrationGuardLogRecoveryRecord({directory, release, verifyParent, recover = false, pilotInputDigest,
  clock = Date.now, isAlive = registrationGuardWatcherAlive, expectedParent = approvedRegistrationLogRecoveryParent,
  expectedOriginalParent = approvedRegistrationFollowupParent, afterSave = async () => {}}) {
  if (typeof verifyParent !== 'function') fail('read-verifier-required');
  const parent = readPrivate(directory, 'followup.json');parentValid(parent, expectedParent, expectedOriginalParent);
  assertRegistrationFollowupParentFiles({directory, envelope: parent, expectedParent: expectedOriginalParent, isAlive});
  const stores = [], open = file => {const store = openRegistrationJournal(resolve(directory, file), {allowedRoot: directory, recover});stores.push(store);return store;};
  try {
    const parentStore = open('followup.json'), lockedParent = await parentStore.load(), childStore = open('log-recovery.json'), existing = await childStore.load();
    if (!same(lockedParent, parent)) fail('parent-drift');
    const scope = expectedParent.scopeId;
    const records = {transition: await open(scope + '.json').load(), workers: await open(scope + '-workers.json').load(), watcher: readPrivate(directory, scope + '-watch.json')};
    const first = parent.followup;
    const original = [['setup.json', first.parentEnvelopeDigest], [first.parentScopeId + '.json', first.parentTransitionDigest],
      [first.parentScopeId + '-workers.json', first.parentWorkerDigest], [first.parentScopeId + '-watch.json', first.parentWatchDigest],
      [scope + '-watch.json', digest(records.watcher)], ['pilot-input.json', pilotInputDigest]];
    for (const [file, hashValue] of original) if (digest(await open(file).load()) !== hashValue) fail('parent-drift');
    if (existing) {
      const origin = validateRegistrationGuardLogRecovery(existing, expectedParent, expectedOriginalParent);
      if (origin.parentEnvelopeDigest !== digest(parent) || origin.pilotInputDigest !== pilotInputDigest || !same(existing.readyRelease.release, release)) fail('existing-attempt-drift');
      if (digest(records.transition) !== origin.parentTransitionDigest || digest(records.workers) !== origin.parentWorkerDigest ||
          digest(records.watcher) !== origin.parentWatchDigest || isAlive(records.watcher)) fail('parent-drift');
      return {envelope: existing, replay: true};
    }
    const windowStore = open('window.json');records.windowState = await windowStore.load();
    const child = makeRegistrationGuardLogRecovery({parent, records, release, pilotInputDigest, watcherAlive: isAlive(records.watcher),
      now: clock(), expectedParent, expectedOriginalParent});
    await verifyParent({parent, records, recovery: child});
    for (const [file, hashValue] of immutableFiles(child.logRecovery)) if (digest(readPrivate(directory, file)) !== hashValue) fail('parent-drift');
    if (!same(await windowStore.load(), records.windowState)) fail('parent-drift');
    if (isAlive(records.watcher) || isAlive(readPrivate(directory, first.parentScopeId + '-watch.json'))) fail('parent-watcher-unproven');
    await childStore.save(child);await afterSave();return {envelope: child, replay: false};
  } finally {for (const store of stores.reverse()) store.close();}
}
export function assertRegistrationLogRecoveryCommandFiles({command, ...options}) {
  validateRegistrationGuardLogRecovery(options.envelope, options.expectedParent, options.expectedOriginalParent);
  if (['detach', 'pause', 'seal', 'remove-endpoint', 'watch'].includes(command)) return {safety: true};
  if (!['install', 'stage', 'arm', 'attach', 'handover'].includes(command)) fail('command');
  assertRegistrationLogRecoveryParentFiles(options);return {safety: false};
}
