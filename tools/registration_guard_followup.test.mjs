import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
import {makeRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';
import {makeRegistrationGuardFollowup, validateRegistrationGuardFollowup, prepareRegistrationGuardFollowupRecord,
  assertRegistrationFollowupParentFiles, assertRegistrationFollowupCommandFiles, registrationGuardWatcherAlive} from './registration_guard_followup.mjs';
import {parseRegistrationGuardDevArguments, assertRegistrationGuardFollowupCloud} from './registration_guard_dev.mjs';
const clone = structuredClone;
function fixture(t) {
  const start = 1700000000000, oldRelease = {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), operatorDigest: 'c'.repeat(64), ciRun: '123'};
  // The transition protocol has a different release shape than setup metadata.
  const transitionPlan = (scope, at, release = oldRelease) => {
    const r = clone(release);delete r.ciRun;
    return makeRegistrationGuardTransitionPlan({now: at, exclusiveAdministration: true,
      snapshot: {projectId: 'shoutout-dev-46c81', number: '696035472864', observedAt: at, emailMode: 'OFF', appCheckMode: 'OFF',
        protectedDigest: 'd'.repeat(64), providers: ['google.com', 'password'], hook: null, endpoint: null, installation: null},
      release: {...r, ci: {headSha: release.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: release.ciRun}},
      scopeId: scope, keyFingerprint: 'f'.repeat(64)});
  };
  const scope = 'dev-' + 'e'.repeat(32), plan = transitionPlan(scope, start + 1000), closedAt = start + 10000;
  const setup = makeRegistrationGuardSetupPlan({release: oldRelease, baselineDigest: 'd'.repeat(64), nonce: 'e'.repeat(32), now: start});
  const names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
  const bundles = names.map(name => ({name, hashes: {'worker.js': 'f'.repeat(64)}}));
  const parent = {version: 1, plan: setup, before: {digest: 'd'.repeat(64)}, steps: {version: 1, planDigest: setup.digest, pending: null,
    receipts: ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access'].map(action => ({action, proof: {synthetic: true}}))}, window: {plan, bundles}};
  const records = {
    windowState: {version: 1, planDigest: plan.digest, operatorDigest: oldRelease.operatorDigest, lastObservedAt: closedAt, closedAt},
    transition: {version: 1, planDigest: plan.digest, pending: null, receipts: [{sequence: 1, command: 'install', at: start + 2000}, {sequence: 2, command: 'seal', at: closedAt - 100}], closed: true, stopped: false},
    workers: {version: 1, planDigest: plan.digest, pending: {names, bundleDigest: digest(bundles[0].hashes), at: start + 3000}, receipts: []},
    watcher: {version: 1, planDigest: plan.digest, pid: 1234, status: 'watching', startedAt: start + 1100, lastObservedAt: closedAt + 100},
  };
  const expectedParent = {setupDigest: setup.digest, windowDigest: plan.digest, scopeId: scope, sourceCommit: oldRelease.sourceCommit, closedAt};
  const release = {sourceCommit: '9'.repeat(40), artifactDigest: '1'.repeat(64), operatorDigest: '2'.repeat(64), ciRun: '456'};
  const pilot = {version: 1, addresses: {personalEmail: 'synthetic-personal@example.test', businessEmail: 'synthetic-business@example.test'}};
  const options = {parent, records, release, watcherAlive: false, now: plan.expiresAt + 1000, expectedParent, pilotInputDigest: digest(pilot)};
  const directory = mkdtempSync(join(tmpdir(), 'registration-followup-'));
  t.after(() => {assert.equal(dirname(directory), resolve(tmpdir()));assert(directory.startsWith(join(tmpdir(), 'registration-followup-')));rmSync(directory, {recursive: true, force: true});});
  const files = {'setup.json': parent, 'window.json': records.windowState, [scope + '.json']: records.transition,
    [scope + '-workers.json']: records.workers, [scope + '-watch.json']: records.watcher, 'pilot-input.json': pilot};
  for (const [file, value] of Object.entries(files)) writeFileSync(join(directory, file), JSON.stringify(value, null, 2));
  const originals = Object.fromEntries(Object.keys(files).map(file => [file, readFileSync(join(directory, file), 'utf8')]));
  let verified = 0;
  const recordOptions = {directory, release, expectedParent, clock: () => options.now, isAlive: () => false, pilotInputDigest: digest(pilot),
    verifyParent: async input => {verified++;assert.deepEqual(input.parent, parent);}};
  return {options, recordOptions, parent, records, scope, directory, expectedParent, release, transitionPlan, verified: () => verified,
    unchanged() {for (const [file, bytes] of Object.entries(originals)) assert.equal(readFileSync(join(directory, file), 'utf8'), bytes, file);},
    child: () => JSON.parse(readFileSync(join(directory, 'followup.json'), 'utf8'))};
}
test('a follow-up copies seven proven resources but leaves the closed plan and unknown worker acknowledgement unchanged', t => {
  const f = fixture(t), before = clone(f.options);const child = makeRegistrationGuardFollowup(f.options);
  assert.deepEqual(child.steps, f.parent.steps);assert.deepEqual(child.plan, f.parent.plan);assert.equal(child.window, null);
  assert.equal(child.readyRelease.release.sourceCommit, f.release.sourceCommit);assert.equal(child.followup.parentWorkerDigest, digest(f.records.workers));
  assert.deepEqual(f.options, before);validateRegistrationGuardFollowup(child, f.expectedParent);f.unchanged();
});
test('an active, premature, partly deployed, changed or still watched parent never creates a new attempt', t => {
  const f = fixture(t);
  for (const change of [x => x.now = x.parent.window.plan.expiresAt - 1, x => x.records.windowState.closedAt = null,
    x => x.records.transition.pending = {command: 'attach'}, x => x.records.transition.closed = false,
    x => x.records.workers.receipts.push({names: ['unexpected']}), x => x.records.workers.pending = null,
    x => x.records.workers.pending.bundleDigest = '9'.repeat(64), x => x.parent.steps.receipts.pop(), x => x.parent.steps.pending = {action: 'version'},
    x => x.watcherAlive = true, x => x.release = clone(x.parent.plan.release), x => x.expectedParent.scopeId = 'dev-' + '0'.repeat(32)]) {
    const input = clone(f.options);change(input);assert.throws(() => makeRegistrationGuardFollowup(input));
  }
  f.unchanged();
});
test('origin guards reject a changed resource copy, release, parent or reused scope', t => {
  const f = fixture(t), child = makeRegistrationGuardFollowup(f.options);
  for (const change of [x => x.steps.receipts[0].proof = {foreign: true}, x => x.readyRelease.release.sourceCommit = '0'.repeat(40),
    x => x.followup.parentScopeId = 'dev-' + '0'.repeat(32)]) {const bad = clone(child);change(bad);assert.throws(() => validateRegistrationGuardFollowup(bad, f.expectedParent));}
  child.window = {plan: f.transitionPlan(f.scope, f.options.now + 1, f.release)};assert.throws(() => validateRegistrationGuardFollowup(child, f.expectedParent), /window-reused/);
  child.window.plan = f.transitionPlan('dev-' + '9'.repeat(32), f.options.now + 1, f.release);validateRegistrationGuardFollowup(child, f.expectedParent);
});
test('real journal recovery after a lost local acknowledgement preserves the same attempt and every original byte', async t => {
  const f = fixture(t);
  await assert.rejects(prepareRegistrationGuardFollowupRecord({...f.recordOptions, afterSave: async () => {throw Error('lost-local-ack');}}), /lost-local-ack/);
  const bytes = readFileSync(join(f.directory, 'followup.json'), 'utf8');f.unchanged();
  const result = await prepareRegistrationGuardFollowupRecord(f.recordOptions);assert.equal(result.replay, true);assert.equal(f.verified(), 1);
  assert.equal(readFileSync(join(f.directory, 'followup.json'), 'utf8'), bytes);f.unchanged();
  assert.equal(readdirSync(f.directory).filter(file => file.endsWith('.lock')).length, 0);
});
test('two actual journal callers cannot prepare duplicate attempts or recover a live nonce lock', async t => {
  const f = fixture(t);let release, entered;
  const blocked = new Promise(resolve => release = resolve), started = new Promise(resolve => entered = resolve);
  const first = prepareRegistrationGuardFollowupRecord({...f.recordOptions, verifyParent: async () => {entered();await blocked;}});
  await started;await assert.rejects(prepareRegistrationGuardFollowupRecord({...f.recordOptions, recover: true}), /journal-owned-by-live-process/);
  release();assert.equal((await first).replay, false);f.unchanged();assert.equal(readdirSync(f.directory).filter(file => file === 'followup.json').length, 1);
});
test('a failed live-read verifier cannot commit a local continuation; later retry still uses the original parent', async t => {
  const f = fixture(t);await assert.rejects(prepareRegistrationGuardFollowupRecord({...f.recordOptions, verifyParent: async () => {throw Error('parent-not-retired');}}), /parent-not-retired/);
  assert(!readdirSync(f.directory).includes('followup.json'));f.unchanged();await prepareRegistrationGuardFollowupRecord(f.recordOptions);f.unchanged();
});
test('replay rejects changed old evidence or a substituted release instead of rewriting history', async t => {
  const f = fixture(t);await prepareRegistrationGuardFollowupRecord(f.recordOptions);
  await assert.rejects(prepareRegistrationGuardFollowupRecord({...f.recordOptions, release: {...f.release, ciRun: '999'}}), /existing-attempt-drift/);
  const workers = clone(f.records.workers);workers.pending.at++;writeFileSync(join(f.directory, f.scope + '-workers.json'), JSON.stringify(workers));
  await assert.rejects(prepareRegistrationGuardFollowupRecord(f.recordOptions), /parent-drift/);assert.equal(f.child().followup.parentWorkerDigest, digest(f.records.workers));
});
test('forward steps require the original files while emergency withdrawal survives their loss', async t => {
  const f = fixture(t);await prepareRegistrationGuardFollowupRecord(f.recordOptions);
  const options = {directory: f.directory, envelope: f.child(), expectedParent: f.expectedParent, isAlive: () => false};
  assertRegistrationFollowupParentFiles({...options, beforeWindow: true});unlinkSync(join(f.directory, 'setup.json'));
  for (const command of ['install', 'stage', 'arm', 'attach', 'handover']) assert.throws(() => assertRegistrationFollowupCommandFiles({...options, command}));
  for (const command of ['detach', 'pause', 'seal', 'remove-endpoint', 'watch']) assert.equal(assertRegistrationFollowupCommandFiles({...options, command}).safety, true);
});
test('changed pilot addresses, an unrelated current window and locked old journals refuse new work', async t => {
  const f = fixture(t);await prepareRegistrationGuardFollowupRecord(f.recordOptions);
  const options = {directory: f.directory, envelope: f.child(), expectedParent: f.expectedParent, isAlive: () => false};
  writeFileSync(join(f.directory, 'pilot-input.json'), '{}');assert.throws(() => assertRegistrationFollowupParentFiles(options), /parent-drift/);
  writeFileSync(join(f.directory, 'pilot-input.json'), JSON.stringify({version: 1, addresses: {personalEmail: 'synthetic-personal@example.test', businessEmail: 'synthetic-business@example.test'}}));
  writeFileSync(join(f.directory, 'window.json'), '{}');assert.throws(() => assertRegistrationFollowupParentFiles({...options, beforeWindow: true}), /other-window/);
  writeFileSync(join(f.directory, f.scope + '-workers.json.lock'), '{}');assert.throws(() => assertRegistrationFollowupParentFiles(options), /parent-busy/);
});
test('PID reuse never kills or adopts the unrelated process; a same-image old process still blocks continuation', () => {
  const watcher = {pid: 1234, lastObservedAt: 1000};let probes = 0;
  const probe = pid => {assert.equal(pid, 1234);probes++;};
  assert.equal(registrationGuardWatcherAlive(watcher, {probe, inspect: pid => ({pid, image: 'SearchProtocolHost', startedAt: null})}), false);
  assert.equal(registrationGuardWatcherAlive(watcher, {probe, inspect: pid => ({pid, image: 'node', startedAt: 2000})}), false);
  assert.equal(registrationGuardWatcherAlive(watcher, {probe, inspect: pid => ({pid, image: 'node', startedAt: 500})}), true);
  assert.equal(registrationGuardWatcherAlive(watcher, {probe, inspect: pid => ({pid, image: 'node', startedAt: null})}), true);
  assert.equal(probes, 4);
  assert.equal(registrationGuardWatcherAlive(watcher, {probe: () => {throw Object.assign(Error(), {code: 'ESRCH'});}, inspect: () => assert.fail()}), false);
  assert.throws(() => registrationGuardWatcherAlive(watcher, {probe: () => {throw Object.assign(Error(), {code: 'EPERM'});}, inspect: () => {throw Error('unreadable');}}), /watch-owner-unproven/);
});
test('explicit follow-up switches cannot select arbitrary files or repeat original resource setup', () => {
  for (const command of ['dependencies', 'begin', 'step', 'watch', 'handover']) assert.equal(parseRegistrationGuardDevArguments([command, '--setup=' + 'a'.repeat(64), '--followup']).options.followup, true);
  assert.equal(parseRegistrationGuardDevArguments(['prepare-followup', '--setup=' + 'a'.repeat(64), '--source=' + 'b'.repeat(40), '--ci=123']).command, 'prepare-followup');
  for (const args of [['setup', '--followup'], ['complete-setup-readonly', '--followup'], ['prepare-followup', '--apply'], ['begin', '--followup=false'], ['begin', '--attempt=foreign']]) {
    assert.throws(() => parseRegistrationGuardDevArguments([...args, '--setup=' + 'a'.repeat(64)]));
  }
});
test('fresh cloud state must retain workers, IAM, Hosting/Rules/jobs, retired scope and two unused addresses', t => {
  const f = fixture(t), workers = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].map(name => ({name, iamDigest: '7'.repeat(64)}));
  const functions = [...workers.map(row => row.name), ...Array.from({length: 36}, (_, i) => 'existing' + i)].sort().map(name => ({name, state: 'ACTIVE', metadataDigest: '6'.repeat(64), equivalentMetadataDigests: ['6'.repeat(64)]}));
  const body = {projectId: 'shoutout-dev-46c81', functions, workers, rules: {firestore: 'keep', storage: 'keep'}, jobs: [], hosting: 'keep'};
  const before = {...body, digest: digest(body)};f.parent.window.before = before;
  const options = {parent: f.parent, after: clone(before), ready: {auth: {hook: null, emailMode: 'OFF'}, appCheckMode: 'OFF', guardSecretPresent: true, functions: clone(functions)},
    installation: {mode: 'paused', retired: true, unused: true}, accounts: [{kind: 'personal', present: false}, {kind: 'business', present: false}]};
  assertRegistrationGuardFollowupCloud(options);
  for (const change of [x => x.ready.auth.hook = 'foreign', x => x.ready.auth.emailMode = 'ENFORCE', x => x.ready.functions.pop(), x => x.installation.retired = false,
    x => x.installation.unused = false, x => x.accounts = [], x => x.accounts[0].present = true, x => x.after.workers[0].iamDigest = '9'.repeat(64),
    x => {const row = x.after.functions.find(row => row.name === workers[0].name);row.metadataDigest = '9'.repeat(64);row.equivalentMetadataDigests = ['9'.repeat(64)];}, x => x.after.hosting = 'changed']) {
    const bad = clone(options);change(bad);const {digest: ignored, ...b} = bad.after;bad.after.digest = digest(b);
    assert.throws(() => assertRegistrationGuardFollowupCloud(bad));
  }
});
