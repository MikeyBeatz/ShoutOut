import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {target,agent,agentRole,member,digest,sanitizeAuth,policyState,addAgentRole,invariant,makeTransitionPlan,validateTransitionPlan,transitionStep} from './registration_protection_state.mjs';
import {createRegistrationCloud,verifyReleaseGate} from './registration_protection_cloud.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {collectAuditMetrics,auditStopReason,verifyManagedWebKey} from './registration_protection_audit.mjs';
import {loadConfig,archiveWebConfig,businessIdentityWebConfig,registrationProtectionWebConfig,fingerprint,buildHostingConfig,validateConfig} from './web_environment.mjs';

const sourceCommit='a'.repeat(40),owner='owner@example.test',artifactDigest='b'.repeat(64),operator=digest(owner);
const clone=x=>structuredClone(x);
const required=['Test','Test development tools','Test Firestore Rules and server transactions','Test final account retention cleanup','Build web'];
function fixture() {
  let now=Date.parse('2026-12-14T15:00:00Z');
  const data={cfg:{name:`projects/${target.number}/config`,subtype:'FIREBASE_AUTH',signIn:{email:{enabled:true,passwordRequired:true}},emailPrivacyConfig:{enableImprovedEmailPrivacy:true},client:{permissions:{}},authorizedDomains:[`${target.project}.web.app`,`${target.project}.firebaseapp.com`],passwordPolicyConfig:{passwordPolicyEnforcementState:'ENFORCE'}},
    policy:{version:1,etag:'original',bindings:[{role:'roles/owner',members:[`user:${owner}`]},{role:'roles/viewer',members:['group:unrelated@example.test'],condition:{title:'preserve',expression:'true'}}]},identity:null,keys:[{name:`projects/${target.number}/keys/existing`,displayName:'App Check',webSettings:{integrationType:'SCORE',allowedDomains:[`${target.project}.web.app`]}}],apiStates:{},key:{name:`projects/${target.number}/apps/${target.app}/recaptchaEnterpriseConfig`,siteKey:'existing',tokenTtl:'3600s'},app:{name:`projects/${target.number}/services/identitytoolkit.googleapis.com`},quota:{metrics:[]}};
  const calls=[];let failWrite=false,loseAck=false,storeFails=false,saved=null;
  const store={async save(j){if(storeFails)throw Error('disk-failed');saved=clone(j);}};
  const send=async(method,url,body,kind='read')=>{
    calls.push({method,url,body:clone(body),kind});
    const u=new URL(url),p=u.pathname;
    if(kind==='write') {
      assert(saved?.pending,'intent must be saved before every mutation');
      if(failWrite)throw Error('transport-failed');
      if(p.endsWith(':initializeAuth'))data.cfg.subtype='IDENTITY_PLATFORM';
      else if(p.endsWith(':generateServiceIdentity')){data.identity={email:agent};return {status:200,body:{done:true,response:{email:agent}}};}
      else if(p.endsWith(':setIamPolicy')) {assert.equal(body.policy.etag,data.policy.etag);data.policy=clone(body.policy);data.policy.etag='updated';}
      else if(method==='PATCH'&&p.endsWith('/config')){assert.equal(u.searchParams.get('updateMask'),'recaptchaConfig.emailPasswordEnforcementState');assert.deepEqual(Object.keys(body),['recaptchaConfig']);data.cfg.recaptchaConfig??={};data.cfg.recaptchaConfig.emailPasswordEnforcementState=body.recaptchaConfig.emailPasswordEnforcementState;}
      else if(method==='PATCH'&&p.endsWith('/services/identitytoolkit.googleapis.com')){assert.equal(u.searchParams.get('updateMask'),'enforcementMode');data.app.enforcementMode=body.enforcementMode;}
      else throw Error('unexpected-mutation');
      if(loseAck){loseAck=false;throw Error('lost-ack');}
      return {status:200,body:{}};
    }
    if(p.endsWith(':getIamPolicy'))return {status:200,body:clone(data.policy)};
    if(p.includes('/metricDescriptors/')){assert(!p.includes('%2F'));const suffix=p.split('/').at(-1);return {status:200,body:{type:`identitytoolkit.googleapis.com/recaptcha/${suffix}`,metricKind:'DELTA',valueType:suffix==='risk_scores'?'DISTRIBUTION':'INT64'}};}
    if(p.endsWith('/config'))return {status:200,body:clone(data.cfg)};
    if(p.endsWith('/defaultSupportedIdpConfigs'))return {status:200,body:{defaultSupportedIdpConfigs:[{enabled:true,name:'google.com',clientSecret:'NEVER_PERSIST_THIS'}]}};
    if(p.endsWith('/consumerQuotaMetrics'))return {status:200,body:clone(data.quota)};
    if(p.endsWith('/recaptchaEnterpriseConfig'))return {status:200,body:clone(data.key)};
    if(p.endsWith('/keys'))return {status:200,body:{keys:clone(data.keys)}};
    if(p.endsWith('/billingInfo'))return {status:200,body:{billingEnabled:true,billingAccountName:'DO_NOT_EXPORT'}};
    if(p.includes('/serviceAccounts/'))return {status:data.identity?200:404,body:data.identity?clone(data.identity):{}};
    if(p.endsWith('/services/identitytoolkit.googleapis.com')&&u.hostname==='firebaseappcheck.googleapis.com')return {status:200,body:clone(data.app)};
    if(p.includes('/services/'))return {status:200,body:{name:p.slice('/v1/'.length),state:'ENABLED'}};
    throw Error('unexpected-read-'+p);
  };
  const cloud=createRegistrationCloud({send,operator:owner,clock:()=>now,pause:async()=>{},authorizeWrite:async()=>{}});
  const gate={sourceCommit,operator,artifactDigest};
  return {data,calls,store,cloud,gate,now:()=>now,advance:ms=>now+=ms,
    failStore:()=>storeFails=true,failWrite:()=>failWrite=true,loseAck:()=>loseAck=true,
    saved:()=>saved,send,
    async setup(){const s=await cloud.snapshot();const plan=makeTransitionPlan(s,{...gate,now});const journal={planDigest:plan.digest,sourceCommit,completed:[],pending:null,stopped:false};await store.save(journal);return {plan,journal,store,cloud,gate,now:()=>now};},
  };
}

