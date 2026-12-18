import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
import {makeRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';
import {makeRegistrationGuardFollowup} from './registration_guard_followup.mjs';
import {makeRegistrationGuardLogRecovery, validateRegistrationGuardLogRecovery, prepareRegistrationGuardLogRecoveryRecord,
  assertRegistrationLogRecoveryParentFiles, assertRegistrationLogRecoveryCommandFiles} from './registration_guard_log_recovery.mjs';
const clone = structuredClone;
function fixture(t, padding = '') {
  const start = 1700000000000;
  const release = c => ({sourceCommit: c.repeat(40), artifactDigest: c.repeat(64), operatorDigest: c.repeat(64), ciRun: String(parseInt(c, 16) + 1)});
  const firstRelease = release('a'), previousRelease = release('b'), nextRelease = release('c');
  const makePlan = (scope, at, r) => {
    const body = clone(r);delete body.ciRun;
    return makeRegistrationGuardTransitionPlan({now: at, exclusiveAdministration: true,
      snapshot: {projectId: 'shoutout-dev-46c81', number: '696035472864', observedAt: at, emailMode: 'OFF', appCheckMode: 'OFF',
        protectedDigest: 'd'.repeat(64), providers: ['google.com', 'password'], hook: null, endpoint: null, installation: null},
      release: {...body, ci: {headSha: r.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: r.ciRun}},
      scopeId: scope, keyFingerprint: 'f'.repeat(64)});
  };
  const firstScope = 'dev-' + '1'.repeat(32), secondScope = 'dev-' + '2'.repeat(32);
  const firstPlan = makePlan(firstScope, start + 1000, firstRelease), firstClosed = start + 10000;
  const setup = makeRegistrationGuardSetupPlan({release: firstRelease, baselineDigest: 'd'.repeat(64), nonce: 'e'.repeat(32), now: start});
  const names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
  const bundles = marker => names.map(name => ({name, hashes: {'worker.js': marker.repeat(64)}}));
  const initial = {version: 1, plan: setup, before: {digest: 'd'.repeat(64), padding}, steps: {version: 1, planDigest: setup.digest, pending: null,
    receipts: ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access'].map(action => ({action, proof: {synthetic: true}}))},
  window: {plan: firstPlan, bundles: bundles('e')}};
  const records = (plan, closedAt, pid) => ({
    windowState: {version: 1, planDigest: plan.digest, operatorDigest: plan.release.operatorDigest, lastObservedAt: closedAt, closedAt},
    transition: {version: 1, planDigest: plan.digest, pending: null, receipts: [{sequence: 1, command: 'install', at: plan.createdAt + 1000},
      {sequence: 2, command: 'seal', at: closedAt - 100}], closed: true, stopped: false},
    workers: {version: 1, planDigest: plan.digest, pending: {names, bundleDigest: digest(initial.window.bundles[0].hashes), at: plan.createdAt + 2000}, receipts: []},
    watcher: {version: 1, planDigest: plan.digest, pid, status: 'watching', startedAt: plan.createdAt + 100, lastObservedAt: closedAt + 100},
  });
  const firstRecords = records(firstPlan, firstClosed, 1234);
  const expectedOriginalParent = {setupDigest: setup.digest, windowDigest: firstPlan.digest, scopeId: firstScope, sourceCommit: firstRelease.sourceCommit, closedAt: firstClosed};
  const pilot = {version: 1, addresses: {personalEmail: 'synthetic-personal@example.test', businessEmail: 'synthetic-business@example.test'}};
  const parent = makeRegistrationGuardFollowup({parent: initial, records: firstRecords, release: previousRelease,
    pilotInputDigest: digest(pilot), watcherAlive: false, now: firstPlan.expiresAt + 1000, expectedParent: expectedOriginalParent});
  const secondPlan = makePlan(secondScope, firstPlan.expiresAt + 2000, previousRelease), secondClosed = secondPlan.createdAt + 10000;
  parent.window = {plan: secondPlan, context: {synthetic: true}, before: {digest: '6'.repeat(64)}, bundles: bundles('f')};
  const secondRecords = records(secondPlan, secondClosed, 2345);
  secondRecords.workers = {version: 1, planDigest: secondPlan.digest, pending: null, receipts: [{names,
    bundleDigest: digest(parent.window.bundles[0].hashes), at: secondPlan.createdAt + 3000, proofDigest: '7'.repeat(64)}]};
  const expectedParent = {setupDigest: setup.digest, windowDigest: secondPlan.digest, scopeId: secondScope, sourceCommit: previousRelease.sourceCommit,
    closedAt: secondClosed, workerBundleDigest: secondRecords.workers.receipts[0].bundleDigest, proofDigest: '7'.repeat(64), watcherPid: 2345};
  const options = {parent, records: secondRecords, release: nextRelease, pilotInputDigest: digest(pilot), watcherAlive: false,
    now: secondPlan.expiresAt + 1000, expectedParent, expectedOriginalParent};
  const directory = mkdtempSync(join(tmpdir(), 'registration-log-recovery-'));
  t.after(() => {assert.equal(dirname(directory), resolve(tmpdir()));assert(directory.startsWith(join(tmpdir(), 'registration-log-recovery-')));rmSync(directory, {recursive: true, force: true});});
  const files = {'setup.json': initial, 'followup.json': parent, 'window.json': secondRecords.windowState, 'pilot-input.json': pilot,
    [firstScope + '.json']: firstRecords.transition, [firstScope + '-workers.json']: firstRecords.workers, [firstScope + '-watch.json']: firstRecords.watcher,
    [secondScope + '.json']: secondRecords.transition, [secondScope + '-workers.json']: secondRecords.workers, [secondScope + '-watch.json']: secondRecords.watcher};
  for (const [file, value] of Object.entries(files)) writeFileSync(join(directory, file), JSON.stringify(value, null, 2));
  const originals = Object.fromEntries(Object.keys(files).map(file => [file, readFileSync(join(directory, file), 'utf8')]));
  let verified = 0;
  const recordOptions = {directory, release: nextRelease, expectedParent, expectedOriginalParent, pilotInputDigest: digest(pilot), clock: () => options.now,
    isAlive: () => false, verifyParent: async input => {verified++;assert.deepEqual(input.parent, parent);}};
  return {options, recordOptions, parent, firstScope, secondScope, secondPlan, nextRelease, expectedParent, expectedOriginalParent, directory,
    makePlan, verified: () => verified, child: () => JSON.parse(readFileSync(join(directory, 'log-recovery.json'), 'utf8')),
    unchanged() {for (const [file, bytes] of Object.entries(originals)) assert.equal(readFileSync(join(directory, file), 'utf8'), bytes, file);}};
}
test('one recovery preserves the full confirmed parent, both histories and all seven resource proofs', t => {
  const f = fixture(t), before = clone(f.options), child = makeRegistrationGuardLogRecovery(f.options);
  assert.equal(child.followup, undefined);assert.equal(child.window, null);
  assert.deepEqual(child.logRecovery.parentEnvelope, f.parent);assert.deepEqual(child.steps, f.parent.steps);
  assert.equal(child.readyRelease.previousReleaseDigest, digest(f.parent.plan.release));
  validateRegistrationGuardLogRecovery(child, f.expectedParent, f.expectedOriginalParent);assert.deepEqual(f.options, before);f.unchanged();
});
test('a live, premature, pending, unconfirmed, rebound or tampered parent is never adopted', t => {
  const f = fixture(t);
  for (const change of [x => x.now = x.parent.window.plan.expiresAt - 1, x => x.records.windowState.closedAt = null,
    x => x.records.transition.pending = {command: 'attach'}, x => x.records.transition.closed = false,
    x => x.records.transition.receipts[1].reconciled = true, x => x.records.workers.pending = {names: ['unexpected']},
    x => x.records.workers.receipts = [], x => x.records.workers.receipts[0].proofDigest = '9'.repeat(64),
    x => x.records.workers.receipts[0].bundleDigest = '8'.repeat(64), x => x.records.watcher.pid++,
    x => x.watcherAlive = true, x => x.pilotInputDigest = '0'.repeat(64), x => x.release = clone(x.parent.readyRelease.release)]) {
    const bad = clone(f.options);change(bad);assert.throws(() => makeRegistrationGuardLogRecovery(bad));
  }
  f.unchanged();
});
test('self-contained marker binds base resources, release chain and all old/new scopes without relying on parent files', t => {
  const f = fixture(t), child = makeRegistrationGuardLogRecovery(f.options);
  for (const change of [x => x.logRecovery.parentEnvelope.window.context.synthetic = false, x => x.steps.receipts[0].action = 'foreign',
    x => x.readyRelease.previousReleaseDigest = '9'.repeat(64), x => x.readyRelease.setupDigest = '9'.repeat(64),
    x => x.readyRelease.checkedAt++, x => x.logRecovery.parentWindowState.closedAt++]) {
    const bad = clone(child);change(bad);assert.throws(() => validateRegistrationGuardLogRecovery(bad, f.expectedParent, f.expectedOriginalParent));
  }
  for (const scope of [f.firstScope, f.secondScope]) {
    const bad = clone(child);bad.window = {plan: f.makePlan(scope, f.options.now + 1, f.nextRelease)};
    assert.throws(() => validateRegistrationGuardLogRecovery(bad, f.expectedParent, f.expectedOriginalParent), /window-reused/);
  }
  child.window = {plan: f.makePlan('dev-' + '3'.repeat(32), f.options.now + 1, f.nextRelease)};
  validateRegistrationGuardLogRecovery(child, f.expectedParent, f.expectedOriginalParent);
});
test('lost local ACK replays one fixed descriptor and never alters any earlier byte', async t => {
  const f = fixture(t);
  await assert.rejects(prepareRegistrationGuardLogRecoveryRecord({...f.recordOptions, afterSave: async () => {throw Error('lost-local-ack');}}), /lost-local-ack/);
  const bytes = readFileSync(join(f.directory, 'log-recovery.json'), 'utf8');f.unchanged();
  const result = await prepareRegistrationGuardLogRecoveryRecord(f.recordOptions);
  assert.equal(result.replay, true);assert.equal(f.verified(), 1);assert.equal(readFileSync(join(f.directory, 'log-recovery.json'), 'utf8'), bytes);f.unchanged();
  assert.equal(readdirSync(f.directory).filter(file => file.endsWith('.lock')).length, 0);
});
test('concurrent journal owners cannot duplicate an attempt or recover a live nonce', async t => {
  const f = fixture(t);let release, entered;
  const blocked = new Promise(resolve => release = resolve), started = new Promise(resolve => entered = resolve);
  const first = prepareRegistrationGuardLogRecoveryRecord({...f.recordOptions, verifyParent: async () => {entered();await blocked;}});
  await started;await assert.rejects(prepareRegistrationGuardLogRecoveryRecord({...f.recordOptions, recover: true}), /journal-already-locked|journal-owned-by-live-process|parent-busy/);
  release();assert.equal((await first).replay, false);f.unchanged();
});
test('failed fresh cloud proof cannot commit a recovery and never changes receipts or counters', async t => {
  const f = fixture(t);
  await assert.rejects(prepareRegistrationGuardLogRecoveryRecord({...f.recordOptions, verifyParent: async () => {throw Error('parent-used');}}), /parent-used/);
  assert(!readdirSync(f.directory).includes('log-recovery.json'));f.unchanged();
  await prepareRegistrationGuardLogRecoveryRecord(f.recordOptions);f.unchanged();
});
test('forward steps verify both prior chains, while emergency withdrawal survives unavailable parent files', async t => {
  const f = fixture(t);await prepareRegistrationGuardLogRecoveryRecord(f.recordOptions);
  const options = {directory: f.directory, envelope: f.child(), expectedParent: f.expectedParent, expectedOriginalParent: f.expectedOriginalParent, isAlive: () => false};
  assertRegistrationLogRecoveryParentFiles({...options, beforeWindow: true});unlinkSync(join(f.directory, 'setup.json'));
  for (const command of ['install', 'stage', 'arm', 'attach', 'handover']) assert.throws(() => assertRegistrationLogRecoveryCommandFiles({...options, command}));
  for (const command of ['detach', 'pause', 'seal', 'remove-endpoint', 'watch']) assert.equal(assertRegistrationLogRecoveryCommandFiles({...options, command}).safety, true);
  assert.throws(() => assertRegistrationLogRecoveryCommandFiles({...options, command: 'foreign'}), /command/);
});
test('changed first pending, successful parent receipt, pilot input, watchers and locks block forward work', async t => {
  for (const item of ['setup.json', 'followup.json', 'pilot-input.json', 'window.json', 'first-worker', 'second-worker', 'first-watch', 'second-watch']) {
    const f = fixture(t);await prepareRegistrationGuardLogRecoveryRecord(f.recordOptions);
    const path = item === 'first-worker' ? f.firstScope + '-workers.json' : item === 'second-worker' ? f.secondScope + '-workers.json' :
      item === 'first-watch' ? f.firstScope + '-watch.json' : item === 'second-watch' ? f.secondScope + '-watch.json' : item;
    writeFileSync(join(f.directory, path), '{}');
    assert.throws(() => assertRegistrationLogRecoveryParentFiles({directory: f.directory, envelope: f.child(), expectedParent: f.expectedParent,
      expectedOriginalParent: f.expectedOriginalParent, isAlive: () => false, beforeWindow: true}), item);
  }
  const f = fixture(t);await prepareRegistrationGuardLogRecoveryRecord(f.recordOptions);
  writeFileSync(join(f.directory, f.secondScope + '-workers.json.lock'), '{}');
  assert.throws(() => assertRegistrationLogRecoveryParentFiles({directory: f.directory, envelope: f.child(), expectedParent: f.expectedParent,
    expectedOriginalParent: f.expectedOriginalParent, isAlive: () => false}), /parent-busy/);
});
test('replay rejects substituted source and late mutation of a protected old record', async t => {
  const f = fixture(t);await prepareRegistrationGuardLogRecoveryRecord(f.recordOptions);
  await assert.rejects(prepareRegistrationGuardLogRecoveryRecord({...f.recordOptions, release: {...f.nextRelease, ciRun: '99'}}), /existing-attempt-drift/);
  const old = JSON.parse(readFileSync(join(f.directory, f.secondScope + '-workers.json'), 'utf8'));old.receipts[0].at++;
  writeFileSync(join(f.directory, f.secondScope + '-workers.json'), JSON.stringify(old));
  await assert.rejects(prepareRegistrationGuardLogRecoveryRecord(f.recordOptions), /parent-drift/);
});
test('a slow read verifier cannot substitute a watcher or alias before the local commit', async t => {
  const f = fixture(t);
  await assert.rejects(prepareRegistrationGuardLogRecoveryRecord({...f.recordOptions, verifyParent: async () => {
    writeFileSync(join(f.directory, 'pilot-input.json'), '{}');
  }}), /parent-drift/);
  assert(!readdirSync(f.directory).includes('log-recovery.json'));
});
test('an oversized inherited private envelope stays outside the durable 256KiB journal limit', t => {
  const f = fixture(t, 'x'.repeat(140000));
  assert.throws(() => makeRegistrationGuardLogRecovery(f.options), /record-too-large/);
});
