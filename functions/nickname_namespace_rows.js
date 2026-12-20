// Local namespace preparation. The caller owns the paused authority/control
// transaction and must prepare every page row before applying any writes.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { validateNicknameRequest } from './nickname.js';
import { normalizeNickname, nicknameNormalizationVersion, validNicknameReservationKey } from './nickname_normalization.js';
import { receiptRetentionFields } from './operation_retention.js';
import { accountDeletionJobRef } from './account_deletion_job.js';
import { accountPurgeJobRef, accountRetentionMillis } from './account_purge_guard.js';
import { validateRegistrationCancellationJob } from './registration_cancellation_job.js';
import { registrationCancellationProof, registrationCancellationAt, sameRegistrationCancellation,
  assertRegistrationIdentityAbsent } from './registration_cancellation_proof.js';

const avatarFields = ['avatarId', 'avatarBackgroundStart', 'avatarBackgroundEnd', 'avatarGradientDirection'];
const collections = ['users', 'publicProfiles', 'nicknames'];
const deletionPhases = ['waiting-auth', 'hiding-shouts', 'retry', 'shouts-hidden', 'cleaning-private', 'private-leaves-cleaned',
  'archiving-content', 'content-archived', 'obsolete', 'needs-review', 'masking-identity', 'revoking-logos', 'removing-reactions'];
const uidValid = uid => typeof uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(uid);
const sameTime = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
const after = (a, b) => a.seconds > b.seconds || a.seconds === b.seconds && a.nanoseconds > b.nanoseconds;
const sameVersion = (a, b) => a === b && [undefined, nicknameNormalizationVersion].includes(a);
const tombstone = snapshot => snapshot.exists && snapshot.get('schemaVersion') === 1 && snapshot.get('accountStatus') === 'deleted' &&
  Object.keys(snapshot.data()).length === 2;
const noop = () => {};
const result = (kind, reason) => ({kind, ...(reason ? {reason} : {}), writes: 0,
  apply: kind === 'issue' ? () => {throw Error('nickname-namespace-row-issue');} : noop});

