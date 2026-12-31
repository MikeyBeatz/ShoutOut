import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { bugReportExpiryMs, bugReportPath, bugReportRetentionMs } from './bug_report_policy.js';

// Independent DEV gate for the existing receipt schedule. The host checks
// the runtime and database project before admitting this phase.
export const bugReportCleanupDevActive = true;
const phases = ['expiresAt', 'createdAt', 'files'];
const pageSize = 10;
class AdmissionChanged extends Error {}
const position = file => createHash('sha256').update(JSON.stringify([file.name, file.metadata?.generation])).digest('hex');

function invalid() {
  throw Object.assign(Error('bug-report-cleanup-review-required'), { code: 'failed-precondition' });
}

function active(snapshot) {
  const data = snapshot.data();
  return snapshot.exists && data?.v === 1 && data.mode === 'active' && Number.isSafeInteger(data.revision) &&
    data.revision > 0 && Object.keys(data).length === 3 && snapshot.updateTime instanceof Timestamp;
}

function progress(snapshot) {
  if (!snapshot.exists) return { v: 1, next: 'expiresAt', expiresAt: null, createdAt: null, files: null, after: null };
  const data = snapshot.data();
  if (data?.v !== 1 || !phases.includes(data.next) ||
      data.after !== null && (typeof data.after !== 'string' || !/^[a-f0-9]{64}$/.test(data.after)) ||
      data.files !== null && (typeof data.files !== 'string' || !data.files || data.files.length > 8192)) invalid();
  for (const cursor of [data.createdAt, data.expiresAt]) {
    if (cursor !== null && (!(cursor?.stamp instanceof Timestamp) ||
        typeof cursor.id !== 'string' || !cursor.id || cursor.id.includes('/'))) invalid();
  }
  return data;
}

async function generation(file) {
  try {
    const [metadata] = await file.getMetadata();
    if (!/^[1-9][0-9]*$/.test(String(metadata.generation))) invalid();
    return String(metadata.generation);
  } catch (error) {
    if (error.code === 404) return null;
    throw error;
  }
}

// Every deletion names one observed generation. A replacement must survive,
// including a replacement written after an ambiguous delete response.
async function remove(file, expected) {
  try { await file.delete({ ifGenerationMatch: expected }); }
  catch (error) { if (error.code !== 404) throw error; }
  if (await generation(file) !== null) invalid();
}

/** Repeated, bounded passes. A crash replays only idempotent work. The
 * document remains the retry record until its canonical file is gone.
 * The independent prefix pass also catches lost upload acknowledgements,
 * cleared metadata and late files whose report has already been removed. */
