import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {readFileSync} from 'node:fs';
import {Timestamp} from 'firebase-admin/firestore';
import {canonicalRegistrationIp, createRegistrationGuard, registrationGuardPolicy, registrationGuardRoot,
  registrationGuardControl, registrationGuardInitialGlobal, cleanupRegistrationGuard} from './registration_guard.js';
import {registrationGuardHost} from './registration_guard_host.js';
import {registrationGuardWireMessage} from './registration_guard_error.js';
import {laboratoryPolicy, laboratoryEvent} from './registration_guard_lab.js';

function memory() {
  const rows = new Map(), stats = {reads: 0, writes: 0}; let tail = Promise.resolve(), loseAck = false, beforeCommit;
  const ref = path => ({path});
  const snapshot = r => ({exists: rows.has(r.path), data: () => rows.get(r.path), ref: r});
  const db = {projectId: 'shoutout-rules-test', doc: ref,
    runTransaction(fn) {
      const task = tail.then(async () => {
        const writes = [];
        const tx = {get: async r => {stats.reads++; return snapshot(r);}, getAll: async (...refs) => {stats.reads += refs.length; return refs.map(snapshot);},
          set: (r, value) => writes.push([r.path, value]), create: (r, value) => {assert(!rows.has(r.path)); writes.push([r.path, value]);}, delete: r => writes.push([r.path])};
        const result = await fn(tx); if (beforeCommit) await beforeCommit();
        for (const [path, value] of writes) {if (value) rows.set(path, value); else rows.delete(path);stats.writes++;}
        if (loseAck) {loseAck = false;throw Error('synthetic-lost-ack');} return result;
      }); tail = task.catch(() => {}); return task;
    },
    collection(path) {return {where: (_, __, until) => ({limit: count => ({get: async () => {
      const docs = [...rows].filter(([p, d]) => p.startsWith(path + '/') && d.expiresAt?.toMillis() <= until.toMillis()).slice(0, count).map(([p]) => snapshot(ref(p)));
      return {docs, size: docs.length};
    }})})};},
  };
  return {db, rows, stats, loseAck: () => loseAck = true, beforeCommit: fn => beforeCommit = fn};
}
function fixture(overrides = {}) {
  const m = memory(), policy = laboratoryPolicy(overrides); let now = 1700000000000;
  const compiled = registrationGuardPolicy(policy), root = registrationGuardRoot(policy);
  m.rows.set(root + '/control/current', registrationGuardControl(compiled));
  m.rows.set(root + '/counters/global', registrationGuardInitialGlobal(policy, now));
  const make = () => createRegistrationGuard({db: m.db, policy, secret: Buffer.alloc(32, 7), clock: () => now});
  return {...m, policy, compiled, root, make, guard: make(), now: () => now, advance: n => now += n};
}
const reason = expected => e => e.reason === expected;

test('existing entries admit only disabled worker maintenance; request hosts stay absent', () => {
  assert.equal(registrationGuardHost({}), null);
  for (const name of ['index.js', 'content.js', 'account_deletion_dev.js', 'read_sync_host.js', 'geography_host.js']) {
    const text = readFileSync(new URL(name, import.meta.url), 'utf8');
    const imports = [...text.matchAll(/from\s+['"](.\/registration_guard[^'"]+)['"]/g)].map(match => match[1]);
    assert.deepEqual(imports, name === 'account_deletion_dev.js' ? ['./registration_guard_maintenance.js'] : []);
  }
  const f = fixture();
  assert.throws(() => registrationGuardHost({enabled: true, db: f.db, policy: f.policy, secret: Buffer.alloc(32), env: {GCLOUD_PROJECT: 'shoutout-dev-46c81'}}), /laboratory-only/);
});

test('laboratory inputs cannot impersonate a DEV policy; no implicit live limits or retention', () => {
  for (const patch of [{projectId: 'shoutout-dev-46c81'}, {purpose: 'active'}, {handlerBudgetMs: 7000}, {receiptRetentionMs: 60000},
    {ipRetentionMs: 0}, {global: {limit: NaN, windowMs: 60000}}, {eventMaxAgeMs: 0}, {extra: true}]) {
    assert.throws(() => registrationGuardPolicy(laboratoryPolicy(patch)), reason('policy'));
  }
  const f = fixture();assert.throws(() => createRegistrationGuard({db: f.db, policy: f.policy, secret: Buffer.alloc(32, 8)}), reason('configuration'));
});

