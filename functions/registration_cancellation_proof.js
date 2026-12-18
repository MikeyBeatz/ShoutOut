// Server-only evidence. Never infer absence of an identity from a missing key.
import { Timestamp } from 'firebase-admin/firestore';
export class RegistrationCancellationNeedsReview extends Error {}
export function registrationCancellationProof(value) {
  if (value === undefined) return null;
  const business = value?.businessProfileCreateTime !== undefined || value?.businessRoleCreateTime !== undefined;
  const keys = business ? 'authCreatedAtMillis,businessProfileCreateTime,businessRoleCreateTime,profileAbsent,schemaVersion' : 'authCreatedAtMillis,profileAbsent,schemaVersion';
  if (!value || Array.isArray(value) || Object.keys(value).sort().join(',') !== keys ||
      value.schemaVersion !== 1 || value.profileAbsent !== true || !Number.isSafeInteger(value.authCreatedAtMillis) || value.authCreatedAtMillis < 0) {
    throw new RegistrationCancellationNeedsReview('invalid-registration-cancellation-proof');
  }
  if (business && [value.businessProfileCreateTime, value.businessRoleCreateTime].some(t => !(t instanceof Timestamp) || t.toMillis() < value.authCreatedAtMillis)) {
    throw new RegistrationCancellationNeedsReview('invalid-registration-business-proof');
  }
  return { schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: value.authCreatedAtMillis,
    ...(business ? { businessProfileCreateTime: value.businessProfileCreateTime, businessRoleCreateTime: value.businessRoleCreateTime } : {}) };
}
export function sameRegistrationCancellation(a, b) {
  const left = registrationCancellationProof(a), right = registrationCancellationProof(b);
  return left === null ? right === null : right !== null && left.authCreatedAtMillis === right.authCreatedAtMillis &&
    (left.businessProfileCreateTime === undefined ? right.businessProfileCreateTime === undefined :
      left.businessProfileCreateTime.isEqual(right.businessProfileCreateTime) && left.businessRoleCreateTime.isEqual(right.businessRoleCreateTime));
}
export function registrationCancellationAt(value, requestCreateTime) {
  const proof = registrationCancellationProof(value);
  const before = t => t.seconds < requestCreateTime.seconds || t.seconds === requestCreateTime.seconds && t.nanoseconds <= requestCreateTime.nanoseconds;
  if (!proof || !(requestCreateTime instanceof Timestamp) || proof.authCreatedAtMillis > requestCreateTime.toMillis() ||
      proof.businessProfileCreateTime && (!before(proof.businessProfileCreateTime) || !before(proof.businessRoleCreateTime))) {
    throw new RegistrationCancellationNeedsReview('registration-cancellation-origin-invalid');
  }
  return proof;
}

export async function assertRegistrationIdentityAbsent(transaction, db, uid, { allowTombstone = false,
  proof = null, captureBusiness = false, authCreatedAtMillis = 0, allowRetiredBusiness = false,
  allowBusinessDraining = false, requireBusinessDrained = false } = {}) {
  const refs = ['users', 'publicProfiles', 'accountRoles', 'businessProfiles', 'moderators'].map(c => db.doc(`${c}/${uid}`));
  const [user, pub, role, business, moderator] = await transaction.getAll(...refs);
  const tombstone = allowTombstone && pub.get('schemaVersion') === 1 && pub.get('accountStatus') === 'deleted' && Object.keys(pub.data()).length === 2;
  if (user.exists || pub.exists && !tombstone || moderator.exists) {
    throw new RegistrationCancellationNeedsReview('registration-identity-or-privileges-present');
  }
  const expected = registrationCancellationProof(proof ?? undefined), hasBusiness = expected?.businessProfileCreateTime !== undefined;
  const businessPresent = role.exists && business.exists && role.get('role') === 'business' && role.get('level') === 2 &&
    [undefined, ...(allowRetiredBusiness ? ['deleted'] : [])].includes(role.get('accountStatus')) && ['active', 'suspended'].includes(business.get('status'));
  let attachment = {};
  if (requireBusinessDrained) {
    if (role.exists || business.exists) throw new RegistrationCancellationNeedsReview('registration-business-not-drained');
  } else if (hasBusiness) {
    const roleMatches = role.get('role') === 'business' && role.get('level') === 2 &&
      [undefined, ...(allowRetiredBusiness ? ['deleted'] : [])].includes(role.get('accountStatus')) && role.createTime?.isEqual(expected.businessRoleCreateTime);
    const profileMatches = ['active', 'suspended'].includes(business.get('status')) && business.createTime?.isEqual(expected.businessProfileCreateTime);
    if (!(role.exists ? roleMatches : allowBusinessDraining) || !(business.exists ? profileMatches : allowBusinessDraining)) {
      throw new RegistrationCancellationNeedsReview('registration-business-incarnation-changed');
    }
  } else if (captureBusiness && businessPresent && business.createTime.toMillis() >= authCreatedAtMillis && role.createTime.toMillis() >= authCreatedAtMillis) {
    attachment = { businessProfileCreateTime: business.createTime, businessRoleCreateTime: role.createTime };
  } else if (role.exists || business.exists) throw new RegistrationCancellationNeedsReview('registration-identity-or-privileges-present');
  const queries = [db.collection('nicknames').where('uid', '==', uid), db.collection('shouts').where('authorId', '==', uid),
    db.collectionGroup('comments').where('authorId', '==', uid), db.collectionGroup('privateReplies').where('authorId', '==', uid),
    db.collectionGroup('privateReplies').where('recipientId', '==', uid), db.collectionGroup('reactions').where('userId', '==', uid),
    db.collectionGroup('reactions').where('actorId', '==', uid), db.collectionGroup('saves').where('userId', '==', uid),
    db.collection('accountContentArchive').where('subjectUserIds', 'array-contains', uid),
    db.collection('contentLifecycleArchive').where('subjectUserIds', 'array-contains', uid)];
  for (const query of queries) if (!(await transaction.get(query.limit(1))).empty) {
    throw new RegistrationCancellationNeedsReview('registration-owned-content-present');
  }
  return attachment;
}