export async function runBugReportCleanup(db, makeBucket, {
  enabled = false, clock = () => new Date(), monotonic = () => performance.now(), workMillis = 10000,
} = {}) {
  if (enabled !== true) return { status: 'off', examined: 0 };
  if (db?.projectId !== 'shoutout-dev-46c81' && !(db?.projectId === 'shoutout-rules-test' &&
      process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080' &&
      process.env.FIREBASE_STORAGE_EMULATOR_HOST === '127.0.0.1:9199')) invalid();
  const start = monotonic(), now = clock().getTime();
  if (!Number.isSafeInteger(now) || !Number.isFinite(start) || !(workMillis > 0 && workMillis <= 10000)) invalid();
  function timeLeft() {
    const elapsed = monotonic() - start;
    if (!Number.isFinite(elapsed) || elapsed < 0) invalid();
    return elapsed < workMillis;
  }
  const control = db.doc('maintenanceState/retentionControl');
  const checkpoint = db.doc('maintenanceState/bugReportCleanup');
  const admission = await control.get();
  if (!active(admission)) return { status: 'paused', examined: 0 };
  const previous = await checkpoint.get(), state = progress(previous);
  const bucket = makeBucket();
  if (bucket?.name !== db.projectId + '.firebasestorage.app') invalid();
  const [policy] = await bucket.getMetadata();
  if (policy.versioning?.enabled || Number(policy.softDeletePolicy?.retentionDurationSeconds ?? 0) !== 0 ||
      policy.retentionPolicy?.retentionPeriod) invalid();
  const stats = { status: 'checked', examined: 0, deleted: 0, filesDeleted: 0, failed: 0, needsReview: false };
  const attempted = new Set();
  // An inaccessible object must not pin the oldest report (or the rest of
  // its page) forever. Never mark it deleted. The next sweep retries it.
  function failed(error) {
    if (error instanceof AdmissionChanged) throw error;
    stats.failed++;
    stats.needsReview = true;
  }

  // An overlapping runner can repeat a read, never advance an older cursor
  // over a newer checkpoint. No external operation runs in a retried callback.
  async function guard(tx) {
    const [current, saved] = await tx.getAll(control, checkpoint);
    if (!active(current) || !current.updateTime.isEqual(admission.updateTime) ||
        saved.exists !== previous.exists || saved.exists && !saved.updateTime.isEqual(previous.updateTime)) {
      throw new AdmissionChanged('bug-report-cleanup-admission-changed');
    }
  }
  async function expired(row) {
    const data = row.data(), path = bugReportPath(data.userId, row.id), expiry = bugReportExpiryMs(data);
    if (!path || expiry === null || expiry > now) { stats.needsReview = true; return; }
    // Derive the path even when a failed client upload cleared screenshotPath.
    const file = bucket.file(path), expected = await generation(file);
    async function confirm(tx, deleting) {
      await guard(tx);
      const current = await tx.get(row.ref);
      if (!current.exists || !current.updateTime.isEqual(row.updateTime)) return false;
      if (deleting) tx.delete(row.ref);
      return true;
    }
    if (expected !== null) {
      if (!await db.runTransaction(tx => confirm(tx, false))) return;
      await remove(file, expected);
      stats.filesDeleted++;
    }
    if (await db.runTransaction(tx => confirm(tx, true))) stats.deleted++;
  }
  async function reports(field) {
    // Existing documents may have a client-provided expiry either side of
    // the server's 60-day boundary. Both single-field indexes are required.
    const cutoff = Timestamp.fromMillis(field === 'createdAt' ? now - bugReportRetentionMs : now);
    let query = db.collection('bugReports').where(field, '<=', cutoff)
      .orderBy(field).orderBy(FieldPath.documentId()).limit(pageSize);
    if (state[field]) query = query.startAfter(state[field].stamp, state[field].id);
    const page = await query.select('createdAt', 'expiresAt', 'userId').get();
    for (const row of page.docs) {
      if (!timeLeft()) return false;
      if (!attempted.has(row.id)) {
        attempted.add(row.id);
        stats.examined++;
        try { await expired(row); } catch (error) { failed(error); }
      }
      state[field] = { stamp: row.get(field), id: row.id };
    }
    if (page.size < pageSize) state[field] = null;
    return true;
  }
  async function orphans() {
    let files, next;
    try {
      [files, next] = await bucket.getFiles({ prefix: 'bugReports/', maxResults: pageSize,
        autoPaginate: false, ...(state.files ? { pageToken: state.files } : {}) });
    } catch (error) {
      if (error.code === 400 && state.files) state.files = state.after = null;
      failed(error);
      return true;
    }
    if (files.length > pageSize || next && (typeof next.pageToken !== 'string' || !next.pageToken ||
        next.pageToken === state.files || next.pageToken.length > 8192)) invalid();
    // Re-fetch an interrupted page. If the last attempted object (for
    // instance a locked file) still exists, continue past that generation.
    // If it disappeared, replaying the shortened page is safe.
    const startAt = state.after ? files.findIndex(file => position(file) === state.after) + 1 : 0;
    const candidates = [];
    for (const file of files.slice(startAt)) {
      const [, uid, id] = file.name.split('/');
      if (bugReportPath(uid, id) !== file.name) { stats.needsReview = true; continue; }
      if (attempted.has(id)) continue; // Never retry a changed generation in this turn.
      candidates.push({ file, uid, id });
    }
    // Avoid a separate transaction for every healthy screenshot on every
    // tick. Only possible orphans need a second, guarded check before delete.
    const ids = [...new Set(candidates.map(item => item.id))];
    const rows = ids.length ? await db.getAll(...ids.map(id => db.collection('bugReports').doc(id)),
      { fieldMask: ['userId', 'screenshotPath'] }) : [];
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const { file, uid, id } of candidates) {
      const linked = row => row.exists && row.get('userId') === uid && row.get('screenshotPath') === file.name;
      stats.examined++;
      if (linked(byId.get(id))) continue;
      if (!timeLeft()) return false;
      const expected = String(file.metadata?.generation ?? '');
      try {
        if (!/^[1-9][0-9]*$/.test(expected)) invalid();
        const unlinked = await db.runTransaction(async tx => {
          await guard(tx);
          return !linked(await tx.get(byId.get(id).ref));
        });
        if (unlinked) {
          await remove(bucket.file(file.name), expected);
          stats.filesDeleted++;
        }
      } catch (error) { failed(error); }
      state.after = position(file);
    }
    state.after = null;
    state.files = next?.pageToken ?? null;
    return true;
  }

  // Rotate after a time-limited phase so large queues cannot permanently
  // displace orphan cleanup. A partially examined Storage page is replayed.
  for (let i = 0; i < phases.length; i++) {
    if (!timeLeft()) { stats.status = 'deferred-budget'; break; }
    const field = state.next;
    const finished = await (field === 'files' ? orphans() : reports(field));
    state.next = phases[(phases.indexOf(field) + 1) % phases.length];
    if (!finished) { stats.status = 'deferred-budget'; break; }
  }
  const pending = stats.status === 'deferred-budget' || phases.some(field => state[field] !== null);
  stats.needsContinuation = pending || stats.failed > 0;
  if (pending || previous.exists) await db.runTransaction(async tx => {
    await guard(tx);
    if (pending) tx.set(checkpoint, state);
    else tx.delete(checkpoint);
  });
  return stats;
}
