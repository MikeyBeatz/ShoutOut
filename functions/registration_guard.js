// Inactive preparation. No Firebase initialization, secret or deployment export.
import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { Buffer } from 'node:buffer';
import { Timestamp } from 'firebase-admin/firestore';
import {matchesRegistrationDevPolicy} from './registration_guard_profile.js';

export const registrationLaboratoryProject = 'shoutout-rules-test';
const fail = reason => { throw new RegistrationGuardError(reason); };
export class RegistrationGuardError extends Error {
  constructor(reason, quota) {
    super('registration-guard-' + reason);
    this.reason = reason;
    if (reason === 'throttled') this.quota = quota;
  }
}
const plain = x => x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, fields) => plain(x) && Object.keys(x).sort().join(',') === [...fields].sort().join(',');
const integer = (x, min = 1) => Number.isSafeInteger(x) && x >= min;
const hash = value => createHash('sha256').update(value).digest('hex');
const fields = ['schemaVersion', 'purpose', 'projectId', 'scopeId', 'keyFingerprint', 'global', 'ip', 'receiptRetentionMs', 'ipRetentionMs', 'eventMaxAgeMs', 'clockSkewMs', 'handlerBudgetMs'];

export function registrationGuardPolicy(input) {
  if (!exact(input, fields) || input.schemaVersion !== 1 ||
      !(input.purpose === 'laboratory-only' && input.projectId === registrationLaboratoryProject || matchesRegistrationDevPolicy(input)) ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(input.scopeId ?? '') ||
      !/^[a-f0-9]{64}$/.test(input.keyFingerprint ?? '')) fail('policy');
  for (const bucket of [input.global, input.ip]) if (!exact(bucket, ['limit', 'windowMs']) ||
      !integer(bucket.limit) || !integer(bucket.windowMs) || bucket.limit > 1000000 || bucket.windowMs > 86400000) fail('policy');
  for (const name of ['receiptRetentionMs', 'ipRetentionMs', 'eventMaxAgeMs', 'handlerBudgetMs']) if (!integer(input[name])) fail('policy');
  if (!integer(input.clockSkewMs, 0) || input.clockSkewMs > 60000 || input.eventMaxAgeMs > 86400000 ||
      input.receiptRetentionMs <= input.eventMaxAgeMs + input.clockSkewMs || input.handlerBudgetMs >= 7000 ||
      input.receiptRetentionMs > 7 * 86400000 || input.ipRetentionMs > 7 * 86400000) fail('policy');
  const result = Object.fromEntries(fields.map(k => [k, plain(input[k]) ? Object.freeze({limit: input[k].limit, windowMs: input[k].windowMs}) : input[k]]));
  return Object.freeze({...result, digest: hash(JSON.stringify(result))});
}

export function canonicalRegistrationIp(value) {
  if (typeof value !== 'string' || value.length > 45 || value !== value.trim() || value.includes('%')) fail('context');
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) fail('context');
  const address = new URL('http://[' + value + ']').hostname.slice(1, -1);
  // Treat IPv4 and the equivalent IPv4-mapped IPv6 address as one address.
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(address);
  if (mapped) return [parseInt(mapped[1], 16) >> 8, parseInt(mapped[1], 16) & 255,
    parseInt(mapped[2], 16) >> 8, parseInt(mapped[2], 16) & 255].join('.');
  return address;
}

const millis = value => value instanceof Timestamp ? value.toMillis() : NaN;
const stamp = value => Timestamp.fromMillis(value);
export const registrationGuardRoot = policy => 'registrationGuardScopes/' + policy.scopeId;
export const registrationGuardControl = policy => ({schemaVersion: 1, policyDigest: policy.digest, mode: 'enforce'});

function normalizedEvent(event, policy, now) {
  const provider = /^providers\/cloud\.auth\/eventTypes\/user\.beforeCreate:(password|google\.com)$/.exec(event?.eventType ?? '')?.[1];
  const time = Date.parse(event?.timestamp), uid = event?.data?.uid;
  if (!provider || event.authType !== 'USER' || event.resource?.name !== 'projects/' + policy.projectId ||
      event.resource?.service !== 'identitytoolkit.googleapis.com' || event.data?.tenantId != null ||
      typeof event.eventId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(event.eventId) ||
      typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !Number.isSafeInteger(time) ||
      time > now + policy.clockSkewMs || now - time > policy.eventMaxAgeMs ||
      event.additionalUserInfo?.providerId && event.additionalUserInfo.providerId !== provider) fail('context');
  return {provider, time, uid, eventId: event.eventId, ip: canonicalRegistrationIp(event.ipAddress)};
}

function validateCounter(saved, bucket, policy, now, retentionMs) {
  const start = Math.floor(now / bucket.windowMs) * bucket.windowMs;
  if (saved !== undefined && (!exact(saved, ['schemaVersion', 'policyDigest', 'windowStartMs', 'count', 'expiresAt']) ||
      saved.schemaVersion !== 1 || saved.policyDigest !== policy.digest || !integer(saved.windowStartMs, 0) ||
      saved.windowStartMs % bucket.windowMs !== 0 || saved.windowStartMs > start || !integer(saved.count, 0) ||
      saved.count > bucket.limit || millis(saved.expiresAt) !== saved.windowStartMs + bucket.windowMs + retentionMs)) fail('state');
}

export function validateRegistrationGuardCounter(input, saved, now, kind = 'global') {
  const policy = registrationGuardPolicy(input);
  if (saved === undefined || !integer(now, 0) || !['global', 'ip'].includes(kind)) fail('state');
  validateCounter(saved, kind === 'global' ? policy.global : policy.ip, policy, now, policy.ipRetentionMs);
}

