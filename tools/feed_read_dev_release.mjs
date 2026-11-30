// Exact DEV read release, preserving all existing writer/retention phases.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { assertTransitionRelease } from './feed_generation_transition.mjs';
import { verifyRevisionDrain } from './feed_revision_drain.mjs';
import { canonical } from '../functions/feed_block_index.js';
export const feedReadProject = 'shoutout-dev-46c81';
export const feedReadChecks = ['Test B4 client transport, state Rules and Chrome against emulator',
  'Test inactive feed read optimization and local HTTP costs', 'Measure current capacity adapters and bounded contention'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const feedReadDigest = value => sha(canonical(value));
export function assertFeedReadRelease(project, proof) {
  if (project !== feedReadProject) throw Error('read-dev-exact-project-required');
  assertTransitionRelease(project, proof);
  if (!feedReadChecks.every(name => proof.ci.jobs.some(j => j.conclusion === 'success' && j.steps.some(s => s.name === name && s.conclusion === 'success')))) throw Error('read-dev-full-read-checks-required');
}
export function feedReadArtifactEnvironment(phase, account, previousEnv) {
  if (!['active', 'compatibility'].includes(phase) ||
      !/^\d+-compute@developer\.gserviceaccount\.com$/.test(account ?? '') && !/^[a-z][a-z0-9-]{4,28}@shoutout-dev-46c81\.iam\.gserviceaccount\.com$/.test(account ?? '')) throw Error('read-dev-artifact-phase-account');
  const preserved = Object.fromEntries(Object.entries(previousEnv ?? {}).filter(([key]) => key.startsWith('SHOUTOUT_') && key !== 'SHOUTOUT_FEED_READ_RELEASE_PHASE').sort(([a], [b]) => a.localeCompare(b)));
  const keys = ['SHOUTOUT_ARCHIVE_RELEASE_PHASE', 'SHOUTOUT_BUSINESS_LOGO_PHASE', 'SHOUTOUT_GEOGRAPHY_RELEASE_PHASE', 'SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT', 'SHOUTOUT_MODERATION_QUEUE_PHASE'];
  if (Object.keys(preserved).join(',') !== keys.join(',') || Object.values(preserved).some(value => typeof value !== 'string' || /[\r\n]/.test(value)) ||
      preserved.SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT !== account) throw Error('read-dev-existing-environment-required');
  return { preserved, text: Object.entries(preserved).map(([key, value]) => `${key}=${value}\n`).join('') + `SHOUTOUT_FEED_READ_RELEASE_PHASE=${phase}\n` };
}
export function prepareFeedReadArtifact(root, phase, account, previousEnv) {
  const environment = feedReadArtifactEnvironment(phase, account, previousEnv);
  const target = resolve(root, `build/feed-read-release-${phase}`); mkdirSync(target, { recursive: true });
  const artifact = prepareFunctionArtifact(root, `functions-feed-read-${phase}`, 'content.js'), env = `.env.${feedReadProject}`;
  writeFileSync(resolve(artifact.target, env), environment.text);
  const deployConfig = resolve(target, 'firebase.json');
  writeFileSync(deployConfig, JSON.stringify({ functions: { source: artifact.target, codebase: 'default' } }, null, 2) + '\n');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const manifest = { kind: 'feed-read-dev-release', projectId: feedReadProject, phase, account, sourceCommit: git(['rev-parse', 'HEAD']),
    dirty: git(['status', '--porcelain', '--untracked-files=all']) !== '', source: artifact.target, deployConfig, preservedEnvironment: environment.preserved,
    selectors: ['functions:default:getFeedPage'], names: ['getFeedPage'],
    hashes: Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json', env].map(name => [name, sha(readFileSync(resolve(artifact.target, name)))])) };
  writeFileSync(resolve(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n'); return manifest;
}
export function assertFeedReadArtifact(root, manifest, proof) {
  assertFeedReadRelease(feedReadProject, proof);
  if (manifest?.dirty || manifest?.sourceCommit !== proof.commit ||
      canonical(prepareFeedReadArtifact(root, manifest.phase, manifest.account, manifest.preservedEnvironment)) !== canonical(manifest)) throw Error('read-dev-artifact-source-drift');
}
export function compareFeedReadCloud(before, after, phase) {
  if (before?.projectId !== feedReadProject || after?.projectId !== feedReadProject || !['active', 'compatibility'].includes(phase) ||
      !before.functions?.length || after.functions?.length !== before.functions.length ||
      canonical(before.rules) !== canonical(after.rules) || canonical(before.jobs) !== canonical(after.jobs)) throw Error('read-dev-unrelated-environment-drift');
  const selected = after.functions.find(f => f.name === 'getFeedPage'), old = before.functions.find(f => f.name === 'getFeedPage');
  for (const f of after.functions) if (f.name !== 'getFeedPage' && canonical(f) !== canonical(before.functions.find(x => x.name === f.name))) throw Error('read-dev-unrelated-function-drift');
  if (!selected || !old || selected.state !== 'ACTIVE' || selected.runtime !== 'nodejs22' || selected.min !== 0 || selected.max !== 1 ||
      selected.concurrency !== 1 || selected.timeout !== 15 || !['256Mi', '256MiB', '256M'].includes(selected.memory) || selected.codebase !== 'default' ||
      selected.env.SHOUTOUT_FEED_READ_RELEASE_PHASE !== phase) throw Error('read-dev-function-profile-drift');
  for (const key of ['runtime', 'memory', 'min', 'max', 'concurrency', 'timeout', 'cpu', 'serviceAccount', 'secrets', 'ingress', 'service', 'iamSha256', 'codebase']) {
    if (canonical(old[key]) !== canonical(selected[key])) throw Error('read-dev-existing-resource-drift');
  }
  const withoutRead = env => Object.fromEntries(Object.entries(env).filter(([key]) => key !== 'SHOUTOUT_FEED_READ_RELEASE_PHASE'));
  if (canonical(withoutRead(old.env)) !== canonical(withoutRead(selected.env))) throw Error('read-dev-other-phase-drift');
  return { selected, previous: old };
}
export async function proveFeedReadCloud(call, before, after, manifest) {
  const { selected } = compareFeedReadCloud(before, after, manifest.phase), source = selected.source;
  if (!source?.bucket?.startsWith('gcf-v2-sources-') || !source.generation) throw Error('read-dev-source-required');
  const bytes = await call('GET', `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(source.bucket)}/o/${encodeURIComponent(source.object)}?alt=media&generation=${source.generation}`);
  const hashes = JSON.parse(execFileSync('python', ['-c', "import sys,io,zipfile,json,hashlib;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if not n.endswith('/')}))"], { input: bytes, encoding: 'utf8', windowsHide: true, maxBuffer: 2 * 1024 * 1024 }));
  for (const [name, digest] of Object.entries(manifest.hashes)) {
    const matches = Object.keys(hashes).filter(key => key === name || key.endsWith('/' + name));
    if (matches.length !== 1 || hashes[matches[0]] !== digest) throw Error('read-dev-deployed-source-drift');
  }
  if (Object.keys(hashes).filter(name => name.endsWith('.js')).length !== Object.keys(manifest.hashes).filter(name => name.endsWith('.js')).length) throw Error('read-dev-extra-source-modules');
  const service = await call('GET', `https://run.googleapis.com/v2/${selected.service}`), rows = []; let token = '';
  do { const page = await call('GET', `https://run.googleapis.com/v2/${selected.service}/revisions?pageSize=100${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
    rows.push(...page.revisions ?? []); token = page.nextPageToken ?? ''; if (rows.length > 1000) throw Error('read-dev-revision-budget'); } while (token);
  const drain = verifyRevisionDrain(feedReadProject, before.functions, after.functions, [service], { [selected.service.split('/').at(-1)]: rows }, ['getFeedPage']);
  return { sourceCommit: manifest.sourceCommit, phase: manifest.phase, deployedSourceVerified: true, unchangedFunctions: after.functions.length - 1,
    unchangedRules: true, unchangedJobs: true, resourcesPreserved: true, drain, cloudWrites: 0 };
}