test('one approved transition preserves protected Auth/IAM and restores modes, not the upgrade',async()=>{
  const f=fixture(),ctx=await f.setup();
  for(const phase of ['upgrade','identity','audit','restore'])await transitionStep({...ctx,phase,clientReady:true});
  assert.equal(f.data.cfg.subtype,'IDENTITY_PLATFORM');assert.equal(f.data.app.enforcementMode,'OFF');assert.equal(f.data.cfg.recaptchaConfig.emailPasswordEnforcementState,'OFF');
  assert(f.data.policy.bindings.some(b=>b.condition?.expression==='true'));
  assert.equal(f.data.policy.bindings.filter(b=>b.role===agentRole).length,1);
  assert.equal(ctx.journal.stopped,true);
});
test('read-only snapshots and descriptor paths never export config secrets or personal principal',async()=>{
  const f=fixture(),s=await f.cloud.snapshot();
  assert.equal(await f.cloud.verifyOperator(),operator);await f.cloud.verifyMetricDescriptors();
  assert.doesNotMatch(JSON.stringify(s),/NEVER_PERSIST_THIS|DO_NOT_EXPORT|owner@example/);
  assert(!f.calls.some(c=>c.kind==='write'));
  assert.deepEqual(s.auth.permissions,{disabledUserSignup:false,disabledUserDeletion:false});
});
test('lost upgrade response is reconciled without another POST',async()=>{
  const f=fixture(),ctx=await f.setup();f.loseAck();
  await assert.rejects(transitionStep({...ctx,phase:'upgrade'}),/lost-ack/);
  assert.equal(ctx.journal.pending,'upgrade');
  await transitionStep({...ctx,phase:'upgrade',recover:true});
  assert.equal(f.calls.filter(c=>c.url.endsWith(':initializeAuth')).length,1);
});
test('failed unconfirmed mutation stays STOP/restore-only on restart',async()=>{
  const f=fixture(),ctx=await f.setup();f.failWrite();
  await assert.rejects(transitionStep({...ctx,phase:'upgrade'}),/transport-failed/);
  await assert.rejects(transitionStep({...ctx,phase:'upgrade',recover:true}),/recovery-restore-only/);
  assert.equal(ctx.journal.stopped,true);
  assert.equal(f.calls.filter(c=>c.kind==='write').length,1);
});
test('failed durable intent cannot reach transport',async()=>{
  const f=fixture(),ctx=await f.setup();f.failStore();
  await assert.rejects(transitionStep({...ctx,phase:'upgrade'}),/disk-failed/);
  assert.equal(f.calls.filter(c=>c.kind==='write').length,0);
});
test('identity step does not repeat existing account or existing role',async()=>{
  const f=fixture(),ctx=await f.setup();await transitionStep({...ctx,phase:'upgrade'});
  await transitionStep({...ctx,phase:'identity'});const count=f.calls.filter(c=>c.kind==='write').length;
  await transitionStep({...ctx,phase:'identity',recover:true});
  assert.equal(f.calls.filter(c=>c.kind==='write').length,count);
});
test('audit requires ready client, confirmed setup and permits no second window',async()=>{
  const f=fixture(),ctx=await f.setup();
  await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/upgrade-required/);
  await transitionStep({...ctx,phase:'upgrade'});await transitionStep({...ctx,phase:'identity'});
  await assert.rejects(transitionStep({...ctx,phase:'audit'}),/fresh-client-window-required/);
  await transitionStep({...ctx,phase:'audit',clientReady:true});await transitionStep({...ctx,phase:'restore'});
  await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/stopped-restore-only/);
});
test('delayed client may use confirmed setup, but an expired initial plan cannot upgrade',async()=>{
  const f=fixture(),ctx=await f.setup();f.advance(3600001);
  await assert.rejects(transitionStep({...ctx,phase:'upgrade'}),/plan-expired/);
  const g=fixture(),other=await g.setup();await transitionStep({...other,phase:'upgrade'});await transitionStep({...other,phase:'identity'});
  g.advance(86400000);await transitionStep({...other,phase:'audit',clientReady:true});
});
for(const [name,change]of [
  ['wrong project',s=>s.project='production'],['missing API',s=>delete s.apiStates['identitytoolkit.googleapis.com']],
  ['provider drift',s=>s.providersHash='different'],['quota drift',s=>s.quotaHash='different'],['App Check key drift',s=>s.appCheckKeyHash='different'],
  ['protected Auth drift',s=>s.auth.protectedHash='different'],['IAM drift',s=>s.iam.baseHash='different'],
  ['unexpected enforcement',s=>s.auth.emailMode='ENFORCE'],['replay configuration drift',s=>s.appCheckOtherHash='different'],
  ['old key settings changed',s=>s.keys[0].web.allowAllDomains=true],
])test(`preserve-state gate rejects ${name}`,async()=>{
  const f=fixture(),s=await f.cloud.snapshot(),before=clone(s);change(s);
  assert.throws(()=>invariant(s,before));
});
test('plan rejects tampering, foreign actor/source/artifact and disabled own account actions',async()=>{
  const f=fixture(),s=await f.cloud.snapshot(),p=makeTransitionPlan(s,{...f.gate,now:f.now()});
  for(const key of ['sourceCommit','operator','artifactDigest'])assert.throws(()=>validateTransitionPlan(p,{...f.gate,[key]:'0'.repeat(key==='sourceCommit'?40:64),now:f.now()}));
  const broken=clone(p);broken.constraints.minutes=60;assert.throws(()=>validateTransitionPlan(broken,{...f.gate,now:f.now()}));
  for(const flag of ['disabledUserSignup','disabledUserDeletion']){const state=clone(s);state.auth.permissions[flag]=true;assert.throws(()=>makeTransitionPlan(state,{...f.gate,now:f.now()}));}
});
test('IAM update needs current etag and preserves unrelated conditional bindings',()=>{
  const f=fixture(),before=clone(f.data.policy),next=addAgentRole(before,policyState(before).baseHash);
  assert.deepEqual(before,f.data.policy);assert.deepEqual(next.bindings[1],before.bindings[1]);
  assert(next.bindings.at(-1).members.includes(member));
  assert.throws(()=>addAgentRole({...before,etag:null},policyState(before).baseHash));
  assert.throws(()=>addAgentRole(before,'changed'));
});
test('cloud adapter cannot request ENFORCE or follow arbitrary identity LRO URLs',async()=>{
  const f=fixture();assert.throws(()=>f.cloud.setEmailMode('ENFORCE'));assert.throws(()=>f.cloud.setAppCheckMode('ENFORCED'));
  const cloud=createRegistrationCloud({operator:owner,authorizeWrite:async()=>{},send:async()=>({status:200,body:{name:'https://evil.example/operation'}})});
  await assert.rejects(cloud.createIdentity(),/invalid-identity-operation/);
});
test('partial audit can restore modes and cannot start another window after recovery',async()=>{
  const f=fixture(),ctx=await f.setup();
  await transitionStep({...ctx,phase:'upgrade'});await transitionStep({...ctx,phase:'identity'});
  const partial={...ctx.cloud,setAppCheckMode:async()=>{throw Error('appcheck-lost');}};
  await assert.rejects(transitionStep({...ctx,cloud:partial,phase:'audit',clientReady:true}),/appcheck-lost/);
  assert.equal(f.data.cfg.recaptchaConfig.emailPasswordEnforcementState,'AUDIT');
  await assert.rejects(transitionStep({...ctx,phase:'audit',recover:true,clientReady:true}),/recovery-restore-only/);
  await transitionStep({...ctx,phase:'restore',recover:true});
  assert.equal(f.data.cfg.recaptchaConfig.emailPasswordEnforcementState,'OFF');
  assert.equal(f.data.app.enforcementMode??'OFF','OFF');assert.equal(ctx.journal.stopped,true);
});

