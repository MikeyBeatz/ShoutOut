// Candidate only: never re-exported by any deployable entry point.
import { setTimeout, clearTimeout } from 'node:timers';
import { beforeUserCreated, HttpsError } from 'firebase-functions/v2/identity';
import { createRegistrationGuard, registrationLaboratoryProject, RegistrationGuardError } from './registration_guard.js';
import { registrationGuardWireMessage } from './registration_guard_error.js';

export function registrationGuardHost({enabled = false, db, policy, secret, clock, env = process.env}) {
  if (!enabled) return null;
  if (env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
      policy?.purpose !== 'laboratory-only' || policy?.projectId !== registrationLaboratoryProject ||
      env.GCLOUD_PROJECT !== registrationLaboratoryProject || env.GOOGLE_CLOUD_PROJECT && env.GOOGLE_CLOUD_PROJECT !== registrationLaboratoryProject) throw Error('registration-guard-laboratory-only');
  const guard = createRegistrationGuard({db, policy, secret, clock});
  return beforeUserCreated({omit: true, region: 'europe-west3', minInstances: 0, maxInstances: 1,
    concurrency: 1, memory: '256MiB', timeoutSeconds: 7}, async event => {
    let timer;
    try {
      // Timing out is not cancellation. A late commit remains a spent allowance;
      // replay of the same event can only reuse its original receipt.
      await Promise.race([guard.reserve(event), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new RegistrationGuardError('deadline')), guard.policy.handlerBudgetMs);
      })]);
    } catch (error) {
      if (error instanceof RegistrationGuardError && ['throttled', 'paused'].includes(error.reason)) throw new HttpsError('resource-exhausted', registrationGuardWireMessage('limited'));
      throw new HttpsError('unavailable', registrationGuardWireMessage('unavailable'));
    } finally { clearTimeout(timer); }
  });
}
