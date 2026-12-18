// Selective CLI adapter. Building is local; cloud mutation requires explicit
// apply plus the operator's fresh release/window authorization.
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, mkdirSync, lstatSync, realpathSync, readdirSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {prepareFunctionArtifact, functionDependencyClosure} from './function_artifact.mjs';
import {registrationGuardCandidateEntry} from './registration_guard_release.mjs';
import {registrationDevTarget as target} from '../functions/registration_guard_profile.js';
import {registrationGuardEnvironment as fields} from '../functions/registration_guard_configuration.js';
import {registrationGuardFunction as name, registrationGuardCodebase as codebase, guardBytesHash,
  registrationGuardDeploymentEnvironment, registrationGuardEnvironmentFile, assertRegistrationGuardSource} from './registration_guard_cloud.mjs';
import {registrationGuardRuntimeEnvironment, registrationGuardRuntimeConfiguration} from './registration_guard_cloud.mjs';
import {RegistrationGuardNotSent, registrationTransitionDigest, validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';

const fail = reason => {throw Error('registration-deployment-' + reason);};
const equal = (a, b) => registrationTransitionDigest(a) === registrationTransitionDigest(b);

// This only recognizes a previously proved owned binding. The controller must
// separately prove its exact source/IAM, retired unused installation and closed
// journal before passing previousRegistration; this helper grants no authority.
export function registrationGuardPreservedWorkerEnvironment({environment, previousRegistration, plan, context}) {
  if (!environment || typeof environment !== 'object' || Array.isArray(environment)) fail('worker-environment');
  const preserved = Object.fromEntries(Object.entries(environment).filter(([key]) => key.startsWith('SHOUTOUT_')));
  if (Object.values(preserved).some(value => typeof value !== 'string')) fail('worker-environment');
  const keys = Object.keys(preserved).filter(key => key.startsWith('SHOUTOUT_REGISTRATION_GUARD_'));
  if (previousRegistration === undefined) {
    if (keys.length) fail('worker-existing-guard');
    return preserved;
  }
  if (!previousRegistration || typeof previousRegistration !== 'object' || Array.isArray(previousRegistration) ||
      Object.keys(previousRegistration).sort().join(',') !== 'context,plan') fail('worker-previous-guard');
  let prior, current, observed;
  try {
    prior = registrationGuardRuntimeConfiguration(previousRegistration.plan, previousRegistration.context);
    current = registrationGuardRuntimeConfiguration(plan, context);
    observed = JSON.parse(preserved[fields.config]);
  } catch {fail('worker-previous-guard');}
  if (!equal(previousRegistration.context, context) || prior.policy.keyFingerprint !== current.policy.keyFingerprint ||
      !equal(previousRegistration.plan.target, plan.target) || prior.policy.scopeId === current.policy.scopeId ||
      previousRegistration.plan.createdAt >= plan.createdAt ||
      keys.sort().join(',') !== [fields.config, fields.maintenance].sort().join(',') ||
      preserved[fields.maintenance] !== 'true' || !equal(observed, prior)) fail('worker-previous-guard');
  delete preserved[fields.config];delete preserved[fields.maintenance];
  return preserved;
}
function safeBuild(root, path) {
  const base = realpathSync(root), relative = resolve(path).slice(base.length + 1);
  if (!resolve(path).startsWith(base + sep) || relative.split(sep)[0] !== 'build') fail('path');
  let current = base;
  for (const part of relative.split(sep)) {
    current = resolve(current, part);
    try {if (lstatSync(current).isSymbolicLink()) fail('symlink');} catch (error) {if (error.code !== 'ENOENT') throw error;}
  }
}
export function prepareRegistrationGuardDeployment({root, plan, manifest, context}) {
  validateRegistrationGuardTransitionPlan(plan);
  if (manifest?.projectId !== target.projectId || manifest.sourceCommit !== plan.release.sourceCommit ||
      manifest.entry !== registrationGuardCandidateEntry || registrationTransitionDigest(manifest) !== plan.release.artifactDigest) fail('manifest');
  const directory = 'registration-guard-deployment', path = resolve(root, 'build', directory), config = path + '.firebase.json';
  safeBuild(root, path);safeBuild(root, config);
  // Refuse stale/foreign files before the shared builder can remove anything.
  try {for (const row of readdirSync(path, {withFileTypes: true})) {
    if (row.isSymbolicLink() || !(row.isFile() && (Object.hasOwn(manifest.files, row.name) || row.name === `.env.${target.projectId}`) ||
        row.isDirectory() && row.name === 'node_modules')) fail('directory-entry');
  }} catch (error) {if (error.code !== 'ENOENT') throw error;}
  const environment = registrationGuardDeploymentEnvironment(plan, context);
  prepareFunctionArtifact(root, directory, registrationGuardCandidateEntry);
  const hashes = Object.fromEntries(Object.keys(manifest.files).map(file => [file, guardBytesHash(readFileSync(resolve(path, file)))]));
  for (const [file, hash] of Object.entries(manifest.files)) if (hashes[file] !== hash) fail('source-bytes');
  writeFileSync(resolve(path, `.env.${target.projectId}`), registrationGuardEnvironmentFile(environment), {mode: 0o600});
  hashes[`.env.${target.projectId}`] = guardBytesHash(readFileSync(resolve(path, `.env.${target.projectId}`)));
  assertRegistrationGuardSource(hashes, manifest, environment);
  mkdirSync(resolve(root, 'build'), {recursive: true});
  writeFileSync(config, JSON.stringify({functions: {source: path, codebase}}, null, 2) + '\n');
  return {source: path, config, selector: `functions:${codebase}:${name}`, hashes, digest: registrationTransitionDigest(hashes)};
}
export function createRegistrationGuardDeployment({root, manifest, context, apply = false, authorize, exec = execFileSync, clock = Date.now}) {
  if (typeof apply !== 'boolean') fail('apply');
  return {async mutate(command, plan) {
    if (!apply || typeof authorize !== 'function') throw new RegistrationGuardNotSent('deployment-disabled');
    let args, timeout;
    try {
      validateRegistrationGuardTransitionPlan(plan);
      if (!['stage', 'remove-endpoint'].includes(command)) fail('command');
      if (process.versions.node.split('.')[0] !== '22' || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST ||
          process.env.FUNCTIONS_EMULATOR === 'true' || process.env.FIREBASE_DEBUG_MODE === 'true' || process.env.FIREBASE_DEBUG_FEATURES) fail('runtime-target');
      const cli = resolve(root, 'tools/node_modules/firebase-tools/lib/bin/firebase.js');
      if (!lstatSync(cli).isFile()) fail('cli');
      if (command === 'stage') {
        const bundle = prepareRegistrationGuardDeployment({root, plan, manifest, context});
        // Installation is a separate, explicit preparation step, never an
        // implicit network call inside the exclusive administration window.
        const dependency = resolve(bundle.source, 'node_modules/firebase-functions/package.json');
        if (JSON.parse(readFileSync(dependency, 'utf8')).version !== '7.4.0') fail('dependencies');
        timeout = plan.expiresAt - clock();if (!Number.isSafeInteger(timeout) || timeout <= 0) fail('expired');
        args = [cli, 'deploy', '--only', bundle.selector, '--config', bundle.config, '--project', target.projectId, '--non-interactive'];
      } else {
        timeout = 20 * 60 * 1000;
        args = [cli, 'functions:delete', name, '--region', target.region, '--project', target.projectId, '--force', '--non-interactive'];
      }
      await authorize(command, plan);
      if (command === 'stage') {timeout = plan.expiresAt - clock();if (!Number.isSafeInteger(timeout) || timeout <= 0) fail('expired');}
    } catch {throw new RegistrationGuardNotSent('deployment-preflight');}
    // Once the CLI starts, any error is uncertain. No retry or "not sent"
    // claim: the window journal must reconcile actual cloud metadata.
    try {exec(process.execPath, args, {cwd: root, windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024, stdio: 'pipe'});}
    catch {throw Error('registration-deployment-unconfirmed');}
  }};
}
// Reuse existing worker/codebase and preserve all current SHOUTOUT switches.
// This only prepares files. It does not update a schedule, resource or secret.
export function prepareRegistrationGuardMaintenanceArtifacts({root, plan, context, workers, previousRegistration}) {
  const names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
  if (!Array.isArray(workers) || workers.length !== 2 || names.some(name => workers.filter(row => row.name === name).length !== 1)) fail('worker-baseline');
  return workers.map(worker => {
    const s = worker.serviceConfig;
    if (worker.state !== 'ACTIVE' || worker.runtime !== 'nodejs22' || !s || s.availableCpu !== '1' ||
        !['256Mi', '256M', '256MiB'].includes(s.availableMemory) || (s.minInstanceCount ?? 0) !== 0 || s.maxInstanceCount !== 1 ||
        s.maxInstanceRequestConcurrency !== 1 || s.timeoutSeconds !== 60 ||
        !s.environmentVariables?.SHOUTOUT_ARCHIVE_RELEASE_PHASE) fail('worker-resources');
    const directory = 'registration-maintenance-' + worker.name.toLowerCase(), path = resolve(root, 'build', directory), config = path + '.firebase.json';
    safeBuild(root, path);safeBuild(root, config);
    const allowedFiles = new Set([...functionDependencyClosure('account_deletion_dev.js', file => readFileSync(resolve(root, 'functions', file), 'utf8')),
      'package.json', 'package-lock.json', `.env.${target.projectId}`]);
    try {for (const row of readdirSync(path, {withFileTypes: true})) {
      if (row.isSymbolicLink() || !(row.isFile() && allowedFiles.has(row.name) || row.isDirectory() && row.name === 'node_modules')) fail('worker-directory-entry');
    }} catch (error) {if (error.code !== 'ENOENT') throw error;}
    const artifact = prepareFunctionArtifact(root, directory, 'account_deletion_dev.js');
    if (artifact.files.includes(registrationGuardCandidateEntry)) fail('worker-entry');
    const previous = registrationGuardPreservedWorkerEnvironment({environment: s.environmentVariables, previousRegistration, plan, context});
    const environment = {...previous, ...registrationGuardRuntimeEnvironment(plan, context, {maintenance: true})};
    if (s.secretVolumes?.length) fail('worker-secret-volume');
    for (const secret of s.secretEnvironmentVariables ?? []) {
      if (!/^[A-Z][A-Z0-9_]+$/.test(secret.key ?? '') || !/^[A-Za-z0-9_-]+$/.test(secret.secret ?? '') ||
          ![target.projectId, target.number].includes(String(secret.projectId)) || !/^[1-9][0-9]*$/.test(secret.version ?? '')) fail('worker-secret-binding');
      environment[`FIREBASE_SECRET_REF_${secret.key}`] = `${secret.secret}:${secret.version}`;
    }
    const envName = `.env.${target.projectId}`;writeFileSync(resolve(path, envName), registrationGuardEnvironmentFile(environment), {mode: 0o600});
    writeFileSync(config, JSON.stringify({functions: {source: path, codebase: 'default'}}, null, 2) + '\n');
    const files = [...artifact.files, 'package.json', 'package-lock.json', envName];
    return {name: worker.name, source: path, config, selector: `functions:${worker.name}`,
      hashes: Object.fromEntries(files.map(file => [file, guardBytesHash(readFileSync(resolve(path, file)))])),
      baselineDigest: registrationTransitionDigest(worker)};
  });
}