test('Auth guards ignore only output policy time and never mutate the input',()=>{
  const f=fixture(),cfg=f.data.cfg;
  cfg.passwordPolicyConfig={passwordPolicyEnforcementState:'ENFORCE',forceUpgradeOnSignin:false,
    passwordPolicyVersions:[{schemaVersion:1,customStrengthOptions:{minPasswordLength:10,maxPasswordLength:4096}}],lastUpdateTime:'2026-12-14T10:00:00Z'};
  const before=clone(cfg),a=sanitizeAuth(cfg);
  assert.deepEqual(cfg,before);
  cfg.passwordPolicyConfig.lastUpdateTime='2026-12-14T11:00:00Z';
  assert.deepEqual(sanitizeAuth(cfg),a);
  for(const change of [p=>p.passwordPolicyEnforcementState='OFF',p=>p.forceUpgradeOnSignin=true,
    p=>p.passwordPolicyVersions[0].customStrengthOptions.minPasswordLength=9,
    p=>p.passwordPolicyVersions[0].customStrengthOptions.containsNumericCharacter=true,
    p=>p.passwordPolicyVersions[0].schemaVersion=2,p=>p.futureSetting='retain-this']) {
    const changed=clone(cfg);change(changed.passwordPolicyConfig);const b=sanitizeAuth(changed);
    assert.notEqual(b.protectedHash,a.protectedHash);assert.notEqual(b.passwordPolicyHash,a.passwordPolicyHash);
    assert.notEqual(b.protectedFieldHashes.passwordPolicyConfig,a.protectedFieldHashes.passwordPolicyConfig);
  }
});

