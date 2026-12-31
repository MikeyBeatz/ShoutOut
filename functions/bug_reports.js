import { Buffer } from 'node:buffer';
import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity, requireEligibleActor } from './callable_security.js';
import { privateReportModeratorLevel } from './remove_reported_private_reply.js';
import { bugReportExpiryMs, bugReportIdPattern, bugReportPath, bugReportRetentionMs } from './bug_report_policy.js';

const pageSize = 50;
const denied = () => { throw new HttpsError('permission-denied', 'Bug report access is unavailable.'); };
const invalid = () => { throw new HttpsError('invalid-argument', 'Invalid bug report request.'); };
const unavailable = () => { throw new HttpsError('not-found', 'Attachment is unavailable.'); };
const validId = value => typeof value === 'string' && bugReportIdPattern.test(value);
const fields = (data, allowed) => data && typeof data === 'object' && !Array.isArray(data) &&
  Object.keys(data).every(key => allowed.includes(key));

function parse(request) {
  const { uid } = requireCallableIdentity(request);
  const data = request.data;
  if (!validId(uid) || !fields(data, ['expectedUserId', 'cursor', 'screenshotId']) ||
      data.expectedUserId !== uid) invalid();
  const { cursor, screenshotId } = data;
  if (screenshotId !== undefined && (!validId(screenshotId) || cursor !== undefined)) invalid();
  if (cursor === undefined) return { uid, screenshotId };
  if (!fields(cursor, ['createdAtSeconds', 'createdAtNanoseconds', 'id']) || !validId(cursor.id) ||
      !Number.isSafeInteger(cursor.createdAtSeconds) || cursor.createdAtSeconds < 0 ||
      cursor.createdAtSeconds > 253402300799 || !Number.isInteger(cursor.createdAtNanoseconds) ||
      cursor.createdAtNanoseconds < 0 || cursor.createdAtNanoseconds >= 1e9) invalid();
  return { uid, after: [new Timestamp(cursor.createdAtSeconds, cursor.createdAtNanoseconds), cursor.id] };
}

function time(clock, previous = 0) {
  const now = clock();
  if (!Number.isSafeInteger(now) || now < previous || now < bugReportRetentionMs) {
    throw new HttpsError('failed-precondition', 'Bug report clock unavailable.');
  }
  return now;
}

async function authorize(tx, db, request, input, now) {
  const { uid } = input;
  const actor = await requireEligibleActor({ request, db, reader: tx, now: new Date(now), includeProfileSnapshot: true });
  const [role, legacy, marker] = await tx.getAll(db.doc('accountRoles/' + uid),
    db.doc('moderators/' + uid), db.doc('publicProfiles/' + uid));
  if ([role, actor.profileSnapshot, marker].some(s => s.get('accountStatus') === 'deleted')) denied();
  const level = privateReportModeratorLevel(role.data(), legacy.data());
  const authority = role.get('level') === level ? role : legacy;
  // A legacy moderator can read text only. Never infer administrator/owner
  // image rights from inconsistent or missing role names.
  if (level >= 5 && role.get('role') !== (level === 5 ? 'administrator' : 'owner')) denied();
  const assigned = authority.updateTime, created = actor.profileSnapshot.createTime;
  if (!assigned || !created || assigned.seconds < created.seconds ||
      assigned.seconds === created.seconds && assigned.nanoseconds < created.nanoseconds) denied();
  if (input.screenshotId && level < 5) denied();
  return { level, assigned, created };
}

function attachment(doc) {
  const data = doc.data();
  const path = bugReportPath(data.userId, doc.id);
  if (!path || data.screenshotPath !== path ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(data.screenshotContentType) ||
      !Number.isInteger(data.screenshotSize) || data.screenshotSize < 1 || data.screenshotSize > 2 * 1024 * 1024) return null;
  return { path, size: data.screenshotSize, type: data.screenshotContentType,
    createdAtMs: Math.floor(data.createdAt.toMillis()) };
}

