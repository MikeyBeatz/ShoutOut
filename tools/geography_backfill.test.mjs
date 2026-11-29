import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { canonical } from '../functions/feed_block_index.js';
import { createGeographyBackfill, validateGeographyPlan } from './geography_backfill.mjs';
import { geographyDeploymentProfile } from '../functions/geography_configuration.js';
import { prepareFunctionArtifact } from './function_artifact.mjs';
const root = resolve(import.meta.dirname, '..'), sourceCommit = 'a'.repeat(40);
const digest = body => createHash('sha256').update(canonical(body)).digest('hex');
test('geography plans bind exact project/source/digest, cap 50, and reject changed source evidence', () => {
  const body = { schemaVersion: 1, project: 'shoutout-rules-test', sourceCommit, after: null, nextAfter: 'row', final: true,
    scanned: 1, sources: [{ path: 'shouts/row', contentHash: 'b'.repeat(64), createTime: [1000, 1], cacheKey: 'c'.repeat(64) }] };
  const plan = { ...body, digest: digest(body) }, options = { project: body.project, sourceCommit, approvedDigest: plan.digest };
  assert.equal(validateGeographyPlan(plan, options), plan);
  for (const changed of [{ ...plan, scanned: 51 }, { ...plan, sourceCommit: 'd'.repeat(40) }, { ...plan, sources: [...body.sources, ...body.sources] }]) {
    assert.throws(() => validateGeographyPlan(changed, options), /geography-backfill-plan/);
  }
  assert.throws(() => validateGeographyPlan(plan, { ...options, project: 'shoutout-dev-46c81' }), /plan/);
});
test('prepared backfill refuses live database access and the retired script fails before credentials', () => {
  assert.throws(() => createGeographyBackfill({ projectId: 'shoutout-dev-46c81' }, {}, { sourceCommit }), /emulator-only/);
  assert.throws(() => execFileSync(process.execPath, ['tools/backfill_shout_geography.mjs'], { cwd: root, stdio: 'pipe' }), e =>
    e.stderr.toString().includes('legacy-geography-backfill-retired-use-managed-geography-plan') && !e.stderr.toString().includes('Set FIREBASE_SERVICE_ACCOUNT_PATH'));
});
test('geography-only artifact has neither content callable exports nor an active schedule or Google key', () => {
  const artifact = prepareFunctionArtifact(root, 'functions-geography', 'geography_host.js');
  assert(artifact.files.includes('geography_runtime.js')); assert(artifact.files.includes('geography_archive.js'));
  assert(!artifact.files.includes('content.js')); assert(!artifact.files.includes('receipt_cleanup_schedule.js')); assert(!artifact.files.includes('index.js'));
  assert.equal(JSON.parse(readFileSync(resolve(artifact.target, 'package.json'), 'utf8')).main, 'geography_host.js');
  for (const file of artifact.files) assert(!readFileSync(resolve(artifact.target, file), 'utf8').includes('GOOGLE_MAPS_API_KEY'));
  const config = readFileSync(resolve(artifact.target, 'geography_configuration.js'), 'utf8');
  assert(config.includes('geographyDevDeploymentPhase'));
  assert.equal(geographyDeploymentProfile({}).enabled, false); assert.equal(geographyDeploymentProfile({}).compatibilityEnabled, false);
});


test('geography release phases are DEV-only and rollback preserves archive compatibility', () => {
  assert.equal(geographyDeploymentProfile({ GCLOUD_PROJECT: 'shoutout-dev-46c81' }, 'off').enabled, false);
  for (const project of ['shoutout-rules-test', 'shoutout-production-a1b34', 'other']) {
    assert.equal(geographyDeploymentProfile({ GCLOUD_PROJECT: project }, 'active').enabled, false);
  }
  const env = { GCLOUD_PROJECT: 'shoutout-dev-46c81' };
  assert.equal(geographyDeploymentProfile(env, 'compatibility').enabled, false);
  assert.equal(geographyDeploymentProfile(env, 'compatibility').compatibilityEnabled, true);
  assert.equal(geographyDeploymentProfile(env, 'active').enabled, true);
  assert.equal(geographyDeploymentProfile({ ...env, SHOUTOUT_GEOGRAPHY_RELEASE_PHASE: 'compatibility' }, 'active').compatibilityEnabled, true);
  assert.equal(geographyDeploymentProfile({ ...env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }, 'active').enabled, false);
  assert.throws(() => geographyDeploymentProfile({ ...env, SHOUTOUT_GEOGRAPHY_RELEASE_PHASE: 'active' }, 'off'), /escalation/);
  assert.throws(() => geographyDeploymentProfile({ ...env, GOOGLE_CLOUD_PROJECT: 'other' }, 'active'), /ambiguous/);
});
