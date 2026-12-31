import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { after, before, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { legalAcceptanceId } from './callable_security.js';
import { bugReportRetentionMs as period, bugReportPath } from './bug_report_policy.js';
import { getBugReportsOperation } from './bug_reports.js';
import { runBugReportCleanup } from './bug_report_cleanup.js';

const skip = process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
  process.env.FIREBASE_STORAGE_EMULATOR_HOST !== '127.0.0.1:9199';
let app, db, bucket;
const projectId = 'shoutout-rules-test';
before(() => {
  if (skip) return;
  app = initializeApp({ projectId, storageBucket: projectId + '.firebasestorage.app' }, 'bug-report-inbox');
  db = getFirestore(app, 'bug-report-inbox');
  bucket = getStorage(app).bucket();
});
after(async () => { if (!skip) { await db.terminate(); await deleteApp(app); } });

const uid = 'reader', writer = 'reporter', image = Buffer.from([1, 2, 3]);
const admin = { role: 'administrator', level: 5 };
const forbidden = error => error.code === 'permission-denied';
const missing = error => error.code === 'not-found';
const ts = ms => Timestamp.fromMillis(ms);
async function fixture(t) {
  const refs = new Map(), files = new Set(), now = Date.now();
  const ref = path => { refs.set(path, db.doc(path)); return refs.get(path); };
  const role = ref('accountRoles/' + uid), profile = ref('users/' + uid);
  const legal = ref(profile.path + '/legal/' + legalAcceptanceId);
  const auth = { uid, token: { email_verified: true, email: 'tester@example.test' } };
  const read = (params = {}, options = {}) => getBugReportsOperation({
    auth, app: { appId: 'local' }, data: { expectedUserId: uid, ...params },
  }, db, { clock: () => now, storage: () => bucket, ...options });
  t.after(async () => {
    const cleanup = db.batch();
    for (const r of refs.values()) cleanup.delete(r);
    await cleanup.commit();
    for (const file of files) await file.delete({ ignoreNotFound: true });
  });
  await db.batch().set(role, admin).set(profile, { nickname: 'reader' }).set(legal, {}).commit();
  const row = (created = now - 1000) => ({
    userId: writer, description: 'Synthetic local report', status: 'open',
    createdAt: ts(created), expiresAt: ts(created + period),
    screenshotPath: null, screenshotSize: null, screenshotContentType: null,
  });
  const doc = id => ref('bugReports/' + id);
  async function attach(id) {
    const path = bugReportPath(writer, id);
    const file = bucket.file(path);
    files.add(file);
    await doc(id).set({ ...row(), screenshotPath: path, screenshotSize: image.length, screenshotContentType: 'image/png' });
    await file.save(image, { resumable: false, metadata: { contentType: 'image/png', cacheControl: 'private, no-store' } });
    return file;
  }
  return { now, profile, legal, role, read, ref, doc, row, attach };
}

test('newest report is visible among 51, ties paginate without gaps after removal of boundary', { skip }, async t => {
  const f = await fixture(t);
  const batch = db.batch();
  for (let i = 0; i < 51; ++i) batch.set(f.doc('fixture' + String(i).padStart(2, '0')), f.row(f.now - (i === 50 ? 50 : 1000)));
  await batch.commit();
  const first = await f.read();
  assert.equal(first.reports.length, 50);
  assert.equal(first.reports[0].id, 'fixture50');
  assert.equal(first.next.id, 'fixture01');
  await f.doc(first.next.id).delete();
  const second = await f.read({ cursor: first.next });
  assert.equal(second.next, null);
  assert.deepEqual(second.reports.map(r => r.id), ['fixture00']);
  assert.equal(new Set([...first.reports, ...second.reports].map(r => r.id)).size, 51);
});

test('earlier deadline wins, expired and closed rows never leave server, empty pages can continue', { skip }, async t => {
  const f = await fixture(t), batch = db.batch();
  for (let i = 0; i < 50; i++) batch.set(f.doc('early' + i), { ...f.row(f.now - period + 5000), expiresAt: ts(f.now) });
  batch.set(f.doc('skew'), { ...f.row(f.now - period), expiresAt: ts(f.now + 60000) });
  batch.set(f.doc('active'), { ...f.row(f.now - period + 1000), description: 'a'.repeat(999) + '🍀' });
  batch.set(f.doc('invalid'), { ...f.row(), expiresAt: { toMillis: 'old' } });
  batch.set(f.doc('closed'), { ...f.row(), status: 'closed' });
  await batch.commit();
  const start = await f.read();
  assert.deepEqual(start.reports, []);
  const end = await f.read({ cursor: start.next });
  assert.deepEqual(end.reports.map(r => r.id), ['active']);
  let time = f.now;
  const stale = await f.read({ cursor: start.next }, { clock: () => { const current = time; time += 1000; return current; } });
  assert.deepEqual(stale.reports, []);
});

test('permission matrix, legacy moderator, deletion and bans apply to the callable on every request', { skip }, async t => {
  const f = await fixture(t);
  await f.attach('one');
  const screenshot = () => f.read({ screenshotId: 'one' });
  for (const [level, role] of [[1, 'user'], [2, 'business'], [3, 'moderator'], [4, 'seniorModerator'], [5, 'administrator'], [6, 'owner']]) {
    await f.role.set({ role, level });
    if (level < 3) await assert.rejects(f.read(), forbidden);
    else {
      const { reports } = await f.read();
      assert.equal(reports[0].hasScreenshot, true);
      assert.equal(Object.hasOwn(reports[0], 'screenshotPath'), false);
    }
    if (level < 5) await assert.rejects(screenshot(), forbidden);
    else assert.deepEqual(await screenshot(), { serverTimeMs: f.now, imageBase64: image.toString('base64'), expiresAtMs: f.now + period - 1000 });
  }
  await f.role.delete();
  const legacy = f.ref('moderators/' + uid);
  await legacy.set({ active: true });
  assert.equal((await f.read()).reports.length, 1);
  await assert.rejects(screenshot(), forbidden);
  await legacy.delete();
  await f.role.set({ role: 'user', level: 5 });
  await assert.rejects(screenshot(), forbidden);
  await f.role.set(admin);
  for (const [key, data] of [['bans', { expiresAt: null }], ['bans', { expiresAt: ts(f.now + 1) }],
    ['publicProfiles', { accountStatus: 'deleted' }], ['accountDeletionRequests', { status: 'pending' }]]) {
    const r = f.ref(key + '/' + uid);
    await r.set(data);
    await assert.rejects(f.read(), e => ['permission-denied', 'failed-precondition'].includes(e.code));
    await assert.rejects(screenshot(), e => ['permission-denied', 'failed-precondition'].includes(e.code));
    await r.delete();
  }
  await f.legal.delete();
  await assert.rejects(screenshot(), e => e.code === 'failed-precondition');
  await f.legal.set({});
  await f.profile.delete();
  await f.profile.set({ nickname: 'new incarnation' });
  await assert.rejects(f.read(), forbidden);
});

test('malformed legacy boundary is omitted without blocking the next active report', { skip }, async t => {
  const f = await fixture(t), batch = db.batch();
  for (let i = 0; i < 49; ++i) batch.set(f.doc('row' + i), f.row());
  batch.set(f.doc('invalid legacy name'), f.row(f.now - 2000));
  batch.set(f.doc('last'), f.row(f.now - 3000));
  await batch.commit();
  const first = await f.read();
  assert.equal(first.reports.length, 49);
  assert.equal(first.next.id, first.reports.at(-1).id);
  const second = await f.read({ cursor: first.next });
  assert.deepEqual(second.reports.map(r => r.id), ['last']);
  assert.equal(second.next, null);
});

test('orphan, wrong path, expired parent, missing object and role changes during download return no bytes', { skip }, async t => {
  const f = await fixture(t);
  const file = await f.attach('one');
  const screenshot = options => f.read({ screenshotId: 'one' }, options);
  const [metadata] = await file.getMetadata();
  let downloaded = false;
  await assert.rejects(screenshot({ storage: () => ({ name: bucket.name, file: () => ({
    getMetadata: async () => [{ ...metadata, generation: '9007199254740993' }],
    download: async () => { downloaded = true; return [image]; },
  }) }) }), missing);
  assert.equal(downloaded, false, 'never download a generation rounded by the SDK');
  const paused = change => ({ storage: () => ({ name: bucket.name, file: (path, opts) => opts ? {
    download: async () => { await change(); return [image]; },
  } : bucket.file(path) }) });
  await assert.rejects(screenshot(paused(() => f.role.set({ role: 'moderator', level: 3 }))), forbidden);
  await f.role.set(admin);
  await assert.rejects(screenshot(paused(() => f.doc('one').update({ screenshotPath: null }))), missing);
  await f.doc('one').update({ screenshotPath: 'bugReports/other/one/screenshot' });
  await assert.rejects(screenshot(), missing);
  await f.doc('one').update({ screenshotPath: file.name, expiresAt: ts(f.now) });
  await assert.rejects(screenshot(), missing);
  await f.doc('one').update({ expiresAt: ts(f.now + 1) });
  let now = f.now;
  await assert.rejects(screenshot({ ...paused(async () => { now++; }), clock: () => now }), missing);
  await f.doc('one').delete();
  await assert.rejects(screenshot(), missing);
  await f.attach('two').then(other => other.delete());
  await assert.rejects(f.read({ screenshotId: 'two' }), missing);
});

test('active account: server cutoff precedes cleanup, then both emulator stores lose only due or unlinked data', { skip }, async t => {
  const f = await fixture(t);
  const expired = await f.attach('expired');
  const lost = await f.attach('lost');
  const keep = await f.attach('keep');
  await f.doc('lost').delete();
  await f.doc('expired').update({ createdAt: ts(f.now - period), expiresAt: ts(f.now + 60000) });
  assert.deepEqual((await f.read()).reports.map(r => r.id), ['keep']);
  await assert.rejects(f.read({ screenshotId: 'expired' }), missing);
  assert.equal((await expired.exists())[0], true);
  const control = f.ref('maintenanceState/retentionControl');
  await control.set({ v: 1, revision: 1, mode: 'active' });
  // Bucket-level policy settings are not implemented by the Storage emulator.
  // All object paths, list results, reads and deletes use the real local SDK.
  const local = {
    name: bucket.name, getMetadata: async () => [{}],
    file: name => bucket.file(name), getFiles: opts => bucket.getFiles(opts),
  };
  const run = () => runBugReportCleanup(db, () => local, { enabled: true, clock: () => new Date(f.now) });
  const result = await run();
  assert.equal(result.deleted, 1);
  assert.equal(result.filesDeleted, 2);
  assert.equal(result.needsReview, false);
  assert.equal((await f.doc('expired').get()).exists, false);
  assert.equal((await expired.exists())[0], false);
  assert.equal((await lost.exists())[0], false);
  assert.equal((await keep.exists())[0], true);
  assert.equal((await f.doc('keep').get()).exists, true);
  assert.equal((await run()).filesDeleted, 0);
});
