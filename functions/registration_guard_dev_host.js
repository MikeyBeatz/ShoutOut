// Private SDK identity handler nested inside an ordinary HTTPS endpoint.
// No exported deployed Function: a future authorized entry point must opt in.
import {setTimeout, clearTimeout} from 'node:timers';
import {Buffer} from 'node:buffer';
import {beforeUserCreated, HttpsError} from 'firebase-functions/v2/identity';
import {onRequest} from 'firebase-functions/v2/https';
import {createRegistrationGuard, RegistrationGuardError} from './registration_guard.js';
import {registrationDevTarget, registrationDevResources, registrationDevEndpointUri, matchesRegistrationDevPolicy} from './registration_guard_profile.js';
import {registrationGuardWireMessage} from './registration_guard_error.js';

export function registrationGuardDevHttpHost({enabled = false, db, policy, secret, clock, env = process.env,
  writeDiagnostic = line => process.stdout.write(line)}) {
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
  const diagnostics = env.SHOUTOUT_REGISTRATION_GUARD_DIAGNOSTICS === 'true';
  const signed = beforeUserCreated({omit: true, ...registrationDevResources}, async event => {
    let timer, outcome = 'unavailable';
    try {
      const result = await Promise.race([guard.reserve(event), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new RegistrationGuardError('deadline')), guard.policy.handlerBudgetMs);
      })]);
      outcome = result.replay ? 'replay' : 'reserved';
    } catch (error) {
      const limited = error instanceof RegistrationGuardError && ['throttled', 'paused'].includes(error.reason);
      if (limited) {
        outcome = error.reason === 'paused' ? 'paused' : error.quota === 'ip' ? 'ip_limit' : 'global_limit';
      }
      throw new HttpsError(limited ? 'permission-denied' : 'unavailable', registrationGuardWireMessage(limited ? 'limited' : 'unavailable'));
    } finally {
      clearTimeout(timer);
      // Exactly one best-effort outcome per verified callback, outside the
      // retrying transaction. Neither inputs nor error objects enter this log.
      if (diagnostics) {
        try {
          const line = JSON.stringify({message: 'registration-guard-decision', version: 1, outcome});
          Promise.resolve(writeDiagnostic(line + '\n')).catch(() => {});
        } catch { /* Logging must never change the Auth decision. */ }
      }
    }
  });
  // Only this HTTPS metadata reaches discovery. The nested handler retains the
  // SDK's signed blocking-token verification; never call its .run() over HTTP.
  return onRequest({...registrationDevResources, cors: false}, (req, res) => {
    let audience;
    try {
      const jwt = req.body?.data?.jwt;
      if (typeof jwt === 'string' && jwt.split('.').length === 3) audience = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')).aud;
    } catch { /* An untrusted claim can only reject, never authorize. */ }
    if (audience !== registrationDevEndpointUri) {
      const error = new HttpsError('unauthenticated', 'registration-verification-failed');
      res.setHeader('Content-Type', 'application/json');return res.status(error.httpErrorCode.status).send({error: error.toJSON()});
    }
    // The exact audience check above is only an additional restriction.
    // Signature, issuer, algorithm, expiry and claims still belong to the SDK.
    return signed(req, res);
  });
}
