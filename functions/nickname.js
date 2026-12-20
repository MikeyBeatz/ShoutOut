import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { accountDocumentRefs } from './callable_security.js';
import { receiptRetentionFields } from './operation_retention.js';
import { normalizeNickname, nicknameNormalizationVersion } from './nickname_normalization.js';
import { currentNicknameIdentity, nicknameCancellationRef } from './nickname_identity.js';
import { prepareNicknameCancellation } from './nickname_cancellation.js';
import { nicknameNamespaceMutationPatch } from './nickname_namespace_epoch.js';
export { normalizeNickname, nicknameNormalizationVersion } from './nickname_normalization.js';

const fail = (code, message) => { throw new HttpsError(code, message); };
const hash = value => createHash('sha256').update(value).digest('hex');
const exact = (data, fields) => data && typeof data === 'object' && !Array.isArray(data) &&
  Object.keys(data).length === fields.length && fields.every(field => Object.hasOwn(data, field));
const avatars = ['fox', 'owl', 'otter', 'raccoon', 'robot', 'astronaut', 'cactus', 'mushroom', 'moon', 'comet',
  'cat', 'dragon', 'mountain', 'lightning', 'controller', 'octopus', 'bear', 'panda', 'rabbit', 'penguin', 'frog', 'dog', 'hedgehog', 'parrot'];
const colors = ['teal', 'navy', 'aqua', 'purple', 'coral', 'gold', 'green', 'rose', 'sky', 'indigo', 'pink', 'orange', 'lime', 'mint', 'brown', 'slate'];
const avatarFields = ['avatarId', 'avatarBackgroundStart', 'avatarBackgroundEnd', 'avatarGradientDirection'];
const roles = { user: 1, business: 2, moderator: 3, seniorModerator: 4, administrator: 5, owner: 6 };
const avatarValid = value => avatars.includes(value.avatarId) && colors.includes(value.avatarBackgroundStart) &&
  colors.includes(value.avatarBackgroundEnd) && ['horizontal', 'diagonal', 'vertical'].includes(value.avatarGradientDirection);

// Keep the public projection identical for new and recovered profiles.
export function nicknamePublicProfile(nickname, avatar, role) {
  const publicRole = role.get('role');
  if (role.exists && (typeof publicRole !== 'string' || !Object.hasOwn(roles, publicRole) || roles[publicRole] !== role.get('level'))) {
    fail('failed-precondition', 'nickname-role-state-invalid');
  }
  return { nickname, ...Object.fromEntries(avatarFields.map(f => [f, avatar[f]])), ...(role.exists ? { publicRole } : {}) };
}