test('equivalent IPv6 forms and mapped IPv4 share an address, distinct addresses stay distinct', () => {
  assert.equal(canonicalRegistrationIp('2001:0DB8:0000:0000:0000:0000:0000:1'), '2001:db8::1');
  assert.equal(canonicalRegistrationIp('::ffff:c000:201'), canonicalRegistrationIp('192.0.2.1'));
  assert.equal(canonicalRegistrationIp('::ffff:192.0.2.1'), '192.0.2.1');
  for (const ip of [' 192.0.2.1', '192.000.2.1', 'fe80::1%eth0', 'x-forwarded-for', '192.0.2.1,192.0.2.2', '', '[::1]']) assert.throws(() => canonicalRegistrationIp(ip), reason('context'));
});

test('password and Google share the IP allowance, including a shared NAT; refusal writes nothing', async () => {
  const f = fixture();await f.guard.reserve(laboratoryEvent('a'));await f.guard.reserve(laboratoryEvent('b', f.now(), 'google.com', '::ffff:192.0.2.1'));
  const before = f.stats.writes;
  await assert.rejects(f.guard.reserve(laboratoryEvent('c')), reason('throttled'));
  assert.equal(f.stats.writes, before);
  assert.equal((await f.guard.reserve(laboratoryEvent('d', f.now(), 'password', '192.0.2.2'))).allowed, true);
});

test('global allowance cannot be evaded by distributing IPs or providers', async () => {
  const f = fixture({global: {limit: 2, windowMs: 60000}});
  await f.guard.reserve(laboratoryEvent('a'));await f.guard.reserve(laboratoryEvent('b', f.now(), 'google.com', '192.0.2.2'));
  await assert.rejects(f.guard.reserve(laboratoryEvent('c', f.now(), 'password', '192.0.2.3')), reason('throttled'));
});

test('concurrent duplicate delivery and restart reuse one receipt, also after a lost commit response', async () => {
  const f = fixture();const e = laboratoryEvent();
  const out = await Promise.all([f.guard.reserve(e), f.guard.reserve(e), f.make().reserve(e)]);
  assert.equal(out.filter(x => !x.replay).length, 1);assert.equal(f.stats.writes, 3);
  f.loseAck();await assert.rejects(f.guard.reserve(laboratoryEvent('b')), /lost-ack/);
  assert.equal((await f.make().reserve(laboratoryEvent('b'))).replay, true);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 2);
});

test('receipt binds provider, UID, event timestamp and verified IP; altered replay never mutates counters', async () => {
  const f = fixture();const e = laboratoryEvent();await f.guard.reserve(e);
  for (const altered of [{...e, data: {uid: 'someone-else'}}, laboratoryEvent('a', f.now(), 'google.com'), {...e, ipAddress: '192.0.2.2'}, laboratoryEvent('a', f.now() - 1)]) {
    await assert.rejects(f.guard.reserve(altered), reason('receipt'));
  }
  assert.equal(f.stats.writes, 3);
});

test('all non-create events and foreign/unproven metadata are rejected before any database reads', async () => {
  const f = fixture();const e = laboratoryEvent();
  for (const patch of [{eventType: e.eventType.replace('beforeCreate', 'beforeSignIn')}, {eventType: e.eventType.replace('password', 'anonymous')},
    {resource: {name: 'projects/live', service: 'identitytoolkit.googleapis.com'}}, {authType: 'ADMIN'}, {data: {uid: 'x', tenantId: 'tenant'}},
    {eventId: '../x'}, {ipAddress: null}, {additionalUserInfo: {providerId: 'google.com'}}, {timestamp: new Date(f.now() + 1001).toISOString()}]) {
    await assert.rejects(f.guard.reserve({...e, ...patch}), reason('context'));
  }
  assert.equal(f.stats.reads, 0);assert.equal(f.stats.writes, 0);
});

test('pause blocks new creation and historical admission, and invalid state fails closed', async () => {
  const f = fixture();const e = laboratoryEvent();await f.guard.reserve(e);
  const path = f.root + '/control/current';f.rows.set(path, {...registrationGuardControl(f.compiled), mode: 'paused'});
  await assert.rejects(f.guard.reserve(e), reason('paused'));
  f.rows.delete(path);await assert.rejects(f.guard.reserve(laboratoryEvent('b')), reason('state'));
  f.rows.set(path, registrationGuardControl(f.compiled));
  f.rows.get(f.root + '/counters/global').count = -1;
  await assert.rejects(f.guard.reserve(laboratoryEvent('b')), reason('state'));
  f.rows.delete(f.root + '/counters/global');
  await assert.rejects(f.make().reserve(laboratoryEvent('b')), reason('state'));
});

test('fixed UTC windows reset only after their boundary; old receipts do not consume the next window', async () => {
  const f = fixture({ip: {limit: 1, windowMs: 60000}});const e = laboratoryEvent();
  await f.guard.reserve(e);await assert.rejects(f.guard.reserve(laboratoryEvent('b')), reason('throttled'));
  f.advance(40000);assert.equal((await f.guard.reserve(e)).replay, true);
  await f.guard.reserve(laboratoryEvent('b', f.now()));assert.equal(f.rows.get(f.root + '/counters/global').count, 1);
  f.advance(-60000);await assert.rejects(f.guard.reserve(laboratoryEvent('c', f.now())), reason('state'));
});