function identityValid(data, uid, { allowAbsentCreatedAt = false } = {}) {
  try {
    if (!data || ![undefined, nicknameNormalizationVersion].includes(data.nicknameNormalizationVersion) ||
        normalizeNickname(data.nickname) !== data.nicknameLower ||
        !(data.createdAt instanceof Timestamp) && !(allowAbsentCreatedAt && !Object.hasOwn(data, 'createdAt')) ||
        !Number.isSafeInteger(data.nicknameChangeCount ?? 0) || (data.nicknameChangeCount ?? 0) < 0 ||
        (data.nicknameChangeCount ?? 0) > 0 && !(data.nicknameChangedAt instanceof Timestamp)) return false;
    validateNicknameRequest({expectedUserId: uid, idempotencyKey: 'namespace', mode: 'create', nickname: data.nickname,
      initialProfile: {language: 'cs', ...Object.fromEntries(avatarFields.map(field => [field, data[field]]))}});
    return true;
  } catch {return false;}
}
function claimValid(snapshot, uid) {
  const data = snapshot.data();
  const keys = ['uid', 'nickname', 'nicknameLower', 'createdAt', ...(data?.normalizationVersion === undefined ? [] : ['normalizationVersion'])];
  try {
    return snapshot.exists && Object.keys(data).length === keys.length && keys.every(key => Object.hasOwn(data, key)) &&
      data.uid === uid && data.nicknameLower === snapshot.id && normalizeNickname(data.nickname) === snapshot.id &&
      validNicknameReservationKey(snapshot.id, data.normalizationVersion) && data.createdAt instanceof Timestamp &&
      snapshot.createTime instanceof Timestamp;
  } catch {return false;}
}
function publicMatches(pub, user) {
  return pub.exists && pub.get('accountStatus') !== 'deleted' && pub.get('nickname') === user.get('nickname') &&
    avatarFields.every(field => pub.get(field) === user.get(field));
}
export function legacyNicknamePairValid(user, claim) {
  return user.exists && identityValid(user.data(), user.id) && user.get('nicknameNormalizationVersion') === undefined &&
    claimValid(claim, user.id) && claim.get('normalizationVersion') === undefined &&
    claim.get('nickname') === user.get('nickname') && claim.id === user.get('nicknameLower');
}
function checkpointValid(snapshot, uid, requestTime, retainUntil, kind) {
  if (!snapshot.exists) return true;
  const data = snapshot.data();
  if (data.userId !== uid || !sameTime(data.requestCreateTime, requestTime) || !sameTime(data.retainUntil, retainUntil) ||
      !(data.createdAt instanceof Timestamp) || !(data.updatedAt instanceof Timestamp) ||
      data.createdAt.toMillis() < requestTime.toMillis() || data.updatedAt.toMillis() < data.createdAt.toMillis()) return false;
  if (kind === 'main' && data.schemaVersion === 6) {
    try {validateRegistrationCancellationJob(data, {userId: uid, requestCreateTime: requestTime});return true;} catch {return false;}
  }
  if (kind === 'purge' ? data.schemaVersion !== 1 || !['scheduled', 'purging', 'needs-review', 'obsolete'].includes(data.phase) :
    ![1, 2, 3, 4, 5].includes(data.schemaVersion) || !deletionPhases.includes(data.phase)) return false;
  if (data.reservationKey == null) return data.reservationNormalizationVersion === undefined;
  return validNicknameReservationKey(data.reservationKey, data.reservationNormalizationVersion);
}
async function retainedRow(tx, db, uid, user, pub, claim, claims, request, now) {
  if (request.get('userId') !== uid || request.get('status') !== 'pending' || !(request.createTime instanceof Timestamp) ||
      request.createTime.toMillis() > now.toMillis()) return result('issue', 'deletion-request-invalid');
  const identity = {projectId: db.projectId, userId: uid, requestCreateTime: request.createTime};
  const [main, purge] = await tx.getAll(accountDeletionJobRef(db, identity), accountPurgeJobRef(db, identity));
  const retainUntil = Timestamp.fromMillis(request.createTime.toMillis() + accountRetentionMillis);
  if (!checkpointValid(main, uid, request.createTime, retainUntil, 'main') || !checkpointValid(purge, uid, request.createTime, retainUntil, 'purge')) {
    return result('issue', 'deletion-checkpoint-invalid');
  }
  let cancellation;
  try {
    cancellation = registrationCancellationProof(request.get('registrationCancellation'));
    if ([main, purge].some(snapshot => snapshot.exists && !sameRegistrationCancellation(snapshot.get('registrationCancellation'),
      request.get('registrationCancellation')))) return result('issue', 'deletion-cancellation-mismatch');
  } catch {return result('issue', 'deletion-cancellation-invalid');}
  if (cancellation) {
    try {
      registrationCancellationAt(cancellation, request.createTime);
      if (user.exists || claim?.exists || !claims.empty || !tombstone(pub) || !main.exists || !purge.exists) return result('issue', 'cancellation-identity-present');
      await assertRegistrationIdentityAbsent(tx, db, uid, {allowTombstone: true, proof: cancellation, allowRetiredBusiness: true,
        allowBusinessDraining: purge.get('ingressClosedAt') !== null});
      return result('empty');
    } catch {return result('issue', 'cancellation-proof-unavailable');}
  }
  if (!claim || !claimValid(claim, uid) || claims.size !== 1 || claims.docs[0].ref.path !== claim.ref.path) {
    return result('issue', 'retained-claim-invalid');
  }
  if (after(claim.get('createdAt'), request.createTime) || after(claim.createTime, request.createTime)) {
    return result('issue', 'retained-claim-after-request');
  }
  const checkpoints = [purge, main].filter(snapshot => snapshot.exists && snapshot.get('reservationKey') != null);
  if (checkpoints.some(snapshot => snapshot.get('reservationKey') !== claim.id ||
      !sameVersion(snapshot.get('reservationNormalizationVersion'), claim.get('normalizationVersion')))) return result('issue', 'retained-checkpoint-mismatch');
  if (user.exists) {
    // A masked legacy profile can only remain held. Never synthesize a user
    // timestamp, adopt it, or use this proof for an active account.
    const masked = main.get('publicIdentityMaskedAt');
    const allowAbsentCreatedAt = tombstone(pub) && user.get('nicknameNormalizationVersion') === undefined &&
      main.get('schemaVersion') === 5 && main.get('retentionPurgeEnabled') === true && main.get('phase') === 'content-archived' &&
      main.get('reservationKey') === claim.id && purge.get('phase') === 'scheduled' && purge.get('ingressClosedAt') === null &&
      masked instanceof Timestamp && !after(request.createTime, masked) && !after(masked, main.get('updatedAt')) &&
      !after(user.updateTime, request.createTime) && !after(claim.updateTime, request.createTime) &&
      !after(request.createTime, pub.updateTime) && !after(pub.updateTime, main.updateTime);
    if (!identityValid(user.data(), uid, {allowAbsentCreatedAt}) || user.get('nickname') !== claim.get('nickname') || user.get('nicknameLower') !== claim.id ||
        !sameVersion(user.get('nicknameNormalizationVersion'), claim.get('normalizationVersion')) ||
        !(user.createTime instanceof Timestamp) || after(user.createTime, request.createTime) ||
        user.get('createdAt') !== undefined && after(user.get('createdAt'), request.createTime) || !publicMatches(pub, user) && !tombstone(pub)) {
      return result('issue', 'retained-identity-invalid');
    }
  } else if (!tombstone(pub) || !checkpoints.length) return result('issue', 'retained-origin-unavailable');
  return result('retained'); // Passing the deadline never releases a held claim.
}

