import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { currentNicknameIdentity, nicknameCancellationAction, nicknameCancellationRef } from './nickname_identity.js';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { receiptRetentionFields } from './operation_retention.js';
import { registrationCancellationProof, registrationCancellationAt, assertRegistrationIdentityAbsent, RegistrationCancellationNeedsReview } from './registration_cancellation_proof.js';

// First commit a fence shared with the profile writer. Authentication deletion
// remains the reauthenticated client's SDK action, never an Admin delete by UID.
export async function prepareNicknameCancellation(request, db, { auth, clock = () => new Date() } = {}) {
  const input = request?.data && { ...request.data };
  if (!input || Array.isArray(input) || Object.keys(input).sort().join(',') !== 'expectedAuthCreatedAtMillis,expectedUserId,idempotencyKey,mode' ||
      input.mode !== 'cancel-registration' || typeof input.expectedUserId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.expectedUserId) ||
      typeof input.idempotencyKey !== 'string' || !/^op1_[1-9][0-9]{0,12}_[a-f0-9]{32}$/.test(input.idempotencyKey) ||
      !Number.isSafeInteger(input.expectedAuthCreatedAtMillis)) {
    throw new HttpsError('invalid-argument', 'nickname-request-invalid');
  }
  const { uid, email, born } = await currentNicknameIdentity(request, auth, clock, { allowUnverified: true });
  if (input.expectedAuthCreatedAtMillis !== born) throw new HttpsError('unauthenticated', 'nickname-account-incarnation-changed');
  const fence = nicknameCancellationRef(db, uid, born), application = db.doc(`businessApplications/${uid}`);
  return db.runTransaction(async tx => {
    const now = Timestamp.fromDate(clock());
    const [profile, pub, role, business, app, deletion, stored, control] = await tx.getAll(db.doc(`users/${uid}`), db.doc(`publicProfiles/${uid}`),
      db.doc(`accountRoles/${uid}`), db.doc(`businessProfiles/${uid}`), application, db.doc(`accountDeletionRequests/${uid}`), fence,
      db.doc('nicknameAuthorityControl/current'));
    if (control.get('schemaVersion') !== 1 || !['ready', 'paused'].includes(control.get('mode')) ||
        control.get('normalizationVersion') !== nicknameNormalizationVersion || control.get('registrationCancellationVersion') !== 1) {
      throw new HttpsError('failed-precondition', 'nickname-authority-not-ready');
    }
    // A personal profile still uses regular deletion. A known Business account
    // before that profile is captured explicitly; unexpected privilege stops.
    const businessCandidate = role.get('role') === 'business' && role.get('level') === 2 && ['active', 'suspended'].includes(business.get('status')) &&
      app.get('userId') === uid && ['active', 'suspended'].includes(app.get('status'));
    if (profile.exists || pub.exists || (role.exists || business.exists) && !businessCandidate || app.exists && (app.get('userId') !== uid ||
        !['pending_email', 'checking', 'cancelled', ...(businessCandidate ? ['active', 'suspended'] : [])].includes(app.get('status')))) {
      throw new HttpsError('failed-precondition', 'nickname-registration-already-completed');
    }
    let retention;
    try { retention = receiptRetentionFields(input.idempotencyKey, now, stored.data()); }
    catch (error) {
      // Physical receipt GC can lag expiry. A fresh request may still resume
      // the original retained intent, without renewing/recreating its receipt.
      if (error.message !== 'operation-expired' || !deletion.exists) throw error;
      receiptRetentionFields(input.idempotencyKey, now, undefined);
      retention = {};
    }
    const result = { mode: 'cancel-registration', ready: true, authCreatedAtMillis: born };
    let proof;
    try { proof = registrationCancellationProof(deletion.get('registrationCancellation')); }
    catch { throw new HttpsError('failed-precondition', 'nickname-cancellation-retention-invalid'); }
    if (deletion.exists && (!proof || proof.authCreatedAtMillis !== born || deletion.get('userId') !== uid || deletion.get('status') !== 'pending' ||
        deletion.createTime.toMillis() < born)) throw new HttpsError('failed-precondition', 'nickname-cancellation-retention-invalid');
    if (deletion.exists) {
      try { registrationCancellationAt(proof, deletion.createTime); }
      catch { throw new HttpsError('failed-precondition', 'nickname-cancellation-retention-invalid'); }
    }
    if (stored.exists && !deletion.exists) throw new HttpsError('failed-precondition', 'nickname-cancellation-retention-unavailable');
    let attachment;
    try { attachment = await assertRegistrationIdentityAbsent(tx, db, uid, { proof, captureBusiness: !deletion.exists, authCreatedAtMillis: born }); }
    catch (error) {
      if (error instanceof RegistrationCancellationNeedsReview) throw new HttpsError('failed-precondition', 'nickname-registration-already-completed');
      throw error;
    }
    if (stored.exists) {
      if (stored.get('action') !== nicknameCancellationAction || stored.get('userId') !== uid || stored.get('authCreatedAtMillis') !== born ||
          stored.get('result.mode') !== result.mode || stored.get('result.ready') !== true || stored.get('result.authCreatedAtMillis') !== born) {
        throw new HttpsError('failed-precondition', 'nickname-cancellation-invalid');
      }
      return result; // A new tab/retry cannot extend the original seven days.
    }
    if (deletion.exists) return result; // Receipt cleanup must not renew either deadline.
    if (app.exists && !businessCandidate && app.get('status') !== 'cancelled') tx.update(application, { status: 'cancelled', cancelledAt: now });
    tx.create(deletion.ref, { userId: uid, email, status: 'pending', requestedAt: FieldValue.serverTimestamp(),
      retainUntil: Timestamp.fromMillis(now.toMillis() + 60 * 86400000),
      registrationCancellation: { schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: born, ...attachment } });
    tx.create(fence, { ...retention, action: nicknameCancellationAction, userId: uid, authCreatedAtMillis: born, createdAt: now, result });
    return result;
  });
}
