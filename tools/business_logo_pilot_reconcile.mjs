// One approved DEV deviation; never resets the original state or receipt list.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { assertBusinessLogoRelease, businessLogoProject as project, logoHash } from './business_logo_dev_release.mjs';
import { validateBusinessLogoPlan } from './business_logo_dev.mjs';
import { openBusinessLogoPilotStorage, verifyBusinessLogoPilotImage, probeBusinessLogoConditionalWrite } from './business_logo_pilot.mjs';
import { logoServerSource, logoServerPlan, logoReadCors, assertLogoServerUnchanged } from './business_logo_read_dev.mjs';
import { collectModerationCloudSnapshot, moderationCloudTransport } from './moderation_queue_cloud.mjs';
export const approvedReconciliation = 'fa6a00ef5f8f6f0a106f8a35618a212430dedd972736540a0205447cf2dfa306';
export const approvedUiProof = '2fc9465e608aa111c60c74f466feb72e25551b9473ad9c9aba36a48132e2d7df';
const root = resolve(import.meta.dirname, '..');
const avatarKeys = ['avatarId', 'avatarBackgroundStart', 'avatarBackgroundEnd', 'avatarGradientDirection'];
const fail = why => { throw Error('business-logo-reconcile-' + why); };
const equal = (a, b) => logoHash(a) === logoHash(b);
const avatar = profile => Object.fromEntries(avatarKeys.map(k => [k, profile[k]]));
const receiptBody = r => ({ id: r.id, result: r.result, createdAt: r.createdAt, expiresAt: r.expiresAt });
const sorted = rows => [...rows].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
function validReceipts(rows, uid) {
  if (!Array.isArray(rows) || new Set(rows.map(r => r.id)).size !== rows.length) fail('receipt-shape');
  for (const r of rows) {
    const result = r.result;
    if (typeof r.id !== 'string' || !r.id || !Number.isSafeInteger(r.createdAt) ||
        r.expiresAt - r.createdAt !== 7 * 86400000 || result?.status !== 'complete' ||
        !(result.path === null && result.version === null ||
          Number.isSafeInteger(result.version) && result.version > 0 && result.path === `businessLogos/${uid}/logo-${result.version}.png`)) fail('receipt-shape');
  }
}
export function validateReconciliation(proposal, expectedDigest) {
  const { digest, ...body } = proposal ?? {}, o = body.observation, uid = o?.profile?.businessLogoPath?.split('/')[1];
  if (digest !== expectedDigest || digest !== logoHash(body) || body.projectId !== project || body.status !== 'PROPOSAL_NOT_APPLIED' ||
      body.originalServerPlan !== logoServerPlan || body.originalServerSource !== logoServerSource ||
      body.readerSource !== '454475a7607e4e31ad4f7bbd2b54f9d707eb3d07' ||
      body.uiSource !== '74cf1afdd048417a3e32ff2385f0acf49459c828' || o?.sourceCommit !== body.uiSource ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(uid ?? '') || o?.cloudWrites !== 0 || o?.objects?.length !== 1 || o?.receipts?.length !== 5) fail('proposal');
  validReceipts(o.receipts, uid);
  const rows = sorted(o.receipts), object = o.objects[0];
  if (!equal(rows, o.receipts) || !equal(rows.map(r => r.result.path === null), [false, true, false, true, false]) ||
      new Set(rows.filter(r => r.result.path).map(r => r.result.path)).size !== 3 ||
      object.path !== o.profile.businessLogoPath || rows[4].result.path !== object.path || rows[4].result.version !== o.profile.businessLogoVersion ||
      !/^\d+$/.test(object.generation ?? '') || !/^[a-f0-9]{64}$/.test(object.digest ?? '') || object.contentType !== 'image/png') fail('proposal-sequence');
  return proposal;
}
export function assertPreservedBaseline(proposal, receipts, priorReceiptIds) {
  const uid = proposal.observation.profile.businessLogoPath.split('/')[1];
  validReceipts(receipts, uid);
  if (proposal.observation.receipts.some(r => priorReceiptIds.includes(r.id))) fail('original-baseline-overlap');
  const fresh = sorted(receipts.filter(r => !priorReceiptIds.includes(r.id))).map(receiptBody);
  if (fresh.length < 5 || fresh.length > 7 || !equal(fresh.slice(0, 5), proposal.observation.receipts)) fail('original-receipts-changed');
  return fresh;
}
export function verifyReconciledSnapshot(proposal, original, snapshot, stage, state = null) {
  const uid = original.uid;
  if (original.projectId !== project || original.sourceCommit !== logoServerSource || original.planDigest !== logoServerPlan ||
      !Array.isArray(original.priorReceiptIds) || proposal.observation.profile.businessLogoPath.split('/')[1] !== uid ||
      proposal.observation.objects[0].digest !== original.A?.digest || !equal(proposal.originalAvatar, original.originalAvatar) ||
      !equal(original.colors, { A: [24, 160, 133, 255], B: [124, 77, 255, 255] })) fail('original-state');
  const fresh = assertPreservedBaseline(proposal, snapshot.receipts, original.priorReceiptIds), selected = avatar(proposal.observation.profile);
  if (!equal(avatar(snapshot.profile), selected)) fail('selected-avatar-changed');
  if (!['first', 'second', 'finished'].includes(stage)) fail('stage');
  const count = stage === 'first' ? 5 : stage === 'second' ? 6 : 7;
  if (fresh.length !== count) fail('unexpected-operation-count');
  if (stage === 'first') {
    if (!equal(snapshot.profile, proposal.observation.profile) || !equal(snapshot.objects, proposal.observation.objects)) fail('current-A-drift');
  } else if (stage === 'second') {
    const b = snapshot.objects[0], last = fresh[5];
    if (snapshot.objects.length !== 1 || !b || !b.path?.startsWith(`businessLogos/${uid}/logo-`) ||
        b.path !== snapshot.profile.businessLogoPath || b.path !== last.result.path || last.result.version !== snapshot.profile.businessLogoVersion ||
        proposal.observation.receipts.some(r => r.result.path === b.path) || !/^\d+$/.test(b.generation ?? '') ||
        !/^[a-f0-9]{64}$/.test(b.digest ?? '') || b.contentType !== 'image/png') fail('B-reference');
    if (state?.B && (!equal(b, state.B) || !equal(last, state.BReceipt))) fail('B-incarnation-changed');
  } else {
    if (!state?.conditionalCreateRejected || !['resumed', 'finished'].includes(state.phase) || state.pause?.revision !== 3 || state.resume?.revision !== 4 ||
        snapshot.objects.length || snapshot.profile.businessLogoPath != null || snapshot.profile.businessLogoVersion != null ||
        !equal(fresh[5], state.BReceipt) || fresh[6].result.path !== null) fail('final-return');
  }
  return { receipts: fresh, finalAvatar: selected };
}
export function validateReconciledState(state, proposal, original, operatorSource) {
  if (state.reconciliationDigest !== proposal.digest || state.operatorSource !== operatorSource ||
      !equal(state.original, original) || !equal(state.A, proposal.observation.objects[0]) ||
      !equal(state.finalAvatar, avatar(proposal.observation.profile)) || !equal(state.preservedReceipts, proposal.observation.receipts) ||
      !['first', 'second', 'probe', 'paused', 'resumed', 'finished'].includes(state.phase)) fail('state-source');
}
export async function captureReconciledSnapshot(db, bucket, uid) {
  if (db.projectId !== project || bucket.name !== project + '.firebasestorage.app') fail('target');
  const rows = await db.getAll(db.doc(`users/${uid}`), db.doc(`publicProfiles/${uid}`),
    { fieldMask: [...avatarKeys, 'businessLogoPath', 'businessLogoVersion'] });
  if (!rows.every(r => r.exists) || !equal(rows[0].data(), rows[1].data())) fail('profile-reference-drift');
  const receipts = await loadReceipts(db.collection('serverOperations').where('userId', '==', uid).limit(2000).get());
  const [files, next] = await bucket.getFiles({ prefix: `businessLogos/${uid}/`, maxResults: 50, autoPaginate: false });
  if (next?.pageToken || files.length > 1) fail('object-budget');
  const objects = [];
  for (const file of files) {
    const [m] = await file.getMetadata();
    objects.push({ path: file.name, generation: String(m.generation), digest: m.metadata?.shoutoutLogoDigest, size: Number(m.size), contentType: m.contentType });
  }
  return { profile: rows[0].data(), objects, receipts };
}
async function loadReceipts(promise) {
  const rows = await promise;
  if (rows.size === 2000) fail('receipt-budget');
  return rows.docs.filter(r => r.get('action') === 'updateBusinessLogo').map(r => {
    if (r.get('keyVersion') !== 1) fail('receipt-version');
    return { id: r.id, result: r.get('result'), createdAt: r.get('createdAt')?.toMillis(), expiresAt: r.get('expiresAt')?.toMillis() };
  });
}
export async function transitionReconciledMode(db, proposal, original, state, objects, action) {
  const emulator = db.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
  if (db.projectId !== project && !emulator || !['pause', 'resume'].includes(action) ||
      !state.conditionalCreateRejected || !(action === 'pause' ? ['probe', 'paused'] : ['paused', 'resumed']).includes(state.phase)) fail('mode-stage');
  const from = action === 'pause' ? 'active' : 'paused', revision = action === 'pause' ? 2 : 3, to = action === 'pause' ? 'paused' : 'active';
  return db.runTransaction(async tx => {
    const controlRef = db.doc('businessLogoMaintenance/current');
    const [control, privateProfile, publicProfile, receipts] = await Promise.all([
      tx.get(controlRef), tx.get(db.doc(`users/${original.uid}`)), tx.get(db.doc(`publicProfiles/${original.uid}`)),
      loadReceipts(tx.get(db.collection('serverOperations').where('userId', '==', original.uid).limit(2000))),
    ]);
    if (control.get('schemaVersion') !== 1 || control.get('planDigest') !== logoServerPlan || control.get('sourceCommit') !== logoServerSource ||
        !privateProfile.exists || !publicProfile.exists) fail('control-or-profile');
    const select = p => Object.fromEntries([...avatarKeys, 'businessLogoPath', 'businessLogoVersion'].filter(k => p.get(k) !== undefined).map(k => [k, p.get(k)]));
    const profile = select(privateProfile);
    if (!equal(profile, select(publicProfile))) fail('profile-reference-drift');
    verifyReconciledSnapshot(proposal, original, { profile, receipts, objects }, 'second', state);
    if (control.get('mode') === to && control.get('revision') === revision + 1) return { mode: to, revision: revision + 1, changed: false };
    if (control.get('mode') !== from || control.get('revision') !== revision) fail('control-drift');
    tx.update(controlRef, { mode: to, revision: revision + 1 });
    return { mode: to, revision: revision + 1, changed: true };
  });
}
function local(path) {
  const full = resolve(root, path ?? ''), rel = relative(root, full);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) fail('workspace-path');
  return full;
}
export async function main(argv, { inspectRelease = inspectTransitionRelease, connect = moderationCloudTransport,
  openDatabase = feedAdminDatabase, openStorage = openBusinessLogoPilotStorage } = {}) {
  const [action, ...args] = argv, o = {};
  if (!['accept', 'second', 'probe', 'pause', 'resume', 'finish'].includes(action) || args.length % 2) fail('action');
  for (let n = 0; n < args.length; n += 2) {
    if (!['--project', '--confirm-project', '--ci-run', '--proposal', '--approved-digest', '--original-plan', '--original-state', '--state', '--server-proof', '--ui-proof'].includes(args[n]) ||
        !args[n + 1] || args[n + 1].startsWith('--') || Object.hasOwn(o, args[n])) fail('option');
    o[args[n]] = args[n + 1];
  }
  if (o['--project'] !== project || o['--confirm-project'] !== project || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_STORAGE_EMULATOR_HOST ||
      o['--approved-digest'] !== approvedReconciliation) fail('explicit-approved-dev');
  const release = inspectRelease(o); assertBusinessLogoRelease(release);
  const proposal = validateReconciliation(JSON.parse(readFileSync(local(o['--proposal']), 'utf8')), approvedReconciliation);
  const plan = validateBusinessLogoPlan(JSON.parse(readFileSync(local(o['--original-plan']), 'utf8')), logoServerPlan);
  const original = JSON.parse(readFileSync(local(o['--original-state']), 'utf8'));
  if (original.uid !== plan.inventory.actor.id || original.sourceCommit !== logoServerSource || original.planDigest !== plan.digest) fail('original-state');
  const statePath = local(o['--state']);
  if (['--proposal', '--original-plan', '--original-state', '--server-proof', '--ui-proof'].some(k => statePath === local(o[k]))) fail('preserve-original-state');
  const uiProof = JSON.parse(readFileSync(local(o['--ui-proof']), 'utf8')), serverProof = JSON.parse(readFileSync(local(o['--server-proof']), 'utf8'));
  if (logoHash(uiProof) !== approvedUiProof || uiProof.sourceCommit !== proposal.uiSource) fail('UI-proof');
  const cloud = await collectModerationCloudSnapshot(await connect()); assertLogoServerUnchanged(serverProof, cloud);
  if (cloud.hosting !== uiProof.hosting) fail('UI-hosting-drift');
  let state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null;
  if (state) validateReconciledState(state, proposal, original, release.commit);
  if (action !== 'accept' && !state) fail('accept-first');
  const db = await openDatabase(project); let handle;
  try {
    if (db.projectId !== project) fail('target');
    handle = await openStorage(project);
    if (handle.bucket.name !== project + '.firebasestorage.app') fail('target');
    const [metadata] = await handle.bucket.getMetadata();
    if (!equal(metadata.cors, logoReadCors)) fail('cors-drift');
    const snapshot = await captureReconciledSnapshot(db, handle.bucket, original.uid);
    const control = await db.doc('businessLogoMaintenance/current').get();
    if (control.get('schemaVersion') !== 1 || control.get('planDigest') !== logoServerPlan || control.get('sourceCommit') !== logoServerSource) fail('control-drift');
    const save = () => { mkdirSync(dirname(statePath), { recursive: true }); writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n'); };
    if (action === 'accept') {
      if (control.get('mode') !== 'active' || control.get('revision') !== 2 || state && state.phase !== 'first') fail('initial-control-or-state');
      const verified = verifyReconciledSnapshot(proposal, original, snapshot, 'first');
      const object = snapshot.objects[0], [bytes] = await handle.bucket.file(object.path, { generation: object.generation }).download();
      await verifyBusinessLogoPilotImage(bytes, { metadata: { shoutoutLogoDigest: object.digest } }, original.colors.A);
      state ??= { original, projectId: project, reconciliationDigest: proposal.digest, operatorSource: release.commit,
        phase: 'first', A: object, finalAvatar: verified.finalAvatar, preservedReceipts: verified.receipts };
      save(); return { phase: state.phase, receipts: 5, objects: 1, selectedAvatarPreserved: true, cloudWrites: 0 };
    }
    if (action === 'finish') {
      if (control.get('mode') !== 'active' || control.get('revision') !== 4) fail('resumed-control-required');
      const verified = verifyReconciledSnapshot(proposal, original, snapshot, 'finished', state);
      state.phase = 'finished'; state.finalReceipts = verified.receipts; save();
      return { phase: 'finished', receiptsRetained: 7, files: 0, selectedAvatarPreserved: true, quotaReset: false, cloudWrites: 0 };
    }
    verifyReconciledSnapshot(proposal, original, snapshot, 'second', state);
    const object = snapshot.objects[0], [bytes] = await handle.bucket.file(object.path, { generation: object.generation }).download();
    await verifyBusinessLogoPilotImage(bytes, { metadata: { shoutoutLogoDigest: object.digest } }, original.colors.B);
    if (action === 'second') {
      if (!['first', 'second'].includes(state.phase) || control.get('mode') !== 'active' || control.get('revision') !== 2) fail('second-stage');
      state.B = object; state.BReceipt = sorted(snapshot.receipts.filter(r => !original.priorReceiptIds.includes(r.id)))[5]; state.phase = 'second'; save();
      return { phase: 'second', receipts: 6, objects: 1, cloudWrites: 0 };
    }
    if (action === 'probe') {
      if (!['second', 'probe'].includes(state.phase) || !state.B || control.get('mode') !== 'active' || control.get('revision') !== 2) fail('probe-stage');
      const result = state.conditionalCreateRejected ? { httpStatus: 412, generationUnchanged: true, successfulCloudWrites: 0, replay: true } :
        await probeBusinessLogoConditionalWrite(handle.bucket, original.uid, { ...state, phase: 'second', colors: original.colors }, snapshot.profile);
      state.phase = 'probe'; state.conditionalCreateRejected = true; state.probe ??= result; save(); return { phase: 'probe', ...result };
    }
    const result = await transitionReconciledMode(db, proposal, original, state, snapshot.objects, action);
    state[action] ??= result; state.phase = action === 'pause' ? 'paused' : 'resumed'; save();
    return { phase: state.phase, ...result, receiptsRetained: 6 };
  } finally { await db.terminate(); if (handle) await handle.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(r => process.stdout.write(JSON.stringify(r) + '\n'))
    .catch(e => { process.stderr.write((/^business-logo-/.test(e.message ?? '') ? e.message : 'business-logo-reconcile-command-failed') + '\n'); process.exitCode = 1; });
}
