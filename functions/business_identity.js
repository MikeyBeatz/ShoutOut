// Shared identity contract. Activation and controlled adoption are separate gates.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { AccountPurgeNeedsReview } from './account_purge_guard.js';
import { validBusinessAdoption, businessIdentityProfileOriginMatches } from './business_identity_origin.js';

const fail = message => { throw new HttpsError('failed-precondition', message); };
const uid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const same = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
const after = (a, b) => a.seconds > b.seconds || a.seconds === b.seconds && a.nanoseconds > b.nanoseconds;
export const businessIdentityEnabled = false;
export function normalizeBusinessIdentity(countryCode, registrationNumber) {
  if (typeof countryCode !== 'string' || typeof registrationNumber !== 'string') fail('business-identity-invalid');
  const country = countryCode.trim().toUpperCase(), number = registrationNumber.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2,5}$/.test(country) || [...number].length < 3 || [...number].length > 40) fail('business-identity-invalid');
  return { countryCode: country, registrationNumber: number };
}
export function businessIdentityKey(projectId, countryCode, registrationNumber) {
  if (typeof projectId !== 'string' || !projectId) throw Error('business-identity-project-required');
  const v = normalizeBusinessIdentity(countryCode, registrationNumber);
  return createHash('sha256').update(JSON.stringify(['business-identity-v1', projectId, v.countryCode, v.registrationNumber])).digest('hex');
}
export function businessAuthCreatedAt(user) {
  const value = user?.metadata?.creationTime;
  if (typeof value !== 'string' || !Number.isSafeInteger(Date.parse(value))) fail('business-identity-origin-unproven');
  return Timestamp.fromMillis(Date.parse(value));
}
export function validBusinessIdentityBinding(v) {
  return v?.schemaVersion === 1 && /^[a-f0-9]{64}$/.test(v.key ?? '') &&
    v.applicationCreateTime instanceof Timestamp && v.authCreatedAt instanceof Timestamp &&
    !after(v.authCreatedAt, v.applicationCreateTime) &&
    Object.keys(v).sort().join(',') === 'applicationCreateTime,authCreatedAt,key,schemaVersion';
}
const validBinding = validBusinessIdentityBinding;
export function businessIdentityClaimMatches(claim, binding, userId) {
  const adopted = claim?.adoption !== undefined;
  return validBinding(binding) && claim?.schemaVersion === (adopted ? 2 : 1) && claim.userId === userId &&
    same(claim.applicationCreateTime, binding.applicationCreateTime) && same(claim.authCreatedAt, binding.authCreatedAt) &&
    claim.createdAt instanceof Timestamp && !after(binding.applicationCreateTime, claim.createdAt) &&
    (!adopted || validBusinessAdoption(claim.adoption) && !after(binding.applicationCreateTime, claim.adoption.adoptedAt) && !after(claim.adoption.adoptedAt, claim.createdAt)) &&
    Object.keys(claim).sort().join(',') === (adopted ? 'adoption,' : '') + 'applicationCreateTime,authCreatedAt,createdAt,schemaVersion,userId';
}
const matchesClaim = businessIdentityClaimMatches;
export function businessIdentityStateHash(projectId, value) {
  if (typeof value?.officialName !== 'string' || [...value.officialName.trim()].length < 2 || [...value.officialName.trim()].length > 160) fail('business-identity-invalid');
  return createHash('sha256').update(JSON.stringify([businessIdentityKey(projectId, value.countryCode, value.registrationNumber), value.officialName.trim()])).digest('hex');
}
export function businessIdentityRevision(profile) {
  const revision = profile.get('identityRevision') ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) fail('business-identity-origin-unproven');
  return revision;
}
export async function prepareBusinessIdentity(tx, db, { application, profile, authUser, now, decision }) {
  if (!['approve', 'reactivate', 'suspend'].includes(decision)) return null;
  const userId = application.id, body = application.data();
  if (!uid(userId) || body?.userId !== userId || !(application.createTime instanceof Timestamp)) fail('business-identity-origin-unproven');
  const canonical = normalizeBusinessIdentity(...(decision === 'approve'
    ? [body.countryCode, body.registrationNumber] : [profile.get('countryCode'), profile.get('registrationNumber')]));
  const key = businessIdentityKey(db.projectId, canonical.countryCode, canonical.registrationNumber);
  let binding = profile.get('identityBinding');
  if (decision === 'approve') {
    binding = { schemaVersion: 1, key, applicationCreateTime: application.createTime, authCreatedAt: businessAuthCreatedAt(authUser) };
  } else {
    if (!validBinding(binding) || binding.key !== key || !same(binding.applicationCreateTime, application.createTime) ||
        businessIdentityKey(db.projectId, profile.get('countryCode'), profile.get('registrationNumber')) !== key) fail('business-identity-origin-unproven');
    if (decision === 'reactivate' && !same(binding.authCreatedAt, businessAuthCreatedAt(authUser))) fail('business-identity-origin-unproven');
  }
  if (!validBinding(binding) || after(binding.applicationCreateTime, now)) fail('business-identity-origin-unproven');
  const ref = db.doc(`businessIdentityClaims/${key}`), claim = await tx.get(ref);
  if (decision !== 'approve') {
    if (!matchesClaim(claim.data(), binding, userId) || !businessIdentityProfileOriginMatches(claim.data(), binding, profile.createTime, db.projectId)) fail('business-identity-origin-unproven');
    const adoption = claim.get('adoption');
    if (adoption && businessIdentityStateHash(db.projectId, { ...body, officialName: body.submittedCompanyName?.trim() }) !== adoption.originalIdentityHash) fail('business-identity-origin-unproven');
    const revision = businessIdentityRevision(profile);
    if (revision === 0) {
      if (adoption ? businessIdentityStateHash(db.projectId, profile.data()) !== adoption.baseIdentityHash :
        businessIdentityKey(db.projectId, body.countryCode, body.registrationNumber) !== key || profile.get('officialName') !== body.submittedCompanyName?.trim()) fail('business-identity-origin-unproven');
    } else {
      const operation = profile.get('identityOperationId');
      if (!/^[a-f0-9]{64}$/.test(operation ?? '')) fail('business-identity-origin-unproven');
      const audit = await tx.get(db.doc(`businessActivationAudits/${operation}`));
      if (audit.get('action') !== 'correctBusinessIdentity' || audit.get('operationId') !== operation || audit.get('applicationId') !== userId ||
          !same(audit.get('profileCreateTime'), profile.createTime) || !same(audit.get('applicationCreateTime'), application.createTime) ||
          audit.get('revision') !== revision || audit.get('after.identityHash') !== businessIdentityStateHash(db.projectId, profile.data())) fail('business-identity-origin-unproven');
    }
  }
  if (claim.exists) {
    if (decision === 'approve' && uid(claim.get('userId')) && claim.get('userId') !== userId) fail('business-identity-in-use');
    if (!matchesClaim(claim.data(), binding, userId) || decision === 'approve') fail('business-identity-origin-unproven');
  } else if (decision !== 'approve') fail('business-identity-origin-unproven');
  return { binding, canonical, claim, claimRef: ref, apply() {
    if (!claim.exists) tx.create(ref, { schemaVersion: 1, userId, applicationCreateTime: binding.applicationCreateTime,
      authCreatedAt: binding.authCreatedAt, createdAt: now });
  } };
}

