import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Firestore, Timestamp } from 'firebase-admin/firestore';
import { legalAcceptanceId } from './callable_security.js';
import { getTechnicalLogPageOperation as page } from './technical_logs.js';

const skip = !['127.0.0.1:8080', '127.0.0.1:8086'].includes(process.env.FIRESTORE_EMULATOR_HOST);
if (!skip) process.env.METADATA_SERVER_DETECTION = 'none';
const windowMs = 60 * 86400000;
const admin = { level: 5, role: 'administrator' }, owner = { level: 6, role: 'owner' };
const newId = () => randomBytes(16).toString('hex');
const codes = ['permission-denied', 'rate-shout-branch-cooldown', 'location-timedOut', 'unavailable'];

async function fixture(t, count = 0) {
  // Isolate this collection-wide query from other emulator suites.
  const db = new Firestore({ projectId: 'shoutout-rules-test', databaseId: 'technical-logs-test' });
  const uid = 'staff_' + randomUUID(), key = randomBytes(32), requestId = newId();
  const now = Date.now();
  const audits = db.collection('technicalLogAccessAudits').where('userId', '==', uid);
  const refs = new Set();
  function ref(path) {
    refs.add(path);
    return db.doc(path);
  }
  t.after(async () => {
    const cleanup = db.batch();
    for (const audit of (await audits.get()).docs) cleanup.delete(audit.ref);
    for (const path of refs) cleanup.delete(db.doc(path));
    await cleanup.commit();
    await db.terminate();
  });
  const role = ref('accountRoles/' + uid), profile = ref('users/' + uid);
  const legal = ref(profile.path + '/legal/' + legalAcceptanceId);
  const marker = ref('publicProfiles/' + uid), ban = ref('bans/' + uid), deletion = ref('accountDeletionRequests/' + uid);
  const setup = db.batch().set(role, admin).set(profile, { nickname: 'Synthetic' }).set(legal, {});
  const rows = [], logs = [];
  for (let i = 0; i < count; ++i) {
    const createdAtMs = now - 1000 - Math.floor(i / 4);
    const action = 'publish_shout', code = codes[i % codes.length];
    rows.push({ createdAtMs, expiresAtMs: createdAtMs + windowMs, action, code });
    const log = ref('clientErrorLogs/synthetic@example.test-' + (999 - i));
    logs.push(log);
    setup.set(log, { action, code, createdAt: Timestamp.fromMillis(createdAtMs), expiresAt: Timestamp.fromMillis(createdAtMs + windowMs),
      userId: 'private-test-user', message: 'private-test-message' });
  }
  await setup.commit();
  const load = (data = {}, time = now, store = db) => page({
    auth: { uid, token: { email_verified: true, email: 'synthetic@example.test' } },
    app: { appId: 'emulator' }, data: { expectedUserId: uid, requestId, ...data },
  }, store, typeof time === 'function' ? time : () => new Date(time), key);
  return { db, now, uid, load, audits, ref, profile, role, marker, ban, deletion, legal, rows, logs };
}

test('one committed audit per opening, stable 25/25/3 pages with timestamp ties, refresh opens anew', { skip }, async t => {
  const f = await fixture(t, 53);
  const first = await f.load(), audit = (await f.audits.get()).docs[0];
  assert.equal(first.serverNowMs, f.now);
  assert.match(first.nextCursor, /^[A-Za-z0-9_-]{55,2054}$/);
  assert.doesNotMatch(JSON.stringify(first), /private-test|example\.test/);
  assert.equal(audit.get('role'), 'administrator');
  assert.equal(audit.get('action'), 'view_client_error_logs');
  assert.equal(audit.get('createdAt').toMillis(), f.now);
  assert.equal(audit.get('expiresAt').toMillis(), f.now + windowMs);
  assert.equal(audit.get('profileCreateTime').isEqual((await f.profile.get()).createTime), true);
  assert.equal(audit.get('roleUpdateTime').isEqual((await f.role.get()).updateTime), true);
  assert.doesNotMatch(JSON.stringify(audit.data()), /private-test|example\.test|publish_shout/);
  await f.ref('clientErrorLogs/new').set({ createdAt: Timestamp.fromMillis(f.now + 1),
    expiresAt: Timestamp.fromMillis(f.now + 1 + windowMs), code: 'internal' });
  const retry = await f.load({}, f.now + 2);
  assert.deepEqual(retry.rows, first.rows);
  await f.logs[24].delete(); // the boundary can disappear between two pages
  const second = await f.load({ cursor: first.nextCursor }, f.now + 3);
  const third = await f.load({ cursor: second.nextCursor }, f.now + 4);
  assert.deepEqual([first.rows.length, second.rows.length, third.rows.length], [25, 25, 3]);
  assert.deepEqual([...first.rows, ...second.rows, ...third.rows], f.rows);
  assert.equal(third.nextCursor, null);
  assert.equal((await f.audits.get()).size, 1);
  assert((await audit.ref.get()).updateTime.isEqual(audit.updateTime));
  const refresh = await f.load({ requestId: newId() }, f.now + 5);
  assert.equal(refresh.rows[0].code, 'internal');
  assert.equal((await f.audits.get()).size, 2);
});

