// Selective DEV transition. Transport is injected; this module never deploys implicitly.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { assertTransitionRelease } from './feed_generation_transition.mjs';
import { verifyRevisionDrain } from './feed_revision_drain.mjs';
import { collectModerationCloudSnapshot } from './moderation_queue_cloud.mjs';
export const promoProject = 'shoutout-dev-46c81';
export const promoFunctions = Object.freeze(['createShout', 'deleteShout', 'prepareAccountDeletion', 'removeReportedPublicContent',
  'stepModerationCaseDecision', 'accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev']);
export const promoHash = value => createHash('sha256').update(canonical(value)).digest('hex');
const bytesHash = value => createHash('sha256').update(value).digest('hex');
const base = `projects/${promoProject}/databases/(default)/collectionGroups/shouts/indexes`;
const specs = JSON.parse(readFileSync(new URL('../docs/plans/BUSINESS_PROMO_INDEX_PLAN.json', import.meta.url))).indexes
  .map(({ collectionGroup, ...spec }) => { if (collectionGroup !== 'shouts') throw Error('promo-index-catalog'); return spec; });
const shape = index => ({ queryScope: index.queryScope, fields: index.fields.filter(f => f.fieldPath !== '__name__' || f.order !== 'ASCENDING') });
export async function collectPromoCloud(call) {
  const { digest: ignored, ...snapshot } = await collectModerationCloudSnapshot(call);
  for (const f of snapshot.functions.filter(f => promoFunctions.includes(f.name))) {
    const iam = await call('GET', `https://run.googleapis.com/v2/${f.service}:getIamPolicy`);
    f.iamSha256 = promoHash({ version: iam.version ?? 1, bindings: (iam.bindings ?? []).map(b => ({ role: b.role,
      members: [...b.members ?? []].sort(), condition: b.condition ?? null })).sort((a,b) => canonical(a).localeCompare(canonical(b))) });
  }
  return { ...snapshot, digest: promoHash(snapshot) };
}
export async function collectPromoIndexPlan(call) {
  const indexes = []; let token;
  for (let page = 0; ; page++) {
    if (page >= 100) throw Error('promo-index-pagination-budget');
    const value = await call('GET', `https://firestore.googleapis.com/v1/${base}${token ? '?pageToken=' + encodeURIComponent(token) : ''}`);
    for (const index of value.indexes ?? []) {
      if (!index.name?.startsWith(`projects/${promoProject}/databases/(default)/collectionGroups/`)) throw Error('promo-foreign-index');
      // The service may return a database-wide page; other collections carry no authority.
      if (index.name.startsWith(base + '/')) indexes.push(index);
    }
    token = value.nextPageToken; if (!token) break;
  }
  const states = specs.map(spec => {
    const matches = indexes.filter(i => canonical(shape(i)) === canonical(spec));
    if (matches.length > 1 || matches.some(i => !['CREATING', 'READY'].includes(i.state))) throw Error('promo-index-state');
    return { spec, state: matches[0]?.state ?? 'MISSING', name: matches[0]?.name ?? null };
  });
  const plan = { v: 1, projectId: promoProject, changesTTL: false, states,
    actions: states.filter(s => s.state === 'MISSING').map(s => ({ method: 'POST', resource: `https://firestore.googleapis.com/v1/${base}`, body: s.spec })) };
  return { ...plan, digest: promoHash(plan) };
}
export function assertPromoRelease(project, proof) {
  if (project !== promoProject) throw Error('promo-dev-only');
  assertTransitionRelease(project, proof);
  if (!proof.ci.jobs.some(j => j.conclusion === 'success' && j.steps.some(s => s.name === 'Test prepared Business review' && s.conclusion === 'success')))
    throw Error('promo-business-ci-required');
}
export async function applyPromoIndexPlan(plan, { approvedDigest, proof, call }) {
  assertPromoRelease(promoProject, proof);
  const { digest, ...value } = plan ?? {};
  if (digest !== approvedDigest || digest !== promoHash(value) || value.projectId !== promoProject || value.v !== 1 || value.changesTTL !== false ||
      canonical(value.states?.map(s => s.spec)) !== canonical(specs) || canonical(value.actions) !== canonical(value.states.filter(s => s.state === 'MISSING')
        .map(s => ({ method: 'POST', resource: `https://firestore.googleapis.com/v1/${base}`, body: s.spec })))) throw Error('promo-invalid-index-plan');
  const current = await collectPromoIndexPlan(call);
  if (current.actions.some(a => !value.actions.some(old => canonical(old) === canonical(a)))) throw Error('promo-index-plan-drift');
  const operations = [];
  for (const action of current.actions) operations.push(await call(action.method, action.resource, action.body));
  return { submitted: operations.length, operations, changesTTL: false };
}
export function promoEnvironment(env, phase) {
  if (!['compatibility', 'active', 'rollback'].includes(phase)) throw Error('promo-invalid-phase');
  const preserved = Object.fromEntries(Object.entries(env ?? {}).filter(([k]) => k.startsWith('SHOUTOUT_') && k !== 'SHOUTOUT_BUSINESS_PROMO_PHASE').sort(([a],[b]) => a.localeCompare(b)));
  if (preserved.SHOUTOUT_ARCHIVE_RELEASE_PHASE !== 'active' || preserved.SHOUTOUT_MODERATION_QUEUE_PHASE !== 'active' ||
      preserved.SHOUTOUT_BUSINESS_LOGO_PHASE !== 'active' || !['active','compatibility'].includes(preserved.SHOUTOUT_GEOGRAPHY_RELEASE_PHASE) ||
      !preserved.SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT || Object.values(preserved).some(v => typeof v !== 'string' || /[\r\n]/.test(v))) throw Error('promo-existing-phases-required');
  return Object.entries({ ...preserved, SHOUTOUT_BUSINESS_PROMO_PHASE: phase }).map(([k,v]) => `${k}=${v}\n`).join('');
}
export function preparePromoArtifacts(root, snapshot, phase) {
  if (snapshot.projectId !== promoProject || promoFunctions.some(name => !snapshot.functions.some(f => f.name === name))) throw Error('promo-complete-dev-snapshot-required');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const target = resolve(root, `build/business-promo-release-${phase}`); mkdirSync(target, { recursive: true });
  const groups = {};
  for (const name of promoFunctions) {
    const old = snapshot.functions.find(f => f.name === name), entry = name.endsWith('Dev') ? 'account_deletion_dev.js' : 'content.js';
    const artifact = prepareFunctionArtifact(root, `functions-promo-${phase}-${name.toLowerCase()}`, entry), envName = `.env.${promoProject}`;
    writeFileSync(resolve(artifact.target, envName), promoEnvironment(old.env, phase));
    const deployConfig = resolve(target, `${name}.firebase.json`);
    writeFileSync(deployConfig, JSON.stringify({ functions: { source: artifact.target, codebase: 'default' } }, null, 2) + '\n');
    groups[name] = { source: artifact.target, deployConfig, names: [name], hashes: Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json', envName]
      .map(file => [file, bytesHash(readFileSync(resolve(artifact.target, file)))])) };
  }
  const manifest = { kind: 'business-promo-dev', projectId: promoProject, phase, sourceCommit: git(['rev-parse', 'HEAD']),
    dirty: git(['status', '--porcelain', '--untracked-files=all']) !== '', snapshotDigest: promoHash(snapshot), functions: groups };
  writeFileSync(resolve(target, 'manifest.json'), JSON.stringify(manifest, null, 2)); return manifest;
}
export function assertPromoArtifact(root, manifest, before, proof) {
  assertPromoRelease(promoProject, proof);
  if (manifest.dirty || manifest.sourceCommit !== proof.commit || canonical(manifest) !== canonical(preparePromoArtifacts(root, before, manifest.phase))) throw Error('promo-artifact-drift');
}
export function comparePromoCloud(before, after, phase) {
  if (before.projectId !== promoProject || after.projectId !== promoProject || !['compatibility','active','rollback'].includes(phase) ||
      after.functions.length !== before.functions.length || canonical(before.rules) !== canonical(after.rules) || canonical(before.jobs) !== canonical(after.jobs)) throw Error('promo-environment-drift');
  for (const f of after.functions) {
    const old = before.functions.find(v => v.name === f.name);
    if (!promoFunctions.includes(f.name)) { if (canonical(old) !== canonical(f)) throw Error('promo-unrelated-function-drift'); continue; }
    if (!old || f.state !== 'ACTIVE' || f.runtime !== 'nodejs22' || f.min !== 0 || f.max !== 1 || f.concurrency !== 1 ||
        !['256Mi','256MiB','256M'].includes(f.memory) || f.timeout !== (f.name.endsWith('Dev') ? 60 : 15) || f.env.SHOUTOUT_BUSINESS_PROMO_PHASE !== phase) throw Error('promo-profile-drift');
    for (const key of ['runtime','memory','min','max','concurrency','timeout','cpu','ingress','serviceAccount','secrets','service','iamSha256'])
      if (canonical(f[key]) !== canonical(old[key])) throw Error('promo-resources-drift');
    const without = env => Object.fromEntries(Object.entries(env).filter(([k]) => k !== 'SHOUTOUT_BUSINESS_PROMO_PHASE'));
    if (canonical(without(f.env)) !== canonical(without(old.env))) throw Error('promo-other-phase-drift');
  }
  if (promoFunctions.some(name => !after.functions.some(f => f.name === name))) throw Error('promo-selected-function-missing');
  return true;
}
export async function provePromoCloud(call, before, manifest) {
  const after = await collectPromoCloud(call); comparePromoCloud(before, after, manifest.phase);
  const services = [], revisions = {}, cache = new Map();
  for (const name of promoFunctions) {
    const f = after.functions.find(f => f.name === name), group = manifest.functions[name], s = f.source;
    if (!s?.bucket?.startsWith('gcf-v2-sources-') || !s.generation) throw Error('promo-source-required');
    const sourceKey = canonical(s); let hashes = cache.get(sourceKey);
    if (!hashes) {
      const bytes = await call('GET', `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(s.bucket)}/o/${encodeURIComponent(s.object)}?alt=media&generation=${s.generation}`);
      hashes = JSON.parse(execFileSync('python', ['-c', "import sys,io,zipfile,json,hashlib;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if not n.endswith('/')}))"], { input: bytes, encoding: 'utf8', windowsHide: true, maxBuffer: 2 * 1024 * 1024 }));
      cache.set(sourceKey, hashes);
    }
    for (const [file, hash] of Object.entries(group.hashes)) {
      const matches = Object.keys(hashes).filter(k => k === file || k.endsWith('/' + file));
      if (matches.length !== 1 || hashes[matches[0]] !== hash) throw Error('promo-source-mismatch');
    }
    if (Object.keys(hashes).filter(k => k.endsWith('.js')).length !== Object.keys(group.hashes).filter(k => k.endsWith('.js')).length) throw Error('promo-extra-modules');
    services.push(await call('GET', `https://run.googleapis.com/v2/${f.service}`));
    const rows = []; let token;
    for (let page = 0; ; page++) {
      if (page >= 10) throw Error('promo-revision-budget');
      const value = await call('GET', `https://run.googleapis.com/v2/${f.service}/revisions?pageSize=100${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
      rows.push(...value.revisions ?? []); token = value.nextPageToken; if (!token) break;
    }
    revisions[f.service.split('/').at(-1)] = rows;
  }
  const drain = verifyRevisionDrain(promoProject, before.functions, after.functions, services, revisions, promoFunctions);
  return { projectId: promoProject, sourceCommit: manifest.sourceCommit, phase: manifest.phase, after, drain, sourceVerified: true, writes: 0 };
}
