// Dedicated v6 job, routed by the existing account worker. No new Function/timer.
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { confirmAccountAuthDeletion, AccountDeletionConfirmationNeedsReview } from './account_deletion_confirmation.js';
import { cleanupAccountPrivatePage, AccountPrivateCleanupNeedsReview } from './account_private_cleanup.js';
import { accountPurgeJobRef, initialAccountPurgeJob, accountRetentionMillis } from './account_purge_guard.js';
import { registrationCancellationProof, registrationCancellationAt, sameRegistrationCancellation, assertRegistrationIdentityAbsent, RegistrationCancellationNeedsReview } from './registration_cancellation_proof.js';
import { prepareNicknameNamespaceMutation } from './nickname_namespace_epoch.js';

const same = (a, b) => a instanceof Timestamp && a.isEqual(b);
class LeaseLost extends Error {}
export function validateRegistrationCancellationJob(job, identity) {
  if (!job || job.schemaVersion !== 6 || job.userId !== identity.userId || !same(job.requestCreateTime, identity.requestCreateTime) ||
      !registrationCancellationProof(job.registrationCancellation) || Object.hasOwn(job, 'reservationKey') ||
      !same(job.retainUntil, Timestamp.fromMillis(identity.requestCreateTime.toMillis() + accountRetentionMillis)) ||
      !['waiting-auth', 'cleaning-private', 'registration-closed', 'retry', 'needs-review', 'obsolete'].includes(job.phase) ||
      ![job.attempts, job.privateDeletedCount].every(n => Number.isSafeInteger(n) && n >= 0) ||
      job.attempts < 1 ||
      typeof job.privatePreferencesDisabled !== 'boolean' || !(job.createdAt instanceof Timestamp) || !(job.updatedAt instanceof Timestamp) ||
      (job.leaseToken === null) !== (job.leaseUntil === null) || !(job.leaseToken === null || typeof job.leaseToken === 'string') ||
      !(job.leaseUntil === null || job.leaseUntil instanceof Timestamp) || !(job.nextAttemptAt === null || job.nextAttemptAt instanceof Timestamp) ||
      !(job.registrationClosedAt === null || job.registrationClosedAt instanceof Timestamp) ||
      job.createdAt.toMillis() < identity.requestCreateTime.toMillis() || job.updatedAt.toMillis() < job.createdAt.toMillis() ||
      job.registrationClosedAt !== null && (job.registrationClosedAt.toMillis() < identity.requestCreateTime.toMillis() ||
        job.registrationClosedAt.toMillis() > job.updatedAt.toMillis()) ||
      job.phase === 'registration-closed' && (!(job.registrationClosedAt instanceof Timestamp) || !job.privatePreferencesDisabled) ||
      job.retentionPurgeEnabled !== true || job.retentionPurgeStartedAt !== undefined && (!(job.retentionPurgeStartedAt instanceof Timestamp) ||
        job.retentionPurgeStartedAt.toMillis() < job.retainUntil.toMillis())) {
    throw new RegistrationCancellationNeedsReview('invalid-registration-cancellation-job');
  }
}
const terminal = phase => ['registration-closed', 'needs-review', 'obsolete'].includes(phase);
export async function runRegistrationCancellationJob(identity, db, auth, { jobRef, enabled,
  leaseMillis, retryDelayMillis, authWaitMillis, clock, pageSize, readSyncEnabled, beforePrivateCommit } = {}) {
  const requestRef = db.doc(`accountDeletionRequests/${identity.userId}`), purgeRef = accountPurgeJobRef(db, identity), token = randomUUID();
  let privateDeletedBefore = 0;
  const now = () => Timestamp.fromDate(clock());
  const validRequest = request => {
    const proof = registrationCancellationAt(request.get('registrationCancellation'), identity.requestCreateTime);
    if (!request.exists || request.get('userId') !== identity.userId || request.get('status') !== 'pending' ||
        !same(request.createTime, identity.requestCreateTime) || !proof || proof.authCreatedAtMillis > identity.requestCreateTime.toMillis()) {
      throw new RegistrationCancellationNeedsReview('registration-cancellation-request-changed');
    }
    return proof;
  };
  const claim = await db.runTransaction(async tx => {
    const [request, snapshot, purge] = await tx.getAll(requestRef, jobRef, purgeRef), time = now();
    if (!request.exists || request.get('userId') !== identity.userId || request.get('status') !== 'pending' || !same(request.createTime, identity.requestCreateTime)) {
      if (snapshot.get('schemaVersion') === 6) {
        validateRegistrationCancellationJob(snapshot.data(), identity);
        tx.update(jobRef, { phase: 'obsolete', leaseToken: null, leaseUntil: null, nextAttemptAt: null, updatedAt: time });
      }
      return 'obsolete';
    }
    const proof = validRequest(request), job = snapshot.data();
    if (job) {
      validateRegistrationCancellationJob(job, identity);
      if (!sameRegistrationCancellation(job.registrationCancellation, proof)) throw new RegistrationCancellationNeedsReview('registration-cancellation-proof-changed');
      if (!purge.exists || !sameRegistrationCancellation(purge.get('registrationCancellation'), proof) ||
          !same(purge.get('retainUntil'), job.retainUntil)) throw new RegistrationCancellationNeedsReview('registration-purge-checkpoint-unavailable');
      if (job.retentionPurgeStartedAt) return 'purging';
      if (terminal(job.phase)) return job.phase;
      if (job.leaseUntil?.toMillis() > time.toMillis()) return 'busy';
      if (job.nextAttemptAt?.toMillis() > time.toMillis()) return 'deferred';
      if (!enabled) return 'registration-cancellation-disabled';
    }
    if (!snapshot.exists && purge.exists) throw new RegistrationCancellationNeedsReview('unexpected-registration-purge-job');
    privateDeletedBefore = job?.privateDeletedCount ?? 0;
    if (!snapshot.exists) tx.create(purgeRef, { ...initialAccountPurgeJob(identity, time), registrationCancellation: proof });
    tx.set(jobRef, { ...(job ?? {}), schemaVersion: 6, userId: identity.userId, requestCreateTime: identity.requestCreateTime,
      registrationCancellation: proof, retainUntil: Timestamp.fromMillis(identity.requestCreateTime.toMillis() + accountRetentionMillis),
      retentionPurgeEnabled: true, phase: job?.phase ?? 'waiting-auth', attempts: (job?.attempts ?? 0) + 1,
      createdAt: job?.createdAt ?? time, updatedAt: time, registrationClosedAt: job?.registrationClosedAt ?? null,
      privatePreferencesDisabled: job?.privatePreferencesDisabled ?? false, privateDeletedCount: job?.privateDeletedCount ?? 0,
      leaseToken: enabled ? token : null, leaseUntil: enabled ? Timestamp.fromMillis(time.toMillis() + leaseMillis) : null,
      nextAttemptAt: Timestamp.fromMillis(time.toMillis() + (enabled ? leaseMillis : retryDelayMillis)), lastErrorCode: null });
    return enabled ? 'claimed' : 'registration-cancellation-disabled';
  });
  if (claim !== 'claimed') return { state: claim };
  const guard = async tx => {
    const [request, snapshot] = await tx.getAll(requestRef, jobRef), time = now(), job = snapshot.data();
    validRequest(request); validateRegistrationCancellationJob(job, identity);
    if (!sameRegistrationCancellation(job.registrationCancellation, request.get('registrationCancellation'))) {
      throw new RegistrationCancellationNeedsReview('registration-cancellation-proof-changed');
    }
    if (job.leaseToken !== token || job.leaseUntil?.toMillis() <= time.toMillis()) throw new LeaseLost();
    return { request, job, time };
  };
  const finish = (phase, error = null) => db.runTransaction(async tx => {
    const { job, time } = await guard(tx);
    if (phase === 'registration-closed') await assertRegistrationIdentityAbsent(tx, db, identity.userId, {
      allowTombstone: true, proof: job.registrationCancellation, allowRetiredBusiness: true });
    tx.update(jobRef, { phase, updatedAt: time, leaseToken: null, leaseUntil: null, lastErrorCode: error,
      nextAttemptAt: terminal(phase) ? null : Timestamp.fromMillis(time.toMillis() + retryDelayMillis) });
    return { state: phase, deleted: job.privateDeletedCount - privateDeletedBefore };
  });
  let observedAuth;
  const invocationAuth = { getUser(uid) { return observedAuth ??= Promise.resolve().then(() => auth.getUser(uid)); } };
  try {
    const confirmation = await confirmAccountAuthDeletion(identity, db, invocationAuth, { clock, retireRoles: true, transactionGuard: async tx => {
      const { job } = await guard(tx);
      await assertRegistrationIdentityAbsent(tx, db, identity.userId, { allowTombstone: true, proof: job.registrationCancellation, allowRetiredBusiness: true });
    } });
    if (confirmation.state === 'waiting-for-auth-deletion') return await finish(
      now().toMillis() >= identity.requestCreateTime.toMillis() + authWaitMillis ? 'needs-review' : 'waiting-auth');
    await db.runTransaction(async tx => {
      const { job, time } = await guard(tx);
      await assertRegistrationIdentityAbsent(tx, db, identity.userId, { allowTombstone: true, proof: job.registrationCancellation, allowRetiredBusiness: true });
      if (job.registrationClosedAt === null) {
        const namespace = await prepareNicknameNamespaceMutation(tx, db);
        namespace?.apply();
        // A two-field unavailable-account tombstone contains no invented identity.
        tx.set(db.doc(`publicProfiles/${identity.userId}`), { schemaVersion: 1, accountStatus: 'deleted' });
        tx.update(jobRef, { registrationClosedAt: time, updatedAt: time });
      }
    });
    const result = await cleanupAccountPrivatePage(identity, db, invocationAuth, { pageSize, readSyncEnabled, beforeCommit: beforePrivateCommit,
      transactionGuard: async (tx, change) => {
        const { job, time } = await guard(tx);
        return () => tx.update(jobRef, { privateDeletedCount: job.privateDeletedCount + change.deleted,
          privatePreferencesDisabled: change.preferencesDisabled, updatedAt: time });
      } });
    return await finish(result.state === 'private-leaves-cleaned' ? 'registration-closed' : 'cleaning-private');
  } catch (error) {
    if (error instanceof LeaseLost) return { state: 'lease-lost' };
    const permanent = error instanceof RegistrationCancellationNeedsReview || error instanceof AccountDeletionConfirmationNeedsReview ||
      error instanceof AccountPrivateCleanupNeedsReview || ['failed-precondition', 'permission-denied', 3, 7, 9].includes(error.code);
    if (permanent || now().toMillis() >= identity.requestCreateTime.toMillis() + authWaitMillis) return finish('needs-review', 'registration-cancellation-processing-failed');
    await finish('retry', 'registration-cancellation-processing-failed');
    throw error;
  }
}
