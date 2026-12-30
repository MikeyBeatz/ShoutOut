import { Buffer } from 'node:buffer';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity, requireEligibleActor } from './callable_security.js';

const windowMs = 60 * 86400000;
const pageSize = 25;
const auditAction = 'view_client_error_logs';
// The only producer is publish_shout. Both fields are client-controlled.
// Match the fixed StateError names and Firebase codes, never free text.
const codes = new Set([
  'permission-denied', 'unauthenticated', 'invalid-argument', 'failed-precondition',
  'resource-exhausted', 'already-exists', 'not-found', 'aborted', 'unavailable',
  'deadline-exceeded', 'internal', 'cancelled', 'data-loss',
  'business-location-required', 'business-location-unavailable',
  'rate-shout-cooldown', 'rate-shout-daily-limit', 'rate-shout-branch-cooldown',
  'rate-shout-branch-daily-limit', 'location-servicesDisabled', 'location-permissionDenied',
  'location-permissionDeniedForever', 'location-timedOut', 'location-unavailable',
]);
const invalid = () => { throw new HttpsError('invalid-argument', 'Invalid technical log page.'); };
const denied = () => { throw new HttpsError('permission-denied', 'Technical log access is unavailable.'); };
const clockError = () => { throw new HttpsError('failed-precondition', 'operation-clock-unavailable'); };

function nowMs(clock) {
  const date = clock();
  if (!(date instanceof Date) || !Number.isSafeInteger(date.getTime())) clockError();
  return date.getTime();
}

function inputFor(request) {
  const { uid } = requireCallableIdentity(request);
  const data = request.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some(k => !['expectedUserId', 'requestId', 'cursor'].includes(k)) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || data.expectedUserId !== uid ||
      typeof data.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(data.requestId) ||
      data.cursor !== undefined && (typeof data.cursor !== 'string' || !/^[A-Za-z0-9_-]{55,2054}$/.test(data.cursor))) invalid();
  const auditId = createHash('sha256').update(JSON.stringify([auditAction, uid, data.requestId])).digest('hex');
  return { uid, auditId, cursor: data.cursor };
}

// A document name can itself be arbitrary client text. Keep it opaque, even
// at a page boundary. Scope each key to this one audit and its account/role.
function cursorKey(key, auditId, audit) {
  const stamp = date => [date.seconds, date.nanoseconds];
  return createHmac('sha256', key).update(JSON.stringify(['shoutout/technical-logs/cursor/v1',
    auditId, stamp(audit.profileCreateTime), stamp(audit.roleUpdateTime), stamp(audit.createdAt)])).digest();
}

function encodeCursor(key, doc) {
  const created = doc.get('createdAt'), time = Buffer.alloc(12);
  time.writeBigInt64BE(BigInt(created.seconds));
  time.writeUInt32BE(created.nanoseconds, 8);
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(time), cipher.update(doc.id, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
}

function decodeCursor(key, cursor) {
  const bytes = Buffer.from(cursor, 'base64url');
  if (bytes.toString('base64url') !== cursor) invalid();
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(-16));
    const body = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
    return [new Timestamp(Number(body.readBigInt64BE()), body.readUInt32BE(8)), body.toString('utf8', 12)];
  } catch {
    invalid();
  }
}

