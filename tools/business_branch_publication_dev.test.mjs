import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { publicationEnvironment, preparePublicationArtifacts, assertPublicationArtifact, collectPublicationIndexPlan, applyPublicationIndexPlan } from './business_branch_publication_dev.mjs';
import { comparePremiumCloud, premiumProject } from './business_premium_dev.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
import { promoHash } from './business_promo_dev.mjs';
const env={SHOUTOUT_BUSINESS_PREMIUM_PHASE:'active',SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE:'active',SHOUTOUT_ARCHIVE_RELEASE_PHASE:'active'};
function cloud(){return{projectId:premiumProject,rules:{'cloud.firestore':'rules',[`firebase.storage/${premiumProject}.firebasestorage.app`]:'storage'},hosting:'hosting',jobs:[],
  functions:['createShout','setBusinessPremium','getFeedPage'].map(name=>({name,state:'ACTIVE',runtime:'nodejs22',memory:'256Mi',min:0,max:1,concurrency:1,timeout:15,cpu:'1',ingress:'ALLOW_ALL',serviceAccount:'service',iamSha256:'iam',secrets:[],service:name,revision:'old',env:{...env,FUNCTION_TARGET:name}}))};}
const proof=commit=>({commit,dirty:'',branch:'fix/publication-fixture',ci:{headSha:commit,status:'completed',conclusion:'success',workflowName:'Flutter checks',
  jobs:[{conclusion:'success',steps:[...requiredTransitionChecks,'Test prepared Business review'].map(name=>({name,conclusion:'success'}))}]}});

test('publication environment preserves authority and refuses unknown phases or a return to compatibility',()=>{
  for(const phase of ['compatibility','active','rollback']){
    const values=Object.fromEntries(publicationEnvironment(env,phase).trim().split('\n').map(line=>{const at=line.indexOf('=');return[line.slice(0,at),JSON.parse(line.slice(at+1))];}));
    assert.deepEqual(values,{...env,SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE:phase});
  }
  for(const change of [{SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE:'off'},{SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE:'unknown'},{SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE:'active'},{SHOUTOUT_INJECT:'x\ny'}])
    assert.throws(()=>publicationEnvironment({...env,...change},'compatibility'));
});

test('exact source, full CI, artifact hashes and selective deployment config are all required',t=>{
  const build=resolve(import.meta.dirname,'../build');mkdirSync(build,{recursive:true});
  const root=mkdtempSync(resolve(build,'publication-artifact-fixture-'));
  t.after(()=>{const actual=realpathSync(root);assert(actual.startsWith(realpathSync(build)+sep));rmSync(actual,{recursive:true,force:true});});
  mkdirSync(resolve(root,'functions'));
  for(const [name,body]of Object.entries({'content.js':"import './helper.js';\nexport const createShout = {};\n",'helper.js':'export const value = 1;\n',
    'package.json':JSON.stringify({name:'fixture',private:true,type:'module',scripts:{test:'never'},engines:{node:'22'}}),'package-lock.json':'{}\n'}))writeFileSync(resolve(root,'functions',name),body);
  writeFileSync(resolve(root,'.gitignore'),'build/\n');
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
  git(['init','-b','fix/publication-fixture']);git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-m','Fixture']);
  const commit=git(['rev-parse','HEAD']),before=cloud(),manifest=preparePublicationArtifacts(root,before,'compatibility'),p=proof(commit);
  assert.equal(assertPublicationArtifact(root,manifest,before,p,manifest.digest),true);
  assert.throws(()=>assertPublicationArtifact(root,manifest,before,{...p,commit:'a'.repeat(40)},manifest.digest));
  assert.throws(()=>assertPublicationArtifact(root,manifest,before,{...p,dirty:'modified'},manifest.digest));
  assert.throws(()=>assertPublicationArtifact(root,manifest,before,p,'bad'));
  const group=manifest.functions.createShout,original=readFileSync(group.deployConfig,'utf8');
  writeFileSync(group.deployConfig,JSON.stringify({functions:{source:root,codebase:'default'}}));
  assert.throws(()=>assertPublicationArtifact(root,manifest,before,p,manifest.digest),/config-drift/);
  writeFileSync(group.deployConfig,original);writeFileSync(resolve(group.source,'extra.js'),'unreviewed');
  assert.throws(()=>assertPublicationArtifact(root,manifest,before,p,manifest.digest),/extra-artifact/);
  rmSync(resolve(group.source,'extra.js'));
  writeFileSync(resolve(group.source,'helper.js'),'tampered');
  assert.throws(()=>assertPublicationArtifact(root,manifest,before,p,manifest.digest),/artifact-hash/);
});

test('one exact missing index is resumable and cannot modify another project, definition or TTL',async()=>{
  const p=proof('a'.repeat(40));let indexes=[],writes=0;
  const call=async(method,url,body)=>{
    assert(url.startsWith(`https://firestore.googleapis.com/v1/projects/${premiumProject}/databases/(default)/collectionGroups/shouts/indexes`));
    if(method==='GET')return{indexes};
    assert.equal(method,'POST');writes++;
    indexes=[{...body,fields:[...body.fields,{fieldPath:'__name__',order:'DESCENDING'}],name:`projects/${premiumProject}/databases/(default)/collectionGroups/shouts/indexes/one`,state:'CREATING'}];return{name:'operation'};
  };
  const plan=await collectPublicationIndexPlan(call);assert.equal(plan.actions.length,1);
  assert.equal((await applyPublicationIndexPlan(plan,{approvedDigest:plan.digest,proof:p,call})).submitted,1);
  assert.equal((await applyPublicationIndexPlan(plan,{approvedDigest:plan.digest,proof:p,call})).submitted,0);assert.equal(writes,1);
  indexes[0].state='READY';assert.equal((await collectPublicationIndexPlan(call)).state,'READY');
  for(const patch of [{projectId:'foreign'},{changesTTL:true},{actions:[{method:'DELETE',resource:'foreign'}]}]){
    const {digest:ignored,...body}=plan,bad={...body,...patch};bad.digest=promoHash(bad);
    await assert.rejects(applyPublicationIndexPlan(bad,{approvedDigest:bad.digest,proof:p,call}));
  }
  await assert.rejects(collectPublicationIndexPlan(async()=>({indexes:[{name:'projects/foreign/indexes/one'}]})));
});

test('publication cloud comparison permits only the selected source/revision and new phase',()=>{
  const before=cloud(),after=structuredClone(before);after.functions[0].env.SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE='active';after.functions[0].revision='new';
  assert.equal(comparePremiumCloud(before,after,'active',before.rules,'publication'),true);
  for(const mutate of [s=>s.functions[1].revision='changed',s=>s.functions[0].max=2,s=>s.jobs.push({name:'new'}),s=>s.rules['cloud.firestore']='changed',s=>s.functions[0].env.SHOUTOUT_ARCHIVE_RELEASE_PHASE='off']){
    const bad=structuredClone(after);mutate(bad);assert.throws(()=>comparePremiumCloud(before,bad,'active',before.rules,'publication'));
  }
});
