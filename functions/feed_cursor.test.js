import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import { feedCursorCodec, InvalidFeedCursor } from './feed_cursor.js';
import { feedSessionLifetimeMillis as hour, FeedSessionExpired } from './feed_session_policy.js';
const scope = { uid: 'actor', project: 'shoutout-rules-test', now: 1000000 };
const start = { ...scope, readTime: { seconds: 1000, nanoseconds: 123000 },
  context: { point: { latitude: 50.08, longitude: 14.44 }, radiusKm: 20, order: 'nearest', roots: [{ hash: 'a'.repeat(64), cell: 'u2fp' }] },
  position: { phase: 'preparing' } };

test('signed context survives a new codec instance without any per-user server state', () => {
  const key = randomBytes(32), token = feedCursorCodec({ key }).start(start);
  const decoded = feedCursorCodec({ key }).decode(token, scope);
  assert.deepEqual(decoded.context, start.context); assert.deepEqual(decoded.readTime, start.readTime);
  assert.deepEqual(decoded.position, start.position);
});
test('payload/signature tampering, wrong key and cross-account/project cursors are refused', () => {
  const codec = feedCursorCodec({ key: randomBytes(32) }), token = codec.start(start);
  const parts = token.split('.');
  const modified = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); modified.context.radiusKm = 50;
  const tampered = `f1.${Buffer.from(JSON.stringify(modified)).toString('base64url')}.${parts[2]}`;
  for (const bad of [tampered, token.slice(0, -5), 'f1.%not-json%.invalid', token + '.extra']) assert.throws(() => codec.decode(bad, scope), InvalidFeedCursor);
  assert.throws(() => feedCursorCodec({ key: randomBytes(32) }).decode(token, scope), InvalidFeedCursor);
  assert.throws(() => codec.decode(token, { ...scope, uid: 'another' }), InvalidFeedCursor);
  assert.throws(() => codec.decode(token, { ...scope, project: 'another-project' }), InvalidFeedCursor);
});
test('continuation cannot renew the fixed deadline or replace its original context', () => {
  const codec = feedCursorCodec({ key: randomBytes(32) }), original = codec.start(start);
  const token = codec.advance(original, { phase: 'page', after: ['last-id'], uid: 'another', expiresAt: scope.now + 2 * hour }, { ...scope, now: scope.now + hour - 1 });
  const decoded = codec.decode(token, { ...scope, now: scope.now + hour - 1 });
  assert.equal(decoded.uid, scope.uid); assert.equal(decoded.expiresAt, scope.now + hour);
  assert.deepEqual(decoded.context, start.context);
  assert.throws(() => codec.decode(token, { ...scope, now: scope.now + hour }), FeedSessionExpired);
  assert.throws(() => codec.advance(token, {}, { ...scope, now: scope.now + hour }), FeedSessionExpired);
});
test('work envelope size is bounded and constructor copies key bytes', () => {
  const key = randomBytes(32), original = Buffer.from(key), codec = feedCursorCodec({ key, maximumBytes: 1024 });
  const token = codec.start(start); key.fill(0);
  assert.equal(feedCursorCodec({ key: original }).decode(token, scope).uid, scope.uid);
  assert.throws(() => codec.start({ ...start, position: { data: 'x'.repeat(2000) } }), /feed-cursor-too-large/);
  assert.throws(() => codec.decode('x'.repeat(1025), scope), InvalidFeedCursor);
});
test('invalid clocks and malformed snapshot precision fail closed', () => {
  const codec = feedCursorCodec({ key: randomBytes(32) });
  for (const invalid of [{ ...start, now: NaN }, { ...start, now: -1 }, { ...start, readTime: { seconds: 1000, nanoseconds: 1 } }]) {
    assert.throws(() => codec.start(invalid), InvalidFeedCursor);
  }
  assert.throws(() => codec.decode(codec.start(start), { ...scope, now: scope.now - 1 }), InvalidFeedCursor);
});

test('a snapshot captured earlier cannot acquire a fresh hour of database history', () => {
  const codec = feedCursorCodec({ key: randomBytes(32) });
  const now = scope.now + 600000;
  const body = codec.decode(codec.start({ ...start, now }), { ...scope, now });
  assert.equal(body.expiresAt, scope.now + hour);
  assert.throws(() => codec.start({ ...start, now: scope.now + hour }), FeedSessionExpired);
});

test('compact proofs preserve f1 scope, deadline and compatibility when emission is off', () => {
  const key = randomBytes(32), legacy = feedCursorCodec({ key }), compact = feedCursorCodec({ key, compact: true });
  const old = legacy.start(start), small = compact.start(start);
  assert(old.startsWith('f1.')); assert(small.startsWith('f2.'));
  assert.deepEqual(legacy.decode(small, scope), compact.decode(old, scope));
  const next = compact.advance(old, { phase: 'page' }, scope);
  assert.equal(legacy.decode(next, scope).expiresAt, scope.now + hour);
  for (const codec of [legacy, compact]) {
    assert.throws(() => codec.decode(small, { ...scope, uid: 'wrong' }), InvalidFeedCursor);
    assert.throws(() => codec.decode(small, { ...scope, project: 'another-project' }), InvalidFeedCursor);
    assert.throws(() => codec.decode(small, { ...scope, now: scope.now + hour }), FeedSessionExpired);
  }
  assert.throws(() => feedCursorCodec({ key: randomBytes(32) }).decode(small, scope), InvalidFeedCursor);
});

test('authenticated compact envelopes reject bombs, junk, invalid data and tampering within original budget', () => {
  const key = randomBytes(32), codec = feedCursorCodec({ key, compact: true, maximumBytes: 1024 });
  const signed = bytes => {
    const content = `f2.${bytes.toString('base64url')}`;
    return `${content}.${createHmac('sha256', key).update(content).digest('base64url')}`;
  };
  const old = feedCursorCodec({ key }).decode(feedCursorCodec({ key }).start(start), scope);
  const payload = deflateRawSync(Buffer.from(JSON.stringify(old)));
  for (const bytes of [deflateRawSync(Buffer.alloc(1024 * 1024)), payload.subarray(0, -1),
    Buffer.concat([payload, Buffer.from('junk')]), deflateRawSync(Buffer.from('not json')), Buffer.from('invalid')]) {
    assert.throws(() => codec.decode(signed(bytes), scope), InvalidFeedCursor);
  }
  const valid = codec.start(start), parts = valid.split('.');
  assert.throws(() => codec.decode(`f1.${parts[1]}.${parts[2]}`, scope), InvalidFeedCursor);
  assert.throws(() => codec.decode(`${valid.slice(0, -10)}tampered12`, scope), InvalidFeedCursor);
  assert.throws(() => codec.start({ ...start, position: { data: 'x'.repeat(10000) } }), /feed-cursor-too-large/);
  assert.throws(() => codec.decode('f2.' + 'x'.repeat(1025), scope), InvalidFeedCursor);
});
