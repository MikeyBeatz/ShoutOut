// Inactive transition kernel. No credentials, subprocesses, SDK initialization,
// network transport, deployment entry point, or live CLI is supplied here.
import {createHash} from 'node:crypto';
import {registrationDevPolicy, registrationDevTarget, registrationDevResources, registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {openRegistrationJournal} from './registration_protection_journal.mjs';

const canonical = value => JSON.stringify(value, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x);
export const registrationTransitionDigest = value => createHash('sha256').update(canonical(value)).digest('hex');
export const registrationSnapshotDigest = snapshot => {
  const {observedAt: _, ...state} = snapshot;return registrationTransitionDigest(state);
};
const equal = (a, b) => canonical(a) === canonical(b);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && equal(Object.keys(value).sort(), [...keys].sort());
const target = registrationDevTarget;
const resources = registrationDevResources;
const endpointUri = registrationDevEndpointUri;
const commands = ['install', 'stage', 'arm', 'attach', 'pause', 'detach', 'seal', 'remove-endpoint'];
const safety = ['detach', 'pause', 'seal', 'remove-endpoint'];
const fail = reason => {throw Error('registration-transition-' + reason);};
// Only trusted in-process adapters construct this before invoking any mutation.
export class RegistrationGuardNotSent extends Error {
  constructor(reason = 'preflight') {super('registration-not-sent-' + (/^[a-z0-9-]{1,140}$/.test(reason) ? reason : 'preflight'));}
}

function inventory(snapshot, now, restoring = false, window = false) {
  const partial = restoring && window && snapshot?.providerInventoryComplete === false && snapshot.providers === null;
  if (!snapshot || snapshot.projectId !== target.projectId || snapshot.number !== target.number ||
      !Number.isSafeInteger(snapshot.observedAt) || snapshot.observedAt > now || now - snapshot.observedAt > 60000 ||
      !hash(snapshot.protectedDigest) || !restoring && (snapshot.emailMode !== 'OFF' || snapshot.appCheckMode !== 'OFF') ||
      !partial && (!Array.isArray(snapshot.providers) || !snapshot.providers.includes('password') ||
      !equal(snapshot.providers, [...new Set(snapshot.providers)].sort()) ||
      !restoring && snapshot.providers.some(p => !['password', 'google.com'].includes(p)))) fail('inventory');
}
function release(proof) {
  if (!exact(proof, ['sourceCommit', 'artifactDigest', 'operatorDigest', 'ci']) ||
      !exact(proof.ci, ['headSha', 'status', 'conclusion', 'full', 'runId']) ||
      !sha(proof.sourceCommit) || !hash(proof.artifactDigest) || !hash(proof.operatorDigest) ||
      proof.ci?.headSha !== proof.sourceCommit || proof.ci?.status !== 'completed' || proof.ci?.conclusion !== 'success' ||
      proof.ci?.full !== true || !/^[1-9][0-9]{0,19}$/.test(String(proof.ci?.runId))) fail('release');
}
export function makeRegistrationGuardTransitionPlan({snapshot, release: proof, scopeId, keyFingerprint, exclusiveAdministration = false, now = Date.now()}) {
  inventory(snapshot, now);release(proof);
  if (snapshot.hook !== null || snapshot.endpoint !== null || snapshot.installation !== null) fail('baseline-not-empty');
  const policy = registrationDevPolicy({scopeId, keyFingerprint});
  if (typeof exclusiveAdministration !== 'boolean') fail('administration-ack');
  const plan = {schemaVersion: exclusiveAdministration ? 2 : 1, kind: 'registration-guard-dev-candidate', target, policy, release: proof,
    baseline: {protectedDigest: snapshot.protectedDigest, providers: snapshot.providers},
    endpointUri, resources, createdAt: now, expiresAt: now + 1800000,
    ...(exclusiveAdministration ? {administrativeWindow: {mode: 'exclusive-admin-window', operatorDigest: proof.operatorDigest, acknowledgedAt: now}} : {})};
  return validateRegistrationGuardTransitionPlan(JSON.parse(canonical({...plan, digest: registrationTransitionDigest(plan)})));
}
export function validateRegistrationGuardTransitionPlan(plan) {
  const window = plan?.schemaVersion === 2;
  if (!exact(plan, ['schemaVersion', 'kind', 'target', 'policy', 'release', 'baseline', 'endpointUri', 'resources', 'createdAt', 'expiresAt', 'digest', ...(window ? ['administrativeWindow'] : [])]) ||
      !exact(plan.baseline, ['protectedDigest', 'providers']) || ![1, 2].includes(plan.schemaVersion) || plan.kind !== 'registration-guard-dev-candidate' ||
      !equal(plan.target, target) || plan.endpointUri !== endpointUri || !equal(plan.resources, resources) ||
      !Number.isSafeInteger(plan.createdAt) || plan.createdAt < 0 || plan.expiresAt !== plan.createdAt + 1800000 ||
      !equal(plan.policy, registrationDevPolicy(plan.policy))) fail('plan');
  release(plan.release);
  if (window && (!exact(plan.administrativeWindow, ['mode', 'operatorDigest', 'acknowledgedAt']) ||
      plan.administrativeWindow.mode !== 'exclusive-admin-window' || plan.administrativeWindow.operatorDigest !== plan.release.operatorDigest ||
      plan.administrativeWindow.acknowledgedAt !== plan.createdAt)) fail('administration-ack');
  inventory({...target, ...plan.baseline, observedAt: plan.createdAt, emailMode: 'OFF', appCheckMode: 'OFF'}, plan.createdAt);
  const {digest, ...body} = plan;
  if (digest !== registrationTransitionDigest(body)) fail('plan-digest');
  return plan;
}
export const registrationInstallationProof = plan => ({planDigest: validateRegistrationGuardTransitionPlan(plan).digest,
  sourceCommit: plan.release.sourceCommit, artifactDigest: plan.release.artifactDigest});
export function validateRegistrationGuardSteady(value, plan) {
  if (!exact(value, ['version', 'planDigest', 'releaseDigest', 'phase', 'preparedAt', 'completedAt', 'pilotDigest', 'workerDigest']) ||
      value.version !== 1 || value.planDigest !== plan.digest || value.releaseDigest !== registrationTransitionDigest(plan.release) ||
      !['prepared', 'active', 'withdrawn'].includes(value.phase) || !Number.isSafeInteger(value.preparedAt) || value.preparedAt < plan.createdAt || value.preparedAt >= plan.expiresAt ||
      !hash(value.pilotDigest) || !hash(value.workerDigest) || value.completedAt !== null && (!Number.isSafeInteger(value.completedAt) || value.completedAt < value.preparedAt) ||
      value.phase === 'prepared' && value.completedAt !== null ||
      value.phase !== 'prepared' && value.completedAt === null) fail('steady-state');
  return value;
}
function endpointMatches(endpoint, plan) {
  return endpoint && equal(endpoint, {uri: plan.endpointUri, artifactDigest: plan.release.artifactDigest,
    keyFingerprint: plan.policy.keyFingerprint, resources: plan.resources, transport: 'https-with-sdk-blocking-verifier',
    ...(plan.schemaVersion === 2 ? {policy: plan.policy} : {})});
}
function owned(snapshot, plan, command, now) {
  inventory(snapshot, now, safety.includes(command), plan.schemaVersion === 2);
  if (!safety.includes(command) && !equal(snapshot.providers, plan.baseline.providers)) fail('provider-drift');
  if (!safety.includes(command) && snapshot.protectedDigest !== plan.baseline.protectedDigest) fail('protected-drift');
  if (snapshot.hook !== null && snapshot.hook !== plan.endpointUri) fail('foreign-hook');
  const authOnly = plan.schemaVersion === 2 && command === 'detach' && snapshot.providerInventoryComplete === false &&
    equal(snapshot.endpoint, {observation: 'not-read-for-auth-detach'}) && equal(snapshot.installation, {observation: 'not-read-for-auth-detach'});
  if (!authOnly && snapshot.endpoint !== null && !endpointMatches(snapshot.endpoint, plan)) fail('endpoint-drift');
  if (!authOnly && snapshot.installation !== null && (!equal(snapshot.installation.proof, registrationInstallationProof(plan)) ||
      !['paused', 'enforce'].includes(snapshot.installation.mode) || typeof snapshot.installation.retired !== 'boolean')) fail('installation-drift');
}
function stateJournal(value, plan) {
  if (!value) return {version: 1, planDigest: plan.digest, pending: null, receipts: [], stopped: false, closed: false};
  if (value.version !== 1 || value.planDigest !== plan.digest || typeof value.stopped !== 'boolean' || typeof value.closed !== 'boolean' ||
      !Array.isArray(value.receipts) || value.receipts.length > 32 || value.receipts.some((r, i) => r.sequence !== i + 1 || !commands.includes(r.command) || !Number.isSafeInteger(r.at))) fail('journal');
  if (value.pending !== null && (!commands.includes(value.pending?.command) || value.pending.sequence !== value.receipts.length + 1 ||
      !Number.isSafeInteger(value.pending.startedAt))) fail('pending');
  return value;
}
function effectVisible(command, s) {
  switch (command) {
    case 'install': return !!s.installation;
    case 'stage': return !!s.endpoint;
    case 'arm': return s.installation?.mode === 'enforce';
    case 'attach': return s.hook === endpointUri;
    case 'pause': return s.installation?.mode === 'paused';
    case 'detach': return s.hook === null;
    case 'seal': return s.installation?.retired === true;
    case 'remove-endpoint': return s.endpoint === null;
  }
}
function achieved(command, s) {
  if (!effectVisible(command, s)) return false;
  const live = s.installation && !s.installation.retired;
  switch (command) {
    case 'install': return !!live && s.installation.mode === 'paused' && !s.endpoint && !s.hook;
    case 'stage': return !!live && s.installation.mode === 'paused' && !s.hook;
    case 'arm': return !!live && !!s.endpoint && !s.hook;
    case 'attach': return !!live && !!s.endpoint && s.installation.mode === 'enforce';
    case 'seal': return s.installation.mode === 'paused' && !s.hook;
    case 'remove-endpoint': return s.installation?.retired === true && !s.hook;
    default: return true;
  }
}
function prerequisites(command, s, journal) {
  const installed = s.installation && !s.installation.retired;
  if (journal.closed && !safety.includes(command)) fail('closed');
  if (s.installation?.retired && !safety.includes(command)) fail('retired');
  switch (command) {
    case 'install': if (s.hook || s.endpoint) fail('install-order');break;
    case 'stage': if (!installed || s.hook || s.installation.mode !== 'paused') fail('stage-order');break;
    case 'arm': if (!installed || !s.endpoint || s.hook) fail('arm-order');break;
    case 'attach': if (!installed || !s.endpoint || s.installation.mode !== 'enforce') fail('attach-order');break;
    case 'pause': if (!installed) fail('pause-order');break;
    case 'detach': break;
    case 'seal': if (s.hook || !s.installation || s.installation.mode !== 'paused') fail('seal-order');break;
    case 'remove-endpoint': if (s.hook || !s.installation?.retired) fail('remove-order');break;
  }
}
export function assertRegistrationGuardActiveSnapshot(snapshot, input, now) {
  const plan = validateRegistrationGuardTransitionPlan(input);owned(snapshot, plan, 'attach', now);
  if (!achieved('attach', snapshot)) fail('active-state-required');return true;
}
export function assertRegistrationGuardPreparedSnapshot(snapshot, input, now) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (!Number.isSafeInteger(now) || now < plan.createdAt || now >= plan.expiresAt) fail('prepared-state-required');
  owned(snapshot, plan, 'arm', now);
  if (snapshot.hook !== null || !snapshot.endpoint || snapshot.installation?.mode !== 'paused' || snapshot.installation.retired !== false) fail('prepared-state-required');
  return true;
}