function active(doc, now) {
  if (!doc.exists || doc.get('status') !== 'open' || !validId(doc.id) || !validId(doc.get('userId'))) return null;
  const data = doc.data(), expiresAtMs = bugReportExpiryMs(data);
  if (expiresAtMs === null || expiresAtMs <= now || !(data.createdAt instanceof Timestamp) ||
      data.createdAt.toMillis() > now || typeof data.description !== 'string' ||
      data.description.length === 0 || [...data.description].length > 1000) return null;
  return { id: doc.id, userId: data.userId, description: data.description,
    createdAtMs: Math.floor(data.createdAt.toMillis()), expiresAtMs, hasScreenshot: !!attachment(doc) };
}

async function page(tx, db, input, now) {
  // Use the existing single-field index. Filter earlier client deadlines and
  // status on the server. A sparse page advances by the last scanned key.
  let query = db.collection('bugReports')
    .where('createdAt', '>', Timestamp.fromMillis(now - bugReportRetentionMs))
    .where('createdAt', '<=', Timestamp.fromMillis(now))
    .orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc').limit(pageSize);
  if (input.after) query = query.startAfter(...input.after);
  const { docs } = await tx.get(query);
  const reports = docs.map(doc => active(doc, now)).filter(Boolean);
  let next = null;
  if (docs.length === pageSize) {
    // Older rules did not constrain document IDs. An invalid final ID must
    // neither leak into the cursor nor hide unrelated, older reports.
    const last = docs.findLast(doc => validId(doc.id));
    if (!last) throw new HttpsError('failed-precondition', 'Invalid report boundary.');
    const created = last.get('createdAt');
    next = { createdAtSeconds: created.seconds, createdAtNanoseconds: created.nanoseconds, id: last.id };
  }
  return { reports, next };
}

async function download(bucket, db, image) {
  if (!bucket || bucket.name !== db.projectId + '.firebasestorage.app') unavailable();
  try {
    const [meta] = await bucket.file(image.path).getMetadata();
    if (meta.name !== image.path || meta.bucket !== bucket.name || meta.contentType !== image.type ||
        !(Date.parse(meta.timeCreated) >= image.createdAtMs) ||
        meta.contentEncoding && meta.contentEncoding !== 'identity' || Number(meta.size) !== image.size ||
        typeof meta.generation !== 'string' || !/^[1-9][0-9]*$/.test(meta.generation) ||
        // The Storage SDK converts the file selector to a JS number.
        !Number.isSafeInteger(Number(meta.generation))) unavailable();
    const [bytes] = await bucket.file(image.path, { generation: meta.generation }).download({ decompress: false });
    if (!Buffer.isBuffer(bytes) || bytes.length !== image.size) unavailable();
    return bytes;
  } catch {
    // Storage transport errors may include a user path or signed URL.
    unavailable();
  }
}

export async function getBugReportsOperation(request, db, { clock = Date.now, storage } = {}) {
  const input = parse(request);
  const read = () => db.runTransaction(async tx => {
    const now = time(clock);
    const access = await authorize(tx, db, request, input, now);
    if (!input.screenshotId) return { now, ...await page(tx, db, input, now) };
    const doc = await tx.get(db.doc('bugReports/' + input.screenshotId));
    const row = active(doc, now);
    if (!row?.hasScreenshot) unavailable();
    return { now, access, image: attachment(doc), version: doc.updateTime, expiresAtMs: row.expiresAtMs };
  });
  const first = await read();
  if (!input.screenshotId) {
    const serverTimeMs = time(clock, first.now);
    return { serverTimeMs, reports: first.reports.filter(r => r.expiresAtMs > serverTimeMs), next: first.next };
  }
  // Never perform Storage IO inside a retried transaction. A second check
  // fences removal, reassignment, pending deletion and expiry during download.
  const bytes = await download(storage(), db, first.image);
  const last = await read();
  if (!last.access.assigned.isEqual(first.access.assigned) || !last.access.created.isEqual(first.access.created) ||
      last.access.level !== first.access.level || !last.version.isEqual(first.version)) denied();
  const serverTimeMs = time(clock, Math.max(first.now, last.now));
  if (serverTimeMs >= last.expiresAtMs) unavailable();
  return { serverTimeMs, expiresAtMs: last.expiresAtMs, imageBase64: bytes.toString('base64') };
}
