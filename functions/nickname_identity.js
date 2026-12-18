import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { createHash } from 'node:crypto';
import { requireCallableIdentity } from './callable_security.js';

export const nicknameCancellationAction = 'cancelNicknameRegistration';
export const nicknameCancellationRef = (db, uid, born) => db.doc(`serverOperations/${createHash('sha256')
  .update(`${uid}\n${nicknameCancellationAction}\n${born}`).digest('hex')}`);

export async function currentNicknameIdentity(request, auth, clock, { allowUnverified = false } = {}) {
  let identity;
  if (!allowUnverified) identity = requireCallableIdentity(request);
  else {
    const uid = request?.auth?.uid, email = request?.auth?.token?.email;
    if (typeof uid !== 'string' || !uid || typeof email !== 'string' || !email ||
        typeof request?.app?.appId !== 'string' || !request.app.appId) {
      throw new HttpsError('unauthenticated', 'Authentication and App Check are required.');
    }
    identity = { uid, email };
  }
  if (identity.uid !== request.data?.expectedUserId) throw new HttpsError('unauthenticated', 'The signed-in account changed.');
  let record;
  try { record = await auth.getUser(identity.uid); }
  catch (error) {
    if (error.code === 'auth/user-not-found') throw new HttpsError('unauthenticated', 'nickname-account-incarnation-changed');
    throw error;
  }
  const now = Timestamp.fromDate(clock()), born = Date.parse(record?.metadata?.creationTime), tokenAuth = request.auth.token.auth_time;
  if (record?.uid !== identity.uid || record.disabled || !allowUnverified && record.emailVerified !== true || record.email !== identity.email ||
      !Number.isSafeInteger(born) || born < 0 || born > now.toMillis() || !Number.isSafeInteger(tokenAuth) || tokenAuth < Math.floor(born / 1000)) {
    throw new HttpsError('unauthenticated', 'nickname-account-incarnation-changed');
  }
  return { ...identity, born };
}