// Callers must hold the existing process-locked, fsynced journal for the entire
// step. Reopening never replays an uncertain mutation: reconcile its poststate.
export async function stepRegistrationGuardTransition({plan: input, store, adapter, command, clock = Date.now}) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (plan.schemaVersion === 2 && (adapter.consistency !== 'exclusive-admin-window' || adapter.windowDigest !== plan.digest) ||
      plan.schemaVersion === 1 && adapter.consistency === 'exclusive-admin-window') fail('write-consistency');
  if (!commands.includes(command)) fail('command');
  let journal = stateJournal(await store.load(), plan);
  const begun = clock();
  if (!Number.isSafeInteger(begun) || begun < plan.createdAt) fail('clock');
  const context = {command, restoring: safety.includes(command)};
  const snapshot = await adapter.inspect(plan, context);
  const now = clock();
  if (!Number.isSafeInteger(now) || now < begun) fail('clock');
  owned(snapshot, plan, command, now);
  if (now >= plan.expiresAt && !journal.stopped) {
    journal = {...journal, stopped: true};await store.save(journal);
  }
  const pending = journal.pending;
  if (pending) {
    // Unknown resource observations never settle a pending DB/deployment action.
    // They are usable only to remove this exact owned Auth URI.
    if (snapshot.endpoint?.observation === 'not-read-for-auth-detach' && !['attach', 'detach'].includes(pending.command)) fail('pending-resource-unverified');
    if (pending.command !== command && command !== 'detach') fail('pending-other-command');
    if (pending.command === command) {
      if (!achieved(command, snapshot)) fail('uncertain-operation');
      journal = {...journal, pending: null, closed: journal.closed || command === 'seal',
        receipts: [...journal.receipts, {sequence: pending.sequence, command, at: now, reconciled: true}]};
      await store.save(journal);return {reconciled: true, command};
    }
    // Absence is not proof that a timed-out attach cannot commit later. Only
    // detach after its committed poststate is actually visible.
    if (!effectVisible(pending.command, snapshot)) fail('pending-operation-unsettled');
    journal = {...journal, pending: null, stopped: true,
      receipts: [...journal.receipts, {sequence: pending.sequence, command: pending.command, at: now, reconciled: true}]};
    await store.save(journal);
  }
  if ((journal.stopped || now >= plan.expiresAt) && !safety.includes(command)) fail('stopped-or-expired');
  if (command === 'pause' && snapshot.hook !== null && (journal.stopped || now >= plan.expiresAt)) fail('detach-before-pause');
  if (plan.schemaVersion === 2 && command === 'remove-endpoint' && snapshot.hook === null && snapshot.endpoint === null && snapshot.installation === null) {
    if (journal.receipts.some(receipt => receipt.cancelledBeforeSend !== true)) fail('empty-state-unproven');
    await store.save({...journal, stopped: true, closed: true});return {emptyClosed: true, command};
  }
  prerequisites(command, snapshot, journal);
  if (achieved(command, snapshot)) return {unchanged: true, command};
  // Prerequisite deployments have a separate durable ledger. In particular,
  // a worker failure must not mark the still-unsent guard as pending.
  if (command === 'stage' && adapter.prepare) await adapter.prepare(command, plan);
  if (journal.receipts.length >= 32) fail('journal-limit');
  journal = {...journal, pending: {sequence: journal.receipts.length + 1, command, startedAt: now}};
  await store.save(journal); // Required before any external/database mutation.
  let latest = stateJournal(await store.load(), plan);
  if (!equal(latest.pending, journal.pending) || !equal(latest.receipts, journal.receipts)) fail('checkpoint-drift');
  const sentAt = clock();
  if (!Number.isSafeInteger(sentAt) || sentAt < now) fail('clock');
  if (!safety.includes(command) && (latest.stopped || sentAt >= plan.expiresAt)) {
    await store.save({...latest, stopped: true, pending: null,
      receipts: [...latest.receipts, {sequence: journal.pending.sequence, command, at: sentAt, cancelledBeforeSend: true}]});
    fail(latest.stopped ? 'stopped-before-mutation' : 'expired-before-mutation');
  }
  // v1 retains its atomic model. v2 explicitly uses a human-exclusive Auth
  // window with locked local operators and fresh pre/post checks, not CAS.
  try {await adapter.mutate(command, plan, {expectedDigest: registrationSnapshotDigest(snapshot)});} catch (error) {
    if (plan.schemaVersion === 2 && error instanceof RegistrationGuardNotSent) {
      latest = stateJournal(await store.load(), plan);
      if (!equal(latest.pending, journal.pending) || !equal(latest.receipts, journal.receipts)) fail('checkpoint-drift');
      const at = clock();if (!Number.isSafeInteger(at) || at < sentAt) fail('clock');
      await store.save({...latest, stopped: true, pending: null,
        receipts: [...latest.receipts, {sequence: journal.pending.sequence, command, at, cancelledBeforeSend: true}]});
    }
    throw error;
  }
  const after = await adapter.inspect(plan, context);
  const ended = clock();
  if (!Number.isSafeInteger(ended) || ended < sentAt) fail('clock');
  owned(after, plan, command, ended);
  if (!achieved(command, after)) fail('unconfirmed-poststate');
  if (ended >= plan.expiresAt && !safety.includes(command)) fail('expired-after-mutation');
  latest = stateJournal(await store.load(), plan);
  if (!equal(latest.pending, journal.pending) || !equal(latest.receipts, journal.receipts)) fail('checkpoint-drift');
  if (latest.stopped && !safety.includes(command)) fail('stopped-after-mutation');
  journal = {...latest, pending: null, closed: latest.closed || command === 'seal',
    receipts: [...journal.receipts, {sequence: journal.pending.sequence, command, at: ended}]};
  await store.save(journal);
  return {completed: true, command};
}

export async function stopRegistrationGuardTransition({plan, store}) {
  validateRegistrationGuardTransitionPlan(plan);
  const journal = stateJournal(await store.load(), plan);
  await store.save({...journal, stopped: true});
}

export async function runRegistrationGuardTransition({file, allowedRoot, recover = false, ...options}) {
  const store = openRegistrationJournal(file, {allowedRoot, recover});
  try {
    return options.command === 'stop' ? await stopRegistrationGuardTransition({...options, store})
      : await stepRegistrationGuardTransition({...options, store});
  } finally {store.close();}
}
