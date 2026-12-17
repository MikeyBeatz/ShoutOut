// Runtime references only. No secret value, SDK initialization or network.
import {registrationDevTarget, registrationDevPolicy, matchesRegistrationDevPolicy} from './registration_guard_profile.js';
export const registrationGuardSecretName = 'SHOUTOUT_REGISTRATION_GUARD_KEY';
export const registrationGuardEnvironment = Object.freeze({enabled: 'SHOUTOUT_REGISTRATION_GUARD_ENABLED',
  maintenance: 'SHOUTOUT_REGISTRATION_GUARD_MAINTENANCE_ENABLED', config: 'SHOUTOUT_REGISTRATION_GUARD_CONFIG'});
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
export function validateRegistrationRuntimeConfiguration(value) {
  if (!exact(value, ['version', 'policy', 'proof', 'runtimeAccount', 'runtimeUniqueId', 'secretVersion']) || value.version !== 1 ||
      !matchesRegistrationDevPolicy(value.policy) || !exact(value.policy, Object.keys(registrationDevPolicy(value.policy))) ||
      !exact(value.proof, ['sourceCommit', 'artifactDigest', 'planDigest']) || !/^[a-f0-9]{40}$/.test(value.proof.sourceCommit ?? '') ||
      !/^[a-f0-9]{64}$/.test(value.proof.artifactDigest ?? '') || !/^[a-f0-9]{64}$/.test(value.proof.planDigest ?? '') ||
      !new RegExp(`^[a-z][a-z0-9-]{4,28}[a-z0-9]@${registrationDevTarget.projectId}\\.iam\\.gserviceaccount\\.com$`).test(value.runtimeAccount ?? '') ||
      typeof value.runtimeUniqueId !== 'string' || !/^[0-9]{16,24}$/.test(value.runtimeUniqueId) ||
      typeof value.secretVersion !== 'string' || !/^[1-9][0-9]{0,19}$/.test(value.secretVersion)) throw Error('registration-runtime-configuration');
  return globalThis.structuredClone(value);
}
export function readRegistrationRuntimeConfiguration(env = process.env, {maintenance = false} = {}) {
  const flag = env[maintenance ? registrationGuardEnvironment.maintenance : registrationGuardEnvironment.enabled];
  if (flag === undefined || flag === 'false') return {enabled: false};
  if (flag !== 'true' || env.GCLOUD_PROJECT !== registrationDevTarget.projectId ||
      env.GOOGLE_CLOUD_PROJECT && env.GOOGLE_CLOUD_PROJECT !== registrationDevTarget.projectId ||
      env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || env.FUNCTIONS_EMULATOR === 'true' ||
      env.FIREBASE_DEBUG_MODE === 'true' || env.FIREBASE_DEBUG_FEATURES) throw Error('registration-runtime-target');
  let value;try {value = JSON.parse(env[registrationGuardEnvironment.config]);} catch {throw Error('registration-runtime-configuration');}
  return {enabled: true, ...validateRegistrationRuntimeConfiguration(value)};
}
