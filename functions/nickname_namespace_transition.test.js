import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { initialNicknameNamespaceTransition, nicknameNamespaceCheckpoint } from './nickname_namespace_epoch.js';
import { buildNicknameNamespaceTransitionPlan, validateNicknameNamespaceTransitionPlan, validateNicknameNamespaceTransitionState,
  beginNicknameNamespaceTransition, stepNicknameNamespaceTransition, finishNicknameNamespaceTransition, pauseNicknameNamespaceTransition } from './nickname_namespace_transition.js';

const plan = () => buildNicknameNamespaceTransitionPlan({ projectId: 'shoutout-rules-test', sourceCommit: 'a'.repeat(40),
  operationKey: 'op1_1700000000_' + 'b'.repeat(32) });
const authority = p => ({ projectId: p.projectId, sourceCommit: p.sourceCommit, compatibleWriterEpoch: 1,
  rulesGateClosed: true, drained: true, emulator: true, live: false });
const control = p => ({ schemaVersion: 1, mode: 'paused', normalizationVersion: nicknameNormalizationVersion,
  registrationCancellationVersion: 1, namespaceRevision: 0, coverageAudited: false, transition: initialNicknameNamespaceTransition(p.digest, 0) });
test('namespace plan fixes the local target, normalization, source budget and write budget', () => {
  const p = plan(), bytes = JSON.stringify(p);assert.equal(p.sourceLimit, 50);assert.equal(p.writeLimit, 450);
  assert.equal(validateNicknameNamespaceTransitionPlan(p), p);assert.equal(JSON.stringify(p), bytes);
  for (const change of [x => x.projectId = 'shoutout-dev-46c81', x => x.projectId = 'shoutout-production-a1b34',
    x => x.sourceCommit = 'invalid', x => x.operationKey = 'legacy', x => x.normalizationVersion = 'unknown', x => x.sourceLimit++,
    x => x.writeLimit++, x => x.digest = 'c'.repeat(64), x => x.foreign = true]) {
    const bad = globalThis.structuredClone(p);change(bad);assert.throws(() => validateNicknameNamespaceTransitionPlan(bad));
  }
});
test('all transition entry points reject absent authority, live targets and fake writer fences before DB access', async () => {
  const original = process.env.FIRESTORE_EMULATOR_HOST;process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  try {
    const p = plan(), db = { projectId: p.projectId, doc() { assert.fail('invalid authority must not access the database'); } };
    for (const operation of [beginNicknameNamespaceTransition, stepNicknameNamespaceTransition, finishNicknameNamespaceTransition, pauseNicknameNamespaceTransition]) {
      for (const opts of [{}, { apply: false }, { approvedDigest: p.digest },
        { apply: true, approvedDigest: p.digest, verifyAuthority: async () => ({ ...authority(p), live: true }) },
        { apply: true, approvedDigest: p.digest, verifyAuthority: async () => ({ ...authority(p), rulesGateClosed: false }) },
        { apply: true, approvedDigest: p.digest, verifyAuthority: async () => ({ ...authority(p), drained: false }) },
        { apply: true, approvedDigest: p.digest, verifyAuthority: async () => ({ ...authority(p), compatibleWriterEpoch: 0 }) },
        { apply: true, approvedDigest: p.digest, verifyAuthority: async () => ({ ...authority(p), sourceCommit: 'c'.repeat(40) }) }]) {
        await assert.rejects(operation(db, p, opts), /local-authority|required|fence-unproved/);
      }
      await assert.rejects(operation({ ...db, projectId: 'shoutout-dev-46c81' }, p,
        { apply: true, approvedDigest: p.digest, verifyAuthority: async () => authority(p) }), /local-authority-required/);
    }
    process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
    await assert.rejects(beginNicknameNamespaceTransition(db, p,
      { apply: true, approvedDigest: p.digest, verifyAuthority: async () => authority(p) }), /local-authority-required/);
  } finally { if (original === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;else process.env.FIRESTORE_EMULATOR_HOST = original; }
});
test('control validation binds the epoch, plan, exact cursors, counts and retained cancellation capability', () => {
  const p = plan(), value = control(p);assert.equal(validateNicknameNamespaceTransitionState(value, p), value.transition);
  for (const change of [x => x.namespaceRevision++, x => x.transition.planDigest = 'c'.repeat(64), x => x.mode = 'ready',
    x => x.registrationCancellationVersion = 0, x => x.transition.counts.users = 1, x => x.transition.kinds.adopt = 1,
    x => x.transition.cursors.users = '../foreign', x => x.transition.checkpoint = 'c'.repeat(64),
    x => x.transition.phase = 'ready', x => x.transition.issues = 1, x => x.transition.previousCheckpoint = 'c'.repeat(64)]) {
    const bad = globalThis.structuredClone(value);change(bad);assert.throws(() => validateNicknameNamespaceTransitionState(bad, p));
  }
  const ready = globalThis.structuredClone(value);ready.mode = 'ready';ready.coverageAudited = true;ready.transition.phase = 'ready';
  for (const key of Object.keys(ready.transition.done)) ready.transition.done[key] = true;
  ready.transition.checkpoint = nicknameNamespaceCheckpoint(ready.transition);validateNicknameNamespaceTransitionState(ready, p);
  ready.coverageAudited = false;assert.throws(() => validateNicknameNamespaceTransitionState(ready, p), /control-changed/);
});
test('each mutating continuation requires a precise expected checkpoint and a bounded source page', async () => {
  const original = process.env.FIRESTORE_EMULATOR_HOST;process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  try {
    const p = plan(), options = { apply: true, approvedDigest: p.digest, verifyAuthority: async () => authority(p) };
    const db = { projectId: p.projectId, doc() { assert.fail('invalid continuation must not access the database'); } };
    for (const operation of [stepNicknameNamespaceTransition, finishNicknameNamespaceTransition, pauseNicknameNamespaceTransition]) {
      for (const expectedCheckpoint of [undefined, '', 'not-a-digest']) await assert.rejects(operation(db, p, { ...options, expectedCheckpoint }), /expected-checkpoint-required/);
    }
    for (const pageSize of [0, -1, 51, 1.5, '50']) await assert.rejects(stepNicknameNamespaceTransition(db, p,
      { ...options, expectedCheckpoint: 'c'.repeat(64), pageSize }), /source-limit/);
  } finally { if (original === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;else process.env.FIRESTORE_EMULATOR_HOST = original; }
});
test('a saved lost-response result must match its source page and audited counts', () => {
  const p = plan(), value = control(p), state = value.transition, previous = state.checkpoint;
  state.cursors.users = 'synthetic_owner';state.counts.users = 1;state.kinds.adopt = 1;state.previousCheckpoint = previous;
  state.checkpoint = nicknameNamespaceCheckpoint(state);
  state.lastStep = { action: 'step', fromCheckpoint: previous, toCheckpoint: state.checkpoint, collection: 'users', pageSize: 1,
    sourceIds: ['synthetic_owner'], result: { processed: 1, writes: 4, kinds: { current: 0, adopt: 1, retained: 0, empty: 0, issue: 0 },
      issues: 0, collection: 'users', epoch: 0 } };
  validateNicknameNamespaceTransitionState(value, p);
  for (const change of [x => x.transition.lastStep.result.processed++, x => x.transition.lastStep.result.epoch++,
    x => x.transition.lastStep.result.kinds.adopt++, x => x.transition.lastStep.sourceIds[0] = 'foreign',
    x => x.transition.lastStep.result.writes = 451, x => x.transition.lastStep.result.arbitrary = true]) {
    const bad = globalThis.structuredClone(value);change(bad);assert.throws(() => validateNicknameNamespaceTransitionState(bad, p), /checkpoint-invalid/);
  }
});
