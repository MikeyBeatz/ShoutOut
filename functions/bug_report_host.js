import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity } from './callable_security.js';
import { getBugReportsOperation } from './bug_reports.js';

const project = 'shoutout-dev-46c81';
// Local candidate only. Activate with the reviewed client and both rulesets.
export const bugReportsDevActive = false;
export function bugReportHostEnabled(env = process.env, active = bugReportsDevActive) {
  const targets = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  return active === true && targets.length > 0 && targets.every(id => id === project) &&
    !env.FIRESTORE_EMULATOR_HOST && !env.FUNCTIONS_EMULATOR && !env.FIREBASE_AUTH_EMULATOR_HOST &&
    !env.STORAGE_EMULATOR_HOST && !env.FIREBASE_STORAGE_EMULATOR_HOST;
}

export async function serveBugReports(request, { enabled, database, bucket }) {
  if (!enabled) throw new HttpsError('failed-precondition', 'Bug report reader is disabled.');
  requireCallableIdentity(request);
  const db = database();
  if (db.projectId !== project) throw new HttpsError('failed-precondition', 'Invalid bug report target.');
  return getBugReportsOperation(request, db, { storage: () => bucket(project + '.firebasestorage.app') });
}
