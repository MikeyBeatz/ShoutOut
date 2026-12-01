import { capacityDeploymentProfile, isCapacityRuntimeProject } from './capacity_profile.js';
// Local preparation only. A future exact release must activate the provider
// and compatibility together after the checked data/reader transition.
export const geographyDevDeploymentPhase = 'active';
export function geographyDeploymentProfile(env = process.env, phase = geographyDevDeploymentPhase, capacity = capacityDeploymentProfile(env)) {
  if (!['off', 'compatibility', 'active'].includes(phase)) throw Error('invalid-geography-deployment-phase');
  const override = env.SHOUTOUT_GEOGRAPHY_RELEASE_PHASE;
  if (override && override !== phase && !(phase === 'active' && override === 'compatibility')) throw Error('geography-deployment-phase-escalation');
  if (override) phase = override;
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-geography-deployment-project');
  const installed = (projects[0] === 'shoutout-dev-46c81' || isCapacityRuntimeProject(projects[0], capacity)) && !env.FIRESTORE_EMULATOR_HOST;
  if (capacity.enabled && phase === 'active') phase = 'compatibility';
  return Object.freeze({ phase: installed ? phase : 'off', enabled: installed && phase === 'active',
    compatibilityEnabled: installed && phase !== 'off' });
}
export const geographyConfiguration = geographyDeploymentProfile();
export function geographyServiceAccountOptions(env = process.env, profile = geographyConfiguration) {
  if (!profile.enabled) return {};
  const account = env.SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT;
  if (typeof account !== 'string' || !/^\d+-compute@developer\.gserviceaccount\.com$/.test(account) &&
      !/^[a-z][a-z0-9-]{4,28}@shoutout-dev-46c81\.iam\.gserviceaccount\.com$/.test(account)) throw Error('geography-existing-runtime-account-required');
  return { serviceAccount: account };
}
export const geographyCompatibilityBinding = Symbol('geography-compatibility');
export const geographyCompatibilityEnabled = db => db?.[geographyCompatibilityBinding] === true;

// Server-only transaction capability; never serialized into a client/source body.
export const geographyArchiveChanges = Symbol('geography-archive-changes');
export function registerGeographyArchiveChange(tx, source, geography) {
  if (!tx[geographyArchiveChanges]) Object.defineProperty(tx, geographyArchiveChanges, { value: new Map() });
  tx[geographyArchiveChanges].set(source.ref.path, { archiveKey: source.get('contentArchiveKey'), createTime: source.createTime, geography });
}
