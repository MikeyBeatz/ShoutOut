// Private SDK identity handler nested inside an ordinary HTTPS endpoint.
// No exported deployed Function: a future authorized entry point must opt in.
import {setTimeout, clearTimeout} from 'node:timers';
import {beforeUserCreated, HttpsError} from 'firebase-functions/v2/identity';
import {onRequest} from 'firebase-functions/v2/https';
import {createRegistrationGuard, RegistrationGuardError} from './registration_guard.js';
import {registrationDevTarget, registrationDevResources, matchesRegistrationDevPolicy} from './registration_guard_profile.js';
import {registrationGuardWireMessage} from './registration_guard_error.js';

export function registrationGuardDevHttpHost({enabled = false, db, policy, secret, clock, env = process.env}) {
  if (!enabled) return null;
  for (const source of [env, process.env]) {
    if (source.FIREBASE_DEBUG_MODE === 'true' || source.FIREBASE_DEBUG_FEATURES || source.FUNCTIONS_EMULATOR === 'true') throw Error('registration-dev-debug-forbidden');
    if (source.FIRESTORE_EMULATOR_HOST || source.FIREBASE_AUTH_EMULATOR_HOST ||
        source.GCLOUD_PROJECT && source.GCLOUD_PROJECT !== registrationDevTarget.projectId ||
        source.GOOGLE_CLOUD_PROJECT && source.GOOGLE_CLOUD_PROJECT !== registrationDevTarget.projectId) throw Error('registration-dev-host-target');
  }
  if (!matchesRegistrationDevPolicy(policy) || env.GCLOUD_PROJECT !== registrationDevTarget.projectId ||
      env.GOOGLE_CLOUD_PROJECT && env.GOOGLE_CLOUD_PROJECT !== registrationDevTarget.projectId ||
      env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) throw Error('registration-dev-host-target');
  const guard = createRegistrationGuard({db, policy, secret, clock});
  const signed = beforeUserCreated({omit: true, ...registrationDevResources}, async event => {
    let timer;
    try {
      await Promise.race([guard.reserve(event), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new RegistrationGuardError('deadline')), guard.policy.handlerBudgetMs);
      })]);
    } catch (error) {
      const limited = error instanceof RegistrationGuardError && ['throttled', 'paused'].includes(error.reason);
      throw new HttpsError(limited ? 'resource-exhausted' : 'unavailable', registrationGuardWireMessage(limited ? 'limited' : 'unavailable'));
    } finally {clearTimeout(timer);}
  });
  // Only this HTTPS metadata reaches discovery. The nested handler retains the
  // SDK's signed blocking-token verification; never call its .run() over HTTP.
  return onRequest({...registrationDevResources, cors: false}, signed);
}