test('expiry cleanup is bounded, preserves controls and cannot revive an old event', async () => {
  const f = fixture();await f.guard.reserve(laboratoryEvent());
  assert.deepEqual(await cleanupRegistrationGuard({db: f.db, policy: f.policy, now: f.now(), collection: 'receipts'}), {scanned: 0, removed: 0});
  f.advance(120001);
  assert.equal((await cleanupRegistrationGuard({db: f.db, policy: f.policy, now: f.now(), collection: 'receipts', limit: 1})).removed, 1);
  await assert.rejects(f.make().reserve(laboratoryEvent()), reason('context'));
  assert(f.rows.has(f.root + '/control/current'));
  await assert.rejects(cleanupRegistrationGuard({db: f.db, policy: f.policy, now: f.now(), collection: 'control'}), reason('cleanup'));
});

test('persisted state contains neither source IP nor user, email, agent, event ID or tokens', async () => {
  const f = fixture(), e = laboratoryEvent('private-event');
  e.data.email = 'private@example.test';e.userAgent = 'private-agent';e.credential = {accessToken: 'private-token'};
  await f.guard.reserve(e);const bytes = JSON.stringify([...f.rows]);
  for (const value of [e.ipAddress, e.data.uid, e.data.email, e.userAgent, e.eventId, e.credential.accessToken]) assert(!bytes.includes(value));
  assert.equal(f.stats.reads, 4);assert.equal(f.stats.writes, 3);
  await f.guard.reserve(e);assert.equal(f.stats.reads, 6);assert.equal(f.stats.writes, 3);
});

test('host deadline rejects promptly, a late durable reservation is never credited back', async () => {
  const f = fixture({handlerBudgetMs: 10});let release;
  const gate = new Promise(r => release = r);f.beforeCommit(() => gate);
  const handler = registrationGuardHost({enabled: true, db: f.db, policy: f.policy, secret: Buffer.alloc(32, 7), clock: f.now,
    env: {GCLOUD_PROJECT: 'shoutout-rules-test', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080'}});
  assert.equal(handler.__endpoint.omit, true);
  await assert.rejects(handler.run(laboratoryEvent()), e => e.code === 'unavailable' && e.message === registrationGuardWireMessage('unavailable'));
  release();f.beforeCommit(null);assert.equal((await f.make().reserve(laboratoryEvent())).replay, true);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 1);
});

test('laboratory host exposes only deliberate pause and quota denials as permission-denied with the limited marker', async () => {
  const f = fixture({ip: {limit: 1, windowMs: 60000}});
  const handler = registrationGuardHost({enabled: true, db: f.db, policy: f.policy, secret: Buffer.alloc(32, 7), clock: f.now,
    env: {GCLOUD_PROJECT: 'shoutout-rules-test', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080'}});
  await handler.run(laboratoryEvent());
  const denied = error => error.code === 'permission-denied' && error.httpErrorCode.status === 403 &&
    error.message === registrationGuardWireMessage('limited') && error.toJSON().status === 'PERMISSION_DENIED';
  await assert.rejects(handler.run(laboratoryEvent('blocked')), denied);
  await assert.rejects(handler.run(laboratoryEvent('blocked')), denied);
  assert.equal(f.stats.writes, 3);
  f.rows.set(f.root + '/control/current', {...registrationGuardControl(f.compiled), mode: 'paused'});
  await assert.rejects(handler.run(laboratoryEvent()), denied);
  assert.equal(f.stats.writes, 3);
  f.rows.delete(f.root + '/control/current');
  await assert.rejects(handler.run(laboratoryEvent()), error => error.code === 'unavailable' && error.httpErrorCode.status === 503 &&
    error.message === registrationGuardWireMessage('unavailable'));
  assert.equal(f.stats.writes, 3);
});

test('clock budget expiration before writes rolls back; unknown corrupt receipt is never ignored', async () => {
  const f = fixture();const original = f.db.runTransaction;
  f.db.runTransaction = fn => original(tx => {f.advance(4000);return fn(tx);});
  await assert.rejects(f.guard.reserve(laboratoryEvent()), reason('deadline'));assert.equal(f.stats.writes, 0);
  f.db.runTransaction = original;await f.guard.reserve(laboratoryEvent('b', f.now()));
  const receipt = [...f.rows.entries()].find(([path]) => path.includes('/receipts/'))[1];receipt.expiresAt = Timestamp.fromMillis(f.now());
  await assert.rejects(f.guard.reserve(laboratoryEvent('b', f.now())), reason('receipt'));
});
