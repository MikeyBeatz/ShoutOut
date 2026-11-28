// Narrow DEV read repair. No Function, Rules, control, receipt or Auth writes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { collectModerationCloudSnapshot, moderationCloudTransport } from './moderation_queue_cloud.mjs';
import { businessLogoProject as project, assertBusinessLogoRelease, logoHash } from './business_logo_dev_release.mjs';
import { openBusinessLogoPilotStorage, verifyBusinessLogoPilotImage } from './business_logo_pilot.mjs';
const root = resolve(import.meta.dirname, '..');
export const logoServerSource = '978bd726a1baba356c7df04406a77fee1e44ba78';
export const logoServerPlan = '3deccf867566dab3e95237c70a246b8838507883b6a01467f7ce106fdf00178d';
export const logoServerProof = 'd2fdafdebf40e8ff4b90fb1abce72e3081d2defb17a066bc5673457df27e83d4';
export const logoReadCors = [{ origin: [`https://${project}.web.app`, `https://${project}.firebaseapp.com`], method: ['GET'], maxAgeSeconds: 3600 }];
const fail = why => { throw Error('business-logo-read-' + why); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const equal = (a, b) => logoHash(a) === logoHash(b);
function local(path) {
  const full = resolve(root, path ?? ''), rel = relative(root, full);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) fail('workspace-path');
  return full;
}
export function validateLogoServerEvidence(evidence) {
  const { digest, ...body } = evidence ?? {};
  if (digest !== logoServerProof || digest !== logoHash(body) || body.projectId !== project ||
      body.sourceCommit !== logoServerSource || body.planDigest !== logoServerPlan) fail('server-evidence');
}
export function assertLogoServerUnchanged(evidence, cloud) {
  validateLogoServerEvidence(evidence);
  for (const key of ['projectId', 'functions', 'rules', 'jobs']) if (!equal(evidence.cloud[key], cloud[key])) fail('server-drift');
}
export function validateLogoReadPlan(plan, source, digest = plan?.digest) {
  const { digest: stored, ...body } = plan ?? {};
  if (stored !== digest || stored !== logoHash(body) || body.kind !== 'business-logo-read-dev' || body.projectId !== project ||
      body.sourceCommit !== source || !/^[a-f0-9]{40}$/.test(source ?? '') || body.serverProof !== logoServerProof ||
      !equal(body.after, logoReadCors) || !equal(body.before, []) || !/^\d+$/.test(body.bucketMetageneration ?? '') ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(body.uid ?? '') ||
      !new RegExp(`^businessLogos/${body.uid}/logo-[0-9]+\\.png$`).test(body.A?.path ?? '') ||
      !/^\d+$/.test(body.A?.generation ?? '') || !/^[a-f0-9]{64}$/.test(body.A?.digest ?? '')) fail('invalid-plan');
  return plan;
}
export async function applyLogoCors(bucket, plan) {
  if (bucket.name !== project + '.firebasestorage.app') fail('bucket');
  const [meta] = await bucket.getMetadata();
  if (equal(meta.cors ?? [], plan.after)) return { changed: false, corsVerified: true };
  if (!equal(meta.cors ?? [], plan.before) || String(meta.metageneration) !== plan.bucketMetageneration) fail('bucket-drift');
  await bucket.setMetadata({ cors: plan.after }, { ifMetagenerationMatch: plan.bucketMetageneration });
  const [after] = await bucket.getMetadata();
  if (!equal(after.cors, plan.after)) fail('cors-not-verified');
  return { changed: true, corsVerified: true };
}
export async function revokeOriginalLogoToken(bucket, plan, readPublic = fetch) {
  const file = bucket.file(plan.A.path), [meta] = await file.getMetadata();
  if (String(meta.generation) !== plan.A.generation || meta.metadata?.shoutoutLogoDigest !== plan.A.digest) fail('image-drift');
  const [bytes] = await bucket.file(plan.A.path, { generation: plan.A.generation }).download();
  if (sha(bytes) !== plan.A.digest) fail('image-drift');
  // Tokens and complete bearer URLs stay only in memory, never in plan/output.
  const tokens = (meta.metadata?.firebaseStorageDownloadTokens ?? '').split(',').filter(Boolean);
  if (!tokens.length) return { changed: false, originalTokens: 0, generationUnchanged: true };
  const url = token => `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(plan.A.path)}?alt=media&token=${encodeURIComponent(token)}`;
  for (const token of tokens) if ((await readPublic(url(token), { cache: 'no-store' })).status !== 200) fail('original-token-not-observed');
  await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } }, {
    ifGenerationMatch: plan.A.generation, ifMetagenerationMatch: String(meta.metageneration),
  });
  const [after] = await file.getMetadata();
  if (String(after.generation) !== plan.A.generation || after.metadata?.firebaseStorageDownloadTokens) fail('revocation-unverified');
  for (const token of tokens) if (![401, 403, 404].includes((await readPublic(url(token), { cache: 'no-store' })).status)) fail('original-token-still-valid');
  const [remaining] = await bucket.file(plan.A.path, { generation: plan.A.generation }).download();
  if (sha(remaining) !== plan.A.digest) fail('image-drift');
  return { changed: true, originalTokens: tokens.length, oldTokenAccessDenied: true, generationUnchanged: true };
}
export async function main(argv, { inspectRelease = inspectTransitionRelease, connect = moderationCloudTransport,
  openDatabase = feedAdminDatabase, openStorage = openBusinessLogoPilotStorage } = {}) {
  const [action, ...args] = argv, o = {};
  if (!['plan', 'apply', 'revoke', 'status'].includes(action) || args.length % 2) fail('action');
  for (let n = 0; n < args.length; n += 2) {
    if (!['--project', '--confirm-project', '--ci-run', '--server-proof', '--state', '--plan', '--approved-digest', '--output'].includes(args[n]) ||
        !args[n + 1] || args[n + 1].startsWith('--') || Object.hasOwn(o, args[n])) fail('option');
    o[args[n]] = args[n + 1];
  }
  if (o['--project'] !== project || o['--confirm-project'] !== project || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_STORAGE_EMULATOR_HOST) fail('explicit-dev');
  const proof = inspectRelease(o); assertBusinessLogoRelease(proof);
  const evidence = JSON.parse(readFileSync(local(o['--server-proof']), 'utf8')); validateLogoServerEvidence(evidence);
  const state = JSON.parse(readFileSync(local(o['--state']), 'utf8'));
  if (state.projectId !== project || state.sourceCommit !== logoServerSource || state.planDigest !== logoServerPlan ||
      !equal(state.colors?.A, [24,160,133,255])) fail('pilot-state');
  let plan = action === 'plan' ? null : validateLogoReadPlan(JSON.parse(readFileSync(local(o['--plan']), 'utf8')), proof.commit, o['--approved-digest']);
  const call = await connect(), cloud = await collectModerationCloudSnapshot(call);
  assertLogoServerUnchanged(evidence, cloud);
  const db = await openDatabase(project); let handle;
  try {
    if (db.projectId !== project) fail('database');
    const control = await db.doc('businessLogoMaintenance/current').get();
    if (control.get('sourceCommit') !== logoServerSource || control.get('planDigest') !== logoServerPlan ||
        control.get('mode') !== 'active' || control.get('revision') !== 2) fail('control-drift');
    const profiles = await db.getAll(db.doc(`users/${state.uid}`), db.doc(`publicProfiles/${state.uid}`),
      { fieldMask: ['businessLogoPath', 'businessLogoVersion'] });
    if (!profiles.every(p => p.exists) || !equal(profiles[0].data(), profiles[1].data()) ||
        profiles[0].get('businessLogoPath') !== state.AObserved?.path) fail('profile-drift');
    handle = await openStorage(project); const bucket = handle.bucket;
    if (bucket.name !== project + '.firebasestorage.app') fail('bucket');
    const [meta] = await bucket.getMetadata();
    const [imageMeta] = await bucket.file(state.AObserved.path).getMetadata();
    const [bytes] = await bucket.file(state.AObserved.path, { generation: imageMeta.generation }).download();
    await verifyBusinessLogoPilotImage(bytes, imageMeta, state.colors.A);
    if (String(imageMeta.generation) !== state.AObserved.generation || sha(bytes) !== state.AObserved.digest) fail('image-drift');
    if (action === 'plan') {
      const body = { kind: 'business-logo-read-dev', projectId: project, sourceCommit: proof.commit, serverProof: logoServerProof,
        uid: state.uid, A: state.AObserved, before: meta.cors ?? [], after: logoReadCors, bucketMetageneration: String(meta.metageneration) };
      plan = validateLogoReadPlan({ ...body, digest: logoHash(body) }, proof.commit);
      const path = local(o['--output']); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx' });
      return { digest: plan.digest, sourceCommit: proof.commit, serverUnchanged: true, cloudWrites: 0 };
    }
    if (plan.uid !== state.uid || !equal(plan.A, state.AObserved)) fail('pilot-drift');
    const result = action === 'apply' ? await applyLogoCors(bucket, plan) : action === 'revoke' ? await revokeOriginalLogoToken(bucket, plan) :
      { corsVerified: equal(meta.cors ?? [], logoReadCors), imageUnchanged: true, cloudWrites: 0 };
    return { action, ...result, serverUnchanged: true, sourceCommit: proof.commit };
  } finally { await db.terminate(); if (handle) await handle.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(r => process.stdout.write(JSON.stringify(r) + '\n'))
    .catch(e => { process.stderr.write((/^business-logo-/.test(e.message ?? '') ? e.message : 'business-logo-read-command-failed') + '\n'); process.exitCode = 1; });
}
