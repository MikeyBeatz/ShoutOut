// Read-only cloud proof and artifact materialization; no deploy/data mutation.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { geographyCloudTransport, geographyCloudSnapshot } from './geography_dev_cloud.mjs';
import { feedReadProject as project, feedReadDigest, assertFeedReadRelease, prepareFeedReadArtifact, assertFeedReadArtifact, proveFeedReadCloud } from './feed_read_dev_release.mjs';
const root = resolve(import.meta.dirname, '..');
const local = value => { const path = resolve(root, value), rel = relative(root, path);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw Error('read-dev-workspace-path'); return path; };
export function parseFeedReadDevArgs(argv) {
  const [action, ...args] = argv, o = {};
  if (!['baseline', 'artifact', 'verify'].includes(action) || args.length % 2) throw Error('read-dev-explicit-action');
  for (let i = 0; i < args.length; i += 2) {
    if (!['--project', '--output', '--baseline', '--phase', '--manifest', '--ci-run'].includes(args[i]) ||
        !args[i + 1] || args[i + 1].startsWith('--') || Object.hasOwn(o, args[i])) throw Error('read-dev-invalid-options'); o[args[i]] = args[i + 1];
  }
  if (o['--project'] !== project || !o['--output']) throw Error('read-dev-explicit-target-output');
  for (const flag of ['--output', '--baseline', '--manifest']) if (o[flag]) local(o[flag]);
  if (existsSync(local(o['--output']))) throw Error('read-dev-output-exists');
  if (action !== 'baseline' && (!o['--baseline'] || !/^\d+$/.test(o['--ci-run'] ?? ''))) throw Error('read-dev-baseline-full-ci-required');
  if (action === 'artifact' && !['active', 'compatibility'].includes(o['--phase']) || action === 'verify' && !o['--manifest']) throw Error('read-dev-artifact-required');
  return { action, o };
}
export function validateFeedReadBaseline(value) {
  const { digest, ...body } = value ?? {};
  if (body.kind !== 'feed-read-dev-baseline' || body.projectId !== project || digest !== feedReadDigest(body) || body.edition !== 'STANDARD' ||
      body.control?.mode !== 'active' || body.control.cardReadGenerationId !== 'feed-v3' ||
      body.control.writeGenerationIds.join(',') !== 'feed-v1,feed-v2,feed-v3' || body.cloud?.projectId !== project ||
      body.cloud.functions?.filter(f => f.name === 'getFeedPage').length !== 1) throw Error('read-dev-invalid-baseline');
  const { digest: cloudDigest, ...cloud } = body.cloud;
  if (cloudDigest !== feedReadDigest(cloud)) throw Error('read-dev-invalid-cloud-baseline'); return value;
}
export async function captureFeedReadBaseline(call, db) {
  if (db.projectId !== project || process.env.FIRESTORE_EMULATOR_HOST) throw Error('read-dev-live-baseline-required');
  const edition = await call('GET', `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)`), cloud = await geographyCloudSnapshot(call);
  const control = await db.doc('feedIndexControl/current').get(), marker = await db.doc('feedIndexGenerations/feed-v3').get();
  const body = { kind: 'feed-read-dev-baseline', projectId: project, observedAt: new Date().toISOString(), edition: edition.databaseEdition,
    cloud, control: control.data(), generationCreateTime: [marker.createTime.seconds, marker.createTime.nanoseconds] };
  const result = { ...body, digest: feedReadDigest(body) }; validateFeedReadBaseline(result); return result;
}
export async function main(argv, { openDatabase = feedAdminDatabase, inspectRelease = inspectTransitionRelease,
  openTransport = geographyCloudTransport, snapshot = geographyCloudSnapshot } = {}) {
  delete process.env.DEBUG; const { action, o } = parseFeedReadDevArgs(argv);
  const read = file => JSON.parse(readFileSync(local(file), 'utf8'));
  const write = value => { const file = local(o['--output']); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' }); };
  if (action === 'baseline') {
    const db = await openDatabase(project);
    try { const result = await captureFeedReadBaseline(await openTransport(), db); write(result);
      return { digest: result.digest, projectId: project, edition: result.edition, functions: result.cloud.functions.length, cloudWrites: 0 };
    } finally { await db.terminate(); }
  }
  const proof = inspectRelease(o); assertFeedReadRelease(project, proof);
  const baseline = validateFeedReadBaseline(read(o['--baseline'])), selected = baseline.cloud.functions.find(f => f.name === 'getFeedPage'), account = selected.serviceAccount;
  if (action === 'artifact') {
    const manifest = prepareFeedReadArtifact(root, o['--phase'], account, selected.env); assertFeedReadArtifact(root, manifest, proof); write(manifest);
    return { sourceCommit: proof.commit, phase: manifest.phase, selectors: manifest.selectors, config: manifest.deployConfig, cloudWrites: 0 };
  }
  const manifest = read(o['--manifest']); assertFeedReadArtifact(root, manifest, proof);
  const call = await openTransport(), after = await snapshot(call), result = await proveFeedReadCloud(call, baseline.cloud, after, manifest);
  const db = await openDatabase(project);
  try {
    const control = await db.doc('feedIndexControl/current').get(), marker = await db.doc('feedIndexGenerations/feed-v3').get();
    if (feedReadDigest(control.data()) !== feedReadDigest(baseline.control) ||
        feedReadDigest([marker.createTime.seconds, marker.createTime.nanoseconds]) !== feedReadDigest(baseline.generationCreateTime)) throw Error('read-dev-live-generation-drift');
  } finally { await db.terminate(); }
  write({ ...result, after }); return result;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
  .then(value => process.stdout.write(JSON.stringify(value) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: /^(read-|feed-|geography-)/.test(error.message ?? '') ? error.message : 'read-dev-operation-failed' }) + '\n'); process.exitCode = 1;
  });
