import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { productionRuntimeProfile, productionContract as c, deploymentPhase, assertProductionDatabase } from './production_profile.js';
import { archiveDeploymentProfile } from './archive_deployment.js';
import { moderationQueueDeploymentProfile } from './moderation_queue_deployment.js';
import { feedReadDeploymentProfile } from './feed_read_deployment.js';
import { geographyDeploymentProfile, geographyServiceAccountOptions } from './geography_configuration.js';
import { businessLogoDeploymentProfile } from './business_logo_deployment.js';
import { businessPromoDeploymentProfile } from './business_promo_deployment.js';
import { businessPremiumDeploymentProfile } from './business_premium.js';
import { branchPremiumDeploymentProfile } from './business_branch_premium.js';
import { branchPublicationProfile } from './business_branch_publication_limits.js';
import { businessIdentityDeploymentProfile } from './business_identity_runtime.js';
import { createArchiveIdentityCodec } from './archive_identity.js';
import { Buffer } from 'node:buffer';

const environment = (phase = 'active') => ({ GCLOUD_PROJECT: c.projectId,
  SHOUTOUT_PRODUCTION_PROFILE: c.profile, SHOUTOUT_PRODUCTION_RELEASE_PHASE: phase,
  SHOUTOUT_PRODUCTION_PLAN_DIGEST: 'a'.repeat(64) });
const profiles = [archiveDeploymentProfile, moderationQueueDeploymentProfile, feedReadDeploymentProfile,
  geographyDeploymentProfile, businessLogoDeploymentProfile, businessPromoDeploymentProfile,
  businessPremiumDeploymentProfile, branchPremiumDeploymentProfile, branchPublicationProfile, businessIdentityDeploymentProfile];

