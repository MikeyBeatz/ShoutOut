import { deploymentPhase, isProductionRuntimeProject, productionRuntimeProfile } from './production_profile.js';
import { capacityDeploymentProfile, isCapacityRuntimeProject } from './capacity_profile.js';
// Committed DEV phase; production needs its independent complete server profile.
// Client data and Remote Config never select a deployment phase.
export const archiveDevDeploymentPhase = 'active';
export function archiveDeploymentProfile(env = process.env, phase = archiveDevDeploymentPhase, capacity = capacityDeploymentProfile(env)) {
  if (!['off', 'capture', 'active', 'rollback'].includes(phase)) throw new Error('invalid-archive-deployment-phase');
  phase = deploymentPhase(env, 'SHOUTOUT_ARCHIVE_RELEASE_PHASE', phase);
  const override = env.SHOUTOUT_ARCHIVE_RELEASE_PHASE;
  if (override && override !== phase && !(phase === 'active' && override === 'rollback')) throw new Error('archive-deployment-phase-escalation');
  if (override) phase = override;
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw new Error('ambiguous-archive-deployment-project');
  const installed = phase !== 'off' && ((projects[0] === 'shoutout-dev-46c81' || isProductionRuntimeProject(projects[0], env)) || isCapacityRuntimeProject(projects[0], capacity)) && !env.FIRESTORE_EMULATOR_HOST;
  return Object.freeze({ phase: installed ? phase : 'off',
    capture: installed, reader: installed && phase !== 'capture', identity: installed,
    identityPurge: installed, maintenance: installed && !capacity.enabled && (phase === 'active' || productionRuntimeProfile(env).enabled), disclosure: installed });
}
