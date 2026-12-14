import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {before,after,beforeEach,test} from 'node:test';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,writeBatch,runTransaction,serverTimestamp,Timestamp,updateDoc} from 'firebase/firestore';
import {branchPremiumRulesCandidate} from './business_branch_premium_candidate.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
let env;
before(async()=>{env=await initializeTestEnvironment({projectId:'shoutout-rules-test',firestore:{host:'127.0.0.1',port:8080,
  rules:branchPremiumRulesCandidate(JSON.parse(readFileSync(new URL('../../config/dev.json',import.meta.url))),readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8'))}});});
after(async()=>{if(env){await env.clearFirestore();await env.cleanup();}});
const db=(uid='writer',verified=true)=>env.authenticatedContext(uid,{email:`${uid}@example.test`,email_verified:verified}).firestore();
const seed=rows=>env.withSecurityRulesDisabled(async c=>{for(const [path,data]of rows)await setDoc(doc(c.firestore(),path),data);});
const get=async path=>{let value;await env.withSecurityRulesDisabled(async c=>{value=(await getDoc(doc(c.firestore(),path))).data();});return value;};
const oldRate=(count=1,{last=120000,start=180000}={})=>({lastAt:Timestamp.fromMillis(Date.now()-last),windowStartedAt:Timestamp.fromMillis(Date.now()-start),lastEventId:'earlier',count});
const report=(target='target',uid='writer')=>({reporterId:uid,targetUserId:target,reason:'Synthetic report',status:'open',createdAt:serverTimestamp()});
const log=(uid='writer')=>({userId:uid,action:'synthetic',code:'test',message:'Synthetic diagnostic',createdAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+60*86400000)});
beforeEach(async()=>{await env.clearFirestore();await seed([
  ['users/writer',{nickname:'Writer'}],['publicProfiles/writer',{nickname:'Writer'}],['users/writer/legal/acceptance_2026_11_27',{}],
  ['users/target',{nickname:'Target'}],['publicProfiles/target',{nickname:'Target'}],['publicProfiles/other-target',{nickname:'Other'}],
  ['feedIndexControl/current',{schemaVersion:2,mode:'active',revision:1,readGenerationId:'feed-v3',cardReadGenerationId:'feed-v3',cardWriteGenerationIds:['feed-v3'],writeGenerationIds:['feed-v3']}],
]);});
async function writeReport({target='target',store=db(),uid='writer',reserve=true,event=null,payload=null}={}){
  const id=`${uid}_${target}`;
  return runTransaction(store,async tx=>{
    const ref=doc(store,`rateLimits/${uid}/actions/report`), prior=await tx.get(ref);
    if(reserve)tx.set(ref,{lastAt:serverTimestamp(),lastEventId:event??`account_${id}`,windowStartedAt:prior.exists()?prior.data().windowStartedAt:serverTimestamp(),count:(prior.data()?.count??0)+1});
    tx.set(doc(store,`accountReports/${id}`),payload??report(target,uid));
  });
}
async function writeLog({id='log-one',store=db(),uid='writer',reserve=true,event=null,payload=null,reset=false}={}){
  return runTransaction(store,async tx=>{
    const ref=doc(store,`rateLimits/${uid}/actions/clientError`),prior=await tx.get(ref);
    if(reserve)tx.set(ref,{lastAt:serverTimestamp(),lastEventId:event??id,windowStartedAt:!prior.exists()||reset?serverTimestamp():prior.data().windowStartedAt,count:reset?1:(prior.data()?.count??0)+1});
    tx.set(doc(store,`clientErrorLogs/${id}`),payload??log(uid));
  });
}

test('valid existing account and matching report reservation commit atomically',async()=>{
  await assertSucceeds(writeReport());assert.equal((await get('rateLimits/writer/actions/report')).count,1);
  assert.equal((await get('accountReports/writer_target')).targetUserId,'target');
});
for(const state of ['missing','deleted','pending','self','spoof','wrong-event','no-rate'])test(`account report rejects ${state} without spending quota`,async()=>{
  if(state==='deleted')await seed([['publicProfiles/target',{accountStatus:'deleted'}]]);
  if(state==='pending')await seed([['accountDeletionRequests/target',{status:'pending'}]]);
  await assertFails(writeReport({target:state==='missing'?'missing':state==='self'?'writer':'target',
    reserve:state!=='no-rate',event:state==='wrong-event'?'fake':null,payload:state==='spoof'?report('target','other'):null}));
  assert.equal(await get('rateLimits/writer/actions/report'),undefined);
});
for(const action of ['report','log'])for(const state of ['anonymous','unverified','banned','pending'])test(`${action} rejects ${state} actor`,async()=>{
  if(state==='banned')await seed([['bans/writer',{expiresAt:null}]]);
  if(state==='pending')await seed([['accountDeletionRequests/writer',{status:'pending'}]]);
  const store=state==='anonymous'?env.unauthenticatedContext().firestore():db('writer',state!=='unverified');
  await assertFails(action==='report'?writeReport({store}):writeLog({store}));
});
test('report shares 20/day and minute cooldown with content and bug reports',async()=>{
  for(const old of [oldRate(20),oldRate(1,{last:30000})]){
    await seed([['rateLimits/writer/actions/report',old]]);await assertFails(writeReport());
    assert.equal((await get('rateLimits/writer/actions/report')).count,old.count);
    assert.equal(await get('accountReports/writer_target'),undefined);
  }
});
test('20th report is allowed after cooldown; request 21 is denied',async()=>{
  await seed([['rateLimits/writer/actions/report',oldRate(19)]]);await assertSucceeds(writeReport());
  await assertFails(writeReport({target:'other-target'}));assert.equal((await get('rateLimits/writer/actions/report')).count,20);
});
test('two competing report transactions cannot both consume a slot in the same minute',async()=>{
  const results=await Promise.allSettled([writeReport(),writeReport({target:'other-target'})]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await get('rateLimits/writer/actions/report')).count,1);
});
test('lost report acknowledgement retried after cooldown cannot overwrite or consume another slot',async()=>{
  await writeReport();await seed([['rateLimits/writer/actions/report',oldRate(1)]]);
  await assertFails(writeReport({payload:{...report(),reason:'Changed retry'}}));
  assert.equal((await get('accountReports/writer_target')).reason,'Synthetic report');assert.equal((await get('rateLimits/writer/actions/report')).count,1);
});
test('log requires its own reservation and exact event, not a report reservation',async()=>{
  await assertFails(writeLog({reserve:false}));await assertFails(writeLog({event:'different-log'}));
  const store=db(),batch=writeBatch(store);batch.set(doc(store,'rateLimits/writer/actions/report'),{...oldRate(),lastAt:serverTimestamp(),windowStartedAt:serverTimestamp(),count:1,lastEventId:'log-one'});
  batch.set(doc(store,'clientErrorLogs/log-one'),log());await assertFails(batch.commit());
});
test('last log slot succeeds, 121st is denied and report quota is independent',async()=>{
  await seed([['rateLimits/writer/actions/clientError',oldRate(119)],['rateLimits/writer/actions/report',oldRate(20)]]);
  await assertSucceeds(writeLog());await assertFails(writeLog({id:'log-two'}));
  assert.equal((await get('rateLimits/writer/actions/clientError')).count,120);assert.equal((await get('rateLimits/writer/actions/report')).count,20);
});
test('log cooldown denies a second transaction and rollback removes its document',async()=>{
  await writeLog();await assertFails(writeLog({id:'log-two'}));assert.equal(await get('clientErrorLogs/log-two'),undefined);
  assert.equal((await get('rateLimits/writer/actions/clientError')).count,1);
});
test('log hour resets on server time, not an arbitrary early client reset',async()=>{
  await seed([['rateLimits/writer/actions/clientError',oldRate(120)]]);await assertFails(writeLog({reset:true}));
  await seed([['rateLimits/writer/actions/clientError',oldRate(120,{start:3601000})]]);await assertSucceeds(writeLog({reset:true}));
  assert.equal((await get('rateLimits/writer/actions/clientError')).count,1);
});
for(const patch of [{userId:'other'},{message:'x'.repeat(501)},{expiresAt:Timestamp.fromMillis(Date.now()+62*86400000)},{action:''}])test(`malformed log ${Object.keys(patch)} rolls back its quota`,async()=>{
  await assertFails(writeLog({payload:{...log(),...patch}}));assert.equal(await get('rateLimits/writer/actions/clientError'),undefined);
});
test('no clientError quota reset, removal, or foreign write; other self settings remain usable',async()=>{
  await writeLog();await assertFails(setDoc(doc(db(),'rateLimits/foreign/actions/clientError'),oldRate()));
  await assertFails(updateDoc(doc(db(),'rateLimits/writer/actions/clientError'),{count:0}));
  await assertSucceeds(updateDoc(doc(db(),'users/writer'),{language:'en'}));
});
