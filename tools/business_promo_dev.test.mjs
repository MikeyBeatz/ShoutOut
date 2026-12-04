import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promoFunctions, promoProject, promoHash, promoEnvironment, comparePromoCloud, collectPromoIndexPlan, applyPromoIndexPlan, assertPromoRelease, preparePromoArtifacts } from './business_promo_dev.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
const specs = JSON.parse(readFileSync(new URL('../docs/plans/BUSINESS_PROMO_INDEX_PLAN.json', import.meta.url))).indexes.map(({collectionGroup,...s})=>s);
const env = { SHOUTOUT_ARCHIVE_RELEASE_PHASE:'active', SHOUTOUT_MODERATION_QUEUE_PHASE:'active', SHOUTOUT_BUSINESS_LOGO_PHASE:'active',
  SHOUTOUT_GEOGRAPHY_RELEASE_PHASE:'compatibility', SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT:'696035472864-compute@developer.gserviceaccount.com' };
test('promo phases preserve every existing phase and reject invalid artifacts', () => {
  const original = {...env, SHOUTOUT_FEED_READ_RELEASE_PHASE:'active'};
  for(const phase of ['compatibility','active','rollback']) {
    const values=Object.fromEntries(promoEnvironment(original,phase).trim().split('\n').map(s=>s.split('=')));
    assert.deepEqual(values,{...original,SHOUTOUT_BUSINESS_PROMO_PHASE:phase});
  }
  assert.throws(()=>promoEnvironment({},'active'),/existing-phases/);
  assert.throws(()=>promoEnvironment({...env, SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT:'bad\nENV=true'},'active'),/existing-phases/);
  assert.throws(()=>promoEnvironment(env,'other'),/invalid-phase/);
});
const proof = {commit:'a'.repeat(40),branch:'feature/business-promo-active-limit',dirty:'',ci:{headSha:'a'.repeat(40),status:'completed',conclusion:'success',workflowName:'Flutter checks',jobs:[{conclusion:'success',steps:[]}]}};
test('promo release is restricted to exact DEV and requires full existing release checks',()=>{
  assert.throws(()=>assertPromoRelease('shoutout-production-a1b34',proof),/promo-dev-only/);
  assert.throws(()=>assertPromoRelease(promoProject,proof),/required/);
});
test('promo indexes paginate, recognise READY and resume only originally approved missing definitions',async()=>{
  const present=specs.map((s,i)=>({...s,fields:[...s.fields,{fieldPath:'__name__',order:'ASCENDING'}],name:`projects/${promoProject}/databases/(default)/collectionGroups/shouts/indexes/i${i}`,state:'READY'}));
  const all=await collectPromoIndexPlan(async(method,url)=>{assert.equal(new URL(url).searchParams.has('pageSize'),false);return url.includes('pageToken=next')?{indexes:present.slice(1)}:{indexes:present.slice(0,1),nextPageToken:'next'};});
  assert.equal(all.actions.length,0); assert.ok(all.states.every(s=>s.state==='READY'));
  const missing=await collectPromoIndexPlan(async()=>({indexes:[]}));assert.equal(missing.actions.length,3);
  const {digest,...body}=missing;assert.equal(digest,promoHash(body));
  await assert.rejects(applyPromoIndexPlan({...missing,changesTTL:true},{approvedDigest:digest,proof,call:async()=>assert.fail()}),/required/);
  await assert.rejects(collectPromoIndexPlan(async()=>({indexes:[{...present[0],name:'foreign'}]})),/foreign/);
  const other=await collectPromoIndexPlan(async()=>({indexes:[{...present[0],name:present[0].name.replace('/shouts/','/other/')}]}));assert.equal(other.actions.length,3);
  await assert.rejects(collectPromoIndexPlan(async()=>({indexes:[{...present[0],state:'NEEDS_REPAIR'}]})),/index-state/);
});
test('approved index application resumes after partial success and never submits TTL or foreign work',async()=>{
  const good=structuredClone(proof);good.ci.jobs[0].steps=[...requiredTransitionChecks,'Test prepared Business review'].map(name=>({name,conclusion:'success'}));
  assertPromoRelease(promoProject,good);
  const plan=await collectPromoIndexPlan(async()=>({indexes:[]})), writes=[];
  const call=async(method,url,body)=>{
    if(method==='GET') return {indexes:[{...specs[0],name:`projects/${promoProject}/databases/(default)/collectionGroups/shouts/indexes/done`,state:'CREATING'}]};
    writes.push({method,url,body});return {name:'operation'};
  };
  const result=await applyPromoIndexPlan(plan,{approvedDigest:plan.digest,proof:good,call});
  assert.equal(result.submitted,2);assert.equal(result.changesTTL,false);assert.deepEqual(writes.map(x=>x.body),specs.slice(1));
  await assert.rejects(applyPromoIndexPlan({...plan,changesTTL:true},{approvedDigest:plan.digest,proof:good,call}),/invalid-index-plan/);
  await assert.rejects(applyPromoIndexPlan(plan,{approvedDigest:'0'.repeat(64),proof:good,call}),/invalid-index-plan/);
  const one=await collectPromoIndexPlan(async()=>({indexes:specs.slice(0,2).map((s,i)=>({...s,name:`projects/${promoProject}/databases/(default)/collectionGroups/shouts/indexes/i${i}`,state:'READY'}))}));
  await assert.rejects(applyPromoIndexPlan(one,{approvedDigest:one.digest,proof:good,call:async()=>({indexes:[]})}),/plan-drift/);
});
const cloud = () => ({projectId:promoProject,rules:{firestore:'same'},jobs:[{schedule:'* * * * *'}],functions:promoFunctions.map(name=>({name,state:'ACTIVE',runtime:'nodejs22',memory:'256Mi',min:0,max:1,concurrency:1,timeout:name.endsWith('Dev')?60:15,env:{...env},revision:'old'}))});
test('promo cloud comparison preserves resources, other phases, Rules, jobs and unrelated functions',()=>{
  const before=cloud();before.functions.push({name:'getFeedPage',env:{...env},revision:'unchanged'});
  const after=structuredClone(before);for(const f of after.functions.filter(f=>promoFunctions.includes(f.name))){f.env.SHOUTOUT_BUSINESS_PROMO_PHASE='active';f.revision='new';}
  assert.equal(comparePromoCloud(before,after,'active'),true);
  for(const mutate of [s=>s.functions[0].max=2,s=>s.functions[0].env.SHOUTOUT_GEOGRAPHY_RELEASE_PHASE='active',s=>s.functions.at(-1).revision='bad',s=>s.jobs=[],s=>s.rules={}]){
    const bad=structuredClone(after);mutate(bad);assert.throws(()=>comparePromoCloud(before,bad,'active'),/drift/);
  }
});
test('real active and rollback artifacts contain the profile and preserve phases for exactly seven old hosts',()=>{
  const root=resolve(import.meta.dirname,'..');
  for(const phase of ['active','rollback']){
    const manifest=preparePromoArtifacts(root,cloud(),phase);
    assert.deepEqual(Object.keys(manifest.functions),[...promoFunctions]);
    for(const [name,group]of Object.entries(manifest.functions)){
      assert.deepEqual(group.names,[name]);
      assert.ok(group.hashes['business_promo_deployment.js']);
      assert.ok(group.hashes['business_promo_limit.js']);
      assert.equal(readFileSync(resolve(group.source,`.env.${promoProject}`),'utf8'),promoEnvironment(env,phase));
      const pkg=JSON.parse(readFileSync(resolve(group.source,'package.json'),'utf8'));
      assert.equal(pkg.main,name.endsWith('Dev')?'account_deletion_dev.js':'content.js');
      assert.equal(Object.keys(group.hashes).some(s=>s.includes('.test.')||s.includes('integration')),false);
    }
  }
});