test('owner sees only safe fields, with the strict 60-day boundary rechecked after commit', { skip }, async t => {
  const f = await fixture(t);
  await f.role.set(owner);
  const batch = f.db.batch();
  for (const offset of [-1, 0, 1, 2, windowMs + 1]) {
    batch.set(f.ref('clientErrorLogs/boundary-' + offset), {
      createdAt: Timestamp.fromMillis(f.now - windowMs + offset),
      expiresAt: Timestamp.fromMillis(f.now + offset + 86400000), action: 'user@example.test',
      code: 'permission-denied user@example.test', message: 'secret', userId: 'never-return',
    });
  }
  await batch.commit();
  const row = { createdAtMs: f.now - windowMs + 2, expiresAtMs: f.now + 2, action: 'unknown', code: 'unknown' };
  const result = await f.load();
  assert.deepEqual(result, { rows: [row, { ...row, createdAtMs: row.createdAtMs - 1, expiresAtMs: f.now + 1 }],
    serverNowMs: f.now, nextCursor: null });
  assert.equal((await f.audits.get()).docs[0].get('role'), 'owner');
  const inFlight = await getWithCommitHook(f, { advance: 1 });
  assert.deepEqual(inFlight.rows, [row]);
  assert.equal(inFlight.serverNowMs, f.now + 1);
  assert.deepEqual((await f.load({}, f.now + 2)).rows, []);
  await assert.rejects(f.load({}, f.now + windowMs), { code: 'permission-denied' });
});

test('earlier document expiry is returned in whole milliseconds and enforced again after commit', { skip }, async t => {
  const f = await fixture(t);
  const createdAtMs = f.now - 59 * 86400000;
  const end = Timestamp.fromMillis(f.now + 1);
  await f.ref('clientErrorLogs/early').set({
    createdAt: Timestamp.fromMillis(createdAtMs), expiresAt: new Timestamp(end.seconds, end.nanoseconds + 500000),
    action: 'publish_shout', code: 'internal',
  });
  const result = await f.load();
  assert.deepEqual(result.rows, [{ createdAtMs, expiresAtMs: f.now + 1, action: 'publish_shout', code: 'internal' }]);
  assert.deepEqual((await getWithCommitHook(f, { advance: 1 })).rows, []);
  assert.deepEqual((await f.load({}, f.now + 2)).rows, []);
});

test('a full scan of expired, missing or malformed deadlines still advances to the older valid row', { skip }, async t => {
  const f = await fixture(t);
  const start = f.now - 59 * 86400000;
  const batch = f.db.batch();
  for (let n = 0; n < 25; n++) {
    const data = { createdAt: Timestamp.fromMillis(start - n) };
    if (n % 3 === 0) data.expiresAt = Timestamp.fromMillis(f.now - n);
    if (n % 3 === 1) data.expiresAt = 'invalid';
    batch.set(f.ref('clientErrorLogs/skip-' + n), data);
  }
  const createdAtMs = start - 26;
  batch.set(f.ref('clientErrorLogs/visible'), {
    createdAt: Timestamp.fromMillis(createdAtMs), expiresAt: Timestamp.fromMillis(createdAtMs + windowMs),
    action: 'publish_shout', code: 'internal',
  });
  await batch.commit();
  const first = await f.load();
  assert.deepEqual(first.rows, []);
  assert.match(first.nextCursor, /^[A-Za-z0-9_-]{55,2054}$/);
  const second = await f.load({ cursor: first.nextCursor });
  assert.deepEqual(second.rows, [{ createdAtMs, expiresAtMs: createdAtMs + windowMs, action: 'publish_shout', code: 'internal' }]);
  assert.equal(second.nextCursor, null);
  assert.equal((await f.audits.get()).size, 1);
});

