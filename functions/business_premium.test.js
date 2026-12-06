import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchPremiumConfiguration, branchPremiumDeploymentProfile, branchPremiumState, validateSetBranchPremium } from './business_branch_premium.js';
import { Timestamp } from 'firebase-admin/firestore';
import { businessPremiumConfiguration, businessPremiumDeploymentProfile as profile, premiumState, validatePremiumPublication as publish,
  validateSetBusinessPremium } from './business_premium.js';
const code = expected => e => e.code === expected;

test('branch phases default off, enforce scope during rollback, and validate both parent incarnations',()=>{
  assert.equal(branchPremiumConfiguration.enabled,false);
  assert.equal(branchPremiumDeploymentProfile({GCLOUD_PROJECT:'shoutout-dev-46c81',SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE:'rollback'}).enabled,true);
  for(const env of [{},{GCLOUD_PROJECT:'other'},{GCLOUD_PROJECT:'shoutout-dev-46c81',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080'}])assert.equal(branchPremiumDeploymentProfile({...env,SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE:'active'}).acceptV3,false);
  assert.throws(()=>branchPremiumDeploymentProfile({SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE:'typo'}));
  const at=Timestamp.now(),data={schemaVersion:1,userId:'u',businessLocationId:'one',active:true,revision:1,updatedAt:at,profileCreateTime:at,locationCreateTime:at};
  assert.deepEqual(branchPremiumState(data,'u','one',at,at),{active:true,revision:1});
  assert.deepEqual(branchPremiumState(undefined,'u','one'),{active:false,revision:0});
  for(const patch of [{userId:'other'},{businessLocationId:'two'},{active:'true'},{revision:0},{revision:Number.MAX_SAFE_INTEGER+1},{locationCreateTime:undefined},{updatedAt:'today'},{extra:true}])assert.throws(()=>branchPremiumState({...data,...patch},'u','one',at,at),code('failed-precondition'));
  for(const times of [[Timestamp.fromMillis(0),at],[at,Timestamp.fromMillis(0)]])assert.throws(()=>branchPremiumState(data,'u','one',...times),code('failed-precondition'));
  const input={expectedUserId:'admin',businessId:'u',businessLocationId:'one',active:true,expectedRevision:0,idempotencyKey:'key'};
  assert.deepEqual(validateSetBranchPremium(input),input);
  for(const patch of [{businessLocationId:undefined},{businessLocationId:'one/two'},{price:20},{expectedRevision:-1},{active:1}])assert.throws(()=>validateSetBranchPremium({...input,...patch}),code('invalid-argument'));
});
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