test('absent phone enforcement equals UNSPECIFIED, never explicit OFF or enforcement',()=>{
  const cfg=fixture().data.cfg,a=sanitizeAuth(cfg);cfg.recaptchaConfig={phoneEnforcementState:'RECAPTCHA_PROVIDER_ENFORCEMENT_STATE_UNSPECIFIED'};
  assert.equal(sanitizeAuth(cfg).recapProtectedHash,a.recapProtectedHash);
  for(const phoneEnforcementState of ['OFF','AUDIT','ENFORCE']) {
    cfg.recaptchaConfig.phoneEnforcementState=phoneEnforcementState;
    assert.notEqual(sanitizeAuth(cfg).recapProtectedHash,a.recapProtectedHash);
  }
});

async function readyFixture() {
  const f=fixture(),ctx=await f.setup();
  await transitionStep({...ctx,phase:'upgrade'});await transitionStep({...ctx,phase:'identity'});
  return {f,ctx};
}

test('native PATCH update metadata and materialized phone default allow audit and OFF',async()=>{
  const {f,ctx}=await readyFixture();
  const cloud={...ctx.cloud,setEmailMode:async m=>{
    await ctx.cloud.setEmailMode(m);
    f.data.cfg.passwordPolicyConfig.lastUpdateTime=new Date(f.now()).toISOString();
    f.data.cfg.recaptchaConfig.phoneEnforcementState='RECAPTCHA_PROVIDER_ENFORCEMENT_STATE_UNSPECIFIED';
  }};
  await transitionStep({...ctx,cloud,phase:'audit',clientReady:true});
  await transitionStep({...ctx,cloud,phase:'restore'});
  assert.equal(ctx.journal.modeRestoration.protectedStateMatched,true);assert.equal(ctx.journal.stopped,true);
  assert.equal(f.data.cfg.recaptchaConfig.emailPasswordEnforcementState,'OFF');assert.equal(f.data.app.enforcementMode,'OFF');
});

test('genuine drift fails audit but cannot prevent owned mode-only OFF or erase drift',async()=>{
  const {f,ctx}=await readyFixture();
  const cloud={...ctx.cloud,setAppCheckMode:async m=>{
    await ctx.cloud.setAppCheckMode(m);if(m==='UNENFORCED')f.data.cfg.passwordPolicyConfig.forceUpgradeOnSignin=true;
  }};
  await assert.rejects(transitionStep({...ctx,cloud,phase:'audit',clientReady:true}),/protected-state-drift/);
  const before=clone(f.data.cfg),count=f.calls.filter(c=>c.kind==='write').length;
  await transitionStep({...ctx,phase:'restore'});
  before.recaptchaConfig.emailPasswordEnforcementState='OFF';assert.deepEqual(f.data.cfg,before);
  assert.equal(ctx.journal.modeRestoration.protectedStateMatched,false);
  assert.equal(ctx.journal.modeRestoration.driftReason,'protected-state-drift');
  assert(!ctx.journal.completed.includes('audit'));assert.equal(ctx.journal.stopped,true);
  assert.equal(f.calls.filter(c=>c.kind==='write').length-count,2);
  await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/stopped-restore-only/);
});