export async function prepareNicknameNamespaceRow(tx, db, {collection, source, planDigest, operationKey, now}) {
  if (!collections.includes(collection) || !source?.exists || source.ref?.path !== `${collection}/${source.id}` ||
      source.ref.firestore?.projectId !== db.projectId ||
      !(source.updateTime instanceof Timestamp) || !/^[a-f0-9]{64}$/.test(planDigest ?? '') ||
      typeof operationKey !== 'string' || !(now instanceof Timestamp) || typeof db.projectId !== 'string' || !db.projectId) {
    throw Error('nickname-namespace-row-options');
  }
  const uid = collection === 'nicknames' ? source.get('uid') : source.id;
  if (!uidValid(uid)) return result('issue', 'identity-unavailable');
  const [user, pub, request] = await tx.getAll(db.doc(`users/${uid}`), db.doc(`publicProfiles/${uid}`), db.doc(`accountDeletionRequests/${uid}`));
  const claims = await tx.get(db.collection('nicknames').where('uid', '==', uid).limit(2));
  let key = collection === 'nicknames' ? source.id : user.get('nicknameLower');
  if (key === undefined && claims.size === 1) key = claims.docs[0].id;
  const claim = validNicknameReservationKey(key, nicknameNormalizationVersion) ? await tx.get(db.doc(`nicknames/${key}`)) : null;
  const currentSource = collection === 'users' ? user : collection === 'publicProfiles' ? pub : claim;
  if (!currentSource?.exists || !sameTime(source.updateTime, currentSource.updateTime)) return result('issue', 'source-changed');
  if (request.exists) return retainedRow(tx, db, uid, user, pub, claim, claims, request, now);
  // Final purge intentionally leaves an anonymous public marker. With neither
  // identity nor any owned claim, there is nothing to adopt or release.
  if (claims.empty && (!user.exists || tombstone(user)) && (!pub.exists || tombstone(pub))) return result('empty');
  if (!user.exists || !pub.exists || tombstone(pub)) return result('issue', 'identity-orphan');
  if (!identityValid(user.data(), uid) || !publicMatches(pub, user) || user.get('accountStatus') === 'deleted') return result('issue', 'identity-invalid');
  if (!claim || !claimValid(claim, uid) || claim.get('nickname') !== user.get('nickname') || claim.id !== user.get('nicknameLower') ||
      claims.size !== 1 || claims.docs[0].ref.path !== claim.ref.path) return result('issue', 'claim-unavailable');
  const version = user.get('nicknameNormalizationVersion');
  if (!sameVersion(version, claim.get('normalizationVersion'))) return result('issue', 'normalization-mismatch');
  if (version === nicknameNormalizationVersion) return result('current');
  if (!(user.createTime instanceof Timestamp)) return result('issue', 'profile-incarnation-unavailable');
  const receiptId = createHash('sha256').update(JSON.stringify(['adoptNicknameNamespace', planDigest, uid,
    user.createTime.seconds, user.createTime.nanoseconds])).digest('hex');
  const receiptRef = db.doc(`serverOperations/${receiptId}`), receipt = await tx.get(receiptRef);
  let retention;
  try {retention = receiptRetentionFields(operationKey, now, receipt.data());}
  catch {return result('issue', 'operation-retention-unavailable');}
  if (receipt.exists) return result('issue', 'receipt-with-legacy-state');
  let applied = false;
  return {kind: 'adopt', writes: 3, apply: () => {
    if (applied) throw Error('nickname-namespace-row-already-applied');applied = true;
    tx.update(user.ref, {nicknameNormalizationVersion});
    tx.update(claim.ref, {normalizationVersion: nicknameNormalizationVersion});
    tx.create(receiptRef, {...retention, action: 'adoptNicknameNamespace', userId: uid, planDigest,
      profileCreateTime: user.createTime, nicknameLower: claim.id, createdAt: now});
  }};
}