async function authorize(tx, db, request, input, time) {
  const actor = await requireEligibleActor({ request, db, reader: tx,
    now: new Date(time), includeProfileSnapshot: true });
  const { uid, auditId } = input;
  const ref = db.doc(`technicalLogAccessAudits/${auditId}`);
  const [role, marker, old] = await tx.getAll(db.doc(`accountRoles/${uid}`), db.doc(`publicProfiles/${uid}`), ref);
  const name = role.get('role'), level = role.get('level');
  if (!(level === 5 && name === 'administrator' || level === 6 && name === 'owner') ||
      [role, marker, actor.profileSnapshot].some(doc => doc.get('accountStatus') === 'deleted')) denied();

  const profileCreateTime = actor.profileSnapshot.createTime, roleUpdateTime = role.updateTime;
  if (!(profileCreateTime instanceof Timestamp) || !(roleUpdateTime instanceof Timestamp)) denied();
  // A role left behind by a previous profile cannot establish a fresh opening.
  if (roleUpdateTime.seconds < profileCreateTime.seconds ||
      roleUpdateTime.seconds === profileCreateTime.seconds && roleUpdateTime.nanoseconds < profileCreateTime.nanoseconds) denied();
  if (!old.exists) {
    if (input.cursor !== undefined) denied();
    return { ref, create: true, audit: {
      schemaVersion: 1, userId: uid, role: name, action: auditAction, profileCreateTime, roleUpdateTime,
      createdAt: Timestamp.fromMillis(time), expiresAt: Timestamp.fromMillis(time + windowMs),
    } };
  }
  const audit = old.data();
  if (audit.schemaVersion !== 1 || audit.userId !== uid || audit.role !== name || audit.action !== auditAction ||
      !(audit.profileCreateTime instanceof Timestamp) || !(audit.roleUpdateTime instanceof Timestamp) ||
      !profileCreateTime.isEqual(audit.profileCreateTime) || !roleUpdateTime.isEqual(audit.roleUpdateTime) ||
      !(audit.createdAt instanceof Timestamp) || !(audit.expiresAt instanceof Timestamp) ||
      audit.createdAt.toMillis() > time || audit.expiresAt.toMillis() !== audit.createdAt.toMillis() + windowMs ||
      audit.expiresAt.toMillis() <= time) denied();
  return { ref, create: false, audit };
}

/** One confirmed opening, including retries and continuations. A refresh
 * starts a new opening. Never cache or persist a copy of the response. */
export async function getTechnicalLogPageOperation(request, db, clock = () => new Date(), key) {
  const input = inputFor(request);
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new HttpsError('failed-precondition', 'Technical log reader is unavailable.');
  }
  const page = await db.runTransaction(async tx => {
    const time = nowMs(clock);
    const { ref, create, audit } = await authorize(tx, db, request, input, time);
    const scopedKey = cursorKey(key, input.auditId, audit);
    // Freeze the upper boundary for retries, but advance the lower one on
    // every request. Equal timestamps use the exact document name as a tie-break.
    let query = db.collection('clientErrorLogs')
      .where('createdAt', '>', Timestamp.fromMillis(time - windowMs))
      .where('createdAt', '<=', audit.createdAt)
      .orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc')
      .select('createdAt', 'expiresAt', 'action', 'code').limit(pageSize);
    if (input.cursor !== undefined) query = query.startAfter(...decodeCursor(scopedKey, input.cursor));
    const { docs } = await tx.get(query);
    const rows = [];
    for (const doc of docs) {
      const expiry = doc.get('expiresAt');
      if (!(expiry instanceof Timestamp)) continue;
      const createdAtMs = Math.floor(doc.get('createdAt').toMillis());
      const expiresAtMs = Math.min(createdAtMs + windowMs, Math.floor(expiry.toMillis()));
      const code = doc.get('code');
      rows.push({ createdAtMs, expiresAtMs,
        action: doc.get('action') === 'publish_shout' ? 'publish_shout' : 'unknown',
        code: codes.has(code) ? code : 'unknown' });
    }
    // Continue from the last scanned document even when all deadlines fail.
    const nextCursor = docs.length === pageSize ? encodeCursor(scopedKey, docs.at(-1)) : null;
    if (create) tx.create(ref, audit);
    return { rows, nextCursor, time, expiresAtMs: audit.expiresAt.toMillis() };
  });
  // The audit commit can take long enough for an item to expire in flight.
  const serverNowMs = nowMs(clock);
  if (serverNowMs < page.time) clockError();
  if (serverNowMs >= page.expiresAtMs) denied();
  return { rows: page.rows.filter(row => row.expiresAtMs > serverNowMs),
    nextCursor: page.nextCursor, serverNowMs };
}