test('legacy opaque baseline is not reinterpreted; only OFF recovery may cross schema',async()=>{
  const {f,ctx}=await readyFixture();
  delete ctx.plan.baseline.auth.protectedSchemaVersion;delete ctx.plan.baseline.auth.protectedFieldHashes;
  const {digest:ignored,...body}=ctx.plan;ctx.plan={...body,digest:digest(body)};ctx.journal.planDigest=ctx.plan.digest;
  await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/protected-state-schema-mismatch/);
  f.data.cfg.recaptchaConfig={emailPasswordEnforcementState:'AUDIT'};f.data.app.enforcementMode='UNENFORCED';
  ctx.journal.auditStartedAt=new Date(f.now()).toISOString();
  await transitionStep({...ctx,phase:'restore'});
  assert.equal(ctx.journal.modeRestoration.driftReason,'protected-state-schema-mismatch');
  assert.equal(f.data.app.enforcementMode,'OFF');assert.equal(ctx.journal.stopped,true);
});

for(const [name,change,error] of [
  ['foreign target',s=>s.number='123','unsafe-restore-state'],
  ['email enforcement',s=>s.auth.emailMode='ENFORCE','unsafe-restore-state'],
  ['App Check enforcement',s=>s.appCheckMode='ENFORCED','unsafe-restore-state'],
  ['unknown email mode',s=>s.auth.emailMode='unknown','unsafe-restore-state'],
  ['unknown Auth subtype',s=>s.auth.subtype='unknown','unsafe-restore-state'],
  ['unowned audit',()=>{},'unowned-audit-state'],
])test(`OFF recovery rejects ${name} without a write`,async()=>{
  const {f,ctx}=await readyFixture();f.data.cfg.recaptchaConfig={emailPasswordEnforcementState:'AUDIT'};
  if(name!=='unowned audit')ctx.journal.auditStartedAt=new Date(f.now()).toISOString();
  const cloud={...ctx.cloud,snapshot:async()=>{const s=await ctx.cloud.snapshot();change(s);return s;}};
  const count=f.calls.filter(c=>c.kind==='write').length;
  await assert.rejects(transitionStep({...ctx,cloud,phase:'restore'}),new RegExp(error));
  assert.equal(f.calls.filter(c=>c.kind==='write').length,count);
});

test('lost OFF acknowledgement reconciles only the remaining mode and preserves STOP/window',async()=>{
  const {f,ctx}=await readyFixture();await transitionStep({...ctx,phase:'audit',clientReady:true});
  const start=ctx.journal.auditStartedAt,end=ctx.journal.auditEndsAt;
  f.loseAck();await assert.rejects(transitionStep({...ctx,phase:'restore'}),/lost-ack/);
  assert.equal(ctx.journal.stopped,true);assert.equal(ctx.journal.pending,'restore');
  const count=f.calls.filter(c=>c.kind==='write').length;
  await transitionStep({...ctx,phase:'restore',recover:true});
  assert.equal(f.calls.filter(c=>c.kind==='write').length-count,1);
  const done=f.calls.filter(c=>c.kind==='write').length;await transitionStep({...ctx,phase:'restore',recover:true});
  assert.equal(f.calls.filter(c=>c.kind==='write').length,done);
  assert.equal(ctx.journal.auditStartedAt,start);assert.equal(ctx.journal.auditEndsAt,end);
  assert.equal(f.data.app.enforcementMode,'OFF');assert.equal(ctx.journal.modeRestoration.modeOnly,true);
});

