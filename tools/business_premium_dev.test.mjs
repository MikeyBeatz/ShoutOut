import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { premiumProject, premiumFunctions, premiumEnvironment, preparePremiumArtifacts, comparePremiumCloud, assertPremiumRelease, premiumRulesCandidate } from './business_premium_dev.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
import { branchPremiumFunctions, provePremiumCloud } from './business_premium_dev.mjs';
import { promoHash } from './business_promo_dev.mjs';
import { branchPremiumEnvironment, validateBranchCloudSnapshot, prepareBranchPremiumArtifacts,
  assertBranchPremiumArtifact, readBranchPremiumPreflight, prepareBranchPremiumPilot, verifyBranchPremiumPilotShouts,
  branchPremiumPilot } from './business_branch_premium_dev.mjs';
const env = { SHOUTOUT_ARCHIVE_RELEASE_PHASE:'active', SHOUTOUT_MODERATION_QUEUE_PHASE:'active', SHOUTOUT_BUSINESS_LOGO_PHASE:'active',
  SHOUTOUT_GEOGRAPHY_RELEASE_PHASE:'compatibility', SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT:'runtime@example.test', SHOUTOUT_BUSINESS_PROMO_PHASE:'active' };
const values = text => Object.fromEntries(text.trim().split('\n').map(line => {const at=line.indexOf('=');return [line.slice(0,at),line.slice(at+1)];}));
const cloud = () => ({projectId:premiumProject,digest:'baseline',rules:{'cloud.firestore':'old',['firebase.storage/'+premiumProject+'.firebasestorage.app']:'storage'},hosting:'same',jobs:[{schedule:'* * * * *'}],functions:['createShout','cleanupOperationReceipts','getFeedPage'].map(name=>({name,state:'ACTIVE',runtime:'nodejs22',memory:'256Mi',min:0,max:1,concurrency:1,timeout:name==='cleanupOperationReceipts'?60:15,cpu:'1',ingress:'ALLOW_ALL',serviceAccount:'same',secrets:[],iamSha256:'same',service:name,revision:'old',env:{...env,FUNCTION_TARGET:name,EVENTARC_CLOUD_EVENT_SOURCE:`//cloudfunctions.googleapis.com/projects/${premiumProject}/locations/europe-west3/functions/${name}`}}))});
function deployed(before,phase){const after=structuredClone(before);const added=structuredClone(before.functions[0]);added.name='setBusinessPremium';added.service='setbusinesspremium';added.env.FUNCTION_TARGET=added.name;added.env.EVENTARC_CLOUD_EVENT_SOURCE=added.env.EVENTARC_CLOUD_EVENT_SOURCE.replace(/createShout$/,'setBusinessPremium');after.functions.push(added);for(const f of after.functions.filter(f=>premiumFunctions.includes(f.name))){f.env.SHOUTOUT_BUSINESS_PREMIUM_PHASE=phase;f.revision='new';}return after;}
test('premium phases preserve existing options, including the runner without a promo flag',()=>{
 for(const phase of ['compatibility','active','rollback'])assert.deepEqual(values(premiumEnvironment(env,phase)),{...env,SHOUTOUT_BUSINESS_PREMIUM_PHASE:phase});
 const runner={...env};delete runner.SHOUTOUT_BUSINESS_PROMO_PHASE;
 assert.deepEqual(values(premiumEnvironment(runner,'active')),{...runner,SHOUTOUT_BUSINESS_PREMIUM_PHASE:'active'});
 assert.throws(()=>premiumEnvironment({...env,SHOUTOUT_BUSINESS_PROMO_PHASE:'off'},'active'),/existing-promo/);
 assert.throws(()=>premiumEnvironment({...env,SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT:'bad\nKEY=1'},'active'),/existing-phases/);
 assert.throws(()=>premiumEnvironment(env,'unknown'),/existing-promo/);
});
test('exact full CI and Business verification are required; production is refused',()=>{
 const proof={commit:'a'.repeat(40),branch:'feature/business-premium-48h',dirty:'',ci:{headSha:'a'.repeat(40),status:'completed',conclusion:'success',workflowName:'Flutter checks',jobs:[{conclusion:'success',steps:requiredTransitionChecks.map(name=>({name,conclusion:'success'}))}]}};
 assert.throws(()=>assertPremiumRelease(premiumProject,proof),/business-ci/);
 proof.ci.jobs[0].steps.push({name:'Test prepared Business review',conclusion:'success'});assertPremiumRelease(premiumProject,proof);
 assert.throws(()=>assertPremiumRelease('shoutout-production-a1b34',proof),/dev-only/);
 assert.throws(()=>assertPremiumRelease(premiumProject,{...proof,dirty:'M file'}),/clean-exact/);
});
test('cloud comparison allows only the selected functions and explicit Firestore Rules',()=>{
 const before=cloud(),after=deployed(before,'active');assert.equal(comparePremiumCloud(before,after,'active'),true);
 const rules={...before.rules,'cloud.firestore':'candidate'};after.rules=rules;assert.equal(comparePremiumCloud(before,after,'active',rules),true);
 assert.throws(()=>comparePremiumCloud(before,after,'active'),/environment-drift/);
 for(const mutate of [s=>s.functions[0].max=2,s=>s.functions[0].env.SHOUTOUT_ARCHIVE_RELEASE_PHASE='off',s=>s.functions[2].revision='changed',s=>s.jobs=[],s=>s.hosting='changed',s=>s.functions.at(-1).secrets=[{key:'NEW'}],s=>s.functions.at(-1).serviceAccount='changed',s=>s.functions.at(-1).env.FUNCTION_TARGET='other']){
  const bad=structuredClone(after);mutate(bad);assert.throws(()=>comparePremiumCloud(before,bad,'active',rules),/drift/);
 }
 const storage={...rules,['firebase.storage/'+premiumProject+'.firebasestorage.app']:'changed'};
 assert.throws(()=>comparePremiumCloud(before,{...after,rules:storage},'active',storage),/environment-drift/);
});
test('real services namespace and explicit HTTP default preserve raw platform snapshots',()=>{
 const before=cloud();before.functions[0].env.EVENTARC_CLOUD_EVENT_SOURCE=`projects/${premiumProject}/locations/europe-west3/services/createShout`;
 const after=deployed(before,'compatibility');after.functions[0].env.FUNCTION_SIGNATURE_TYPE='http';
 const original=structuredClone(after);assert.equal(comparePremiumCloud(before,after,'compatibility'),true);assert.deepEqual(after,original);
 after.functions.at(-1).env.FUNCTION_SIGNATURE_TYPE='http';assert.equal(comparePremiumCloud(before,after,'compatibility'),true);
});
test('HTTP default handling refuses event signatures, foreign platform sources and changed user configuration',()=>{
 const before=cloud(),after=deployed(before,'active');
 for(const name of ['createShout','setBusinessPremium']){const bad=structuredClone(after);bad.functions.find(f=>f.name===name).env.FUNCTION_SIGNATURE_TYPE='cloudevent';assert.throws(()=>comparePremiumCloud(before,bad,'active'),/non-http/);}
 const foreign=cloud();foreign.functions[0].env.EVENTARC_CLOUD_EVENT_SOURCE='projects/foreign/locations/europe-west3/services/createShout';
 assert.throws(()=>comparePremiumCloud(foreign,deployed(foreign,'active'),'active'),/platform-source-invalid/);
 const bad=structuredClone(after);bad.functions[0].env.SHOUTOUT_ARCHIVE_RELEASE_PHASE='off';assert.throws(()=>comparePremiumCloud(before,bad,'active'),/other-environment-drift/);
});
test('compatibility, active and rollback artifacts contain the real three-function dependency closure',()=>{
 const root=resolve(import.meta.dirname,'..');
 for(const phase of ['compatibility','active','rollback']){
  const manifest=preparePremiumArtifacts(root,cloud(),phase);assert.deepEqual(Object.keys(manifest.functions),premiumFunctions);
  for(const [name,group]of Object.entries(manifest.functions)){
   assert.deepEqual(group.names,[name]);assert.ok(group.hashes['business_premium.js']);assert.ok(group.hashes['cleanup_operation_receipts.js']);
   assert.deepEqual(values(readFileSync(resolve(group.source,`.env.${premiumProject}`),'utf8')),{...env,SHOUTOUT_BUSINESS_PREMIUM_PHASE:phase});
   assert.equal(Object.keys(group.hashes).some(path=>path.includes('.test.')||path.includes('integration')),false);
  }
 }
 assert.throws(()=>preparePremiumArtifacts(root,{...cloud(),projectId:'foreign'},'active'),/complete-dev/);
});
test('Rules materialization preserves current legal/lifecycle/logo gates and adds only private premium point reads',()=>{
 const root=resolve(import.meta.dirname,'..');
 const result=premiumRulesCandidate(JSON.parse(readFileSync(resolve(root,'config/dev.json'),'utf8')),readFileSync(resolve(root,'firestore.rules'),'utf8'));
 assert.match(result.after,/return true; \/\/ business-logo-gate/);assert.match(result.after,/return true; \/\/ content-lifecycle-gate/);
 assert.match(result.after,/acceptance_2026_11_27/);assert.equal(result.before.includes('match /entitlements/{entitlementId}'),false);
 assert.match(result.before,/function branchPremiumEnabled\(\) \{ return false; \}/);
 assert.match(result.after,/function branchPremiumEnabled\(\) \{ return false; \}/);
 assert.equal(result.after.split('\n').length-result.before.split('\n').length,8);
});

