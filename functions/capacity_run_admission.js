// Finite, single-use server admission for the separately approved live100 run.
// Private operator documents, never a product quota or a DEV/production path.
import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { capacityProjectId } from './capacity_profile.js';

export const capacityLive100Protocol = 'live100-v1';
const plain = value => value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, names) => plain(value) && Object.keys(value).sort().join() === [...names].sort().join();
const digest = value => createHash('sha256').update(JSON.stringify(value, (_, row) => plain(row)
  ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row)).digest('hex');
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const runIdValid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const timeValid = value => Number.isSafeInteger(value) && value >= 0;
const denied = () => { throw new HttpsError('permission-denied', 'Capacity run binding required.'); };
const stale = () => { throw new HttpsError('failed-precondition', 'Capacity experiment paused or expired.'); };
const exhausted = () => { throw new HttpsError('resource-exhausted', 'Capacity run slot already spent or unavailable.', { reason: 'capacity-run-slot' }); };
const runFields = ['v', 'kind', 'protocol', 'project', 'source', 'appId', 'runId', 'manifestDigest', 'uidPrefix', 'uids', 'openedAt', 'deadlineAt'];

export function capacityLive100SlotCount(account) {
  if (!Number.isSafeInteger(account) || account < 0 || account >= 100) throw Error('capacity-live100-account');
  return Math.ceil((720000 - (600 + 1200 * account)) / 15000);
}

/** Installer helper. No I/O, credentials, timestamps inferred, or activation. */
export function capacityK6LiveServerEnvelope({ source, appId, runId, manifestDigest, uidPrefix, uids, openedAt }) {
  const run = { v: 1, kind: 'capacity-live100-run', protocol: capacityLive100Protocol, project: capacityProjectId,
    source, appId, runId, manifestDigest, uidPrefix, uids: Array.isArray(uids) ? [...uids] : uids,
    openedAt, deadlineAt: openedAt + 1800000 };
  run.digest = digest(run);
  validateCapacityLive100Run(run);
  return { run, control: { v: 1, mode: 'active', source, protocol: capacityLive100Protocol,
    runId, manifestDigest, runDigest: run.digest } };
}

export function validateCapacityLive100Run(run) {
  if (!exact(run, [...runFields, 'digest']) || run.v !== 1 || run.kind !== 'capacity-live100-run' ||
      run.protocol !== capacityLive100Protocol || run.project !== capacityProjectId ||
      typeof run.source !== 'string' || !/^[a-f0-9]{40}$/.test(run.source) ||
      typeof run.appId !== 'string' || !/^1:256947301604:web:[a-f0-9]{20,40}$/.test(run.appId) ||
      !runIdValid(run.runId) || !hex(run.manifestDigest) || !hex(run.digest) ||
      typeof run.uidPrefix !== 'string' || !/^cap_[a-f0-9]{12}_$/.test(run.uidPrefix) ||
      !Array.isArray(run.uids) || run.uids.length !== 100 || Object.keys(run.uids).length !== 100 ||
      Array.from({ length: 100 }, (_, index) => run.uids[index] === run.uidPrefix + index).some(ok => !ok) ||
      !timeValid(run.openedAt) || !timeValid(run.deadlineAt) || run.deadlineAt - run.openedAt !== 1800000) denied();
  const basis = Object.fromEntries(runFields.map(key => [key, run[key]]));
  if (digest(basis) !== run.digest) denied();
  return run;
}

export function capacityLive100RequestHeader(request) {
  const raw = request.rawRequest;
  const header = typeof raw?.get === 'function' ? raw.get('X-Capacity-Run') : raw?.headers?.['x-capacity-run'];
  if (header === undefined) return null;
  let value;
  try { value = typeof header === 'string' ? JSON.parse(header) : null; } catch { denied(); }
  if (!exact(value, ['protocol', 'runId', 'manifestDigest', 'phase', 'slot']) || value.protocol !== capacityLive100Protocol ||
      !runIdValid(value.runId) || !hex(value.manifestDigest) || !['preflight', 'measure', 'seed'].includes(value.phase) ||
      !Number.isSafeInteger(value.slot) || value.slot < 0) denied();
  return value;
}

