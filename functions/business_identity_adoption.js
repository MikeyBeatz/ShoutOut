// Resumable local operator only. A live writer requires a separately approved rollout.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireCallableIdentity, requireEligibleActor } from './callable_security.js';
import { receiptRetentionFields } from './operation_retention.js';
import { businessAuthCreatedAt, businessIdentityKey, businessIdentityClaimMatches, normalizeBusinessIdentity } from './business_identity.js';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const same = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
const stamp = t => { if (!(t instanceof Timestamp)) throw Error('business-identity-adoption-origin-unproven'); return [t.seconds, t.nanoseconds]; };
const before = (a, b) => a.seconds < b.seconds || a.seconds === b.seconds && a.nanoseconds <= b.nanoseconds;
const fail = message => { throw new HttpsError('failed-precondition', message); };
export function businessIdentityAdoptionRow(db, { profile, application, role, approval, authUser }) {
  const uid = profile.id, p = profile.data(), a = application.data(), audit = approval.data();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || profile.ref.path !== `businessProfiles/${uid}` || application.ref.path !== `businessApplications/${uid}` ||
      role.ref.path !== `accountRoles/${uid}` || approval.ref.parent.id !== 'businessActivationAudits' ||
      !profile.exists || !application.exists || !role.exists || !approval.exists || p.identityBinding !== undefined ||
      !['active', 'suspended'].includes(p.status) || p.status !== a.status || a.userId !== uid ||
      role.get('role') !== 'business' || role.get('level') !== 2 || role.get('accountStatus') === 'deleted' ||
      p.activationMethod !== 'manual_admin' || a.activationMethod !== 'manual_admin' || typeof p.officialName !== 'string' ||
      [...p.officialName.trim()].length < 2 || [...p.officialName.trim()].length > 160 || p.officialName !== a.submittedCompanyName?.trim() ||
      authUser?.uid !== uid || authUser.disabled === true || authUser.emailVerified !== true || !authUser.email?.trim() ||
      authUser.email.trim().toLowerCase() !== a.contactEmail?.trim().toLowerCase() || audit.applicationId !== uid ||
      !['approve', 'activate'].includes(audit.action) || !same(approval.createTime, profile.createTime) ||
      !same(audit.createdAt, a.activatedAt) || !before(application.createTime, profile.createTime)) throw Error('business-identity-adoption-origin-unproven');
  const authCreatedAt = businessAuthCreatedAt(authUser), canonical = normalizeBusinessIdentity(p.countryCode, p.registrationNumber);
  if (!before(authCreatedAt, application.createTime) || businessIdentityKey(db.projectId, a.countryCode, a.registrationNumber) !==
      businessIdentityKey(db.projectId, canonical.countryCode, canonical.registrationNumber)) throw Error('business-identity-adoption-origin-unproven');
  return { userId: uid, key: businessIdentityKey(db.projectId, canonical.countryCode, canonical.registrationNumber),
    profileCreateTime: stamp(profile.createTime), profileUpdateTime: stamp(profile.updateTime),
    applicationCreateTime: stamp(application.createTime), applicationUpdateTime: stamp(application.updateTime), roleUpdateTime: stamp(role.updateTime),
    approvalId: approval.id, approvalUpdateTime: stamp(approval.updateTime), authCreatedAt: stamp(authCreatedAt), contactHash: hash(authUser.email.trim().toLowerCase()) };
}
export function buildBusinessIdentityAdoptionPlan(projectId, rows) {
  if (typeof projectId !== 'string' || !projectId || !Array.isArray(rows) || rows.length < 1 || rows.length > 50) throw Error('invalid-business-identity-adoption-plan');
  for (const row of rows) {
    if (!row || !/^[A-Za-z0-9_-]{1,128}$/.test(row.userId ?? '') || !/^[A-Za-z0-9_-]{1,128}$/.test(row.approvalId ?? '') ||
        !/^[a-f0-9]{64}$/.test(row.key ?? '') || !/^[a-f0-9]{64}$/.test(row.contactHash ?? '') ||
        Object.keys(row).sort().join(',') !== 'applicationCreateTime,applicationUpdateTime,approvalId,approvalUpdateTime,authCreatedAt,contactHash,key,profileCreateTime,profileUpdateTime,roleUpdateTime,userId') throw Error('invalid-business-identity-adoption-row');
    for (const k of ['profileCreateTime', 'profileUpdateTime', 'applicationCreateTime', 'applicationUpdateTime', 'roleUpdateTime', 'approvalUpdateTime', 'authCreatedAt']) {
      if (!Array.isArray(row[k]) || row[k].length !== 2 || !row[k].every(Number.isSafeInteger)) throw Error('invalid-business-identity-adoption-time');
      new Timestamp(...row[k]);
    }
  }
  const sorted = rows.map(row => ({ ...row })).sort((a, b) => a.userId.localeCompare(b.userId));
  if (new Set(sorted.map(r => r.userId)).size !== rows.length || new Set(sorted.map(r => r.key)).size !== rows.length) throw Error('business-identity-adoption-collision');
  const plan = { schemaVersion: 1, projectId, rows: sorted };
  return { ...plan, digest: hash(plan) };
}
export async function adoptBusinessIdentities(request, db, auth, plan, { enabled = false, clock = () => new Date(), afterRow = null } = {}) {
  if (enabled !== true || db.projectId !== 'shoutout-rules-test' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw Error('business-identity-adoption-local-only');
  const expected = buildBusinessIdentityAdoptionPlan(db.projectId, plan?.rows);
  if (plan.schemaVersion !== 1 || plan.projectId !== db.projectId || plan.digest !== expected.digest) throw Error('business-identity-adoption-plan-changed');
  const actor = requireCallableIdentity(request), input = request.data;
  if (actor.uid !== input?.expectedUserId || typeof input.idempotencyKey !== 'string') throw Error('invalid-business-identity-adoption-actor');
  const action = 'adoptBusinessIdentity', result = { adopted: 0, replayed: 0 };
  const eligibility = async (tx, now) => {
    await requireEligibleActor({ request, db, reader: tx, now: now.toDate() });
    const role = await tx.get(db.doc(`accountRoles/${actor.uid}`));
    if (![5, 6].includes(role.get('level')) || role.get('accountStatus') === 'deleted') throw new HttpsError('permission-denied', 'Administrator permission is required.');
  };
  await db.runTransaction(async tx => {
    const now = Timestamp.fromDate(clock()); await eligibility(tx, now);
    const ref = db.doc('businessIdentityControl/current'), control = await tx.get(ref);
    if (control.exists && (control.get('schemaVersion') !== 1 || control.get('mode') !== 'building' || control.get('planDigest') !== plan.digest)) fail('business-identity-adoption-control-changed');
    if (!control.exists) tx.create(ref, { schemaVersion: 1, mode: 'building', planDigest: plan.digest, createdAt: now });
  });
  for (const row of expected.rows) {
    const uid = row.userId, receiptRef = db.doc(`serverOperations/${hash([actor.uid, action, input.idempotencyKey, plan.digest, uid])}`);
    const auditRef = db.doc(`businessActivationAudits/${receiptRef.id}`); let authRead;
    const outcome = await db.runTransaction(async tx => {
      const now = Timestamp.fromDate(clock()); await eligibility(tx, now);
      const [profile, application, role, approval, deletion, marker, legacy, claim, receipt, audit, control] = await tx.getAll(db.doc(`businessProfiles/${uid}`),
        db.doc(`businessApplications/${uid}`), db.doc(`accountRoles/${uid}`), db.doc(`businessActivationAudits/${row.approvalId}`),
        db.doc(`accountDeletionRequests/${uid}`), db.doc(`publicProfiles/${uid}`), db.doc(`moderators/${uid}`), db.doc(`businessIdentityClaims/${row.key}`), receiptRef, auditRef,
        db.doc('businessIdentityControl/current'));
      if (control.get('mode') !== 'building' || control.get('planDigest') !== plan.digest || deletion.exists || marker.get('accountStatus') === 'deleted' || legacy.exists ||
          role.get('accountStatus') === 'deleted' || role.get('level') !== 2 || role.get('role') !== 'business' || !profile.exists || !application.exists) fail('business-identity-adoption-target-changed');
      const user = await (authRead ??= auth.getUser(uid));
      const fingerprint = hash([plan.digest, row]), retention = receiptRetentionFields(input.idempotencyKey, now, receipt.data());
      const binding = { schemaVersion: 1, key: row.key, applicationCreateTime: new Timestamp(...row.applicationCreateTime), authCreatedAt: new Timestamp(...row.authCreatedAt) };
      if (receipt.exists) {
        if (receipt.get('action') !== action || receipt.get('fingerprint') !== fingerprint || receipt.get('userId') !== actor.uid || receipt.get('authorId') !== uid ||
            !same(profile.createTime, new Timestamp(...row.profileCreateTime)) || !same(application.createTime, binding.applicationCreateTime) ||
            user.uid !== uid || user.emailVerified !== true || user.disabled === true || !same(businessAuthCreatedAt(user), binding.authCreatedAt) ||
            hash(user.email?.trim().toLowerCase()) !== row.contactHash || !businessIdentityClaimMatches(claim.data(), profile.get('identityBinding'), uid) ||
            (profile.get('identityRevision') ?? 0) !== 0 || businessIdentityKey(db.projectId, profile.get('countryCode'), profile.get('registrationNumber')) !== row.key ||
            profile.get('identityBinding.key') !== row.key || audit.get('operationId') !== receipt.id || audit.get('action') !== action || audit.get('administratorId') !== actor.uid) fail('business-identity-adoption-replay-changed');
        return 'replayed';
      }
      const fresh = businessIdentityAdoptionRow(db, { profile, application, role, approval, authUser: user });
      if (hash(fresh) !== hash(row) || claim.exists) fail('business-identity-adoption-target-changed');
      tx.create(claim.ref, { schemaVersion: 1, userId: uid, applicationCreateTime: binding.applicationCreateTime, authCreatedAt: binding.authCreatedAt, createdAt: now });
      tx.update(profile.ref, { identityBinding: binding, identityProfileCreateTime: profile.createTime });
      tx.create(auditRef, { applicationId: uid, administratorId: actor.uid, operationId: receipt.id, action, revision: 0, planDigest: plan.digest,
        profileCreateTime: profile.createTime, applicationCreateTime: application.createTime, createdAt: now });
      tx.create(receiptRef, { ...retention, action, userId: actor.uid, authorId: uid, applicationId: uid, fingerprint, result: { key: row.key }, createdAt: now });
      return 'adopted';
    });
    result[outcome]++; await afterRow?.({ userId: uid, outcome });
  }
  return result;
}
