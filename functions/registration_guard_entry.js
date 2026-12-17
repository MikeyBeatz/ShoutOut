// Separate default-omitted deployment entry. No Auth registration during discovery.
import {defineSecret} from 'firebase-functions/params';
import {registrationGuardSecretName} from './registration_guard_configuration.js';
import {createRegistrationGuardEntry} from './registration_guard_runtime.js';
const key = defineSecret(registrationGuardSecretName);
export const registrationCreateGuardDev = createRegistrationGuardEntry({secret: key});
