import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeRegistrationGuardTransitionPlan, validateRegistrationGuardTransitionPlan, registrationTransitionDigest,
  registrationInstallationProof, registrationSnapshotDigest, assertRegistrationGuardPreparedSnapshot,
  stepRegistrationGuardTransition, stopRegistrationGuardTransition, runRegistrationGuardTransition} from './registration_guard_transition.mjs';

const hex = n => String(n).repeat(64), clone = value => structuredClone(value);
function fixture() {
  let now = 1700000000000, journal = null, lost, before, saves = 0;
  const snapshot = {projectId: 'shoutout-dev-46c81', number: '696035472864', observedAt: now,
    emailMode: 'OFF', appCheckMode: 'OFF', protectedDigest: hex(1), providers: ['google.com', 'password'],
    hook: null, endpoint: null, installation: null};
  const release = {sourceCommit: 'a'.repeat(40), artifactDigest: hex(2), operatorDigest: hex(3),
    ci: {headSha: 'a'.repeat(40), status: 'completed', conclusion: 'success', full: true, runId: '12345'}};
  const plan = makeRegistrationGuardTransitionPlan({snapshot, release, scopeId: 'dev-' + 'b'.repeat(32), keyFingerprint: hex(4), now});
  const writes = [];
  const store = {load: async () => clone(journal), save: async value => {saves++;if (before) await before(value);journal = clone(value);}};
  const endpoint = () => ({uri: plan.endpointUri, artifactDigest: release.artifactDigest,
    keyFingerprint: plan.policy.keyFingerprint, resources: clone(plan.resources), transport: 'https-with-sdk-blocking-verifier'});
  const apply = command => {
    switch (command) {
      case 'install': snapshot.installation = {proof: registrationInstallationProof(plan), mode: 'paused', retired: false};break;
      case 'stage': snapshot.endpoint = endpoint();break;
      case 'arm': snapshot.installation.mode = 'enforce';break;
      case 'attach': snapshot.hook = plan.endpointUri;break;
      case 'pause': snapshot.installation.mode = 'paused';break;
      case 'detach': snapshot.hook = null;break;
      case 'seal': snapshot.installation.retired = true;break;
      case 'remove-endpoint': snapshot.endpoint = null;break;
    }
  };
  const adapter = {inspect: async () => ({...clone(snapshot), observedAt: now}), mutate: async (command, _, precondition) => {
    assert.equal(precondition.expectedDigest, registrationSnapshotDigest(snapshot), 'write must compare its current revision');
    assert.equal(journal?.pending?.command, command, 'checkpoint must precede mutation');writes.push(command);
    if (lost?.before === command) throw Error('unconfirmed-before-commit');
    apply(command);
    if (lost?.after === command) throw Error('unconfirmed-after-commit');
  }};
  const step = command => stepRegistrationGuardTransition({plan, store, adapter, command, clock: () => now});
  return {plan, snapshot, store, adapter, step, writes, apply, endpoint, release, journal: () => clone(journal),
    clock: () => now, advance: n => now += n, fail: value => lost = value, beforeSave: fn => before = fn, saves: () => saves};
}
async function active(f) {for (const command of ['install', 'stage', 'arm', 'attach']) await f.step(command);}

test('failed worker preparation leaves the guard unsent and Auth withdrawal available', async () => {
  const f = fixture();await f.step('install');
  f.adapter.prepare = async () => {assert.equal(f.journal().pending, null);throw Error('worker-unconfirmed');};
  await assert.rejects(f.step('stage'), /worker-unconfirmed/);
  assert.equal(f.journal().pending, null);assert.deepEqual(f.writes, ['install']);
  assert.equal((await f.step('detach')).unchanged, true);
  delete f.adapter.prepare;await f.step('stage');assert.ok(f.snapshot.endpoint);
});

test('expired worker preparation cannot send the subsequent guard deployment', async () => {
  const f = fixture();await f.step('install');f.adapter.prepare = async () => f.advance(1800000);
  await assert.rejects(f.step('stage'), /expired-before-mutation/);
  assert.equal(f.journal().pending, null);assert.equal(f.journal().stopped, true);assert.deepEqual(f.writes, ['install']);
});

