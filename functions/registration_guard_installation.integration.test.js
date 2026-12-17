import {before, after, test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {laboratoryPolicy, laboratoryEvent} from './registration_guard_lab.js';
import {registrationGuardRoot, createRegistrationGuard} from './registration_guard.js';
import {installRegistrationGuard, inspectRegistrationInstallation, setRegistrationGuardMode,
  sealRegistrationInstallation, registrationGuardMaintenance} from './registration_guard_installation.js';
import {Buffer} from 'node:buffer';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';let app, db;
before(() => {if (enabled) {app = initializeApp({projectId: 'shoutout-rules-test'}, 'registration-installation');db = getFirestore(app);}});
after(async () => {if (app) {await db.terminate();await deleteApp(app);}});
function fixture(t) {
  const policy = laboratoryPolicy({scopeId: randomUUID()}), root = registrationGuardRoot(policy), now = 1700000000000;
  const proof = {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), planDigest: 'c'.repeat(64)};
  t.after(() => db.recursiveDelete(db.doc(root)));
  return {policy, root, proof, now, options: {db, policy, proof, now}};
}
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
