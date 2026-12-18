import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
import {stageRegistrationGuardWorkers} from './registration_guard_worker_stage.mjs';
import {parseRegistrationGuardDevArguments, prepareRegistrationGuardDevWindow, effectiveRegistrationGuardSetupRelease} from './registration_guard_dev.mjs';
import {makeRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';

function fixture(joint = false) {
  const now = 1700000000000, sourceCommit = 'a'.repeat(40);
  const plan = makeRegistrationGuardTransitionPlan({now, snapshot: {projectId: 'shoutout-dev-46c81', number: '696035472864', observedAt: now,
    emailMode: 'OFF', appCheckMode: 'OFF', protectedDigest: 'b'.repeat(64), providers: ['google.com', 'password'], hook: null, endpoint: null, installation: null},
  release: {sourceCommit, artifactDigest: 'c'.repeat(64), operatorDigest: 'd'.repeat(64), ci: {headSha: sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: '123'}},
  scopeId: 'dev-' + 'e'.repeat(32), keyFingerprint: 'f'.repeat(64)});
  const bundles = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].map((name, i) => ({name, selector: 'functions:accounts:' + name,
    hashes: {'index.js': String(joint ? 1 : i + 1).repeat(64)}}));
  let state = null, lost, rejectProof = false, writes = 0;
  const committed = new Set(), calls = [];
  const store = {load: async () => structuredClone(state), save: async value => {state = structuredClone(value);writes++;}};
  const verifyGroup = async names => {if (rejectProof || names.some(name => !committed.has(name))) throw Error('not-committed');return {digest: digest(names)};};
  const run = async group => {assert.deepEqual(state.pending.names, group.names);calls.push(group.names);
    if (lost === 'before') throw Error('ack-lost');group.names.forEach(name => committed.add(name));if (lost === 'after') throw Error('ack-lost');};
  const options = {plan, bundles, store, run, verifyGroup, authorize: async () => {}, clock: () => now,
    verifyAll: async () => {await verifyGroup(bundles.map(row => row.name));return {ready: true};}};
  return {options, calls, state: () => structuredClone(state), lose: at => lost = at, committed, writes: () => writes, rejectProof: () => rejectProof = true};
}
test('distinct worker sources have separate durable acknowledgements; completed calls are not sent twice', async () => {
  const f = fixture();assert.equal((await stageRegistrationGuardWorkers(f.options)).ready, true);assert.equal(f.calls.length, 2);
  assert.equal(f.state().receipts.length, 2);await stageRegistrationGuardWorkers(f.options);assert.equal(f.calls.length, 2);
});
test('byte-identical worker bundles deploy together with a single bounded receipt', async () => {
  const f = fixture(true);await stageRegistrationGuardWorkers(f.options);assert.equal(f.calls.length, 1);assert.equal(f.calls[0].length, 2);
  assert.equal(f.state().receipts.length, 1);
});
test('lost committed worker acknowledgement is read-reconciled, then the independent remaining worker may proceed', async () => {
  const f = fixture();f.lose('after');await assert.rejects(stageRegistrationGuardWorkers(f.options), /ack-lost/);
  assert.ok(f.state().pending);f.lose(null);await stageRegistrationGuardWorkers(f.options);
  assert.equal(f.calls.length, 2);assert.equal(f.state().receipts[0].reconciled, true);
});
test('an uncertain uncommitted worker is never resent; only its later visible poststate permits continuation', async () => {
  const f = fixture();f.lose('before');await assert.rejects(stageRegistrationGuardWorkers(f.options), /ack-lost/);f.lose(null);
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.calls.length, 1);
  f.committed.add(f.options.bundles[0].name);await stageRegistrationGuardWorkers(f.options);assert.equal(f.calls.length, 2);
});
test('authorization, expiry and artifact drift stop new worker sends', async () => {
  const f = fixture();await assert.rejects(stageRegistrationGuardWorkers({...f.options, authorize: async () => {throw Error('denied');}}), /preflight/);
  await assert.rejects(stageRegistrationGuardWorkers({...f.options, clock: () => f.options.plan.expiresAt}), /expired/);assert.equal(f.calls.length, 0);
  await stageRegistrationGuardWorkers(f.options);f.options.bundles[0].hashes['index.js'] = '9'.repeat(64);
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /artifact-drift/);assert.equal(f.calls.length, 2);
});
test('a completed receipt alone does not bypass fresh source/readiness verification', async () => {
  const f = fixture();await stageRegistrationGuardWorkers(f.options);f.rejectProof();
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.calls.length, 2);
});
test('DEV controller has explicit command-specific switches, no arbitrary project and no implicit live window', async () => {
  assert.equal(parseRegistrationGuardDevArguments(['setup', '--setup=' + 'a'.repeat(64), '--apply']).options.apply, true);
  for (const args of [['setup', '--setup=' + 'a'.repeat(64), '--project=production'], ['begin', '--setup=' + 'a'.repeat(64), '--apply'],
    ['setup', '--setup=' + 'a'.repeat(64), '--apply=false'], ['watch', '--setup=' + 'a'.repeat(64), '--apply', '--apply']]) assert.throws(() => parseRegistrationGuardDevArguments(args));
  await assert.rejects(prepareRegistrationGuardDevWindow({setupDigest: 'a'.repeat(64)}), /client-and-exclusive-administration-required/);
  assert.throws(() => parseRegistrationGuardDevArguments(['complete-setup-readonly', '--setup=' + 'a'.repeat(64), '--source=' + 'b'.repeat(40), '--ci=123', '--apply']));
});

test('a later read-only completion binds the original resource plan without changing its release, nonce or markers', () => {
  const release = {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), operatorDigest: 'c'.repeat(64), ciRun: '123'};
  const plan = makeRegistrationGuardSetupPlan({release, baselineDigest: 'd'.repeat(64)}), original = structuredClone(plan);
  const next = {...release, sourceCommit: 'e'.repeat(40), ciRun: '456'};
  const body = {version: 1, setupDigest: plan.digest, previousReleaseDigest: digest(release), release: next, checkedAt: Date.now()};
  const readyRelease = {...body, digest: digest(body)};
  assert.deepEqual(effectiveRegistrationGuardSetupRelease({plan, readyRelease}), next);assert.deepEqual(plan, original);
  assert.deepEqual(effectiveRegistrationGuardSetupRelease({plan}), release);
  for (const change of [r => r.setupDigest = 'f'.repeat(64), r => r.previousReleaseDigest = 'f'.repeat(64), r => r.checkedAt += 3600000,
    r => r.release.extra = true, r => r.release.sourceCommit = 'foreign']) {
    const r = structuredClone(readyRelease);change(r);const {digest: ignored, ...b} = r;r.digest = digest(b);
    assert.throws(() => effectiveRegistrationGuardSetupRelease({plan, readyRelease: r}), /setup-release-binding/);
  }
});
