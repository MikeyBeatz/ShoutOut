import { deploymentPhase, isProductionRuntimeProject } from './production_profile.js';
import { capacityDeploymentProfile, isCapacityRuntimeProject } from './capacity_profile.js';
// DEV optimization or independent managed production. Other targets stay off.
export const feedReadDevPhase = 'active';
export function feedReadDeploymentProfile(env = process.env, phase = feedReadDevPhase, capacity = capacityDeploymentProfile(env)) {
  if (!['compatibility', 'active'].includes(phase)) throw Error('invalid-feed-read-phase');
  phase = deploymentPhase(env, 'SHOUTOUT_FEED_READ_RELEASE_PHASE', phase);
  const override = env.SHOUTOUT_FEED_READ_RELEASE_PHASE;
  if (override && (!['compatibility', 'active'].includes(override) || phase === 'compatibility' && override === 'active')) throw Error('feed-read-phase-escalation');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-feed-read-project');
  const installed = ((projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) || isCapacityRuntimeProject(projects[0], capacity)) && !env.FIRESTORE_EMULATOR_HOST;
  phase = installed ? override ?? phase : 'off';
  return Object.freeze({ phase, enabled: phase === 'active' });
}
export const feedReadConfiguration = feedReadDeploymentProfile();
