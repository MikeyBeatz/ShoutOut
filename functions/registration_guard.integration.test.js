import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID, randomBytes, createHash} from 'node:crypto';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getFirestore, Timestamp} from 'firebase-admin/firestore';
import {createRegistrationGuard, registrationGuardPolicy, registrationGuardControl, registrationGuardRoot, registrationGuardInitialGlobal, cleanupRegistrationGuard} from './registration_guard.js';
import {laboratoryPolicy, laboratoryEvent} from './registration_guard_lab.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({projectId: 'shoutout-rules-test'}, 'registration-guard') : null;
const db = app ? getFirestore(app) : null;
after(async () => {if (app) {await db.terminate();await deleteApp(app);}});
async function fixture(t, overrides = {}) {
  let now = 1700000000000;const secret = randomBytes(32), policy = laboratoryPolicy({scopeId: randomUUID(), keyFingerprint: createHash('sha256').update(secret).digest('hex'), ...overrides});
  const root = registrationGuardRoot(policy), batch = db.batch();
  batch.create(db.doc(root + '/control/current'), registrationGuardControl(registrationGuardPolicy(policy)));
  batch.create(db.doc(root + '/counters/global'), registrationGuardInitialGlobal(policy, now));await batch.commit();
  t.after(() => db.recursiveDelete(db.doc(root)));
  const make = source => createRegistrationGuard({db: source ?? db, policy, secret, clock: () => now});
  return {policy, root, make, guard: make(), now: () => now, advance: n => now += n};
}
const reason = r => e => e.reason === r;

test('real Firestore serializes concurrent admissions across providers and fresh process instances', {skip: !enabled}, async t => {
  const f = await fixture(t, {global: {limit: 2, windowMs: 60000}, ip: {limit: 2, windowMs: 60000}});
  const result = await Promise.allSettled([f.guard.reserve(laboratoryEvent('a')), f.make().reserve(laboratoryEvent('b', f.now(), 'google.com')),
    f.make().reserve(laboratoryEvent('c', f.now(), 'google.com', '192.0.2.2'))]);
  assert.equal(result.filter(x => x.status === 'fulfilled').length, 2);
  assert.equal(result.filter(x => x.status === 'rejected' && x.reason.reason === 'throttled').length, 1);
  assert.equal((await db.doc(f.root + '/counters/global').get()).get('count'), 2);
  assert.equal((await db.collection(f.root + '/receipts').get()).size, 2);
});

test('real transaction replay after lost acknowledgement is read-only and one IP limit spans both providers', {skip: !enabled}, async t => {
  const f = await fixture(t);const e = laboratoryEvent('ack');let once = true;
  const wrapped = new Proxy(db, {get(target, prop) {if (prop === 'runTransaction') return async (...args) => {
    const result = await db.runTransaction(...args);if (once) {once = false;throw Error('lost-response');}return result;
  };const v = target[prop];return typeof v === 'function' ? v.bind(target) : v;}});
  await assert.rejects(f.make(wrapped).reserve(e), /lost-response/);
  const before = await db.doc(f.root + '/counters/global').get();assert.equal((await f.make().reserve(e)).replay, true);
  assert(before.updateTime.isEqual((await db.doc(f.root + '/counters/global').get()).updateTime));
  await f.guard.reserve(laboratoryEvent('second', f.now(), 'google.com', '::ffff:192.0.2.1'));
  await assert.rejects(f.guard.reserve(laboratoryEvent('third')), reason('throttled'));
  assert.equal((await db.collection(f.root + '/ips').get()).size, 1);
});

test('real pause before admission control read refuses creation with no partial writes', {skip: !enabled}, async t => {
  const f = await fixture(t);let enter, release, once = true;
  const entered = new Promise(r => enter = r), gate = new Promise(r => release = r);
  // Pause before reading control, avoiding a synthetic deadlock on Firestore's pessimistic read lock.
  const wrapped = new Proxy(db, {get(target, prop) {if (prop === 'runTransaction') return (fn, options) => db.runTransaction(async tx => {
    if (once) {once = false;enter();await gate;}return fn(tx);
  }, options);const v = target[prop];return typeof v === 'function' ? v.bind(target) : v;}});
  const result = f.make(wrapped).reserve(laboratoryEvent()).then(() => null, e => e);
  await entered;
  try {await db.doc(f.root + '/control/current').update({mode: 'paused'});} finally {release();}
  assert.equal((await result).reason, 'paused');assert.equal((await db.collection(f.root + '/receipts').get()).size, 0);
});

test('real cleanup checks refreshed expiry, can restart, and stale events cannot resurrect receipts', {skip: !enabled}, async t => {
  const f = await fixture(t);const e = laboratoryEvent();await f.guard.reserve(e);f.advance(180001);
  const ips = await db.collection(f.root + '/ips').get();let once = true;
  const wrapped = new Proxy(db, {get(target, prop) {if (prop === 'runTransaction') return async (...args) => {
    if (once) {once = false;await ips.docs[0].ref.update({expiresAt: Timestamp.fromMillis(f.now() + 100000)});}return db.runTransaction(...args);
  };const v = target[prop];return typeof v === 'function' ? v.bind(target) : v;}});
  assert.deepEqual(await cleanupRegistrationGuard({db: wrapped, policy: f.policy, now: f.now(), collection: 'ips'}), {scanned: 1, removed: 0});
  assert.equal((await cleanupRegistrationGuard({db, policy: f.policy, now: f.now(), collection: 'receipts'})).removed, 1);
  assert.equal((await cleanupRegistrationGuard({db, policy: f.policy, now: f.now(), collection: 'receipts'})).removed, 0);
  await assert.rejects(f.make().reserve(e), reason('context'));
  assert((await db.doc(f.root + '/control/current').get()).exists);
});

test('real corruption refuses a new event without creating its receipt or changing the other counter', {skip: !enabled}, async t => {
  const f = await fixture(t);await f.guard.reserve(laboratoryEvent());
  await db.doc(f.root + '/counters/global').update({count: 'corrupt'});
  const ips = await db.collection(f.root + '/ips').get(), before = ips.docs[0];
  await assert.rejects(f.guard.reserve(laboratoryEvent('b')), reason('state'));
  assert(before.updateTime.isEqual((await before.ref.get()).updateTime));assert.equal((await db.collection(f.root + '/receipts').get()).size, 1);
});
