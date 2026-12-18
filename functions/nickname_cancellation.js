import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { currentNicknameIdentity, nicknameCancellationAction, nicknameCancellationRef } from './nickname_identity.js';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { receiptRetentionFields } from './operation_retention.js';

// First commit a fence shared with the profile writer. Authentication deletion
// remains the reauthenticated client's SDK action, never an Admin delete by UID.
export async function prepareNicknameCancellation(request, db, { auth, clock = () => new Date() } = {}) {
  const input = request?.data && { ...request.data };
  if (!input || Array.isArray(input) || Object.keys(input).sort().join(',') !== 'expectedAuthCreatedAtMillis,expectedUserId,idempotencyKey,mode' ||
      input.mode !== 'cancel-registration' || typeof input.expectedUserId !== 'string' || !input.expectedUserId || input.expectedUserId.length > 128 || input.expectedUserId.includes('/') ||
      typeof input.idempotencyKey !== 'string' || !/^op1_[1-9][0-9]{0,12}_[a-f0-9]{32}$/.test(input.idempotencyKey) ||
      !Number.isSafeInteger(input.expectedAuthCreatedAtMillis)) {
    throw new HttpsError('invalid-argument', 'nickname-request-invalid');
  }
  const { uid, born } = await currentNicknameIdentity(request, auth, clock, { allowUnverified: true });
  if (input.expectedAuthCreatedAtMillis !== born) throw new HttpsError('unauthenticated', 'nickname-account-incarnation-changed');
  const fence = nicknameCancellationRef(db, uid, born), application = db.doc(`businessApplications/${uid}`);
  return db.runTransaction(async tx => {
    const now = Timestamp.fromDate(clock());
    const [profile, pub, role, business, app, deletion, stored, control] = await tx.getAll(db.doc(`users/${uid}`), db.doc(`publicProfiles/${uid}`),
      db.doc(`accountRoles/${uid}`), db.doc(`businessProfiles/${uid}`), application, db.doc(`accountDeletionRequests/${uid}`), fence,
      db.doc('nicknameAuthorityControl/current'));
    if (control.get('schemaVersion') !== 1 || !['ready', 'paused'].includes(control.get('mode')) ||
        control.get('normalizationVersion') !== nicknameNormalizationVersion) throw new HttpsError('failed-precondition', 'nickname-authority-not-ready');
    // Never use incomplete-registration cancellation to delete a completed,
    // privileged or already retained account. Its regular deletion path stays.
    if (profile.exists || pub.exists || role.exists || business.exists || deletion.exists ||
        app.exists && (app.get('userId') !== uid || !['pending_email', 'checking', 'cancelled'].includes(app.get('status')))) {
      throw new HttpsError('failed-precondition', 'nickname-registration-already-completed');
    }
    const retention = receiptRetentionFields(input.idempotencyKey, now, stored.data());
    const result = { mode: 'cancel-registration', ready: true, authCreatedAtMillis: born };
    if (stored.exists) {
      if (stored.get('action') !== nicknameCancellationAction || stored.get('userId') !== uid || stored.get('authCreatedAtMillis') !== born ||
          stored.get('result.mode') !== result.mode || stored.get('result.ready') !== true || stored.get('result.authCreatedAtMillis') !== born) {
        throw new HttpsError('failed-precondition', 'nickname-cancellation-invalid');
      }
      return result; // A new tab/retry cannot extend the original seven days.
    }
    if (app.exists && app.get('status') !== 'cancelled') tx.update(application, { status: 'cancelled', cancelledAt: now });
    tx.create(fence, { ...retention, action: nicknameCancellationAction, userId: uid, authCreatedAtMillis: born, createdAt: now, result });
    return result;
  });
}
