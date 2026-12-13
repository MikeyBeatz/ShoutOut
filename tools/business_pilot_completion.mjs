// One approved legacy fixture repair. Never deletes Auth, content or archive data.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { identityTransitionHash as hash, identityTransitionSnapshot as snapshot } from '../functions/business_identity_transition.js';
import { businessIdentityKey, businessIdentityClaimMatches } from '../functions/business_identity.js';
import { inspectTransitionRelease, assertTransitionRelease } from './feed_generation_transition.mjs';
import { openIdentityOperator } from './business_identity_operator.mjs';
const { FieldValue } = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/firestore');

export const completionProject = 'shoutout-dev-46c81';
export const completionUid = 'mvp_modbiz_f794f930926a31d2';
export const completionNickname = 'MVP_Business_926a31d2';
const lower = completionNickname.toLowerCase(), reservationPath = `nicknames/${lower}`;
const userPath = `users/${completionUid}`, publicPath = `publicProfiles/${completionUid}`;
const threadId = '99bd5d1915148c82993c3c1eca32ba6a497523ab923762750c5db0c6e9c7304d';
const originalDigest = '84f4aac021b69a9d858d668ccfe0dd4dece2b6c990092edafcb157ae23de5335';
const baselineDigest = '0f9d06a94d8be8b726a15a10eaee2bb50ae665de0efc75bc0af036ddcc04cfa5';
const fail = why => { throw Error('business-completion-' + why); };
const equal = (a, b) => hash(a) === hash(b);
const sorted = rows => [...rows].sort((a, b) => a.path.localeCompare(b.path));
const mutablePaths = [userPath, publicPath, reservationPath];
const hex = (v, n = 64) => typeof v === 'string' && new RegExp(`^[a-f0-9]{${n}}$`).test(v);
const strip = (data, fields) => Object.fromEntries(Object.entries(data).filter(([k]) => !fields.includes(k)));
function target(db) {
  if (db.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080') return;
  if (db.projectId !== completionProject || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) fail('target');
}
function authEvidence(user) {
  if (user?.uid !== completionUid || !user.emailVerified || user.disabled !== false ||
      !Number.isSafeInteger(Date.parse(user.metadata?.creationTime)) || typeof user.email !== 'string') fail('auth-origin');
  return { uid: user.uid, contactHash: hash(user.email.trim().toLowerCase()), createdAt: Date.parse(user.metadata.creationTime), verified: true, disabled: false };
}
const fixedPaths = project => [...mutablePaths,
  ...['businessApplications', 'businessProfiles', 'accountRoles', 'accountDeletionRequests', 'bans', 'contentRestrictions', 'rateLimits', 'archiveIdentityCurrent'].map(c => `${c}/${completionUid}`),
  'businessIdentityControl/current', `businessIdentityClaims/${businessIdentityKey(project, 'CZ', 'MVP-926A31D2')}`, `contentLifecycleThreads/${threadId}`, `shouts/${threadId}`];

// Transactional query results are hashed only; content/contact values never enter the plan.
async function observe(reader, db) {
  const refs = fixedPaths(db.projectId).map(p => db.doc(p)), docs = await reader.getAll(...refs);
  const queries = {
    branches: db.collection(`businessProfiles/${completionUid}/locations`).limit(51),
    rates: db.collection(`rateLimits/${completionUid}/actions`).limit(51),
    audits: db.collection('businessActivationAudits').where('applicationId', '==', completionUid).limit(51),
    receipts: db.collection('serverOperations').where('applicationId', '==', completionUid).limit(51),
    archives: db.collection('contentLifecycleArchive').where('subjectUserIds', 'array-contains', completionUid).limit(51),
    identities: db.collection('archiveIdentityAccounts').where('userId', '==', completionUid).limit(51),
    shouts: db.collection('shouts').where('authorId', '==', completionUid).limit(1),
    nicknames: db.collection('nicknames').where('uid', '==', completionUid).limit(2),
  };
  const groups = {};
  for (const [name, query] of Object.entries(queries)) {
    const page = await reader.get(query);
    if (page.size > 50 || name === 'shouts' && !page.empty || name === 'nicknames' && page.size > 1) fail('coverage');
    groups[name] = sorted(page.docs.map(snapshot));
    if (name === 'branches' && page.size) docs.push(...await reader.getAll(...page.docs.map(d => d.ref.collection('entitlements').doc('premium'))));
    if (name === 'archives' && page.size) docs.push(...await reader.getAll(...page.docs.map(d => db.doc(d.get('sourcePath')))));
  }
  return { docs, groups, rows: sorted([...new Map(docs.map(s => [s.ref.path, snapshot(s)])).values()]) };
}
function sourceState(observed) {
  const doc = path => observed.docs.find(s => s.ref.path === path);
  const user = doc(userPath), pub = doc(publicPath), reservation = doc(reservationPath);
  if (!user?.exists || !pub?.exists || doc(`accountDeletionRequests/${completionUid}`).exists || doc(`bans/${completionUid}`).exists ||
      doc(`contentRestrictions/${completionUid}`).exists || doc(`shouts/${threadId}`).exists) fail('account-unavailable');
  const profile = doc(`businessProfiles/${completionUid}`), application = doc(`businessApplications/${completionUid}`), role = doc(`accountRoles/${completionUid}`);
  if (profile.get('status') !== 'active' || profile.get('identityRevision') !== 2 || profile.get('officialName') !== 'MVP Business 926a31d2' ||
      profile.get('registrationNumber') !== 'MVP-926A31D2' || profile.get('countryCode') !== 'CZ' || application.get('status') !== 'active' ||
      role.get('level') !== 2 || role.get('role') !== 'business' || role.get('accountStatus') === 'deleted') fail('business-origin');
  const control = doc('businessIdentityControl/current');
  if (control.get('mode') !== 'active' || control.get('coverageAudited') !== true) fail('identity-control');
  const claim = observed.docs.find(s => s.ref.path.startsWith('businessIdentityClaims/'));
  if (!claim?.exists || claim.get('schemaVersion') !== 2 || !businessIdentityClaimMatches(claim.data(), profile.get('identityBinding'), completionUid)) fail('identity-claim');
  if (observed.groups.branches.length !== 1 || observed.groups.archives.length !== 3 || observed.groups.identities.length !== 0 ||
      observed.docs.some(s => s.exists && s.ref.path.startsWith(`shouts/${threadId}/`))) fail('fixture-coverage');
  const thread = doc(`contentLifecycleThreads/${threadId}`);
  if (!thread.exists || typeof thread.get('sourceDrainedAt')?.toMillis !== 'function') fail('archive-thread');
  return { user, pub, reservation };
}
function checkPlan(plan, approvedDigest) {
  const { digest, ...body } = plan ?? {};
  if (digest !== approvedDigest || digest !== hash(body) || body.schemaVersion !== 1 || body.kind !== 'old-business-pilot-nickname-repair' ||
      body.uid !== completionUid || ![completionProject, 'shoutout-rules-test'].includes(body.projectId) || !hex(body.sourceCommit, 40) ||
      !hex(body.userProtectedHash) || !hex(body.publicProtectedHash) || !Number.isSafeInteger(body.issuedAt) ||
      typeof body.principal !== 'string' || !body.principal.includes('@') || !Array.isArray(body.before?.rows) || !body.before.rows.length ||
      !equal(body.before.rows.filter(r => mutablePaths.includes(r.path)).map(r => r.path).sort(), [...mutablePaths].sort())) fail('plan');
  return plan;
}
export async function planBusinessPilotRepair(db, auth, baseline, { sourceCommit, principal, clock = () => new Date() }) {
  target(db);
  if (baseline?.uid !== completionUid || baseline.projectId !== db.projectId || baseline.digest !== hash(strip(baseline, ['digest'])) ||
      !Array.isArray(baseline.roots) || !hex(sourceCommit, 40) || !principal?.includes('@')) fail('baseline');
  const authState = authEvidence(await auth.getUser(completionUid));
  if (authState.createdAt !== Date.parse(baseline.auth?.createdAt) || baseline.auth?.emailMatchesOriginal !== true) fail('auth-origin');
  return db.runTransaction(async tx => {
    const observed = await observe(tx, db), { user, pub, reservation } = sourceState(observed);
    if (reservation.exists || observed.groups.nicknames.length || user.get('nickname') !== 'MVP Business 926a31d2' ||
        pub.get('nickname') !== user.get('nickname') || user.get('nicknameLower') !== undefined ||
        baseline.roots.some(r => !equal(observed.rows.find(v => v.path === r.path), r)) ||
        !equal(observed.rows.find(r => r.path === baseline.claim?.path), baseline.claim)) fail('baseline-changed');
    const issuedAt = clock().getTime();
    if (!Number.isSafeInteger(issuedAt)) fail('clock');
    const body = { schemaVersion: 1, kind: 'old-business-pilot-nickname-repair', projectId: db.projectId, uid: completionUid,
      sourceCommit, principal, issuedAt, baselineDigest: baseline.digest, auth: authState,
      before: { rows: observed.rows, groups: observed.groups },
      userProtectedHash: hash(strip(user.data(), ['nickname', 'nicknameLower'])), publicProtectedHash: hash(strip(pub.data(), ['nickname'])) };
    return { ...body, digest: hash(body) };
  });
}
export async function repairBusinessPilotNickname(db, auth, plan, { approvedDigest, verifyAuthority, clock = () => new Date() } = {}) {
  target(db); checkPlan(plan, approvedDigest);
  if (db.projectId !== plan.projectId || typeof verifyAuthority !== 'function') fail('authority');
  const authority = await verifyAuthority();
  if (authority?.projectId !== plan.projectId || authority.sourceCommit !== plan.sourceCommit || authority.principal !== plan.principal ||
      db.projectId === completionProject && authority.live !== true) fail('authority');
  if (!equal(authEvidence(await auth.getUser(completionUid)), plan.auth)) fail('auth-changed');
  const result = await db.runTransaction(async tx => {
    const observed = await observe(tx, db), { user, pub, reservation } = sourceState(observed);
    const protectedRows = rows => rows.filter(r => !mutablePaths.includes(r.path));
    const protectedGroups = groups => strip(groups, ['nicknames']);
    if (!equal(protectedRows(observed.rows), protectedRows(plan.before.rows)) || !equal(protectedGroups(observed.groups), protectedGroups(plan.before.groups))) fail('protected-changed');
    if (reservation.exists) {
      const data = reservation.data();
      if (user.get('nickname') !== completionNickname || user.get('nicknameLower') !== lower || pub.get('nickname') !== completionNickname ||
          !equal(strip(data, ['createdAt']), { uid: completionUid, nickname: completionNickname, nicknameLower: lower }) ||
          typeof data.createdAt?.toMillis !== 'function' || data.createdAt.toMillis() < plan.issuedAt - 1000 ||
          data.createdAt.toMillis() > reservation.createTime.toMillis() || !reservation.createTime?.isEqual(reservation.updateTime) ||
          !user.updateTime.isEqual(reservation.createTime) || !pub.updateTime.isEqual(reservation.createTime) ||
          !equal([snapshot(user).createTime, snapshot(pub).createTime], [plan.before.rows.find(r => r.path === userPath).createTime, plan.before.rows.find(r => r.path === publicPath).createTime]) ||
          reservation.createTime.toMillis() < plan.issuedAt - 1000 ||
          hash(strip(user.data(), ['nickname', 'nicknameLower'])) !== plan.userProtectedHash || hash(strip(pub.data(), ['nickname'])) !== plan.publicProtectedHash ||
          !equal(observed.groups.nicknames, [snapshot(reservation)])) fail('replay-changed');
      return { changed: false, writes: 0, nickname: completionNickname, reservationCreateTime: snapshot(reservation).createTime };
    }
    if (!equal(observed.rows, plan.before.rows) || !equal(observed.groups, plan.before.groups)) fail('source-changed');
    const age = clock().getTime() - plan.issuedAt;
    if (!Number.isSafeInteger(age) || age < -1000 || age > 30 * 60000) fail('plan-expired');
    tx.update(user.ref, { nickname: completionNickname, nicknameLower: lower });
    tx.update(pub.ref, { nickname: completionNickname });
    tx.create(reservation.ref, { uid: completionUid, nickname: completionNickname, nicknameLower: lower, createdAt: FieldValue.serverTimestamp() });
    return { changed: true, writes: 3, nickname: completionNickname };
  });
  if (!equal(authEvidence(await auth.getUser(completionUid)), plan.auth)) fail('auth-changed-after-commit-inspect');
  return result;
}

const root = resolve(import.meta.dirname, '..');
const local = value => {
  const path = resolve(root, value ?? ''), rel = relative(root, path).replaceAll('\\', '/');
  if (isAbsolute(rel) || !rel.startsWith('build/') || rel.split('/').includes('..')) fail('build-path');
  return path;
};
function exactRelease(proof) {
  assertTransitionRelease(completionProject, proof);
  if (!proof.ci.jobs.some(j => j.conclusion === 'success' && j.steps?.some(s => s.name === 'Test prepared Business review' && s.conclusion === 'success'))) fail('business-ci-required');
}
export async function businessCompletionMain(argv, { inspectRelease = inspectTransitionRelease, openOperator = openIdentityOperator } = {}) {
  delete process.env.DEBUG;
  const [action, ...args] = argv, o = {};
  if (!['plan', 'apply'].includes(action) || args.length % 2) fail('arguments');
  for (let i = 0; i < args.length; i += 2) {
    if (!['--project', '--confirm-project', '--ci-run', '--baseline', '--plan', '--approved-digest', '--output'].includes(args[i]) ||
        !args[i + 1] || args[i + 1].startsWith('--') || Object.hasOwn(o, args[i])) fail('arguments');
    o[args[i]] = args[i + 1];
  }
  if (o['--project'] !== completionProject || o['--confirm-project'] !== completionProject || !/^\d+$/.test(o['--ci-run'] ?? '') || !o['--output']) fail('explicit-target');
  const output = local(o['--output']); if (existsSync(output)) fail('output-exists');
  const release = inspectRelease(o); exactRelease(release);
  const baseline = JSON.parse(readFileSync(local(o['--baseline']), 'utf8'));
  const original = JSON.parse(readFileSync(resolve(root, 'docs/local/moderation-business-pilot-2026-11-24.json'), 'utf8')).plan;
  if (baseline.digest !== baselineDigest || hash(strip(baseline, ['digest'])) !== baselineDigest || original.digest !== originalDigest ||
      original.digest !== hash(strip(original, ['digest'])) || original.uid !== completionUid) fail('approved-fixture');
  const port = await openOperator();
  try {
    const actualAuth = await port.auth.getUser(completionUid);
    if (actualAuth.email?.trim().toLowerCase() !== original.email?.trim().toLowerCase()) fail('original-contact');
    const verifyAuthority = async () => {
      const current = inspectRelease(o); exactRelease(current);
      if (current.commit !== release.commit) fail('source-commit');
      return { ...await port.verify(), sourceCommit: current.commit };
    };
    let value;
    if (action === 'plan') value = await planBusinessPilotRepair(port.db, port.auth, baseline, { sourceCommit: release.commit, principal: port.principal, clock: port.clock });
    else {
      const plan = JSON.parse(readFileSync(local(o['--plan']), 'utf8'));
      if (plan.baselineDigest !== baselineDigest || plan.sourceCommit !== release.commit) fail('source-plan');
      const options = { approvedDigest: o['--approved-digest'], verifyAuthority, clock: port.clock };
      const result = await repairBusinessPilotNickname(port.db, port.auth, plan, options);
      const verified = await repairBusinessPilotNickname(port.db, port.auth, plan, options);
      if (verified.changed || verified.writes !== 0) fail('postcondition');
      value = { kind: 'old-business-pilot-repair-result', projectId: completionProject, uid: completionUid, sourceCommit: release.commit, planDigest: plan.digest,
        result, verification: verified, authWrites: 0 };
    }
    mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
    return { action, projectId: completionProject, uid: completionUid, digest: value.digest ?? hash(value), result: value.result, authWrites: 0 };
  } finally { await port.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) businessCompletionMain(process.argv.slice(2))
  .then(v => console.log(JSON.stringify(v))).catch(e => { console.error(JSON.stringify({ error: /^(business-completion-|feed-transition-|identity-operator-)/.test(e.message ?? '') ? e.message : 'business-completion-command-failed',
    note: 'Inspect the existing proof and live transaction before retrying. No Auth or archive deletion is performed.' })); process.exitCode = 1; });
