import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity, requireEligibleActor } from './callable_security.js';
import { receiptRetentionFields } from './operation_retention.js';
import { assertBusinessIdentityControl } from './business_identity_runtime.js';
import { businessAuthCreatedAt, businessIdentityKey, businessIdentityRevision, businessIdentityStateHash,
  normalizeBusinessIdentity, prepareBusinessIdentity } from './business_identity.js';
export const businessIdentityCorrectionsEnabled = false;
const fail = (code, message) => { throw new HttpsError(code, message); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
export function validateBusinessIdentityCorrection(data) {
  const allowed = ['expectedUserId', 'businessId', 'expectedRevision', 'expectedOrigin', 'officialName', 'countryCode', 'registrationNumber', 'note', 'idempotencyKey'];
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => !allowed.includes(k)) ||
      !id(data.expectedUserId) || !id(data.businessId) || data.expectedUserId === data.businessId || !id(data.idempotencyKey) ||
      !Number.isSafeInteger(data.expectedRevision) || data.expectedRevision < 0 || data.expectedRevision >= Number.MAX_SAFE_INTEGER ||
      !Array.isArray(data.expectedOrigin) || data.expectedOrigin.length !== 6 || !data.expectedOrigin.every(Number.isSafeInteger) ||
      typeof data.officialName !== 'string' || [...data.officialName.trim()].length < 2 || [...data.officialName.trim()].length > 160 ||
      typeof data.note !== 'string' || !data.note.trim() || [...data.note].length > 500) fail('invalid-argument', 'business-identity-correction-invalid');
  try { for (let i = 0; i < 6; i += 2) new Timestamp(data.expectedOrigin[i], data.expectedOrigin[i + 1]); }
  catch { fail('invalid-argument', 'business-identity-correction-invalid'); }
  return { expectedUserId: data.expectedUserId, businessId: data.businessId, expectedRevision: data.expectedRevision, expectedOrigin: [...data.expectedOrigin],
    officialName: data.officialName.trim(), ...normalizeBusinessIdentity(data.countryCode, data.registrationNumber), note: data.note.trim(), idempotencyKey: data.idempotencyKey };
}
export async function correctBusinessIdentityOperation(request, db, auth, clock = () => new Date(), { enabled = businessIdentityCorrectionsEnabled, acceptReplay = false, controlDigest = null } = {}) {
  if (enabled !== true && acceptReplay !== true) fail('unavailable', 'business-identity-corrections-disabled');
  const actor = requireCallableIdentity(request), input = validateBusinessIdentityCorrection(request.data);
  if (actor.uid !== input.expectedUserId) fail('unauthenticated', 'The signed-in account changed.');
  const action = 'correctBusinessIdentity', target = input.businessId, fingerprint = hash(JSON.stringify(input));
  const receiptRef = db.doc(`serverOperations/${hash(`${actor.uid}\n${action}\n${input.idempotencyKey}`)}`), auditRef = db.doc(`businessActivationAudits/${receiptRef.id}`);
  let authRead;
  return db.runTransaction(async tx => {
    const date = clock(); if (!(date instanceof Date) || !Number.isSafeInteger(date.getTime())) throw Error('invalid-business-identity-clock');
    const now = Timestamp.fromDate(date); await requireEligibleActor({ request, db, reader: tx, now: date });
    const administrator = await tx.get(db.doc(`accountRoles/${actor.uid}`));
    if (![5, 6].includes(administrator.get('level')) || administrator.get('accountStatus') === 'deleted') fail('permission-denied', 'Administrator permission is required.');
    await assertBusinessIdentityControl(tx, db, controlDigest);
    // Probe Auth only after authorization, before taking target document locks.
    // Firestore eligibility is then read freshly and rechecked on every retry.
    let user;
    try { user = await (authRead ??= auth.getUser(target)); }
    catch (error) { if (error?.code === 'auth/user-not-found') fail('failed-precondition', 'business-identity-account-unavailable'); throw error; }
    const [application, profile, role, deletion, marker, legacy, receipt, audit] = await tx.getAll(db.doc(`businessApplications/${target}`), db.doc(`businessProfiles/${target}`),
      db.doc(`accountRoles/${target}`), db.doc(`accountDeletionRequests/${target}`), db.doc(`publicProfiles/${target}`), db.doc(`moderators/${target}`), receiptRef, auditRef);
    if (deletion.exists || marker.get('accountStatus') === 'deleted' || role.get('accountStatus') === 'deleted' || legacy.exists || !profile.exists ||
        role.get('role') !== 'business' || role.get('level') !== 2 || !['active', 'suspended'].includes(profile.get('status')) ||
        application.get('userId') !== target || application.get('status') !== profile.get('status')) fail('failed-precondition', 'business-identity-account-unavailable');
    if (user?.uid !== target || user.disabled === true || user.emailVerified !== true || !user.email?.trim() ||
        user.email.trim().toLowerCase() !== application.get('contactEmail')?.trim().toLowerCase()) fail('failed-precondition', 'business-identity-origin-unproven');
    const authCreatedAt = businessAuthCreatedAt(user), retention = receiptRetentionFields(input.idempotencyKey, now, receipt.data());
    if (!same(profile.createTime, new Timestamp(...input.expectedOrigin.slice(0, 2))) ||
        !same(application.createTime, new Timestamp(...input.expectedOrigin.slice(2, 4))) ||
        !same(authCreatedAt, new Timestamp(...input.expectedOrigin.slice(4, 6)))) fail('failed-precondition', 'business-identity-origin-unproven');
    const identityHash = businessIdentityStateHash(db.projectId, input);
    if (receipt.exists) {
      const saved = receipt.data();
      if (saved.fingerprint !== fingerprint || saved.action !== action) fail('already-exists', 'Idempotency key was already used.');
      if (saved.userId !== actor.uid || saved.authorId !== target || saved.applicationId !== target || !same(saved.targetCreateTime, profile.createTime) ||
          !same(saved.targetApplicationCreateTime, application.createTime) || !same(saved.targetAuthCreatedAt, authCreatedAt) ||
          saved.result?.revision !== input.expectedRevision + 1 || audit.get('action') !== action || audit.get('operationId') !== receipt.id ||
          audit.get('applicationId') !== target || audit.get('administratorId') !== actor.uid || audit.get('revision') !== saved.result.revision ||
          audit.get('after.identityHash') !== identityHash) fail('failed-precondition', 'business-identity-origin-unproven');
      return { revision: saved.result.revision };
    }
    if (enabled !== true) fail('unavailable', 'business-identity-corrections-paused');
    if (businessIdentityRevision(profile) !== input.expectedRevision) fail('failed-precondition', 'business-identity-revision-changed');
    const current = await prepareBusinessIdentity(tx, db, { application, profile, authUser: user, now, decision: 'reactivate' });
    const key = businessIdentityKey(db.projectId, input.countryCode, input.registrationNumber), nextRef = db.doc(`businessIdentityClaims/${key}`);
    const next = key === current.binding.key ? current.claim : await tx.get(nextRef);
    if (key !== current.binding.key && next.exists) fail('failed-precondition', 'business-identity-in-use');
    const beforeHash = businessIdentityStateHash(db.projectId, profile.data());
    if (beforeHash === identityHash) fail('failed-precondition', 'business-identity-unchanged');
    const revision = input.expectedRevision + 1, binding = { ...current.binding, key };
    if (key !== current.binding.key) {
      tx.create(nextRef, { ...current.claim.data(), createdAt: now });
      tx.delete(current.claimRef, { lastUpdateTime: current.claim.updateTime });
    }
    tx.update(profile.ref, { officialName: input.officialName, countryCode: input.countryCode, registrationNumber: input.registrationNumber,
      identityBinding: binding, identityRevision: revision, identityOperationId: receipt.id, updatedAt: now });
    tx.create(auditRef, { applicationId: target, administratorId: actor.uid, operationId: receipt.id, action, revision, reason: input.note,
      profileCreateTime: profile.createTime, applicationCreateTime: application.createTime,
      before: { identityHash: beforeHash, key: current.binding.key }, after: { identityHash, key }, createdAt: now });
    const result = { revision };
    tx.create(receiptRef, { ...retention, action, userId: actor.uid, authorId: target, applicationId: target, fingerprint, result,
      targetCreateTime: profile.createTime, targetApplicationCreateTime: application.createTime, targetAuthCreatedAt: authCreatedAt, createdAt: now });
    return result;
  });
}
