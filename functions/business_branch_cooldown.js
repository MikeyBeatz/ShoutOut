// Publication spacing follows the verified branch, including removed Shouts.
// No new mutable counters or retention state are introduced here.
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

export function branchCooldownProfile(env = process.env) {
  const phase = env.SHOUTOUT_BUSINESS_BRANCH_COOLDOWN_PHASE ?? 'off';
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('invalid-branch-cooldown-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-branch-cooldown-project');
  return Object.freeze({ phase, enabled: ['active', 'rollback'].includes(phase) &&
    projects[0] === 'shoutout-dev-46c81' && !env.FIRESTORE_EMULATOR_HOST });
}
export const branchCooldownConfiguration = branchCooldownProfile();
export const branchCooldownIndex = Object.freeze({ collectionGroup: 'shouts', queryScope: 'COLLECTION',
  fields: [{ fieldPath: 'authorId', order: 'ASCENDING' }, { fieldPath: 'businessLocationId', order: 'ASCENDING' },
    { fieldPath: 'createdAt', order: 'DESCENDING' }] });

export function branchCooldownQuery(db, uid, locationId) {
  if (![uid, locationId].every(v => typeof v === 'string' && v.length > 0))
    throw new HttpsError('invalid-argument', 'Invalid branch publication scope.');
  return db.collection('shouts').where('authorId', '==', uid).where('businessLocationId', '==', locationId)
    .orderBy('createdAt', 'desc').limit(1).select('createdAt');
}
export async function latestBranchPublication(transaction, db, uid, locationId) {
  const page = await transaction.get(branchCooldownQuery(db, uid, locationId));
  if (page.empty) return null;
  const value = page.docs[0].get('createdAt');
  if (!(value instanceof Timestamp)) throw new HttpsError('failed-precondition', 'Invalid branch publication timestamp.');
  return value;
}