function branchCloud() {
 const before=deployed(cloud(),'active');
 for(const f of before.functions)f.env.SHOUTOUT_BUSINESS_PREMIUM_PHASE='active';
 before.digest=promoHash(Object.fromEntries(Object.entries(before).filter(([k])=>k!=='digest')));return before;
}
function branchDeployed(before,phase){const after=structuredClone(before);for(const f of after.functions.filter(f=>branchPremiumFunctions.includes(f.name))){f.env.SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE=phase;f.revision='branch-new';}return after;}
test('branch scope changes exactly two existing callables, preserving legacy authority phase and all resources',()=>{
 const before=branchCloud();
 for(const phase of ['compatibility','active','rollback']){
  const after=branchDeployed(before,phase);assert.equal(comparePremiumCloud(before,after,phase,before.rules,'branch'),true);
  assert.deepEqual(values(branchPremiumEnvironment(before.functions[0].env,phase)),{...env,SHOUTOUT_BUSINESS_PREMIUM_PHASE:'active',SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE:phase});
  for(const mutate of [s=>s.functions.find(f=>f.name==='cleanupOperationReceipts').revision='changed',
    s=>s.functions[0].env.SHOUTOUT_BUSINESS_PREMIUM_PHASE='rollback',s=>s.functions[0].env.OTHER='changed',
    s=>s.functions[0].iamSha256='changed',s=>s.functions[0].cpu='2',s=>s.functions[0].secrets=[{key:'NEW'}],
    s=>s.functions.pop(),s=>s.hosting='changed',s=>s.jobs=[]]){
   const bad=structuredClone(after);mutate(bad);assert.throws(()=>comparePremiumCloud(before,bad,phase,before.rules,'branch'),/drift|missing/);
  }
 }
 assert.throws(()=>comparePremiumCloud(before,before,'active',before.rules,'anything'),/invalid-scope/);
 assert.throws(()=>branchPremiumEnvironment({...env,SHOUTOUT_BUSINESS_PREMIUM_PHASE:'rollback'},'active'),/active-parent/);
});
test('branch preparation binds digest, exact source and two dependency closures for every compatible phase',()=>{
 const root=resolve(import.meta.dirname,'..'),before=branchCloud();validateBranchCloudSnapshot(before);
 for(const phase of ['compatibility','active','rollback']){
  const manifest=prepareBranchPremiumArtifacts(root,before,phase);assert.deepEqual(Object.keys(manifest.functions),branchPremiumFunctions);
  const {digest,...body}=manifest;assert.equal(digest,promoHash(body));
  for(const group of Object.values(manifest.functions)){
   assert.ok(group.hashes['business_branch_premium.js']);assert.match(readFileSync(resolve(group.source,`.env.${premiumProject}`),'utf8'),new RegExp(`SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE=${phase}`));
   assert.equal(Object.keys(group.hashes).some(path=>path.includes('.test.')),false);
  }
  assert.match(readFileSync(manifest.rulesPath,'utf8'),/branchPremiumEnabled\(\) \{ return true; \}/);
  assert.throws(()=>assertBranchPremiumArtifact(root,manifest,before,{dirty:'M file'},digest),/clean-exact/);
 }
 for(const mutate of [s=>s.digest='bad',s=>s.projectId='foreign',s=>s.functions.pop(),s=>s.functions[0].max=2]){
  const bad=structuredClone(before);mutate(bad);assert.throws(()=>validateBranchCloudSnapshot(bad),/invalid-snapshot|profile-drift/);
 }
});
test('branch prover rejects an account manifest before any network call',async()=>{
 let calls=0;await assert.rejects(provePremiumCloud(async()=>{calls++;},branchCloud(),{kind:'business-premium-dev',functions:{}},undefined,{scope:'branch'}),/branch-manifest/);assert.equal(calls,0);
});
const pilotPreflight=()=>({projectId:premiumProject,checkedAt:new Date().toISOString(),writes:0,profiles:[{id:branchPremiumPilot.userId,status:'active',branches:
 [branchPremiumPilot.freeLocationId,branchPremiumPilot.paidLocationId].map(id=>({id,active:true,deleted:false,revision:0,createTime:'2026-01-01T00:00:00Z'}))}]});
