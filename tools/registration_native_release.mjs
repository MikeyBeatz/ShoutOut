// Read-only evidence for the preload candidate. CI builds a debug web profile,
// so the local release and its manifest must be checked independently.
import {execFileSync} from 'node:child_process';
import {lstatSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {digest} from './registration_protection_state.mjs';
import {archiveWebConfig, businessIdentityWebConfig, fingerprint, loadConfig, nicknameBuildConfig,
  registrationProtectionWebConfig, technicalLogsBuildConfig} from './web_environment.mjs';

const repo = 'MikeyBeatz/ShoutOut';
const workflowPath = '.github/workflows/flutter.yml';
const complete = item => item?.status === 'completed' && item.conclusion === 'success';

function verifyChecks(workflow, ci, run, sourceCommit, ciRun) {
  // Follow the repository's named Test/analysis/lint/build checks in verify.
  // A green documentation run skips most of these steps.
  const section = workflow.split(/^  verify:\r?$/m)[1]?.split(/^  \S/m)[0] ?? '';
  const checks = [...section.matchAll(/^      - name: (.+)$/gm)].map(([,name]) => name.trim())
    .filter(name => name.startsWith('Test') ||
      ['Analyze', 'Verify formatting', 'Lint Cloud Functions', 'Build web'].includes(name));
  const jobs = ci?.jobs?.filter(job => job.name === 'verify') ?? [];
  const steps = jobs[0]?.steps ?? [];
  if (run?.path !== workflowPath || run.headSha !== sourceCommit || ci?.headSha !== sourceCommit ||
      ci.url !== 'https://github.com/' + repo + '/actions/runs/' + ciRun || !complete(ci) ||
      jobs.length !== 1 || !complete(jobs[0]) || new Set(checks).size !== checks.length ||
      !['Test', 'Test development tools', 'Test Firestore Rules and server transactions',
        'Test final account retention cleanup', 'Build web'].every(name => checks.includes(name)) ||
      checks.some(name => {
        const matches = steps.filter(step => step.name === name);
        return matches.length !== 1 || !complete(matches[0]);
      })) {
    throw Error('complete-exact-ci-required');
  }
  return checks.length;
}

function verifyCandidate({manifestPath, directory, sourceCommit}, configDigest) {
  if (!lstatSync(directory).isDirectory() || !lstatSync(manifestPath).isFile()) {
    throw Error('exact-registration-artifact-required');
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.mode !== 'release' || manifest.sourceCommit !== sourceCommit || manifest.dirty !== false ||
      !manifest.files || digest(manifest.files) !== digest(fingerprint(directory))) {
    throw Error('exact-registration-artifact-required');
  }
  if (!manifest.config || digest(manifest.config) !== configDigest ||
      ['main.dart.js', 'index.html', 'app-config.json', 'auth-action.html'].some(name => !manifest.files[name]) ||
      Object.keys(manifest.files).some(p => /^__dev[\\/]/.test(p)) ||
      digest(JSON.parse(readFileSync(join(directory, 'app-config.json'), 'utf8'))) !== configDigest) {
    throw Error('native-preload-artifact-required');
  }
  return digest(manifest);
}

// A storage-only drill has no web artifact. Keep all source and CI checks
// shared, while the web release always supplies its own artifact check.
function verifySourceAndChecks(input, checkArtifact) {
  const {root, sourceCommit, exec = execFileSync, gh = process.env.GH_BIN ?? 'gh'} = input;
  const ciRun = String(input.ciRun);
  if (!/^[1-9]\d{0,19}$/.test(ciRun)) throw Error('ci-run-required');
  const options = {cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000};
  function verifySource() {
    if (!/^[a-f0-9]{40}$/.test(sourceCommit) ||
        exec('git', ['rev-parse', 'HEAD'], options).trim() !== sourceCommit ||
        exec('git', ['status', '--porcelain', '--untracked-files=all'], options).trim()) {
      throw Error('clean-exact-source-required');
    }
  }
  verifySource();
  const candidate = checkArtifact?.();
  const workflow = exec('git', ['show', sourceCommit + ':' + workflowPath], options);
  const ci = JSON.parse(exec(gh, ['run', 'view', ciRun, '--repo', repo, '--json',
    'headSha,status,conclusion,jobs,url'], options));
  const run = JSON.parse(exec(gh, ['api', 'repos/' + repo + '/actions/runs/' + ciRun,
    '--jq', '{path: .path, headSha: .head_sha}'], options));
  const requiredChecks = verifyChecks(workflow, ci, run, sourceCommit, ciRun);
  verifySource();
  if (candidate && checkArtifact().artifactDigest !== candidate.artifactDigest) {
    throw Error('exact-registration-artifact-required');
  }
  return {sourceCommit, ...candidate, ciRun, ciUrl: ci.url, requiredChecks};
}

export function verifyDrillSource(input) {
  return verifySourceAndChecks(input);
}

export function nativeWebConfig(preload) {
  const flags = ['--nickname=active', '--technical-logs'];
  if (preload) flags.push('--registration-preload');
  const base = businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')), 'active');
  if (base.registrationRecaptchaPreload === true) throw Error('unexpected-base-preload');
  const registered = registrationProtectionWebConfig(base, 'compatible', {preload});
  return technicalLogsBuildConfig(nicknameBuildConfig(registered, flags), flags);
}

export function verifyNativeRelease(input) {
  return verifySourceAndChecks(input, () => {
    const configDigest = digest(nativeWebConfig(true));
    return {configDigest, artifactDigest: verifyCandidate(input, configDigest)};
  });
}