for(const key of ['sourceCommit','operator','artifactDigest'])test(`mode-only OFF still requires the exact ${key}`,async()=>{
  const {f,ctx}=await readyFixture();await transitionStep({...ctx,phase:'audit',clientReady:true});
  const count=f.calls.filter(c=>c.kind==='write').length;
  await assert.rejects(transitionStep({...ctx,phase:'restore',gate:{...ctx.gate,[key]:'0'.repeat(key==='sourceCommit'?40:64)}}),/plan-gate-mismatch/);
  assert.equal(f.calls.filter(c=>c.kind==='write').length,count);
});
test('unprivileged factory is read-only and concurrent IAM rejection is not retried',async()=>{
  let writes=0;
  const blocked=createRegistrationCloud({operator:owner,send:async()=>{writes++;}});
  await assert.rejects(blocked.upgrade(),/write-not-authorized/);assert.equal(writes,0);
  const f=fixture(),ctx=await f.setup();await transitionStep({...ctx,phase:'upgrade'});
  const concurrent=createRegistrationCloud({operator:owner,authorizeWrite:async()=>{},clock:f.now,
    send:async(method,url,body,kind)=>kind==='write'&&url.endsWith(':setIamPolicy')?(writes++,{status:409,body:{}}):f.send(method,url,body,kind)});
  await assert.rejects(transitionStep({...ctx,cloud:concurrent,phase:'identity'}),/mutation-http-409/);
  assert.equal(writes,1);assert.equal(ctx.journal.pending,'identity');
});
test('service identity polls only returned technical operation and never replays creation',async()=>{
  let creates=0,polls=0;
  const cloud=createRegistrationCloud({operator:owner,authorizeWrite:async()=>{},pause:async()=>{},send:async(method,url)=>{
    if(method==='POST'){creates++;return {status:200,body:{name:'operations/allowed-1'}};}
    assert.equal(url,'https://serviceusage.googleapis.com/v1beta1/operations/allowed-1');polls++;
    return {status:200,body:{done:true,response:{email:agent}}};
  }});
  await cloud.createIdentity();assert.equal(creates,1);assert.equal(polls,1);
});
test('Google-owned agent can be opaque to project IAM GET; exact generation and role are confirmed',async()=>{
  const f=fixture();
  const cloud=createRegistrationCloud({operator:owner,authorizeWrite:async()=>{},clock:f.now,send:async(method,url,body,kind)=>
    url.includes('/serviceAccounts/')?{status:404,body:{}}:f.send(method,url,body,kind)});
  const state=await cloud.snapshot();assert.equal(state.identity.exists,null);
  const plan=makeTransitionPlan(state,{...f.gate,now:f.now()}),journal={planDigest:plan.digest,sourceCommit,completed:[],pending:null,stopped:false};
  const ctx={plan,journal,store:f.store,cloud,gate:f.gate,now:f.now};await f.store.save(journal);
  await transitionStep({...ctx,phase:'upgrade'});const confirmed=await transitionStep({...ctx,phase:'identity'});
  assert.equal(confirmed.identity.exists,null);assert.equal(confirmed.iam.hasRole,true);assert.equal(journal.identityProvision.email,agent);
  assert.equal(f.calls.filter(c=>c.url.endsWith(':generateServiceIdentity')).length,1);
});
test('generator response must identify the exact agent, not merely return HTTP success',async()=>{
  for(const response of [{}, {email:'foreign@example.test'}]) {
    const cloud=createRegistrationCloud({operator:owner,authorizeWrite:async()=>{},send:async()=>({status:200,body:{done:true,response}})});
    await assert.rejects(cloud.createIdentity(),/generated-identity-unproven/);
  }
});
async function continuationFixture() {
  const f=fixture(),old=await f.setup();await transitionStep({...old,phase:'upgrade'});
  old.journal.pending='identity';old.journal.plan=old.plan;await f.store.save(old.journal);
  const prior=clone(old.journal),gate={...f.gate,sourceCommit:'c'.repeat(40),artifactDigest:'d'.repeat(64)};
  const state=await f.cloud.snapshot(),plan=makeTransitionPlan(state,{...gate,now:f.now(),priorJournal:prior});
  const journal={planDigest:plan.digest,sourceCommit:gate.sourceCommit,completed:['upgrade'],pending:null,stopped:false};
  await f.store.save(journal);return {f,prior,ctx:{plan,journal,store:f.store,cloud:f.cloud,gate,now:f.now}};
}
test('linked continuation can only bind existing agent; no upgrade/generator replay or lost history',async()=>{
  const {f,prior,ctx}=await continuationFixture();f.data.identity={email:agent};
  const before=clone(prior);await transitionStep({...ctx,phase:'identity'});
  assert.deepEqual(prior,before);assert.equal(ctx.plan.predecessor.checkpointDigest,digest(prior));
  assert.equal(f.calls.filter(c=>c.url.endsWith(':initializeAuth')).length,1);
  assert.equal(f.calls.filter(c=>c.url.endsWith(':generateServiceIdentity')).length,0);
  assert.equal(f.data.policy.bindings.at(-1).role,agentRole);
  assert.deepEqual(ctx.plan.constraints,prior.plan.constraints);
});
test('continuation cannot silently recreate a missing principal after IAM rejects the binding',async()=>{
  const {f,ctx}=await continuationFixture();
  const cloud=createRegistrationCloud({operator:owner,authorizeWrite:async()=>{},clock:f.now,send:async(method,url,body,kind)=>
    kind==='write'&&url.endsWith(':setIamPolicy')?{status:400,body:{}}:f.send(method,url,body,kind)});
  await assert.rejects(transitionStep({...ctx,cloud,phase:'identity'}),/mutation-http-400/);
  assert.equal(f.calls.filter(c=>c.url.endsWith(':generateServiceIdentity')).length,0);
  assert.equal((await f.cloud.snapshot()).iam.hasRole,false);
});
test('continuation rejects STOP, old audit, protected drift, unknown prior phase and foreign actor',async()=>{
  const {f,prior,ctx}=await continuationFixture(),state=await f.cloud.snapshot();
  assert.throws(()=>makeTransitionPlan(state,{...ctx.gate,now:f.now()}));
  for(const patch of [{stopped:true},{auditStartedAt:start},{pending:'upgrade'},{completed:[]}]) {
    assert.throws(()=>makeTransitionPlan(state,{...ctx.gate,now:f.now(),priorJournal:{...prior,...patch}}));
  }
  assert.throws(()=>makeTransitionPlan({...state,providersHash:'drift'},{...ctx.gate,now:f.now(),priorJournal:prior}));
  assert.throws(()=>makeTransitionPlan(state,{...ctx.gate,operator:'0'.repeat(64),now:f.now(),priorJournal:prior}));
});

