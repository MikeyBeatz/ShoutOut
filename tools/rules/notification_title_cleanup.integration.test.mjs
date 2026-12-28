import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { FieldValue, Firestore, Timestamp } from '../../functions/node_modules/firebase-admin/lib/firestore/index.js';
import { emulatorCleanup as cleanup, parseCleanup } from '../notification_title_cleanup.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const db = new Firestore({ projectId: 'shoutout-rules-test' });
const docs = ['comment', 'privateReply', 'reply', 'reaction', 'commentReaction']
  .map((kind, i) => db.doc('users/' + (i ? 'b' : 'a') + '/notifications/' + kind));
const extra = db.doc('users/b/notifications/extra');
const outside = db.doc('shouts/notification-subject');
const fixed = Timestamp.fromMillis(1797978700000);
const data = (doc, i) => ({
  kind: doc.id, actorId: 'synthetic', actorNickname: 'Actor', targetTitle: 'Original ' + i,
  targetShoutId: 'shout-' + (i % 4), targetCommentId: 'comment-' + i, eventCount: i + 1,
  createdAt: fixed, readAt: i % 2 ? fixed : null, extra: { nested: true, targetTitle: 'Preserve' },
});
const contents = async () => (await db.getAll(...docs, outside, extra)).map(doc => doc.data());
const versions = async () => (await db.getAll(...docs, outside)).map(doc => doc.updateTime);

beforeEach(async () => {
  const batch = db.batch();
  docs.forEach((doc, i) => batch.set(doc, data(doc, i)));
  await batch.delete(extra).set(outside, { title: 'Source', targetTitle: 'Not a notification' }).commit();
});
after(async () => {
  const batch = db.batch();
  for (const ref of [...docs, extra, outside]) batch.delete(ref);
  await batch.commit();
  await db.terminate();
});

test('fixed target and explicit action, no CLI overrides or cross-environment plans', async () => {
  const project = 'shoutout-dev-46c81';
  assert.deepEqual(parseCleanup(['inspect', project, '17']), { apply: false, ci: '17' });
  assert.deepEqual(parseCleanup(['apply', project, '17']), { apply: true, ci: '17' });
  for (const args of [['apply', 'shoutout-production-a1b34', '17'], ['apply', project],
    ['apply', project, '17', '--path'], ['apply', project, '0'], ['delete', project, '17']]) {
    assert.throws(() => parseCleanup(args), /arguments/);
  }
  await assert.rejects(cleanup({ projectId: project, databaseId: '(default)' }, {}, true), /emulator/);
  await assert.rejects(cleanup({ projectId: db.projectId, databaseId: 'other' }, {}, true), /emulator/);
  await assert.rejects(cleanup(db, null, true), /missing-snapshot/);
});

test('only the five top-level titles disappear, inspection and restart never write', async () => {
  const expected = await cleanup(db);
  const original = await contents(), before = await versions();
  const preview = await cleanup(db, expected);
  assert.equal(preview.state, 'ready');
  assert.equal(preview.fieldsRemaining, 5);
  assert.equal(preview.removed, 0);
  assert.deepEqual(await versions(), before);
  const result = await cleanup(db, expected, true);
  assert.equal(result.removed, 5);
  assert.equal(result.fieldsRemaining, 0);
  assert.equal(result.metadataMatched, true);
  assert.doesNotMatch(JSON.stringify({ expected, preview, result }), /Original|Actor|synthetic|users\//);
  for (const row of original.slice(0, 5)) delete row.targetTitle;
  assert.deepEqual(await contents(), original);
  const done = await versions();
  assert.deepEqual(done[5], before[5]);
  // The operator may have lost the response. A fresh client needs only the two pinned digests.
  const second = new Firestore({ projectId: db.projectId });
  try {
    const replay = await cleanup(second, expected, true);
    assert.equal(replay.state, 'clean');
    assert.equal(replay.removed, 0);
  } finally { await second.terminate(); }
  assert.deepEqual(await versions(), done);
});

test('two simultaneous operators can only commit one set of updates', async () => {
  const expected = await cleanup(db);
  const second = new Firestore({ projectId: db.projectId });
  try {
    const results = await Promise.allSettled([cleanup(db, expected, true), cleanup(second, expected, true)]);
    let removed = 0;
    for (const result of results) {
      if (result.status === 'fulfilled') removed += result.value.removed;
      else assert.equal(result.reason.code, 10, 'only a transaction conflict (ABORTED) is expected');
    }
    assert.equal(removed, 5);
    assert.equal((await cleanup(second, expected)).fieldsRemaining, 0);
  } finally { await second.terminate(); }
});

test('a later receipt, edit, recreation, extra notification or partial cleanup blocks every write', async () => {
  for (const change of [
    () => docs[0].update({ readAt: Timestamp.now() }),
    () => docs[0].update({ targetTitle: 'Replacement' }),
    () => docs[0].update({ actorNickname: 'Changed' }),
    () => docs[0].update({ targetTitle: FieldValue.delete() }),
    () => extra.create(data(extra, 5)),
    async () => { await docs[0].delete(); await docs[0].create(data(docs[0], 0)); },
  ]) {
    const expected = await cleanup(db);
    await change();
    const before = await versions();
    await assert.rejects(cleanup(db, expected, true), /notification-cleanup-(versions|metadata|size)/);
    assert.deepEqual(await versions(), before);
    await db.batch().delete(extra).set(docs[0], data(docs[0], 0)).commit();
  }
});

test('even a matching version cannot authorize an empty or malformed title', async () => {
  for (const value of ['', 2, null, FieldValue.delete()]) {
    await docs[1].update({ targetTitle: value });
    const expected = await cleanup(db);
    const before = await versions();
    await assert.rejects(cleanup(db, expected, true), /versions/);
    assert.deepEqual(await versions(), before);
  }
});
