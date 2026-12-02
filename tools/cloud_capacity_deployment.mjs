import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { capacityProjectId, capacityEndpoints, capacityReleasePhase } from '../functions/capacity_profile.js';
import { capacityProjectNumber } from './cloud_capacity_live.mjs';
import { capacityManagementBinding } from './cloud_capacity_management.mjs';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { digestCapacity, verifyCapacityDigest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const p = capacityProjectId, n = capacityProjectNumber;
const inside = (root, path) => { const name = relative(resolve(root, 'build'), path); check(name && !name.startsWith('..') && !isAbsolute(name), 'capacity-build-path-required'); return path; };
function exactCheckout(root, source) {
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  check(git(['rev-parse', 'HEAD']) === source && git(['status', '--porcelain', '--untracked-files=all']) === '', 'capacity-artifact-clean-exact-checkout-required');
}
export function prepareCapacityServerArtifact(root, proof, { appId, uidPrefix } = {}) {
  const binding = capacityManagementBinding(proof);
  exactCheckout(root, proof.commit);
  check(new RegExp(`^1:${n}:web:[a-f0-9]{20,40}$`).test(appId ?? '') && /^cap_[a-f0-9]{12}_$/.test(uidPrefix ?? ''), 'capacity-artifact-app-binding-required');
  const entry = readFileSync(resolve(root, 'functions/capacity_host.js'), 'utf8').replace(/\/\/[^\n]*/g, '');
  const exported = [];
  const remaining = entry.replace(/export\s*\{([^}]+)\}\s*from\s*['"]\.\/[a-z_]+\.js['"]\s*;/g, (_all, names) => {
    exported.push(...names.split(',').map(name => name.trim()).filter(Boolean)); return '';
  });
  check(!remaining.trim() && new Set(exported).size === 8 && hash([...exported].sort()) === hash([...capacityEndpoints].sort()), 'capacity-artifact-exact-eight-exports-required');
  const { target, files } = prepareFunctionArtifact(root, 'capacity-functions-' + proof.commit.slice(0, 12), 'capacity_host.js');
  const sourceNames = [...files, 'package-lock.json'];
  for (const name of sourceNames) writeFileSync(resolve(target, name), readFileSync(resolve(target, name), 'utf8').replaceAll('\r\n', '\n'));
  const sourceProof = {};
  for (const name of sourceNames) {
    const actual = readFileSync(resolve(target, name), 'utf8');
    const committed = execFileSync('git', ['show', `${proof.commit}:functions/${name}`], { cwd: root, encoding: 'utf8', windowsHide: true }).replaceAll('\r\n', '\n');
    check(actual === committed, 'capacity-artifact-source-not-committed'); sourceProof[name] = hash(actual);
  }
  const committedPackage = JSON.parse(execFileSync('git', ['show', `${proof.commit}:functions/package.json`], { cwd: root, encoding: 'utf8', windowsHide: true }));
  const expectedPackage = { ...committedPackage, main: 'capacity_host.js' }; delete expectedPackage.scripts;
  check(hash(JSON.parse(readFileSync(resolve(target, 'package.json'), 'utf8'))) === hash(expectedPackage), 'capacity-artifact-package-not-committed');
  const directory = inside(root, resolve(root, 'build', 'capacity-deployment-' + proof.commit.slice(0, 12))); mkdirSync(directory, { recursive: true });
  const env = { SHOUTOUT_CAPACITY_SOURCE: proof.commit, SHOUTOUT_CAPACITY_PROJECT_NUMBER: n, SHOUTOUT_CAPACITY_APP_ID: appId, SHOUTOUT_CAPACITY_UID_PREFIX: uidPrefix };
  const envName = '.env.' + p;
  writeFileSync(resolve(target, envName), Object.entries(env).map(([key, value]) => key + '=' + value).join('\n') + '\n');
  const config = { functions: [{ source: relative(directory, target).split(sep).join('/'), codebase: 'capacity',
    ignore: ['node_modules', '.git', '*.log'] }] };
  writeFileSync(resolve(directory, 'firebase.json'), JSON.stringify(config, null, 2) + '\n');
  const fingerprints = Object.fromEntries([...sourceNames, 'package.json', envName].map(name => [name, hash(readFileSync(resolve(target, name), 'utf8'))]));
  const plan = digestCapacity({ v: 1, source: proof.commit, projectId: p, projectNumber: n, bindingDigest: binding.digest, appId, uidPrefix,
    artifact: relative(root, target).split(sep).join('/'), config: relative(root, resolve(directory, 'firebase.json')).split(sep).join('/'),
    fingerprints, sourceProof, configHash: hash(config), endpoints: capacityEndpoints, only: 'functions:capacity', sourcePhase: capacityReleasePhase,
    runtimeAccount: `capacity-runtime@${p}.iam.gserviceaccount.com`, scheduler: false, hosting: false });
  writeFileSync(resolve(directory, 'plan.json'), JSON.stringify(plan, null, 2) + '\n'); return plan;
}
export function verifyCapacityServerArtifact(root, plan, proof) {
  verifyCapacityDigest(plan); const binding = capacityManagementBinding(proof);
  exactCheckout(root, proof.commit);
  check(plan.source === proof.commit && plan.bindingDigest === binding.digest && plan.projectId === p && plan.projectNumber === n &&
    hash(plan.endpoints) === hash(capacityEndpoints) && plan.only === 'functions:capacity' && !plan.scheduler && !plan.hosting, 'capacity-deploy-plan-mismatch');
  const artifact = inside(root, resolve(root, plan.artifact)), configPath = inside(root, resolve(root, plan.config));
  check(hash(JSON.parse(readFileSync(configPath, 'utf8'))) === plan.configHash, 'capacity-deploy-config-changed');
  for (const [name, fingerprint] of Object.entries(plan.fingerprints)) check(!name.includes('/') && !name.includes('\\') &&
    existsSync(resolve(artifact, name)) && hash(readFileSync(resolve(artifact, name), 'utf8')) === fingerprint, 'capacity-deploy-artifact-changed');
  check(readdirSync(artifact).every(name => Object.hasOwn(plan.fingerprints, name) || name === 'node_modules'), 'capacity-deploy-unexpected-file');
  return { artifact, configPath, source: plan.source, target: p };
}
export function verifyCapacityFunctionInventory(plan, functions, { requireActive = true } = {}) {
  verifyCapacityDigest(plan);
  check(plan.projectId === p && plan.projectNumber === n && Array.isArray(functions) && functions.length === 8, 'capacity-function-inventory-count');
  const names = new Set();
  for (const fn of functions) {
    const name = verifyCapacityFunctionDescriptor(plan, fn, { requireActive }); names.add(name);
  }
  check(names.size === 8, 'capacity-function-inventory-duplicate');
  return { source: plan.source, projectId: p, functions: 8, exactResourcesVerified: true, extraFunctions: 0 };
}
export function verifyCapacityFunctionDescriptor(plan, fn, { requireActive = true } = {}) {
    verifyCapacityDigest(plan);
    check(plan.projectId === p && plan.projectNumber === n, 'capacity-function-target-required');
    const name = fn.name?.split('/').at(-1);
    const s = fn.serviceConfig, b = fn.buildConfig, e = s?.environmentVariables;
    check(capacityEndpoints.includes(name) && fn.name === `projects/${p}/locations/europe-west3/functions/${name}` &&
      (!requireActive || fn.state === 'ACTIVE') && b?.runtime === 'nodejs22' && b.entryPoint === name &&
      s.serviceAccountEmail === `capacity-runtime@${p}.iam.gserviceaccount.com` &&
      ['512Mi', '512MiB', '512M'].includes(s.availableMemory) && Number(s.availableCpu) === 1 && s.timeoutSeconds === 15 &&
      (s.minInstanceCount ?? 0) === 0 && s.maxInstanceCount === (name === 'getFeedPage' ? 5 : 2) && s.maxInstanceRequestConcurrency === 8 &&
      e?.SHOUTOUT_CAPACITY_SOURCE === plan.source && e.SHOUTOUT_CAPACITY_PROJECT_NUMBER === n &&
      e.SHOUTOUT_CAPACITY_APP_ID === plan.appId && e.SHOUTOUT_CAPACITY_UID_PREFIX === plan.uidPrefix &&
      e.GCLOUD_PROJECT === p && e.FIREBASE_CONFIG === JSON.stringify({ projectId: p }), 'capacity-function-resource-or-source-mismatch');
    const mounted = s.secretEnvironmentVariables ?? [];
    const expected = ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY';
    check(mounted.length === 1 && mounted[0].key === expected && mounted[0].secret === expected &&
      [p, n].includes(mounted[0].projectId) && String(mounted[0].version) === '1', 'capacity-function-secret-mismatch');
    return name;
}
