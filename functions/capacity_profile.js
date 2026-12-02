// Approved isolated B profile. Exact source/full CI, target and cost admission
// remain mandatory; this switch alone starts no installation or workload.
export const capacityProjectId = 'shoutout-capacity-20261201';
export const capacityReleasePhase = 'active';
export const capacityEndpoints = Object.freeze(['getFeedPage', 'getReadStatePage', 'syncReadBatch',
  'createShout', 'createComment', 'toggleShoutReaction', 'toggleShoutSave', 'createContentReport']);

export function capacityDeploymentProfile(env = process.env, phase = capacityReleasePhase) {
  if (!['off', 'active'].includes(phase)) throw Error('capacity-invalid-release-phase');
  // An environment variable may disable a release, never elevate the committed phase.
  const override = env.SHOUTOUT_CAPACITY_PHASE;
  if (override && !['off', phase].includes(override)) throw Error('capacity-release-escalation');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('capacity-ambiguous-project');
  const enabled = (override ?? phase) === 'active' && projects[0] === capacityProjectId && !env.FIRESTORE_EMULATOR_HOST;
  return Object.freeze({ projectId: capacityProjectId, phase: enabled ? 'active' : 'off', enabled,
    geographyProvider: false, maintenance: false, browserCapacityVerified: false });
}
export const capacityConfiguration = capacityDeploymentProfile();

export function capacityCallableOptions(endpoint, env = process.env, profile = capacityDeploymentProfile(env)) {
  if (!capacityEndpoints.includes(endpoint)) throw Error('capacity-endpoint-not-allowlisted');
  if (!profile.enabled) return {};
  if (profile.projectId !== capacityProjectId || capacityDeploymentProfile(env, 'active').enabled !== true) throw Error('capacity-exact-project-required');
  return { cpu: 1, memory: '512MiB', minInstances: 0, maxInstances: endpoint === 'getFeedPage' ? 5 : 2,
    concurrency: 8, timeoutSeconds: 15, serviceAccount: `capacity-runtime@${capacityProjectId}.iam.gserviceaccount.com` };
}

export function isCapacityRuntimeProject(projectId, profile = capacityConfiguration) {
  return profile.enabled === true && profile.projectId === capacityProjectId && projectId === capacityProjectId;
}
