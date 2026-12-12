import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { businessPremiumPath, setBusinessPremiumOperation as setPremium } from './business_premium.js';
import { branchPremiumPath, setBranchPremiumOperation as setBranch } from './business_branch_premium.js';
import { createShoutOperation as create } from './create_shout.js';
import { createFeedRuntime } from './feed_runtime.js';
import { isBusinessPromoWriter } from './business_promo_limit.js';
import { legalAcceptanceId } from './callable_security.js';
import { receiptMayBePurged } from './cleanup_operation_receipts.js';
import { accountPurgeStages } from './account_purge_policy.js';
import { operationTestKey } from './test_helpers.js';
import { createContentLifecycleDatabase } from './content_lifecycle.js';
import { branchPublicationRatePath, branchPublicationScope } from './business_branch_publication_limits.js';
const enabled=process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8080';
const app=enabled?initializeApp({projectId:'shoutout-rules-test'},'business-premium'):null,db=app?getFirestore(app):null;
after(async()=>{if(app){await db.terminate();await deleteApp(app);}});
const code=expected=>e=>e.code===expected;
async function fixture(t){
  const admin=randomUUID(),uid=randomUUID(),personal=randomUUID(),now=new Date(),ids=[];
  const user=async(id,level)=>{
    await db.doc('users/'+id).set({nickname:'Fixture',avatarId:'fox',avatarBackgroundStart:'teal',avatarBackgroundEnd:'navy',avatarGradientDirection:'topLeftBottomRight'});
    await db.doc(`users/${id}/legal/${legalAcceptanceId}`).set({});
    await db.doc('accountRoles/'+id).set({level,role:level===2?'business':level===5?'administrator':'user'});
  };
  await user(admin,5);await user(uid,2);await user(personal,1);
  await db.doc('businessProfiles/'+uid).set({status:'active'});
  await db.doc(`businessProfiles/${uid}/locations/one`).set({active:true,deleted:false,geocodingStatus:'verified',location:new GeoPoint(50.53,14.13),displayName:'Fixture'});
  const request=(data,id=admin)=>({auth:{uid:id,token:{email:'fixture@example.test',email_verified:true}},app:{appId:'fixture'},data});
  let serial=0;
  const decision=(active,revision,id=admin,key)=>request({expectedUserId:id,businessId:uid,active,expectedRevision:revision,idempotencyKey:operationTestKey(key??`decision-${serial++}`,now)},id);
  const publication=(fields={},id=uid)=>request({expectedUserId:id,idempotencyKey:operationTestKey(`publish-${serial++}`,now),title:'Fixture',text:'Synthetic',categories:['Dotaz'],durationMinutes:2880,
    ...(id===uid?{businessLocationId:'one'}:{location:{latitude:50.53,longitude:14.13}}),...fields},id);
  const run=async(req,{database=db,...options}={})=>{const result=await create(req,database,()=>now,{businessPremiumEnabled:true,...options});ids.push(result.shoutId);return result;};
  t.after(async()=>{
    for(const id of ids)await db.recursiveDelete(db.doc('shouts/'+id));
    for(const id of [admin,uid,personal]){
      for(const c of ['serverOperations','businessActivationAudits'])for(const field of ['userId','authorId','applicationId'])for(const row of (await db.collection(c).where(field,'==',id).get()).docs)await row.ref.delete();
      for(const c of ['users','publicProfiles','accountRoles','businessProfiles','accountDeletionRequests','rateLimits','bans'])await db.recursiveDelete(db.doc(c+'/'+id));
    }
  });
  return{admin,uid,personal,now,request,decision,publication,run,track:id=>ids.push(id),clock:()=>now,entitlement:db.doc(businessPremiumPath(uid))};
}
test('admin/owner grant, CAS refusal, audit, lost response retry and historical grant after revocation',{skip:!enabled},async t=>{
  const f=await fixture(t),first=f.decision(true,0);
  assert.deepEqual(await setPremium(first,db,f.clock),{active:true,revision:1});
  const time=(await f.entitlement.get()).updateTime;
  await setPremium(first,db,f.clock);assert(time.isEqual((await f.entitlement.get()).updateTime));
  await assert.rejects(setPremium(f.decision(false,0),db,f.clock),code('failed-precondition'));
  await db.doc('accountRoles/'+f.admin).update({level:6});await setPremium(f.decision(false,1),db,f.clock);
  await setPremium(first,db,f.clock);assert.equal((await f.entitlement.get()).get('active'),false);assert.equal((await f.entitlement.get()).get('revision'),2);
  const audits=(await db.collection('businessActivationAudits').where('applicationId','==',f.uid).get()).docs;assert.equal(audits.length,2);
  assert(audits.every(a=>a.get('administratorId')===f.admin&&a.get('action')==='setPremium'));
  const receipts=(await db.collection('serverOperations').where('authorId','==',f.uid).get()).docs;
  assert(receipts.every(r=>receiptMayBePurged(r.data(),Timestamp.fromMillis(f.now.getTime()+7*86400000))));
  f.now.setTime(f.now.getTime()+7*86400000);
  await assert.rejects(setPremium(first,db,f.clock),e=>e.code==='failed-precondition'&&e.message==='operation-expired');
});
test('Auth/App Check, staff role, deleted target and changed account are checked before grant or replay',{skip:!enabled},async t=>{
  const f=await fixture(t),req=f.decision(true,0);
  for(const patch of [{auth:null},{app:null}])await assert.rejects(setPremium({...req,...patch},db,f.clock),code('unauthenticated'));
  await assert.rejects(setPremium(f.decision(true,0,f.uid),db,f.clock),code('permission-denied'));
  await assert.rejects(setPremium({...req,data:{...req.data,expectedUserId:f.personal}},db,f.clock),code('unauthenticated'));
  await setPremium(req,db,f.clock);await db.doc('accountRoles/'+f.admin).update({level:4});
  await assert.rejects(setPremium(req,db,f.clock),code('permission-denied'));
  await db.doc('accountRoles/'+f.admin).update({level:5});await db.doc('accountDeletionRequests/'+f.uid).set({userId:f.uid});
  await assert.rejects(setPremium(req,db,f.clock),code('failed-precondition'));
  assert.equal((await f.entitlement.get()).get('revision'),1);
});
test('fixed 48h works for personal and unpaid Business, invalid and unentitled options are atomic refusals',{skip:!enabled},async t=>{
  const f=await fixture(t);
  for(const id of [f.uid,f.personal]){const r=await f.run(f.publication({},id));const s=(await db.doc('shouts/'+r.shoutId).get()).data();assert.equal(s.expiresAt.toMillis()-s.createdAt.toMillis(),48*3600000);}
  const before=await db.doc(`rateLimits/${f.uid}/actions/shout`).get();
  for(const fields of [{durationMinutes:60},{durationMinutes:4320,businessExtendedDuration:true},{businessHighlighted:true,businessSpotlight:true}])await assert.rejects(f.run(f.publication(fields)),e=>['invalid-argument','permission-denied'].includes(e.code));
  assert(before.updateTime.isEqual((await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).updateTime));
  await f.entitlement.set({schemaVersion:1,userId:f.uid,active:'invalid',revision:1,updatedAt:Timestamp.now()});
  f.now.setTime(f.now.getTime()+1100);await f.run(f.publication());
  await assert.rejects(f.run(f.publication({durationMinutes:4320,businessExtendedDuration:true})),code('failed-precondition'));
});
test('revocation blocks later extensions but keeps published duration and old successful receipt replay',{skip:!enabled},async t=>{
  const f=await fixture(t);await setPremium(f.decision(true,0),db,f.clock);
  const req=f.publication({durationMinutes:10080,businessExtendedDuration:true}),r=await f.run(req),source=db.doc('shouts/'+r.shoutId),before=await source.get();
  await setPremium(f.decision(false,1),db,f.clock);await f.run(req);assert(before.updateTime.isEqual((await source.get()).updateTime));
  await assert.rejects(f.run(f.publication({durationMinutes:4320,businessExtendedDuration:true})),code('permission-denied'));
});
test('revocation while publication is in progress is checked at its final entitlement read',{skip:!enabled},async t=>{
  const f=await fixture(t);await setPremium(f.decision(true,0),db,f.clock);
  let seen,release,once=false;const reached=new Promise(r=>seen=r),gate=new Promise(r=>release=r);
  const wrapped=new Proxy(db,{get(target,key){if(key==='runTransaction')return fn=>db.runTransaction(tx=>fn(new Proxy(tx,{get(t,k){if(k==='getAll')return async(...refs)=>{if(!once&&refs.some(r=>r.path===businessPremiumPath(f.uid))){once=true;seen();await gate;}return t.getAll(...refs);};const v=t[k];return typeof v==='function'?v.bind(t):v;}})));const v=target[key];return typeof v==='function'?v.bind(target):v;}});
  const flight=create(f.publication({durationMinutes:4320,businessExtendedDuration:true}),wrapped,f.clock,{businessPremiumEnabled:true});
  const outcome=flight.then(()=>null,e=>e);
  await reached;try {await setPremium(f.decision(false,1),db,f.clock);} finally {release();}assert.equal((await outcome).code,'permission-denied');
});
test('real promo writer keeps two-slot limit for bundled promotion; legacy off path and old posts remain usable',{skip:!enabled},async t=>{
  const f=await fixture(t);await setPremium(f.decision(true,0),db,f.clock);
  await db.doc('feedIndexControl/current').set({schemaVersion:1,revision:1,mode:'off',readGenerationId:null,writeGenerationIds:[]});
  t.after(()=>db.doc('feedIndexControl/current').delete());
  const rt=createFeedRuntime(db,{getUser:async()=>({})},{enabled:true,cardStateEnabled:false,newsRuntimeEnabled:false,contentLifecycleEnabled:false,contentCaptureEnabled:false,contentMaintenanceEnabled:false,enforceArchiveDisclosure:false,moderationQueueEnabled:false,businessPromoEnabled:true,clock:f.clock});
  assert(isBusinessPromoWriter(rt.indexWriter));
  const options={database:rt.database,indexWriter:rt.indexWriter,businessPromoEnabled:true};
  for(let n=0;n<2;n++){const r=await f.run(f.publication({businessHighlighted:true,businessSpotlight:true}),options);assert(r.shoutId);f.now.setTime(f.now.getTime()+1100);}
  await assert.rejects(f.run(f.publication({businessHighlighted:true,businessSpotlight:true}),options),code('resource-exhausted'));
  f.now.setTime(f.now.getTime()+1100);const legacy=f.publication({durationMinutes:60});const r=await create(legacy,db,f.clock,{businessPremiumEnabled:false});
  t.after(()=>db.recursiveDelete(db.doc('shouts/'+r.shoutId)));
  assert.deepEqual(await create(legacy,db,f.clock,{businessPremiumEnabled:true}),r);
});
test('concurrent admin decisions have one winner and existing account purge owns entitlement and audit',{skip:!enabled},async t=>{
  const f=await fixture(t),results=await Promise.allSettled([setPremium(f.decision(true,0),db,f.clock),setPremium(f.decision(false,0),db,f.clock)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await f.entitlement.get()).get('revision'),1);
  const stages=accountPurgeStages(f.uid);assert(stages.some(s=>s.collection==='businessActivationAudits'&&s.field==='applicationId'));
  assert(stages.some(s=>s.direct===`businessProfiles/${f.uid}`));
  await db.recursiveDelete(db.doc('businessProfiles/'+f.uid));assert.equal((await f.entitlement.get()).exists,false);
  await assert.rejects(setPremium(f.decision(true,0),db,f.clock),code('failed-precondition'));
});

