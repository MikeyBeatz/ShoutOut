import {before, after, test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {laboratoryPolicy, laboratoryEvent} from './registration_guard_lab.js';
import {registrationGuardRoot, createRegistrationGuard} from './registration_guard.js';
import {installRegistrationGuard, inspectRegistrationInstallation, inspectOptionalRegistrationInstallation, setRegistrationGuardMode,
  sealRegistrationInstallation, registrationGuardMaintenance} from './registration_guard_installation.js';
import {Buffer} from 'node:buffer';
import {registrationDevPolicy, registrationDevTarget} from './registration_guard_profile.js';
import {createRegistrationGuardInstallationPort} from '../tools/registration_guard_cloud.mjs';
import {makeRegistrationGuardTransitionPlan, registrationInstallationProof} from '../tools/registration_guard_transition.mjs';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';let app, db;
before(() => {if (enabled) {app = initializeApp({projectId: 'shoutout-rules-test'}, 'registration-installation');db = getFirestore(app);}});
after(async () => {if (app) {await db.terminate();await deleteApp(app);}});
function fixture(t) {
  const policy = laboratoryPolicy({scopeId: randomUUID()}), root = registrationGuardRoot(policy), now = 1700000000000;
  const proof = {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), planDigest: 'c'.repeat(64)};
  t.after(() => db.recursiveDelete(db.doc(root)));
  return {policy, root, proof, now, options: {db, policy, proof, now}};
}
test('optional cloud preflight distinguishes a fresh scope, proven installation and orphaned state', {skip: !enabled}, async t => {
  const f = fixture(t);assert.equal(await inspectOptionalRegistrationInstallation(f.options), null);
  await installRegistrationGuard(f.options);
  assert.deepEqual(await inspectOptionalRegistrationInstallation(f.options), {proof: f.proof, mode: 'paused', retired: false});
  await sealRegistrationInstallation(f.options);
  assert.equal((await inspectOptionalRegistrationInstallation(f.options)).retired, true);
  await assert.rejects(inspectOptionalRegistrationInstallation({...f.options, proof: {...f.proof, artifactDigest: 'f'.repeat(64)}}), /drift/);
  const orphan = fixture(t);await db.doc(orphan.root + '/ips/old').set({legacy: true});
  await assert.rejects(inspectOptionalRegistrationInstallation(orphan.options), /drift/);
  assert(!(await db.doc(orphan.root).get()).exists);
});
test('follow-up inspection proves an untouched zero counter and no IP/receipt without resetting an older quota', {skip: !enabled}, async t => {
  const f = fixture(t);await installRegistrationGuard(f.options);await sealRegistrationInstallation(f.options);
  const args = {...f.options, requireUnused: true};
  assert.equal((await inspectOptionalRegistrationInstallation(args)).unused, true);
  const ref = db.doc(f.root + '/counters/global'), original = await ref.get();
  await ref.update({count: 1});const used = await ref.get();
  await assert.rejects(inspectOptionalRegistrationInstallation({...args, now: f.now + 3600000}), /registration-install-used/);
  assert(used.updateTime.isEqual((await ref.get()).updateTime));
  await ref.set(original.data());
  for (const collection of ['ips', 'receipts']) {
    const child = db.doc(f.root + '/' + collection + '/synthetic');await child.set({synthetic: true});
    const saved = await child.get();await assert.rejects(inspectOptionalRegistrationInstallation(args), /registration-install-used/);
    assert(saved.updateTime.isEqual((await child.get()).updateTime));await child.delete();
  }
  await assert.rejects(inspectOptionalRegistrationInstallation({...args, requireUnused: 'true'}), /unused-option/);
});
test('real cloud installation port uses emulator transactions and reconciles a committed lost ACK without resetting counters', {skip: !enabled}, async t => {
  const devApp = initializeApp({projectId: registrationDevTarget.projectId}, 'registration-cloud-port'), devDb = getFirestore(devApp);
  const f = fixture(t), policy = registrationDevPolicy({scopeId: 'dev-' + randomUUID().replaceAll('-', ''), keyFingerprint: 'e'.repeat(64)});
  const plan = makeRegistrationGuardTransitionPlan({snapshot: {projectId: registrationDevTarget.projectId, number: registrationDevTarget.number,
    observedAt: f.now, emailMode: 'OFF', appCheckMode: 'OFF', protectedDigest: 'f'.repeat(64), providers: ['password'], hook: null, endpoint: null, installation: null},
  release: {sourceCommit: f.proof.sourceCommit, artifactDigest: f.proof.artifactDigest, operatorDigest: 'e'.repeat(64),
    ci: {headSha: f.proof.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: '123'}},
  scopeId: policy.scopeId, keyFingerprint: policy.keyFingerprint, now: f.now, exclusiveAdministration: true});
  t.after(async () => {await devDb.recursiveDelete(devDb.doc(registrationGuardRoot(policy)));await devDb.terminate();await deleteApp(devApp);});
  let once = true, writes = 0;
  const wrapped = new Proxy(devDb, {get(target, prop) {
    if (prop === 'runTransaction') return async (...args) => {const result = await devDb.runTransaction(...args);if (once) {once = false;throw Error('lost-ack');}return result;};
    const value = target[prop];return typeof value === 'function' ? value.bind(target) : value;
  }});
  const port = createRegistrationGuardInstallationPort({db: wrapped, apply: true, authorize: async () => writes++, clock: () => f.now});
  // The initial read must not consume the simulated post-commit loss.
  const fresh = createRegistrationGuardInstallationPort({db: devDb, clock: () => f.now});assert.equal(await fresh.inspect(plan), null);
  await assert.rejects(port.mutate('install', plan), /lost-ack/);
  assert.deepEqual(await port.inspect(plan), {proof: registrationInstallationProof(plan), mode: 'paused', retired: false});
  await port.mutate('arm', plan);await port.mutate('pause', plan);await port.mutate('seal', plan);
  assert.equal((await port.inspect(plan)).retired, true);assert.equal(writes, 4);
});
test('installation is one atomic paused scope, concurrent replay never resets admitted counters', {skip: !enabled}, async t => {
  const f = fixture(t), results = await Promise.all([installRegistrationGuard(f.options), installRegistrationGuard(f.options)]);
  assert.equal(results.filter(r => !r.replay).length, 1);
  assert.deepEqual(await inspectRegistrationInstallation(f.options), {ready: true, mode: 'paused', retired: false});
  const guard = createRegistrationGuard({db, policy: f.policy, secret: Buffer.alloc(32, 7), clock: () => f.now});
  await assert.rejects(guard.reserve(laboratoryEvent()), error => error.reason === 'paused');
  await setRegistrationGuardMode({...f.options, expected: 'paused', mode: 'enforce'});
  await guard.reserve(laboratoryEvent());const before = await db.doc(f.root + '/counters/global').get();
  assert.equal((await installRegistrationGuard(f.options)).replay, true);
  assert(before.updateTime.isEqual((await db.doc(f.root + '/counters/global').get()).updateTime));
  await assert.rejects(setRegistrationGuardMode({...f.options, expected: 'paused', mode: 'enforce'}), /mode-conflict/);
});
test('changed proof, partial state and orphaned receipts cannot be adopted or overwritten', {skip: !enabled}, async t => {
  const f = fixture(t);await installRegistrationGuard(f.options);
  await assert.rejects(installRegistrationGuard({...f.options, proof: {...f.proof, sourceCommit: 'd'.repeat(40)}}), /install-drift/);
  await db.doc(f.root + '/counters/global').delete();
  await assert.rejects(installRegistrationGuard(f.options), /install-drift/);
  assert(!(await db.doc(f.root + '/counters/global').get()).exists);
  const orphan = fixture(t);await db.doc(orphan.root + '/receipts/old').set({legacy: true});
  await assert.rejects(installRegistrationGuard(orphan.options), /scope-not-fresh/);
  assert(!(await db.doc(orphan.root).get()).exists);
  for (const path of ['/control/old', '/counters/old', '/ips/old']) {
    const f = fixture(t);await db.doc(f.root + path).set({legacy: true});
    await assert.rejects(installRegistrationGuard(f.options), /scope-not-fresh/);
    assert(!(await db.doc(f.root).get()).exists);
  }
});
test('sealed rollback is durable across restart and racing attempts to arm the same scope', {skip: !enabled}, async t => {
  const f = fixture(t);await installRegistrationGuard(f.options);await sealRegistrationInstallation(f.options);
  const before = await db.doc(f.root).get();await sealRegistrationInstallation({...f.options, now: f.now + 10});
  assert(before.updateTime.isEqual((await db.doc(f.root).get()).updateTime));
  const results = await Promise.allSettled([installRegistrationGuard(f.options),
    setRegistrationGuardMode({...f.options, expected: 'paused', mode: 'enforce'})]);
  assert(results.every(r => r.status === 'rejected' && /retired/.test(r.reason.message)));
  assert.deepEqual(await inspectRegistrationInstallation(f.options), {ready: true, mode: 'paused', retired: true});
});
test('bounded maintenance survives lost installation ACK, expiry and restart without removing manifest', {skip: !enabled}, async t => {
  const f = fixture(t);let once = true;
  const wrapped = new Proxy(db, {get(target, prop) {if (prop === 'runTransaction') return async (...args) => {
    const result = await db.runTransaction(...args);if (once) {once = false;throw Error('lost-ack');}return result;
  };const value = target[prop];return typeof value === 'function' ? value.bind(target) : value;}});
  await assert.rejects(installRegistrationGuard({...f.options, db: wrapped}), /lost-ack/);
  assert.equal((await installRegistrationGuard(f.options)).replay, true);
  await setRegistrationGuardMode({...f.options, expected: 'paused', mode: 'enforce'});
  const guard = createRegistrationGuard({db, policy: f.policy, secret: Buffer.alloc(32, 7), clock: () => f.now});
  await guard.reserve(laboratoryEvent());await setRegistrationGuardMode({...f.options, expected: 'enforce', mode: 'paused'});
  await sealRegistrationInstallation(f.options);
  const args = {...f.options, enabled: true, now: f.now + 180001, collection: 'receipts', limit: 1};
  assert.equal((await registrationGuardMaintenance(args)).removed, 1);
  assert.equal((await registrationGuardMaintenance(args)).removed, 0);
  assert((await db.doc(f.root).get()).exists);assert((await db.doc(f.root + '/counters/global').get()).exists);
  await assert.rejects(registrationGuardMaintenance({...args, limit: 51}), error => error.reason === 'cleanup');
});
