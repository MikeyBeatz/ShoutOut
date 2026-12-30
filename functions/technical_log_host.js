import { Buffer } from 'node:buffer';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity } from './callable_security.js';
import { getTechnicalLogPageOperation } from './technical_logs.js';

// Activation requires a reviewed DEV artifact. Neither request data nor
// client configuration can enable this host or mount a secret.
const devProject = 'shoutout-dev-46c81';
export const technicalLogsDevActive = true;
export function technicalLogHostEnabled(env = process.env, active = technicalLogsDevActive) {
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  return active === true && projects.length > 0 && projects.every(id => id === devProject) &&
    !env.FIRESTORE_EMULATOR_HOST && !env.FUNCTIONS_EMULATOR && !env.FIREBASE_AUTH_EMULATOR_HOST;
}

export async function serveTechnicalLogPage(request, { enabled, database, cursorKey }) {
  if (!enabled) throw new HttpsError('failed-precondition', 'Technical oversight is disabled.');
  requireCallableIdentity(request);
  const db = database();
  if (db.projectId !== devProject) throw new HttpsError('failed-precondition', 'Invalid technical oversight target.');
  const encoded = cursorKey();
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) throw new Error('invalid-technical-log-cursor-key');
  return getTechnicalLogPageOperation(request, db, () => new Date(), key);
}
