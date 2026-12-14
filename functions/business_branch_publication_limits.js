import { deploymentPhase, isProductionRuntimeProject } from './production_profile.js';
// Branch publication quotas reuse the existing private rateLimits account tree.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

export function branchPublicationProfile(env = process.env) {
  const phase = deploymentPhase(env, 'SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE', env.SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE ?? 'off');
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('invalid-branch-publication-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-branch-publication-project');
  const target = (projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) && !env.FIRESTORE_EMULATOR_HOST;
  return Object.freeze({ phase, enabled: ['active', 'rollback'].includes(phase) && target,
    capture: phase !== 'off' && target });
}
export const branchPublicationConfiguration = branchPublicationProfile();
export const branchPublicationIndex = Object.freeze({ collectionGroup: 'shouts', queryScope: 'COLLECTION',
  fields: [{ fieldPath: 'authorId', order: 'ASCENDING' }, { fieldPath: 'businessLocationId', order: 'ASCENDING' },
    { fieldPath: 'createdAt', order: 'DESCENDING' }] });

export function branchPublicationQuery(db, uid, locationId, { since = null, limit = 1 } = {}) {
  if (![uid, locationId].every(v => typeof v === 'string' && v.length > 0))
    throw new HttpsError('invalid-argument', 'Invalid branch publication scope.');
  if (![1, 51].includes(limit) || since !== null && !(since instanceof Timestamp)) throw Error('invalid-branch-history-query');
  let query = db.collection('shouts').where('authorId', '==', uid).where('businessLocationId', '==', locationId);
  if (since !== null) query = query.where('createdAt', '>=', since);
  return query.orderBy('createdAt', 'desc').limit(limit).select('createdAt');
}

const day = 86400000;
const fail = message => { throw new HttpsError('failed-precondition', message); };
const sameTime = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
export function branchPublicationScope(uid, locationId, profileCreateTime, locationCreateTime) {
  if (![uid, locationId].every(v => typeof v === 'string' && v.length > 0) ||
      ![profileCreateTime, locationCreateTime].every(v => v instanceof Timestamp)) fail('branch-publication-origin-unavailable');
  return { userId: uid, businessLocationId: locationId, profileCreateTime, locationCreateTime };
}
export function branchPublicationRatePath(scope) {
  const serialize = t => [t.seconds, t.nanoseconds];
  const key = createHash('sha256').update(JSON.stringify([scope.userId, scope.businessLocationId,
    serialize(scope.profileCreateTime), serialize(scope.locationCreateTime)])).digest('hex');
  return `rateLimits/${scope.userId}/actions/shout_branch_${key}`;
}
export function validateBranchPublicationRate(data, scope) {
  if (data === undefined) return null;
  const allowed = ['schemaVersion', 'mode', ...Object.keys(scope), 'lastAt', 'lastEventId', 'windowStartedAt', 'count'];
  if (!data || data.schemaVersion !== 1 || !['capture', 'active'].includes(data.mode) ||
      data.userId !== scope.userId || data.businessLocationId !== scope.businessLocationId ||
      !sameTime(data.profileCreateTime, scope.profileCreateTime) || !sameTime(data.locationCreateTime, scope.locationCreateTime) ||
      ![data.lastAt, data.windowStartedAt].every(t => t instanceof Timestamp) ||
      !Number.isSafeInteger(data.count) || data.count < 1 || data.count > 50 ||
      typeof data.lastEventId !== 'string' || !data.lastEventId || Object.keys(data).some(k => !allowed.includes(k)))
    fail('branch-publication-rate-invalid');
  return data;
}

export async function inspectBranchPublicationRate(transaction, db, scope) {
  const reference = db.doc(branchPublicationRatePath(scope));
  const snapshot = await transaction.get(reference);
  const stored = validateBranchPublicationRate(snapshot.data(), scope);
  return { reference, stored };
}
export async function readBranchPublicationRate(transaction, db, scope, aggregate, now, enabled, inspected = null) {
  const { reference, stored } = inspected ?? await inspectBranchPublicationRate(transaction, db, scope);
  const active = enabled || stored?.mode === 'active';
  const latest = await latestBranchPublication(transaction, db, scope.userId, scope.businessLocationId);
  if (!stored && !aggregate && latest) fail('branch-publication-origin-unavailable');
  let previous = stored;
  const lastAt = stored && (!latest || stored.lastAt.toMillis() > latest.toMillis()) ? stored.lastAt : latest;
  // Capture and first activation reconcile metadata after legacy writers drain.
  // Already-active records are advanced in the transaction, without rescanning.
  if (!stored || stored.mode !== 'active') {
    // A legacy writer can reset the shared window while a capture row is idle.
    // Adopt that new legacy window; only activated rows own their reset time.
    const storedWindowCurrent = stored && now.toMillis() < stored.windowStartedAt.toMillis() + day;
    const seed = stored && (storedWindowCurrent || stored.mode === 'active')
      ? stored.windowStartedAt : aggregate?.windowStartedAt;
    const windowStartedAt = seed && now.toMillis() < seed.toMillis() + day ? seed : now;
    const page = await transaction.get(branchPublicationQuery(db, scope.userId, scope.businessLocationId, { since: windowStartedAt, limit: 51 }));
    if (page.size > 50) throw new HttpsError('resource-exhausted', 'rate-shout-branch-daily-limit');
    for (const row of page.docs) if (!(row.get('createdAt') instanceof Timestamp)) fail('branch-publication-history-invalid');
    const retained = stored && stored.windowStartedAt.isEqual(windowStartedAt) ? stored.count : 0;
    const count = Math.max(page.size, retained);
    previous = count ? { lastAt, lastEventId: 'adopted', windowStartedAt, count } : null;
  }
  return { reference, previous, lastAt, metadata: { schemaVersion: 1, mode: active ? 'active' : 'capture', ...scope }, active };
}
export async function latestBranchPublication(transaction, db, uid, locationId) {
  const page = await transaction.get(branchPublicationQuery(db, uid, locationId));
  if (page.empty) return null;
  const value = page.docs[0].get('createdAt');
  if (!(value instanceof Timestamp)) throw new HttpsError('failed-precondition', 'Invalid branch publication timestamp.');
  return value;
}
