// Read-only DEV inventory, invoked only after exact full CI. Never writes Firebase/Auth.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { businessIdentityAdoptionRow } from '../functions/business_identity_adoption.js';
import { businessIdentityKey, prepareBusinessIdentity } from '../functions/business_identity.js';
const target = 'shoutout-dev-46c81';
const root = resolve(import.meta.dirname, '..'), require = createRequire(resolve(root, 'functions/package.json'));
export function assertBusinessInventoryCi(proof, source) {
  if (!/^[a-f0-9]{40}$/.test(source ?? '') || proof?.headSha !== source || proof.status !== 'completed' || proof.conclusion !== 'success' ||
      !Array.isArray(proof.jobs) || !proof.jobs.length || proof.jobs.some(j => j.conclusion !== 'success')) throw Error('business-identity-full-ci-required');
  const steps = proof.jobs.flatMap(j => j.steps ?? []);
  for (const name of ['Analyze', 'Test', 'Test prepared Business review', 'Test final account retention cleanup', 'Build web']) {
    if (!steps.some(s => s.name === name && s.conclusion === 'success')) throw Error('business-identity-full-ci-required');
  }
}
const time = t => t ? [t.seconds, t.nanoseconds] : null;
export async function collectBusinessIdentityInventory(db, auth, { source, clock = () => new Date() } = {}) {
  if (db.projectId !== target || process.env.FIRESTORE_EMULATOR_HOST || !/^[a-f0-9]{40}$/.test(source ?? '')) throw Error('business-identity-inventory-dev-only');
  const page = await db.collection('businessProfiles').orderBy('__name__').limit(51).get();
  if (page.size > 50) throw Error('business-identity-inventory-page-review-required');
  const [businessRoles, activeApplications, claims] = await Promise.all([
    db.collection('accountRoles').where('role', '==', 'business').limit(51).get(),
    db.collection('businessApplications').where('status', 'in', ['active', 'suspended']).limit(51).get(),
    db.collection('businessIdentityClaims').limit(51).get(),
  ]);
  if ([businessRoles, activeApplications, claims].some(p => p.size > 50)) throw Error('business-identity-inventory-page-review-required');
  const control = await db.doc('businessIdentityControl/current').get(), profiles = [];
  for (const profile of page.docs) {
    const uid = profile.id;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw Error('business-identity-inventory-uid-invalid');
    const [application, role, deletion, marker, legacy, audits] = await Promise.all([
      db.doc(`businessApplications/${uid}`).get(), db.doc(`accountRoles/${uid}`).get(), db.doc(`accountDeletionRequests/${uid}`).get(),
      db.doc(`publicProfiles/${uid}`).get(), db.doc(`moderators/${uid}`).get(),
      db.collection('businessActivationAudits').where('applicationId', '==', uid).limit(51).get(),
    ]);
    let user = null, authState = 'available';
    try { user = await auth.getUser(uid); }
    catch (error) { if (error?.code === 'auth/user-not-found') authState = 'missing'; else throw Error('business-identity-inventory-auth-unavailable'); }
    const approvals = audits.docs.filter(a => ['approve', 'activate'].includes(a.get('action')) && a.createTime.isEqual(profile.createTime));
    const pendingDeletion = deletion.exists || marker.get('accountStatus') === 'deleted' || role.get('accountStatus') === 'deleted';
    const roleValid = role.get('level') === 2 && role.get('role') === 'business' && !legacy.exists;
    const statusMatch = ['active', 'suspended'].includes(profile.get('status')) && profile.get('status') === application.get('status');
    let eligible = false, reason = 'origin-unproven', planned = null, key = null;
    try { key = businessIdentityKey(target, profile.get('countryCode'), profile.get('registrationNumber')); } catch { /* No raw identifier is reported. */ }
    if (pendingDeletion) reason = 'account-retention';
    else if (!roleValid || !statusMatch) reason = 'account-state';
    else if (!user || user.disabled === true || user.emailVerified !== true) reason = 'auth-unavailable';
    else if (audits.size > 50) reason = 'approval-page-review';
    else if (profile.get('identityBinding') !== undefined) {
      try {
        if (user.email?.trim().toLowerCase() !== application.get('contactEmail')?.trim().toLowerCase() || !profile.get('identityProfileCreateTime')?.isEqual(profile.createTime)) throw Error('origin');
        await prepareBusinessIdentity({ get: ref => ref.get() }, db, { application, profile, authUser: user, now: require('firebase-admin/firestore').Timestamp.fromDate(clock()), decision: 'reactivate' });
        eligible = true; reason = 'already-bound';
      } catch { reason = 'binding-unproven'; }
    } else if (approvals.length !== 1) reason = 'approval-origin-unproven';
    else {
      try { planned = businessIdentityAdoptionRow(db, { profile, application, role, approval: approvals[0], authUser: user }); eligible = true; reason = 'adoption-candidate'; }
      catch { reason = 'origin-unproven'; }
    }
    profiles.push({ userId: uid, status: ['active', 'suspended'].includes(profile.get('status')) ? profile.get('status') : 'other',
      profileCreateTime: time(profile.createTime), profileUpdateTime: time(profile.updateTime), applicationCreateTime: time(application.createTime),
      hasBinding: profile.get('identityBinding') !== undefined, identityRevision: Number.isSafeInteger(profile.get('identityRevision') ?? 0) ? profile.get('identityRevision') ?? 0 : null,
      key, authState, emailVerified: user?.emailVerified === true, disabled: user?.disabled === true, pendingDeletion, roleValid, statusMatch,
      approvalMatches: approvals.length, eligible, reason, adoptionRow: planned });
  }
  const collisions = [];
  for (const p of profiles) if (p.key && profiles.some(q => q !== p && q.key === p.key)) { p.eligible = false; p.reason = 'identity-collision'; if (!collisions.includes(p.key)) collisions.push(p.key); }
  return { schemaVersion: 1, projectId: target, source, checkedAt: clock().toISOString(), readOnly: true, cloudWrites: 0, authWrites: 0,
    consistency: 'observational-revalidate-under-paused-writers', profileCount: profiles.length, profiles, collisions,
    claimCount: claims.size,
    rolesWithoutProfile: businessRoles.docs.filter(r => !profiles.some(p => p.userId === r.id)).map(r => r.id),
    applicationsWithoutProfile: activeApplications.docs.filter(a => !profiles.some(p => p.userId === a.id)).map(a => a.id),
    unmatchedClaims: claims.docs.filter(c => !profiles.some(p => p.userId === c.get('userId') && p.key === c.id && p.hasBinding)).map(c => c.id),
    controlPresent: control.exists, controlMode: ['building', 'active', 'rollback', 'off'].includes(control.get('mode')) ? control.get('mode') : control.exists ? 'unknown' : null };
}
async function readOnlyAuth() {
  const { initializeApp, cert, deleteApp } = require('firebase-admin/app');
  let credential;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const account = JSON.parse(readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
    if (account.project_id !== target) throw Error('business-identity-credential-project-mismatch'); credential = cert(account);
  } else {
    const toolRequire = createRequire(resolve(root, 'tools/package.json')), cliAuth = toolRequire('firebase-tools/lib/auth.js');
    const account = cliAuth.getGlobalDefaultAccount();
    if (!account?.tokens?.refresh_token) throw Error('existing-cli-authentication-required');
    credential = { async getAccessToken() { const token = await cliAuth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform']);
      return { access_token: token.access_token, expires_in: 3500 }; } };
  }
  const app = initializeApp({ projectId: target, credential }, 'identity-inventory-' + randomUUID()), auth = require('firebase-admin/auth').getAuth(app);
  return { getUser: uid => auth.getUser(uid), close: () => deleteApp(app) };
}
async function main() {
  const args = process.argv.slice(2), source = args.find(a => a.startsWith('--source='))?.slice(9), run = args.find(a => a.startsWith('--ci-run='))?.slice(9);
  if (args.length !== 2 || !/^[a-f0-9]{40}$/.test(source ?? '') || !/^\d+$/.test(run ?? '') || process.env.FIRESTORE_EMULATOR_HOST) throw Error('business-identity-inventory-arguments-invalid');
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  if (git('rev-parse', 'HEAD') !== source || git('status', '--porcelain')) throw Error('business-identity-inventory-clean-source-required');
  const proof = JSON.parse(execFileSync(process.env.SHOUTOUT_GH_BIN ?? 'gh', ['run', 'view', run, '--repo', 'MikeyBeatz/ShoutOut', '--json', 'headSha,status,conclusion,jobs'], { cwd: root, encoding: 'utf8' }));
  assertBusinessInventoryCi(proof, source);
  const db = await feedAdminDatabase(target), auth = await readOnlyAuth();
  try {
    const result = await collectBusinessIdentityInventory(db, auth, { source });
    const directory = resolve(root, 'build/business-identity-corrections'); mkdirSync(directory, { recursive: true });
    const output = resolve(directory, `inventory-${Date.now()}-${source.slice(0, 7)}.json`); writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ projectId: target, source, readOnly: true, cloudWrites: 0, authWrites: 0, profiles: result.profileCount,
      candidates: result.profiles.filter(p => p.reason === 'adoption-candidate').length, blocked: result.profiles.filter(p => !p.eligible).length, output }));
  } finally { await auth.close(); await db.terminate(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error('BUSINESS_IDENTITY_INVENTORY_FAILED: no Firebase/Auth writes were attempted. Inspect the local prerequisites.'); process.exitCode = 1; });
}