function nextCounter(saved, bucket, policy, now, retentionMs) {
  validateCounter(saved, bucket, policy, now, retentionMs);
  const start = Math.floor(now / bucket.windowMs) * bucket.windowMs;
  const count = saved?.windowStartMs === start ? saved.count : 0;
  if (count >= bucket.limit) throw new RegistrationGuardError('throttled', bucket === policy.ip ? 'ip' : 'global');
  return {schemaVersion: 1, policyDigest: policy.digest, windowStartMs: start, count: count + 1,
    expiresAt: stamp(start + bucket.windowMs + retentionMs)};
}

// Installation must create control + this zero counter atomically in a fresh
// namespace. Restart never resets it; a missing global counter is corruption.
export function registrationGuardInitialGlobal(input, now) {
  const policy = registrationGuardPolicy(input);
  if (!integer(now, 0)) fail('clock');
  return {...nextCounter(undefined, policy.global, policy, now, policy.ipRetentionMs), count: 0};
}

// Every caller must use the same validated policy and namespace. This factory
// accepts only the laboratory policy or the exact inactive DEV candidate.
export function createRegistrationGuard({db, policy: input, secret, clock = Date.now}) {
  const policy = registrationGuardPolicy(input);
  if (db.projectId !== policy.projectId || !Buffer.isBuffer(secret) || secret.length !== 32 || hash(secret) !== policy.keyFingerprint) fail('configuration');
  const key = Buffer.from(secret), root = registrationGuardRoot(policy);
  const hmac = (label, value) => createHmac('sha256', key).update(JSON.stringify([policy.projectId, policy.scopeId, label, value])).digest('hex');
  const nowMs = () => { const n = clock(); if (!integer(n, 0)) fail('clock'); return n; };
  const reserve = async event => {
    const begun = nowMs(), e = normalizedEvent(event, policy, begun), deadline = begun + policy.handlerBudgetMs;
    const ipKey = hmac('ip', e.ip), receiptId = hmac('event', e.eventId);
    const fingerprint = hmac('fingerprint', [e.uid, e.provider, e.time, ipKey]);
    const receiptRef = db.doc(root + '/receipts/' + receiptId);
    return db.runTransaction(async tx => {
      const now = nowMs(); if (now >= deadline) fail('deadline');
      normalizedEvent(event, policy, now);
      const control = (await tx.get(db.doc(root + '/control/current'))).data();
      if (!exact(control, ['schemaVersion', 'policyDigest', 'mode']) || control.schemaVersion !== 1 ||
          control.policyDigest !== policy.digest || !['enforce', 'paused'].includes(control.mode)) fail('state');
      if (control.mode === 'paused') fail('paused');
      const receipt = (await tx.get(receiptRef)).data();
      if (receipt !== undefined) {
        if (!exact(receipt, ['schemaVersion', 'policyDigest', 'fingerprint', 'createdAt', 'expiresAt']) ||
            receipt.schemaVersion !== 1 || receipt.policyDigest !== policy.digest || receipt.fingerprint !== fingerprint ||
            !Number.isFinite(millis(receipt.createdAt)) || millis(receipt.createdAt) > now || millis(receipt.createdAt) < e.time - policy.clockSkewMs ||
            millis(receipt.expiresAt) !== millis(receipt.createdAt) + policy.receiptRetentionMs || millis(receipt.expiresAt) <= now) fail('receipt');
        if (nowMs() >= deadline) fail('deadline');
        return {allowed: true, replay: true};
      }
      const globalRef = db.doc(root + '/counters/global'), ipRef = db.doc(root + '/ips/' + ipKey);
      const [globalState, ipState] = await tx.getAll(globalRef, ipRef);
      if (!globalState.exists) fail('state');
      const globalNext = nextCounter(globalState.data(), policy.global, policy, now, policy.ipRetentionMs);
      const ipNext = nextCounter(ipState.data(), policy.ip, policy, now, policy.ipRetentionMs);
      if (nowMs() >= deadline) fail('deadline');
      tx.set(globalRef, globalNext); tx.set(ipRef, ipNext);
      tx.create(receiptRef, {schemaVersion: 1, policyDigest: policy.digest, fingerprint, createdAt: stamp(now), expiresAt: stamp(now + policy.receiptRetentionMs)});
      return {allowed: true, replay: false};
    }, {maxAttempts: 2});
  };
  return Object.freeze({policy, reserve});
}

// Candidate bounded cleanup, called explicitly by tests; no job is installed.
// A transaction rechecks each expiry so it cannot delete a refreshed IP bucket.
export async function cleanupRegistrationGuard({db, policy: input, now, collection, limit = 50}) {
  const policy = registrationGuardPolicy(input);
  if (db.projectId !== policy.projectId || !['ips', 'receipts'].includes(collection) ||
      !integer(now, 0) || !integer(limit) || limit > 50) fail('cleanup');
  const rows = await db.collection(registrationGuardRoot(policy) + '/' + collection).where('expiresAt', '<=', stamp(now)).limit(limit).get();
  let removed = 0;
  for (const row of rows.docs) removed += await db.runTransaction(async tx => {
    const fresh = await tx.get(row.ref), data = fresh.data();
    if (!fresh.exists) return 0;
    if (data.schemaVersion !== 1 || data.policyDigest !== policy.digest || !Number.isFinite(millis(data.expiresAt))) fail('state');
    if (millis(data.expiresAt) > now) return 0;
    tx.delete(row.ref); return 1;
  }, {maxAttempts: 2});
  return {scanned: rows.size, removed};
}
