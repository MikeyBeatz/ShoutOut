import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, unlinkSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
import {makeRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';
import {makeRegistrationGuardFollowup} from './registration_guard_followup.mjs';
import {makeRegistrationGuardLogRecovery} from './registration_guard_log_recovery.mjs';
import {makeRegistrationGuardAttempt, validateRegistrationGuardAttempt, prepareRegistrationGuardAttemptRecord,
  assertRegistrationAttemptParentFiles, assertRegistrationAttemptCommandFiles, registrationGuardAttemptFile} from './registration_guard_attempt.mjs';

const clone = structuredClone, names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
function fixture(t, kind = 'setup', padding = '') {
  const start = 1700000000000, firstScope = 'dev-' + '1'.repeat(32), secondScope = 'dev-' + '2'.repeat(32), thirdScope = 'dev-' + '3'.repeat(32);
  const release = c => ({sourceCommit: c.repeat(40), artifactDigest: c.repeat(64), operatorDigest: c.repeat(64), ciRun: String(parseInt(c, 16) + 1)});
  const makePlan = (scope, at, r) => {
    const body = clone(r);delete body.ciRun;
    return makeRegistrationGuardTransitionPlan({now: at, exclusiveAdministration: true,
      snapshot: {projectId: 'shoutout-dev-46c81', number: '696035472864', observedAt: at, emailMode: 'OFF', appCheckMode: 'OFF',
        protectedDigest: 'd'.repeat(64), providers: ['google.com', 'password'], hook: null, endpoint: null, installation: null},
      release: {...body, ci: {headSha: r.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: r.ciRun}},
      scopeId: scope, keyFingerprint: 'f'.repeat(64)});
  };
  const firstRelease = release('a'), secondRelease = release('b'), thirdRelease = release('c'), before = {synthetic: true, padding};
  const setup = makeRegistrationGuardSetupPlan({release: firstRelease, baselineDigest: digest(before), nonce: 'e'.repeat(32), now: start});
  const bundles = marker => names.map(name => ({name, hashes: {'worker.js': marker.repeat(64)}}));
  const firstPlan = makePlan(firstScope, start + 1000, firstRelease);
  const root = {version: 1, plan: setup, before: {...before, digest: digest(before)}, steps: {version: 1, planDigest: setup.digest, pending: null,
    receipts: ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access'].map(action => ({action, proof: {synthetic: true}}))},
  window: {plan: firstPlan, bundles: bundles('e')}};
  const records = (plan, at, pid, marker = 'e') => ({
    windowState: {version: 1, planDigest: plan.digest, operatorDigest: plan.release.operatorDigest, lastObservedAt: at, closedAt: at},
    transition: {version: 1, planDigest: plan.digest, pending: null, receipts: [{sequence: 1, command: 'install', at: plan.createdAt + 1000},
      {sequence: 2, command: 'seal', at: at - 100}], closed: true, stopped: false},
    workers: {version: 1, planDigest: plan.digest, pending: null, receipts: [{names, bundleDigest: digest({'worker.js': marker.repeat(64)}),
      at: plan.createdAt + 2000, proofDigest: '7'.repeat(64)}]},
    watcher: {version: 1, planDigest: plan.digest, pid, status: 'detached', startedAt: plan.createdAt + 100, lastObservedAt: at + 100},
  });
  const firstRecords = records(firstPlan, start + 10000, 1234);
  const pilot = {version: 1, addresses: {personalEmail: 'synthetic-personal@example.test', businessEmail: 'synthetic-business@example.test'}};
  const directory = mkdtempSync(join(tmpdir(), 'registration-attempt-'));
  t.after(() => {assert.equal(dirname(directory), resolve(tmpdir()));assert(directory.startsWith(join(tmpdir(), 'registration-attempt-')));rmSync(directory, {recursive: true, force: true});});
  const files = {'setup.json': root, 'pilot-input.json': pilot};
  const saveRecords = (plan, rows) => {
    const scope = plan.policy.scopeId;Object.assign(files, {[scope + '.json']: rows.transition, [scope + '-workers.json']: rows.workers,
      [scope + '-watch.json']: rows.watcher, 'window.json': rows.windowState});
  };
  let parent = root, parentFile = 'setup.json', currentRecords = firstRecords, currentRelease = firstRelease;
  if (kind !== 'setup') {
    firstRecords.workers = {version: 1, planDigest: firstPlan.digest,
      pending: {names, bundleDigest: digest(root.window.bundles[0].hashes), at: firstPlan.createdAt + 2000}, receipts: []};
    saveRecords(firstPlan, firstRecords);
    const expectedOriginalParent = {setupDigest: setup.digest, windowDigest: firstPlan.digest, scopeId: firstScope,
      sourceCommit: firstRelease.sourceCommit, closedAt: firstRecords.windowState.closedAt};
    parent = makeRegistrationGuardFollowup({parent: root, records: firstRecords, release: secondRelease, pilotInputDigest: digest(pilot),
      watcherAlive: false, now: firstPlan.expiresAt + 1000, expectedParent: expectedOriginalParent});
    const secondPlan = makePlan(secondScope, firstPlan.expiresAt + 2000, secondRelease);
    parent.window = {plan: secondPlan, context: {synthetic: true}, before: {digest: '6'.repeat(64)}, bundles: bundles('f')};
    currentRecords = records(secondPlan, secondPlan.createdAt + 10000, 2345, 'f');currentRelease = secondRelease;parentFile = 'followup.json';
    files[parentFile] = parent;
    if (kind === 'log-recovery') {
      saveRecords(secondPlan, currentRecords);
      const expectedParent = {setupDigest: setup.digest, windowDigest: secondPlan.digest, scopeId: secondScope, sourceCommit: secondRelease.sourceCommit,
        closedAt: currentRecords.windowState.closedAt, workerBundleDigest: currentRecords.workers.receipts[0].bundleDigest,
        proofDigest: '7'.repeat(64), watcherPid: 2345};
      parent = makeRegistrationGuardLogRecovery({parent, records: currentRecords, release: thirdRelease, pilotInputDigest: digest(pilot),
        watcherAlive: false, now: secondPlan.expiresAt + 1000, expectedParent, expectedOriginalParent});
      const thirdPlan = makePlan(thirdScope, secondPlan.expiresAt + 2000, thirdRelease);
      parent.window = {plan: thirdPlan, context: {synthetic: true}, before: {digest: '6'.repeat(64)}, bundles: bundles('e')};
      currentRecords = records(thirdPlan, thirdPlan.createdAt + 10000, 3456);currentRelease = thirdRelease;parentFile = 'log-recovery.json';files[parentFile] = parent;
    }
  }
  saveRecords(parent.window.plan, currentRecords);
  const write = (file, value) => writeFileSync(join(directory, file), JSON.stringify(value, null, 2));
  for (const [file, value] of Object.entries(files)) write(file, value);
  const originals = Object.fromEntries(Object.keys(files).map(file => [file, readFileSync(join(directory, file), 'utf8')]));
  const options = {parent, parentFile, records: currentRecords, release: currentRelease, pilotInputDigest: digest(pilot), attemptId: 'a'.repeat(32),
    watcherAlive: false, now: currentRecords.watcher.lastObservedAt + 100};
  let verified = 0;
  const recordOptions = {directory, parentFile, attemptId: options.attemptId, release: currentRelease, pilotInputDigest: digest(pilot),
    clock: () => options.now, isAlive: () => false, verifyParent: async input => {verified++;assert.deepEqual(input.parent, parent);assert.deepEqual(input.records, currentRecords);}};
  return {options, recordOptions, parent, parentFile, currentRecords, firstScope, secondScope, thirdScope, directory, write, makePlan, bundles, release,
    verified: () => verified, child: () => JSON.parse(readFileSync(join(directory, registrationGuardAttemptFile(options.attemptId)), 'utf8')),
    unchanged() {for (const [file, bytes] of Object.entries(originals)) assert.equal(readFileSync(join(directory, file), 'utf8'), bytes, file);}};
}
test('a compact generic attempt accepts closed setup, followup and log recovery without another source commit', async t => {
  for (const kind of ['setup', 'followup', 'log-recovery']) {
    const f = fixture(t, kind), snapshot = clone(f.options), child = makeRegistrationGuardAttempt(f.options);
    assert.equal(child.window, null);assert.equal(child.attempt.parentEnvelope, undefined);assert.deepEqual(child.steps, f.parent.steps);
    assert.equal(child.readyRelease.release.sourceCommit, f.options.release.sourceCommit);assert(f.options.now < f.parent.window.plan.expiresAt);
    assert(child.attempt.references.some(row => row.file === f.parentFile && row.digest === digest(f.parent)));
    validateRegistrationGuardAttempt(child);assert.deepEqual(f.options, snapshot);f.unchanged();
    const saved = await prepareRegistrationGuardAttemptRecord(f.recordOptions);assert.equal(saved.replay, false);assert.equal(f.verified(), 1);f.unchanged();
  }
});
test('every historical pending and actual receipt remains protected instead of being copied into a fictitious deployment', async t => {
  const f = fixture(t, 'log-recovery');await prepareRegistrationGuardAttemptRecord(f.recordOptions);
  const child = f.child();assert(child.attempt.references.some(row => row.file === f.firstScope + '-workers.json'));
  assert(child.attempt.references.some(row => row.file === f.secondScope + '-workers.json'));
  const old = JSON.parse(readFileSync(join(f.directory, f.firstScope + '-workers.json'), 'utf8'));assert(old.pending);assert.equal(old.receipts.length, 0);
  f.unchanged();assertRegistrationAttemptParentFiles({directory: f.directory, envelope: child, isAlive: () => false, beforeWindow: true});
});
test('an active, uncertain, incomplete or misbound current parent cannot authorize another attempt', t => {
  const f = fixture(t);
  for (const change of [x => x.records.windowState.closedAt = null, x => x.now = x.records.windowState.closedAt - 1,
    x => x.records.transition.pending = {command: 'attach'}, x => x.records.transition.closed = false,
    x => x.records.transition.receipts[1].sequence++, x => x.records.transition.receipts[1].at = x.now + 1,
    x => Object.assign(x.records.transition.receipts[1], {reconciled: true, cancelledBeforeSend: true}),
    x => x.records.workers.pending = {names}, x => x.records.workers.receipts = [], x => x.records.workers.receipts[0].names = [names[0]],
    x => x.records.workers.receipts[0].proofDigest = 'invalid', x => x.records.workers.receipts[0].bundleDigest = '9'.repeat(64),
    x => x.watcherAlive = true, x => x.parent.steps.receipts.pop(), x => x.parent.before.synthetic = false]) {
    const bad = clone(f.options);change(bad);assert.throws(() => makeRegistrationGuardAttempt(bad));
  }
  f.unchanged();
});
test('closed parents preserve the real command sequence, STOP, reconciled receipts and distinct worker groups', t => {
  const f = fixture(t), input = clone(f.options), at = input.parent.window.plan.createdAt;
  input.records.transition.stopped = true;input.records.transition.receipts = ['install', 'stage', 'arm', 'attach', 'detach', 'pause', 'seal', 'remove-endpoint']
    .map((command, i) => ({sequence: i + 1, command, at: at + 1000 + i * 100, ...(command === 'detach' ? {reconciled: true} : {})}));
  input.parent.window.bundles[1].hashes['worker.js'] = '8'.repeat(64);
  input.records.workers.receipts = names.map((name, i) => ({names: [name], bundleDigest: digest(input.parent.window.bundles[i].hashes),
    proofDigest: '7'.repeat(64), at: at + 2000 + i * 100, ...(i ? {reconciled: true} : {})}));
  const child = makeRegistrationGuardAttempt(input);assert(child.attempt.references.some(row => row.digest === digest(input.records.workers)));
});
test('release, resource, reference and scope substitution is rejected', t => {
  const f = fixture(t), child = makeRegistrationGuardAttempt(f.options);
  for (const change of [x => x.steps.receipts[0].proof.synthetic = false, x => x.readyRelease.release.ciRun = '99',
    x => x.attempt.references[0].digest = '9'.repeat(64), x => x.attempt.parentWindowState.closedAt++,
    x => x.attempt.parentFile = '../setup.json', x => x.attempt.references[0].file = 'secret.json']) {
    const bad = clone(child);change(bad);assert.throws(() => validateRegistrationGuardAttempt(bad));
  }
  child.window = {plan: f.makePlan(f.firstScope, f.options.now + 1, f.options.release), clientReadyAt: null};
  assert.throws(() => validateRegistrationGuardAttempt(child), /window-reused/);
  child.window.plan = f.makePlan('dev-' + '4'.repeat(32), f.options.now + 1, f.options.release);validateRegistrationGuardAttempt(child);
});
test('lost local acknowledgement replays the same descriptor and never overwrites prior evidence', async t => {
  const f = fixture(t);
  await assert.rejects(prepareRegistrationGuardAttemptRecord({...f.recordOptions, afterSave: async () => {throw Error('lost-local-ack');}}), /lost-local-ack/);
  const file = registrationGuardAttemptFile(f.options.attemptId), bytes = readFileSync(join(f.directory, file), 'utf8');f.unchanged();
  const result = await prepareRegistrationGuardAttemptRecord(f.recordOptions);assert.equal(result.replay, true);assert.equal(f.verified(), 1);
  assert.equal(readFileSync(join(f.directory, file), 'utf8'), bytes);f.unchanged();assert(!readdirSync(f.directory).some(name => name.endsWith('.lock')));
  await assert.rejects(prepareRegistrationGuardAttemptRecord({...f.recordOptions, release: {...f.options.release, ciRun: '99'}}), /existing-attempt-drift/);
});
test('a closed generic predecessor is referenced compactly and older scopes cannot be reused', async t => {
  const f = fixture(t, 'log-recovery');await prepareRegistrationGuardAttemptRecord(f.recordOptions);const parent = f.child();
  const plan = f.makePlan('dev-' + '4'.repeat(32), f.options.now + 1000, f.options.release), closedAt = plan.createdAt + 10000;
  parent.window = {plan, bundles: f.bundles('e'), clientReadyAt: null};
  const records = clone(f.currentRecords);for (const row of Object.values(records)) row.planDigest = plan.digest;
  records.windowState = {version: 1, planDigest: plan.digest, operatorDigest: plan.release.operatorDigest, lastObservedAt: closedAt, closedAt};
  records.transition.receipts = [{sequence: 1, command: 'install', at: plan.createdAt + 1000}, {sequence: 2, command: 'seal', at: closedAt}];
  records.workers.receipts[0].at = plan.createdAt + 2000;records.watcher.startedAt = plan.createdAt + 100;records.watcher.lastObservedAt = closedAt + 100;
  const parentFile = registrationGuardAttemptFile(f.options.attemptId);f.write(parentFile, parent);f.write('window.json', records.windowState);
  f.write(plan.policy.scopeId + '.json', records.transition);f.write(plan.policy.scopeId + '-workers.json', records.workers);f.write(plan.policy.scopeId + '-watch.json', records.watcher);
  const result = await prepareRegistrationGuardAttemptRecord({...f.recordOptions, parentFile, attemptId: 'b'.repeat(32), clock: () => closedAt + 200,
    verifyParent: async input => assert.deepEqual(input.parent, parent)});
  assert(!JSON.stringify(result.envelope).includes('parentEnvelope"'));assert(result.envelope.attempt.references.length > parent.attempt.references.length);
  result.envelope.window = {plan: f.makePlan(f.firstScope, closedAt + 300, f.options.release), clientReadyAt: null};
  assert.throws(() => assertRegistrationAttemptParentFiles({directory: f.directory, envelope: result.envelope, isAlive: () => false}), /window-reused/);
});
test('concurrent callers cannot recover live locks or create duplicate descriptors', async t => {
  const f = fixture(t);let enter, release;const started = new Promise(resolve => enter = resolve), blocked = new Promise(resolve => release = resolve);
  const first = prepareRegistrationGuardAttemptRecord({...f.recordOptions, verifyParent: async () => {enter();await blocked;}});
  await started;await assert.rejects(prepareRegistrationGuardAttemptRecord({...f.recordOptions, recover: true}), /journal-already-locked|journal-owned-by-live-process/);
  release();assert.equal((await first).replay, false);f.unchanged();
});
test('failed cloud proof or changed evidence during a slow verifier cannot commit a successor', async t => {
  for (const failure of ['cloud', 'pilot', 'parent', 'clock', 'invalid-clock']) {
    const f = fixture(t, 'log-recovery');let now = f.options.now;
    await assert.rejects(prepareRegistrationGuardAttemptRecord({...f.recordOptions, clock: () => now, verifyParent: async () => {
      if (failure === 'cloud') throw Error('parent-used');
      if (failure === 'pilot') f.write('pilot-input.json', {});
      if (failure === 'parent') f.write(f.parentFile, {});
      if (failure === 'clock') now--;
      if (failure === 'invalid-clock') now = NaN;
    }}));
    assert(!existsSync(join(f.directory, registrationGuardAttemptFile(f.options.attemptId))));
  }
});
test('forward commands require immutable references but emergency withdrawal survives missing parent files', async t => {
  const f = fixture(t, 'log-recovery');await prepareRegistrationGuardAttemptRecord(f.recordOptions);
  const options = {directory: f.directory, envelope: f.child(), isAlive: () => false};
  assertRegistrationAttemptParentFiles({...options, beforeWindow: true});unlinkSync(join(f.directory, 'setup.json'));
  for (const command of ['install', 'stage', 'arm', 'attach', 'handover']) assert.throws(() => assertRegistrationAttemptCommandFiles({...options, command}));
  for (const command of ['stop', 'detach', 'pause', 'seal', 'remove-endpoint', 'watch']) assert.equal(assertRegistrationAttemptCommandFiles({...options, command}).safety, true);
  assert.throws(() => assertRegistrationAttemptCommandFiles({...options, command: 'foreign'}), /command/);
});
test('changed historical pending, watcher, current ledger and global slot block forward work', async t => {
  for (const item of ['setup.json', 'pilot-input.json', 'window.json', 'first-worker', 'current-worker', 'first-watch']) {
    const f = fixture(t, 'log-recovery');await prepareRegistrationGuardAttemptRecord(f.recordOptions);
    const file = item === 'first-worker' ? f.firstScope + '-workers.json' : item === 'current-worker' ? f.thirdScope + '-workers.json' :
      item === 'first-watch' ? f.firstScope + '-watch.json' : item;
    f.write(file, {});assert.throws(() => assertRegistrationAttemptParentFiles({directory: f.directory, envelope: f.child(), isAlive: () => false, beforeWindow: true}), item);
  }
  const f = fixture(t);await prepareRegistrationGuardAttemptRecord(f.recordOptions);
  assert.throws(() => assertRegistrationAttemptParentFiles({directory: f.directory, envelope: f.child(), isAlive: () => true}), /watcher/);
  f.write(f.firstScope + '-workers.json.lock', {});
  assert.throws(() => assertRegistrationAttemptParentFiles({directory: f.directory, envelope: f.child(), isAlive: () => false}), /parent-busy/);
});
test('new records do not copy nested historical windows and still enforce the journal size boundary', t => {
  const f = fixture(t, 'log-recovery', 'x'.repeat(40000)), child = makeRegistrationGuardAttempt(f.options);
  assert(Buffer.byteLength(JSON.stringify(child)) < Buffer.byteLength(JSON.stringify(f.parent)));
  const large = fixture(t, 'setup', 'x'.repeat(260000));assert.throws(() => makeRegistrationGuardAttempt(large.options), /record-too-large/);
  for (const id of ['', '../secret', 'A'.repeat(32), 'a'.repeat(31)]) assert.throws(() => registrationGuardAttemptFile(id), /id/);
});