function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),'shoutout-registration-'));
  t.after(()=>{assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert(resolve(dir).split(/[\\/]/).at(-1).startsWith('shoutout-registration-'));rmSync(dir,{recursive:true,force:true});});return dir;
}
test('durable journal holds exclusive ownership, atomic snapshots and safe paths',async(t)=>{
  const dir=temp(t),path=join(dir,'session.json');
  const store=openRegistrationJournal(path,{allowedRoot:dir});
  await store.save({pending:'upgrade'});assert.deepEqual(store.load(),{pending:'upgrade'});
  assert.throws(()=>openRegistrationJournal(path,{allowedRoot:dir}),/locked/);
  assert.throws(()=>openRegistrationJournal(path,{allowedRoot:dir,recover:true}),/live-process/);
  assert.throws(()=>openRegistrationJournal(join(dir,'..','outside.json'),{allowedRoot:dir}),/journal-path/);
  store.close();await assert.rejects(store.save({bad:true}),/closed|lost/);
  const next=openRegistrationJournal(path,{allowedRoot:dir});assert.equal(next.load().pending,'upgrade');next.close();
});
test('crashed process lock is recoverable only after owner is dead',async(t)=>{
  const dir=temp(t),path=join(dir,'session.json'),module=new URL('./registration_protection_journal.mjs',import.meta.url).href;
  execFileSync(process.execPath,['--input-type=module','-e',`import {openRegistrationJournal} from ${JSON.stringify(module)}; const s=openRegistrationJournal(${JSON.stringify(path)},{allowedRoot:${JSON.stringify(dir)}}); await s.save({pending:'audit'});`]);
  const store=openRegistrationJournal(path,{allowedRoot:dir,recover:true});assert.equal(store.load().pending,'audit');store.close();
});

