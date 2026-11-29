import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
import { assertGeographyRelease, geographyContentFunctions, geographyAccountFunctions, geographyNewFunctions, geographyRequiredChecks, verifyGeographyRevisionDrain } from './geography_dev_release.mjs';
const project = 'shoutout-dev-46c81', commit = 'a'.repeat(40);
const proof = () => ({ commit, dirty: '', branch: 'feature/geography', ci: { headSha: commit, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: [...new Set([...requiredTransitionChecks, ...geographyRequiredChecks])].map(name => ({ name, conclusion: 'success' })) }] } });
test('geography exact release rejects dirty, mismatched, docs-only, production and phase escalation; compatible rollback retains reads', () => {
  const options = { sourcePhase: 'active', desiredPhase: 'active', approvedSource: commit };
  assert.equal(assertGeographyRelease(project, proof(), options).providerEnabled, true);
  const rollback = assertGeographyRelease(project, proof(), { ...options, desiredPhase: 'compatibility' });
  assert.equal(rollback.compatibilityEnabled, true); assert.equal(rollback.providerEnabled, false);
  for (const changed of [{ ...proof(), dirty: ' M file' }, { ...proof(), commit: 'b'.repeat(40) },
    { ...proof(), ci: { ...proof().ci, jobs: [] } }]) assert.throws(() => assertGeographyRelease(project, changed, options));
  for (const sourcePhase of ['off', 'compatibility']) assert.throws(() => assertGeographyRelease(project, proof(), { ...options, sourcePhase }));
  assert.throws(() => assertGeographyRelease('shoutout-production-a1b34', proof(), options));
  const skipped = proof(); skipped.ci.jobs[0].steps.find(s => s.name === 'Test inactive geography and archive compatibility').conclusion = 'skipped';
  assert.throws(() => assertGeographyRelease(project, skipped, options), /full-checks/);
});
test('selective list covers every current managed writer, body reader and evidence path, and only one new Function', () => {
  const content = readFileSync(new URL('../functions/content.js', import.meta.url), 'utf8');
  const required = [...content.matchAll(/export const (\w+) = onCall\(([\s\S]*?)(?=\n(?:export |(?:async )?function |const )|$)/g)].filter(m =>
    /indexedOperation\(|projectedOperation\(|lifecycleDatabase\(|moderationQueueHandlers\(|getFeedDeltaOperation\(|getCompatibleFeedPageOperation\(|getSavedShoutsOperation\(|getOwnShoutsOperation\(/.test(m[2])).map(m => m[1]);
  assert.deepEqual([...geographyContentFunctions].sort(), [...required, 'cleanupOperationReceipts'].sort());
  assert.equal(geographyContentFunctions.length, 23); assert.equal(new Set(geographyContentFunctions).size, 23);
  assert.deepEqual(geographyAccountFunctions, ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev']);
  assert.deepEqual(geographyNewFunctions, ['enrichShoutGeography']);
  const workflow = readFileSync(new URL('../.github/workflows/flutter.yml', import.meta.url), 'utf8');
  for (const check of geographyRequiredChecks) assert(workflow.includes(`name: ${check}`));
});

test('geography compatibility requires settled traffic and retirement for all 25 existing selected Functions', () => {
  const names = [...geographyContentFunctions, ...geographyAccountFunctions];
  const before = names.map(name => ({ name, revision: 'old-' + name, service: 'services/' + name, memory: '256Mi', min: 0, max: 1, concurrency: 1, timeout: 15 }));
  const after = before.map(f => ({ ...f, revision: 'new-' + f.name, state: 'ACTIVE' }));
  const services = names.map(name => ({ name: 'services/' + name, latestReadyRevision: 'new-' + name,
    trafficStatuses: [{ revision: 'new-' + name, percent: 100 }] }));
  const revisions = Object.fromEntries(names.map(name => [name, [{ name: 'old-' + name,
    conditions: [{ type: 'Active', state: 'CONDITION_FAILED', revisionReason: 'RETIRED' }] }]]));
  assert.equal(verifyGeographyRevisionDrain(project, before, after, services, revisions).functions.length, 25);
  services.at(-1).trafficStatuses[0].percent = 99;
  assert.throws(() => verifyGeographyRevisionDrain(project, before, after, services, revisions), /traffic-not-settled/);
  services.at(-1).trafficStatuses[0].percent = 100;
  revisions[names[0]][0].conditions[0].state = 'CONDITION_SUCCEEDED';
  assert.throws(() => verifyGeographyRevisionDrain(project, before, after, services, revisions), /not-retired/);
});
