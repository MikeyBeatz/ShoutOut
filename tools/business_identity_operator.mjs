// Existing CLI OAuth only. No private key, Auth mutation or IAM modification.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { identityTransitionProject as project, businessIdentityTransitionRow, buildBusinessIdentityTransitionPlan } from '../functions/business_identity_transition.js';
export const identityOperatorPermissions = Object.freeze(['datastore.entities.get', 'datastore.entities.list', 'datastore.entities.create', 'datastore.entities.update', 'firebaseauth.users.get']);
// Subset of the pinned Firebase CLI's existing login scopes (auth.js SCOPES).
// Cloud scope alone omits the verified operator identity from token introspection.
export const identityOperatorScopes = Object.freeze(['https://www.googleapis.com/auth/cloud-platform', 'email', 'openid']);
// Firebase CLI sorts its argument in place when checking cached token scopes.
// Give each invocation its own mutable copy; keep our scope policy immutable.
export const identityOperatorAccessToken = (login, refreshToken) => login.getAccessToken(refreshToken, [...identityOperatorScopes]);
export function assertIdentityOperatorEvidence(info, granted) {
  if (typeof info?.email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(info.email) ||
      ![true, 'true'].includes(info.email_verified) || !Array.isArray(info.scopes) || !info.scopes.includes('https://www.googleapis.com/auth/cloud-platform') ||
      !Array.isArray(granted) || identityOperatorPermissions.some(p => !granted.includes(p))) throw Error('identity-operator-authority-unproven');
  return info.email.trim().toLowerCase();
}
export async function openIdentityOperator() {
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_SERVICE_ACCOUNT_PATH) throw Error('identity-operator-existing-cli-only');
  const sdk = createRequire(new URL('../functions/package.json', import.meta.url)), cli = createRequire(new URL('./package.json', import.meta.url));
  const login = cli('firebase-tools/lib/auth.js'), account = login.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token) throw Error('identity-operator-existing-login-required');
  const token = () => identityOperatorAccessToken(login, account.tokens.refresh_token);
  const { OAuth2Client } = sdk('google-auth-library'), oauth = new OAuth2Client();
  let serverPoint = null, monotonicPoint = null;
  const verify = async () => {
    let info; const access = await token();
    try { info = await oauth.getTokenInfo(access.access_token); } catch { throw Error('identity-operator-google-principal-unavailable'); }
    const response = await fetch(`https://cloudresourcemanager.googleapis.com/v1/projects/${project}:testIamPermissions`, {
      method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${access.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissions: identityOperatorPermissions }), signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error(`identity-operator-iam-http-${response.status}`);
    const principal = assertIdentityOperatorEvidence(info, (await response.json()).permissions);
    const at = Date.parse(response.headers.get('date') ?? '');
    if (!Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 60000) throw Error('identity-operator-server-clock-unavailable');
    const point = performance.now();
    serverPoint = Math.max(at, serverPoint === null ? at : serverPoint + Math.max(0, point - monotonicPoint)); monotonicPoint = point;
    return { projectId: project, principal, live: true };
  };
  const authority = await verify();
  const { initializeApp, deleteApp } = sdk('firebase-admin/app'), { getAuth } = sdk('firebase-admin/auth'), { Firestore } = sdk('firebase-admin/firestore');
  const first = await token(), client = new OAuth2Client(); client.setCredentials({ access_token: first.access_token, expiry_date: Date.now() + 3500000 });
  const db = new Firestore({ projectId: project, authClient: client });
  const app = initializeApp({ projectId: project, credential: { async getAccessToken() { const value = await token(); return { access_token: value.access_token, expires_in: 3500 }; } } }, `identity-operator-${Date.now()}`);
  const auth = getAuth(app);
  const call = async (method, resource) => {
    const url = new URL(resource), allowed = ['cloudfunctions.googleapis.com', 'cloudscheduler.googleapis.com', 'firebasehosting.googleapis.com',
      'firebaserules.googleapis.com', 'run.googleapis.com', 'storage.googleapis.com', 'firestore.googleapis.com'];
    const selectedProject = url.pathname.includes(`/projects/${project}/`) || url.pathname.includes('/projects/696035472864/') || url.pathname.includes(`/sites/${project}/`);
    const sourceBucket = url.hostname === 'storage.googleapis.com' && /^\/storage\/v1\/b\/gcf-v2-sources-696035472864-europe-west3\/o\//.test(url.pathname);
    if (method !== 'GET' || url.protocol !== 'https:' || url.username || url.password || url.hash || !allowed.includes(url.hostname) || !selectedProject && !sourceBucket) throw Error('identity-operator-read-request-rejected');
    const value = await token(), response = await fetch(url, { method: 'GET', redirect: 'error', headers: { Authorization: `Bearer ${value.access_token}` }, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw Error(`identity-operator-cloud-http-${response.status}`);
    return sourceBucket && url.searchParams.get('alt') === 'media' ? Buffer.from(await response.arrayBuffer()) : response.json();
  };
  return { db, auth: { getUser: uid => auth.getUser(uid) }, call, principal: authority.principal, verify,
    clock: () => new Date(serverPoint + Math.max(0, performance.now() - monotonicPoint)),
    close: async () => { await db.terminate(); await deleteApp(app); } };
}
export async function collectIdentityTransitionPlan(db, auth, { sourceCommit, principal, clock = () => new Date(), operationKey = null } = {}) {
  if (db.projectId !== project || process.env.FIRESTORE_EMULATOR_HOST) throw Error('identity-operator-live-plan-required');
  const profiles = await db.collection('businessProfiles').orderBy('__name__').limit(51).get();
  if (profiles.size > 50) throw Error('identity-operator-source-page');
  const rows = [];
  for (const profile of profiles.docs) {
    const user = profile.id;
    const [application, role, deletion, marker, legacy, ban, entitlement, rateRoot] = await db.getAll(db.doc(`businessApplications/${user}`), db.doc(`accountRoles/${user}`),
      db.doc(`accountDeletionRequests/${user}`), db.doc(`publicProfiles/${user}`), db.doc(`moderators/${user}`), db.doc(`bans/${user}`),
      profile.ref.collection('entitlements').doc('premium'), db.doc(`rateLimits/${user}`));
    if (deletion.exists || marker.get('accountStatus') === 'deleted' || legacy.exists) throw Error('identity-operator-account-unavailable');
    const [branches, rates, audits] = await Promise.all([profile.ref.collection('locations').limit(51).get(), db.collection(`rateLimits/${user}/actions`).limit(51).get(),
      db.collection('businessActivationAudits').where('applicationId', '==', user).limit(51).get()]);
    if ([branches, rates, audits].some(p => p.size > 50)) throw Error('identity-operator-source-page');
    const approvals = audits.docs.filter(a => ['approve', 'activate'].includes(a.get('action')) && a.createTime.isEqual(profile.createTime));
    const kind = profile.get('activationMethod') === 'reset_integration_scenario' ? 'integration-seed' : 'manual-approved';
    if (kind === 'integration-seed' ? approvals.length !== 0 : approvals.length !== 1) throw Error('identity-operator-approval-origin');
    const branchEntitlements = branches.size ? await db.getAll(...branches.docs.map(b => b.ref.collection('entitlements').doc('premium'))) : [];
    rows.push(businessIdentityTransitionRow(db, { profile, application, role, approval: approvals[0] ?? null, authUser: await auth.getUser(user), kind,
      registrationNumber: kind === 'manual-approved' ? 'MVP-926A31D2' : null,
      protectedSnapshots: [deletion, marker, legacy, ban, entitlement, rateRoot, ...branches.docs, ...rates.docs, ...branchEntitlements] }));
  }
  const issued = Math.floor(clock().getTime() / 1000);
  return buildBusinessIdentityTransitionPlan({ projectId: project, sourceCommit, principal, operationKey: operationKey ?? `op1_${issued}_${randomBytes(16).toString('hex')}`, rows });
}