test('new V2 client works during compatibility/rollback; unsupported versions and an off server refuse it',{skip:!enabled},async t=>{
  const f=await fixture(t),req=f.publication({publicationPolicyVersion:2});
  await assert.rejects(create(req,db,f.clock,{businessPremiumEnabled:false,businessPremiumCompatibilityEnabled:false}),code('invalid-argument'));
  const result=await create(req,db,f.clock,{businessPremiumEnabled:false,businessPremiumCompatibilityEnabled:true});f.track(result.shoutId);
  assert.equal((await db.doc('shouts/'+result.shoutId).get()).get('expiresAt').toMillis()-f.now.getTime(),48*3600000);
  assert.deepEqual(await create(req,db,f.clock,{businessPremiumEnabled:true}),result);
  await assert.rejects(create({...req,data:{...req.data,publicationPolicyVersion:4}},db,f.clock,{businessPremiumEnabled:true}),code('invalid-argument'));
});

test('48h changes the content end only: archive remains expiry plus 7-day history plus 60-day archive',{skip:!enabled},async t=>{
  const f=await fixture(t);await db.doc('contentLifecycleControl/current').set({schemaVersion:1,mode:'active',revision:1});
  const lifecycle=createContentLifecycleDatabase(db,{enabled:true,clock:f.clock});
  const result=await create(f.publication(),lifecycle,f.clock,{businessPremiumEnabled:true});f.track(result.shoutId);
  const thread=await db.doc('contentLifecycleThreads/'+result.shoutId).get(),source=await db.doc('shouts/'+result.shoutId).get();
  assert.equal(thread.get('publicUntil').toMillis(),f.now.getTime()+2*86400000);
  assert.equal(thread.get('historyUntil').toMillis(),f.now.getTime()+9*86400000);
  assert.equal(thread.get('retainUntil').toMillis(),f.now.getTime()+69*86400000);
  assert((await db.doc('contentLifecycleArchive/'+source.get('contentArchiveKey')).get()).exists);
  t.after(async()=>{for(const d of (await db.collection('contentLifecycleArchive').where('threadId','==',result.shoutId).get()).docs)await d.ref.delete();await thread.ref.delete();await db.doc('contentLifecycleControl/current').delete();});
});