test('pilot preparation needs a current client and unchanged existing parents; no database writes or extra fixture',async()=>{
 const preflight=pilotPreflight();assert.throws(()=>prepareBranchPremiumPilot(preflight,'a'.repeat(40)),/client-preflight/);
 assert.throws(()=>prepareBranchPremiumPilot({...preflight,checkedAt:'2000-01-01'},'a'.repeat(40),true),/client-preflight/);
 assert.throws(()=>prepareBranchPremiumPilot({...preflight,projectId:'foreign'},'a'.repeat(40),true),/client-preflight/);
 const changed=structuredClone(preflight);changed.profiles[0].branches[0].revision=2;
 assert.throws(()=>prepareBranchPremiumPilot(changed,'a'.repeat(40),true),/parents-unavailable/);
 let accessed=false;await assert.rejects(readBranchPremiumPreflight({projectId:'foreign',collection(){accessed=true;}}),/dev-database/);assert.equal(accessed,false);
 const plan=prepareBranchPremiumPilot(preflight,'a'.repeat(40),true);assert.equal(plan.maxNewShouts,2);assert.equal(plan.writes,0);
 const shouts=['A','B'].map((label,i)=>({id:label,authorId:'it_business',title:`MVP branch ${label} aaaaaaa`,businessLocationId:i?branchPremiumPilot.paidLocationId:branchPremiumPilot.freeLocationId,
  businessHighlighted:!!i,businessSpotlight:!!i,createdAt:1000000+i*120000,expiresAt:1000000+i*120000+(i?4320:2880)*60000}));
 assert.equal(verifyBranchPremiumPilotShouts(plan,shouts).verified,2);
 for(const mutate of [s=>s.push({...s[1],id:'third'}),s=>s[1].businessLocationId='other',s=>s[0].expiresAt++,s=>s[1].businessSpotlight=false,
  s=>{s[1].createdAt--;s[1].expiresAt--;},s=>s[1].authorId='other']){
  const bad=structuredClone(shouts);mutate(bad);assert.throws(()=>verifyBranchPremiumPilotShouts(plan,bad),/pilot/);
 }
 assert.throws(()=>verifyBranchPremiumPilotShouts({...plan,maxNewShouts:3},shouts),/pilot-scope/);
});
test('bounded read-only preflight refuses active old grants, incomplete parents and deleted accounts',async()=>{
 function database({legacy,grant,deleted=false,role='business',extra=false}={}){
  const timestamp={toDate:()=>new Date('2026-01-01T00:00:00Z')};
  const snapshot=(id,data,ref)=>({id,exists:data!==undefined,data:()=>data,get:key=>data?.[key],createTime:timestamp,ref});
  const entitlement=data=>({doc:()=>({get:async()=>snapshot('premium',data)})});
  const branches=[branchPremiumPilot.freeLocationId,branchPremiumPilot.paidLocationId].map(id=>snapshot(id,{active:true,deleted:false},{collection:()=>entitlement(grant)}));
  const profile=snapshot('it_business',{status:'active'},{collection:name=>name==='entitlements'?entitlement(legacy):{limit:()=>({get:async()=>({size:branches.length,docs:branches})})}});
  const reads=[];
  return {projectId:premiumProject,reads,collection(name){reads.push(name);return{limit:()=>({get:async()=>({size:extra?51:1,docs:[profile]})})};},doc:path=>path,
   async getAll(...paths){reads.push(...paths);return [snapshot('',{role,level:2}),snapshot('',{}),snapshot('',deleted?{}:undefined),snapshot('',{count:2})];}};
 }
 const db=database();const result=await readBranchPremiumPreflight(db);assert.equal(result.writes,0);assert.equal(result.profiles[0].branches.length,2);
 assert.ok(db.reads.includes('rateLimits/it_business/actions/shout'));assert.equal(db.reads.some(path=>path.includes('Auth')),false);
 await assert.rejects(readBranchPremiumPreflight(database({legacy:{active:true}})),/original-grant/);
 await assert.rejects(readBranchPremiumPreflight(database({grant:{active:true}})),/state-invalid/);
 await assert.rejects(readBranchPremiumPreflight(database({deleted:true})),/account-unavailable/);
 await assert.rejects(readBranchPremiumPreflight(database({role:'user'})),/account-unavailable/);
 await assert.rejects(readBranchPremiumPreflight(database({extra:true})),/inventory-budget/);
});
