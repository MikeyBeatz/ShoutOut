// Approved DEV operator. Parsing and exact CI gates precede credentials/mutations.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { canonical } from '../functions/feed_block_index.js';
import { geographyDevDeploymentPhase as phase } from '../functions/geography_configuration.js';
import { createFeedRuntime } from '../functions/feed_runtime.js';
import { createGeographyRuntime } from '../functions/geography_runtime.js';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { assertGeographyRelease, geographyProject as project, geographyContentFunctions, geographyAccountFunctions } from './geography_dev_release.mjs';
import { collectGeographyInventory } from './geography_dev_inventory.mjs';
import { prepareGeographyDevArtifact } from './geography_dev_artifact.mjs';
import { geographyCloudTransport, geographyCloudSnapshot, geographyIndexSnapshot, proveGeographyDeployment } from './geography_dev_cloud.mjs';
import { geographyEnabledSecret, provisionGeographySecret } from './geography_dev_secret.mjs';
import * as transition from './geography_transition_core.mjs';
const root = resolve(import.meta.dirname, '..'), hash = transition.geographyTransitionHash;
const fail = code => { throw Error('geography-dev-' + code); };
const mutations = ['secret', 'indexes', 'install', 'register', 'queue', 'activate', 'pause', 'audit', 'finish'];
export function parseGeographyDevArguments(argv) {
  const [action, ...args] = argv, o = {};
  const allowed = ['--project', '--plan', '--approved-digest', '--confirm-project', '--ci-run', '--output', '--compatibility-commit',
    '--compatibility-ci', '--runtime-account', '--manifest', '--compatible-manifest', '--web-manifest', '--catalogue', '--ordinal', '--revision', '--key-file'];
  if (!['plan', 'status', 'artifact', 'catalogue', 'verify', 'verify-compatibility', ...mutations].includes(action) || args.length % 2) fail('explicit-action-required');
  for (let n = 0; n < args.length; n += 2) {
    if (!allowed.includes(args[n]) || !args[n + 1] || args[n + 1].startsWith('--') || Object.hasOwn(o, args[n])) fail('invalid-options');
    o[args[n]] = args[n + 1];
  }
  if (o['--project'] !== project || process.env.FIRESTORE_EMULATOR_HOST) fail('explicit-live-dev-required');
  if (action !== 'status' && !/^\d+$/.test(o['--ci-run'] ?? '')) fail('full-ci-required');
  if (!['plan', 'artifact'].includes(action) && !o['--plan']) fail('plan-required');
  if (mutations.includes(action) && (o['--confirm-project'] !== project || !/^[a-f0-9]{64}$/.test(o['--approved-digest'] ?? ''))) fail('explicit-digest-and-project-required');
  if (['plan', 'artifact', 'catalogue', 'verify', 'verify-compatibility', 'secret'].includes(action) && !o['--output']) fail('output-required');
  for (const flag of ['--plan', '--output', '--manifest', '--compatible-manifest', '--web-manifest', '--catalogue']) if (o[flag]) local(o[flag]);
  if (o['--output'] && existsSync(local(o['--output']))) fail('output-already-exists');
  if (['queue', 'audit'].includes(action) && !/^(0|[1-9][0-9]*)$/.test(o['--ordinal'] ?? '')) fail('ordinal-required');
  if (['activate', 'pause'].includes(action) && !/^[1-9][0-9]*$/.test(o['--revision'] ?? '')) fail('revision-required');
  if (['catalogue', 'register', 'queue', 'activate', 'audit', 'finish', 'verify'].includes(action) &&
      ['--manifest', '--compatible-manifest', '--web-manifest'].some(flag => !o[flag])) fail('complete-release-manifests-required');
  if (['register', 'queue', 'activate', 'audit', 'finish'].includes(action) && !o['--catalogue']) fail('catalogue-required');
  if (action === 'verify-compatibility' && !o['--manifest']) fail('manifest-required');
  if (action === 'secret' && !o['--key-file']) fail('approved-key-file-required');
  return { action, options: o, mutating: mutations.includes(action) };
}
function local(path) {
  if (!path) fail('local-path-required');
  const full = resolve(root, path), rel = relative(root, full);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) fail('local-path-required');
  return full;
}
const read = path => JSON.parse(readFileSync(local(path), 'utf8'));
function write(path, data) { const full = local(path); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' }); return full; }
export function validateGeographyDevPlan(plan, digest = plan?.digest) {
  transition.validateGeographyTransition(plan, project, digest);
  for (const value of [plan.before, plan.indexes, plan.inventory]) { const { digest: d, ...body } = value ?? {}; if (d !== hash(body)) fail('plan-evidence-digest'); }
  if (plan.indexDigest !== plan.indexes.digest || plan.inventoryDigest !== plan.inventory.digest || plan.before.projectId !== project ||
      plan.indexes.projectId !== project || plan.indexes.changesTTL !== false || plan.inventory.projectId !== project ||
      !plan.inventory.complete || plan.inventory.counts.needsReview || !/^\d+$/.test(plan.compatibilityCi ?? '') ||
      !plan.runtimeAccount || plan.before.functions.length !== 35 || plan.before.functions.some(f => f.serviceAccount !== plan.runtimeAccount) ||
      [...geographyContentFunctions, ...geographyAccountFunctions].some(name => !plan.before.functions.some(f => f.name === name && f.codebase === 'default')) ||
      plan.before.functions.some(f => f.name === 'enrichShoutGeography')) fail('plan-evidence');
  return plan;
}
function compatibilityProof(commit, ci) {
  if (!/^[a-f0-9]{40}$/.test(commit ?? '') || !/^\d+$/.test(ci ?? '')) fail('compatibility-source-required');
  execFileSync('git', ['merge-base', '--is-ancestor', commit, 'HEAD'], { cwd: root, windowsHide: true });
  const workflow = JSON.parse(execFileSync('gh', ['run', 'view', ci, '--repo', 'MikeyBeatz/ShoutOut', '--json', 'headSha,status,conclusion,workflowName,jobs'], { cwd: root, encoding: 'utf8', windowsHide: true }));
  assertGeographyRelease(project, { commit, dirty: '', branch: 'feature/geography-dev-compatibility', ci: workflow },
    { sourcePhase: 'compatibility', desiredPhase: 'compatibility', approvedSource: commit });
}
// Admission only enqueues durable private jobs. Auth/provider work belongs to
// the deployed worker; the feed wrapper still requires an explicit capability.
export function geographyQueueRuntime(db, { clock = () => new Date() } = {}) {
  const noAuth = { async getUser() { fail('local-auth-forbidden'); } };
  const feed = createFeedRuntime(db, noAuth, { geographyCompatibilityEnabled: true, clock });
  return createGeographyRuntime(feed.database, { enabled: true, clock, resolve: async () => fail('local-provider-forbidden') });
}
export async function applyGeographyIndexPlan(plan, call) {
  const current = await geographyIndexSnapshot(call);
  for (const row of current.observations) {
    const original = plan.indexes.observations.find(v => v.path === row.path);
    if (!original || canonical(original.ttlConfig) !== canonical(row.ttlConfig)) fail('index-ttl-drift');
    const action = current.actions.find(v => v.resource.endsWith('/' + row.path));
    if (action && (canonical(row.indexConfig) !== canonical(original.indexConfig) ||
        !plan.indexes.actions.some(v => canonical(v) === canonical(action)))) fail('index-precondition-drift');
  }
  const required = current.actions.filter(a => !a.resource.endsWith('/fields/*'));
  const readyRequired = !required.length && !current.pending.some(v => !v.includes('/fields/*'));
  const actions = required.length ? required : readyRequired ? current.actions : [];
  for (const action of actions) await call('PATCH', `https://firestore.googleapis.com/v1/${action.resource}?updateMask=indexConfig`, action.body);
  return { applied: actions.length, phase: required.length ? 'query-fields' : 'wildcard-exemptions', ...(await geographyIndexSnapshot(call)) };
}
export async function geographyDevMain(argv, { inspectRelease = inspectTransitionRelease, inspectCompatibility = compatibilityProof,
  openDatabase = feedAdminDatabase, connect = geographyCloudTransport, sourcePhase = phase } = {}) {
  const { action, options: o, mutating } = parseGeographyDevArguments(argv);
  const plan = ['plan', 'artifact'].includes(action) ? null : validateGeographyDevPlan(read(o['--plan']), mutating ? o['--approved-digest'] : undefined);
  let proof;
  if (action !== 'status') {
    proof = inspectRelease(o);
    const expected = action === 'verify-compatibility' ? plan.compatibilityCommit : plan?.sourceCommit ?? proof.commit;
    assertGeographyRelease(project, proof, { sourcePhase, desiredPhase: sourcePhase, approvedSource: expected });
    if (action !== 'artifact' && action !== 'verify-compatibility' && sourcePhase !== 'active') fail('active-operator-source-required');
  }
  if (action === 'plan') inspectCompatibility(o['--compatibility-commit'], o['--compatibility-ci']);
  else if (action !== 'status' && action !== 'artifact' && action !== 'verify-compatibility') inspectCompatibility(plan.compatibilityCommit, plan.compatibilityCi);
  const db = await openDatabase(project);
  try {
    if (db.projectId !== project) fail('database-project-mismatch');
    if (action === 'status') {
      const control = await db.doc('geographyControl/current').get();
      return { projectId: project, mode: control.get('mode') ?? null, revision: control.get('revision') ?? null, cloudWrites: 0 };
    }
    if (action === 'artifact') {
      const call = await connect(), cloud = await geographyCloudSnapshot(call), account = cloud.functions.find(f => f.name === 'cleanupOperationReceipts')?.serviceAccount;
      if (!account || o['--runtime-account'] && account !== o['--runtime-account'] || cloud.functions.some(f => f.serviceAccount !== account)) fail('existing-runtime-identity');
      const artifact = prepareGeographyDevArtifact(root, sourcePhase, account); write(o['--output'], artifact.manifest);
      return { projectId: project, sourceCommit: proof.commit, groups: Object.keys(artifact.manifest.functions), cloudWrites: 0 };
    }
    if (action === 'plan') {
      const call = await connect(), before = await geographyCloudSnapshot(call), indexes = await geographyIndexSnapshot(call), inventory = await collectGeographyInventory(db, { sourceCommit: proof.commit });
      if ((await db.doc('geographyControl/current').get()).exists || !inventory.complete || inventory.counts.needsReview) fail('inventory-review-required');
      const body = { kind: 'geography-dev-transition', schemaVersion: 1, projectId: project, sourceCommit: proof.commit,
        compatibilityCommit: o['--compatibility-commit'], compatibilityCi: o['--compatibility-ci'], before, indexes, inventory,
        inventoryDigest: inventory.digest, indexDigest: indexes.digest, parents: await transition.geographyTransitionParents(db),
        runtimeAccount: before.functions.find(f => f.name === 'cleanupOperationReceipts')?.serviceAccount };
      const prepared = validateGeographyDevPlan({ ...body, digest: hash(body) }); write(o['--output'], prepared);
      return { projectId: project, digest: prepared.digest, counts: inventory.counts, indexActions: indexes.actions.length, cloudWrites: 0 };
    }
    const call = await connect({ runtimeAccount: plan.runtimeAccount });
    if (action === 'secret') {
      const path = resolve(o['--key-file'] ?? '');
      if (!o['--key-file'] || basename(path) !== 'geoapify-server-key.txt' || basename(dirname(path)) !== 'local' || basename(dirname(dirname(path))) !== 'docs') fail('approved-key-file-required');
      execFileSync('git', ['check-ignore', '-q', '--', path], { cwd: resolve(dirname(path), '../..'), windowsHide: true });
      const result = await provisionGeographySecret(call, plan.runtimeAccount, path); write(o['--output'], result); return { projectId: project, ...result };
    }
    if (action === 'indexes') { const result = await applyGeographyIndexPlan(plan, call); return { projectId: project, applied: result.applied, ready: result.ready, pending: result.pending }; }
    if (action === 'install') {
      if (!(await geographyIndexSnapshot(call)).ready) fail('indexes-not-ready');
      const fresh = await collectGeographyInventory(db, { sourceCommit: proof.commit });
      if (!fresh.complete || fresh.counts.needsReview || canonical(fresh.rows) !== canonical(plan.inventory.rows)) fail('inventory-drift');
      return await transition.installGeographyTransition(db, plan);
    }
    // An emergency pause must remain available if a deployment proof fails.
    if (action === 'pause') return await transition.changeGeographyMode(db, plan, null, { from: 'active', to: 'paused', revision: Number(o['--revision']) });
    const manifest = read(o['--manifest']);
    const prove = async combined => {
      const secret = combined ? await geographyEnabledSecret(call, plan.runtimeAccount) : null;
      return proveGeographyDeployment(root, call, plan, manifest, { ...(secret ? { secretVersion: secret.version } : {}),
        ...(combined ? { compatibleManifest: read(o['--compatible-manifest']), webManifest: read(o['--web-manifest']) } : {}) });
    };
    if (['verify', 'verify-compatibility'].includes(action)) { const result = await prove(action === 'verify'); write(o['--output'], result); return { projectId: project, phase: result.phase, digest: result.digest, functionsVerified: result.drain.functions.length }; }
    // A fresh, complete cloud/source proof precedes every migration batch.
    // No old proof file or caller-supplied boolean can activate work.
    if (!(await geographyIndexSnapshot(call)).ready) fail('indexes-not-ready');
    await prove(true);
    if (action === 'catalogue') { const result = await transition.planGeographyCatalogue(db, plan); write(o['--output'], result); return { digest: result.digest, pages: result.pages.length, sources: result.pages.reduce((n,p) => n+p.sources.length,0), cloudWrites: 0 }; }
    const catalogue = o['--catalogue'] ? read(o['--catalogue']) : null;
    if (action === 'register') return await transition.registerGeographyCatalogue(db, plan, catalogue);
    if (action === 'activate') return await transition.changeGeographyMode(db, plan, catalogue, { from: 'paused', to: 'active', revision: Number(o['--revision']) });
    if (action === 'finish') return await transition.finishGeographyTransition(db, plan, catalogue);
    const ordinal = Number(o['--ordinal']);
    if (action === 'audit') return await transition.auditGeographyPage(db, plan, catalogue, { ordinal });
    if (action === 'queue') {
      const runtime = geographyQueueRuntime(db);
      return await transition.queueGeographyPage(db, plan, catalogue, runtime, { ordinal });
    }
    fail('unsupported-action');
  } finally { await db.terminate(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) geographyDevMain(process.argv.slice(2))
  .then(value => process.stdout.write(JSON.stringify(value) + '\n')).catch(error => {
    process.stderr.write(/^geography-[a-z0-9-]+$/.test(error.message ?? '') ? error.message + '\n' : 'geography-dev-command-failed\n'); process.exitCode = 1;
  });