test('a replaced Business profile cannot inherit a dangling old grant or replay its original decision',{skip:!enabled},async t=>{
  const f=await fixture(t),req=f.decision(true,0);await setPremium(req,db,f.clock);
  const original=await f.entitlement.get();await db.doc('businessProfiles/'+f.uid).delete();await db.doc('businessProfiles/'+f.uid).set({status:'active'});
  await assert.rejects(setPremium(req,db,f.clock),code('failed-precondition'));
  await assert.rejects(f.run(f.publication({durationMinutes:4320,businessExtendedDuration:true})),code('failed-precondition'));
  assert(original.updateTime.isEqual((await f.entitlement.get()).updateTime));
  await f.run(f.publication());
});

const branchRequest = (f, locationId, active, expectedRevision, key) => ({...f.decision(active,expectedRevision,f.admin,key),
  data:{...f.decision(active,expectedRevision,f.admin,key).data,businessLocationId:locationId}});
const branchOptions = {businessBranchPremiumEnabled:true};
const spacingOptions = {...branchOptions,businessBranchPublicationEnabled:true};
async function secondSpacingBranch(f) {
  await db.doc(`businessProfiles/${f.uid}/locations/two`).set({active:true,deleted:false,geocodingStatus:'verified',location:new GeoPoint(50.54,14.14),displayName:'Two'});
}
async function branchRateReference(f,id='one') {
  const [profile,branch]=await db.getAll(db.doc('businessProfiles/'+f.uid),db.doc(`businessProfiles/${f.uid}/locations/${id}`));
  return db.doc(branchPublicationRatePath(branchPublicationScope(f.uid,id,profile.createTime,branch.createTime)));
}
test('different branches publish concurrently; same-branch retries are charged once and its spacing survives lost replies',{skip:!enabled},async t=>{
  const f=await fixture(t);await secondSpacingBranch(f);
  const one=f.publication(),two=f.publication({businessLocationId:'two'});
  const [a,b]=await Promise.all([f.run(one,spacingOptions),f.run(two,spacingOptions)]);
  assert.notEqual(a.shoutId,b.shoutId);
  assert.equal((await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).get('count'),2);
  assert.equal((await f.run(one,spacingOptions)).shoutId,a.shoutId);
  const pending=f.publication();
  await assert.rejects(f.run(pending,spacingOptions),e=>e.code==='resource-exhausted'&&e.message==='rate-shout-branch-cooldown');
  f.now.setTime(f.now.getTime()+119999);
  await assert.rejects(f.run(pending,spacingOptions),e=>e.message==='rate-shout-branch-cooldown');
  f.now.setTime(f.now.getTime()+1);
  await f.run(pending,spacingOptions);
  assert.equal((await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).get('count'),3);
});
test('same-branch concurrent distinct requests have one winner and personal spacing stays unchanged',{skip:!enabled},async t=>{
  const f=await fixture(t),results=await Promise.allSettled([f.run(f.publication(),spacingOptions),f.run(f.publication(),spacingOptions)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.message,'rate-shout-branch-cooldown');
  await f.run(f.publication({},f.personal),spacingOptions);
  await assert.rejects(f.run(f.publication({},f.personal),spacingOptions),e=>e.message==='rate-shout-cooldown');
});
test('pre-activation and removed publications remain in branch spacing without migrating or resetting the shared ledger',{skip:!enabled},async t=>{
  const f=await fixture(t);await secondSpacingBranch(f);
  const old=await f.run(f.publication(),branchOptions);
  await db.doc('shouts/'+old.shoutId).update({status:'deleted'});
  await assert.rejects(f.run(f.publication(),spacingOptions),e=>e.message==='rate-shout-branch-cooldown');
  await f.run(f.publication({businessLocationId:'two'}),spacingOptions);
  const rate=db.doc(`rateLimits/${f.uid}/actions/shout`);
  assert.equal((await rate.get()).get('count'),2);
  await rate.update({count:50});
  f.now.setTime(f.now.getTime()+120000);
  await f.run(f.publication(),spacingOptions);
  assert.equal((await rate.get()).get('count'),51);
  assert.equal((await (await branchRateReference(f)).get()).get('count'),2);
});
test('one branch reaching 50 cannot block another; stored activation survives disabled flags and same-branch races',{skip:!enabled},async t=>{
  const f=await fixture(t);await secondSpacingBranch(f);
  await f.run(f.publication(),spacingOptions);
  const one=await branchRateReference(f);await one.update({count:49});
  f.now.setTime(f.now.getTime()+120000);
  const races=await Promise.allSettled([f.run(f.publication(),spacingOptions),f.run(f.publication(),spacingOptions)]);
  assert.equal(races.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await one.get()).get('count'),50);
  // The loser can hit spacing first, but the next ready request must hit daily.
  f.now.setTime(f.now.getTime()+120000);
  const off={...branchOptions,businessBranchPublicationEnabled:false,businessBranchPublicationCaptureEnabled:false};
  await assert.rejects(f.run(f.publication(),off),e=>e.message==='rate-shout-branch-daily-limit');
  await f.run(f.publication({businessLocationId:'two'}),spacingOptions);
  assert.equal((await (await branchRateReference(f,'two')).get()).get('count'),1);
  assert.equal((await one.get()).get('count'),50);
});
test('capture reconciles an intervening legacy writer before activation without resetting its window or counting a replay twice',{skip:!enabled},async t=>{
  const f=await fixture(t),capture={...branchOptions,businessBranchPublicationCaptureEnabled:true};
  await f.run(f.publication(),capture);
  const ref=await branchRateReference(f),before=await ref.get();
  assert.equal(before.get('mode'),'capture');
  f.now.setTime(f.now.getTime()+120000);
  await f.run(f.publication(),branchOptions); // Original writer has no scoped ledger.
  assert.equal((await ref.get()).get('count'),1);
  f.now.setTime(f.now.getTime()+120000);
  const request=f.publication(),result=await f.run(request,spacingOptions);
  const active=await ref.get();assert.equal(active.get('count'),3);assert.equal(active.get('mode'),'active');
  assert(active.get('windowStartedAt').isEqual(before.get('windowStartedAt')));
  assert.equal((await f.run(request,spacingOptions)).shoutId,result.shoutId);
  assert((await ref.get()).updateTime.isEqual(active.updateTime));
});
test('each active branch resets its own 24h window even when the aggregate window resets earlier',{skip:!enabled},async t=>{
  const f=await fixture(t);await secondSpacingBranch(f);
  for(const businessLocationId of ['one','two'])await f.run(f.publication({businessLocationId}),spacingOptions);
  const origin=f.now.getTime();
  f.now.setTime(origin+86400000);await f.run(f.publication(),spacingOptions);
  f.now.setTime(origin+90000000);await f.run(f.publication({businessLocationId:'two'}),spacingOptions);
  const two=await branchRateReference(f,'two');await two.update({count:50});
  const window=(await two.get()).get('windowStartedAt');
  f.now.setTime(origin+172800000);await f.run(f.publication(),spacingOptions);
  await assert.rejects(f.run(f.publication({businessLocationId:'two'}),spacingOptions),e=>e.message==='rate-shout-branch-daily-limit');
  assert((await two.get()).get('windowStartedAt').isEqual(window));
  f.now.setTime(origin+176400000);await f.run(f.publication({businessLocationId:'two'}),spacingOptions);
  assert.equal((await two.get()).get('count'),1);
});
test('capture window rollover adopts recent legacy publications instead of resetting their count',{skip:!enabled},async t=>{
  const f=await fixture(t),capture={...branchOptions,businessBranchPublicationCaptureEnabled:true};
  await f.run(f.publication(),capture);
  f.now.setTime(f.now.getTime()+86401000);
  await f.run(f.publication(),branchOptions);
  const legacyWindow=(await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).get('windowStartedAt');
  f.now.setTime(f.now.getTime()+120000);
  await f.run(f.publication(),spacingOptions);
  const rate=await (await branchRateReference(f)).get();
  assert.equal(rate.get('count'),2);assert(rate.get('windowStartedAt').isEqual(legacyWindow));
});
test('branch spacing also works through the real content-lifecycle database adapter',{skip:!enabled},async t=>{
  const f=await fixture(t);await secondSpacingBranch(f);
  await db.doc('contentLifecycleControl/current').set({schemaVersion:1,mode:'active',revision:1});
  const database=createContentLifecycleDatabase(db,{enabled:true,clock:f.clock}), ids=[];
  t.after(async()=>{
    for(const id of ids){
      for(const row of (await db.collection('contentLifecycleArchive').where('threadId','==',id).get()).docs)await row.ref.delete();
      await db.doc('contentLifecycleThreads/'+id).delete();
    }
    await db.doc('contentLifecycleControl/current').delete();
  });
  for(const businessLocationId of ['one','two']){
    const result=await f.run(f.publication({businessLocationId}),{...spacingOptions,database});ids.push(result.shoutId);
    assert.equal((await db.doc('contentLifecycleThreads/'+result.shoutId).get()).exists,true);
  }
  await assert.rejects(f.run(f.publication(),{...spacingOptions,database}),e=>e.message==='rate-shout-branch-cooldown');
  assert.equal((await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).get('count'),2);
});
test('branch grants do not leak across branches; global grants and old clients cannot bypass the selected branch',{skip:!enabled},async t=>{
  const f=await fixture(t);await db.doc(`businessProfiles/${f.uid}/locations/two`).set({active:true,deleted:false,geocodingStatus:'verified',location:new GeoPoint(50.54,14.14),displayName:'Two'});
  await setPremium(f.decision(true,0),db,f.clock); // Legacy grant deliberately remains present.
  await setBranch(branchRequest(f,'one',true,0,'branch-one'),db,f.clock);
  const free=await f.run(f.publication({businessLocationId:'two',publicationPolicyVersion:3}),branchOptions);
  assert.equal((await db.doc('shouts/'+free.shoutId).get()).get('businessLocationId'),'two');
  for(const version of [undefined,2,3])await assert.rejects(f.run(f.publication({businessLocationId:'two',publicationPolicyVersion:version,durationMinutes:4320,businessExtendedDuration:true}),branchOptions),code('permission-denied'));
  f.now.setTime(f.now.getTime()+120000);
  const paid=await f.run(f.publication({businessLocationId:'one',publicationPolicyVersion:3,durationMinutes:4320,businessExtendedDuration:true}),branchOptions);
  assert.equal((await db.doc('shouts/'+paid.shoutId).get()).get('expiresAt').toMillis()-f.now.getTime(),3*86400000);
  assert.equal((await db.doc(branchPremiumPath(f.uid,'two')).get()).exists,false);
});

