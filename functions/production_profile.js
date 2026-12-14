import contract from './production_profile_contract.js';

export const productionContract = Object.freeze({ ...contract,
  features: Object.freeze(contract.features), rollbackDisabledFeatures: Object.freeze(contract.rollbackDisabledFeatures),
  phases: Object.freeze(Object.fromEntries(Object.entries(contract.phases).map(([k, v]) => [k, Object.freeze(v)]))) });
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const fail = reason => { throw Error('production-profile-' + reason); };

// Only server-owned deployment environment selects this profile. It is never
// inferred from a DEV phase, client payload or the mere presence of a project.
export function productionRuntimeProfile(env = process.env) {
  const profile = env.SHOUTOUT_PRODUCTION_PROFILE ?? 'off';
  const phase = env.SHOUTOUT_PRODUCTION_RELEASE_PHASE ?? 'off';
  if (!['off', contract.profile].includes(profile) || !['off', 'active', 'rollback'].includes(phase)) fail('invalid');
  if (profile === 'off' || phase === 'off') {
    if (phase !== 'off' || env.SHOUTOUT_PRODUCTION_PLAN_DIGEST !== undefined) fail('incomplete');
    return Object.freeze({ enabled: false, phase: 'off', planDigest: null });
  }
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (!projects.length || projects.some(p => p !== contract.projectId) ||
      env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || env.STORAGE_EMULATOR_HOST || env.FIREBASE_STORAGE_EMULATOR_HOST) fail('project');
  if (!digest(env.SHOUTOUT_PRODUCTION_PLAN_DIGEST)) fail('digest');
  for (const [field, values] of Object.entries(contract.phases)) {
    if (env[field] !== undefined && env[field] !== values[phase === 'active' ? 0 : 1]) fail('component-phase');
  }
  if (env.SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST !== undefined &&
      env.SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST !== env.SHOUTOUT_PRODUCTION_PLAN_DIGEST) fail('identity-digest');
  return Object.freeze({ enabled: true, phase, planDigest: env.SHOUTOUT_PRODUCTION_PLAN_DIGEST });
}
export function deploymentPhase(env, field, devPhase) {
  const production = productionRuntimeProfile(env);
  return production.enabled ? contract.phases[field][production.phase === 'active' ? 0 : 1] : devPhase;
}
export function isProductionRuntimeProject(projectId, env = process.env) {
  return projectId === contract.projectId && productionRuntimeProfile(env).enabled;
}
export function assertProductionDatabase(db, env = process.env) {
  const production = productionRuntimeProfile(env);
  if ([env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].includes(contract.projectId) && !production.enabled ||
      production.enabled && db?.projectId !== contract.projectId ||
      db?.projectId === contract.projectId && !production.enabled) fail('database');
}
export function validateProductionWebProfile(config) {
  const profile = Object.hasOwn(config, 'runtimeProfile') ? config.runtimeProfile : 'off';
  if (!['off', contract.profile].includes(profile)) fail('web-profile');
  if (profile === 'off') {
    if (config.productionReleasePhase !== undefined || config.productionPlanDigest !== undefined ||
        config.environment === 'prod' && contract.features.some(k => config[k] === true)) fail('web-incomplete');
    return false;
  }
  if (config.environment !== 'prod' || config.firebase?.projectId !== contract.projectId ||
      config.hostingSite !== contract.hostingSite || config.appUrl !== contract.appUrl ||
      !['active', 'rollback'].includes(config.productionReleasePhase) || !digest(config.productionPlanDigest) ||
      config.legalVersion !== contract.legalVersion || typeof config.appCheckSiteKey !== 'string' ||
      !/^[A-Za-z0-9_-]{20,200}$/.test(config.appCheckSiteKey)) fail('web-target');
  for (const field of contract.features) {
    const expected = !(config.productionReleasePhase === 'rollback' && contract.rollbackDisabledFeatures.includes(field));
    if (config[field] !== expected) fail('web-features');
  }
  if (Object.keys(config).some(k => k.startsWith('server') && !contract.features.includes(k))) fail('web-unknown-feature');
  return true;
}
