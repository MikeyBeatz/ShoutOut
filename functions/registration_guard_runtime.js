import {Buffer} from 'node:buffer';
import {getApps, initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {onRequest, HttpsError} from 'firebase-functions/v2/https';
import {registrationGuardDevHttpHost} from './registration_guard_dev_host.js';
import {registrationDevResources} from './registration_guard_profile.js';
import {readRegistrationRuntimeConfiguration} from './registration_guard_configuration.js';
import {registrationGuardWireMessage} from './registration_guard_error.js';

const database = () => {if (!getApps().length) initializeApp();return getFirestore();};
export function createRegistrationGuardEntry({secret, env = process.env, db = database, host = registrationGuardDevHttpHost, clock} = {}) {
  const configuration = readRegistrationRuntimeConfiguration(env);
  let handler;
  return onRequest({...registrationDevResources, cpu: 1, cors: false, omit: !configuration.enabled,
    ...(configuration.enabled ? {serviceAccount: configuration.runtimeAccount, secrets: [secret]} : {})}, (req, res) => {
    try {
      if (!configuration.enabled) throw Error('disabled');
      if (!handler) {
        const encoded = secret.value(), key = Buffer.from(encoded, 'base64');
        if (key.length !== 32 || key.toString('base64') !== encoded) throw Error('key');
        handler = host({enabled: true, db: db(), policy: configuration.policy, secret: key, env, clock});
      }
    } catch {
      const error = new HttpsError('unavailable', registrationGuardWireMessage('unavailable'));
      res.setHeader('Content-Type', 'application/json');return res.status(503).send({error: error.toJSON()});
    }
    return handler(req, res);
  });
}