test('release gate binds complete exact CI, clean tree, matching config/source and bytes',async(t)=>{
  const dir=temp(t),web=join(dir,'index.html'),manifestPath=join(dir,'manifest.json');writeFileSync(web,'sample');
  const config=registrationProtectionWebConfig(businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')),'active'),'compatible');
  const manifest={mode:'release',sourceCommit,dirty:false,config,files:{'index.html':digest('not-used')}};
  // Fingerprint a separate directory so the manifest itself is not a web asset.
  const webDir=join(dir,'web');(await import('node:fs')).mkdirSync(webDir);writeFileSync(join(webDir,'index.html'),'sample');manifest.files=fingerprint(webDir);writeFileSync(manifestPath,JSON.stringify(manifest));
  let ci={headSha:sourceCommit,status:'completed',conclusion:'success',jobs:[{steps:required.map(name=>({name,conclusion:'success'}))}]},dirty='';
  const exec=(_,args)=>args[0]==='rev-parse'?sourceCommit:args[0]==='status'?dirty:JSON.stringify(ci);
  const input={root:dir,sourceCommit,ciRun:'123',manifestPath,directory:webDir,exec};
  assert.equal(verifyReleaseGate(input).sourceCommit,sourceCommit);
  dirty=' M lib/a.dart';assert.throws(()=>verifyReleaseGate(input));dirty='';
  ci.jobs[0].steps.pop();assert.throws(()=>verifyReleaseGate(input));ci.jobs[0].steps.push({name:'Build web',conclusion:'success'});
  writeFileSync(join(webDir,'index.html'),'changed');assert.throws(()=>verifyReleaseGate(input));
});
test('registration profile is strict DEV, explicit and retained in hosting predeploy',()=>{
  const config=businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')),'active');
  const selected=registrationProtectionWebConfig(config,'compatible');assert.equal(selected.registrationProtectionClient,true);
  const protectedBefore=clone(config),protectedAfter=clone(selected);delete protectedAfter.registrationProtectionClient;delete protectedAfter.registrationProtectionPhase;assert.deepEqual(protectedAfter,protectedBefore);
  assert.match(buildHostingConfig(selected,{}, {archive:true,identityPhase:'active',registrationPhase:'compatible'}).hosting.predeploy[0],/--registration-protection=compatible/);
  for(const patch of [{registrationProtectionClient:'true'},{registrationProtectionPhase:'ENFORCE'},{registrationProtectionClient:false},{appCheckSiteKey:null}])assert.throws(()=>validateConfig({...selected,...patch},'dev'));
  assert.throws(()=>registrationProtectionWebConfig(loadConfig('prod'),'compatible'));
});

const start='2026-12-14T15:00:00Z',end='2026-12-14T15:10:00Z';
function counter(count='1',a=start,b=end,labels={token_state:'VALID',verdict_state:'PASSED'}) {return {metricKind:'DELTA',valueType:'INT64',metric:{labels},resource:{type:'test'},points:[{interval:{startTime:a,endTime:b},value:{int64Value:count}}]};}
test('bounded metrics classify technical states and omit arbitrary labels/identity',async()=>{
  const requests=[];
  const data=await collectAuditMetrics(async(_,url)=>{requests.push(url);return {status:200,body:{timeSeries:url.includes('risk_scores')?[]:[counter('2',start,end,{token_state:'VALID',verdict_state:'PASSED',email:'private@example.test'})]}};},{start,end});
  assert.equal(data.tokens.count,'2');assert.equal(data.tokens.breakdown[0].labels.token_state,'VALID');assert.equal(data.verdicts.breakdown[0].labels.verdict_state,'PASSED');
  assert.doesNotMatch(JSON.stringify(data),/private@example|email/);assert(requests.some(url=>decodeURIComponent(url).includes('resource.labels.service_id="identitytoolkit.googleapis.com"')));
});
test('real cloud metric adapter and collector share the same bounded GET contract',async()=>{
  let calls=0;
  const cloud=createRegistrationCloud({operator:owner,send:async(method,url)=>{
    assert.equal(method,'GET');assert.match(url,/monitoring.googleapis.com\/v3\/projects\/shoutout-dev-46c81\/timeSeries/);calls++;
    return {status:200,body:{timeSeries:[]}};
  }});
  const result=await collectAuditMetrics(cloud.readMetrics,{start,end});
  assert.equal(calls,4);assert.equal(result.tokens.status,'no-data');
  await assert.rejects(cloud.readMetrics('POST','https://monitoring.googleapis.com/'),/method/);
  await assert.rejects(cloud.readMetrics('GET','https://monitoring.googleapis.com/v3/projects/production/timeSeries'),/url/);
});
test('boundary buckets are reported conservatively and overlap/invalid kind fail closed',async()=>{
  const send=rows=>async(_,url)=>({status:200,body:{timeSeries:url.includes('risk_scores')?[]:rows}});
  const d=await collectAuditMetrics(send([counter('100','2026-12-14T14:59:50Z',end)]),{start,end});assert.equal(d.tokens.count,'100');assert.equal(d.tokens.boundaryOverlapPoints,1);
  await assert.rejects(collectAuditMetrics(send([counter(),counter()]),{start,end}),/overlap/);
  await assert.rejects(collectAuditMetrics(send([{...counter(),metricKind:'CUMULATIVE'}]),{start,end}),/kind/);
  await assert.rejects(collectAuditMetrics(async()=>({status:503,body:{}}),{start,end}),/http/);
});
test('audit time/action/volume stops are bounded and managed key needs native reference',()=>{
  const journal={auditStartedAt:start,auditEndsAt:'2026-12-14T15:30:00Z',userSteps:0},metrics={tokens:{status:'no-data',count:'0'},verdicts:{status:'no-data',count:'0'}};
  assert.equal(auditStopReason(journal,metrics,Date.parse(end)),null);
  assert.equal(auditStopReason({...journal,userSteps:20},metrics,Date.parse(end)),'user-step-limit');
  assert.equal(auditStopReason(journal,{...metrics,tokens:{status:'observed',count:'100'}},Date.parse(end)),'unexpected-volume');
  assert.equal(auditStopReason(journal,metrics,Date.parse(journal.auditEndsAt)),'window-ended');
  assert.throws(()=>auditStopReason({...journal,auditEndsAt:end},metrics,Date.parse(end)));
  assert.throws(()=>verifyManagedWebKey({auth:{keys:[]},keys:[]}));
  const key={name:`projects/${target.number}/keys/native`,web:{integrationType:'SCORE'}};
  assert.equal(verifyManagedWebKey({auth:{keys:[{type:'WEB',key:key.name}]},keys:[key]}).managedReferenceConfirmed,true);
});
