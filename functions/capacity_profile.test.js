import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityDeploymentProfile as profile, capacityCallableOptions, capacityEndpoints, capacityProjectId, capacityConfiguration } from './capacity_profile.js';
import { feedReadDeploymentProfile } from './feed_read_deployment.js';
import { archiveDeploymentProfile } from './archive_deployment.js';
import { moderationQueueDeploymentProfile } from './moderation_queue_deployment.js';
import { geographyDeploymentProfile } from './geography_configuration.js';
import { assertFeedRuntimeTarget } from './feed_index_paths.js';

const target = { GCLOUD_PROJECT: capacityProjectId };
test('prepared project cannot be activated by env; DEV, production and foreign projects stay unchanged', () => {
  assert.equal(capacityConfiguration.enabled, false);
  assert.equal(profile(target, 'off').enabled, false);
  assert.throws(() => profile({ ...target, SHOUTOUT_CAPACITY_PHASE: 'active' }, 'off'), /escalation/);
  assert.equal(profile(target).enabled, true);
  assert.equal(profile({ ...target, SHOUTOUT_CAPACITY_PHASE: 'off' }).enabled, false);
  assert.throws(() => profile({ ...target, GOOGLE_CLOUD_PROJECT: 'different' }), /ambiguous/);
  for (const id of ['shoutout-dev-46c81', 'shoutout-production-a1b34', 'foreign-project']) {
    const env = { GCLOUD_PROJECT: id };
    assert.equal(profile(env, 'active').enabled, false);
    assert.deepEqual(capacityCallableOptions('getFeedPage', env), {});
    assert.equal(feedReadDeploymentProfile(env).enabled, id === 'shoutout-dev-46c81');
    assert.equal(archiveDeploymentProfile(env).capture, id === 'shoutout-dev-46c81');
  }
  assert.equal(profile({ ...target, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }, 'active').enabled, false);
  assert.throws(() => assertFeedRuntimeTarget({ projectId: capacityProjectId }), /project-required/);
});

test('explicit future host profile composes current behavior without provider or maintenance', () => {
  const candidate = profile(target, 'active');
  assert.equal(candidate.enabled, true);
  assert.equal(feedReadDeploymentProfile(target, 'active', candidate).enabled, true);
  const archive = archiveDeploymentProfile(target, 'active', candidate);
  assert.equal(archive.capture, true); assert.equal(archive.reader, true); assert.equal(archive.disclosure, true);
  assert.equal(archive.maintenance, false); assert.equal(archive.identityPurge, true);
  assert.equal(moderationQueueDeploymentProfile(target, 'active', candidate).enabled, true);
  const geography = geographyDeploymentProfile(target, 'active', candidate);
  assert.equal(geography.compatibilityEnabled, true); assert.equal(geography.enabled, false);
  assert.doesNotThrow(() => assertFeedRuntimeTarget({ projectId: capacityProjectId }, candidate));
  assert.throws(() => assertFeedRuntimeTarget({ projectId: 'foreign-project' }, candidate));
  for (const endpoint of capacityEndpoints) {
    const options = capacityCallableOptions(endpoint, target, candidate);
    assert.equal(options.concurrency, 8); assert.equal(options.cpu, 1);
    assert.equal(options.maxInstances, endpoint === 'getFeedPage' ? 5 : 2);
    assert.equal(options.enforceAppCheck, undefined); // secureCallableOptions remains authoritative.
  }
  assert.throws(() => capacityCallableOptions('cleanupOperationReceipts', target, candidate));
  assert.throws(() => capacityCallableOptions('getFeedPage', { GCLOUD_PROJECT: 'shoutout-dev-46c81' }, candidate));
});
