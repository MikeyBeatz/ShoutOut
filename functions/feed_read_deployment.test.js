import test from 'node:test';
import assert from 'node:assert/strict';
import { feedReadDeploymentProfile } from './feed_read_deployment.js';
const dev = { GCLOUD_PROJECT: 'shoutout-dev-46c81' };
test('read optimization activates only checked DEV and accepts a non-escalating compatible rollback', () => {
  assert.equal(feedReadDeploymentProfile(dev).enabled, true);
  assert.equal(feedReadDeploymentProfile({ ...dev, SHOUTOUT_FEED_READ_RELEASE_PHASE: 'compatibility' }).enabled, false);
  for (const env of [{}, { GCLOUD_PROJECT: 'shoutout-production-a1b34' }, { ...dev, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }]) assert.equal(feedReadDeploymentProfile(env).enabled, false);
  for (const env of [{ ...dev, GOOGLE_CLOUD_PROJECT: 'another-project' }, { ...dev, SHOUTOUT_FEED_READ_RELEASE_PHASE: 'other' }]) assert.throws(() => feedReadDeploymentProfile(env));
  assert.throws(() => feedReadDeploymentProfile({ ...dev, SHOUTOUT_FEED_READ_RELEASE_PHASE: 'active' }, 'compatibility'));
});
