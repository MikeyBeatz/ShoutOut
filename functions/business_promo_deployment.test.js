import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessPromoDeploymentProfile as profile } from './business_promo_deployment.js';

test('promo activation requires explicit DEV phase and is never enabled in emulator or production', () => {
  for (const project of [undefined, 'shoutout-production-a1b34', 'shoutout-capacity-20261201', 'shoutout-dev-46c81']) {
    for (const phase of [undefined, 'off', 'compatibility', 'active', 'rollback']) {
      const env = { ...(project ? { GCLOUD_PROJECT: project } : {}), ...(phase ? { SHOUTOUT_BUSINESS_PROMO_PHASE: phase } : {}) };
      assert.equal(profile(env).enabled, project === 'shoutout-dev-46c81' && phase === 'active');
      assert.equal(profile({ ...env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }).enabled, false);
    }
  }
  assert.throws(() => profile({ SHOUTOUT_BUSINESS_PROMO_PHASE: 'other' }), /invalid-business-promo-phase/);
  assert.throws(() => profile({ GCLOUD_PROJECT: 'shoutout-dev-46c81', GOOGLE_CLOUD_PROJECT: 'other' }), /ambiguous-business-promo-project/);
});
