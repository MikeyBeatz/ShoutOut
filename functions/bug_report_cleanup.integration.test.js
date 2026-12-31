import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Firestore, Timestamp } from 'firebase-admin/firestore';
import { runBugReportCleanup } from './bug_report_cleanup.js';
import { bugReportRetentionMs, bugReportPath } from './bug_report_policy.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080' &&
  process.env.FIREBASE_STORAGE_EMULATOR_HOST === '127.0.0.1:9199';
const projectId = 'shoutout-rules-test';
const db = enabled ? new Firestore({ projectId }) : null;
after(async () => { if (db) await db.terminate(); });

// A real Firestore transaction/query path and a generation-aware in-memory
// bucket, so lost replies, concurrent changes and retention locks are testable.
const now = Date.UTC(2026, 11, 31), day = 86400000;
const path = id => bugReportPath('reporter', id);
const failure = code => Object.assign(Error('synthetic'), { code });
async function fixture(t) {
  const control = db.doc('maintenanceState/retentionControl');
  const progress = db.doc('maintenanceState/bugReportCleanup');
  const records = new Set([control, progress]);
  const objects = new Map(), hooks = {};
  const report = id => db.collection('bugReports').doc(id);
  const active = { v: 1, revision: 1, mode: 'active' };
  await control.set(active);
  await progress.delete();
  t.after(() => Promise.all([...records].map(ref => ref.delete())));
  async function seed(id, age = bugReportRetentionMs, changes = {}) {
    const ref = report(id);
    records.add(ref);
    await ref.set({ userId: 'reporter', createdAt: Timestamp.fromMillis(now - age),
      expiresAt: Timestamp.fromMillis(now - age + bugReportRetentionMs),
      screenshotPath: path(id), ...changes });
  }
  const bucket = {
    name: projectId + '.firebasestorage.app',
    getMetadata: async () => [{}],
    async getFiles({ prefix, maxResults, autoPaginate, pageToken }) {
      assert.equal(prefix, 'bugReports/');
      assert.equal(autoPaginate, false);
      assert.equal(maxResults, 10);
      const selected = [...objects.keys()].sort().filter(k => k.startsWith(prefix) && (!pageToken || k > pageToken));
      const files = selected.slice(0, maxResults).map(name => ({ name, metadata: { generation: objects.get(name) } }));
      return [files, selected.length > maxResults ? { pageToken: files.at(-1).name } : null];
    },
    file: name => ({
      async getMetadata() {
        const generation = objects.get(name);
        await hooks.inspect?.(name);
        if (!generation) throw failure(404);
        return [{ generation }];
      },
      async delete({ ifGenerationMatch }) {
        assert.match(ifGenerationMatch, /^[1-9][0-9]*$/);
        await hooks.beforeDelete?.(name);
        if (!objects.has(name)) throw failure(404);
        if (objects.get(name) !== ifGenerationMatch) throw failure(412);
        objects.delete(name);
        await hooks.afterDelete?.(name);
      },
    }),
  };
  const run = (options = {}) => runBugReportCleanup(db, () => bucket,
    { enabled: true, clock: () => new Date(now), monotonic: () => 0, ...options });
  return { run, seed, report, objects, hooks, progress, control };
}

test('active account: both timestamp cutoffs, missing file, cleared metadata and orphan file', { skip: !enabled }, async t => {
  const { seed, objects, report, run, progress } = await fixture(t);
  await seed('late', bugReportRetentionMs, { expiresAt: new Date(now + day) });
  await seed('early', bugReportRetentionMs - day, { expiresAt: new Date(now) });
  await seed('missing');
  await seed('live', bugReportRetentionMs - 1);
  await seed('cleared', day, { screenshotPath: null });
  for (const id of ['early', 'late', 'live', 'cleared', 'noParent']) objects.set(path(id), '12345678901234567');
  objects.set('businessLogos/reporter/logo-1.png', '1');
  const result = await run();
  assert.equal(result.deleted, 3);
  assert.equal(result.filesDeleted, 4);
  assert.equal(result.needsReview, false);
  for (const id of ['early', 'late', 'missing', 'cleared', 'live']) {
    assert.equal((await report(id).get()).exists, ['cleared', 'live'].includes(id));
  }
  assert.deepEqual([...objects.keys()], [path('live'), 'businessLogos/reporter/logo-1.png']);
  assert.equal((await run()).deleted, 0);
  assert.equal((await progress.get()).exists, false);
});

