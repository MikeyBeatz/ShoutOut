// Durable handover and bounded watchdog. No cloud mutation during handover;
// the watchdog withdraws only the already-owned Auth hook, never reattaches.
import {resolve} from 'node:path';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {registrationGuardJournalDirectory, verifyRegistrationGuardWindowRelease, runRegistrationGuardWindow} from './registration_guard_window.mjs';
import {validateRegistrationGuardTransitionPlan, validateRegistrationGuardSteady, registrationTransitionDigest as digest,
  stepRegistrationGuardTransition, assertRegistrationGuardActiveSnapshot} from './registration_guard_transition.mjs';
const fail = reason => {throw Error('registration-lifecycle-' + reason);};
const hash = value => /^[a-f0-9]{64}$/.test(value ?? '');
export function validateRegistrationGuardAcceptance(row, plan, now) {
  if (!row || Object.keys(row).sort().join(',') !== 'business,checkedAt,ownerAccepted,personal,pilotServerDigest,planDigest,rejectedWhilePaused,version' ||
      row.version !== 1 || row.planDigest !== plan.digest || !Number.isSafeInteger(row.checkedAt) || row.checkedAt < plan.createdAt || row.checkedAt > now ||
      !['ownerAccepted', 'personal', 'business', 'rejectedWhilePaused'].every(key => row[key] === true) || !hash(row.pilotServerDigest)) fail('pilot-acceptance');
  return row;
}
function paths(root, plan) {
  const allowedRoot = registrationGuardJournalDirectory(root);
  return {allowedRoot, window: resolve(allowedRoot, 'window.json'), transition: resolve(allowedRoot, plan.policy.scopeId + '.json'), steady: resolve(allowedRoot, plan.policy.scopeId + '-steady.json')};
}
export async function handoverRegistrationGuard({root, plan: input, acceptance, inspectWorkers, createAdapter, clock = Date.now,
  recover = false, verifyRelease = verifyRegistrationGuardWindowRelease, afterCheckpoint = async () => {}}) {
  const plan = validateRegistrationGuardTransitionPlan(input), p = paths(root, plan);
  const window = openRegistrationJournal(p.window, {allowedRoot: p.allowedRoot, recover});let store, steady;
  try {
    store = openRegistrationJournal(p.transition, {allowedRoot: p.allowedRoot, recover});
    steady = openRegistrationJournal(p.steady, {allowedRoot: p.allowedRoot, recover});
    const release = await verifyRelease({root, plan});
    if (release.sourceCommit !== plan.release.sourceCommit || release.artifactDigest !== plan.release.artifactDigest ||
        release.operatorDigest !== plan.release.operatorDigest || release.full !== true) fail('release-drift');
    const state = await window.load(), journal = await store.load();
    if (!state || state.planDigest !== plan.digest || state.operatorDigest !== plan.release.operatorDigest ||
        !journal || journal.planDigest !== plan.digest || journal.pending || journal.stopped || journal.closed) fail('window-or-pending');
    let record = await steady.load();if (record) validateRegistrationGuardSteady(record, plan);
    const now = clock();validateRegistrationGuardAcceptance(acceptance, plan, now);
    const workers = await inspectWorkers(plan);
    if (!workers || workers.planDigest !== plan.digest || workers.ready !== true || !hash(workers.digest)) fail('maintenance-unproved');
    if (record && (record.pilotDigest !== digest(acceptance) || record.workerDigest !== workers.digest)) fail('handover-drift');
    const adapter = await createAdapter({plan, authorize: async () => fail('handover-must-not-mutate')});
    // Reconciliation after a closed window does not create an activation. The
    // actual committed active state must still match the original full proof.
    if (state.closedAt !== null) {
      if (!record || record.phase === 'withdrawn' || state.closedAt !== record.preparedAt) fail('closed-window');
      const observed = await adapter.inspect(plan, {command: 'attach', restoring: false});
      assertRegistrationGuardActiveSnapshot(observed, plan, clock());
      if (record.phase === 'active') return {handedOver: true, replay: true};
      record = {...record, phase: 'active', completedAt: clock()};validateRegistrationGuardSteady(record, plan);await steady.save(record);
      return {handedOver: true, reconciled: true};
    }
    if (now >= plan.expiresAt || record?.phase === 'active') fail('expired-or-drift');
    // Reuse every ownership/provider/policy/installation precondition in the
    // transition kernel. Already attached means no PATCH and no receipt reset.
    const result = await stepRegistrationGuardTransition({plan, store, adapter, command: 'attach', clock});
    if (!result.unchanged) fail('already-active-required');
    const at = clock();if (!Number.isSafeInteger(at) || at < now || at >= plan.expiresAt) fail('expired');
    record = {version: 1, planDigest: plan.digest, releaseDigest: digest(plan.release), phase: 'prepared', preparedAt: at,
      completedAt: null, pilotDigest: digest(acceptance), workerDigest: workers.digest};
    await steady.save(record);await afterCheckpoint('prepared');
    await window.save({...state, lastObservedAt: at, closedAt: at});await afterCheckpoint('closed');
    const active = {...record, phase: 'active', completedAt: clock()};validateRegistrationGuardSteady(active, plan);await steady.save(active);
    return {handedOver: true, replay: false};
  } finally {steady?.close();store?.close();window.close();}
}
export async function inspectRegistrationGuardHandover({root, plan: input}) {
  const plan = validateRegistrationGuardTransitionPlan(input), p = paths(root, plan);
  const window = openRegistrationJournal(p.window, {allowedRoot: p.allowedRoot});let steady;
  try {steady = openRegistrationJournal(p.steady, {allowedRoot: p.allowedRoot});const state = await window.load(), row = await steady.load();
    if (!row) return {handedOver: false};validateRegistrationGuardSteady(row, plan);
    return {handedOver: row.phase === 'active' && state?.planDigest === plan.digest && state.closedAt !== null,
      prepared: row.phase === 'prepared', record: row};
  } finally {steady?.close();window.close();}
}
export async function watchRegistrationGuard({root, plan: input, createAdapter, clock = Date.now, pause = ms => new Promise(r => setTimeout(r, ms)),
  verifyRelease = verifyRegistrationGuardWindowRelease, signal, observe = async () => {}}) {
  const plan = validateRegistrationGuardTransitionPlan(input);let last = plan.createdAt;
  for (;;) {
    const now = clock();if (!Number.isSafeInteger(now) || now < last) fail('watch-clock');last = now;
    try {const state = await inspectRegistrationGuardHandover({root, plan});if (state.handedOver) return {reason: 'handover'};} catch (error) {
      if (!/journal-already-locked|journal-owned-by-live-process/.test(error.message)) throw error;
    }
    if (signal?.aborted || now >= plan.expiresAt) {
      try {
        const result = await runRegistrationGuardWindow({root, plan, command: 'detach', createAdapter, verifyRelease, clock, recover: true});
        await observe({event: 'detached', at: clock()});return {reason: signal?.aborted ? 'stopped' : 'expired', result};
      } catch (error) {
        // Only a proved local lock conflict is retried. Never repeat an
        // uncertain transport mutation, nor extend the activation deadline.
        if (/journal-already-locked|journal-owned-by-live-process/.test(error.message) && now < plan.expiresAt + 60000) {await pause(1000);continue;}
        await observe({event: 'withdrawal-unconfirmed', at: clock()});throw error;
      }
    }
    await observe({event: 'watching', at: now});await pause(Math.min(5000, plan.expiresAt - now));
  }
}
