// Compact successor descriptors. Prior journals remain immutable evidence,
// never authority to repeat a mutation or to reopen a retired scope.
import {readFileSync, lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {registrationTransitionDigest as digest, validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';
import {validateRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';
import {registrationGuardWatcherAlive} from './registration_guard_followup.mjs';

const fail = reason => {throw Error('registration-attempt-' + reason);};
const same = (a, b) => digest(a) === digest(b);
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
const exact = (row, keys) => row && typeof row === 'object' && !Array.isArray(row) && same(Object.keys(row).sort(), [...keys].sort());
const envelopeFile = file => /^(?:setup|followup|log-recovery|attempt-[a-f0-9]{32})\.json$/.test(file ?? '');
const evidenceFile = file => envelopeFile(file) || /^(?:pilot-input|dev-[a-f0-9]{32}(?:-workers|-watch)?)\.json$/.test(file ?? '');
const names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
const actions = ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access'];
const commands = ['install', 'stage', 'arm', 'attach', 'pause', 'detach', 'seal', 'remove-endpoint'];
function releaseValid(row) {
  return exact(row, ['sourceCommit', 'ciRun', 'operatorDigest', 'artifactDigest']) && /^[a-f0-9]{40}$/.test(row.sourceCommit ?? '') &&
    /^[1-9][0-9]*$/.test(String(row.ciRun)) && hash(row.operatorDigest) && hash(row.artifactDigest);
}
export function registrationGuardAttemptFile(attemptId) {
  if (!/^[a-f0-9]{32}$/.test(attemptId ?? '')) fail('id');return 'attempt-' + attemptId + '.json';
}
function resources(row) {
  validateRegistrationGuardSetupPlan(row?.plan);
  if (row.version !== 1 || !row.before || row.before.digest !== row.plan.baselineDigest ||
      !exact(row.steps, ['version', 'planDigest', 'pending', 'receipts']) || row.steps.version !== 1 || row.steps.planDigest !== row.plan.digest ||
      row.steps.pending !== null || !Array.isArray(row.steps.receipts) || !same(row.steps.receipts.map(x => x.action), actions)) fail('resources');
  const {digest: expected, ...body} = row.before;if (expected !== digest(body)) fail('baseline-drift');
  return digest({plan: row.plan, before: row.before, steps: row.steps});
}
function ready(row) {
  if (!row.readyRelease) return row.plan.release;
  const r = row.readyRelease, {digest: expected, ...body} = r;
  if (!exact(r, ['version', 'setupDigest', 'previousReleaseDigest', 'release', 'checkedAt', 'digest']) || r.version !== 1 ||
      r.setupDigest !== row.plan.digest || r.previousReleaseDigest !== digest(row.plan.release) || !releaseValid(r.release) ||
      !Number.isSafeInteger(r.checkedAt) || r.checkedAt < row.plan.createdAt || expected !== digest(body)) fail('release-binding');
  return r.release;
}
function references(rows, ownFile) {
  if (!Array.isArray(rows) || !rows.length || rows.some(row => !exact(row, ['file', 'digest']) || !evidenceFile(row.file) ||
      !hash(row.digest) || row.file === ownFile) || new Set(rows.map(row => row.file)).size !== rows.length ||
      !same(rows.map(row => row.file), rows.map(row => row.file).sort())) fail('references');
  return rows;
}
function addReference(map, file, value) {
  if (!evidenceFile(file) || !hash(value) || map.has(file) && map.get(file) !== value) fail('reference-drift');map.set(file, value);
}
function inherited(row) {
  const result = new Map(), marker = row.attempt ?? row.logRecovery ?? row.followup;
  if (!marker) return result;
  const {digest: expected, ...body} = marker;
  if (marker.version !== 1 || expected !== digest(body)) fail('parent-origin');
  if (row.attempt) {
    validateRegistrationGuardAttempt(row);
    for (const reference of marker.references) addReference(result, reference.file, reference.digest);
  } else if (row.logRecovery) {
    if (!marker.parentEnvelope || marker.parentEnvelopeDigest !== digest(marker.parentEnvelope)) fail('parent-origin');
    for (const [file, value] of inherited(marker.parentEnvelope)) addReference(result, file, value);
    const previous = validateRegistrationGuardTransitionPlan(marker.parentEnvelope.window?.plan), scope = previous.policy.scopeId;
    addReference(result, 'followup.json', marker.parentEnvelopeDigest);
    addReference(result, scope + '.json', marker.parentTransitionDigest);
    addReference(result, scope + '-workers.json', marker.parentWorkerDigest);
    addReference(result, scope + '-watch.json', marker.parentWatchDigest);
    addReference(result, 'pilot-input.json', marker.pilotInputDigest);
  } else {
    if (marker.parentSetupDigest !== row.plan.digest || marker.resourceDigest !== resources(row) ||
        !/^dev-[a-f0-9]{32}$/.test(marker.parentScopeId ?? '')) fail('parent-origin');
    addReference(result, 'setup.json', marker.parentEnvelopeDigest);
    addReference(result, marker.parentScopeId + '.json', marker.parentTransitionDigest);
    addReference(result, marker.parentScopeId + '-workers.json', marker.parentWorkerDigest);
    addReference(result, marker.parentScopeId + '-watch.json', marker.parentWatchDigest);
    addReference(result, 'pilot-input.json', marker.pilotInputDigest);
  }
  return result;
}
function parentEnvelope(parent, parentFile) {
  if (!envelopeFile(parentFile) || !exact(parent, ['version', 'plan', 'before', 'steps', 'window',
    ...(parent.readyRelease ? ['readyRelease'] : []), ...(parent.followup ? ['followup'] : []),
    ...(parent.logRecovery ? ['logRecovery'] : []), ...(parent.attempt ? ['attempt'] : [])]) ||
    [parent.followup, parent.logRecovery, parent.attempt].filter(Boolean).length > 1 ||
    parentFile === 'setup.json' && (parent.followup || parent.logRecovery || parent.attempt) ||
    parentFile === 'followup.json' && !parent.followup || parentFile === 'log-recovery.json' && !parent.logRecovery ||
    parentFile.startsWith('attempt-') && (!parent.attempt || parentFile !== registrationGuardAttemptFile(parent.attempt.id))) fail('parent-shape');
  resources(parent);const plan = validateRegistrationGuardTransitionPlan(parent.window?.plan), release = ready(parent);
  if (!['sourceCommit', 'artifactDigest', 'operatorDigest'].every(key => plan.release[key] === release[key]) ||
      String(plan.release.ci.runId) !== String(release.ciRun) || parent.readyRelease && parent.readyRelease.checkedAt > plan.createdAt) fail('parent-release');
  inherited(parent);return plan;
}
function closedParent(parent, parentFile, records, now, watcherAlive) {
  const plan = parentEnvelope(parent, parentFile), {windowState, transition, workers, watcher} = records ?? {};
  if (!Number.isSafeInteger(now) || now < plan.createdAt || !exact(windowState,
    ['version', 'planDigest', 'operatorDigest', 'lastObservedAt', 'closedAt']) || windowState.version !== 1 ||
    windowState.planDigest !== plan.digest || windowState.operatorDigest !== plan.release.operatorDigest ||
    !Number.isSafeInteger(windowState.closedAt) || windowState.closedAt < plan.createdAt || windowState.closedAt > now ||
    windowState.lastObservedAt !== windowState.closedAt) fail('parent-window-not-closed');
  if (!exact(transition, ['version', 'planDigest', 'pending', 'receipts', 'stopped', 'closed']) || transition.version !== 1 ||
      transition.planDigest !== plan.digest || transition.pending !== null || transition.closed !== true || typeof transition.stopped !== 'boolean' ||
      !Array.isArray(transition.receipts) || transition.receipts.length > 32 || transition.receipts.some((row, i) =>
        row.sequence !== i + 1 || !commands.includes(row.command) || !Number.isSafeInteger(row.at) || row.at < plan.createdAt ||
        row.at > windowState.closedAt || i > 0 && row.at < transition.receipts[i - 1].at ||
        Object.keys(row).some(key => !['sequence', 'command', 'at', 'reconciled', 'cancelledBeforeSend'].includes(key)) ||
        ['reconciled', 'cancelledBeforeSend'].some(key => row[key] !== undefined && row[key] !== true) ||
        row.reconciled === true && row.cancelledBeforeSend === true)) fail('parent-transition');
  const bundles = parent.window.bundles;
  if (!Array.isArray(bundles) || bundles.length !== 2 || !same(bundles.map(row => row.name).sort(), names) ||
      bundles.some(row => !row.hashes || !Object.keys(row.hashes).length || Object.values(row.hashes).some(value => !hash(value))) ||
      !exact(workers, ['version', 'planDigest', 'pending', 'receipts']) || workers.version !== 1 || workers.planDigest !== plan.digest ||
      workers.pending !== null || !Array.isArray(workers.receipts) || !workers.receipts.length || workers.receipts.length > 2) fail('parent-worker-checkpoint');
  const covered = [];
  for (const receipt of workers.receipts) {
    if (!exact(receipt, ['names', 'bundleDigest', 'at', 'proofDigest', ...(receipt.reconciled !== undefined ? ['reconciled'] : [])]) ||
        !Array.isArray(receipt.names) || !receipt.names.length || receipt.names.length > 2 || new Set(receipt.names).size !== receipt.names.length ||
        receipt.names.some(name => !names.includes(name) || covered.includes(name)) || !hash(receipt.proofDigest) ||
        !Number.isSafeInteger(receipt.at) || receipt.at < plan.createdAt || receipt.at > windowState.closedAt ||
        receipt.reconciled !== undefined && receipt.reconciled !== true) fail('parent-worker-checkpoint');
    const selected = receipt.names.map(name => bundles.find(bundle => bundle.name === name));
    if (selected.some(bundle => digest(bundle.hashes) !== receipt.bundleDigest)) fail('parent-worker-checkpoint');covered.push(...receipt.names);
  }
  if (!same(covered.sort(), names)) fail('parent-worker-checkpoint');
  if (!exact(watcher, ['version', 'planDigest', 'pid', 'status', 'startedAt', 'lastObservedAt']) || watcher.version !== 1 ||
      watcher.planDigest !== plan.digest || !Number.isSafeInteger(watcher.pid) || watcher.pid <= 0 ||
      !['watching', 'detached', 'unconfirmed'].includes(watcher.status) || !Number.isSafeInteger(watcher.startedAt) ||
      watcher.startedAt < plan.createdAt || !Number.isSafeInteger(watcher.lastObservedAt) || watcher.lastObservedAt < watcher.startedAt ||
      watcher.lastObservedAt > now || watcherAlive !== false) fail('parent-watcher-unproven');
  return plan;
}
function requiredReferences(parent, parentFile, records, pilotInputDigest) {
  const rows = inherited(parent), scope = parent.window.plan.policy.scopeId;
  addReference(rows, parentFile, digest(parent));addReference(rows, scope + '.json', digest(records.transition));
  addReference(rows, scope + '-workers.json', digest(records.workers));addReference(rows, scope + '-watch.json', digest(records.watcher));
  addReference(rows, 'pilot-input.json', pilotInputDigest);
  return [...rows].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([file, value]) => ({file, digest: value}));
}
export function makeRegistrationGuardAttempt({parent, parentFile, records, release, pilotInputDigest, attemptId, watcherAlive, now = Date.now()}) {
  const plan = closedParent(parent, parentFile, records, now, watcherAlive), file = registrationGuardAttemptFile(attemptId);
  if (!releaseValid(release) || !hash(pilotInputDigest) || inherited(parent).get('pilot-input.json') &&
      inherited(parent).get('pilot-input.json') !== pilotInputDigest || file === parentFile) fail('new-binding');
  const readyRelease = {version: 1, setupDigest: parent.plan.digest, previousReleaseDigest: digest(parent.plan.release), release: structuredClone(release), checkedAt: now};
  const marker = {version: 1, id: attemptId, parentFile, parentEnvelopeDigest: digest(parent), parentWindowDigest: plan.digest,
    parentScopeId: plan.policy.scopeId, parentWindowState: structuredClone(records.windowState),
    references: requiredReferences(parent, parentFile, records, pilotInputDigest), resourceDigest: resources(parent),
    pilotInputDigest, releaseDigest: digest(release), preparedAt: now};
  const row = {version: 1, plan: structuredClone(parent.plan), before: structuredClone(parent.before), steps: structuredClone(parent.steps),
    readyRelease: {...readyRelease, digest: digest(readyRelease)}, window: null, attempt: {...marker, digest: digest(marker)}};
  validateRegistrationGuardAttempt(row);return row;
}
export function validateRegistrationGuardAttempt(row) {
  if (!exact(row, ['version', 'plan', 'before', 'steps', 'readyRelease', 'window', 'attempt']) || row.version !== 1) fail('shape');
  const value = row.attempt;
  if (!exact(value, ['version', 'id', 'parentFile', 'parentEnvelopeDigest', 'parentWindowDigest', 'parentScopeId', 'parentWindowState',
    'references', 'resourceDigest', 'pilotInputDigest', 'releaseDigest', 'preparedAt', 'digest']) || value.version !== 1) fail('origin');
  const {digest: expected, ...body} = value, ownFile = registrationGuardAttemptFile(value.id), r = ready(row);
  if (expected !== digest(body) || !envelopeFile(value.parentFile) || value.parentFile === ownFile ||
      !['parentEnvelopeDigest', 'parentWindowDigest', 'resourceDigest', 'pilotInputDigest', 'releaseDigest'].every(key => hash(value[key])) ||
      !/^dev-[a-f0-9]{32}$/.test(value.parentScopeId ?? '') || value.resourceDigest !== resources(row) || value.releaseDigest !== digest(r) ||
      !Number.isSafeInteger(value.preparedAt) || value.preparedAt !== row.readyRelease.checkedAt ||
      !exact(value.parentWindowState, ['version', 'planDigest', 'operatorDigest', 'lastObservedAt', 'closedAt']) || value.parentWindowState.version !== 1 ||
      value.parentWindowState.planDigest !== value.parentWindowDigest || !hash(value.parentWindowState.operatorDigest) ||
      !Number.isSafeInteger(value.parentWindowState.closedAt) || value.parentWindowState.closedAt < row.plan.createdAt ||
      value.parentWindowState.closedAt > value.preparedAt || value.parentWindowState.lastObservedAt !== value.parentWindowState.closedAt) fail('binding');
  references(value.references, ownFile);const refs = new Map(value.references.map(reference => [reference.file, reference.digest]));
  if (refs.get(value.parentFile) !== value.parentEnvelopeDigest || refs.get('pilot-input.json') !== value.pilotInputDigest ||
      !['.json', '-workers.json', '-watch.json'].every(suffix => refs.has(value.parentScopeId + suffix)) || !refs.has('setup.json')) fail('references');
  if (row.window) {
    const plan = validateRegistrationGuardTransitionPlan(row.window.plan);
    if (plan.policy.scopeId === value.parentScopeId || plan.digest === value.parentWindowDigest || plan.createdAt < value.preparedAt ||
        !['sourceCommit', 'artifactDigest', 'operatorDigest'].every(key => plan.release[key] === r[key]) ||
        String(plan.release.ci.runId) !== String(r.ciRun)) fail('window-reused');
  }
  if (Buffer.byteLength(JSON.stringify(row, null, 2) + '\n') > 262144) fail('record-too-large');return value;
}
function readPrivate(directory, file) {
  if (!evidenceFile(file) && file !== 'window.json') fail('file');const path = resolve(directory, file), info = lstatSync(path);
  if (info.isSymbolicLink() || !info.isFile() || info.size > 262144) fail('parent-file');return JSON.parse(readFileSync(path, 'utf8'));
}
function checkFiles({directory, envelope, isAlive, beforeWindow = false, locked = new Set()}) {
  const value = validateRegistrationGuardAttempt(envelope);
  for (const reference of value.references) {
    if (!locked.has(reference.file)) {
      try {lstatSync(resolve(directory, reference.file + '.lock'));fail('parent-busy');} catch (error) {if (error.code !== 'ENOENT') throw error;}
    }
    const saved = readPrivate(directory, reference.file);if (digest(saved) !== reference.digest) fail('parent-drift');
    if (reference.file.endsWith('-watch.json') && isAlive(saved) !== false) fail('parent-watcher-unproven');
  }
  const parent = readPrivate(directory, value.parentFile), scope = value.parentScopeId;
  const records = {windowState: value.parentWindowState, transition: readPrivate(directory, scope + '.json'),
    workers: readPrivate(directory, scope + '-workers.json'), watcher: readPrivate(directory, scope + '-watch.json')};
  closedParent(parent, value.parentFile, records, value.preparedAt, false);
  if (resources(parent) !== value.resourceDigest || !same(requiredReferences(parent, value.parentFile, records, value.pilotInputDigest), value.references)) fail('parent-drift');
  const setup = readPrivate(directory, 'setup.json');if (resources(setup) !== value.resourceDigest) fail('resource-drift');
  if (envelope.window && value.references.some(reference => envelopeFile(reference.file) &&
      readPrivate(directory, reference.file).window?.plan?.policy?.scopeId === envelope.window.plan.policy.scopeId)) fail('window-reused');
  if (beforeWindow && !same(readPrivate(directory, 'window.json'), value.parentWindowState)) fail('other-window');return {parent, records};
}
export function assertRegistrationAttemptParentFiles({directory, envelope, isAlive = registrationGuardWatcherAlive, beforeWindow = false}) {
  checkFiles({directory, envelope, isAlive, beforeWindow});return true;
}
export async function prepareRegistrationGuardAttemptRecord({directory, parentFile, attemptId, release, pilotInputDigest, verifyParent,
  recover = false, clock = Date.now, isAlive = registrationGuardWatcherAlive, afterSave = async () => {}}) {
  if (typeof verifyParent !== 'function') fail('read-verifier-required');const file = registrationGuardAttemptFile(attemptId);
  if (!envelopeFile(parentFile) || parentFile === file || !releaseValid(release)) fail('new-binding');
  const parent = readPrivate(directory, parentFile), plan = parentEnvelope(parent, parentFile), scope = plan.policy.scopeId;
  const records = {transition: readPrivate(directory, scope + '.json'), workers: readPrivate(directory, scope + '-workers.json'), watcher: readPrivate(directory, scope + '-watch.json')};
  const refs = requiredReferences(parent, parentFile, records, pilotInputDigest), stores = [], locked = new Map();
  const open = name => {const store = openRegistrationJournal(resolve(directory, name), {allowedRoot: directory, recover});stores.push(store);locked.set(name, store);return store;};
  try {
    for (const reference of refs) if (digest(await open(reference.file).load()) !== reference.digest) fail('parent-drift');
    const childStore = open(file), existing = await childStore.load();
    if (existing) {
      const marker = validateRegistrationGuardAttempt(existing);
      if (marker.id !== attemptId || marker.parentFile !== parentFile || marker.parentEnvelopeDigest !== digest(parent) ||
          marker.pilotInputDigest !== pilotInputDigest || !same(existing.readyRelease.release, release)) fail('existing-attempt-drift');
      checkFiles({directory, envelope: existing, isAlive, locked});return {envelope: existing, replay: true};
    }
    const windowStore = open('window.json');records.windowState = await windowStore.load();
    const child = makeRegistrationGuardAttempt({parent, parentFile, records, release, pilotInputDigest, attemptId, watcherAlive: isAlive(records.watcher), now: clock()});
    checkFiles({directory, envelope: child, isAlive, beforeWindow: true, locked});
    await verifyParent({parent, records, attempt: child});
    const observedAt = clock();if (!Number.isSafeInteger(observedAt) || observedAt < child.attempt.preparedAt) fail('clock');
    checkFiles({directory, envelope: child, isAlive, beforeWindow: true, locked});
    await childStore.save(child);await afterSave();return {envelope: child, replay: false};
  } finally {for (const store of stores.reverse()) store.close();}
}
export function assertRegistrationAttemptCommandFiles({command, ...options}) {
  validateRegistrationGuardAttempt(options.envelope);
  if (['stop', 'detach', 'pause', 'seal', 'remove-endpoint', 'watch'].includes(command)) return {safety: true};
  if (!['install', 'stage', 'arm', 'attach', 'handover'].includes(command)) fail('command');
  assertRegistrationAttemptParentFiles(options);return {safety: false};
}
