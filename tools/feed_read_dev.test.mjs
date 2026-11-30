import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
import { assertFeedReadRelease, feedReadChecks, compareFeedReadCloud, prepareFeedReadArtifact, feedReadArtifactEnvironment } from './feed_read_dev_release.mjs';
import { main, parseFeedReadDevArgs, validateFeedReadBaseline } from './feed_read_dev.mjs';
import { parseReadPilotArgs, main as pilotMain } from './feed_read_pilot.mjs';
import { loadConfig, validateConfig } from './web_environment.mjs';
const project = 'shoutout-dev-46c81', commit = 'a'.repeat(40), clone = value => JSON.parse(JSON.stringify(value));
const proof = () => ({ commit, dirty: '', branch: 'feature/feed-read', ci: { headSha: commit, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: [...new Set([...requiredTransitionChecks, ...feedReadChecks])].map(name => ({ name, conclusion: 'success' })) }] } });
test('DEV exact commit/full CI is required and no live target can be escalated', async () => {
  assert.doesNotThrow(() => assertFeedReadRelease(project, proof()));
  for (const p of [{ ...proof(), dirty: ' M file' }, { ...proof(), commit: 'b'.repeat(40) }, { ...proof(), ci: { ...proof().ci, jobs: [] } }]) assert.throws(() => assertFeedReadRelease(project, p));
  const skipped = proof(); skipped.ci.jobs[0].steps.find(s => s.name === feedReadChecks[0]).conclusion = 'skipped'; assert.throws(() => assertFeedReadRelease(project, skipped));
  assert.throws(() => assertFeedReadRelease('shoutout-production-a1b34', proof()));
  const forbidden = () => { throw Error('credentials-must-not-open'); };
  for (const args of [['baseline', '--project', 'shoutout-production-a1b34', '--output', 'build/proof.json'],
    ['deploy', '--project', project, '--output', 'build/proof.json'], ['baseline', '--project', project, '--output', '../outside.json']]) {
    await assert.rejects(main(args, { openDatabase: forbidden }), e => /read-dev/.test(e.message));
  }
  assert.throws(() => validateFeedReadBaseline({ projectId: project }));
});
test('only the read Function may change; resources, all other phases, Rules and jobs remain exact', () => {
  const row = { name: 'getFeedPage', state: 'ACTIVE', runtime: 'nodejs22', memory: '256Mi', min: 0, max: 1, concurrency: 1, timeout: 15,
    codebase: 'default', env: { SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active' } };
  const before = { projectId: project, functions: [row, { name: 'writer', revision: 'same' }], rules: {}, jobs: [] };
  const after = clone(before); after.functions[0].env.SHOUTOUT_FEED_READ_RELEASE_PHASE = 'active';
  assert.doesNotThrow(() => compareFeedReadCloud(before, after, 'active'));
  for (const mutate of [x => x.functions[0].max++, x => x.functions[0].env.SHOUTOUT_ARCHIVE_RELEASE_PHASE = 'rollback',
    x => x.functions[1].revision = 'changed', x => x.jobs.push({}), x => x.rules.firestore = 'changed']) {
    const bad = clone(after); mutate(bad); assert.throws(() => compareFeedReadCloud(before, bad, 'active'));
  }
  assert.throws(() => prepareFeedReadArtifact('.', 'active', 'foreign@other.iam.gserviceaccount.com'));
});

test('artifact preserves the actual compatibility geography phase and rejects unknown application environment', () => {
  const account = '123456789-compute@developer.gserviceaccount.com', env = {
    SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active', SHOUTOUT_BUSINESS_LOGO_PHASE: 'active', SHOUTOUT_MODERATION_QUEUE_PHASE: 'active',
    SHOUTOUT_GEOGRAPHY_RELEASE_PHASE: 'compatibility', SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT: account, GCLOUD_PROJECT: project,
  };
  for (const phase of ['active', 'compatibility']) {
    const result = feedReadArtifactEnvironment(phase, account, env);
    assert.equal(result.preserved.SHOUTOUT_GEOGRAPHY_RELEASE_PHASE, 'compatibility');
    assert(result.text.includes('SHOUTOUT_GEOGRAPHY_RELEASE_PHASE=compatibility\n'));
    assert(result.text.includes(`SHOUTOUT_FEED_READ_RELEASE_PHASE=${phase}\n`));
    assert(!result.text.includes('GCLOUD_PROJECT='));
  }
  assert.throws(() => feedReadArtifactEnvironment('active', account));
  assert.throws(() => feedReadArtifactEnvironment('active', account, { ...env, SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT: 'other' }));
  assert.throws(() => feedReadArtifactEnvironment('active', account, { ...env, SHOUTOUT_UNKNOWN_PHASE: 'active' }));
  assert.throws(() => feedReadArtifactEnvironment('active', account, { ...env, SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active\nINJECTED=true' }));
});
test('web opt-in is DEV only and configurations without it remain valid', () => {
  const dev = loadConfig('dev'); assert.equal(dev.serverCompactFeed, true); assert.notEqual(loadConfig('prod').serverCompactFeed, true);
  const legacy = { ...dev }; delete legacy.serverCompactFeed; assert.doesNotThrow(() => validateConfig(legacy, 'dev'));
  for (const patch of [{ serverCompactFeed: 'true' }, { serverDeltaFeed: false }, { environment: 'prod' }]) assert.throws(() => validateConfig({ ...dev, ...patch }, patch.environment ?? 'dev'));
});
test('pilot has no cloud mutation action and malformed scope is rejected before credentials', async () => {
  for (const action of ['seed', 'delete', 'cleanup', 'create', 'deploy']) assert.throws(() => parseReadPilotArgs([action, '--project', project, '--state', 'build/pilot.json']));
  for (const args of [['adopt', '--project', project, '--state', 'build/pilot.json', '--label', 'C'],
    ['plan', '--project', 'shoutout-production-a1b34', '--state', 'build/pilot.json', '--actors', 'build/actors.json']]) {
    await assert.rejects(pilotMain(args, { openDatabase() { throw Error('unexpected-credentials'); } }), e => e.message.startsWith('read-pilot-'));
  }
  const source = readFileSync(new URL('./feed_read_pilot.mjs', import.meta.url), 'utf8');
  assert(!/\.set\(|\.update\(|\.delete\(|\.create\(|\.batch\(/.test(source));
  const parsed = parseFeedReadDevArgs(['baseline', '--project', project, '--output', 'build/new-read-proof.json']); assert.equal(parsed.action, 'baseline');
});
