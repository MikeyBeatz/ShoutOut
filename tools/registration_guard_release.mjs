// Backend candidate artifact/release gate. No deployment, credentials or Auth
// mutation. The manifest explicitly cannot authorize a live deployment.
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, readdirSync, lstatSync, realpathSync, mkdirSync} from 'node:fs';
import {resolve, sep, basename} from 'node:path';
import {createHash} from 'node:crypto';
import {prepareFunctionArtifact, functionDependencyClosure} from './function_artifact.mjs';
import {registrationDevTarget, registrationDevResources} from '../functions/registration_guard_profile.js';
import {digest} from './registration_protection_state.mjs';

export const registrationGuardCandidateEntry = 'registration_guard_entry.js';
const entry = registrationGuardCandidateEntry, directory = 'registration-guard-candidate';
const fail = reason => {throw Error('registration-release-' + reason);};
const hash = data => createHash('sha256').update(data).digest('hex');
const lf = text => text.replace(/\r\n/g, '\n');
const existing = path => {try {return lstatSync(path);} catch (error) {if (error.code === 'ENOENT') return null;throw error;}};
function git(root, args, exec) {
  try {return exec('git', args, {cwd: root, encoding: 'utf8', windowsHide: true});} catch {fail('git-unavailable');}
}
function source(root, expected, exec) {
  const head = git(root, ['rev-parse', 'HEAD'], exec).trim();
  if (!/^[a-f0-9]{40}$/.test(head) || expected && head !== expected || git(root, ['status', '--porcelain', '--untracked-files=all'], exec).trim()) fail('clean-exact-source');
  return head;
}
function fingerprints(path) {
  if (lstatSync(path).isSymbolicLink() || !lstatSync(path).isDirectory()) fail('artifact-directory');
  const result = {};
  for (const file of readdirSync(path, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
    if (file.isSymbolicLink() || file.isDirectory() && file.name !== 'node_modules') fail('artifact-entry');
    if (file.name === 'node_modules' && file.isDirectory()) continue;
    if (!file.isFile()) fail('artifact-entry');
    result[file.name] = hash(readFileSync(resolve(path, file.name)));
  }
  return result;
}
function underBuild(root, path) {
  const build = realpathSync(resolve(root, 'build')), actual = realpathSync(path);
  if (lstatSync(resolve(root, 'build')).isSymbolicLink() || !build.startsWith(realpathSync(root) + sep) ||
      !actual.startsWith(build + sep) || lstatSync(path).isSymbolicLink()) fail('artifact-outside-build');
  return actual;
}
function expectedFiles(root, head, exec) {
  const blobs = new Map();
  const read = name => {if (!blobs.has(name)) blobs.set(name, git(root, ['show', `${head}:functions/${name}`], exec));return blobs.get(name);};
  return {read, files: [...functionDependencyClosure(entry, read), 'package.json', 'package-lock.json'].sort()};
}
function verifyBytes(root, head, path, exec, expected = expectedFiles(root, head, exec)) {
  const actual = fingerprints(path);
  if (JSON.stringify(Object.keys(actual).sort()) !== JSON.stringify(expected.files)) fail('artifact-file-set');
  for (const file of expected.files) {
    let text = expected.read(file);
    if (file === 'package.json') {const pkg = JSON.parse(text);pkg.main = entry;delete pkg.scripts;text = JSON.stringify(pkg, null, 2) + '\n';}
    if (lf(readFileSync(resolve(path, file), 'utf8')) !== lf(text)) fail('artifact-source-bytes');
  }
  return actual;
}
export function prepareRegistrationGuardCandidate({root, exec = execFileSync}) {
  const head = source(root, undefined, exec);
  const build = resolve(root, 'build'), candidate = resolve(build, directory), manifestPath = resolve(build, directory + '.manifest.json');
  mkdirSync(build, {recursive: true});
  if (lstatSync(build).isSymbolicLink() || !realpathSync(build).startsWith(realpathSync(root) + sep)) fail('artifact-outside-build');
  if (existing(candidate)) {underBuild(root, candidate);fingerprints(candidate);}
  if (existing(manifestPath)) underBuild(root, manifestPath);
  const {target: path} = prepareFunctionArtifact(root, directory, entry);
  underBuild(root, path);
  const files = verifyBytes(root, head, path, exec);
  const manifest = {version: 1, mode: 'inactive-candidate', deployable: false, projectId: registrationDevTarget.projectId,
    sourceCommit: head, entry, resources: registrationDevResources, files};
  if (basename(manifestPath) !== directory + '.manifest.json') fail('manifest-path');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', {mode: 0o600});
  return {manifestPath, directory: path, manifest};
}
function candidate({root, manifestPath, artifactDirectory, sourceCommit, exec}) {
  if (!/^[a-f0-9]{40}$/.test(sourceCommit ?? '')) fail('source-ci');
  source(root, sourceCommit, exec);
  underBuild(root, manifestPath);const path = underBuild(root, artifactDirectory);
  let manifest;try {manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));} catch {fail('manifest-format');}
  const expected = expectedFiles(root, sourceCommit, exec);
  if (Object.keys(manifest).sort().join(',') !== 'deployable,entry,files,mode,projectId,resources,sourceCommit,version' ||
      manifest.version !== 1 || manifest.mode !== 'inactive-candidate' || manifest.deployable !== false ||
      manifest.entry !== entry || manifest.projectId !== registrationDevTarget.projectId || manifest.sourceCommit !== sourceCommit ||
      digest(manifest.resources) !== digest(registrationDevResources) || digest(verifyBytes(root, sourceCommit, path, exec, expected)) !== digest(manifest.files)) fail('candidate-manifest');
  return {manifest, expected, path};
}
export function verifyRegistrationGuardCandidateSource({exec = execFileSync, ...options}) {
  const {manifest} = candidate({...options, exec});
  source(options.root, options.sourceCommit, exec);
  return {sourceCommit: options.sourceCommit, artifactDigest: digest(manifest), candidateSourceVerified: true, deployable: false};
}
export function verifyRegistrationGuardCandidateRelease({root, manifestPath, artifactDirectory, sourceCommit, ciRun,
  exec = execFileSync, gh = process.env.GH_BIN ?? 'gh'}) {
  if (!/^[1-9][0-9]{0,19}$/.test(String(ciRun))) fail('source-ci');
  const {manifest, expected, path} = candidate({root, manifestPath, artifactDirectory, sourceCommit, exec});
  let ci, run;
  try {ci = JSON.parse(exec(gh, ['run', 'view', String(ciRun), '--repo', 'MikeyBeatz/ShoutOut', '--json', 'headSha,status,conclusion,jobs,url'],
    {cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000}));
  run = JSON.parse(exec(gh, ['api', `repos/MikeyBeatz/ShoutOut/actions/runs/${ciRun}`, '--jq', '{path: .path, headSha: .head_sha}'],
    {cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000}));} catch {fail('ci-unavailable');}
  const workflow = git(root, ['show', `${sourceCommit}:.github/workflows/flutter.yml`], exec);
  const required = [...workflow.matchAll(/^      - name: (.+)\r?$/gm)].map(match => match[1].trim()).filter(name =>
    name.startsWith('Test') || ['Analyze', 'Verify formatting', 'Lint Cloud Functions', 'Build web'].includes(name));
  const steps = ci.jobs?.flatMap(job => job.steps ?? []) ?? [];
  if (!['Test', 'Test development tools', 'Test Firestore Rules and server transactions', 'Build web'].every(name => required.includes(name)) ||
      run.path !== '.github/workflows/flutter.yml' || run.headSha !== sourceCommit ||
      ci.headSha !== sourceCommit || ci.status !== 'completed' || ci.conclusion !== 'success' ||
      ci.url !== `https://github.com/MikeyBeatz/ShoutOut/actions/runs/${ciRun}` ||
      required.some(name => !steps.some(step => step.name === name && step.status === 'completed' && step.conclusion === 'success'))) fail('complete-exact-ci');
  // Recheck local inputs after the external metadata call too.
  source(root, sourceCommit, exec);
  if (digest(JSON.parse(readFileSync(manifestPath, 'utf8'))) !== digest(manifest) ||
      digest(verifyBytes(root, sourceCommit, path, exec, expected)) !== digest(manifest.files)) fail('gate-drift');
  return {sourceCommit, artifactDigest: digest(manifest), ciRun: String(ciRun), ciUrl: ci.url, requiredChecks: required.length,
    candidateVerified: true, deployable: false};
}
