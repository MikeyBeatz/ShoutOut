import { deploymentPhase, isProductionRuntimeProject } from './production_profile.js';
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity, requireEligibleActor } from './callable_security.js';
import { receiptRetentionFields } from './operation_retention.js';

const fail = (code, message) => { throw new HttpsError(code, message); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
export const businessPremiumPath = uid => `businessProfiles/${uid}/entitlements/premium`;
export function businessPremiumDeploymentProfile(env = process.env) {
  const phase = deploymentPhase(env, 'SHOUTOUT_BUSINESS_PREMIUM_PHASE', env.SHOUTOUT_BUSINESS_PREMIUM_PHASE ?? 'off');
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('invalid-business-premium-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-business-premium-project');
  const target = (projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) && !env.FIRESTORE_EMULATOR_HOST;
  return Object.freeze({ phase, enabled: phase === 'active' && target,
    acceptV2: ['compatibility', 'active', 'rollback'].includes(phase) && target });
}
export const businessPremiumConfiguration = businessPremiumDeploymentProfile();
export function premiumState(data, uid, profileCreateTime = null) {
  if (data === undefined) return { active: false, revision: 0 };
  if (data?.schemaVersion !== 1 || data.userId !== uid || typeof data.active !== 'boolean' ||
      !Number.isSafeInteger(data.revision) || data.revision < 1 || !(data.updatedAt instanceof Timestamp) ||
      !(data.profileCreateTime instanceof Timestamp) || profileCreateTime !== null && !data.profileCreateTime.isEqual(profileCreateTime) ||
      Object.keys(data).some(k => !['schemaVersion', 'userId', 'active', 'revision', 'updatedAt', 'profileCreateTime'].includes(k))) {
    fail('failed-precondition', 'business-premium-state-invalid');
  }
  return { active: data.active, revision: data.revision };
}
export function validatePremiumPublication(input, { isBusiness, active = false }) {
  const promoted = input.businessHighlighted === true || input.businessSpotlight === true;
  const extended = input.businessExtendedDuration === true;
  if ((promoted || extended) && (!isBusiness || !active)) fail('permission-denied', 'business-premium-required');
  if ((input.businessHighlighted === true) !== (input.businessSpotlight === true)) fail('invalid-argument', 'business-promotion-options-changed');
  if (extended ? !isBusiness || ![4320, 5760, 7200, 8640, 10080].includes(input.durationMinutes) : input.durationMinutes !== 2880) {
    fail('invalid-argument', 'shout-duration-policy-changed');
  }
}
export function validateSetBusinessPremium(input) {
  const fields = ['expectedUserId', 'businessId', 'expectedRevision', 'active', 'idempotencyKey'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !fields.includes(k)) ||
      !id(input.expectedUserId) || !id(input.businessId) || !id(input.idempotencyKey) || typeof input.active !== 'boolean' ||
      !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || input.expectedRevision >= Number.MAX_SAFE_INTEGER) {
    fail('invalid-argument', 'Invalid Business premium decision.');
  }
  return Object.fromEntries(fields.map(k => [k, input[k]]));
}
export async function setBusinessPremiumOperation(request, db, clock = () => new Date()) {
  const actor = requireCallableIdentity(request), input = validateSetBusinessPremium(request.data);
  if (actor.uid !== input.expectedUserId) fail('unauthenticated', 'The signed-in account changed.');
  const target = input.businessId, action = 'setBusinessPremium', fingerprint = hash(JSON.stringify(input));
  const receiptRef = db.doc(`serverOperations/${hash(`${actor.uid}\n${action}\n${input.idempotencyKey}`)}`);
  const auditRef = db.doc(`businessActivationAudits/${receiptRef.id}`), entitlementRef = db.doc(businessPremiumPath(target));
  return db.runTransaction(async tx => {
    const now = Timestamp.fromDate(clock());
    await requireEligibleActor({ request, db, reader: tx, now: now.toDate() });
    const administrator = await tx.get(db.doc(`accountRoles/${actor.uid}`));
    if (![5, 6].includes(administrator.get('level')) || administrator.get('accountStatus') === 'deleted') fail('permission-denied', 'Administrator permission is required.');
    const [profile, role, deletion, marker, entitlement, receipt, audit] = await tx.getAll(db.doc(`businessProfiles/${target}`),
      db.doc(`accountRoles/${target}`), db.doc(`accountDeletionRequests/${target}`), db.doc(`publicProfiles/${target}`), entitlementRef, receiptRef, auditRef);
    if (deletion.exists || marker.get('accountStatus') === 'deleted' || role.get('accountStatus') === 'deleted' ||
        role.get('role') !== 'business' || role.get('level') !== 2 || !profile.exists ||
        !['active', 'suspended'].includes(profile.get('status'))) fail('failed-precondition', 'business-premium-account-unavailable');
    const state = premiumState(entitlement.data(), target, profile.createTime), retention = receiptRetentionFields(input.idempotencyKey, now, receipt.data());
    if (receipt.exists) {
      const saved = receipt.data();
      if (saved.fingerprint !== fingerprint || saved.action !== action) fail('already-exists', 'Idempotency key was already used.');
      if (saved.userId !== actor.uid || saved.authorId !== target || !(saved.targetCreateTime instanceof Timestamp) || !saved.targetCreateTime.isEqual(profile.createTime) ||
          saved.result?.active !== input.active || saved.result?.revision !== input.expectedRevision + 1 ||
          audit.get('operationId') !== receipt.id || audit.get('applicationId') !== target || audit.get('action') !== 'setPremium' ||
          audit.get('after.active') !== input.active || audit.get('revision') !== saved.result.revision) fail('failed-precondition', 'Invalid stored premium decision.');
      return saved.result; // Never reapply a historical grant after a later revocation.
    }
    if (state.revision !== input.expectedRevision) fail('failed-precondition', 'business-premium-revision-changed');
    if (input.active && profile.get('status') !== 'active') fail('failed-precondition', 'business-premium-account-unavailable');
    const result = { active: input.active, revision: state.revision + 1 };
    tx.set(entitlementRef, { schemaVersion: 1, userId: target, ...result, updatedAt: now, profileCreateTime: profile.createTime });
    tx.create(auditRef, { applicationId: target, administratorId: actor.uid, operationId: receipt.id, action: 'setPremium',
      revision: result.revision, before: { active: state.active }, after: { active: result.active }, createdAt: now });
    tx.create(receiptRef, { ...retention, action, userId: actor.uid, authorId: target, fingerprint, targetCreateTime: profile.createTime, result, createdAt: now });
    return result;
  });
}
