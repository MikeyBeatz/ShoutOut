import { deploymentPhase, isProductionRuntimeProject } from './production_profile.js';
// Local, opt-in successor to the account-wide manual entitlement. No Stripe calls.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity, requireEligibleActor } from './callable_security.js';
import { receiptRetentionFields } from './operation_retention.js';

const fail = (code, message) => { throw new HttpsError(code, message); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
export const branchPremiumPath = (uid, locationId) => `businessProfiles/${uid}/locations/${locationId}/entitlements/premium`;
export function branchPremiumDeploymentProfile(env = process.env) {
  const phase = deploymentPhase(env, 'SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE', env.SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE ?? 'off');
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('invalid-branch-premium-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-branch-premium-project');
  const target = (projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) && !env.FIRESTORE_EMULATOR_HOST;
  // A rollback must retain branch authorization, never revive an account grant.
  return Object.freeze({ phase, enabled: ['active', 'rollback'].includes(phase) && target,
    acceptV3: phase !== 'off' && target });
}
export const branchPremiumConfiguration = branchPremiumDeploymentProfile();
export function branchPremiumState(data, uid, locationId, profileCreateTime = null, locationCreateTime = null) {
  if (data === undefined) return { active: false, revision: 0 };
  if (data?.schemaVersion !== 1 || data.userId !== uid || data.businessLocationId !== locationId ||
      typeof data.active !== 'boolean' || !Number.isSafeInteger(data.revision) || data.revision < 1 ||
      !(data.updatedAt instanceof Timestamp) || !(data.profileCreateTime instanceof Timestamp) ||
      !(data.locationCreateTime instanceof Timestamp) ||
      profileCreateTime !== null && !data.profileCreateTime.isEqual(profileCreateTime) ||
      locationCreateTime !== null && !data.locationCreateTime.isEqual(locationCreateTime) ||
      Object.keys(data).some(k => !['schemaVersion', 'userId', 'businessLocationId', 'active', 'revision', 'updatedAt', 'profileCreateTime', 'locationCreateTime'].includes(k))) {
    fail('failed-precondition', 'business-branch-premium-state-invalid');
  }
  return { active: data.active, revision: data.revision };
}
export function validateSetBranchPremium(input) {
  const fields = ['expectedUserId', 'businessId', 'businessLocationId', 'expectedRevision', 'active', 'idempotencyKey'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !fields.includes(k)) ||
      !id(input.expectedUserId) || !id(input.businessId) || !id(input.businessLocationId) || !id(input.idempotencyKey) ||
      typeof input.active !== 'boolean' || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 ||
      input.expectedRevision >= Number.MAX_SAFE_INTEGER) fail('invalid-argument', 'Invalid branch premium decision.');
  return Object.fromEntries(fields.map(k => [k, input[k]]));
}
export async function setBranchPremiumOperation(request, db, clock = () => new Date()) {
  const actor = requireCallableIdentity(request), input = validateSetBranchPremium(request.data);
  if (actor.uid !== input.expectedUserId) fail('unauthenticated', 'The signed-in account changed.');
  const target = input.businessId, locationId = input.businessLocationId, action = 'setBusinessPremium';
  const fingerprint = hash(JSON.stringify(input));
  const receiptRef = db.doc(`serverOperations/${hash(`${actor.uid}\n${action}\n${input.idempotencyKey}`)}`);
  const auditRef = db.doc(`businessActivationAudits/${receiptRef.id}`), entitlementRef = db.doc(branchPremiumPath(target, locationId));
  return db.runTransaction(async tx => {
    const now = Timestamp.fromDate(clock());
    await requireEligibleActor({ request, db, reader: tx, now: now.toDate() });
    const administrator = await tx.get(db.doc(`accountRoles/${actor.uid}`));
    if (![5, 6].includes(administrator.get('level')) || administrator.get('accountStatus') === 'deleted') fail('permission-denied', 'Administrator permission is required.');
    const [profile, branch, role, deletion, marker, entitlement, receipt, audit] = await tx.getAll(
      db.doc(`businessProfiles/${target}`), db.doc(`businessProfiles/${target}/locations/${locationId}`),
      db.doc(`accountRoles/${target}`), db.doc(`accountDeletionRequests/${target}`), db.doc(`publicProfiles/${target}`), entitlementRef, receiptRef, auditRef);
    if (deletion.exists || marker.get('accountStatus') === 'deleted' || role.get('accountStatus') === 'deleted' ||
        role.get('role') !== 'business' || role.get('level') !== 2 || !profile.exists || !branch.exists ||
        !['active', 'suspended'].includes(profile.get('status'))) fail('failed-precondition', 'business-premium-account-unavailable');
    const state = branchPremiumState(entitlement.data(), target, locationId, profile.createTime, branch.createTime);
    const retention = receiptRetentionFields(input.idempotencyKey, now, receipt.data());
    if (receipt.exists) {
      const saved = receipt.data();
      if (saved.fingerprint !== fingerprint || saved.action !== action) fail('already-exists', 'Idempotency key was already used.');
      if (saved.userId !== actor.uid || saved.authorId !== target || saved.businessLocationId !== locationId ||
          !(saved.targetCreateTime instanceof Timestamp) || !saved.targetCreateTime.isEqual(profile.createTime) ||
          !(saved.locationCreateTime instanceof Timestamp) || !saved.locationCreateTime.isEqual(branch.createTime) ||
          saved.result?.active !== input.active || saved.result?.revision !== input.expectedRevision + 1 ||
          audit.get('operationId') !== receipt.id || audit.get('applicationId') !== target ||
          audit.get('businessLocationId') !== locationId || audit.get('administratorId') !== actor.uid ||
          audit.get('action') !== 'setBranchPremium' || audit.get('after.active') !== input.active ||
          audit.get('revision') !== saved.result.revision) fail('failed-precondition', 'Invalid stored branch premium decision.');
      return saved.result;
    }
    if (state.revision !== input.expectedRevision) fail('failed-precondition', 'business-premium-revision-changed');
    if (input.active && (profile.get('status') !== 'active' || branch.get('active') !== true ||
        branch.get('deleted') !== false)) fail('failed-precondition', 'business-location-unavailable');
    const result = { active: input.active, revision: state.revision + 1 };
    tx.set(entitlementRef, { schemaVersion: 1, userId: target, businessLocationId: locationId,
      ...result, updatedAt: now, profileCreateTime: profile.createTime, locationCreateTime: branch.createTime });
    tx.create(auditRef, { applicationId: target, administratorId: actor.uid, operationId: receiptRef.id,
      businessLocationId: locationId, action: 'setBranchPremium', revision: result.revision,
      before: { active: state.active }, after: { active: result.active }, createdAt: now });
    tx.create(receiptRef, { ...retention, action, userId: actor.uid, authorId: target, businessLocationId: locationId,
      fingerprint, targetCreateTime: profile.createTime, locationCreateTime: branch.createTime, result, createdAt: now });
    return result;
  });
}