test('branch CAS, replay after revoke, role checks and deletion fence preserve audit and seven-day receipt',{skip:!enabled},async t=>{
  const f=await fixture(t),req=branchRequest(f,'one',true,0,'branch-on');
  await assert.rejects(setBranch({...req,auth:{...req.auth,uid:f.uid},data:{...req.data,expectedUserId:f.uid}},db,f.clock),code('permission-denied'));
  await assert.rejects(setBranch({...req,app:undefined},db,f.clock),code('unauthenticated'));
  await setBranch(req,db,f.clock);const ref=db.doc(branchPremiumPath(f.uid,'one')),before=await ref.get();
  await setBranch(req,db,f.clock);assert(before.updateTime.isEqual((await ref.get()).updateTime));
  await assert.rejects(setBranch(branchRequest(f,'one',false,0,'branch-stale'),db,f.clock),code('failed-precondition'));
  await setBranch(branchRequest(f,'one',false,1,'branch-off'),db,f.clock);await setBranch(req,db,f.clock);
  assert.equal((await ref.get()).get('active'),false);
  const audits=(await db.collection('businessActivationAudits').where('applicationId','==',f.uid).get()).docs;
  assert.equal(audits.length,2);assert(audits.every(r=>r.get('businessLocationId')==='one'&&r.get('action')==='setBranchPremium'));
  for(const r of (await db.collection('serverOperations').where('authorId','==',f.uid).get()).docs)assert.equal(r.get('expiresAt').toMillis()-r.get('createdAt').toMillis(),7*86400000);
  await db.doc('accountDeletionRequests/'+f.uid).set({status:'pending'});
  await assert.rejects(setBranch(branchRequest(f,'one',true,2,'after-delete'),db,f.clock),code('failed-precondition'));
  await assert.rejects(f.run(f.publication(),branchOptions),code('failed-precondition'));
});

