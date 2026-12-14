import { deploymentPhase, isProductionRuntimeProject, productionRuntimeProfile } from './production_profile.js';
import { HttpsError } from 'firebase-functions/v2/https';
export function businessIdentityDeploymentProfile(env = process.env) {
  const phase = deploymentPhase(env, 'SHOUTOUT_BUSINESS_IDENTITY_PHASE', env.SHOUTOUT_BUSINESS_IDENTITY_PHASE ?? 'off');
  if (!['off', 'paused', 'active', 'rollback'].includes(phase)) throw Error('invalid-business-identity-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-business-identity-project');
  const target = (projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) && !env.FIRESTORE_EMULATOR_HOST;
  const controlDigest = env.SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST ?? productionRuntimeProfile(env).planDigest;
  if (target && phase !== 'off' && !/^[a-f0-9]{64}$/.test(controlDigest ?? '')) throw Error('business-identity-plan-digest-required');
  return Object.freeze({ phase, paused: target && phase === 'paused', enabled: target && ['active', 'rollback'].includes(phase),
    correctionsEnabled: target && phase === 'active', acceptCorrectionReplay: target && phase !== 'off', cleanupEnabled: target && phase !== 'off', controlDigest });
}
export const businessIdentityConfiguration = businessIdentityDeploymentProfile();
export async function assertBusinessIdentityControl(tx, db, digest) {
  if (digest === null) return;
  const snapshot = await tx.get(db.doc('businessIdentityControl/current'));
  if (!/^[a-f0-9]{64}$/.test(digest ?? '') || snapshot.get('schemaVersion') !== 1 ||
      !['active', 'rollback'].includes(snapshot.get('mode')) || snapshot.get('planDigest') !== digest || snapshot.get('coverageAudited') !== true) {
    throw new HttpsError('unavailable', 'business-identity-transition-unavailable');
  }
}
