// Separate entry: never included in an existing Functions artifact implicitly.
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { secureCallableOptions } from './callable_security.js';
import { setNicknameOperation } from './nickname.js';
import { normalizeNickname } from './nickname_normalization.js';

export function nicknameDeploymentProfile(env = process.env) {
  const phase = env.SHOUTOUT_NICKNAME_PHASE ?? 'off';
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('nickname-phase-invalid');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('nickname-project-ambiguous');
  return Object.freeze({ phase, enabled: phase !== 'off' && projects[0] === 'shoutout-dev-46c81' &&
    !env.FIRESTORE_EMULATOR_HOST && !env.FIREBASE_AUTH_EMULATOR_HOST });
}
export const nicknameConfiguration = nicknameDeploymentProfile();
// Fail startup on an incompatible deployed Unicode table before closing Rules.
if (nicknameConfiguration.enabled) normalizeNickname('Nickname');
export async function handleNickname(request, { configuration = nicknameConfiguration, database, auth } = {}) {
  if (!configuration.enabled) throw new HttpsError('failed-precondition', 'nickname-authority-disabled');
  const db = database ?? getFirestore();
  if (db.projectId !== 'shoutout-dev-46c81') throw new HttpsError('failed-precondition', 'nickname-database-project-mismatch');
  return setNicknameOperation(request, db, { auth: auth ?? getAuth() });
}
if (getApps().length === 0) initializeApp();
export const setNickname = onCall({ ...secureCallableOptions, minInstances: 0, maxInstances: 1,
  concurrency: 1, memory: '256MiB', timeoutSeconds: 15 }, request => handleNickname(request));
