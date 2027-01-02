import { HttpsError } from 'firebase-functions/v2/https';

// Emulator experiment only. No callable passes a policy and there is no
// environment switch or product default for either the limit or the window.
export const creationWindowPath = 'contentCreationLab/sharedWindow';

const positive = value => Number.isSafeInteger(value) && value > 0;
const exact = (value, fields) => value && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));

export function bindContentCreationGuard(db, policy) {
  if (policy === null) return null;
  if (db.projectId !== 'shoutout-rules-test' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') {
    throw new Error('content-creation-emulator-only');
  }
  if (!exact(policy, ['windowMs', 'limit']) || !positive(policy.limit) || !positive(policy.windowMs)) {
    throw new Error('invalid-content-creation-policy');
  }
  const { windowMs, limit } = policy;
  const ref = db.doc(creationWindowPath);

  // Call after eligibility, replay and all planning reads, in the transaction
  // that creates the content. Retries read the committed total again.
  return async (tx, now) => {
    const time = now.toMillis();
    const saved = (await tx.get(ref)).data();
    // The test harness must seed the counter. Never reset a missing,
    // incompatible or malformed ledger, even after the window has elapsed.
    if (!Number.isSafeInteger(time) || time < 0 ||
        !exact(saved, ['schemaVersion', 'windowMs', 'limit', 'startMs', 'count']) ||
        saved.schemaVersion !== 1 || saved.windowMs !== windowMs || saved.limit !== limit ||
        !Number.isSafeInteger(saved.startMs) || saved.startMs < 0 || saved.startMs > time ||
        saved.startMs % windowMs !== 0 ||
        !Number.isSafeInteger(saved.count) || saved.count < 0 || saved.count > limit) {
      throw new HttpsError('failed-precondition', 'invalid-content-creation-window');
    }
    const startMs = time - time % windowMs;
    const count = saved.startMs === startMs ? saved.count : 0;
    if (count === limit) throw new HttpsError('resource-exhausted', 'content-creation-window-full');
    tx.update(ref, { startMs, count: count + 1 });
  };
}