test('lost delete reply retains the document, then resumes without the missing file', { skip: !enabled }, async t => {
  const { seed, report, objects, hooks, run } = await fixture(t);
  await seed('uncertain'); objects.set(path('uncertain'), '7');
  hooks.afterDelete = () => { throw failure(503); };
  const interrupted = await run();
  assert.equal(interrupted.failed, 1);
  assert.equal(interrupted.needsReview, true);
  assert.equal(interrupted.needsContinuation, true);
  assert.equal(objects.size, 0);
  assert.equal((await report('uncertain').get()).exists, true);
  assert.equal((await run()).deleted, 1);
});

test('parent pause and generation change both protect the file and its report', { skip: !enabled }, async t => {
  const { seed, report, objects, hooks, control, run } = await fixture(t);
  await seed('race'); objects.set(path('race'), '9');
  hooks.inspect = () => control.update({ mode: 'paused', revision: 2 });
  await assert.rejects(run(), /admission-changed/);
  assert.equal((await run()).status, 'paused');
  assert.equal(objects.get(path('race')), '9');
  delete hooks.inspect;
  await control.update({ mode: 'active', revision: 3 });
  hooks.beforeDelete = name => objects.set(name, '10');
  assert.equal((await run()).failed, 1);
  assert.equal(objects.get(path('race')), '10');
  assert.equal((await report('race').get()).exists, true);
});

test('a permanently locked screenshot cannot block later reports or orphan files', { skip: !enabled }, async t => {
  const { seed, objects, hooks, report, run } = await fixture(t);
  await seed('a'); await seed('b');
  for (const id of ['a', 'b', 'c', 'd']) objects.set(path(id), '1');
  hooks.beforeDelete = name => {
    if ([path('a'), path('c')].includes(name)) throw failure(403);
  };
  const result = await run();
  assert.equal(result.failed, 2);
  assert.equal(result.needsReview, true);
  assert.equal(result.needsContinuation, true);
  assert.equal((await report('a').get()).exists, true);
  assert.equal((await report('b').get()).exists, false);
  assert.deepEqual([...objects.keys()], [path('a'), path('c')]);
  delete hooks.beforeDelete;
  assert.equal((await run()).filesDeleted, 2);
  assert.equal((await report('a').get()).exists, false);
});

test('a slow failing orphan consumes its turn but cannot pin the rest of the Storage page', { skip: !enabled }, async t => {
  const { objects, hooks, run, progress } = await fixture(t);
  objects.set(path('a'), '1'); objects.set(path('b'), '1');
  let elapsed = 0;
  hooks.beforeDelete = name => {
    if (name === path('a')) { elapsed += 10; throw failure(403); }
  };
  const options = { workMillis: 10, monotonic: () => elapsed };
  const first = await run(options);
  assert.equal(first.status, 'deferred-budget');
  assert.equal(first.failed, 1);
  assert.equal(objects.size, 2);
  assert.match((await progress.get()).get('after'), /^[a-f0-9]{64}$/);
  const next = await run(options);
  assert.equal(next.filesDeleted, 1);
  assert.deepEqual([...objects.keys()], [path('a')]);
  assert.equal((await progress.get()).exists, false);
});

test('recreated report during cleanup is kept, unknown object names require review', { skip: !enabled }, async t => {
  const { seed, report, objects, hooks, run } = await fixture(t);
  await seed('recreated'); objects.set(path('recreated'), '1');
  objects.set('bugReports/reporter/unexpected.jpg', '1');
  hooks.inspect = () => seed('recreated', day);
  const result = await run();
  assert.equal(result.deleted, 0);
  assert.equal(result.needsReview, true);
  assert.equal((await report('recreated').get()).exists, true);
  assert.equal(objects.size, 2);
});

test('resume equal timestamps, deleted cursor and later orphan page after a short turn', { skip: !enabled }, async t => {
  const { seed, objects, hooks, run, progress } = await fixture(t);
  for (let i = 0; i < 12; i++) {
    const id = 'same' + String(i).padStart(2, '0');
    await seed(id); objects.set(path(id), '7');
    objects.set(path('other' + i), '5');
  }
  let elapsed = 0;
  hooks.afterDelete = () => { elapsed += 10; };
  const short = await run({ workMillis: 10, monotonic: () => elapsed });
  assert.equal(short.deleted, 1);
  assert.equal(short.needsContinuation, true);
  const saved = (await progress.get()).data();
  assert.equal(saved.next, 'createdAt');
  assert.equal(saved.expiresAt.id, 'same00');
  const next = await run();
  assert.equal(next.needsContinuation, true);
  assert.equal(next.deleted, 11);
  assert.equal(objects.size, 2);
  assert.equal((await run()).needsContinuation, false);
  assert.equal(objects.size, 0);
  assert.equal((await progress.get()).exists, false);
});
