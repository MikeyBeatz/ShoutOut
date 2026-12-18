// Exactly one independently authorized follow-up. Original journals stay
// byte-for-byte unchanged; no pending deployment becomes an acknowledgement.
import {readFileSync, lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {registrationTransitionDigest as digest, validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';
import {validateRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';

export const approvedRegistrationFollowupParent = Object.freeze({
  setupDigest: '9dde69e2699b0930561104d056cb67d9e745d8603ee3d94727fac9195942eb9d',
  windowDigest: 'b029f05a94e55e309591bf7b825a2464d4a9535a02ce025a1a27781112d97a84',
  scopeId: 'dev-4d12db7700dc7d5145cc763bd99d23c2',
  sourceCommit: 'ba97cfff485d85785013dddbc8a76637f71a15bb',
  closedAt: 1797624134623,
});
const fail = reason => {throw Error('registration-followup-' + reason);};
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
const same = (a, b) => digest(a) === digest(b);
const exact = (row, keys) => row && Object.keys(row).sort().join(',') === [...keys].sort().join(',');
function releaseValid(row) {
  return exact(row, ['sourceCommit', 'ciRun', 'operatorDigest', 'artifactDigest']) && /^[a-f0-9]{40}$/.test(row.sourceCommit ?? '') &&
    /^[1-9][0-9]*$/.test(String(row.ciRun)) && hash(row.operatorDigest) && hash(row.artifactDigest);
}
function closedParent(parent, records, expected, now, watcherAlive) {
  validateRegistrationGuardSetupPlan(parent?.plan);
  const plan = validateRegistrationGuardTransitionPlan(parent.window?.plan), {windowState, transition, workers, watcher} = records;
  if (parent.version !== 1 || parent.followup || parent.plan.digest !== expected.setupDigest || plan.digest !== expected.windowDigest ||
      plan.policy.scopeId !== expected.scopeId || plan.release.sourceCommit !== expected.sourceCommit ||
      parent.steps?.pending || parent.steps?.receipts?.length !== 7 || !Number.isSafeInteger(now) || now < plan.expiresAt) fail('parent-binding');
  if (!exact(windowState, ['version', 'planDigest', 'operatorDigest', 'lastObservedAt', 'closedAt']) || windowState.version !== 1 ||
      windowState.planDigest !== plan.digest || windowState.operatorDigest !== plan.release.operatorDigest ||
      windowState.closedAt !== expected.closedAt || windowState.lastObservedAt !== expected.closedAt ||
      expected.closedAt < plan.createdAt || expected.closedAt > now) fail('parent-window-not-closed');
  if (transition?.version !== 1 || transition.planDigest !== plan.digest || transition.pending !== null || transition.closed !== true ||
      transition.stopped !== false || !Array.isArray(transition.receipts) || transition.receipts.length !== 2 ||
      transition.receipts.some((row, i) => row.sequence !== i + 1 || row.command !== ['install', 'seal'][i] || !Number.isSafeInteger(row.at) ||
        row.at < plan.createdAt || row.at > expected.closedAt || row.reconciled !== undefined) ||
      transition.receipts[0].at > transition.receipts[1].at) fail('parent-transition');
  const bundles = parent.window.bundles, names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].sort();
  if (!Array.isArray(bundles) || bundles.length !== 2 || !same(bundles.map(row => row.name).sort(), names) || !same(bundles[0].hashes, bundles[1].hashes) ||
      workers?.version !== 1 || workers.planDigest !== plan.digest || !Array.isArray(workers.receipts) || workers.receipts.length !== 0 ||
      !exact(workers.pending, ['names', 'bundleDigest', 'at']) || !same([...workers.pending.names ?? []].sort(), names) ||
      workers.pending.bundleDigest !== digest(bundles[0].hashes) || !Number.isSafeInteger(workers.pending.at) ||
      workers.pending.at < plan.createdAt || workers.pending.at > expected.closedAt) fail('parent-worker-checkpoint');
  if (watcher?.version !== 1 || watcher.planDigest !== plan.digest || !Number.isSafeInteger(watcher.pid) || watcher.pid <= 0 ||
      !['watching', 'detached', 'unconfirmed'].includes(watcher.status) || !Number.isSafeInteger(watcher.lastObservedAt) ||
      watcher.lastObservedAt < plan.createdAt || watcher.lastObservedAt > now || watcherAlive !== false) fail('parent-watcher-unproven');
  return plan;
}
export function makeRegistrationGuardFollowup({parent, records, release, pilotInputDigest, watcherAlive, now = Date.now(), expectedParent = approvedRegistrationFollowupParent}) {
  const plan = closedParent(parent, records, expectedParent, now, watcherAlive);
  if (!releaseValid(release) || release.sourceCommit === plan.release.sourceCommit || !hash(pilotInputDigest)) fail('new-release');
  const ready = {version: 1, setupDigest: parent.plan.digest, previousReleaseDigest: digest(parent.plan.release), release, checkedAt: now};
  const origin = {version: 1, parentSetupDigest: parent.plan.digest, parentEnvelopeDigest: digest(parent), parentWindowDigest: plan.digest,
    parentScopeId: plan.policy.scopeId, parentWindowState: structuredClone(records.windowState),
    parentTransitionDigest: digest(records.transition), parentWorkerDigest: digest(records.workers), parentWatchDigest: digest(records.watcher),
    previousReleaseDigest: digest(parent.readyRelease ?? parent.plan.release), releaseDigest: digest(release),
    resourceDigest: digest({plan: parent.plan, before: parent.before, steps: parent.steps}), pilotInputDigest, preparedAt: now};
  const row = {version: 1, plan: structuredClone(parent.plan), before: structuredClone(parent.before), steps: structuredClone(parent.steps),
    readyRelease: {...ready, digest: digest(ready)}, followup: {...origin, digest: digest(origin)}, window: null};
  validateRegistrationGuardFollowup(row, expectedParent);return row;
}
export function validateRegistrationGuardFollowup(row, expected = approvedRegistrationFollowupParent) {
  const value = row?.followup;
  if (!value) fail('origin-missing');
  const {digest: hashValue, ...body} = value;
  const fields = ['version', 'parentSetupDigest', 'parentEnvelopeDigest', 'parentWindowDigest', 'parentScopeId', 'parentWindowState',
    'parentTransitionDigest', 'parentWorkerDigest', 'parentWatchDigest', 'previousReleaseDigest', 'releaseDigest', 'resourceDigest', 'pilotInputDigest', 'preparedAt'];
  if (!exact(body, fields) || value.version !== 1 || hashValue !== digest(body) || value.parentSetupDigest !== expected.setupDigest ||
      row.plan?.digest !== expected.setupDigest || value.parentWindowDigest !== expected.windowDigest || value.parentScopeId !== expected.scopeId ||
      !['parentEnvelopeDigest', 'parentTransitionDigest', 'parentWorkerDigest', 'parentWatchDigest', 'previousReleaseDigest', 'releaseDigest', 'resourceDigest', 'pilotInputDigest'].every(key => hash(value[key])) ||
      value.resourceDigest !== digest({plan: row.plan, before: row.before, steps: row.steps}) ||
      !Number.isSafeInteger(value.preparedAt) || value.preparedAt < expected.closedAt || !releaseValid(row.readyRelease?.release) ||
      value.releaseDigest !== digest(row.readyRelease.release) || row.readyRelease.checkedAt !== value.preparedAt ||
      value.parentWindowState?.planDigest !== value.parentWindowDigest || value.parentWindowState.closedAt !== expected.closedAt ||
      value.parentWindowState.lastObservedAt !== expected.closedAt) fail('origin-binding');
  if (row.window) {
    const plan = validateRegistrationGuardTransitionPlan(row.window.plan);
    if (plan.digest === value.parentWindowDigest || plan.policy.scopeId === value.parentScopeId || plan.createdAt < value.preparedAt) fail('window-reused');
  }
  return value;
}
function readPrivate(directory, file) {
  const path = resolve(directory, file);
  if (lstatSync(path).isSymbolicLink() || !lstatSync(path).isFile()) fail('parent-file');
  return JSON.parse(readFileSync(path, 'utf8'));
}
function windowsProcessInfo(pid) {
  const command = `$p=Get-Process -Id ${pid} -ErrorAction Stop; $start=$null; try { $start=([DateTimeOffset]$p.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds() } catch {}; [pscustomobject]@{pid=$p.Id;image=$p.ProcessName;startedAt=$start}|ConvertTo-Json -Compress`;
  const bytes = execFileSync(resolve(process.env.SystemRoot ?? 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', command], {windowsHide: true, timeout: 10000, maxBuffer: 4096, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']});
  return JSON.parse(bytes);
}
export function registrationGuardWatcherAlive(watcher, {probe = pid => process.kill(pid, 0), inspect = process.platform === 'win32' ? windowsProcessInfo : null} = {}) {
  const pid = watcher?.pid;
  if (!Number.isSafeInteger(pid) || pid <= 0 || !Number.isSafeInteger(watcher.lastObservedAt)) fail('watch-owner-unproven');
  try {probe(pid);} catch (error) {
    if (error.code === 'ESRCH') return false;
    if (!['EPERM', 'EACCES'].includes(error.code)) fail('watch-owner-unproven');
  }
  if (!inspect) return true;
  try {
    const info = inspect(pid);
    if (!exact(info, ['pid', 'image', 'startedAt']) || info.pid !== pid || !/^[A-Za-z0-9_.-]{1,128}$/.test(info.image ?? '') ||
        info.startedAt !== null && (!Number.isSafeInteger(info.startedAt) || info.startedAt < 0)) fail('watch-owner-unproven');
    // Windows may reuse a dead Node PID for a system process whose start time
    // is unreadable. A different executable image already proves PID reuse.
    if (!['node', 'node.exe'].includes(info.image.toLowerCase())) return false;
    return !(info.startedAt !== null && info.startedAt > watcher.lastObservedAt);
  } catch {
    try {probe(pid);} catch (error) {if (error.code === 'ESRCH') return false;}
    fail('watch-owner-unproven');
  }
}
export function assertRegistrationFollowupParentFiles({directory, envelope, expectedParent = approvedRegistrationFollowupParent, isAlive = registrationGuardWatcherAlive, beforeWindow = false}) {
  const origin = validateRegistrationGuardFollowup(envelope, expectedParent), scope = origin.parentScopeId;
  const files = [['setup.json', origin.parentEnvelopeDigest], [scope + '.json', origin.parentTransitionDigest],
    [scope + '-workers.json', origin.parentWorkerDigest], [scope + '-watch.json', origin.parentWatchDigest], ['pilot-input.json', origin.pilotInputDigest]];
  for (const [file, hashValue] of files) {
    try {lstatSync(resolve(directory, file + '.lock'));fail('parent-busy');} catch (error) {if (error.code !== 'ENOENT') throw error;}
    if (digest(readPrivate(directory, file)) !== hashValue) fail('parent-drift');
  }
  const watcher = readPrivate(directory, scope + '-watch.json');if (isAlive(watcher)) fail('parent-watcher-unproven');
  if (beforeWindow && !same(readPrivate(directory, 'window.json'), origin.parentWindowState)) fail('other-window');
  return true;
}
export async function prepareRegistrationGuardFollowupRecord({directory, release, verifyParent, recover = false,
  pilotInputDigest, clock = Date.now, isAlive = registrationGuardWatcherAlive, expectedParent = approvedRegistrationFollowupParent, afterSave = async () => {}}) {
  if (typeof verifyParent !== 'function') fail('read-verifier-required');
  const stores = [], open = file => {const store = openRegistrationJournal(resolve(directory, file), {allowedRoot: directory, recover});stores.push(store);return store;};
  try {
    const parentStore = open('setup.json'), parent = await parentStore.load(), childStore = open('followup.json'), existing = await childStore.load();
    if (existing) {
      const origin = validateRegistrationGuardFollowup(existing, expectedParent);
      if (origin.parentEnvelopeDigest !== digest(parent) || origin.pilotInputDigest !== pilotInputDigest || !same(existing.readyRelease.release, release)) fail('existing-attempt-drift');
      const scope = origin.parentScopeId;
      if (digest(await open(scope + '.json').load()) !== origin.parentTransitionDigest ||
          digest(await open(scope + '-workers.json').load()) !== origin.parentWorkerDigest ||
          digest(readPrivate(directory, scope + '-watch.json')) !== origin.parentWatchDigest ||
          isAlive(readPrivate(directory, scope + '-watch.json'))) fail('parent-drift');
      return {envelope: existing, replay: true};
    }
    const scope = parent?.window?.plan?.policy?.scopeId;
    if (scope !== expectedParent.scopeId) fail('parent-binding');
    const records = {windowState: await open('window.json').load(), transition: await open(scope + '.json').load(),
      workers: await open(scope + '-workers.json').load(), watcher: readPrivate(directory, scope + '-watch.json')};
    const child = makeRegistrationGuardFollowup({parent, records, release, pilotInputDigest, watcherAlive: isAlive(records.watcher), now: clock(), expectedParent});
    await verifyParent({parent, records, followup: child});
    // Checks that were made before a slow read/CI call remain bound at commit.
    if (!same(await parentStore.load(), parent) || !same(readPrivate(directory, scope + '-watch.json'), records.watcher) || isAlive(records.watcher)) fail('parent-drift');
    await childStore.save(child);await afterSave();return {envelope: child, replay: false};
  } finally {for (const store of stores.reverse()) store.close();}
}
export function assertRegistrationFollowupCommandFiles({command, ...options}) {
  validateRegistrationGuardFollowup(options.envelope, options.expectedParent);
  if (['detach', 'pause', 'seal', 'remove-endpoint', 'watch'].includes(command)) return {safety: true};
  if (!['install', 'stage', 'arm', 'attach', 'handover'].includes(command)) fail('command');
  assertRegistrationFollowupParentFiles(options);return {safety: false};
}
