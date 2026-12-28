import test from 'node:test';
import assert from 'node:assert/strict';
import { expiryFixture } from './expiry_fixture.mjs';
import { expiryPaths, inspectExpiryEmulator } from '../expiry_pilot.mjs';

test('expiry pair uses the live writers, one deadline and no replay after a lost response', async t => {
  const f = await expiryFixture();
  t.after(() => f.close());
  const { db, authorId, readerId } = f;
  const { serverMs: start, state } = await inspectExpiryEmulator(f);
  assert.equal(state, 'empty');
  const docs = () => db.getAll(...expiryPaths.map(p => db.doc(p)));
  const control = db.doc('geographyControl/current');
  await control.update({ mode: 'paused' });
  await assert.rejects(inspectExpiryEmulator(f, start), /controls/);
  await control.update({ mode: 'active' });
  const branch = db.doc('businessProfiles/' + authorId + '/locations/usti');
  await branch.update({ deleted: true });
  await assert.rejects(inspectExpiryEmulator(f, start), /branch/);
  await branch.update({ deleted: false });
  await assert.rejects(inspectExpiryEmulator(f, start - 900000), /window/);
  await assert.rejects(inspectExpiryEmulator(f, start + 3600000), /window/);
  await assert.rejects(inspectExpiryEmulator({ ...f, births: f.births.map(n => n + 1) }, start), /observation/);
  assert.ok((await docs()).every(d => !d.exists));
  const result = await Promise.all([inspectExpiryEmulator(f, start), inspectExpiryEmulator(f, start)]);
  assert.deepEqual(result.map(r => r.state).sort(), ['created', 'open']);
  const before = await docs();
  assert.deepEqual(before.slice(0, 2).map(d => d.get('title')), ['MVP expirace A 8c0d12e', 'MVP expirace B 8c0d12e']);
  assert.deepEqual(before.slice(2).map(d => d.get('text')), ['MVP expiry 8c0d12e public comment', 'MVP expiry 8c0d12e private reply']);
  const status = await inspectExpiryEmulator(f);
  assert.equal(status.archives, 4);
  assert.equal(status.unchanged, true);
  assert.equal(status.expiresAtMs - start, 900000);
  assert.equal(status.historyUntilMs - status.expiresAtMs, 7 * 86400000);
  assert.equal(status.retainUntilMs - status.historyUntilMs, 60 * 86400000);
  assert.deepEqual(before.map(d => d.get('authorId')), [authorId, authorId, readerId, readerId]);
  assert.equal(before[0].get('commentsCount'), 1);
  assert.equal(before[1].get('commentsCount'), 0);
  assert.deepEqual(before[3].get('participants'), [readerId, authorId]);
  assert.equal((await db.collection('shouts').get()).size, 2);
  assert.equal((await db.collection('contentLifecycleThreads').get()).size, 2);
  assert.equal((await db.collection('contentLifecycleArchive').get()).size, 4);
  for (const name of ['rateLimits', 'actionReceipts', 'notifications']) {
    assert.equal((await db.collection(name).get()).empty, true);
  }
  const heads = db.collection('feedIndexGenerations/feed-v3/publicationHeads');
  for (const root of before.slice(0, 2)) {
    assert.ok((await heads.doc(root.get('geohash').slice(0, 4)).get()).exists);
  }
  assert.equal((await inspectExpiryEmulator(f, start)).state, 'open');
  await assert.rejects(inspectExpiryEmulator(f, start + 1), /start/);
  assert.ok((await docs()).every((d, i) => d.updateTime.isEqual(before[i].updateTime)));
  await before[2].ref.delete();
  await assert.rejects(inspectExpiryEmulator(f, start), /partial/);
  assert.equal((await before[2].ref.get()).exists, false);
});
