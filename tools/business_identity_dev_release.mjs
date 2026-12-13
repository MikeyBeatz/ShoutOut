// Selective artifact and cloud proof. No implicit deployment or data mutation.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';
import { identityTransitionProject as project, identityTransitionHash as hash } from '../functions/business_identity_transition.js';
import { collectPremiumCloud, assertPremiumRelease } from './business_premium_dev.mjs';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { verifyRevisionDrain } from './feed_revision_drain.mjs';
import { branchPremiumRulesCandidate } from './rules/business_branch_premium_candidate.mjs';
export const identityFunctions = Object.freeze(['reviewBusinessApplication', 'correctBusinessIdentity', 'cleanupOperationReceipts', 'accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev']);
const phases = ['paused', 'active', 'rollback'];
const phaseField = 'SHOUTOUT_BUSINESS_IDENTITY_PHASE', digestField = 'SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST';
const bytesHash = value => createHash('sha256').update(value).digest('hex');
export async function collectIdentityCloud(call) {
  const { digest: ignored, ...body } = await collectPremiumCloud(call);
  for (const f of body.functions.filter(f => identityFunctions.includes(f.name))) {
    const endpoint = await call('GET', `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/europe-west3/functions/${f.name}`);
    f.entryPoint = endpoint.buildConfig?.entryPoint ?? null;
    const trigger = endpoint.eventTrigger;
    f.trigger = trigger ? { eventType: trigger.eventType ?? null, triggerRegion: trigger.triggerRegion ?? null, eventFilters: trigger.eventFilters ?? {},
      serviceAccountEmail: trigger.serviceAccountEmail ?? null, retryPolicy: trigger.retryPolicy ?? 'RETRY_POLICY_DO_NOT_RETRY', channel: trigger.channel ?? null } : null;
    const iam = await call('GET', `https://run.googleapis.com/v2/${f.service}:getIamPolicy`);
    f.iamSha256 = hash({ version: iam.version ?? 1, bindings: (iam.bindings ?? []).map(b => ({ role: b.role, members: [...b.members ?? []].sort(),
      condition: b.condition ?? null })).sort((a, b) => canonical(a).localeCompare(canonical(b))) });
  }
  return { ...body, digest: hash(body) };
}
export function identityEnvironment(env, phase, digest) {
  if (!phases.includes(phase) || !/^[a-f0-9]{64}$/.test(digest ?? '') || env?.SHOUTOUT_ARCHIVE_RELEASE_PHASE !== 'active' ||
      ![undefined, 'off', ...phases].includes(env[phaseField])) throw Error('identity-release-existing-environment-required');
  const result = { ...Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('SHOUTOUT_'))), [phaseField]: phase, [digestField]: digest };
  return Object.entries(result).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => {
    if (!/^[A-Z0-9_]+$/.test(key) || typeof value !== 'string' || /[\r\n]/.test(value)) throw Error('identity-release-unsafe-environment');
    return `${key}=${JSON.stringify(value)}`;
  }).join('\n') + '\n';
}
export function prepareIdentityArtifacts(root, before, phase, planDigest) {
  const { digest, ...body } = before ?? {};
  if (body.projectId !== project || digest !== hash(body) || !phases.includes(phase) ||
      identityFunctions.filter(n => n !== 'correctBusinessIdentity').some(n => body.functions.filter(f => f.name === n).length !== 1)) throw Error('identity-release-complete-baseline-required');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const directory = resolve(root, `build/business-identity-release-${phase}`); mkdirSync(directory, { recursive: true });
  const groups = {};
  for (const name of identityFunctions) {
    const old = before.functions.find(f => f.name === name) ?? before.functions.find(f => f.name === 'reviewBusinessApplication');
    if (old.runtime !== 'nodejs22' || old.state !== 'ACTIVE' || old.cpu !== '1' || old.min !== 0 || old.max !== 1 || old.concurrency !== 1 ||
        !['256Mi', '256M', '256MiB'].includes(old.memory) || old.timeout !== (['cleanupOperationReceipts', 'accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].includes(name) ? 60 : 15)) throw Error('identity-release-existing-resources-required');
    const entry = name.endsWith('Dev') ? 'account_deletion_dev.js' : 'content.js';
    const artifact = prepareFunctionArtifact(root, `functions-business-identity-${phase}-${name.toLowerCase()}`, entry);
    const envName = `.env.${project}`; writeFileSync(resolve(artifact.target, envName), identityEnvironment(old.env, phase, planDigest));
    const config = resolve(directory, `${name}.firebase.json`); writeFileSync(config, JSON.stringify({ functions: { source: artifact.target, codebase: 'default' } }, null, 2) + '\n');
    groups[name] = { source: artifact.target, deployConfig: config, names: [name], hashes: Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json', envName]
      .map(file => [file, bytesHash(readFileSync(resolve(artifact.target, file)))])) };
  }
  const rules = branchPremiumRulesCandidate(JSON.parse(readFileSync(resolve(root, 'config/dev.json'), 'utf8')), readFileSync(resolve(root, 'firestore.rules'), 'utf8'));
  const rulesPath = resolve(directory, 'firestore.rules'); writeFileSync(rulesPath, rules);
  const rulesConfig = resolve(directory, 'rules.firebase.json'); writeFileSync(rulesConfig, JSON.stringify({ firestore: { rules: rulesPath } }, null, 2) + '\n');
  const value = { kind: 'business-identity-dev-release', projectId: project, sourceCommit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain', '--untracked-files=all') !== '',
    phase, planDigest, beforeDigest: before.digest, functions: groups, rulesPath, rulesConfig, rulesSha256: bytesHash(rules) };
  const result = { ...value, digest: hash(value) }; writeFileSync(resolve(directory, 'manifest.json'), JSON.stringify(result, null, 2) + '\n'); return result;
}
export function assertIdentityArtifact(root, manifest, before, proof, digest) {
  assertPremiumRelease(project, proof);
  const { digest: actual, ...body } = manifest ?? {};
  if (actual !== digest || actual !== hash(body) || manifest.dirty || manifest.sourceCommit !== proof.commit ||
      !phases.includes(manifest.phase) || canonical(Object.keys(manifest.functions ?? {})) !== canonical(identityFunctions)) throw Error('identity-release-artifact-changed');
  const directory = resolve(root, `build/business-identity-release-${manifest.phase}`);
  for (const name of identityFunctions) {
    const group = manifest.functions[name], target = resolve(root, `build/functions-business-identity-${manifest.phase}-${name.toLowerCase()}`);
    if (group.source !== target || group.deployConfig !== resolve(directory, `${name}.firebase.json`) || canonical(group.names) !== canonical([name]) ||
        canonical(JSON.parse(readFileSync(group.deployConfig, 'utf8'))) !== canonical({ functions: { source: target, codebase: 'default' } })) throw Error('identity-release-artifact-scope');
    for (const [file, digest] of Object.entries(group.hashes)) {
      if (!/^[A-Za-z0-9_.-]+$/.test(file) || bytesHash(readFileSync(resolve(target, file))) !== digest) throw Error('identity-release-artifact-bytes');
    }
    if (canonical(readdirSync(target, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name).sort()) !== canonical(Object.keys(group.hashes).sort())) throw Error('identity-release-artifact-extra-file');
  }
  if (manifest.rulesPath !== resolve(directory, 'firestore.rules') || manifest.rulesConfig !== resolve(directory, 'rules.firebase.json') ||
      bytesHash(readFileSync(manifest.rulesPath)) !== manifest.rulesSha256 ||
      canonical(JSON.parse(readFileSync(manifest.rulesConfig, 'utf8'))) !== canonical({ firestore: { rules: manifest.rulesPath } }) ||
      canonical(manifest) !== canonical(prepareIdentityArtifacts(root, before, manifest.phase, manifest.planDigest))) throw Error('identity-release-artifact-changed');
}
function normalizedEnv(env, name, templateName = name) {
  const result = { ...env }; delete result[phaseField]; delete result[digestField];
  if (['correctBusinessIdentity', 'reviewBusinessApplication'].includes(name)) {
    if (![undefined, 'http'].includes(result.FUNCTION_SIGNATURE_TYPE)) throw Error('identity-release-callable-signature');
    delete result.FUNCTION_SIGNATURE_TYPE;
  }
  if (name !== templateName) {
    if (result.FUNCTION_TARGET !== undefined) result.FUNCTION_TARGET = name;
    if (result.EVENTARC_CLOUD_EVENT_SOURCE !== undefined) {
      if (!result.EVENTARC_CLOUD_EVENT_SOURCE.endsWith('/' + templateName)) throw Error('identity-release-platform-source');
      result.EVENTARC_CLOUD_EVENT_SOURCE = result.EVENTARC_CLOUD_EVENT_SOURCE.slice(0, -templateName.length) + name;
    }
  }
  return result;
}
export function compareIdentityCloud(before, after, phase, planDigest, expectedRules = before.rules) {
  if (before.projectId !== project || after.projectId !== project || !phases.includes(phase) ||
      canonical(after.jobs) !== canonical(before.jobs) || canonical(after.rules) !== canonical(expectedRules) ||
      canonical(Object.keys(expectedRules).sort()) !== canonical(Object.keys(before.rules).sort()) ||
      expectedRules[`firebase.storage/${project}.firebasestorage.app`] !== before.rules[`firebase.storage/${project}.firebasestorage.app`] || after.hosting !== before.hosting ||
      after.functions.length !== before.functions.length + (before.functions.some(f => f.name === 'correctBusinessIdentity') ? 0 : 1)) throw Error('identity-release-environment-drift');
  for (const name of identityFunctions) if (after.functions.filter(f => f.name === name).length !== 1) throw Error('identity-release-function-missing');
  for (const f of after.functions) {
    const original = before.functions.find(v => v.name === f.name);
    if (!identityFunctions.includes(f.name)) { if (canonical(original) !== canonical(f)) throw Error('identity-release-unrelated-function-drift'); continue; }
    const old = original ?? before.functions.find(v => v.name === 'reviewBusinessApplication');
    if (f.state !== 'ACTIVE' || f.env[phaseField] !== phase || f.env[digestField] !== planDigest || f.runtime !== 'nodejs22' || f.cpu !== '1' ||
        f.min !== 0 || f.max !== 1 || f.concurrency !== 1 || !['256Mi', '256MiB', '256M'].includes(f.memory) ||
        f.entryPoint !== f.name || f.timeout !== (['cleanupOperationReceipts', 'accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].includes(f.name) ? 60 : 15)) throw Error('identity-release-profile-drift');
    for (const key of ['runtime', 'cpu', 'memory', 'min', 'max', 'concurrency', 'timeout', 'ingress', 'serviceAccount', 'secrets', 'iamSha256', 'trigger'])
      if (canonical(f[key]) !== canonical(old[key])) throw Error('identity-release-resource-drift');
    if (original && f.service !== old.service || canonical(normalizedEnv(f.env, f.name)) !== canonical(normalizedEnv(old.env, f.name, old.name))) throw Error('identity-release-other-environment-drift');
  }
  return true;
}
export async function proveIdentityCloud(call, before, manifest, { readHttp = fetch, expectedRules = before.rules } = {}) {
  if (manifest?.projectId !== project || manifest.kind !== 'business-identity-dev-release' || manifest.dirty ||
      canonical(Object.keys(manifest.functions)) !== canonical(identityFunctions)) throw Error('identity-release-manifest-required');
  const after = await collectIdentityCloud(call); compareIdentityCloud(before, after, manifest.phase, manifest.planDigest, expectedRules);
  const ruleset = await call('GET', `https://firebaserules.googleapis.com/v1/${after.rules['cloud.firestore']}`);
  if (ruleset.source?.files?.length !== 1 || bytesHash(ruleset.source.files[0].content) !== manifest.rulesSha256) throw Error('identity-release-rules-source-mismatch');
  const checked = [], services = [], revisions = {}, cache = new Map(), httpGuards = [];
  for (const name of identityFunctions) {
    const f = after.functions.find(v => v.name === name), group = manifest.functions[name], s = f.source;
    if (!s?.bucket?.startsWith('gcf-v2-sources-') || !s.generation) throw Error('identity-release-source-required');
    const cacheKey = canonical(s); let hashes = cache.get(cacheKey);
    if (!hashes) {
      const bytes = await call('GET', `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(s.bucket)}/o/${encodeURIComponent(s.object)}?alt=media&generation=${s.generation}`);
      hashes = JSON.parse(execFileSync('python', ['-c', "import sys,io,zipfile,json,hashlib;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if not n.endswith('/')}))"], { input: bytes, encoding: 'utf8', windowsHide: true, maxBuffer: 2 * 1024 * 1024 }));
      cache.set(cacheKey, hashes);
    }
    for (const [file, digest] of Object.entries(group.hashes)) {
      const matches = Object.keys(hashes).filter(k => k === file || k.endsWith('/' + file));
      if (matches.length !== 1 || hashes[matches[0]] !== digest) throw Error('identity-release-deployed-source-mismatch');
    }
    if (Object.keys(hashes).filter(k => k.endsWith('.js')).length !== Object.keys(group.hashes).filter(k => k.endsWith('.js')).length) throw Error('identity-release-extra-modules');
    checked.push(name);
    if (['correctBusinessIdentity', 'reviewBusinessApplication'].includes(name)) {
      const endpoint = await call('GET', `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/europe-west3/functions/${name}`);
      if (endpoint.eventTrigger || endpoint.buildConfig?.entryPoint !== name || endpoint.serviceConfig?.revision !== f.revision ||
          ![undefined, 'http'].includes(endpoint.serviceConfig?.environmentVariables?.FUNCTION_SIGNATURE_TYPE)) throw Error('identity-release-callable-required');
      const response = await readHttp(`https://europe-west3-${project}.cloudfunctions.net/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: {} }), signal: AbortSignal.timeout(30000) });
      if (response.status !== 401 || (await response.json()).error?.status !== 'UNAUTHENTICATED') throw Error('identity-release-http-guard-required');
      httpGuards.push({ name, status: 401, revision: f.revision });
    }
    if (!before.functions.some(v => v.name === name)) continue;
    services.push(await call('GET', `https://run.googleapis.com/v2/${f.service}`)); const values = []; let token;
    for (let page = 0; ; page++) {
      if (page >= 10) throw Error('identity-release-revision-budget');
      const result = await call('GET', `https://run.googleapis.com/v2/${f.service}/revisions?pageSize=100${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
      values.push(...result.revisions ?? []); token = result.nextPageToken; if (!token) break;
    }
    revisions[f.service.split('/').at(-1)] = values;
  }
  const existing = identityFunctions.filter(name => before.functions.some(f => f.name === name));
  const drain = verifyRevisionDrain(project, before.functions, after.functions, services, revisions, existing);
  return { kind: 'business-identity-deployed-proof', projectId: project, sourceCommit: manifest.sourceCommit, phase: manifest.phase, planDigest: manifest.planDigest,
    manifestDigest: manifest.digest, beforeDigest: before.digest, rulesVerified: true, after, checked, httpGuards, drain, cloudWrites: 0 };
}