test('production requires its own explicit complete proof; DEV defaults cannot activate it', () => {
  for (const env of [{}, { GCLOUD_PROJECT: c.projectId }, { GCLOUD_PROJECT: c.projectId, SHOUTOUT_PRODUCTION_PROFILE: 'off' }]) {
    assert.equal(productionRuntimeProfile(env).enabled, false);
    for (const profile of profiles) {
      const state = profile(env);
      assert(!state.enabled && !state.capture && !state.clientEnabled && !state.acceptV2 && !state.acceptV3);
    }
  }
  for (const patch of [
    { SHOUTOUT_PRODUCTION_PROFILE: 'typo' }, { SHOUTOUT_PRODUCTION_PROFILE: 'off' },
    { SHOUTOUT_PRODUCTION_RELEASE_PHASE: 'typo' }, { SHOUTOUT_PRODUCTION_PLAN_DIGEST: undefined },
    { SHOUTOUT_PRODUCTION_PLAN_DIGEST: 'x'.repeat(64) }, { GCLOUD_PROJECT: 'shoutout-dev-46c81' },
    { GCLOUD_PROJECT: 'foreign-project' }, { GOOGLE_CLOUD_PROJECT: 'shoutout-dev-46c81' },
    { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }, { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' },
    { STORAGE_EMULATOR_HOST: '127.0.0.1:9199' }, { SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST: 'b'.repeat(64) },
    { FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199' },
  ]) assert.throws(() => productionRuntimeProfile({ ...environment(), ...patch }), /production-profile/);
  for (const field of Object.keys(c.phases)) {
    assert.throws(() => productionRuntimeProfile({ ...environment(), [field]: 'off' }), /component-phase/);
  }
});

test('active and rollback select one consistent server graph without changing quotas or retention', () => {
  for (const phase of ['active', 'rollback']) {
    const env = environment(phase), active = phase === 'active';
    const archive = archiveDeploymentProfile(env);
    assert(archive.capture && archive.reader && archive.identityPurge && archive.maintenance && archive.disclosure);
    assert.equal(archive.phase, phase);
    assert(moderationQueueDeploymentProfile(env).enabled);
    assert.equal(feedReadDeploymentProfile(env).enabled, active);
    assert.equal(geographyDeploymentProfile(env).enabled, active);
    assert(geographyDeploymentProfile(env).compatibilityEnabled);
    assert.equal(businessLogoDeploymentProfile(env).enabled, active);
    assert(businessLogoDeploymentProfile(env).clientEnabled);
    assert(businessPromoDeploymentProfile(env).enabled);
    assert.equal(businessPremiumDeploymentProfile(env).enabled, active);
    assert(businessPremiumDeploymentProfile(env).acceptV2);
    assert(branchPremiumDeploymentProfile(env).enabled && branchPublicationProfile(env).enabled);
    const identity = businessIdentityDeploymentProfile(env);
    assert(identity.enabled && identity.cleanupEnabled && identity.acceptCorrectionReplay);
    assert.equal(identity.correctionsEnabled, active);
    assert.equal(identity.controlDigest, env.SHOUTOUT_PRODUCTION_PLAN_DIGEST);
    for (const [field, values] of Object.entries(c.phases)) {
      assert.equal(deploymentPhase(env, field, 'off'), values[active ? 0 : 1]);
    }
  }
});

test('database and geography runtime identity cannot cross projects', () => {
  assert.throws(() => assertProductionDatabase({ projectId: c.projectId }, {}), /database/);
  assert.throws(() => assertProductionDatabase({ projectId: 'shoutout-dev-46c81' }, environment()), /database/);
  assert.doesNotThrow(() => assertProductionDatabase({ projectId: c.projectId }, environment()));
  for (const account of ['other@shoutout-dev-46c81.iam.gserviceaccount.com', '696035472864-compute@developer.gserviceaccount.com', undefined]) {
    assert.throws(() => geographyServiceAccountOptions({ ...environment(), SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT: account }, { enabled: true }), /production-runtime-account/);
  }
  for (const account of ['runtime@shoutout-production-a1b34.iam.gserviceaccount.com', '391665039159-compute@developer.gserviceaccount.com']) {
    assert.deepEqual(geographyServiceAccountOptions({ ...environment(), SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT: account }, { enabled: true }), { serviceAccount: account });
  }
});

function isolated(script, env) {
  const owned = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    !k.startsWith('SHOUTOUT_') && !['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'STORAGE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST', 'GOOGLE_APPLICATION_CREDENTIALS'].includes(k)));
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: import.meta.dirname, encoding: 'utf8', windowsHide: true, env: { ...owned, ...env },
  }));
}
test('real module graph retains archive/retention through rollback and refuses unconfigured production calls before DB', () => {
  const script = `
    import { contentLifecycleConfiguration as lifecycle } from './content_lifecycle.js';
    import { archiveIdentityConfiguration as identity } from './archive_identity.js';
    import { contentLifecycleMaintenanceConfiguration as maintenance } from './content_lifecycle_runtime.js';
    import { feedReadConfiguration as read } from './feed_read_deployment.js';
    import { businessIdentityConfiguration as business } from './business_identity_runtime.js';
    import { requireCallableIdentity, accountDocumentRefs } from './callable_security.js';
    import { runScheduledRetention } from './receipt_cleanup_handler.js';
    import { createBusinessLogoRuntime } from './business_logo_runtime.js';
    import { assertFeedRuntimeTarget } from './feed_index_paths.js';
    import { createFeedRuntime, createFeedGenerationStore } from './feed_runtime.js';
    import { Firestore } from 'firebase-admin/firestore';
    import { assertAccountDeletionDevTarget } from './account_deletion_dev.js';
    let callable, feed, calls = 0;
    try { requireCallableIdentity({auth:{uid:'fixture',token:{email:'fixture@example.test',email_verified:true}},app:{appId:'fixture'}}); callable = true } catch(e) { callable = e.code }
    try { assertFeedRuntimeTarget({projectId:'shoutout-production-a1b34'}); feed = true } catch { feed = false }
    const options = {runRetention:async()=>{calls++;return {state:'checked'}},runModeration:async()=>{calls++;return {}},runLogo:async()=>{calls++;return {}},runGeography:async()=>{calls++;return {}},monotonic:()=>0};
    let retention;
    try { retention = (await runScheduledRetention({projectId:'shoutout-production-a1b34'},options)).state } catch { retention = 'rejected' }
    let logo;
    try { logo = (await createBusinessLogoRuntime({projectId:'shoutout-production-a1b34',doc:()=>({get:async()=>({exists:false})})},null,{enabled:true}).maintenance()).status } catch { logo = 'rejected' }
    let binding = false, account = false, disabledRejected = false, foreignRefsRejected = false;
    try { accountDocumentRefs({projectId:'shoutout-dev-46c81',doc(){throw Error('db-forbidden')}},'fixture') } catch(e) { foreignRefsRejected = e.message === 'production-profile-database' }
    try { createFeedRuntime(new Proxy({}, {get(){throw Error('db-forbidden')}}), {}, {enabled:false}); } catch(e) { disabledRejected = /^(production-profile-database|invalid-feed-runtime-enabled)$/.test(e.message) }
    try { assertAccountDeletionDevTarget('shoutout-production-a1b34'); account = true } catch {}
    const raw = new Firestore({projectId:'shoutout-production-a1b34',host:'127.0.0.1:9',ssl:false});
    const guarded = new Proxy(raw,{get(target,key){if(['runTransaction','getAll','batch','bulkWriter'].includes(key))return ()=>{throw Error('network-forbidden')};return typeof target[key]==='function'?target[key].bind(target):target[key]}});
    try { binding = createFeedRuntime(guarded,{getUser:()=>{throw Error('auth-forbidden')}}).enabled && createFeedGenerationStore(guarded,'fixture').base.path==='feedIndexGenerations/fixture' } catch { if(callable===true)throw Error('production-bind-failed') } finally { await raw.terminate() }
    console.log(JSON.stringify({lifecycle,identity,maintenance,read,business,callable,feed,retention,calls,logo,binding,account,disabledRejected,foreignRefsRejected}));`;
  const off = isolated(script, { GCLOUD_PROJECT: c.projectId });
  assert.equal(off.callable, 'failed-precondition'); assert.equal(off.feed, false);
  assert.equal(off.retention, 'rejected'); assert.equal(off.calls, 0); assert.equal(off.logo, 'rejected');
  assert.equal(off.lifecycle.enabled, false); assert.equal(off.identity.enabled, false);
  assert.equal(off.binding, false); assert.equal(off.account, false);
  assert.equal(off.disabledRejected, true);
  assert.equal(off.foreignRefsRejected, true);
  for (const phase of ['active', 'rollback']) {
    const result = isolated(script, environment(phase));
    assert(result.lifecycle.enabled && result.identity.enabled && result.maintenance.enabled);
    assert.equal(result.callable, true); assert.equal(result.feed, true);
    assert.equal(result.retention, 'checked'); assert.equal(result.logo, 'idle');
    assert.equal(result.calls, phase === 'active' ? 4 : 3);
    assert.equal(result.read.enabled, phase === 'active');
    assert.equal(result.business.correctionsEnabled, phase === 'active');
    assert.equal(result.binding, true); assert.equal(result.account, true);
    assert.equal(result.disabledRejected, true);
    assert.equal(result.foreignRefsRejected, true);
  }
});

test('identity digests cannot be reused across projects even for the same synthetic key and account', () => {
  const key = Buffer.alloc(32, 7);
  const dev = createArchiveIdentityCodec('shoutout-dev-46c81', key);
  const prod = createArchiveIdentityCodec(c.projectId, key);
  assert.notEqual(dev.digest('email', 'fixture@example.test'), prod.digest('email', 'fixture@example.test'));
  assert.notEqual(dev.digest('account', 'fixture'), prod.digest('account', 'fixture'));
});
