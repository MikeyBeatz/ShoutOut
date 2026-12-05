import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { businessPremiumConfiguration, businessPremiumDeploymentProfile as profile, premiumState, validatePremiumPublication as publish,
  validateSetBusinessPremium } from './business_premium.js';
const code = expected => e => e.code === expected;
test('premium phases are opt-in, exact DEV only and never implicitly active in emulator or rollback', () => {
  assert.equal(businessPremiumConfiguration.enabled, false);
  for (const phase of ['off','compatibility','rollback']) assert.equal(profile({ SHOUTOUT_BUSINESS_PREMIUM_PHASE: phase, GCLOUD_PROJECT:'shoutout-dev-46c81' }).enabled,false);
  assert.equal(profile({SHOUTOUT_BUSINESS_PREMIUM_PHASE:'active',GCLOUD_PROJECT:'shoutout-dev-46c81'}).enabled,true);
  for(const env of [{GCLOUD_PROJECT:'other'}, {GCLOUD_PROJECT:'shoutout-dev-46c81',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080'}]) assert.equal(profile({...env,SHOUTOUT_BUSINESS_PREMIUM_PHASE:'active'}).enabled,false);
  assert.throws(()=>profile({SHOUTOUT_BUSINESS_PREMIUM_PHASE:'typo'}));
  assert.throws(()=>profile({GCLOUD_PROJECT:'one',GOOGLE_CLOUD_PROJECT:'two'}));
});
test('all ordinary publications are exactly 48h, and extended durations are whole 3–7 days only',()=>{
  for(const isBusiness of [false,true]) {
    publish({durationMinutes:2880},{isBusiness});
    for(const durationMinutes of [15,60,1440,2879,2881,4320,10080]) assert.throws(()=>publish({durationMinutes},{isBusiness}),code('invalid-argument'));
  }
  for(const durationMinutes of [4320,5760,7200,8640,10080]) publish({durationMinutes,businessExtendedDuration:true},{isBusiness:true,active:true});
  for(const durationMinutes of [2880,4321,10081]) assert.throws(()=>publish({durationMinutes,businessExtendedDuration:true},{isBusiness:true,active:true}),code('invalid-argument'));
  for(const fields of [{businessExtendedDuration:true},{businessHighlighted:true,businessSpotlight:true}]) {
    assert.throws(()=>publish({durationMinutes:4320,...fields},{isBusiness:true}),code('permission-denied'));
    assert.throws(()=>publish({durationMinutes:4320,...fields},{isBusiness:false,active:true}),code('permission-denied'));
  }
  publish({durationMinutes:2880,businessHighlighted:true,businessSpotlight:true},{isBusiness:true,active:true});
  for(const field of ['businessHighlighted','businessSpotlight']) assert.throws(()=>publish({durationMinutes:2880,[field]:true},{isBusiness:true,active:true}),code('invalid-argument'));
});
test('missing entitlement denies premium; corrupt identity/types/revisions fail closed',()=>{
  assert.deepEqual(premiumState(undefined,'u'),{active:false,revision:0});
  const valid={schemaVersion:1,userId:'u',active:true,revision:1,updatedAt:Timestamp.now(),profileCreateTime:Timestamp.now()};
  assert.deepEqual(premiumState(valid,'u'),{active:true,revision:1});
  assert.throws(()=>premiumState(valid,'u',Timestamp.fromMillis(0)),code('failed-precondition'));
  for(const patch of [{userId:'other'},{active:'true'},{revision:0},{revision:Number.MAX_SAFE_INTEGER+1},{updatedAt:'today'},{extra:true}]) assert.throws(()=>premiumState({...valid,...patch},'u'),code('failed-precondition'));
});
test('manual decisions admit only a boolean grant and an exact bounded revision',()=>{
  const valid={expectedUserId:'admin',businessId:'business',active:true,expectedRevision:0,idempotencyKey:'key'};
  assert.deepEqual(validateSetBusinessPremium(valid),valid);
  for(const patch of [{price:10},{active:'true'},{expectedRevision:-1},{businessId:'a/b'},{expectedRevision:Number.MAX_SAFE_INTEGER}]) assert.throws(()=>validateSetBusinessPremium({...valid,...patch}),code('invalid-argument'));
});