export function validateNicknameRequest(data) {
  const fields = ['expectedUserId', 'idempotencyKey', 'mode', 'nickname', ...(data?.mode === 'create' ? ['initialProfile'] : [])];
  if (!exact(data, fields) || !['create', 'rename'].includes(data.mode) ||
      typeof data.expectedUserId !== 'string' || !data.expectedUserId || data.expectedUserId.length > 128 || data.expectedUserId.includes('/') ||
      typeof data.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.idempotencyKey)) fail('invalid-argument', 'nickname-request-invalid');
  const key = normalizeNickname(data.nickname);
  if (data.mode === 'create') {
    const p = data.initialProfile;
    if (!exact(p, ['language', ...avatarFields]) || !['cs', 'en', 'de', 'pl', 'sk', 'uk', 'vi', 'it', 'fr', 'eo'].includes(p.language) ||
        !avatarValid(p)) fail('invalid-argument', 'nickname-profile-invalid');
  }
  return { ...data, ...(data.mode === 'create' ? { initialProfile: { ...data.initialProfile } } : {}), nicknameLower: key };
}
function existingIdentity(profile, publicProfile, uid) {
  const p = profile.data(), pub = publicProfile.data();
  let canonical;
  try { canonical = normalizeNickname(p?.nickname); }
  catch { fail('failed-precondition', 'nickname-legacy-state-unresolved'); }
  if (!profile.exists || !publicProfile.exists || p.accountStatus === 'deleted' || pub.accountStatus === 'deleted' ||
      p.nicknameLower !== canonical || pub.nickname !== p.nickname ||
      ![undefined, nicknameNormalizationVersion].includes(p.nicknameNormalizationVersion) ||
      !avatarValid(p) || avatarFields.some(field => p[field] !== pub[field]) || !(p.createdAt instanceof Timestamp) ||
      !Number.isSafeInteger(p.nicknameChangeCount ?? 0) || (p.nicknameChangeCount ?? 0) < 0 ||
      !uid) fail('failed-precondition', 'nickname-legacy-state-unresolved');
  return p;
}
export async function setNicknameOperation(request, db, { auth, clock = () => new Date() } = {}) {
  if (request?.data?.mode === 'cancel-registration') return prepareNicknameCancellation(request, db, { auth, clock });
  const input = validateNicknameRequest(request?.data);
  const { uid, born } = await currentNicknameIdentity(request, auth, clock);
  const fingerprint = hash(JSON.stringify([input.mode, input.nickname, input.initialProfile?.language ?? null,
    ...avatarFields.map(field => input.initialProfile?.[field] ?? null)]));
  const receiptRef = db.doc(`serverOperations/${hash(`${uid}\nsetNickname\n${input.idempotencyKey}`)}`);
  const refs = accountDocumentRefs(db, uid), pubRef = db.doc(`publicProfiles/${uid}`), claimRef = db.doc(`nicknames/${input.nicknameLower}`);
  return db.runTransaction(async tx => {
    const now = Timestamp.fromDate(clock());
    const [profile, pub, legal, ban, deletion, role, receipt, claim, control, cancellation] = await tx.getAll(refs.profile, pubRef, refs.legal,
      refs.ban, refs.deletion, db.doc(`accountRoles/${uid}`), receiptRef, claimRef, db.doc('nicknameAuthorityControl/current'),
      nicknameCancellationRef(db, uid, born));
    // Future activation requires a complete namespace audit AFTER direct writers
    // are closed. No guessed legacy key, automatic bootstrap, or implicit migration.
    if (control.get('schemaVersion') !== 1 || control.get('mode') !== 'ready' ||
        control.get('normalizationVersion') !== nicknameNormalizationVersion) fail('failed-precondition', 'nickname-authority-not-ready');
    if (cancellation.exists || deletion.get('registrationCancellation') !== undefined) fail('failed-precondition', 'nickname-registration-cancellation-pending');
    if (!legal.exists) fail('failed-precondition', 'Current legal terms must be accepted.');
    const expires = ban.get('expiresAt');
    if (ban.exists && (expires == null || !(expires instanceof Timestamp) || expires.toMillis() > now.toMillis())) fail('permission-denied', 'nickname-account-blocked');
    if (deletion.exists || role.get('accountStatus') === 'deleted' || profile.get('accountStatus') === 'deleted' || pub.get('accountStatus') === 'deleted') {
      fail('failed-precondition', 'Account deletion is pending.');
    }
    if (profile.exists && (!(profile.get('createdAt') instanceof Timestamp) ||
        profile.get('createdAt').toMillis() < born || profile.createTime.toMillis() < born)) {
      fail('unauthenticated', 'nickname-account-incarnation-changed');
    }
    const retention = receiptRetentionFields(input.idempotencyKey, now, receipt.data());
    if (receipt.exists) {
      const saved = receipt.data();
      if (saved.action !== 'setNickname' || saved.userId !== uid || saved.fingerprint !== fingerprint) fail('already-exists', 'Idempotency key was already used.');
      if (saved.authCreatedAtMillis !== born || !profile.exists || !pub.exists || !(saved.profileCreatedAt instanceof Timestamp) ||
          !(profile.get('createdAt') instanceof Timestamp) || !profile.get('createdAt').isEqual(saved.profileCreatedAt) || saved.profileCreateTime !== undefined &&
          (!(saved.profileCreateTime instanceof Timestamp) || !saved.profileCreateTime.isEqual(profile.createTime)) ||
          saved.result?.normalizationVersion !== nicknameNormalizationVersion || saved.result?.nickname !== input.nickname ||
          saved.result?.nicknameLower !== input.nicknameLower || saved.result?.mode !== input.mode) fail('failed-precondition', 'nickname-receipt-invalid');
      return saved.result; // Never restore a previous name after a later rename.
    }
    let createdAt = now, profileCreateTime = null;
    const namespacePatch = nicknameNamespaceMutationPatch(control.data());
    const result = { mode: input.mode, nickname: input.nickname, nicknameLower: input.nicknameLower, normalizationVersion: nicknameNormalizationVersion };
    if (input.mode === 'create') {
      if (profile.exists || pub.exists) fail('failed-precondition', 'nickname-profile-already-exists');
      if (claim.exists) fail('already-exists', 'nickname-taken');
      const initial = input.initialProfile;
      const publicData = nicknamePublicProfile(input.nickname, initial, role);
      tx.create(refs.profile, { nickname: input.nickname, nicknameLower: input.nicknameLower, nicknameNormalizationVersion,
        createdAt: now, nicknameChangedAt: now, nicknameChangeCount: 0, emailVerified: true, language: initial.language,
        themeMode: 'system', showOnboardingHelp: true, onboardingStep: 0, ...Object.fromEntries(avatarFields.map(f => [f, initial[f]])) });
      tx.create(pubRef, publicData);
    } else {
      const current = existingIdentity(profile, pub, uid), previousKey = current.nicknameLower;
      if (previousKey === input.nicknameLower) fail('invalid-argument', 'nickname-unchanged');
      const previousClaim = await tx.get(db.doc(`nicknames/${previousKey}`));
      if (previousClaim.get('uid') !== uid || previousClaim.get('nickname') !== current.nickname ||
          previousClaim.get('nicknameLower') !== previousKey || !(previousClaim.get('createdAt') instanceof Timestamp) ||
          previousClaim.get('normalizationVersion') !== current.nicknameNormalizationVersion) {
        fail('failed-precondition', 'nickname-legacy-state-unresolved');
      }
      if (claim.exists) fail('already-exists', 'nickname-taken');
      const count = current.nicknameChangeCount ?? 0;
      if (count > 0 && (!(current.nicknameChangedAt instanceof Timestamp) || now.toMillis() < current.nicknameChangedAt.toMillis() + 30 * 86400000)) {
        fail('failed-precondition', 'nickname-change-too-soon');
      }
      if (!Number.isSafeInteger(count + 1)) fail('failed-precondition', 'nickname-legacy-state-unresolved');
      createdAt = current.createdAt; profileCreateTime = profile.createTime;
      tx.delete(previousClaim.ref);
      tx.update(refs.profile, { nickname: input.nickname, nicknameLower: input.nicknameLower, nicknameNormalizationVersion,
        nicknameChangedAt: now, nicknameChangeCount: count + 1 });
      tx.update(pubRef, { nickname: input.nickname });
    }
    tx.create(claimRef, { uid, nickname: input.nickname, nicknameLower: input.nicknameLower,
      normalizationVersion: nicknameNormalizationVersion, createdAt: now });
    if (namespacePatch) tx.update(control.ref, namespacePatch);
    tx.create(receiptRef, { ...retention, action: 'setNickname', userId: uid, fingerprint, authCreatedAtMillis: born,
      profileCreatedAt: createdAt, ...(profileCreateTime ? { profileCreateTime } : {}), result, createdAt: now });
    return result;
  });
}