test('candidate binds exact DEV, complete CI, policy, source, artifact and fresh provider inventory', () => {
  const f = fixture();assert.equal(validateRegistrationGuardTransitionPlan(f.plan).digest, f.plan.digest);
  for (const change of [p => p.target.projectId = 'production', p => p.release.ci.full = false,
    p => p.release.ci.headSha = 'c'.repeat(40), p => p.policy.ip.limit++, p => p.resources.maxInstances++,
    p => p.endpointUri = 'https://other.invalid', p => p.baseline.providers.push('apple.com'), p => p.expiresAt++]) {
    const plan = clone(f.plan);change(plan);const {digest: _, ...body} = plan;plan.digest = registrationTransitionDigest(body);
    assert.throws(() => validateRegistrationGuardTransitionPlan(plan));
  }
  for (const change of [s => s.hook = 'foreign', s => s.observedAt -= 60001, s => s.providers.push('apple.com'),
    s => s.providers = ['password', 'password'], s => s.appCheckMode = 'ENFORCED']) {
    const snapshot = clone(f.snapshot);change(snapshot);
    assert.throws(() => makeRegistrationGuardTransitionPlan({snapshot, release: f.release, scopeId: f.plan.policy.scopeId,
      keyFingerprint: f.plan.policy.keyFingerprint, now: f.clock()}));
  }
});
test('client readiness accepts only the own paused staged endpoint inside the original unchanged window', () => {
  for (const exclusiveAdministration of [false, true]) {
    const f = fixture(), plan = makeRegistrationGuardTransitionPlan({snapshot: f.snapshot, release: f.release,
      scopeId: f.plan.policy.scopeId, keyFingerprint: f.plan.policy.keyFingerprint, now: f.clock(), exclusiveAdministration});
    const snapshot = {...clone(f.snapshot), endpoint: {...f.endpoint(), ...(exclusiveAdministration ? {policy: plan.policy} : {})},
      installation: {proof: registrationInstallationProof(plan), mode: 'paused', retired: false}};
    const originalPlan = JSON.stringify(plan), originalSnapshot = JSON.stringify(snapshot);
    assert.equal(assertRegistrationGuardPreparedSnapshot(snapshot, plan, f.clock()), true);
    const lastInstant = plan.expiresAt - 1;
    assert.equal(assertRegistrationGuardPreparedSnapshot({...clone(snapshot), observedAt: lastInstant}, plan, lastInstant), true);
    assert.throws(() => assertRegistrationGuardPreparedSnapshot({...clone(snapshot), observedAt: plan.expiresAt}, plan, plan.expiresAt), /prepared-state-required/);
    for (const invalidNow of [plan.createdAt - 1, NaN, Infinity, plan.createdAt + 0.5, String(plan.createdAt)]) {
      assert.throws(() => assertRegistrationGuardPreparedSnapshot({...clone(snapshot), observedAt: invalidNow}, plan, invalidNow), /prepared-state-required/);
    }
    assert.equal(JSON.stringify(plan), originalPlan);assert.equal(JSON.stringify(snapshot), originalSnapshot);
  }
});
test('prepared client acknowledgement refuses active, retired, missing, foreign, stale or drifted resources', () => {
  const f = fixture(), plan = makeRegistrationGuardTransitionPlan({snapshot: f.snapshot, release: f.release,
    scopeId: f.plan.policy.scopeId, keyFingerprint: f.plan.policy.keyFingerprint, now: f.clock(), exclusiveAdministration: true});
  const prepared = {...clone(f.snapshot), endpoint: {...f.endpoint(), policy: plan.policy},
    installation: {proof: registrationInstallationProof(plan), mode: 'paused', retired: false}};
  const changes = [s => s.hook = plan.endpointUri, s => s.hook = 'https://foreign.invalid', s => s.endpoint = null,
    s => s.endpoint.uri = 'https://foreign.invalid', s => s.endpoint.artifactDigest = hex(5), s => s.endpoint.keyFingerprint = hex(5),
    s => s.endpoint.resources.maxInstances++, s => s.endpoint.policy = {...s.endpoint.policy, scopeId: 'dev-' + 'e'.repeat(32)},
    s => s.installation = null, s => s.installation.mode = 'enforce', s => s.installation.retired = true,
    s => s.installation.proof.planDigest = hex(5), s => s.installation.proof.sourceCommit = 'e'.repeat(40),
    s => s.projectId = 'shoutout-production-a1b34', s => s.number = '123456789', s => s.emailMode = 'ENFORCE',
    s => s.appCheckMode = 'ENFORCED', s => s.protectedDigest = hex(5), s => s.providers = ['password'],
    s => s.observedAt -= 60001, s => s.observedAt++];
  for (const change of changes) {
    const snapshot = clone(prepared);change(snapshot);
    assert.throws(() => assertRegistrationGuardPreparedSnapshot(snapshot, plan, f.clock()));
  }
});
test('installation, staging, attach, pause and sealed rollback preserve their complete journal', async () => {
  const f = fixture();await assert.rejects(f.step('attach'), /attach-order/);assert.equal(f.writes.length, 0);
  await active(f);await f.step('pause');await f.step('detach');await f.step('seal');await f.step('remove-endpoint');
  assert.equal(f.snapshot.installation.retired, true);assert.equal(f.snapshot.installation.mode, 'paused');
  assert.equal(f.snapshot.hook, null);assert.equal(f.snapshot.endpoint, null);assert.equal(f.journal().closed, true);
  assert.equal(f.journal().receipts.length, 8);await assert.rejects(f.step('arm'), /closed|retired/);
});
for (const command of ['install', 'stage', 'arm', 'attach', 'pause', 'detach', 'seal', 'remove-endpoint']) {
  test(`lost acknowledgement of ${command} is reconciled without a second mutation`, async () => {
    const f = fixture(), sequence = ['install', 'stage', 'arm', 'attach', 'pause', 'detach', 'seal', 'remove-endpoint'];
    for (const preceding of sequence.slice(0, sequence.indexOf(command))) await f.step(preceding);
    f.fail({after: command});await assert.rejects(f.step(command), /unconfirmed-after/);
    assert.equal(f.journal().pending.command, command);const count = f.writes.length;
    f.fail(null);assert.equal((await f.step(command)).reconciled, true);assert.equal(f.writes.length, count);
    assert.equal(f.journal().pending, null);
  });
}
test('an uncertain uncommitted attach cannot be replayed or declared detached while it may arrive late', async () => {
  const f = fixture();for (const c of ['install', 'stage', 'arm']) await f.step(c);
  f.fail({before: 'attach'});await assert.rejects(f.step('attach'), /unconfirmed-before/);f.fail(null);
  await assert.rejects(f.step('attach'), /uncertain-operation/);await assert.rejects(f.step('detach'), /unsettled/);
  assert.equal(f.writes.filter(c => c === 'attach').length, 1);
  f.apply('attach');await f.step('detach');assert.equal(f.snapshot.hook, null);assert.equal(f.journal().stopped, true);
  await f.step('pause');await f.step('seal');await assert.rejects(f.step('attach'), /stopped/);
});
test('STOP and expiry allow owned detachment, pause and sealing, but never a new activation', async () => {
  for (const expired of [false, true]) {
    const f = fixture();await active(f);
    if (expired) f.advance(1800000);else await stopRegistrationGuardTransition({plan: f.plan, store: f.store});
    await assert.rejects(f.step('attach'), /stopped/);await assert.rejects(f.step('pause'), /detach-before-pause/);
    await f.step('detach');await f.step('pause');await f.step('seal');await f.step('remove-endpoint');
    assert.equal(f.snapshot.installation.retired, true);
  }
});
test('protected state drift refuses activation; owned emergency detachment preserves other settings', async () => {
  const f = fixture();await active(f);f.snapshot.protectedDigest = hex(5);f.snapshot.providers.push('phone');
  f.snapshot.appCheckMode = 'ENFORCED';await assert.rejects(f.step('attach'), /inventory|drift/);
  await f.step('detach');assert.equal(f.snapshot.appCheckMode, 'ENFORCED');assert(f.snapshot.providers.includes('phone'));
  f.snapshot.hook = 'https://foreign.invalid';await assert.rejects(f.step('detach'), /foreign-hook/);
});
test('endpoint or key substitution and a corrupted installation cannot be attached', async () => {
  for (const change of [s => s.endpoint.keyFingerprint = hex(5), s => s.endpoint.resources.maxInstances = 2,
    s => s.installation.proof.planDigest = hex(5), s => s.installation.retired = true]) {
    const f = fixture();for (const c of ['install', 'stage', 'arm']) await f.step(c);change(f.snapshot);
    await assert.rejects(f.step('attach'));assert.equal(f.snapshot.hook, null);
  }
});
test('a failed durable checkpoint never starts its mutation', async () => {
  const f = fixture();f.beforeSave(() => {throw Error('disk-failed');});await assert.rejects(f.step('install'), /disk-failed/);
  assert.equal(f.writes.length, 0);
});
test('staging cannot silently attach Auth, and owned recovery detaches the unexpected hook', async () => {
  const f = fixture();await f.step('install');
  const adapter = {inspect: f.adapter.inspect, mutate: async () => {f.apply('stage');f.apply('attach');}};
  await assert.rejects(stepRegistrationGuardTransition({plan: f.plan, store: f.store, adapter, command: 'stage', clock: f.clock}), /unconfirmed-poststate/);
  assert.equal(f.journal().pending.command, 'stage');await f.step('detach');
  assert.equal(f.snapshot.hook, null);assert.equal(f.journal().stopped, true);
});
test('a late attach cannot be acknowledged as an in-window success, and remains recoverable', async () => {
  const f = fixture();for (const c of ['install', 'stage', 'arm']) await f.step(c);
  const adapter = {inspect: f.adapter.inspect, mutate: async () => {f.apply('attach');f.advance(1800000);}};
  await assert.rejects(stepRegistrationGuardTransition({plan: f.plan, store: f.store, adapter, command: 'attach', clock: f.clock}), /expired-after-mutation/);
  await f.step('detach');await f.step('pause');await f.step('seal');assert.equal(f.snapshot.hook, null);
});
test('a concurrent foreign hook after the durable checkpoint is not overwritten', async () => {
  const f = fixture();for (const c of ['install', 'stage', 'arm']) await f.step(c);
  f.beforeSave(value => {if (value.pending?.command === 'attach') f.snapshot.hook = 'https://foreign.invalid';});
  await assert.rejects(f.step('attach'), /current revision/);
  assert.equal(f.snapshot.hook, 'https://foreign.invalid');assert.equal(f.writes.includes('attach'), false);
});
test('STOP during an in-flight write survives its late completion and only permits recovery', async () => {
  const f = fixture();for (const c of ['install', 'stage', 'arm']) await f.step(c);
  const adapter = {inspect: f.adapter.inspect, mutate: async () => {
    await stopRegistrationGuardTransition({plan: f.plan, store: f.store});f.apply('attach');
  }};
  await assert.rejects(stepRegistrationGuardTransition({plan: f.plan, store: f.store, adapter, command: 'attach', clock: f.clock}), /stopped-after-mutation/);
  assert.equal(f.journal().stopped, true);assert.equal(f.journal().pending.command, 'attach');
  await f.step('detach');await f.step('pause');await f.step('seal');assert.equal(f.journal().stopped, true);
});
test('ordinary asynchronous inspection latency uses the completion clock, not the pre-request clock', async () => {
  const f = fixture();
  const adapter = {inspect: async () => {f.advance(25);return f.adapter.inspect();}, mutate: f.adapter.mutate};
  for (const command of ['install', 'stage', 'arm', 'attach']) {
    await stepRegistrationGuardTransition({plan: f.plan, store: f.store, adapter, command, clock: f.clock});
  }
  assert.equal(f.snapshot.hook, f.plan.endpointUri);assert.equal(f.journal().pending, null);
});
test('once observed, expiry is durable and clock rollback cannot reopen activation', async () => {
  const f = fixture();await f.step('install');f.advance(1800000);
  await assert.rejects(f.step('stage'), /stopped/);assert.equal(f.journal().stopped, true);
  f.advance(-1799999);await assert.rejects(f.step('stage'), /stopped/);assert.equal(f.snapshot.endpoint, null);
});
test('expiry while persisting a checkpoint cancels the unsent mutation and permits safe cleanup', async () => {
  const f = fixture();for (const c of ['install', 'stage', 'arm']) await f.step(c);
  f.beforeSave(value => {if (value.pending?.command === 'attach') f.advance(1800000);});
  await assert.rejects(f.step('attach'), /expired-before-mutation/);f.beforeSave(null);
  assert.equal(f.writes.includes('attach'), false);assert.equal(f.journal().pending, null);
  assert.equal(f.journal().receipts.at(-1).cancelledBeforeSend, true);
  await f.step('detach');await f.step('pause');await f.step('seal');
});
test('the real journal excludes concurrent operators and reopening reconciles its pending result', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'registration-transition-'));t.after(() => rmSync(dir, {recursive: true, force: true}));
  const f = fixture(), file = join(dir, 'transition.json');let release, entered;
  const waiting = new Promise(r => entered = r), gate = new Promise(r => release = r);
  const adapter = {inspect: f.adapter.inspect, mutate: async () => {entered();await gate;f.apply('install');throw Error('lost-ack');}};
  const run = adapter => runRegistrationGuardTransition({plan: f.plan, file, allowedRoot: dir, adapter, command: 'install', clock: f.clock});
  const result = run(adapter).then(() => null, error => error);await waiting;
  await assert.rejects(run(adapter), /already-locked/);release();assert.match((await result).message, /lost-ack/);
  assert.equal((await run({inspect: f.adapter.inspect, mutate: async () => assert.fail('must reconcile')})).reconciled, true);
});