// Keep real Firestore reads, writes and transaction retries, injecting only
// the commit boundary (aborted audit, lost acknowledgement or elapsed time).
async function getWithCommitHook(f, { advance = 0, abort = false, lost = false }) {
  let time = f.now;
  const store = new Proxy(f.db, { get(target, field) {
    if (field === 'runTransaction') return async work => {
      const result = await target.runTransaction(async tx => {
        const output = await work(tx);
        if (abort) throw new Error('test-audit-aborted');
        return output;
      });
      if (lost) throw new Error('test-response-lost');
      time += advance;
      return result;
    };
    const value = target[field];
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  return f.load({}, () => new Date(time), store);
}

test('audit failure returns no page, lost response retries without a second write', { skip }, async t => {
  const f = await fixture(t, 1);
  await assert.rejects(getWithCommitHook(f, { abort: true }), /test-audit-aborted/);
  assert.equal((await f.audits.get()).size, 0);
  await assert.rejects(getWithCommitHook(f, { lost: true }), /test-response-lost/);
  assert.equal((await f.audits.get()).size, 1);
  assert.deepEqual((await f.load()).rows, f.rows);
  assert.equal((await f.audits.get()).size, 1);
});

test('concurrent retries converge on one audit, including an empty first result', { skip }, async t => {
  const f = await fixture(t);
  const pages = await Promise.all([f.load(), f.load()]);
  assert.deepEqual(pages[0], { rows: [], serverNowMs: f.now, nextCursor: null });
  assert.deepEqual(pages[0], pages[1]);
  assert.equal((await f.audits.get()).size, 1);
});

test('cursor retains sub-millisecond order and rejects a different signed-in actor', { skip }, async t => {
  const f = await fixture(t, 26), start = Timestamp.fromMillis(f.now - 2000);
  const batch = f.db.batch();
  for (const [i, log] of f.logs.entries()) {
    batch.update(log, { createdAt: new Timestamp(start.seconds, start.nanoseconds + i * 1000) });
  }
  await batch.commit();
  const requestId = newId(), first = await f.load({ requestId }), cursor = first.nextCursor;
  const second = await f.load({ requestId, cursor });
  assert.deepEqual([...first.rows, ...second.rows].map(row => row.code), f.rows.map(row => row.code).reverse());
  const other = await fixture(t);
  await assert.rejects(other.load({ requestId, cursor }), { code: 'permission-denied' });
  assert.equal((await other.audits.get()).size, 0);
});

test('continuation needs its own live opening and bound cursor, including on an empty page', { skip }, async t => {
  const f = await fixture(t, 25), { nextCursor: cursor } = await f.load();
  assert.deepEqual((await f.load({ cursor })).rows, []);
  const another = newId();
  await assert.rejects(f.load({ cursor, requestId: another }), { code: 'permission-denied' });
  assert.equal((await f.audits.get()).size, 1);
  await f.load({ requestId: another });
  await assert.rejects(f.load({ cursor, requestId: another }), { code: 'invalid-argument' });
  const damaged = (cursor[0] === 'a' ? 'b' : 'a') + cursor.slice(1);
  await assert.rejects(f.load({ cursor: damaged }), { code: 'invalid-argument' });
  await assert.rejects(f.load({ cursor }, f.now + windowMs), { code: 'permission-denied' });
  for (const doc of (await f.audits.get()).docs) await doc.ref.delete();
  await assert.rejects(f.load({ cursor }), { code: 'permission-denied' });
  assert.equal((await f.audits.get()).size, 0);
});

test('roles 1–4 and legacy moderators cannot enter, and restored authority cannot revive a previous opening', { skip }, async t => {
  const f = await fixture(t, 26);
  await f.ref('moderators/' + f.uid).set({});
  await f.role.delete();
  await assert.rejects(f.load(), { code: 'permission-denied' });
  for (const [i, role] of ['user', 'business', 'moderator', 'seniorModerator'].entries()) {
    await f.role.set({ role, level: i + 1 });
    await assert.rejects(f.load(), { code: 'permission-denied' });
  }
  assert.equal((await f.audits.get()).size, 0);
  await f.role.set(admin);
  const { nextCursor: cursor } = await f.load();
  await f.role.set({ role: 'moderator', level: 3 });
  await assert.rejects(f.load({ cursor }), { code: 'permission-denied' });
  await f.role.set(admin);
  await assert.rejects(f.load({ cursor }), { code: 'permission-denied' });
  await assert.rejects(f.load(), { code: 'permission-denied' });
  const requestId = newId(), fresh = await f.load({ requestId });
  await f.profile.delete();
  await f.profile.set({ nickname: 'New profile' });
  await assert.rejects(f.load({ requestId, cursor: fresh.nextCursor }), { code: 'permission-denied' });
  await assert.rejects(f.load({ requestId }), { code: 'permission-denied' });
  await assert.rejects(f.load({ requestId: newId() }), { code: 'permission-denied' });
  await f.role.set({ ...admin, assignedBy: 'test-fixture' });
  assert.equal((await f.load({ requestId: newId() })).rows.length, 25);
});

test('account eligibility and deletion are rechecked before a retry, continuation or new opening', { skip }, async t => {
  const f = await fixture(t, 26), { nextCursor: cursor } = await f.load();
  for (const [ref, data, code] of [[f.ban, {}, 'permission-denied'], [f.deletion, {}, 'failed-precondition'],
    [f.marker, { accountStatus: 'deleted' }, 'permission-denied'],
    [f.profile, { accountStatus: 'deleted' }, 'permission-denied'], [f.legal, null, 'failed-precondition']]) {
    if (data) await ref.set(data); else await ref.delete();
    for (const args of [{}, { cursor }, { requestId: newId() }]) await assert.rejects(f.load(args), { code });
    if (ref === f.profile || ref === f.legal) await ref.set({}); else await ref.delete();
  }
  assert.equal((await f.audits.get()).size, 1);
});
