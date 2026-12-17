// Prepared integration with the existing minute tick; no schedule or secret.
import {registrationGuardMaintenance} from './registration_guard_installation.js';
import {registrationGuardPolicy} from './registration_guard.js';
import {matchesRegistrationDevPolicy} from './registration_guard_profile.js';
import {readRegistrationRuntimeConfiguration} from './registration_guard_configuration.js';

export const registrationGuardMaintenanceConfiguration = Object.freeze({enabled: false, policy: null, proof: null});
export function createRegistrationGuardMaintenance(db, configuration = readRegistrationRuntimeConfiguration(process.env, {maintenance: true}),
    {clock = () => new Date(), maintenance = registrationGuardMaintenance} = {}) {
  if (typeof configuration?.enabled !== 'boolean') throw Error('registration-maintenance-enabled');
  if (!configuration.enabled) return null;
  const {policy, proof} = configuration;
  if (!matchesRegistrationDevPolicy(policy) || db.projectId !== policy.projectId || !proof ||
      Object.keys(proof).sort().join(',') !== 'artifactDigest,planDigest,sourceCommit' ||
      !/^[a-f0-9]{40}$/.test(proof.sourceCommit ?? '') || !/^[a-f0-9]{64}$/.test(proof.planDigest ?? '') ||
      !/^[a-f0-9]{64}$/.test(proof.artifactDigest ?? '') || typeof clock !== 'function' || typeof maintenance !== 'function') throw Error('registration-maintenance-binding');
  registrationGuardPolicy(policy);
  return async ({maxWork}) => {
    const date = clock(), now = date instanceof Date ? date.getTime() : NaN;
    if (!Number.isSafeInteger(maxWork) || maxWork < 1 || maxWork > 50 || !Number.isSafeInteger(now) || now < 0) throw Error('registration-maintenance-budget-clock');
    // Alternate deterministically, without an extra persistent cursor/write.
    const collection = Math.floor(now / 60000) % 2 ? 'ips' : 'receipts';
    const result = await maintenance({enabled: true, db, policy, proof, now, collection, limit: maxWork});
    return {registrationScanned: result.scanned, registrationRemoved: result.removed, registrationCollection: collection};
  };
}
