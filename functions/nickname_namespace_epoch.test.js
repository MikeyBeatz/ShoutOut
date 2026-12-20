import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialNicknameNamespaceTransition, nicknameNamespaceCheckpoint, nicknameNamespaceMutationPatch, prepareNicknameNamespaceMutation } from './nickname_namespace_epoch.js';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
const control = () => ({ schemaVersion: 1, mode: 'paused', normalizationVersion: nicknameNormalizationVersion,
  registrationCancellationVersion: 1, namespaceRevision: 0, coverageAudited: false,
  transition: initialNicknameNamespaceTransition('a'.repeat(64), 0) });
test('namespace bookkeeping is inactive without a new control protocol', () => {
  assert.equal(nicknameNamespaceMutationPatch(null), null);
  assert.equal(nicknameNamespaceMutationPatch({ schemaVersion: 1, mode: 'ready' }), null);
});
test('an external mutation invalidates all three partial scans without changing cancellation capability', () => {
  const current = control();current.transition.cursors.users = 'earlier';current.transition.counts.users = 50;
  current.transition.done.publicProfiles = true;current.transition.issues = 2;
  current.transition.kinds.current = 48;current.transition.kinds.issue = 2;
  current.transition.checkpoint = nicknameNamespaceCheckpoint(current.transition);
  const patch = nicknameNamespaceMutationPatch(current);
  assert.deepEqual(patch.transition, initialNicknameNamespaceTransition('a'.repeat(64), 1));
  assert.equal(patch.coverageAudited, false);assert.equal(current.registrationCancellationVersion, 1);
  const next = nicknameNamespaceMutationPatch({ ...current, ...patch });
  assert.equal(next.namespaceRevision, 2);assert.equal(next.transition.epoch, 2);
});
test('ready and paused changes preserve baseline counts while invalidating a stale operational checkpoint', () => {
  for (const phase of ['ready', 'paused']) {
    const current = control();current.transition.phase = phase;current.transition.counts.users = 20;
    current.transition.kinds.current = 20;
    if (phase === 'ready') {
      current.mode = 'ready';current.coverageAudited = true;
      current.transition.done = { users: true, publicProfiles: true, nicknames: true };
    }
    current.transition.checkpoint = nicknameNamespaceCheckpoint(current.transition);
    const patch = nicknameNamespaceMutationPatch(current);
    assert.equal(patch.transition.phase, phase);assert.equal(patch.transition.counts.users, 20);
    assert.notEqual(patch.transition.checkpoint, current.transition.checkpoint);
    current.transition.cursors.users = 'last';
    current.transition.checkpoint = nicknameNamespaceCheckpoint(current.transition);
    assert.throws(() => nicknameNamespaceMutationPatch(current), /epoch-invalid/);
  }
});
test('a recomputed hash cannot conceal malformed scan bookkeeping from a namespace writer', () => {
  for (const alter of [x => x.transition.counts.users = -1, x => x.transition.kinds.empty = 1,
    x => x.transition.done.nicknames = 'true', x => x.transition.cursors.users = 'wrong/path',
    x => x.transition.counts.extra = 0, x => x.transition.phase = 'ready',
    x => x.transition.previousCheckpoint = 'a'.repeat(64), x => x.registrationCancellationVersion = 2]) {
    const value = control();alter(value);value.transition.checkpoint = nicknameNamespaceCheckpoint(value.transition);
    assert.throws(() => nicknameNamespaceMutationPatch(value), /epoch-invalid/);
  }
});
test('malformed epochs, unknown versions and overflow never silently authorize a namespace mutation', () => {
  for (const alter of [x => x.namespaceRevision = -1, x => x.namespaceRevision = NaN, x => x.transition.epoch = 1,
    x => x.transition.checkpoint = 'b'.repeat(64), x => x.mode = 'unknown', x => x.normalizationVersion = 'future',
    x => { x.namespaceRevision = Number.MAX_SAFE_INTEGER;x.transition = initialNicknameNamespaceTransition('a'.repeat(64), x.namespaceRevision); }]) {
    const value = control();alter(value);assert.throws(() => nicknameNamespaceMutationPatch(value), /epoch-invalid/);
  }
});
test('the prepared hook reads first and stages exactly one update, with no reset during replay', async () => {
  const updates = [], ref = { path: 'nicknameAuthorityControl/current' };
  const snapshot = { exists: true, ref, data: control };
  const tx = { get: async value => { assert.equal(value, ref);return snapshot; }, update: (...args) => updates.push(args) };
  const plan = await prepareNicknameNamespaceMutation(tx, { doc: () => ref });
  assert.equal(updates.length, 0);assert.equal(plan.writes, 1);plan.apply();assert.equal(updates.length, 1);
  assert.equal(updates[0][1].namespaceRevision, 1);
});
