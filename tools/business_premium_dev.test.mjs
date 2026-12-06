import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { premiumProject, premiumFunctions, premiumEnvironment, preparePremiumArtifacts, comparePremiumCloud, assertPremiumRelease, premiumRulesCandidate } from './business_premium_dev.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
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
