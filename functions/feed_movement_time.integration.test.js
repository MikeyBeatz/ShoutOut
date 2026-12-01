import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Firestore } from 'firebase-admin/firestore';
import { capacityFixture } from './capacity_current_lab.js';
import { feedCursorCodec } from './feed_cursor.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (raw) await raw.terminate(); });

test('advancing signed movement time preserves two pages over two moves, excludes expired/new publications and keeps the original lease/read revision', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 120, actors: 2, authors: 2, firstExpiresInMillis: 15000 });
  const first = await f.page(false), second = await f.page(false, f.filters, first.next);
  const pages = [first, second]; const original = first.bodyPage.movementToken;
  const move = (token, delta) => f.step({ mode: 'recenter', token,
    point: { latitude: f.point.latitude + delta, longitude: f.point.longitude }, cold: false });
  const retain = (page, movementToken) => f.step({ mode: 'movement-state', token: page.bodyPage.token,
    movementToken, ids: page.bodyPage.rows.map(row => row.id) });
  f.now += 3000;
  const moved = await move(original, .004);
  for (const page of pages) assert.equal((await retain(page, moved.bodyPage.movementToken)).rows.length, 50);
  f.now += 1000;
  const late = await f.publish(f.author, 'advancing-time-late');
  f.now += 16000;
  const movedAgain = await move(moved.bodyPage.movementToken, .008);
  assert(!movedAgain.bodyPage.rows.some(row => row.id === late.shoutId));
  const retained = (await Promise.all(pages.map(page => retain(page, movedAgain.bodyPage.movementToken)))).flatMap(value => value.rows);
  assert.equal(retained.length, 99);
  assert(!retained.some(row => row.id === f.rows[0].id || row.id === late.shoutId));
  // Even a server-signed proof cannot substitute a different reading view.
  const codec = feedCursorCodec({ key: createHmac('sha256', f.key).update('shoutout-b4-movement-v1').digest() });
  const scope = { uid: f.viewer, project: raw.projectId, now: f.now };
  const parsed = codec.decode(movedAgain.bodyPage.movementToken, scope);
  const signed = (context, overrides = {}) => codec.start({ uid: f.viewer, project: raw.projectId,
    readTime: parsed.readTime, now: parsed.startedAt, context, ...overrides });
  for (const [field, value] of Object.entries({ radiusKm: 1, order: 'newest', category: 'Other',
    readPolicy: 'other', readRevision: (parsed.context.snapshot.context.readRevision ?? 0) + 1 })) {
    const changed = { ...parsed.context, snapshot: { ...parsed.context.snapshot,
      context: { ...parsed.context.snapshot.context, [field]: value } } };
    await assert.rejects(retain(first, signed(changed)), error => error.code === 'invalid-argument', field);
  }
  for (const context of [
    { ...parsed.context, binding: { ...parsed.context.binding, generation: 'foreign-generation' } },
    { ...parsed.context, binding: { ...parsed.context.binding, incarnation: [0, 0] } },
    { ...parsed.context, snapshot: { ...parsed.context.snapshot, readTime: [0, 0] } },
    { ...parsed.context, startedAt: parsed.context.startedAt + 1 },
    { ...parsed.context, expiresAt: parsed.context.expiresAt + 1 },
  ]) await assert.rejects(retain(first, signed(context)), error => error.code === 'invalid-argument');
  for (const overrides of [{ uid: 'foreign-viewer' }, { project: 'foreign-project' }]) {
    await assert.rejects(retain(first, signed(parsed.context, overrides)), error => error.code === 'invalid-argument');
  }
  f.now = parsed.expiresAt + 1;
  await assert.rejects(retain(first, movedAgain.bodyPage.movementToken));
});
