import { deploymentPhase, isProductionRuntimeProject } from './production_profile.js';
// Explicit DEV phase or checked managed production; other targets stay off.
export function businessPromoDeploymentProfile(env = process.env) {
  const phase = deploymentPhase(env, 'SHOUTOUT_BUSINESS_PROMO_PHASE', env.SHOUTOUT_BUSINESS_PROMO_PHASE ?? 'off');
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('invalid-business-promo-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-business-promo-project');
  return Object.freeze({ enabled: phase === 'active' && (projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) && !env.FIRESTORE_EMULATOR_HOST });
}