export function checkCapacityLive100Deadline(run, clock) {
  const now = clock();
  if (!timeValid(now) || now < run.openedAt || now >= run.deadlineAt) stale();
}

/** Load the immutable run through the same bounded/metered database facade. */
export async function prepareCapacityLive100Admission(db, control, header, endpoint, request, env, clock) {
  const protocol = control.get('protocol');
  if (protocol === undefined) { if (header) denied(); return null; }
  if (protocol !== capacityLive100Protocol || !header || control.get('runId') !== header.runId ||
      control.get('manifestDigest') !== header.manifestDigest || !hex(control.get('runDigest'))) denied();
  if (!['getFeedPage', 'createShout'].includes(endpoint) ||
      (endpoint === 'getFeedPage' ? !['preflight', 'measure'].includes(header.phase) : header.phase !== 'seed')) denied();
  const path = 'capacityRuns/' + header.runId, snapshot = await db.doc(path).get();
  if (!snapshot.exists) denied();
  const run = validateCapacityLive100Run(snapshot.data());
  if (run.digest !== control.get('runDigest') || run.runId !== header.runId || run.manifestDigest !== header.manifestDigest ||
      run.source !== env.SHOUTOUT_CAPACITY_SOURCE || run.appId !== env.SHOUTOUT_CAPACITY_APP_ID ||
      run.uidPrefix !== env.SHOUTOUT_CAPACITY_UID_PREFIX) denied();
  const account = run.uids.indexOf(request.auth.uid);
  if (account < 0 || (header.phase === 'preflight' ? header.slot !== 0 :
    header.slot >= (header.phase === 'seed' ? 2 : capacityLive100SlotCount(account)))) exhausted();
  checkCapacityLive100Deadline(run, clock);
  return { path, snapshot, run, header, uid: request.auth.uid, account, clock };
}

const sortedSlots = (value, max) => Array.isArray(value) && value.length <= max &&
  Object.keys(value).length === value.length && Array.from({ length: value.length }, (_, index) =>
    Number.isSafeInteger(value[index]) && value[index] >= 0 && value[index] < max &&
    (index === 0 || value[index - 1] < value[index])).every(Boolean);

/** The reservation commits before core work. Unknown/failed replies never refund. */
export async function reserveCapacityLive100Slot(db, admission) {
  const { run, uid, account, header } = admission;
  return db.runTransaction(async tx => {
    const ref = db.doc(admission.path + '/viewers/' + uid), snapshot = await tx.get(ref);
    const row = snapshot.exists ? snapshot.data() : { v: 1, uid, runDigest: run.digest,
      preflight: false, measuredSlots: [], seedSlots: [] };
    if (!exact(row, ['v', 'uid', 'runDigest', 'preflight', 'measuredSlots', 'seedSlots']) || row.v !== 1 ||
        row.uid !== uid || row.runDigest !== run.digest || typeof row.preflight !== 'boolean' ||
        !sortedSlots(row.measuredSlots, capacityLive100SlotCount(account)) || !sortedSlots(row.seedSlots, 2)) denied();
    const next = { ...row, measuredSlots: [...row.measuredSlots], seedSlots: [...row.seedSlots] };
    if (header.phase === 'preflight') { if (row.preflight) exhausted(); next.preflight = true; }
    else {
      const field = header.phase === 'measure' ? 'measuredSlots' : 'seedSlots';
      if (row[field].includes(header.slot)) exhausted();
      next[field].push(header.slot); next[field].sort((a, b) => a - b);
    }
    checkCapacityLive100Deadline(run, admission.clock);
    tx.set(ref, next);
  });
}
