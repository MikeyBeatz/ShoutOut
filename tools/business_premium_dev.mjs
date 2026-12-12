// Selective DEV preparation/evidence. No implicit deployment or data writes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { assertTransitionRelease } from './feed_generation_transition.mjs';
import { verifyRevisionDrain } from './feed_revision_drain.mjs';
import { collectPromoCloud, promoEnvironment, promoHash } from './business_promo_dev.mjs';
import { archiveReleaseConfiguration } from './archive_dev_release.mjs';
import { businessLogoCandidate } from './rules/business_logo_candidate.mjs';
export const premiumProject = 'shoutout-dev-46c81';
export const premiumFunctions = Object.freeze(['createShout', 'cleanupOperationReceipts', 'setBusinessPremium']);
export const branchPremiumFunctions = Object.freeze(['createShout', 'setBusinessPremium']);
function releaseScope(scope) {
  if (!['account', 'branch', 'publication'].includes(scope)) throw Error('premium-invalid-scope');
  if (scope === 'publication') return { names: ['createShout'], field: 'SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE' };
  return scope === 'branch' ? { names: branchPremiumFunctions, field: 'SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE' } :
    { names: premiumFunctions, field: 'SHOUTOUT_BUSINESS_PREMIUM_PHASE' };
}
const phases = ['compatibility', 'active', 'rollback'];
const hash = value => createHash('sha256').update(value).digest('hex');
export function premiumRulesCandidate(config, source) {
  const after = businessLogoCandidate(archiveReleaseConfiguration(config, source, 'active').rules).replaceAll('\r\n', '\n');
  const start = after.indexOf('      // Private manual entitlement:'), end = after.indexOf('      allow get: if verifiedIdentity() &&', start);
  if (start < 0 || end <= start || after.indexOf('      // Private manual entitlement:', start + 1) !== -1) throw Error('premium-rules-source-drift');
  const block = after.slice(start, end);
  if (block.split('\n').length !== 9 || !block.includes("allow list, create, update, delete: if false;")) throw Error('premium-rules-block-drift');
  return { before: after.slice(0, start) + after.slice(end), after, beforeSha256: hash(after.slice(0, start) + after.slice(end)), sha256: hash(after) };
}
export function premiumEnvironment(env, phase) {
  if (!phases.includes(phase) || env?.SHOUTOUT_BUSINESS_PROMO_PHASE !== undefined && env.SHOUTOUT_BUSINESS_PROMO_PHASE !== 'active') throw Error('premium-existing-promo-required');
  // Reuse the existing phase validation and preserve every other SHOUTOUT option.
  return promoEnvironment(env, 'active').split('\n').filter(line => line && !line.startsWith('SHOUTOUT_BUSINESS_PREMIUM_PHASE=') &&
    (env.SHOUTOUT_BUSINESS_PROMO_PHASE !== undefined || !line.startsWith('SHOUTOUT_BUSINESS_PROMO_PHASE=')))
    .concat(`SHOUTOUT_BUSINESS_PREMIUM_PHASE=${phase}`, '').join('\n');
}
export async function collectPremiumCloud(call) {
  const { digest: ignored, ...snapshot } = await collectPromoCloud(call);
  for (const f of snapshot.functions.filter(f => premiumFunctions.includes(f.name))) {
    const iam = await call('GET', `https://run.googleapis.com/v2/${f.service}:getIamPolicy`);
    f.iamSha256 = promoHash({ version: iam.version ?? 1, bindings: (iam.bindings ?? []).map(b => ({ role: b.role,
      members: [...b.members ?? []].sort(), condition: b.condition ?? null })).sort((a,b) => canonical(a).localeCompare(canonical(b))) });
  }
  return { ...snapshot, digest: promoHash(snapshot) };
}
export function assertPremiumRelease(project, proof) {
  if (project !== premiumProject) throw Error('premium-dev-only');
  assertTransitionRelease(project, proof);
  if (!proof.ci.jobs.some(j => j.conclusion === 'success' && j.steps.some(s => s.name === 'Test prepared Business review' && s.conclusion === 'success')))
    throw Error('premium-business-ci-required');
}
export function preparePremiumArtifacts(root, snapshot, phase) {
  if (snapshot.projectId !== premiumProject || !phases.includes(phase) || ['createShout', 'cleanupOperationReceipts'].some(name => snapshot.functions.filter(f => f.name === name).length !== 1) ||
      snapshot.functions.find(f => f.name === 'createShout').env.SHOUTOUT_BUSINESS_PROMO_PHASE !== 'active')
    throw Error('premium-complete-dev-snapshot-required');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const target = resolve(root, `build/business-premium-release-${phase}`); mkdirSync(target, { recursive: true });
  const groups = {};
  for (const name of premiumFunctions) {
    const old = snapshot.functions.find(f => f.name === name) ?? snapshot.functions.find(f => f.name === 'createShout');
    const artifact = prepareFunctionArtifact(root, `functions-premium-${phase}-${name.toLowerCase()}`, 'content.js'), envName = `.env.${premiumProject}`;
    writeFileSync(resolve(artifact.target, envName), premiumEnvironment(old.env, phase));
    const deployConfig = resolve(target, `${name}.firebase.json`);
    writeFileSync(deployConfig, JSON.stringify({ functions: { source: artifact.target, codebase: 'default' } }, null, 2) + '\n');
    groups[name] = { source: artifact.target, deployConfig, names: [name], hashes: Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json', envName]
      .map(file => [file, hash(readFileSync(resolve(artifact.target, file)))])) };
  }
  const rules = premiumRulesCandidate(JSON.parse(readFileSync(resolve(root, 'config/dev.json'), 'utf8')), readFileSync(resolve(root, 'firestore.rules'), 'utf8'));
  const rulesPath = resolve(target, 'firestore.rules'); writeFileSync(rulesPath, rules.after);
  const rulesConfig = resolve(target, 'rules.firebase.json'); writeFileSync(rulesConfig, JSON.stringify({ firestore: { rules: rulesPath } }, null, 2));
  const manifest = { kind: 'business-premium-dev', projectId: premiumProject, phase, sourceCommit: git(['rev-parse', 'HEAD']),
    dirty: git(['status', '--porcelain', '--untracked-files=all']) !== '', snapshotDigest: snapshot.digest, functions: groups,
    rulesPath, rulesConfig, rulesBeforeSha256: rules.beforeSha256, rulesSha256: rules.sha256 };
  writeFileSync(resolve(target, 'manifest.json'), JSON.stringify(manifest, null, 2)); return manifest;
}
export function assertPremiumArtifact(root, manifest, before, proof) {
  assertPremiumRelease(premiumProject, proof);
  if (manifest.dirty || manifest.sourceCommit !== proof.commit || canonical(manifest) !== canonical(preparePremiumArtifacts(root, before, manifest.phase))) throw Error('premium-artifact-drift');
}
export function comparePremiumCloud(before, after, phase, expectedRules = before.rules, scope = 'account') {
  const { names, field } = releaseScope(scope);
  if (before.projectId !== premiumProject || after.projectId !== premiumProject || !phases.includes(phase) ||
      canonical(after.rules) !== canonical(expectedRules) || before.rules['firebase.storage/' + premiumProject + '.firebasestorage.app'] !== after.rules['firebase.storage/' + premiumProject + '.firebasestorage.app'] ||
      canonical(before.jobs) !== canonical(after.jobs) || before.hosting !== after.hosting ||
      after.functions.length !== before.functions.length + (scope === 'account' && !before.functions.some(f => f.name === 'setBusinessPremium') ? 1 : 0)) throw Error('premium-environment-drift');
  if (names.some(name => after.functions.filter(f => f.name === name).length !== 1 || scope !== 'account' && before.functions.filter(f => f.name === name).length !== 1)) throw Error('premium-selected-function-missing');
  for (const f of after.functions) {
    const original = before.functions.find(v => v.name === f.name);
    if (!names.includes(f.name)) { if (canonical(original) !== canonical(f)) throw Error('premium-unrelated-function-drift'); continue; }
    const old = original ?? before.functions.find(v => v.name === 'createShout');
    if (!old || f.state !== 'ACTIVE' || f.runtime !== 'nodejs22' || f.min !== 0 || f.max !== 1 || f.concurrency !== 1 ||
        !['256Mi','256MiB','256M'].includes(f.memory) || f.timeout !== (f.name === 'cleanupOperationReceipts' ? 60 : 15) || f.env[field] !== phase ||
        scope === 'branch' && (old.env.SHOUTOUT_BUSINESS_PREMIUM_PHASE !== 'active' || f.env.SHOUTOUT_BUSINESS_PREMIUM_PHASE !== 'active')) throw Error('premium-profile-drift');
    if (scope === 'publication' && (old.env.SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE !== 'active' ||
        f.env.SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE !== 'active')) throw Error('premium-branch-authority-drift');
    for (const key of ['runtime','memory','min','max','concurrency','timeout','cpu','ingress','serviceAccount','iamSha256'])
      if (canonical(f[key]) !== canonical(old[key])) throw Error('premium-resources-drift');
    if (canonical(f.secrets) !== canonical(original ? old.secrets : [])) throw Error('premium-secrets-drift');
    if (original && f.service !== old.service) throw Error('premium-service-drift');
    const without = env => {
      const values = Object.fromEntries(Object.entries(env).filter(([k]) => k !== field));
      // Functions Framework documents HTTP as the default. The live prover
      // separately verifies both callable entrypoints, triggers and HTTP guards.
      if (['createShout', 'setBusinessPremium'].includes(f.name)) {
        if (![undefined, 'http'].includes(values.FUNCTION_SIGNATURE_TYPE)) throw Error('premium-non-http-callable');
        delete values.FUNCTION_SIGNATURE_TYPE;
      }
      return values;
    };
    const expectedEnv = { ...old.env };
    if (!original) {
      if (expectedEnv.FUNCTION_TARGET !== undefined) expectedEnv.FUNCTION_TARGET = f.name;
      if (expectedEnv.EVENTARC_CLOUD_EVENT_SOURCE !== undefined) {
        const oldSource = expectedEnv.EVENTARC_CLOUD_EVENT_SOURCE;
        if (typeof oldSource !== 'string' || !/^(?:\/\/cloudfunctions\.googleapis\.com\/)?projects\/shoutout-dev-46c81\/locations\/europe-west3\/(?:functions|services)\/createShout$/.test(oldSource)) throw Error('premium-platform-source-invalid');
        expectedEnv.EVENTARC_CLOUD_EVENT_SOURCE = oldSource.slice(0, -'createShout'.length) + f.name;
      }
    }
    if (canonical(without(f.env)) !== canonical(without(expectedEnv))) throw Error('premium-other-environment-drift');
  }
  return true;
}
export async function provePremiumCloud(call, before, manifest, expectedRules = before.rules, { readHttp = fetch, scope = 'account' } = {}) {
  const { names: selected } = releaseScope(scope);
  if (scope === 'branch' && (manifest.kind !== 'business-branch-premium-dev' || canonical(Object.keys(manifest.functions)) !== canonical(selected))) throw Error('premium-branch-manifest-required');
  if (scope === 'publication' && (manifest.kind !== 'business-branch-publication-dev' || canonical(Object.keys(manifest.functions)) !== canonical(selected))) throw Error('premium-publication-manifest-required');
  const after = await collectPremiumCloud(call), httpGuards = [];
  for (const name of scope === 'publication' ? ['createShout'] : ['createShout', 'setBusinessPremium']) {
    const expectedName = `projects/${premiumProject}/locations/europe-west3/functions/${name}`;
    const endpoint = await call('GET', `https://cloudfunctions.googleapis.com/v2/${expectedName}`);
    if (endpoint.name !== expectedName || endpoint.state !== 'ACTIVE' || endpoint.eventTrigger || endpoint.buildConfig?.entryPoint !== name ||
        endpoint.serviceConfig?.revision !== after.functions.find(f => f.name === name)?.revision ||
        ![undefined, 'http'].includes(endpoint.serviceConfig?.environmentVariables?.FUNCTION_SIGNATURE_TYPE)) throw Error('premium-callable-http-required');
    const response = await readHttp(`https://europe-west3-${premiumProject}.cloudfunctions.net/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: {} }), signal: AbortSignal.timeout(30000) }), body = await response.json();
    if (response.status !== 401 || body.error?.status !== 'UNAUTHENTICATED') throw Error('premium-callable-http-guard-required');
    httpGuards.push({ name, revision: endpoint.serviceConfig.revision, actualSignature: endpoint.serviceConfig.environmentVariables?.FUNCTION_SIGNATURE_TYPE ?? null,
      effectiveSignature: 'http', entryPointVerified: true, eventTriggerAbsent: true, unauthenticatedHttpStatus: 401,
      officialSource: 'https://github.com/GoogleCloudPlatform/functions-framework-nodejs#configure-the-functions-framework' });
  }
  comparePremiumCloud(before, after, manifest.phase, expectedRules, scope);
  const services = [], revisions = {}, cache = new Map(), verified = [];
  for (const name of selected) {
    const f = after.functions.find(f => f.name === name), group = manifest.functions[name], s = f.source;
    if (!s?.bucket?.startsWith('gcf-v2-sources-') || !s.generation) throw Error('premium-source-required');
    const sourceKey = canonical(s); let hashes = cache.get(sourceKey);
    if (!hashes) {
      const bytes = await call('GET', `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(s.bucket)}/o/${encodeURIComponent(s.object)}?alt=media&generation=${s.generation}`);
      hashes = JSON.parse(execFileSync('python', ['-c', "import sys,io,zipfile,json,hashlib;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if not n.endswith('/')}))"], { input: bytes, encoding: 'utf8', windowsHide: true, maxBuffer: 2 * 1024 * 1024 }));
      cache.set(sourceKey, hashes);
    }
    for (const [file, digest] of Object.entries(group.hashes)) {
      const matches = Object.keys(hashes).filter(k => k === file || k.endsWith('/' + file));
      if (matches.length !== 1 || hashes[matches[0]] !== digest) throw Error('premium-source-mismatch');
    }
    if (Object.keys(hashes).filter(k => k.endsWith('.js')).length !== Object.keys(group.hashes).filter(k => k.endsWith('.js')).length) throw Error('premium-extra-modules');
    verified.push(name);
    if (!before.functions.some(old => old.name === name)) continue;
    services.push(await call('GET', `https://run.googleapis.com/v2/${f.service}`));
    const rows = []; let token;
    for (let page = 0; ; page++) {
      if (page >= 10) throw Error('premium-revision-budget');
      const value = await call('GET', `https://run.googleapis.com/v2/${f.service}/revisions?pageSize=100${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
      rows.push(...value.revisions ?? []); token = value.nextPageToken; if (!token) break;
    }
    revisions[f.service.split('/').at(-1)] = rows;
  }
  const names = selected.filter(name => before.functions.some(f => f.name === name));
  const drain = verifyRevisionDrain(premiumProject, before.functions, after.functions, services, revisions, names);
  return { projectId: premiumProject, sourceCommit: manifest.sourceCommit, phase: manifest.phase, after, verified, drain, httpGuards, sourceVerified: true, writes: 0 };
}
