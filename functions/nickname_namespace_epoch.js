// Shared transaction fence for namespace changes. No Function or live control
// is created here. An absent control preserves the existing runtime behavior.
import { createHash } from 'node:crypto';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
const collections = ['users', 'publicProfiles', 'nicknames'];
const kinds = ['current', 'adopt', 'retained', 'empty', 'issue'];
const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join(',') === [...fields].sort().join(',');
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
const count = value => Number.isSafeInteger(value) && value >= 0;
const canonical = value => JSON.stringify(value, (_, row) => row && typeof row === 'object' && !Array.isArray(row)
  ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row);
export const nicknameNamespaceHash = value => createHash('sha256').update(canonical(value)).digest('hex');
export function nicknameNamespaceCheckpoint(transition) {
  const body = { ...transition };delete body.checkpoint;delete body.previousCheckpoint;delete body.lastStep;
  return nicknameNamespaceHash(body);
}
export function initialNicknameNamespaceTransition(planDigest, epoch) {
  if (!/^[a-f0-9]{64}$/.test(planDigest ?? '') || !Number.isSafeInteger(epoch) || epoch < 0) throw Error('nickname-namespace-epoch-invalid');
  const state = { schemaVersion: 1, planDigest, phase: 'building', epoch,
    cursors: Object.fromEntries(collections.map(name => [name, null])),
    done: Object.fromEntries(collections.map(name => [name, false])),
    counts: Object.fromEntries(collections.map(name => [name, 0])),
    kinds: Object.fromEntries(kinds.map(name => [name, 0])), issues: 0 };
  return { ...state, checkpoint: nicknameNamespaceCheckpoint(state), previousCheckpoint: null, lastStep: null };
}
export function nicknameNamespaceMutationPatch(control) {
  // Old prepared control records have no namespace transition. They do not
  // become a new audit or receive a guessed protocol version through this hook.
  if (!control || control.transition === undefined && control.namespaceRevision === undefined) return null;
  const state = control.transition, revision = control.namespaceRevision;
  if (control.schemaVersion !== 1 || !['paused', 'ready'].includes(control.mode) ||
      control.normalizationVersion !== nicknameNormalizationVersion || control.registrationCancellationVersion !== 1 || !count(revision) ||
      !exact(state, ['schemaVersion', 'planDigest', 'phase', 'epoch', 'cursors', 'done', 'counts', 'kinds', 'issues', 'checkpoint', 'previousCheckpoint', 'lastStep']) ||
      state.schemaVersion !== 1 || state.epoch !== revision || !['building', 'ready', 'paused'].includes(state.phase) ||
      !hash(state.planDigest) || !hash(state.checkpoint) || state.checkpoint !== nicknameNamespaceCheckpoint(state) ||
      !exact(state.cursors, collections) || !exact(state.done, collections) || !exact(state.counts, collections) || !exact(state.kinds, kinds) ||
      collections.some(name => !count(state.counts[name]) || typeof state.done[name] !== 'boolean' ||
        (state.cursors[name] !== null && (typeof state.cursors[name] !== 'string' || !state.cursors[name] || state.cursors[name].includes('/'))) ||
        (state.phase !== 'building' || state.counts[name] === 0) !== (state.cursors[name] === null)) ||
      (state.phase !== 'building' && state.lastStep !== null &&
        (state.lastStep.action !== (state.phase === 'ready' ? 'finish' : 'pause') ||
        !Array.isArray(state.lastStep.sourceIds) || state.lastStep.sourceIds.length !== 0)) ||
      Object.values(state.kinds).some(value => !count(value)) || !count(state.issues) || state.issues !== state.kinds.issue ||
      !count(Object.values(state.counts).reduce((a, b) => a + b, 0)) ||
      Object.values(state.counts).reduce((a, b) => a + b, 0) !== Object.values(state.kinds).reduce((a, b) => a + b, 0) ||
      (state.phase === 'ready' ? control.mode !== 'ready' || control.coverageAudited !== true || state.issues !== 0 || collections.some(name => !state.done[name])
        : control.mode !== 'paused') ||
      (state.lastStep === null) !== (state.previousCheckpoint === null) ||
      (state.lastStep !== null && (!hash(state.previousCheckpoint) || state.lastStep.fromCheckpoint !== state.previousCheckpoint || state.lastStep.toCheckpoint !== state.checkpoint)) ||
      !Number.isSafeInteger(revision + 1)) throw Error('nickname-namespace-epoch-invalid');
  const next = revision + 1;
  if (state.phase === 'building') return { namespaceRevision: next, coverageAudited: false,
    transition: initialNicknameNamespaceTransition(state.planDigest, next) };
  const transition = { ...state, epoch: next, previousCheckpoint: null, lastStep: null };
  transition.checkpoint = nicknameNamespaceCheckpoint(transition);
  return { namespaceRevision: next, transition };
}
export async function prepareNicknameNamespaceMutation(tx, db, { control = null } = {}) {
  const snapshot = control ?? await tx.get(db.doc('nicknameAuthorityControl/current'));
  const patch = nicknameNamespaceMutationPatch(snapshot.exists ? snapshot.data() : null);
  return patch ? { writes: 1, apply: () => tx.update(snapshot.ref, patch) } : null;
}
