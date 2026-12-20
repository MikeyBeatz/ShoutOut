// Local, fenced namespace adoption. Never enables a live project or reopens
// legacy client writers; the retained control also pins a compatible rollback.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { canonical } from './feed_block_index.js';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { initialNicknameNamespaceTransition, nicknameNamespaceCheckpoint } from './nickname_namespace_epoch.js';
import { prepareNicknameNamespaceRow } from './nickname_namespace_rows.js';
import { verifyRetainedFixture } from './nickname_retained_fixture.js';

const collections = ['users', 'publicProfiles', 'nicknames'];
const kinds = ['current', 'adopt', 'retained', 'empty', 'issue'];
const fail = reason => { throw Error('nickname-namespace-transition-' + reason); };
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join(',') === [...fields].sort().join(',');
export const nicknameNamespaceTransitionHash = value => createHash('sha256').update(canonical(value)).digest('hex');
export function buildNicknameNamespaceTransitionPlan({ projectId, sourceCommit, operationKey, retainedFixture }) {
  if (projectId !== 'shoutout-rules-test' || !/^[a-f0-9]{40}$/.test(sourceCommit ?? '') ||
      !/^op1_[1-9][0-9]{0,12}_[a-f0-9]{32}$/.test(operationKey ?? '')) fail('plan');
  const body = { schemaVersion: 1, kind: 'nickname-namespace-local-transition', projectId, sourceCommit, operationKey,
    normalizationVersion: nicknameNormalizationVersion, sourceLimit: 50, writeLimit: 450 };
  if (retainedFixture !== undefined) {
    if (!exact(retainedFixture, ['uid', 'proofDigest']) || typeof retainedFixture.uid !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(retainedFixture.uid) || typeof retainedFixture.proofDigest !== 'string' ||
        !hash(retainedFixture.proofDigest)) fail('fixture-plan');
    body.retainedFixture = {uid: retainedFixture.uid, proofDigest: retainedFixture.proofDigest};
  }
  return { ...body, digest: nicknameNamespaceTransitionHash(body) };
}
export function validateNicknameNamespaceTransitionPlan(plan) {
  if (!exact(plan, ['schemaVersion', 'kind', 'projectId', 'sourceCommit', 'operationKey', 'normalizationVersion', 'sourceLimit', 'writeLimit', 'digest',
    ...(plan?.retainedFixture === undefined ? [] : ['retainedFixture'])])) fail('plan');
  const expected = buildNicknameNamespaceTransitionPlan(plan);
  if (canonical(plan) !== canonical(expected)) fail('plan-changed');return plan;
}
export async function authorizeNicknameNamespaceTransition(db, input, options) {
  const plan = validateNicknameNamespaceTransitionPlan(globalThis.structuredClone(input));
  if (plan.retainedFixture) Object.freeze(plan.retainedFixture);
  Object.freeze(plan);
  if (options.apply !== true || options.approvedDigest !== plan.digest || typeof options.verifyAuthority !== 'function' ||
      db?.projectId !== 'shoutout-rules-test' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') fail('local-authority-required');
  const authority = await options.verifyAuthority(plan);
  if (authority?.projectId !== plan.projectId || authority.sourceCommit !== plan.sourceCommit || authority.compatibleWriterEpoch !== 1 ||
      authority.rulesGateClosed !== true || authority.drained !== true || authority.emulator !== true || authority.live !== false) fail('writer-fence-unproved');
  return plan;
}
async function checkFixtureAuthority(plan, options) {
  if (!plan.retainedFixture) return;
  // A separately pinned review and an explicit absent mock Auth record are
  // both required. Errors and undefined responses never mean account absent.
  if (options.reviewedFixtureDigest !== plan.retainedFixture.proofDigest ||
      typeof options.readMockUser !== 'function' || await options.readMockUser(plan.retainedFixture.uid) !== null) fail('fixture-unproved');
}
function now(options) {
  const value = (options.clock ?? (() => new Date()))();
  if (!(value instanceof Date) || !Number.isSafeInteger(value.getTime()) || value.getTime() < 0) fail('clock');return Timestamp.fromDate(value);
}
export function validateNicknameNamespaceTransitionState(control, plan) {
  const state = control?.transition;
  if (control?.schemaVersion !== 1 || !['paused', 'ready'].includes(control.mode) || control.normalizationVersion !== nicknameNormalizationVersion ||
      control.registrationCancellationVersion !== 1 || !Number.isSafeInteger(control.namespaceRevision) || control.namespaceRevision < 0 ||
      !exact(state, ['schemaVersion', 'planDigest', 'phase', 'epoch', 'cursors', 'done', 'counts', 'kinds', 'issues', 'checkpoint', 'previousCheckpoint', 'lastStep']) ||
      state.schemaVersion !== 1 || state.planDigest !== plan.digest || !['building', 'ready', 'paused'].includes(state.phase) ||
      state.epoch !== control.namespaceRevision || !exact(state.cursors, collections) || !exact(state.done, collections) || !exact(state.counts, collections) ||
      !exact(state.kinds, kinds) || !hash(state.checkpoint) || state.checkpoint !== nicknameNamespaceCheckpoint(state) ||
      state.previousCheckpoint !== null && !hash(state.previousCheckpoint)) fail('control-changed');
  for (const collection of collections) {
    const cursor = state.cursors[collection], count = state.counts[collection];
    if (cursor !== null && (typeof cursor !== 'string' || !cursor || cursor.includes('/')) || typeof state.done[collection] !== 'boolean' ||
        !Number.isSafeInteger(count) || count < 0 ||
        (state.phase !== 'building' || count === 0) !== (cursor === null)) fail('checkpoint-invalid');
  }
  if (Object.values(state.kinds).some(count => !Number.isSafeInteger(count) || count < 0) ||
      !Number.isSafeInteger(state.issues) || state.issues !== state.kinds.issue ||
      Object.values(state.counts).reduce((a, b) => a + b, 0) !== Object.values(state.kinds).reduce((a, b) => a + b, 0) ||
      !Number.isSafeInteger(Object.values(state.counts).reduce((a, b) => a + b, 0))) fail('checkpoint-invalid');
  if (state.phase === 'ready' && (control.mode !== 'ready' || control.coverageAudited !== true || state.issues !== 0 || collections.some(name => !state.done[name])) ||
      state.phase !== 'ready' && control.mode !== 'paused') fail('control-changed');
  const last = state.lastStep;
  if (last !== null && (!exact(last, ['action', 'fromCheckpoint', 'toCheckpoint', 'collection', 'pageSize', 'sourceIds', 'result']) ||
      last.action !== ({building: 'step', ready: 'finish', paused: 'pause'})[state.phase] ||
      last.fromCheckpoint !== state.previousCheckpoint || last.toCheckpoint !== state.checkpoint ||
      !hash(last.fromCheckpoint) || !Array.isArray(last.sourceIds) || last.sourceIds.length > plan.sourceLimit ||
      last.sourceIds.some(id => typeof id !== 'string' || !id || id.includes('/')) || new Set(last.sourceIds).size !== last.sourceIds.length ||
      last.action === 'step' && (!collections.includes(last.collection) || !Number.isSafeInteger(last.pageSize) || last.pageSize < 1 || last.pageSize > plan.sourceLimit) ||
      last.action !== 'step' && (last.collection !== null || last.pageSize !== null || last.sourceIds.length !== 0) ||
      !last.result || typeof last.result !== 'object' || Array.isArray(last.result))) fail('checkpoint-invalid');
  if ((last === null) !== (state.previousCheckpoint === null)) fail('checkpoint-invalid');
  if (last) {
    const result = last.result;
    if (last.fromCheckpoint === last.toCheckpoint) fail('checkpoint-invalid');
    if (last.action === 'step') {
      if (!exact(result, ['processed', 'writes', 'kinds', 'issues', 'collection', 'epoch']) ||
          !Number.isSafeInteger(result.processed) || result.processed < 0 || result.processed > last.pageSize ||
          last.sourceIds.length !== result.processed || result.collection !== last.collection || result.epoch !== state.epoch ||
          !Number.isSafeInteger(result.writes) || result.writes < 1 || result.writes > plan.writeLimit || !exact(result.kinds, kinds) ||
          Object.values(result.kinds).some(count => !Number.isSafeInteger(count) || count < 0) ||
          Object.values(result.kinds).reduce((a, b) => a + b, 0) !== result.processed || result.issues !== result.kinds.issue ||
          state.counts[last.collection] < result.processed || kinds.some(kind => state.kinds[kind] < result.kinds[kind]) ||
          result.processed > 0 && state.cursors[last.collection] !== last.sourceIds.at(-1) ||
          result.processed < last.pageSize && state.done[last.collection] !== true) fail('checkpoint-invalid');
    } else if (last.action === 'finish') {
      if (!exact(result, ['ready', 'epoch', 'counts', 'writes']) || result.ready !== true || result.epoch !== state.epoch ||
          canonical(result.counts) !== canonical(state.counts) || result.writes !== 1 || state.phase !== 'ready') fail('checkpoint-invalid');
    } else if (!exact(result, ['paused', 'writes']) || result.paused !== true || result.writes !== 1 || state.phase !== 'paused') fail('checkpoint-invalid');
  }
  return state;
}
function checkpointExpected(options) {
  if (!hash(options.expectedCheckpoint)) fail('expected-checkpoint-required');return options.expectedCheckpoint;
}
function nextState(state, patch, action, result, { collection = null, pageSize = null, sourceIds = [] } = {}) {
  const body = { ...globalThis.structuredClone(state), ...patch, previousCheckpoint: state.checkpoint, lastStep: null };
  if (body.phase !== 'building') body.cursors = {users: null, publicProfiles: null, nicknames: null};
  body.checkpoint = nicknameNamespaceCheckpoint(body);
  body.lastStep = { action, fromCheckpoint: state.checkpoint, toCheckpoint: body.checkpoint, collection, pageSize, sourceIds, result };
  return body;
}
function replay(state, expected, action, pageSize = null) {
  if (state.checkpoint === expected) return null;
  if (state.previousCheckpoint === expected && state.lastStep?.action === action && state.lastStep.pageSize === pageSize &&
      state.lastStep.toCheckpoint === state.checkpoint) return { ...globalThis.structuredClone(state.lastStep.result), replay: true, checkpoint: state.checkpoint };
  fail('checkpoint-changed');
}
export async function beginNicknameNamespaceTransition(db, input, options = {}) {
  const plan = await authorizeNicknameNamespaceTransition(db, input, options), controlRef = db.doc('nicknameAuthorityControl/current');
  await checkFixtureAuthority(plan, options);
  return db.runTransaction(async tx => {
    const stored = await tx.get(controlRef);
    if (plan.retainedFixture) await verifyRetainedFixture(tx, db, plan, now(options));
    if (stored.exists) {
      const state = validateNicknameNamespaceTransitionState(stored.data(), plan);
      return { replay: true, checkpoint: state.checkpoint, phase: state.phase, writes: 0 };
    }
    const createdAt = now(options), transition = initialNicknameNamespaceTransition(plan.digest, 0);
    const control = { schemaVersion: 1, mode: 'paused', normalizationVersion: nicknameNormalizationVersion, registrationCancellationVersion: 1,
      namespaceRevision: 0, coverageAudited: false, transition, createdAt, updatedAt: createdAt };
    validateNicknameNamespaceTransitionState(control, plan);tx.create(controlRef, control);
    return { replay: false, checkpoint: transition.checkpoint, phase: transition.phase, writes: 1 };
  });
}
export async function stepNicknameNamespaceTransition(db, input, options = {}) {
  const plan = await authorizeNicknameNamespaceTransition(db, input, options), expected = checkpointExpected(options), pageSize = options.pageSize ?? plan.sourceLimit;
  await checkFixtureAuthority(plan, options);
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > plan.sourceLimit) fail('source-limit');
  const controlRef = db.doc('nicknameAuthorityControl/current');
  return db.runTransaction(async tx => {
    const control = await tx.get(controlRef), state = validateNicknameNamespaceTransitionState(control.data(), plan);
    const timestamp = now(options);
    const held = plan.retainedFixture ? await verifyRetainedFixture(tx, db, plan, timestamp) : [];
    const previous = replay(state, expected, 'step', pageSize);if (previous) return previous;
    if (state.phase !== 'building' || control.get('mode') !== 'paused') fail('not-building');
    const collection = collections.find(name => !state.done[name]);if (!collection) fail('audit-complete');
    let query = db.collection(collection).orderBy('__name__').limit(pageSize);
    if (state.cursors[collection] !== null) query = query.startAfter(state.cursors[collection]);
    const page = await tx.get(query), prepared = [], added = Object.fromEntries(kinds.map(kind => [kind, 0]));
    let writes = 1;
    // Every row finishes all of its reads before any row queues a write.
    for (const source of page.docs) {
      if (held.includes(source.ref.path)) {
        added.retained++;
        continue;
      }
      const row = await prepareNicknameNamespaceRow(tx, db, { collection, source, planDigest: plan.digest, operationKey: plan.operationKey, now: timestamp });
      if (!kinds.includes(row?.kind) || !Number.isSafeInteger(row.writes) || row.writes < 0 || typeof row.apply !== 'function' ||
          row.kind !== 'adopt' && row.writes !== 0) fail('row-plan-invalid');
      writes += row.writes;if (writes > plan.writeLimit) fail('write-budget');prepared.push(row);added[row.kind]++;
    }
    const patch = { cursors: { ...state.cursors, [collection]: page.docs.at(-1)?.id ?? state.cursors[collection] },
      done: { ...state.done, [collection]: page.size < pageSize }, counts: { ...state.counts, [collection]: state.counts[collection] + page.size },
      kinds: Object.fromEntries(kinds.map(kind => [kind, state.kinds[kind] + added[kind]])), issues: state.issues + added.issue };
    const result = { processed: page.size, writes, kinds: added, issues: added.issue, collection, epoch: state.epoch };
    const transition = nextState(state, patch, 'step', result, { collection, pageSize, sourceIds: page.docs.map(source => source.id) });
    validateNicknameNamespaceTransitionState({ ...control.data(), transition }, plan);
    for (const row of prepared) if (row.kind === 'adopt') row.apply();
    tx.update(controlRef, { transition, coverageAudited: false, updatedAt: timestamp });
    return { ...result, replay: false, checkpoint: transition.checkpoint };
  });
}
export async function finishNicknameNamespaceTransition(db, input, options = {}) {
  const plan = await authorizeNicknameNamespaceTransition(db, input, options), expected = checkpointExpected(options), controlRef = db.doc('nicknameAuthorityControl/current');
  await checkFixtureAuthority(plan, options);
  return db.runTransaction(async tx => {
    const control = await tx.get(controlRef), state = validateNicknameNamespaceTransitionState(control.data(), plan);
    if (plan.retainedFixture) await verifyRetainedFixture(tx, db, plan, now(options));
    const previous = replay(state, expected, 'finish');if (previous) return previous;
    if (state.phase !== 'building' || state.issues !== 0 || collections.some(name => !state.done[name])) fail('coverage-incomplete');
    const result = { ready: true, epoch: state.epoch, counts: globalThis.structuredClone(state.counts), writes: 1 };
    const transition = nextState(state, { phase: 'ready' }, 'finish', result), next = { ...control.data(), mode: 'ready', coverageAudited: true, transition };
    validateNicknameNamespaceTransitionState(next, plan);
    tx.update(controlRef, { mode: 'ready', coverageAudited: true, transition, updatedAt: now(options) });
    return { ...result, replay: false, checkpoint: transition.checkpoint };
  });
}
export async function pauseNicknameNamespaceTransition(db, input, options = {}) {
  const plan = await authorizeNicknameNamespaceTransition(db, input, options), expected = checkpointExpected(options), controlRef = db.doc('nicknameAuthorityControl/current');
  return db.runTransaction(async tx => {
    const control = await tx.get(controlRef), state = validateNicknameNamespaceTransitionState(control.data(), plan);
    const previous = replay(state, expected, 'pause');if (previous) return previous;
    if (state.phase === 'paused') return { paused: true, replay: true, checkpoint: state.checkpoint, writes: 0 };
    const result = { paused: true, writes: 1 }, transition = nextState(state, { phase: 'paused' }, 'pause', result);
    validateNicknameNamespaceTransitionState({ ...control.data(), mode: 'paused', coverageAudited: false, transition }, plan);
    tx.update(controlRef, { mode: 'paused', coverageAudited: false, transition, updatedAt: now(options) });
    return { ...result, replay: false, checkpoint: transition.checkpoint };
  });
}
