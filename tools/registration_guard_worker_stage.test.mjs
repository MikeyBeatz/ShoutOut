import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
import {stageRegistrationGuardWorkers} from './registration_guard_worker_stage.mjs';
import {parseRegistrationGuardDevArguments, prepareRegistrationGuardDevWindow, effectiveRegistrationGuardSetupRelease, registrationGuardDevFailureReason} from './registration_guard_dev.mjs';
import {makeRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';
import {createRegistrationCliObserver, runRegistrationGuardWorkerCli} from './registration_guard_cli.mjs';
import {mkdtempSync, rmSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {EventEmitter} from 'node:events';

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

function cliFixture(t, script = '') {
  const f = fixture(true), directory = mkdtempSync(join(tmpdir(), 'registration-cli-'));
  t.after(() => {assert.equal(dirname(directory), resolve(tmpdir()));assert(directory.startsWith(join(tmpdir(), 'registration-cli-')));rmSync(directory, {recursive: true, force: true});});
  const file = join(directory, f.options.plan.policy.scopeId + '-worker-diagnostics.json');
  f.options.observe = createRegistrationCliObserver({directory, plan: f.options.plan, clock: () => f.options.plan.createdAt + 1});
  let executions = 0;
  const run = (group, {observe}, extra = {}) => {
    executions++;
    return runRegistrationGuardWorkerCli({file: process.execPath, args: ['-e', script], cwd: directory,
      expiresAt: f.options.plan.expiresAt, clock: f.options.clock, authorize: async () => {assert.deepEqual(f.state().pending.names, group.names);}, observe, ...extra});
  };
  f.options.run = run;
  return {...f, directory, file, run, events: () => JSON.parse(readFileSync(file, 'utf8')).events, executions: () => executions};
}
test('real local CLI exit zero without a new revision stays pending; restart only checks metadata and never resends', async t => {
  const f = cliFixture(t, 'console.log("Deploy complete!")');
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);
  assert.equal(f.executions(), 1);const pending = f.state().pending;
  const events = f.events();assert.deepEqual(events.map(e => e.phase), ['pending-written', 'cli-start-requested', 'cli-spawned', 'cli-exited', 'poststate-rejected']);
  assert.equal(events[3].exitCode, 0);assert.equal(events[3].started, true);assert.deepEqual(events[3].stdout.codes, ['deploy-complete']);
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);
  assert.equal(f.executions(), 1);assert.deepEqual(f.state().pending, pending);assert.equal(f.events().at(-1).phase, 'reconcile-rejected');
  f.options.bundles.forEach(b => f.committed.add(b.name));await stageRegistrationGuardWorkers(f.options);
  assert.equal(f.executions(), 1);assert.equal(f.state().receipts[0].reconciled, true);
});
test('real local CLI failure retains exit status and classified output without raw secrets, emails, URLs or arguments', async t => {
  const sensitive = 'synthetic-private-output@example.test Bearer eyJsynthetic.token.signature password=shortsecret https://example.test/?token=private';
  const f = cliFixture(t, `console.log(${JSON.stringify(sensitive)});console.error("Firebase login required");process.exit(17)`);
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /registration-cli-failed/);
  const failed = f.events().find(e => e.phase === 'cli-failed');assert.equal(failed.exitCode, 17);assert.equal(failed.started, true);
  assert.deepEqual(failed.stderr.codes, ['firebase-auth-required']);assert.equal(failed.stdout.bytes, Buffer.byteLength(sensitive + '\n'));
  assert.equal(failed.stdout.digest.length, 64);
  const saved = readFileSync(f.file, 'utf8');for (const value of ['eyJsynthetic', 'shortsecret', 'example.test', 'private-output', 'Firebase login required']) assert(!saved.includes(value));
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.executions(), 1);
});
test('authorization failure after the original checkpoint proves no child started without clearing that checkpoint', async t => {
  const f = cliFixture(t);let spawned = 0;
  f.options.run = (group, context) => f.run(group, context, {authorize: async () => {throw Error('registration-dev-watch-not-ready');}, exec: () => {spawned++;assert.fail('preflight must prevent process creation');}});
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /registration-not-sent-worker-cli-preflight/);
  assert.equal(spawned, 0);assert(f.state().pending);
  assert.deepEqual(f.events().map(e => e.phase), ['pending-written', 'cli-start-requested', 'preflight-rejected', 'run-rejected']);
  assert.equal(f.events()[2].reason, 'registration-dev-watch-not-ready');
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.executions(), 1);
});
test('a window expiring during authorization never spawns a child or increases its deadline', async t => {
  const f = cliFixture(t);let now = f.options.plan.createdAt, spawned = 0;
  f.options.run = (group, context) => f.run(group, context, {clock: () => now, authorize: async () => {now = f.options.plan.expiresAt;}, exec: () => {spawned++;assert.fail();}});
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /registration-not-sent-worker-cli-expired/);
  assert.equal(spawned, 0);assert(f.state().pending);assert.equal(f.events()[2].reason, 'registration-worker-stage-expired');
});
test('missing executable is recorded as not started and remains uncertain for the existing worker journal', async t => {
  const f = cliFixture(t);
  f.options.run = (group, context) => f.run(group, context, {file: join(f.directory, 'not-an-executable'), args: []});
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /registration-cli-failed/);
  const failed = f.events().find(e => e.phase === 'cli-failed');assert.equal(failed.started, false);assert.equal(failed.systemCode, 'ENOENT');
  assert.equal(failed.exitCode, null);assert(f.state().pending);
});
test('a timed-out real local child leaves a bounded failure and no automatic deployment retry', async t => {
  const f = cliFixture(t, 'setInterval(()=>{},1000)');
  f.options.run = (group, context) => f.run(group, context, {expiresAt: Date.now() + 200, clock: Date.now});
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /registration-cli-failed/);
  const failed = f.events().find(e => e.phase === 'cli-failed');assert.equal(failed.started, true);assert.equal(failed.signal, 'SIGTERM');
  assert(f.state().pending);await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.executions(), 1);
});
test('local evidence failure before invocation prevents a new process and preserves the existing checkpoint', async t => {
  const f = cliFixture(t);f.options.observe = async () => {throw Error('synthetic-disk-failure');};
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /synthetic-disk-failure/);
  assert.equal(f.executions(), 0);assert(f.state().pending);
});
test('worker diagnostics reject raw output, unknown fields, foreign bindings and forged process success', async t => {
  const f = cliFixture(t), binding = {names: [f.options.bundles[0].name], bundleDigest: digest(f.options.bundles[0].hashes)};
  for (const extra of [{raw: 'private'}, {stderr: {text: 'private'}}, {names: ['foreign-user@example.test']}, {bundleDigest: 'foreign'},
    {reason: 'private'}, {phase: 'cli-spawned'}, {phase: 'cli-exited', started: false, exitCode: 0}]) {
    await assert.rejects(f.options.observe({phase: 'pending-written', ...binding, ...extra}), /registration-cli-diagnostic/);
  }
  await f.options.observe({phase: 'pending-written', ...binding});assert.equal(f.events().length, 1);
  const original = readFileSync(f.file, 'utf8');const state = JSON.parse(original);state.planDigest = '9'.repeat(64);writeFileSync(f.file, JSON.stringify(state));
  await assert.rejects(f.options.observe({phase: 'pending-written', ...binding}), /diagnostic-journal/);
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).planDigest, '9'.repeat(64));
});
test('a failed shared maintenance proof stays distinct from per-group deployment acknowledgement', async () => {
  const f = fixture(true), events = [];f.options.observe = async e => events.push(e);
  f.options.verifyAll = async () => {throw Error('registration-workers-maintenance-tick-pending');};
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /maintenance-tick-pending/);
  assert.equal(f.state().receipts.length, 1);assert.equal(f.state().pending, null);assert.equal(f.calls.length, 1);
  assert.equal(events.at(-1).phase, 'all-proof-rejected');assert.equal(events.at(-1).reason, 'registration-workers-maintenance-tick-pending');
});
test('CLI reporter preserves bounded worker/preflight codes but never prints arbitrary exception text', () => {
  for (const message of ['registration-workers-worker-environment', 'registration-cli-failed', 'registration-not-sent-worker-cli-preflight']) assert.equal(registrationGuardDevFailureReason(Error(message)), message);
  for (const error of [Error('Bearer synthetic-token'), Error('registration-cli-failed https://example.test/?token=private'), null, {}]) assert.equal(registrationGuardDevFailureReason(error), 'registration-dev-unconfirmed');
});
test('a lost acknowledgement after a real successful child is reconciled by metadata without a second process', async t => {
  const f = cliFixture(t, 'console.log("Deploy complete!")');
  f.options.run = async (group, context) => {await f.run(group, context);group.names.forEach(name => f.committed.add(name));throw Error('synthetic-lost-ack');};
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /synthetic-lost-ack/);
  assert(f.state().pending);assert.equal(f.events().find(e => e.phase === 'cli-exited').exitCode, 0);
  await stageRegistrationGuardWorkers(f.options);assert.equal(f.executions(), 1);assert.equal(f.state().receipts[0].reconciled, true);
});
test('evidence failure after spawn stays uncertain even if the child exits zero', async t => {
  const f = cliFixture(t), record = f.options.observe;
  f.options.observe = async event => {if (event.phase === 'cli-spawned') throw Error('synthetic-post-spawn-disk-failure');return record(event);};
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /synthetic-post-spawn-disk-failure/);
  assert(f.state().pending);assert.equal(f.executions(), 1);assert(!f.events().some(e => e.phase === 'cli-exited'));
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.executions(), 1);
});
test('the actual process timeout uses only the window time remaining after preflight', async t => {
  const f = cliFixture(t);let now = f.options.plan.createdAt;
  f.options.run = (group, context) => f.run(group, context, {clock: () => now, authorize: async () => {now = f.options.plan.expiresAt - 1234;},
    exec: (file, args, options, callback) => {
      assert.equal(options.timeout, 1234);assert.equal(options.maxBuffer, 8 * 1024 * 1024);assert.equal(options.windowsHide, true);
      assert.equal(file, process.execPath);assert.deepEqual(args, ['-e', '']);
      const child = new EventEmitter();child.pid = 123;
      setImmediate(() => {child.emit('spawn');callback(null, Buffer.alloc(0), Buffer.alloc(0));});return child;
    }});
  await assert.rejects(stageRegistrationGuardWorkers(f.options), /not-committed/);assert.equal(f.events().find(e => e.phase === 'cli-spawned').pid, 123);
});
test('bounded diagnostic history and clock rejection preserve the original bytes instead of truncating evidence', async t => {
  const f = cliFixture(t), event = {phase: 'pending-written', names: [f.options.bundles[0].name], bundleDigest: digest(f.options.bundles[0].hashes)};
  await f.options.observe(event);
  const state = JSON.parse(readFileSync(f.file, 'utf8'));state.events = Array.from({length: 64}, () => structuredClone(state.events[0]));writeFileSync(f.file, JSON.stringify(state));
  const full = readFileSync(f.file, 'utf8');await assert.rejects(f.options.observe(event), /diagnostic-journal/);assert.equal(readFileSync(f.file, 'utf8'), full);
  state.events = [state.events[0]];state.events[0].at++;writeFileSync(f.file, JSON.stringify(state));
  const future = readFileSync(f.file, 'utf8');await assert.rejects(f.options.observe(event), /diagnostic-clock/);assert.equal(readFileSync(f.file, 'utf8'), future);
});