// Invoked before deleting a Business root in its existing fenced purge journal.
// A disabled/old caller must stop on a bound profile, never leave an orphan.
export async function prepareBusinessIdentityPurge(tx, db, profile, { identity, enabled = false }) {
  const binding = profile.get('identityBinding');
  if (binding === undefined) return null;
  let key;
  try { key = businessIdentityKey(db.projectId, profile.get('countryCode'), profile.get('registrationNumber')); }
  catch { throw new AccountPurgeNeedsReview('business-identity-purge-unproven'); }
  if (!enabled || !validBinding(binding) || profile.id !== identity.userId ||
      !(identity.requestCreateTime instanceof Timestamp) || after(profile.createTime, identity.requestCreateTime) ||
      key !== binding.key) {
    throw new AccountPurgeNeedsReview('business-identity-purge-unproven');
  }
  const ref = db.doc(`businessIdentityClaims/${binding.key}`), claim = await tx.get(ref);
  if (!claim.exists || !matchesClaim(claim.data(), binding, identity.userId) ||
      !businessIdentityProfileOriginMatches(claim.data(), binding, profile.createTime, db.projectId) || after(claim.createTime, identity.requestCreateTime)) {
    throw new AccountPurgeNeedsReview('business-identity-purge-replaced');
  }
  return { deleted: 1, apply() { tx.delete(ref, { lastUpdateTime: claim.updateTime }); } };
}

// Pure, bounded synthetic inventory. Never assigns ownership or writes back.
export function auditBusinessIdentities(projectId, rows, { previous = null, complete = false } = {}) {
  if (!Array.isArray(rows) || rows.length > 50 || typeof complete !== 'boolean') throw Error('business-identity-audit-page-invalid');
  if (previous && (previous.projectId !== projectId || previous.complete !== false)) throw Error('business-identity-audit-state-invalid');
  const groups = new Map(previous?.groups ?? []), issues = [...(previous?.issues ?? [])], seen = new Set(previous?.seen ?? []);
  for (const row of rows) {
    if (uid(row?.userId) && seen.has(row.userId)) throw Error('business-identity-audit-duplicate-source');
    if (uid(row?.userId)) seen.add(row.userId);
    try {
      if (!uid(row?.userId) || !['active', 'suspended'].includes(row.profile?.status)) throw Error('origin');
      const key = businessIdentityKey(projectId, row.profile.countryCode, row.profile.registrationNumber);
      const group = [...(groups.get(key) ?? []), row.userId]; groups.set(key, group);
      const binding = row.profile.identityBinding;
      if (!(row.profileCreateTime instanceof Timestamp) || !(row.applicationCreateTime instanceof Timestamp) ||
          !(row.authCreatedAt instanceof Timestamp) || after(row.authCreatedAt, row.applicationCreateTime) ||
          (binding === undefined || row.claim?.adoption === undefined) && after(row.applicationCreateTime, row.profileCreateTime)) throw Error('origin');
      if (binding === undefined) issues.push({ userId: row.userId, code: 'adoption-required' });
      else if (!validBinding(binding) || binding.key !== key || !same(binding.applicationCreateTime, row.applicationCreateTime) ||
          !same(binding.authCreatedAt, row.authCreatedAt) || !matchesClaim(row.claim, binding, row.userId) ||
          !businessIdentityProfileOriginMatches(row.claim, binding, row.profileCreateTime, projectId)) throw Error('origin');
    } catch { issues.push({ userId: uid(row?.userId) ? row.userId : null, code: 'origin-unproven' }); }
  }
  if (complete) for (const [key, owners] of groups) if (owners.length > 1) issues.push({ key, userIds: owners, code: 'identity-collision' });
  return { projectId, examined: (previous?.examined ?? 0) + rows.length, complete, ready: complete && issues.length === 0,
    issues, groups: [...groups], seen: [...seen] };
}