test('two admins racing a branch have one winner; replacing its document cannot inherit the old entitlement',{skip:!enabled},async t=>{
  const f=await fixture(t),results=await Promise.allSettled([setBranch(branchRequest(f,'one',true,0,'race-a'),db,f.clock),setBranch(branchRequest(f,'one',false,0,'race-b'),db,f.clock)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const branch=db.doc(`businessProfiles/${f.uid}/locations/one`),body=(await branch.get()).data();
  await branch.delete();await branch.set(body);
  await assert.rejects(setBranch(branchRequest(f,'one',true,1,'replace'),db,f.clock),code('failed-precondition'));
  await assert.rejects(f.run(f.publication({businessExtendedDuration:true,durationMinutes:4320}),branchOptions),code('failed-precondition'));
  await f.run(f.publication(),branchOptions); // Free publishing does not need any entitlement.
});

test('branch policy applies the same two-minute and fifty-per-day budget to personal and all Business branches',{skip:!enabled},async t=>{
  const f=await fixture(t);
  for(const uid of [f.uid,f.personal]){
    const ref=db.doc(`rateLimits/${uid}/actions/shout`);
    await ref.set({lastAt:Timestamp.fromMillis(f.now.getTime()-1000),windowStartedAt:Timestamp.fromDate(f.now),count:1});
    await assert.rejects(f.run(f.publication({},uid),branchOptions),e=>e.code==='resource-exhausted'&&e.message==='rate-shout-cooldown');
    await ref.update({lastAt:Timestamp.fromMillis(f.now.getTime()-120000),count:49});
    await f.run(f.publication({},uid),branchOptions);assert.equal((await ref.get()).get('count'),50);
    f.now.setTime(f.now.getTime()+120000);
    await assert.rejects(f.run(f.publication({},uid),branchOptions),e=>e.code==='resource-exhausted'&&e.message==='rate-shout-daily-limit');
  }
});

test('V3 is rejected off, accepted in compatibility, and its receipt survives a return to the compatible server',{skip:!enabled},async t=>{
  const f=await fixture(t),req=f.publication({publicationPolicyVersion:3});
  await assert.rejects(f.run(req),code('invalid-argument'));
  const r=await f.run(req,{businessBranchPremiumCompatibilityEnabled:true});
  assert.deepEqual(await f.run(req,{businessBranchPremiumCompatibilityEnabled:false}),r);
});

test('revoking a branch during publication prevents new use, preserves old content and never restores an expired grant',{skip:!enabled},async t=>{
  const f=await fixture(t);const grant=branchRequest(f,'one',true,0,'race-grant');await setBranch(grant,db,f.clock);
  const original=f.publication({durationMinutes:4320,businessExtendedDuration:true}),published=await f.run(original,branchOptions);
  const source=db.doc('shouts/'+published.shoutId),before=await source.get();f.now.setTime(f.now.getTime()+120000);
  let seen,release,once=false;const reached=new Promise(r=>seen=r),gate=new Promise(r=>release=r);
  const wrapped=new Proxy(db,{get(target,key){if(key==='runTransaction')return fn=>db.runTransaction(tx=>fn(new Proxy(tx,{get(t,k){if(k==='getAll')return async(...refs)=>{if(!once&&refs.some(r=>r.path===branchPremiumPath(f.uid,'one'))){once=true;seen();await gate;}return t.getAll(...refs);};const v=t[k];return typeof v==='function'?v.bind(t):v;}})));const v=target[key];return typeof v==='function'?v.bind(target):v;}});
  const outcome=create(f.publication({durationMinutes:4320,businessExtendedDuration:true}),wrapped,f.clock,{businessPremiumEnabled:true,...branchOptions}).then(()=>null,e=>e);
  await reached;try{await setBranch(branchRequest(f,'one',false,1,'race-revoke'),db,f.clock);}finally{release();}
  assert.equal((await outcome).code,'permission-denied');assert.deepEqual(await f.run(original,branchOptions),published);
  assert(before.updateTime.isEqual((await source.get()).updateTime));
  f.now.setTime(f.now.getTime()+7*86400000);
  await assert.rejects(setBranch(grant,db,f.clock),e=>e.code==='failed-precondition'&&e.message==='operation-expired');
  assert.equal((await db.doc(branchPremiumPath(f.uid,'one')).get()).get('active'),false);
});

test('a failed branch audit write rolls back the entitlement and receipt together',{skip:!enabled},async t=>{
  const f=await fixture(t),req=branchRequest(f,'one',true,0,'audit-failure');
  const wrapped=new Proxy(db,{get(target,key){if(key==='runTransaction')return fn=>db.runTransaction(tx=>fn(new Proxy(tx,{get(t,k){if(k==='create')return (ref,...args)=>{if(ref.path.startsWith('businessActivationAudits/'))throw Error('fixture-audit-failure');return t.create(ref,...args);};const v=t[k];return typeof v==='function'?v.bind(t):v;}})));const v=target[key];return typeof v==='function'?v.bind(target):v;}});
  await assert.rejects(setBranch(req,wrapped,f.clock),/fixture-audit-failure/);
  assert.equal((await db.doc(branchPremiumPath(f.uid,'one')).get()).exists,false);
  assert.equal((await db.collection('serverOperations').where('authorId','==',f.uid).get()).size,0);
  assert.equal((await db.collection('businessActivationAudits').where('applicationId','==',f.uid).get()).size,0);
});

test('two paid branches still share exactly two company promotion slots through the real writer',{skip:!enabled},async t=>{
  const f=await fixture(t);await db.doc(`businessProfiles/${f.uid}/locations/two`).set({active:true,deleted:false,geocodingStatus:'verified',location:new GeoPoint(50.54,14.14),displayName:'Two'});
  for(const location of ['one','two'])await setBranch(branchRequest(f,location,true,0,'promo-'+location),db,f.clock);
  await db.doc('feedIndexControl/current').set({schemaVersion:1,revision:1,mode:'off',readGenerationId:null,writeGenerationIds:[]});t.after(()=>db.doc('feedIndexControl/current').delete());
  const rt=createFeedRuntime(db,{getUser:async()=>({})},{enabled:true,cardStateEnabled:false,newsRuntimeEnabled:false,contentLifecycleEnabled:false,contentCaptureEnabled:false,contentMaintenanceEnabled:false,enforceArchiveDisclosure:false,moderationQueueEnabled:false,businessPromoEnabled:true,clock:f.clock});
  const options={database:rt.database,indexWriter:rt.indexWriter,businessPromoEnabled:true,...spacingOptions};
  for(const location of ['one','two']){await f.run(f.publication({businessLocationId:location,businessHighlighted:true,businessSpotlight:true}),options);f.now.setTime(f.now.getTime()+120000);}
  await assert.rejects(f.run(f.publication({businessHighlighted:true,businessSpotlight:true}),options),e=>e.code==='resource-exhausted'&&e.message==='business-promo-active-limit');
});
