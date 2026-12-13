// Bounded adoption engine. The CLI supplies independently verified live authority.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { canonical } from './feed_block_index.js';
import { businessAuthCreatedAt, businessIdentityKey, businessIdentityStateHash, businessIdentityClaimMatches, prepareBusinessIdentity } from './business_identity.js';
import { businessIdentityAdoptionRow } from './business_identity_adoption.js';
import { receiptRetentionFields } from './operation_retention.js';
export const identityTransitionProject = 'shoutout-dev-46c81';
export const identityTransitionHash = value => createHash('sha256').update(canonical(value)).digest('hex');
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const uid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const stamp = value => value instanceof Timestamp ? [value.seconds, value.nanoseconds] : null;
const time = value => { if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isSafeInteger)) throw Error('identity-transition-time'); return new Timestamp(...value); };
const same = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
const after = (a, b) => a.seconds > b.seconds || a.seconds === b.seconds && a.nanoseconds > b.nanoseconds;
const keys = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === fields.split(',').sort().join(',');
export function identityTransitionSnapshot(snapshot) {
  return { path: snapshot.ref.path, exists: snapshot.exists, createTime: stamp(snapshot.createTime), updateTime: stamp(snapshot.updateTime),
    hash: identityTransitionHash(snapshot.exists ? snapshot.data() : null) };
}
function profileProtected(body, corrected) {
  const result = { ...body };
  for (const field of ['identityBinding', 'identityProfileCreateTime']) delete result[field];
  if (corrected) delete result.registrationNumber;
  return identityTransitionHash(result);
}
function assertAuth(user, application, profile) {
  const email = user?.email?.trim().toLowerCase();
  if (user?.uid !== profile.id || user.disabled === true || user.emailVerified !== true || !email ||
      email !== application.get('contactEmail')?.trim().toLowerCase()) throw Error('identity-transition-auth-changed');
  const at = businessAuthCreatedAt(user);
  if (after(at, application.createTime) || after(at, profile.createTime)) throw Error('identity-transition-auth-origin');
  return { createdAt: stamp(at), contactHash: identityTransitionHash(email), verified: true, disabled: false };
}
export function businessIdentityTransitionRow(db, { profile, application, role, approval = null, authUser, kind, registrationNumber = null, protectedSnapshots = [] }) {
  const target = profile.id, p = profile.data(), a = application.data();
  if (!uid(target) || !profile.exists || !application.exists || !role.exists || application.id !== target || role.id !== target ||
      role.get('level') !== 2 || role.get('role') !== 'business' || role.get('accountStatus') === 'deleted' ||
      !['active', 'suspended'].includes(p.status) || p.status !== a.status || a.userId !== target ||
      ['identityBinding', 'identityProfileCreateTime', 'identityRevision', 'identityOperationId'].some(k => p[k] !== undefined) ||
      p.officialName !== a.submittedCompanyName?.trim()) throw Error('identity-transition-source-unproven');
  const beforeKey = businessIdentityKey(db.projectId, p.countryCode, p.registrationNumber);
  if (beforeKey !== businessIdentityKey(db.projectId, a.countryCode, a.registrationNumber)) throw Error('identity-transition-source-unproven');
  const auth = assertAuth(authUser, application, profile);
  if (kind === 'manual-approved') {
    businessIdentityAdoptionRow(db, { profile, application, role, approval, authUser });
    if (typeof registrationNumber !== 'string' || registrationNumber !== 'MVP-926A31D2') throw Error('identity-transition-synthetic-number');
  } else if (kind === 'integration-seed') {
    if (approval !== null || registrationNumber !== null || p.activationMethod !== 'reset_integration_scenario' || a.activationMethod !== p.activationMethod ||
        !after(application.createTime, profile.createTime)) throw Error('identity-transition-seed-unproven');
  } else throw Error('identity-transition-origin-kind');
  const afterProfile = { ...p, ...(registrationNumber === null ? {} : { registrationNumber }) };
  const protectedRows = protectedSnapshots.map(identityTransitionSnapshot).sort((a, b) => a.path.localeCompare(b.path));
  if (protectedRows.length > 200 || new Set(protectedRows.map(s => s.path)).size !== protectedRows.length) throw Error('identity-transition-protected-page');
  const row = { userId: target, kind, beforeKey, afterKey: businessIdentityKey(db.projectId, afterProfile.countryCode, afterProfile.registrationNumber), registrationNumber,
    profile: identityTransitionSnapshot(profile), application: identityTransitionSnapshot(application), role: identityTransitionSnapshot(role),
    approval: approval ? identityTransitionSnapshot(approval) : null, auth, protectedRows,
    protectedProfileHash: profileProtected(p, registrationNumber !== null), originalIdentityHash: businessIdentityStateHash(db.projectId, p),
    baseIdentityHash: businessIdentityStateHash(db.projectId, afterProfile) };
  return { ...row, evidenceHash: identityTransitionHash(row) };
}
const liveTargets = new Map([
  ['97f0158d26dffb0b69603e991aa54204167f5478ea27afe8eb33f069e0410bdc', 'integration-seed'],
  ['0830976482d76db0305d92a70185841b511c089e3fdc4a09f32672a5b879138f', 'manual-approved'],
]);
export function buildBusinessIdentityTransitionPlan({ projectId, sourceCommit, principal, operationKey, rows }) {
  if (![identityTransitionProject, 'shoutout-rules-test'].includes(projectId) || !/^[a-f0-9]{40}$/.test(sourceCommit ?? '') ||
      typeof principal !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(principal) || !/^op1_[1-9][0-9]{0,12}_[a-f0-9]{32}$/.test(operationKey ?? '') ||
      !Array.isArray(rows) || rows.length < 1 || rows.length > 50) throw Error('identity-transition-plan-invalid');
  for (const row of rows) {
    if (!keys(row, 'userId,kind,beforeKey,afterKey,registrationNumber,profile,application,role,approval,auth,protectedRows,protectedProfileHash,originalIdentityHash,baseIdentityHash,evidenceHash') ||
        !uid(row.userId) || !['integration-seed', 'manual-approved'].includes(row.kind) ||
        !['beforeKey', 'afterKey', 'protectedProfileHash', 'originalIdentityHash', 'baseIdentityHash', 'evidenceHash'].every(k => hex(row[k])) ||
        !keys(row.auth, 'createdAt,contactHash,verified,disabled') || !hex(row.auth.contactHash) || row.auth.verified !== true || row.auth.disabled !== false ||
        !Array.isArray(row.protectedRows) || row.protectedRows.length > 200 ||
        (row.kind === 'integration-seed' ? row.registrationNumber !== null || row.approval !== null : row.registrationNumber !== 'MVP-926A31D2' || !row.approval)) throw Error('identity-transition-row-invalid');
    time(row.auth.createdAt);
    const { evidenceHash, ...body } = row;
    if (identityTransitionHash(body) !== evidenceHash) throw Error('identity-transition-evidence-changed');
    for (const snapshot of [row.profile, row.application, row.role, row.approval, ...row.protectedRows].filter(Boolean)) {
      if (!keys(snapshot, 'path,exists,createTime,updateTime,hash') || typeof snapshot.path !== 'string' || !hex(snapshot.hash) || typeof snapshot.exists !== 'boolean') throw Error('identity-transition-snapshot-invalid');
      if (snapshot.exists) { time(snapshot.createTime); time(snapshot.updateTime); }
      else if (snapshot.createTime !== null || snapshot.updateTime !== null) throw Error('identity-transition-snapshot-invalid');
    }
    if (row.profile.path !== `businessProfiles/${row.userId}` || row.application.path !== `businessApplications/${row.userId}` || row.role.path !== `accountRoles/${row.userId}`) throw Error('identity-transition-source-path');
    if (row.protectedRows.some(s => ![...['users', 'publicProfiles', 'moderators', 'accountDeletionRequests', 'bans'].map(c => `${c}/${row.userId}`),
      `businessProfiles/${row.userId}`, `rateLimits/${row.userId}`].some(prefix => s.path === prefix || s.path.startsWith(prefix + '/')))) throw Error('identity-transition-protected-path');
    if (projectId === identityTransitionProject && liveTargets.get(createHash('sha256').update(row.userId).digest('hex')) !== row.kind) throw Error('identity-transition-live-scope');
  }
  if (new Set(rows.map(r => r.userId)).size !== rows.length || new Set(rows.map(r => r.afterKey)).size !== rows.length ||
      projectId === identityTransitionProject && (rows.length !== 2 || new Set(rows.map(r => r.kind)).size !== 2)) throw Error('identity-transition-plan-collision');
  const plan = { schemaVersion: 1, kind: 'business-identity-dev-transition', projectId, sourceCommit, principal, operationKey,
    rows: rows.map(r => JSON.parse(JSON.stringify(r))).sort((a, b) => a.userId.localeCompare(b.userId)) };
  return { ...plan, digest: identityTransitionHash(plan) };
}
async function authorize(db, plan, options) {
  const { digest, ...body } = plan ?? {}, expected = buildBusinessIdentityTransitionPlan(body);
  if (body.schemaVersion !== 1 || body.kind !== expected.kind || digest !== expected.digest || canonical(plan) !== canonical(expected) ||
      options.approvedDigest !== digest || db.projectId !== plan.projectId || typeof options.verifyAuthority !== 'function') throw Error('identity-transition-plan-changed');
  const authority = await options.verifyAuthority(plan);
  const emulator = db.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
  if ((!emulator && (db.projectId !== identityTransitionProject || process.env.FIRESTORE_EMULATOR_HOST || authority?.live !== true)) ||
      authority?.principal !== plan.principal || authority?.sourceCommit !== plan.sourceCommit || authority?.projectId !== plan.projectId) throw Error('identity-transition-authority-required');
}
async function sourceCoverage(tx, db, plan, allowBound) {
  const [profiles, roles, applications, claims] = await Promise.all([
    tx.get(db.collection('businessProfiles').orderBy('__name__').limit(51)),
    tx.get(db.collection('accountRoles').where('role', '==', 'business').limit(51)),
    tx.get(db.collection('businessApplications').where('status', 'in', ['active', 'suspended']).limit(51)),
    tx.get(db.collection('businessIdentityClaims').limit(51)),
  ]);
  if ([profiles, roles, applications, claims].some(p => p.size > 50) || profiles.size !== plan.rows.length ||
      [profiles, roles, applications].some(p => p.docs.some(s => !plan.rows.some(r => r.userId === s.id))) ||
      roles.size !== profiles.size || applications.size !== profiles.size || claims.docs.some(c => !allowBound ||
        !plan.rows.some(r => r.afterKey === c.id && r.userId === c.get('userId') && c.get('adoption.planDigest') === plan.digest))) throw Error('identity-transition-coverage-changed');
  return { profiles, claims };
}
const operationId = (plan, row) => identityTransitionHash([plan.digest, row.userId, 'adoptBusinessIdentity']);
async function protectedUnchanged(tx, db, row) {
  for (const expected of [row.application, row.role, row.approval, ...row.protectedRows].filter(Boolean)) {
    const current = await tx.get(db.doc(expected.path));
    if (canonical(identityTransitionSnapshot(current)) !== canonical(expected)) throw Error('identity-transition-protected-changed');
  }
}
export async function applyBusinessIdentityTransition(db, auth, plan, options = {}) {
  await authorize(db, plan, options);
  const controlRef = db.doc('businessIdentityControl/current'), clock = options.clock ?? (() => new Date());
  const created = await db.runTransaction(async tx => {
    const control = await tx.get(controlRef);
    if (control.exists && (control.get('schemaVersion') !== 1 || control.get('mode') !== 'building' || control.get('planDigest') !== plan.digest ||
        control.get('sourceCommit') !== plan.sourceCommit || control.get('principal') !== plan.principal)) throw Error('identity-transition-control-changed');
    await sourceCoverage(tx, db, plan, control.exists);
    if (!control.exists) {
      const now = Timestamp.fromDate(clock()); receiptRetentionFields(plan.operationKey, now);
      for (const row of plan.rows) {
        const [profile, application] = await tx.getAll(db.doc(row.profile.path), db.doc(row.application.path));
        if (canonical(identityTransitionSnapshot(profile)) !== canonical(row.profile) ||
            canonical(assertAuth(await auth.getUser(row.userId), application, profile)) !== canonical(row.auth)) throw Error('identity-transition-source-changed');
        await protectedUnchanged(tx, db, row);
      }
      tx.create(controlRef, { schemaVersion: 1, mode: 'building', planDigest: plan.digest, sourceCommit: plan.sourceCommit,
        principal: plan.principal, coverageAudited: false, createdAt: now });
      return true;
    }
    return false;
  });
  const result = { adopted: 0, replayed: 0, writes: created ? 1 : 0 };
  for (const row of plan.rows) {
    await authorize(db, plan, options);
    const id = operationId(plan, row), receiptRef = db.doc(`serverOperations/${id}`), auditRef = db.doc(`businessActivationAudits/${id}`);
    const outcome = await db.runTransaction(async tx => {
      const now = Timestamp.fromDate(clock()), user = await auth.getUser(row.userId);
      const profileRef = db.doc(row.profile.path), appRef = db.doc(row.application.path);
      const [profile, application, role, receipt, audit, claim, control, deletion, marker, legacy] = await tx.getAll(profileRef, appRef, db.doc(row.role.path), receiptRef, auditRef,
        db.doc(`businessIdentityClaims/${row.afterKey}`), controlRef, db.doc(`accountDeletionRequests/${row.userId}`), db.doc(`publicProfiles/${row.userId}`), db.doc(`moderators/${row.userId}`));
      if (!profile.exists || !application.exists || role.get('role') !== 'business' || role.get('level') !== 2 || role.get('accountStatus') === 'deleted' ||
          deletion.exists || marker.get('accountStatus') === 'deleted' || legacy.exists || control.get('mode') !== 'building' || control.get('planDigest') !== plan.digest ||
          control.get('principal') !== plan.principal || control.get('sourceCommit') !== plan.sourceCommit) throw Error('identity-transition-target-changed');
      if (canonical(assertAuth(user, application, profile)) !== canonical(row.auth)) throw Error('identity-transition-auth-changed');
      await protectedUnchanged(tx, db, row);
      const retention = receiptRetentionFields(plan.operationKey, now, receipt.data());
      const binding = { schemaVersion: 1, key: row.afterKey, applicationCreateTime: time(row.application.createTime), authCreatedAt: time(row.auth.createdAt) };
      const createdAt = receipt.exists ? receipt.get('createdAt') : now;
      const adoption = { schemaVersion: 1, projectId: db.projectId, kind: row.kind, planDigest: plan.digest, operationId: id,
        evidenceHash: row.evidenceHash, originalIdentityHash: row.originalIdentityHash, baseIdentityHash: row.baseIdentityHash,
        profileCreateTime: time(row.profile.createTime), adoptedAt: createdAt };
      const auditBody = { applicationId: row.userId, action: 'adoptBusinessIdentity', operationId: id, planDigest: plan.digest, evidenceHash: row.evidenceHash,
        technicalActor: { kind: 'google-oauth-user', principal: plan.principal }, originKind: row.kind, profileCreateTime: time(row.profile.createTime),
        applicationCreateTime: application.createTime, before: { identityHash: row.originalIdentityHash, key: row.beforeKey },
        after: { identityHash: row.baseIdentityHash, key: row.afterKey }, createdAt };
      if (receipt.exists) {
        if (receipt.get('action') !== 'adoptBusinessIdentity' || receipt.get('fingerprint') !== row.evidenceHash || receipt.get('userId') !== plan.principal ||
            receipt.get('authorId') !== row.userId || receipt.get('applicationId') !== row.userId || receipt.get('planDigest') !== plan.digest ||
            !same(profile.createTime, time(row.profile.createTime)) || profileProtected(profile.data(), row.registrationNumber !== null) !== row.protectedProfileHash ||
            !same(profile.get('identityProfileCreateTime'), profile.createTime) || !businessIdentityClaimMatches(claim.data(), profile.get('identityBinding'), row.userId) ||
            canonical(profile.get('identityBinding')) !== canonical(binding) || claim.get('adoption.planDigest') !== plan.digest || claim.get('adoption.operationId') !== id ||
            canonical(claim.get('adoption')) !== canonical(adoption) || !same(claim.get('createdAt'), createdAt) || receipt.get('result.key') !== row.afterKey ||
            businessIdentityStateHash(db.projectId, profile.data()) !== row.baseIdentityHash || canonical(audit.data()) !== canonical(auditBody) ||
            !same(audit.createTime, profile.updateTime) || !same(receipt.createTime, profile.updateTime)) throw Error('identity-transition-replay-changed');
        return 'replayed';
      }
      if (canonical(identityTransitionSnapshot(profile)) !== canonical(row.profile) || claim.exists || audit.exists) throw Error('identity-transition-source-changed');
      const approval = row.approval ? await tx.get(db.doc(row.approval.path)) : null;
      const protectedSnapshots = await Promise.all(row.protectedRows.map(s => tx.get(db.doc(s.path))));
      const fresh = businessIdentityTransitionRow(db, { profile, application, role, approval, authUser: user, kind: row.kind, registrationNumber: row.registrationNumber, protectedSnapshots });
      if (canonical(fresh) !== canonical(row)) throw Error('identity-transition-source-changed');
      tx.create(claim.ref, { schemaVersion: 2, userId: row.userId, applicationCreateTime: binding.applicationCreateTime,
        authCreatedAt: binding.authCreatedAt, createdAt: now, adoption });
      tx.update(profile.ref, { identityBinding: binding, identityProfileCreateTime: profile.createTime,
        ...(row.registrationNumber === null ? {} : { registrationNumber: row.registrationNumber }) });
      tx.create(auditRef, auditBody);
      tx.create(receiptRef, { ...retention, action: 'adoptBusinessIdentity', userId: plan.principal, authorId: row.userId, applicationId: row.userId,
        fingerprint: row.evidenceHash, planDigest: plan.digest, result: { key: row.afterKey }, createdAt: now });
      return 'adopted';
    });
    result[outcome]++; if (outcome === 'adopted') result.writes += 4;
    await options.afterRow?.({ userId: row.userId, outcome });
  }
  return result;
}
export async function auditBusinessIdentityTransition(db, auth, plan, options = {}) {
  await authorize(db, plan, options);
  const now = Timestamp.fromDate((options.clock ?? (() => new Date()))());
  return db.runTransaction(async tx => {
    const controlRef = db.doc('businessIdentityControl/current'), control = await tx.get(controlRef);
    if (!['building', 'active', 'rollback'].includes(control.get('mode')) || control.get('planDigest') !== plan.digest ||
        control.get('sourceCommit') !== plan.sourceCommit || control.get('principal') !== plan.principal) throw Error('identity-transition-control-changed');
    const { profiles, claims } = await sourceCoverage(tx, db, plan, true), checked = [];
    if (profiles.size !== claims.size) throw Error('identity-transition-coverage-incomplete');
    for (const profile of profiles.docs) {
      const row = plan.rows.find(r => r.userId === profile.id), user = await auth.getUser(profile.id);
      const [application, role, deletion, marker, legacy] = await tx.getAll(db.doc(row.application.path), db.doc(row.role.path),
        db.doc(`accountDeletionRequests/${row.userId}`), db.doc(`publicProfiles/${row.userId}`), db.doc(`moderators/${row.userId}`));
      if (role.get('role') !== 'business' || role.get('level') !== 2 || role.get('accountStatus') === 'deleted' || deletion.exists ||
          marker.get('accountStatus') === 'deleted' || legacy.exists || !['active', 'suspended'].includes(profile.get('status')) ||
          application.get('status') !== profile.get('status') || canonical(assertAuth(user, application, profile)) !== canonical(row.auth)) throw Error('identity-transition-coverage-ineligible');
      const proof = await prepareBusinessIdentity(tx, db, { application, profile, authUser: user, now, decision: 'reactivate' });
      if (!same(profile.createTime, time(row.profile.createTime)) || proof.claim.get('adoption.planDigest') !== plan.digest ||
          proof.claim.get('adoption.evidenceHash') !== row.evidenceHash || !same(profile.get('identityProfileCreateTime'), profile.createTime)) throw Error('identity-transition-coverage-unproven');
      checked.push([profile.id, stamp(profile.updateTime), identityTransitionSnapshot(proof.claim).hash]);
    }
    const result = { profiles: profiles.size, claims: claims.size, coverageDigest: identityTransitionHash(checked), planDigest: plan.digest };
    if (options.activate === true) {
      if (control.get('mode') !== 'building' && control.get('coverageAudited') !== true) throw Error('identity-transition-activation-unproven');
      if (control.get('mode') !== 'active' || control.get('coverageDigest') !== result.coverageDigest)
        tx.update(controlRef, { mode: 'active', coverageAudited: true, coverageDigest: result.coverageDigest, coverageCheckedAt: now, updatedAt: now });
    }
    return result;
  });
}
