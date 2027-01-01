import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {target,agent,agentRole,member,digest,sanitizeAuth,policyState,addAgentRole,invariant,makeTransitionPlan,makeAuditRetryPlan,retryEvidence,validateTransitionPlan,transitionStep} from './registration_protection_state.mjs';
import {createRegistrationCloud,verifyReleaseGate} from './registration_protection_cloud.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {reserveRetryClaim,checkRetryClaim,retryClaimName} from './registration_protection_retry_claim.mjs';
import {main as registrationMain,readPilotAddresses} from './registration_protection_dev.mjs';
import {nativeAuditPlan,nativeAuditReport} from './registration_native_audit.mjs';
import {runNativePilot, terminalControls, verifyPilotWeb} from './registration_native_pilot.mjs';
import {recoveryFixture} from './registration_native_recovery_fixture.mjs';
import {transportFixture} from './registration_native_transport_fixture.mjs';
import {protectedInventoryDigest} from './registration_native_window.mjs';
import {createTriggerReview} from './registration_native_reconciliation.mjs';
import {retireTriggerStop} from './registration_native_retire.mjs';
import {bindRecoverySession} from './registration_native_session.mjs';
import {recoveryCommand} from './registration_native_recovery_cli.mjs';
import {rehearseHandover} from './registration_native_rehearsal.mjs';
import {createNativeCloud} from './registration_native_cloud.mjs';
import {nativeModeAdapter, verifyNativeRelease, rehearseNativeWindow, recoverNativeWindow,
  emergencyNativeRestore} from './registration_native_window.mjs';
import {openNativeStore, openMirroredNativeStore} from './registration_native_store.mjs';
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {collectAuditMetrics,auditStopReason,verifyManagedWebKey} from './registration_protection_audit.mjs';
import {registrationAlertDraft,previewRegistrationAlerts} from './registration_alerts.mjs';
import {loadConfig,archiveWebConfig,businessIdentityWebConfig,registrationProtectionWebConfig,fingerprint,buildHostingConfig,validateConfig,main as webMain} from './web_environment.mjs';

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
    if(p.endsWith('/accounts:lookup'))return {status:200,body:{}};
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
  const b=sanitizeAuth(cfg),{legacyHashes:oldLegacy,...oldSemantic}=a,{legacyHashes:newLegacy,...newSemantic}=b;
  assert.deepEqual(newSemantic,oldSemantic);assert.notEqual(newLegacy.protectedHash,oldLegacy.protectedHash);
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

function legacySnapshot(state) {
  const s=clone(state);Object.assign(s.auth,s.auth.legacyHashes);
  delete s.auth.legacyHashes;delete s.auth.protectedSchemaVersion;delete s.auth.protectedFieldHashes;return s;
}
async function retryFixture() {
  const {f,ctx:old}=await readyFixture();await transitionStep({...old,phase:'audit',clientReady:true});
  await transitionStep({...old,phase:'restore'});
  const restored=legacySnapshot(await f.cloud.snapshot()),prior=clone(old.journal),oldPlan=clone(old.plan);
  oldPlan.baseline=legacySnapshot(oldPlan.baseline);const {digest:ignored,...body}=oldPlan;
  prior.plan={...body,digest:digest(body)};prior.planDigest=prior.plan.digest;prior.completed=['upgrade','identity','restore'];
  prior.failedPhase='audit';prior.stopReason='protected-state-drift-manual-mode-restored';delete prior.modeRestoration;
  prior.manualRestore={confirmedAt:restored.checkedAt,modeEmail:'OFF',modeAppCheck:'OFF',postStateDigest:digest(restored)};
  const manifest={project:target.project,source:prior.sourceCommit,planDigest:prior.planDigest,phase:'AUDIT_STOPPED',approvedMaxNewAccounts:2,
    ownerConfirmedAddressControl:true,accountsCreatedByPilot:0,userSteps:[],accounts:['personal','business'].map(kind=>({kind,uid:null,existedBeforePilot:false}))};
  const metrics={readOnly:true,checkedAt:restored.checkedAt,start:prior.auditStartedAt,end:restored.checkedAt,
    metrics:{tokens:{status:'no-data',count:'0',points:0},verdicts:{status:'no-data',count:'0',points:0}}};
  f.advance(2*86400000);
  const gate={...f.gate,sourceCommit:'d'.repeat(40),artifactDigest:'e'.repeat(64)},state=await f.cloud.snapshot();
  const evidence=retryEvidence(prior,restored,manifest,metrics),addresses={digest:'f'.repeat(64),controlled:true,accounts:[{kind:'personal',present:false},{kind:'business',present:false}]};
  const plan=makeAuditRetryPlan(state,{...gate,evidence,addresses,now:f.now()}),journal={planDigest:plan.digest,sourceCommit:gate.sourceCommit,completed:[],pending:null,stopped:false,retryClaimConsumedAt:new Date(f.now()).toISOString()};
  await f.store.save(journal);
  return {f,prior,manifest,metrics,state,evidence,addresses,gate,ctx:{plan,journal,store:f.store,cloud:f.cloud,gate,now:f.now}};
}

test('one audit-only retry preserves stopped history and never repeats setup',async()=>{
  const {f,prior,ctx}=await retryFixture(),history=clone(prior),before=f.calls.filter(c=>c.kind==='write').length;
  const cloud={...ctx.cloud,setEmailMode:async m=>{await ctx.cloud.setEmailMode(m);f.data.cfg.passwordPolicyConfig.lastUpdateTime=new Date(f.now()).toISOString();}};
  await transitionStep({...ctx,cloud,phase:'audit',clientReady:true});
  assert.equal(Date.parse(ctx.journal.auditEndsAt)-Date.parse(ctx.journal.auditStartedAt),1800000);
  await transitionStep({...ctx,cloud,phase:'restore'});assert.deepEqual(prior,history);
  assert.deepEqual(ctx.journal.completed,['audit','restore']);assert(ctx.journal.stopped);
  const writes=f.calls.filter(c=>c.kind==='write').slice(before);assert.equal(writes.length,4);assert(writes.every(c=>c.method==='PATCH'));
  await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/stopped-restore-only/);
});

test('retry refuses setup, missing consumption, foreign gates and expired baseline before transport',async()=>{
  const {f,ctx}=await retryFixture(),before=f.calls.filter(c=>c.kind==='write').length;
  for(const phase of ['upgrade','identity'])await assert.rejects(transitionStep({...ctx,phase}),/retry-audit-only/);
  delete ctx.journal.retryClaimConsumedAt;await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/retry-claim-required/);
  ctx.journal.retryClaimConsumedAt=new Date(f.now()).toISOString();
  for(const key of ['sourceCommit','operator','artifactDigest'])await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true,gate:{...ctx.gate,[key]:'0'.repeat(key==='sourceCommit'?40:64)}}),/retry-plan-gate-mismatch/);
  f.advance(3600001);await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/plan-expired/);
  assert.equal(f.calls.filter(c=>c.kind==='write').length,before);
});

test('retry proves historical hashes with the same fresh config and refuses unproven rebasing',async()=>{
  const {f,state,gate,evidence,addresses}=await retryFixture();
  const history=JSON.stringify(evidence);
  f.data.cfg.passwordPolicyConfig.lastUpdateTime='changed-output-time';
  await assert.rejects(async()=>makeAuditRetryPlan(await f.cloud.snapshot(),{...gate,evidence,addresses,now:f.now()}),/retry-legacy-bridge-mismatch/);
  const drift=clone(state);drift.iam.baseHash='different';assert.throws(()=>makeAuditRetryPlan(drift,{...gate,evidence,addresses,now:f.now()}),/protected-state-drift/);
  assert.equal(JSON.stringify(evidence),history);
  for(const edit of [e=>e.prior.stopped=false,e=>e.prior.userSteps=1,e=>e.manifest.accounts[0].hasUid=true,
    e=>e.manifest.accountsCreatedByPilot=1,e=>e.restored.auth.protectedHash='changed',e=>e.prior.manualRestore.modeEmail='AUDIT',
    e=>e.metrics.metrics.tokens={status:'observed',count:'100',points:1}]) {
    const invalid=clone(evidence);edit(invalid);
    assert.throws(()=>makeAuditRetryPlan(state,{...gate,evidence:invalid,addresses,now:f.now()}));
  }
});

test('retry retains unknown old observations and adds known old counts to STOP',async()=>{
  const {f,ctx,gate,state,evidence,addresses}=await retryFixture();
  assert.equal(ctx.plan.evidence.metrics.metrics.tokens.status,'no-data');
  evidence.metrics.metrics.tokens={status:'observed',count:'7',points:1};
  const plan=makeAuditRetryPlan(state,{...gate,evidence,addresses,now:f.now()});
  const j={plan,auditStartedAt:new Date(f.now()).toISOString(),auditEndsAt:new Date(f.now()+1800000).toISOString(),userSteps:0};
  assert.equal(auditStopReason(j,{tokens:{status:'observed',count:'93'},verdicts:{status:'no-data',count:'0'}},f.now()),'unexpected-volume');
  assert.equal(auditStopReason(j,{tokens:{status:'observed',count:'92'},verdicts:{status:'no-data',count:'0'}},f.now()),null);
});

test('retry lost audit acknowledgement permits only OFF and keeps original clock',async()=>{
  const {f,ctx}=await retryFixture();f.loseAck();
  await assert.rejects(transitionStep({...ctx,phase:'audit',clientReady:true}),/lost-ack/);
  const start=ctx.journal.auditStartedAt;
  await assert.rejects(transitionStep({...ctx,phase:'audit',recover:true,clientReady:true}),/recovery-restore-only/);
  await transitionStep({...ctx,phase:'restore',recover:true});
  assert.equal(ctx.journal.auditStartedAt,start);assert.equal(f.data.cfg.recaptchaConfig.emailPasswordEnforcementState,'OFF');
});

test('single durable retry reservation wins concurrency across different child names',async t=>{
  const root=temp(t),{ctx}=await retryFixture();let children=0;
  const results=await Promise.allSettled(['first.json','second.json'].map(child=>reserveRetryClaim({root,child,plan:ctx.plan,saveChild:async()=>{children++;}})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(children,1);
  const claim=JSON.parse(readFileSync(join(root,retryClaimName),'utf8'));
  await assert.rejects(reserveRetryClaim({root,child:'third.json',plan:ctx.plan,saveChild:async()=>{children++;}}),/retry-already-reserved/);
  await checkRetryClaim({root,child:claim.child,plan:ctx.plan,consume:true});
  await assert.rejects(checkRetryClaim({root,child:claim.child,plan:ctx.plan,consume:true}),/retry-already-consumed/);
  await checkRetryClaim({root,child:claim.child,plan:ctx.plan});
  await assert.rejects(checkRetryClaim({root,child:'foreign.json',plan:ctx.plan}),/retry-claim-mismatch/);
  assert.equal(children,1);
});

test('failed child write burns reservation and lost consumption ACK cannot reopen it',async t=>{
  const root=temp(t),{ctx}=await retryFixture();
  await assert.rejects(reserveRetryClaim({root,child:'first.json',plan:ctx.plan,saveChild:async()=>{throw Error('disk-failed');}}),/disk-failed/);
  await assert.rejects(reserveRetryClaim({root,child:'first.json',plan:ctx.plan,saveChild:async()=>{}}),/retry-already-reserved/);
  await checkRetryClaim({root,child:'first.json',plan:ctx.plan,consume:true});
  // Caller lost this result: persisted consumption is authoritative on restart.
  await assert.rejects(checkRetryClaim({root,child:'first.json',plan:ctx.plan,consume:true}),/retry-already-consumed/);
});

test('private address lookup reads exactly two selected accounts and refuses malformed data',async()=>{
  const f=fixture(),before=f.calls.length;
  assert.deepEqual(await f.cloud.inspectPilotAddresses(['personal@example.test','business@example.test']),[{kind:'personal',present:false},{kind:'business',present:false}]);
  const reads=f.calls.slice(before);assert.equal(reads.length,2);assert(reads.every(c=>c.kind==='read'&&c.url.endsWith('accounts:lookup?fields=users(localId)')));
  await assert.rejects(f.cloud.inspectPilotAddresses(['same@example.test','SAME@example.test']),/two-private-addresses-required/);
  const cloud=createRegistrationCloud({operator:owner,send:async()=>({status:200,body:{users:[{localId:'a'},{localId:'b'}]}})});
  await assert.rejects(cloud.inspectPilotAddresses(['a@example.test','b@example.test']),/pilot-address-lookup-unproven/);
});

test('private input parser keeps comments and casing harmless but rejects duplicate/unknown fields',t=>{
  const root=temp(t),file=join(root,'input.txt');writeFileSync(file,'# private\npersonalEmail=A@example.test\nbusinessEmail=B@example.test\n');
  assert.deepEqual(readPilotAddresses(file),{personalEmail:'a@example.test',businessEmail:'b@example.test'});
  writeFileSync(file,'personalEmail=a@example.test\npersonalEmail=b@example.test\n');assert.throws(()=>readPilotAddresses(file));
  writeFileSync(file,'personalEmail=a@example.test\npassword=b@example.test\n');assert.throws(()=>readPilotAddresses(file));
});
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
  assert.notEqual(selected.registrationRecaptchaPreload,true);
  assert.equal(registrationProtectionWebConfig(config,'compatible',{preload:true}).registrationRecaptchaPreload,true);
  assert.throws(()=>registrationProtectionWebConfig(config,'off',{preload:true}));
  for (const command of ['check','build','deploy']) {
    assert.throws(()=>webMain([command,'dev','--registration-protection=compatible','--registration-preload']),/preload-local-prepare-only/);
  }
  assert.throws(()=>webMain(['prepare','prod','--registration-protection=compatible','--registration-preload']),/preload-local-prepare-only/);
  assert.equal(validateConfig({...selected,registrationRecaptchaPreload:true},'dev').registrationRecaptchaPreload,true);
  for(const flag of [null,'true',1]) assert.throws(()=>validateConfig({...selected,registrationRecaptchaPreload:flag},'dev'));
  assert.throws(()=>validateConfig({...config,registrationRecaptchaPreload:true},'dev'));
  assert.throws(()=>validateConfig({...loadConfig('prod'),registrationRecaptchaPreload:true},'prod'));
  const protectedBefore=clone(config),protectedAfter=clone(selected);delete protectedAfter.registrationProtectionClient;delete protectedAfter.registrationProtectionPhase;assert.deepEqual(protectedAfter,protectedBefore);
  assert.match(buildHostingConfig(selected,{}, {archive:true,identityPhase:'active',registrationPhase:'compatible'}).hosting.predeploy[0],/--registration-protection=compatible/);
  for(const patch of [{registrationProtectionClient:'true'},{registrationProtectionPhase:'ENFORCE'},{registrationProtectionClient:false},{appCheckSiteKey:null}])assert.throws(()=>validateConfig({...selected,...patch},'dev'));
  assert.throws(()=>registrationProtectionWebConfig(loadConfig('prod'),'compatible'));
});

const start='2026-12-14T15:00:00Z',end='2026-12-14T15:10:00Z';
const exampleThresholds = {requests: 10, forbidden: 3, errors: 2};
test('registration alerts are disabled, channel-free and restricted to the DEV guard across revisions', () => {
  const {projectId, policies} = registrationAlertDraft(exampleThresholds);
  assert.equal(projectId, 'shoutout-dev-46c81');
  assert.equal(policies.length, 3);
  for (const [i, policy] of policies.entries()) {
    assert.equal(policy.enabled, false);
    assert.deepEqual(policy.notificationChannels, []);
    assert.equal(policy.conditions.length, 1);
    const condition = policy.conditions[0].conditionThreshold;
    assert.equal(condition.filter, 'metric.type="run.googleapis.com/request_count" AND resource.type="cloud_run_revision" AND ' +
      'resource.labels.project_id="shoutout-dev-46c81" AND resource.labels.location="europe-west3" AND ' +
      'resource.labels.service_name="registrationcreateguarddev"' +
      ['', ' AND metric.labels.response_code="403"', ' AND metric.labels.response_code_class="5xx"'][i]);
    assert.deepEqual(condition.aggregations, [{alignmentPeriod: '300s', perSeriesAligner: 'ALIGN_SUM', crossSeriesReducer: 'REDUCE_SUM'}]);
    assert.equal(condition.comparison, 'COMPARISON_GT');
    assert.equal(condition.thresholdValue, [9, 2, 1][i]);
  }
});
test('separate the HTTP burst, 403 and 5xx signals without inferring unique accounts or treating no-data as zero', () => {
  const preview = counts => previewRegistrationAlerts(exampleThresholds, counts);
  assert.deepEqual(preview({}), {status:'no-data'});
  assert.deepEqual(preview({200:2,403:1}), {status:'observed', counts:{requests:3,forbidden:1,errors:0},triggered:[]});
  assert.deepEqual(preview({200:6,403:2,503:1}).triggered, []);
  assert.deepEqual(preview({200:9,401:1}).triggered, ['requests']);
  assert.deepEqual(preview({403:3,429:1}).triggered, ['forbidden']);
  assert.deepEqual(preview({500:1,503:1}).triggered, ['errors']);
  assert.deepEqual(preview({200:5,403:3,500:1,503:1}).triggered, ['requests','forbidden','errors']);
});
test('registration alert drafts reject missing, unsafe or injected thresholds and non-aggregate input', () => {
  for (const patch of [{errors:0},{requests:'1'},{requests:1.2},{forbidden:Infinity},{projectId:'other'},{channel:'private'}]) {
    assert.throws(() => registrationAlertDraft({...exampleThresholds,...patch}));
  }
  assert.throws(() => registrationAlertDraft({requests:1}));
  for (const counts of [null, [], {email:1}, {200:-1}, {403:'1'}, {200:Number.MAX_SAFE_INTEGER,403:1}]) {
    assert.throws(() => previewRegistrationAlerts(exampleThresholds, counts));
  }
});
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

test('partial monitoring pages never reach STOP or a final report as valid counts',async()=>{
  for(const field of ['executionErrors','unreachable'])for(const page of [1,2]) {
    let calls=0;
    const cloud=createRegistrationCloud({operator:owner,send:async(method,url)=>{
      assert.equal(method,'GET');calls++;
      if(calls===2)assert.equal(new URL(url).searchParams.get('pageToken'),'more');
      const body=calls===1?{timeSeries:[counter('99')],nextPageToken:'more'}:{};
      if(page===calls)body[field]=[field==='executionErrors'?{message:'private-failure'}:'region'];
      return {status:200,body};
    }});
    await assert.rejects(collectAuditMetrics(cloud.readMetrics,{start,end}),
      e=>e.message==='incomplete-metric-response');
    assert.equal(calls,page);
  }
  for(const body of [null,[],{error:{}},{timeSeries:null},{executionErrors:{}},{unreachable:1},
    {timeSeries:[{...counter(),points:[]}]},{nextPageToken:1},{nextPageToken:'repeated'}]) {
    await assert.rejects(collectAuditMetrics(async()=>({status:200,body}),{start,end}),/incomplete-metric|pagination-loop/);
  }
  const result=await collectAuditMetrics(async()=>({status:200,body:{executionErrors:[],unreachable:[]}}),{start,end});
  assert.equal(result.tokens.status,'no-data');
});

function nativeFixture() {
  const f=fixture(),{data}=f;
  data.cfg.subtype='IDENTITY_PLATFORM';
  data.cfg.blockingFunctions={triggers:{beforeCreate:{functionUri:registrationDevEndpointUri}}};
  data.cfg.recaptchaConfig={recaptchaKeys:[{type:'WEB',key:data.keys[0].name}]};
  data.policy.bindings.push({role:agentRole,members:[member]});
  data.firestore={name:`projects/${target.number}/services/firestore.googleapis.com`};
  const shapes=[['services/verification_count','Service'],['resources/verification_count','Resource'],['services/verdict_count','Instance']];
  const prefix='firebaseappcheck.googleapis.com/';
  const labels=keys=>keys.map(key=>({key}));
  data.descriptors=shapes.map(([suffix,type])=>({type:prefix+suffix,monitoredResourceTypes:[prefix+type],
    metricKind:'DELTA',valueType:'INT64',labels:labels(type==='Instance'?['result','security']:['app_id','result','security'])}));
  const reads=[];
  const nativeRead=async(method,url,body,kind)=>{
    const p=new URL(url).pathname;
    assert(method==='GET'||(method==='POST'&&p.endsWith(':getIamPolicy')&&kind==='read'));
    reads.push(p);
    const ok=body=>({status:200,body});
    if(p.endsWith('/defaultSupportedIdpConfigs'))return ok({defaultSupportedIdpConfigs:[
      {name:`projects/${target.number}/defaultSupportedIdpConfigs/google.com`,enabled:true,clientSecret:'NEVER_PERSIST_THIS'}]});
    if(/\/(oauthIdpConfigs|inboundSamlConfigs|tenants)$/.test(p))return ok({});
    if(p.endsWith('/services/firestore.googleapis.com'))return ok(data.firestore);
    if(p.endsWith('/metricDescriptors'))return ok({metricDescriptors:data.descriptors});
    if(p.includes('/monitoredResourceDescriptors/'))return ok({type:p.split('/monitoredResourceDescriptors/')[1],
      labels:labels(p.endsWith('/Instance')?['service_id','app_id']:['service_id'])});
    return f.send(method,url,body,kind);
  };
  const cloud=createRegistrationCloud({operator:owner,clock:f.now,send:nativeRead});
  return {...f,cloud,reads,nativeRead};
}

test('only native inventory overlaps all three independent Service Usage reads', async () => {
  const {nativeRead, now} = nativeFixture();
  const services = ['identitytoolkit.googleapis.com','recaptchaenterprise.googleapis.com','firebaseappcheck.googleapis.com'];
  const urls = services.map(name => `https://serviceusage.googleapis.com/v1/projects/${target.number}/services/${name}`);
  const requests = [];
  let active = 0, peak = 0;
  const cloud = createRegistrationCloud({operator:owner, clock:now, send:async (method, url, ...args) => {
    if (!urls.includes(url)) return nativeRead(method, url, ...args);
    assert.equal(method, 'GET');
    requests.push(url);
    peak = Math.max(peak, ++active);
    try { return await nativeRead(method, url, ...args); }
    finally { active--; }
  }});
  const legacy = await cloud.snapshot();
  assert.equal(peak, 1);
  assert.deepEqual(requests.splice(0), urls);
  const {state} = await cloud.nativeInventory();
  assert.equal(peak, 3);
  assert.deepEqual(requests, urls);
  assert.deepEqual(state, legacy);
});

test('existing Identity Platform preview binds the installed guard, without a new approval or transition',async()=>{
  const f=nativeFixture();
  const preview=await nativeAuditPlan(f.cloud,f.now);
  assert.equal(preview.readOnly,true);assert.equal(preview.authorizesLiveChanges,false);
  assert.deepEqual(preview.baseline,{email:'OFF',auth:'OFF',firestore:'OFF'});
  assert.deepEqual(preview.flows,['signUpPassword','signInWithPassword','getOobCode']);
  assert.equal(f.reads.filter(p=>p.endsWith('/config')).length,1);
  assert.doesNotMatch(JSON.stringify(preview),/NEVER_PERSIST|DO_NOT_EXPORT|owner@|keys\/|approval/);
  assert.throws(()=>validateTransitionPlan(preview,{...f.gate,now:f.now()}),/plan-gate/);
  const {state}=await f.cloud.nativeInventory();
  assert.throws(()=>makeTransitionPlan(state,{...f.gate,now:f.now()}),/baseline-requires-replan/);
  for(const args of [['native-plan','--apply'],['native-plan','--prior=x'],['native-report',start,end,'--recover']])
    await assert.rejects(registrationMain(args),/invalid-native-arguments/);
});

test('existing platform refuses foreign or missing guard, changes of target, modes, role, key, schema or time',async()=>{
  for(const edit of [d=>delete d.cfg.blockingFunctions,d=>d.cfg.blockingFunctions.triggers.beforeCreate.functionUri+='-other',
    d=>d.cfg.name='projects/other/config',d=>d.cfg.subtype='FIREBASE_AUTH',d=>d.cfg.recaptchaConfig.emailPasswordEnforcementState='AUDIT',
    d=>d.app.enforcementMode='ENFORCED',d=>d.firestore.enforcementMode='UNENFORCED',d=>d.firestore.name='projects/other/services/firestore.googleapis.com',
    d=>d.policy.bindings.pop(),d=>d.keys=[],d=>d.descriptors.pop(),d=>d.descriptors[1].labels=[]]) {
    const f=nativeFixture();edit(f.data);
    await assert.rejects(nativeAuditPlan(f.cloud,f.now),/registration-auth-read|native-|firestore-appcheck-target|managed-web-key|protected-state/);
  }
  const f=nativeFixture();let clock=f.now();
  await assert.rejects(nativeAuditPlan(f.cloud,()=>{const n=clock;clock+=60001;return n;}),/stale/);
});

function localWindow() {
  const f = nativeFixture();
  let snapshot = null;
  const patches = [], controls = {stop: false, userSteps: 0};
  const ctx = {
    runId: '4'.repeat(32), clock: f.now, pause: async ms => f.advance(ms),
    control: ({ready}) => ({...controls, stop: ready || controls.stop}),
    release: async () => ({sourceCommit, ciRun: '123', artifactDigest, configDigest: digest('preload')}),
    store: {load: () => clone(snapshot), async save(value) { snapshot = clone(value); }},
    cloud: {...f.cloud, readMetrics: async () => ({status: 200, body: {}})},
  };
  const endpoints = {
    [`https://identitytoolkit.googleapis.com/admin/v2/projects/${target.project}/config`]: 'email',
    [`https://firebaseappcheck.googleapis.com/v1/projects/${target.number}/services/identitytoolkit.googleapis.com`]: 'auth',
    [`https://firebaseappcheck.googleapis.com/v1/projects/${target.number}/services/firestore.googleapis.com`]: 'firestore',
  };
  const send = async (method, url, body, kind) => {
    const [path, mask] = url.split('?'), field = endpoints[path];
    assert(field);
    const resource = {email: f.data.cfg, auth: f.data.app, firestore: f.data.firestore}[field];
    if (method === 'GET') return {status: 200, body: clone(resource)};
    assert.equal(method, 'PATCH');
    assert.equal(kind, 'write');
    const value = field === 'email' ? body.recaptchaConfig.emailPasswordEnforcementState : body.enforcementMode;
    assert.deepEqual(ctx.store.load().record.pending, {field, value});
    assert.equal(mask, field === 'email' ? 'updateMask=recaptchaConfig.emailPasswordEnforcementState' : 'updateMask=enforcementMode');
    assert.deepEqual(body, field === 'email' ? {recaptchaConfig: {emailPasswordEnforcementState: value}}
      : {name: resource.name, enforcementMode: value});
    patches.push([field, value]);
    if (field === 'email') resource.recaptchaConfig.emailPasswordEnforcementState = value;
    else resource.enforcementMode = value;
    return {status: 200, body: {}};
  };
  ctx.modes = nativeModeAdapter(send);
  return {...f, ctx, patches, controls, send};
}

test('native trigger timestamps can change on both email PATCHes without stopping the window', async () => {
  const {ctx, data, patches, send} = localWindow();
  const trigger = data.cfg.blockingFunctions.triggers.beforeCreate;
  trigger.updateTime = '2026-12-20T11:41:23.158Z';
  ctx.modes = nativeModeAdapter(async (...args) => {
    const response = await send(...args);
    if (args[0] === 'PATCH' && args[2].recaptchaConfig) {
      trigger.updateTime = patches.length === 1 ? '2027-01-01T14:39:42Z' : '2027-01-01T14:40:03.864Z';
    }
    return response;
  });
  const result = await rehearseNativeWindow(ctx);
  assert.equal(result.reason, 'operator-stop');
  assert.equal(result.closed && result.protectedStateMatched, true);
  assert.deepEqual(patches, [['email','AUDIT'],['auth','UNENFORCED'],['firestore','UNENFORCED'],
    ['firestore','OFF'],['auth','OFF'],['email','OFF']]);
});

// Recreate the eight durable versions, not just an in-memory "closed" flag.
async function timestampStopFixture() {
  const {data,nativeRead}=nativeFixture();
  const trigger=data.cfg.blockingFunctions.triggers.beforeCreate;
  trigger.updateTime='2027-01-01T14:40:03.864Z';
  const auth=createRegistrationCloud({operator:owner,send:nativeRead});
  const runId='c'.repeat(32),f=transportFixture(false,runId),writer=f.open('start');
  const snapshot=await auth.nativeInventory();
  const baseline=protectedInventoryDigest({...snapshot,state:{...snapshot.state,auth:snapshot.legacyTriggerAuth}});
  const defaults={baseline,attempted:['email']};
  const stopped={reason:'observation-failed',observationEnd:19500};
  const ack={...stopped,restored:['email']};
  const states=[
    {attempted:[]}, {pending:{field:'email',value:'AUDIT'},unconfirmed:'email'}, {},
    stopped,stopped,{...stopped,pending:{field:'email',value:'OFF'}},ack,
    {...ack,closed:true,closedAt:38000,protectedStateMatched:false},
  ];
  const pins=[];
  let witness;
  for(const [i,state] of states.entries()){
    witness=f.entry(i+1,{...defaults,...state});
    pins.push(digest((await f.append(writer,witness)).pin));
  }
  const {record:{operator},checksum}=witness;
  const original=clone(witness);
  const primary={load:()=>({witness}),assertOwned:()=>{},close:()=>{}};
  const state={version:'dev-return',operator,off:true,archived:0};
  const approval={hosting:state.version,witness:digest(witness),pins};
  const cloud={nativeInventory:auth.nativeInventory,verifyOperator:async()=>state.operator,
    hostingVersion:async()=>state.version};
  const modes={read:async()=>state.off?'OFF':'UNENFORCED'};
  const context={primary,cloud,runId,checksum};
  const options={verify:()=>{},openStore:()=>primary,archive:(_,bind)=>{
    assert.deepEqual(bind,{runId,checksum});
    assert.equal(f.files.size,0);
    state.archived++;
    return {archived:true};
  },openCloud:async({recovery,authorizeChange,recoveryOnly})=>{
    assert.equal(authorizeChange(),false);
    assert.equal(recoveryOnly,true);
    assert.equal(recovery.primary,primary);
    assert.equal(recovery.mode,'cleanup');
    assert.equal(recovery.shell,false);
    assert.equal(recovery.rehearsal,false);
    const review=createTriggerReview(context,approval);
    return {cloud,modes,review,recoverySend:f.open('cleanup',{review,request:state.dispatch??f.request})};
  }};
  const args=['--project='+target.project,'--source-commit='+sourceCommit,'--ci-run=1234',
    '--run-id='+runId,'--checksum='+checksum];
  const apply=['retire',...args,'--exclusive','--original-stopped','--apply'];
  const retire=()=>retireTriggerStop(apply,options);
  const check=()=>retireTriggerStop(['check',...args],options);
  f.calls.length=0;
  return {context,f,state,witness,original,approval,data,options,apply,retire,check};
}

test('only a reviewed PC cleanup can retire this stop and preserve the original failed receipt',async()=>{
  const {context,f,state,witness,original,retire,check,approval}=await timestampStopFixture();
  assert.equal(await createTriggerReview(context,approval).verify(),true);
  // The actual compiled approval must reject the synthetic record.
  assert.throws(()=>createTriggerReview(context),/review-unconfirmed/);
  await assert.rejects(f.cleanup(witness.checksum));
  assert.equal((await check()).files,8);
  assert(f.calls.every(([method])=>method==='GET'));
  f.drop=true;
  assert.deepEqual(await retire(),{action:'retire',project:target.project,clean:true,filesRemoved:8,archived:true});
  assert.equal(state.archived,1);
  assert.deepEqual(witness,original);
  assert.equal(witness.record.protectedStateMatched,false);
  assert.equal(f.calls.filter(([m])=>m==='DELETE').length,9);
  assert.equal(f.calls.filter(([m])=>m==='PATCH').length,1);
  assert.equal(f.files.size,0);
});

test('review does not authorize stale releases, other generations, settings drift, a different principal or a new witness',async()=>{
  for(const change of [
    x=>{x.state.version='unrelated'},x=>{x.state.operator=digest('other')},x=>{x.state.off=false},
    x=>{x.data.cfg.blockingFunctions.triggers.beforeCreate.updateTime='2027-01-01T14:40:03.865Z'},
    x=>{x.data.cfg.blockingFunctions.triggers.beforeCreate.functionUri+='-other'},
    x=>{x.data.cfg.passwordPolicyConfig.passwordPolicyEnforcementState='OFF'},
    x=>{x.approval.pins[3]=digest('wrong generation')},x=>{x.approval.pins[7]=digest('replaced')},
    x=>{x.witness.record.userSteps=1;x.witness.checksum=digest(x.witness.record)},
    x=>{x.context.primary.assertOwned=()=>{throw Error('lock lost')}},
  ]){
    const x=await timestampStopFixture();
    change(x);
    await assert.rejects(x.retire());
    assert.equal(x.f.files.size,8);
    assert(x.f.calls.every(([method])=>method==='GET'));
    assert.equal(x.state.archived,0);
  }
});

test('timestamp review rechecks the live baseline before each mutation and resumes across both sides of the marker',async()=>{
  for(let stop=1;stop<=10;stop++){
    const {state,f,retire,witness,original}=await timestampStopFixture();
    let writes=0;
    state.dispatch=async(...args)=>{
      const response=await f.request(...args);
      if(args[0]!=='GET'&&++writes===stop)state.version='changed';
      return response;
    };
    await assert.rejects(retire());
    assert.equal(writes,stop);
    assert.equal(state.archived,0);
    state.version='dev-return';
    assert.equal((await retire()).archived,true);
    assert.equal(writes,10);
    assert.deepEqual(witness,original);
  }
});

test('a failed live review cannot be reconciled as an ambiguous transmission',async()=>{
  const {context,approval,state,f}=await timestampStopFixture();
  const review=createTriggerReview(context,approval);
  const send=f.open('cleanup',{review});
  state.version='foreign';
  for (const method of ['DELETE','PATCH']) {
    await assert.rejects(send(method,'unreachable',undefined,'delete'),
      {message:'native-recovery-transport-rejected',status:409});
  }
  assert.equal(f.calls.length,0);
});

test('retirement command needs exact source, CI, user flags and DEV project before touching a journal',async()=>{
  const {apply}=await timestampStopFixture();
  let locks=0, checks=0;
  const opts={verify:()=>{checks++;throw Error('CI unavailable')},openStore:()=>{locks++;}};
  for(const args of [apply,apply.slice(0,-1),[...apply,'--cloud-shell'],[...apply,'--rehearsal'],
    [...apply.slice(0,6),apply.slice(6).join(' ')],
    apply.with(0,'start'),apply.with(1,'--project=other'),apply.with(2,'--source-commit=HEAD'),
    apply.with(3,'--ci-run=0'),apply.with(0,'check')]){
    await assert.rejects(retireTriggerStop(args,opts));
  }
  assert.equal(locks,0);
  assert.equal(checks,1);
});

test('native trigger normalization preserves observations, unrelated snapshots and the precise old receipt', async () => {
  const {data, cloud, reads} = nativeFixture();
  const trigger = data.cfg.blockingFunctions.triggers.beforeCreate;
  data.cfg.client.apiKey = 'NEVER_PERSIST_THIS';
  const baseline = await cloud.nativeInventory();
  assert(!Object.hasOwn(baseline, 'legacyTriggerAuth'));
  const original = '2026-12-20T11:41:23.158Z', restored = '2027-01-01T14:40:03.864Z';
  for (const time of [original, '2027-01-01T14:40:03Z', '2027-01-01T14:40:03.864000Z',
    '2027-01-01T14:40:03.864000001Z', restored]) {
    trigger.updateTime = time;
    const count = reads.filter(p => p.endsWith('/config')).length;
    const view = await cloud.nativeInventory();
    assert.equal(reads.filter(p => p.endsWith('/config')).length, count + 1);
    assert.equal(view.inventory.hookObservedUpdateTime, time);
    assert.deepEqual(view.state, baseline.state);
    assert.deepEqual((await cloud.snapshot()).auth, sanitizeAuth(data.cfg));
    assert.notEqual(sanitizeAuth(data.cfg).protectedHash, view.state.auth.protectedHash);
    assert.equal(Object.hasOwn(view, 'legacyTriggerAuth'), time === restored);
    if (time === restored) {
      const before = clone(data.cfg);
      before.blockingFunctions.triggers.beforeCreate.updateTime = original;
      assert.deepEqual(view.legacyTriggerAuth, sanitizeAuth(before));
      assert.deepEqual(clone(view), view);
      assert.doesNotMatch(JSON.stringify(view), /NEVER_PERSIST|DO_NOT_EXPORT|owner@/);
    }
  }
});

test('native trigger normalization rejects invalid or noncanonical service timestamps', async () => {
  const {data, cloud} = nativeFixture();
  for (const time of [null, undefined, {}, 1, '', 'not-a-time', '0000-01-01T00:00:00Z', '2027-02-29T00:00:00Z',
    '2027-01-01T24:00:00Z', '2027-01-01T10:60:00Z', '2027-01-01T10:00:00.1Z',
    '2027-01-01T10:00:00.1234567890Z', '2027-01-01T10:00:00+00:00', '2027-01-01T10:00:00Z\n']) {
    data.cfg.blockingFunctions.triggers.beforeCreate.updateTime = time;
    await assert.rejects(cloud.nativeInventory(), e => e.message === 'native-trigger-update-time-invalid');
  }
});

test('native trigger normalization preserves policy, URI, other triggers and unknown fields in both comparisons', async () => {
  for (const edit of [
    cfg => cfg.passwordPolicyConfig.passwordPolicyEnforcementState = 'OFF',
    cfg => cfg.blockingFunctions.triggers.beforeCreate.functionUri += '-other',
    cfg => cfg.blockingFunctions.triggers.beforeCreate.futureOption = true,
    cfg => cfg.blockingFunctions.triggers.beforeSignIn.updateTime = '2027-01-01T14:40:04Z',
    cfg => cfg.blockingFunctions.forwardInboundCredentials = {idToken:true},
  ]) {
    const {data, cloud} = nativeFixture();
    const {triggers} = data.cfg.blockingFunctions;
    triggers.beforeCreate.updateTime = '2027-01-01T14:40:03.864Z';
    triggers.beforeSignIn = {functionUri:'https://example.test/keep', updateTime:'2026-12-20T11:41:23Z'};
    const before = await cloud.nativeInventory();
    edit(data.cfg);
    const after = await cloud.nativeInventory();
    assert.notEqual(after.state.auth.protectedHash, before.state.auth.protectedHash);
    assert.notEqual(after.legacyTriggerAuth.protectedHash, before.legacyTriggerAuth.protectedHash);
  }
});

test('native trigger recovery still requires the installed hook and supported providers', async () => {
  const {data, nativeRead, now} = nativeFixture();
  const trigger = data.cfg.blockingFunctions.triggers.beforeCreate;
  trigger.updateTime = '2027-01-01T14:40:03.864Z';
  let unsupported = false;
  const cloud = createRegistrationCloud({operator:owner, clock:now, send:async (method, url, ...args) => {
    if (url.endsWith('/config')) return {status:200, body:data.cfg};
    const response = await nativeRead(method, url, ...args);
    if (unsupported && response.body.defaultSupportedIdpConfigs) {
      response.body.defaultSupportedIdpConfigs[0].name = `projects/${target.number}/defaultSupportedIdpConfigs/other`;
    }
    return response;
  }});
  const before = clone(data.cfg);
  await nativeAuditPlan(cloud, now);
  assert.deepEqual(data.cfg, before);
  trigger.functionUri += '-other';
  await assert.rejects(nativeAuditPlan(cloud, now), /native-baseline-not-ready/);
  trigger.functionUri = registrationDevEndpointUri;
  unsupported = true;
  await assert.rejects(nativeAuditPlan(cloud, now), /unsupported-enabled-provider/);
});

test('failed Service Usage checks stop further activation and allow OFF recovery', async () => {
  const service = `https://serviceusage.googleapis.com/v1/projects/${target.number}/services/recaptchaenterprise.googleapis.com`;
  for (const failure of ['http','target','disabled']) {
    const {ctx, patches, nativeRead, now} = localWindow();
    const cloud = createRegistrationCloud({operator:owner, clock:now, send:async (method, url, ...args) => {
      const result = await nativeRead(method, url, ...args);
      if (patches.length === 1 && url === service) {
        if (failure === 'http') result.status = 403;
        if (failure === 'target') result.body.name = 'projects/other/services/recaptchaenterprise.googleapis.com';
        if (failure === 'disabled') result.body.state = 'DISABLED';
      }
      return result;
    }});
    ctx.cloud.nativeInventory = cloud.nativeInventory;
    const result = await rehearseNativeWindow(ctx);
    assert.equal(result.reason, 'rehearsal-failed');
    assert.equal(result.closed && result.protectedStateMatched, true);
    assert.deepEqual(patches, [['email','AUDIT'],['email','OFF']]);
  }
});

test('slow final activation must finish setup before 60000 ms and still restore every mode', async () => {
  for (const delay of [6198, 6199, 6200]) {
    const {ctx, patches, send, advance} = localWindow();
    let readyAt = null;
    ctx.control = ({ready, now}) => {
      if (ready) readyAt = now;
      return {stop:ready, userSteps:0};
    };
    const {save} = ctx.store;
    ctx.store.save = async value => {
      await save(value);
      // Charge the entire measured rehearsal time once, before the simulated PATCH delay.
      if (value.record.attempted.length === 0) advance(53801);
    };
    ctx.modes = nativeModeAdapter(async (...args) => {
      const response = await send(...args);
      if (args[0] === 'PATCH' && patches.length === 3) advance(delay);
      return response;
    });
    const result = await rehearseNativeWindow(ctx);
    const {record} = ctx.store.load();
    assert.equal(record.closedAt - record.start, 53801 + delay);
    assert.equal(readyAt, delay === 6198 ? record.start + 59999 : null);
    assert.equal(result.reason, delay === 6198 ? 'operator-stop' : 'setup-overrun');
    assert.equal(result.closed && result.protectedStateMatched, true);
    assert.deepEqual(patches.slice(3), [['firestore','OFF'],['auth','OFF'],['email','OFF']]);
  }
});

test('native window automatically rolls back three narrow PATCHes and cannot rearm', async () => {
  const {ctx, patches} = localWindow();
  assert.deepEqual(await rehearseNativeWindow(ctx), {closed:true, reason:'operator-stop',
    protectedStateMatched:true, acceptance:'manual-review-required'});
  assert.deepEqual(patches, [['email','AUDIT'],['auth','UNENFORCED'],['firestore','UNENFORCED'],
    ['firestore','OFF'],['auth','OFF'],['email','OFF']]);
  assert.doesNotMatch(JSON.stringify(ctx.store.load()), /NEVER_PERSIST|DO_NOT_EXPORT|owner@|keys\/|@example/);
  await assert.rejects(rehearseNativeWindow(ctx), /new-native-journal/);
  assert.equal((await recoverNativeWindow(ctx)).alreadyClosed, true);
  assert.equal(patches.length, 6);
});

test('native window counts actual elapsed time and all seven metric series without wall-clock sleeps', async () => {
  const {ctx, patches} = localWindow();
  let calls = 0;
  ctx.control = () => ({stop:false, userSteps:0});
  ctx.cloud.readMetrics = async () => {calls++;return {status:200,body:{}};};
  assert.equal((await rehearseNativeWindow(ctx)).reason, 'window-ended');
  const {record} = ctx.store.load();
  assert.equal(record.closedAt - record.start, 1800000);
  assert.equal(calls, 29 * 7);
  assert.equal(patches.length, 6);
});

test('STOP before first change, 20 steps, 100 tokens/verdicts, late or incomplete collection all stop', async () => {
  for (const [mode, reason] of [['stop','operator-stop'], ['steps','user-step-limit'], ['tokens','unexpected-volume'],
    ['verdicts','unexpected-volume'], ['delay','rehearsal-failed'], ['partial','rehearsal-failed']]) {
    const {ctx, patches, advance} = localWindow();
    ctx.control = ({ready}) => ({stop: mode === 'stop', userSteps:ready && mode === 'steps' ? 20 : 0});
    if (mode === 'delay') ctx.pause = async () => advance(120000);
    ctx.cloud.readMetrics = async (_,url) => {
      const params = new URL(url).searchParams;
      if (mode === 'partial' && params.get('filter').includes('firestore.googleapis.com')) {
        return {status:200,body:{unreachable:['x']}};
      }
      const suffix = mode === 'tokens' ? 'token_count' : 'verdict_count';
      const metric = 'identitytoolkit.googleapis.com/recaptcha/' + suffix;
      if (!params.get('filter').includes(metric)) return {status:200,body:{}};
      const row = counter('100', start, params.get('interval.endTime'));
      row.metric.type = metric;
      row.resource = {type:'global',labels:{project_id:target.project}};
      return {status:200,body:{timeSeries:[row]}};
    };
    assert.equal((await rehearseNativeWindow(ctx)).reason, reason, mode);
    assert.equal(patches.length, mode === 'stop' ? 0 : 6);
  }
});

test('lost ACK at each activation or restore is reconciled with readback, not a second activation', async () => {
  for (let lost = 1; lost <= 6; lost++) {
    const {ctx, patches, send} = localWindow();
    ctx.modes = nativeModeAdapter(async (...args) => {
      const response = await send(...args);
      if (args[0] === 'PATCH' && patches.length === lost) throw Error('lost-ack');
      return response;
    });
    const result = await rehearseNativeWindow(ctx);
    assert.equal(result.reason, lost <= 3 ? 'rehearsal-failed' : 'operator-stop');
    assert.equal(patches.length, 2 * Math.min(lost,3));
    for (const field of ['email','auth','firestore']) assert.equal(await ctx.modes.read(field),'OFF');
  }
});

test('interrupted restore continues other fields and reopens the durable journal for cleanup only', async t => {
  const {ctx, patches, send} = localWindow();
  const allowedRoot = temp(t), path = join(allowedRoot,'native.json');
  ctx.store = openRegistrationJournal(path,{allowedRoot});
  try {
    assert.throws(() => openRegistrationJournal(path,{allowedRoot,recover:true}), /live-process/);
    ctx.modes = nativeModeAdapter(async (...args) => {
      if (args[0] === 'PATCH' && args[1].includes('firestore.') && args[2].enforcementMode === 'OFF') throw Error('offline');
      return send(...args);
    });
    await assert.rejects(rehearseNativeWindow(ctx), /restore-required/);
    assert.deepEqual(patches.slice(3), [['auth','OFF'],['email','OFF']]);
    assert.deepEqual(ctx.store.load().record.restored, ['auth','email']);
  } finally {ctx.store.close();}
  ctx.store = openRegistrationJournal(path,{allowedRoot,recover:true});
  try {
    ctx.modes = nativeModeAdapter(send);
    await assert.rejects(rehearseNativeWindow(ctx), /new-native-journal/);
    assert.equal((await recoverNativeWindow(ctx)).closed, true);
    assert.deepEqual(patches.slice(5), [['firestore','OFF']]);
  } finally {ctx.store.close();}
});

test('recovery matrix never changes foreign enforcement and never claims incomplete restoration', async () => {
  for (const email of ['OFF','AUDIT','ENFORCE']) for (const auth of ['OFF','UNENFORCED','ENFORCED'])
    for (const firestore of ['OFF','UNENFORCED','ENFORCED']) {
      const {ctx, data, patches} = localWindow();
      ctx.control = ({ready}) => {
        if (ready) {
          data.cfg.recaptchaConfig.emailPasswordEnforcementState = email;
          data.app.enforcementMode = auth;
          data.firestore.enforcementMode = firestore;
        }
        return {stop: ready, userSteps: 0};
      };
      const foreign = Object.entries({email,auth,firestore}).filter(([,v]) => v.startsWith('ENFORC'));
      if (foreign.length) await assert.rejects(rehearseNativeWindow(ctx), /restore-required/);
      else assert.equal((await rehearseNativeWindow(ctx)).closed, true);
      for (const [field] of foreign) assert(!patches.slice(3).some(([key]) => key === field));
      for (const [key,value] of Object.entries({email,auth,firestore})) {
        if (!value.startsWith('ENFORC')) assert.equal(await ctx.modes.read(key),'OFF');
      }
    }
});

function nativeReleaseFixture(t) {
  const directory = temp(t), manifestPath = join(temp(t),'manifest.json');
  const workflow = readFileSync(new URL('../.github/workflows/flutter.yml', import.meta.url), 'utf8');
  const success = {status:'completed', conclusion:'success'};
  const steps = [...workflow.matchAll(/^      - name: (.+)$/gm)].map(([,name]) => ({name:name.trim(), ...success}));
  const state = {head:sourceCommit, dirty:'', workflow,
    ci:{headSha:sourceCommit, ...success, url:'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123',
      jobs:[{name:'verify', ...success, steps}]},
    run:{path:'.github/workflows/flutter.yml', headSha:sourceCommit}};
  const exec = (command,args) => {
    if (command === 'git') {
      if (args[0] === 'rev-parse') return state.head;
      if (args[0] === 'status') {
        assert(args.includes('--untracked-files=all'));
        return state.dirty;
      }
      assert.deepEqual(args,['show',sourceCommit + ':.github/workflows/flutter.yml']);
      return state.workflow;
    }
    if (args[0] === 'run') {
      assert.deepEqual(args.slice(0,5), ['run','view','123','--repo','MikeyBeatz/ShoutOut']);
      return JSON.stringify(state.ci);
    }
    assert.deepEqual(args.slice(0,2),['api','repos/MikeyBeatz/ShoutOut/actions/runs/123']);
    state.duringCi?.();
    return JSON.stringify(state.run);
  };
  const input = {root:directory, sourceCommit, ciRun:'123', manifestPath, directory, exec};
  const profile = registrationProtectionWebConfig(businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')),
    'active'),'compatible',{preload:true});
  const config = {...profile,serverNickname:true,serverTechnicalLogs:true};
  writeFileSync(join(directory,'main.dart.js'),'sample');
  writeFileSync(join(directory,'index.html'),'sample');
  writeFileSync(join(directory,'auth-action.html'),'sample');
  function prepare(declared, actual = declared) {
    writeFileSync(join(directory,'app-config.json'),JSON.stringify(actual));
    writeFileSync(manifestPath,JSON.stringify({mode:'release',sourceCommit,dirty:false,
      config:declared,files:fingerprint(directory)}));
  }
  prepare(config);
  return {input, state, config, prepare};
}

test('native rehearsal checks the specific preload web, bytes, declared profile and complete CI', t => {
  const {input, config, prepare} = nativeReleaseFixture(t);
  const result = verifyNativeRelease(input);
  assert.equal(result.configDigest, digest(config));
  assert.equal(result.requiredChecks, 29);
  assert.equal(result.artifactDigest, digest(JSON.parse(readFileSync(input.manifestPath,'utf8'))));
  const stale = {...config};
  delete stale.serverTechnicalLogs;
  for (const other of [stale, {...config,serverTechnicalLogs:false},
    {...config,registrationRecaptchaPreload:false},{...config,serverNickname:false}]) {
    prepare(other);
    assert.throws(() => verifyNativeRelease(input), /native-preload/);
    prepare(config,other);
    assert.throws(() => verifyNativeRelease(input), /native-preload/);
  }
  prepare(config);
  writeFileSync(join(input.directory,'main.dart.js'),'changed');
  assert.throws(() => verifyNativeRelease(input), /exact-registration-artifact/);
});

test('native release rejects a different build, untracked source or missing action page before CI', t => {
  const {input, state, config, prepare} = nativeReleaseFixture(t);
  state.duringCi = () => assert.fail('Invalid local candidate reached CI');
  state.dirty = '?? extra-file';
  assert.throws(() => verifyNativeRelease(input), /clean-exact-source/);
  state.dirty = '';
  const manifest = JSON.parse(readFileSync(input.manifestPath,'utf8'));
  for (const change of [{dirty:true}, {sourceCommit:'b'.repeat(40)}, {mode:'debug'}]) {
    writeFileSync(input.manifestPath, JSON.stringify({...manifest, ...change}));
    assert.throws(() => verifyNativeRelease(input), /exact-registration-artifact/);
  }
  rmSync(join(input.directory,'auth-action.html'));
  prepare(config);
  assert.throws(() => verifyNativeRelease(input), /native-preload/);
});

test('native release refuses incomplete, split or ambiguously identified CI evidence', t => {
  const {input, state} = nativeReleaseFixture(t);
  const original = clone(state);
  for (const change of [
    ({ci}) => ci.url += '4',
    ({ci}) => ci.headSha = 'b'.repeat(40),
    ({run}) => run.path = '.github/workflows/other.yml',
    ({run}) => run.headSha = 'b'.repeat(40),
    ({ci}) => ci.status = 'in_progress',
    ({ci}) => ci.conclusion = 'failure',
    ({ci}) => ci.jobs[0].name = 'other',
    ({ci}) => ci.jobs[0].status = 'in_progress',
    ({ci}) => ci.jobs[0].conclusion = 'failure',
    ({ci}) => ci.jobs[0].steps = ci.jobs[0].steps.filter(s => required.includes(s.name)),
    ({ci}) => ci.jobs[0].steps.find(s => s.name === 'Analyze').conclusion = 'skipped',
    ({ci}) => ci.jobs[0].steps.find(s => s.name === 'Lint Cloud Functions').status = 'in_progress',
    ({ci}) => ci.jobs.push({...ci.jobs[0],name:'other',steps:ci.jobs[0].steps.splice(15)}),
    ({ci}) => ci.jobs.push(clone(ci.jobs[0])),
    ({ci}) => ci.jobs[0].steps.push({...ci.jobs[0].steps.find(s => s.name === 'Test'),conclusion:'skipped'}),
    s => s.workflow = s.workflow.replace('      - name: Build web','      - name: Test additional\n      - name: Build web'),
  ]) {
    Object.assign(state,clone(original));
    change(state);
    assert.throws(() => verifyNativeRelease(input), /complete-exact-ci/, String(change));
  }
});

test('native release rechecks source and candidate bytes after reading CI metadata', t => {
  for (const change of [
    ({state}) => state.head = 'b'.repeat(40),
    ({state}) => state.dirty = '?? extra-file',
    ({input}) => writeFileSync(join(input.directory,'main.dart.js'),'changed'),
    ({input, prepare, config}) => {
      writeFileSync(join(input.directory,'auth-action.html'),'replaced');
      prepare(config); // A self-consistent replacement is still a different release.
    },
  ]) {
    const f = nativeReleaseFixture(t);
    f.state.duringCi = () => change(f);
    assert.throws(() => verifyNativeRelease(f.input), /clean-exact-source|exact-registration-artifact/);
  }
});

test('native rehearsal rejects invalid resource names, explicit null, foreign modes and write masks', async () => {
  const {ctx,data} = localWindow();
  for (const [field,mode] of [['auth','ENFORCED'],['firestore','AUDIT'],['email','UNENFORCED'],['phone','OFF']]) {
    await assert.rejects(ctx.modes.change(field,mode), /foreign-native|invalid-native/);
  }
  data.firestore.name = data.app.name;
  await assert.rejects(ctx.modes.read('firestore'), /unproven/);
  data.app.enforcementMode = null;
  await assert.rejects(ctx.modes.read('auth'), /foreign-native/);
  delete data.cfg.recaptchaConfig;
  await assert.rejects(ctx.modes.read('email'), /unproven/);
});

test('native rehearsal crash at each pending intent before/after PATCH resumes only cleanup', async () => {
  for (const crashAt of [1,2,3]) for (const applied of [true,false]) {
    const {ctx, patches, send} = localWindow();
    const store = ctx.store;
    ctx.modes = nativeModeAdapter(async (...args) => {
      if (args[0] !== 'PATCH' || patches.length + 1 !== crashAt) return send(...args);
      if (applied) await send(...args);
      ctx.store = {...store,save:async () => {throw Error('offline-disk');}};
      throw Error('power-loss');
    });
    await assert.rejects(rehearseNativeWindow(ctx), /offline-disk/);
    ctx.store = store;
    ctx.modes = nativeModeAdapter(send);
    const before = patches.length;
    await assert.rejects(recoverNativeWindow({...ctx,runId:'1'.repeat(32)}), /invalid-native-journal/);
    await assert.rejects(recoverNativeWindow({...ctx,release:async () => ({...await ctx.release(),
      sourceCommit:'0'.repeat(40)})}), /restore-required/);
    assert.equal(patches.length,before);
    if (!applied) {
      // The service may still apply the request after a timeout. OFF alone
      // cannot distinguish an unsent PATCH from an unobserved one.
      await assert.rejects(recoverNativeWindow(ctx), /restore-required/);
      assert.equal(ctx.store.load().record.closed, undefined);
      assert.equal(ctx.store.load().record.unconfirmed, ['email','auth','firestore'][crashAt-1]);
      assert.equal(patches.length,2*before);
      assert(patches.slice(before).every(([,mode]) => mode === 'OFF'));
      await assert.rejects(rehearseNativeWindow(ctx), /new-native-journal/);
      continue;
    }
    const restored = await recoverNativeWindow(ctx);
    assert.equal(restored.reason,'interrupted');
    assert.equal(restored.protectedStateMatched,true);
    assert.equal(patches.length,2*before);
    assert(patches.slice(before).every(([,mode]) => mode === 'OFF'));
    await assert.rejects(rehearseNativeWindow(ctx), /new-native-journal/);
  }
});

test('late activation after an apparent OFF needs cleanup, never a second activation', async () => {
  const {ctx, data, send, patches} = localWindow();
  ctx.modes = nativeModeAdapter(async (...args) => {
    if (args[0] === 'PATCH' && args[1].includes('firestore.') && args[2].enforcementMode === 'UNENFORCED') {
      throw Error('response-timeout');
    }
    return send(...args);
  });
  await assert.rejects(rehearseNativeWindow(ctx), /restore-required/);
  await assert.rejects(recoverNativeWindow(ctx), /restore-required/);
  assert.equal(ctx.store.load().record.unconfirmed, 'firestore');
  assert.equal(patches.length, 4);
  data.firestore.enforcementMode = 'UNENFORCED';
  assert.equal((await recoverNativeWindow(ctx)).closed, true);
  assert.deepEqual(patches.slice(4), [['firestore','OFF']]);
  // A later admin action is not owned by the closed window.
  data.firestore.enforcementMode = 'UNENFORCED';
  await assert.rejects(recoverNativeWindow(ctx), /restore-required/);
  assert.equal(patches.length, 5);
});

test('changes during durable intent writes never replace foreign modes or run past setup', async () => {
  for (const phase of ['start', 'return', 'delay']) {
    const {ctx, patches, data, advance} = localWindow();
    const original = ctx.store;
    let injected = false;
    ctx.store = {...original, async save(item) {
      await original.save(item);
      const {pending} = item.record;
      if (injected || pending?.field !== 'email' || (pending.value === 'OFF') !== (phase === 'return')) return;
      injected = true;
      if (phase === 'delay') advance(61000);
      else data.cfg.recaptchaConfig.emailPasswordEnforcementState = 'ENFORCE';
    }};
    if (phase === 'delay') {
      assert.equal((await rehearseNativeWindow(ctx)).reason, 'setup-overrun');
      assert.equal(patches.length, 0);
    } else {
      await assert.rejects(rehearseNativeWindow(ctx), /restore-required/);
      assert.equal(data.cfg.recaptchaConfig.emailPasswordEnforcementState, 'ENFORCE');
      assert.equal(patches.length, phase === 'start' ? 0 : 5);
    }
  }
});

test('revoking the operator during a durable intent prevents dispatch', async () => {
  const {ctx, data, patches} = localWindow();
  const store = ctx.store;
  ctx.store = {...store, async save(item) {
    await store.save(item);
    if (item.record.pending) data.policy.bindings = [];
  }};
  await assert.rejects(rehearseNativeWindow(ctx), /owner-authority/);
  assert.deepEqual(patches, []);
  assert.deepEqual(store.load().record.attempted, []);
});

test('recovery from the second copy needs no primary disk, CI, or artifact and can only turn OFF', async t => {
  const primary = nativeStoreFixture(t), backup = nativeStoreFixture(t);
  const {ctx, patches, data} = localWindow();
  const options = {exclusiveAdministration:true};
  assert.throws(() => openMirroredNativeStore(primary.root, backup.root), /exclusive-admin/);
  assert.throws(() => openMirroredNativeStore(primary.root, primary.other, options), /locked/);
  ctx.store = openMirroredNativeStore(primary.other, backup.root, options);
  const file = join(backup.directory, 'native-window.json');
  let proof;
  ctx.control = ({ready}) => {
    if (ready) {
      proof = JSON.parse(readFileSync(file, 'utf8'));
      ctx.release = async () => { throw Error('ci-and-build-unavailable'); };
      ctx.store.close(); // the primary is lost, the backup remains intact
    }
    return {stop:ready,userSteps:0};
  };
  await assert.rejects(rehearseNativeWindow(ctx), /store-closed/);
  assert.equal(patches.length, 3);
  assert.doesNotMatch(JSON.stringify(proof), /NEVER_PERSIST|DO_NOT_EXPORT|owner@|keys\/|@example/);
  ctx.store = openNativeStore(backup.other, {recover:true});
  try {
    await assert.rejects(recoverNativeWindow(ctx), /handover/);
    const handover = {...options, originalStopped:true, expectedChecksum:proof.checksum};
    for (const change of [{originalStopped:false}, {exclusiveAdministration:false}, {expectedChecksum:digest('stale')}]) {
      await assert.rejects(emergencyNativeRestore(ctx, {...handover, ...change}), /handover/);
    }
    const wrong = {...ctx.cloud, verifyOperator:async () => digest('another-operator')};
    await assert.rejects(emergencyNativeRestore({...ctx,cloud:wrong}, handover), /handover/);
    assert.deepEqual(ctx.store.load(), proof);
    assert.equal(patches.length, 3);
    const savedBindings = data.policy.bindings;
    data.policy.bindings = [];
    await assert.rejects(emergencyNativeRestore(ctx, handover), /owner-authority/);
    assert.deepEqual(ctx.store.load(), proof);
    assert.equal(patches.length, 3);
    data.policy.bindings = savedBindings;
    const result = await emergencyNativeRestore(ctx, handover);
    assert.deepEqual(result, {closed:true, reason:'interrupted',
      protectedStateMatched:true, acceptance:'manual-review-required'});
    assert.deepEqual(patches.slice(3), [['firestore','OFF'],['auth','OFF'],['email','OFF']]);
    await assert.rejects(emergencyNativeRestore(ctx, handover), /handover/);
    assert.equal(patches.length, 6);
  } finally {ctx.store.close();}
  data.firestore.enforcementMode = 'UNENFORCED';
  ctx.store = openNativeStore(primary.root, {recover:true});
  try {
    assert.deepEqual(ctx.store.load().witness, proof);
    await assert.rejects(recoverNativeWindow(ctx), /invalid-native-journal/);
    await assert.rejects(emergencyNativeRestore(ctx, {...options, originalStopped:true,
      expectedChecksum:proof.checksum}), /invalid-native-journal/);
    assert.equal(data.firestore.enforcementMode, 'UNENFORCED');
    assert.equal(patches.length, 6);
  } finally {ctx.store.close();}
});

test('a replaced recovery copy blocks activation before the first outgoing write', async t => {
  const primary = nativeStoreFixture(t), backup = nativeStoreFixture(t);
  const {ctx, patches} = localWindow();
  const file = join(backup.directory, 'native-window.json');
  ctx.store = openMirroredNativeStore(primary.root, backup.root, {exclusiveAdministration:true});
  ctx.control = () => {
    if (ctx.store.load().record.pending) writeFileSync(file, '{}');
    return {stop:false,userSteps:0};
  };
  try {
    await assert.rejects(rehearseNativeWindow(ctx), /native-copy-mismatch/);
    assert.deepEqual(patches, []);
  } finally {ctx.store.close();}
});

test('emergency restore handles one unavailable service and retries only unresolved settings', async t => {
  const {ctx, patches, send} = localWindow();
  const primary = nativeStoreFixture(t), backup = nativeStoreFixture(t);
  const options = {exclusiveAdministration:true, originalStopped:true};
  ctx.store = openMirroredNativeStore(primary.root, backup.root, options);
  ctx.control = ({ready}) => {
    if (ready) ctx.release = async () => {throw Error('offline');};
    return {stop:ready,userSteps:0};
  };
  try {
    await assert.rejects(rehearseNativeWindow(ctx), /restore-required/);
  } finally {ctx.store.close();}
  assert.equal(patches.length, 3);
  ctx.store = openNativeStore(backup.root, {recover:true});
  const expectedChecksum = ctx.store.load().checksum;
  try {
    ctx.modes = nativeModeAdapter(async (...args) => {
      if (args[1].includes('firestore.')) throw Error('unavailable');
      return send(...args);
    });
    await assert.rejects(emergencyNativeRestore(ctx, {...options, expectedChecksum}), /restore-required/);
    assert.deepEqual(patches.slice(3), [['auth','OFF'], ['email','OFF']]);
  } finally {ctx.store.close();}
  ctx.store = openNativeStore(backup.other, {recover:true});
  try {
    ctx.modes = nativeModeAdapter(send);
    await assert.rejects(emergencyNativeRestore(ctx, {...options, expectedChecksum}), /handover/);
    const current = ctx.store.load();
    assert.equal(current.record.emergency, true);
    const restored = await emergencyNativeRestore(ctx, {...options, expectedChecksum:current.checksum});
    assert.equal(restored.closed, true);
    assert.deepEqual(patches.slice(5), [['firestore','OFF']]);
  } finally {ctx.store.close();}
});

test('native rehearsal refuses corrupted journal, lost owner and writes without durable intent', async () => {
  const {ctx, data, patches} = localWindow();
  const valid = ctx.store;
  ctx.store = {...valid,save:async item => {
    if (item.record.pending) throw Error('disk');
    return valid.save(item);
  }};
  assert.equal((await rehearseNativeWindow(ctx)).reason,'rehearsal-failed');
  assert.equal(patches.length,0);
  const edited = valid.load();
  edited.record.end++;
  await valid.save(edited);
  await assert.rejects(recoverNativeWindow(ctx), /invalid-native-journal/);
  data.policy.bindings = [];
  await assert.rejects(rehearseNativeWindow({...ctx,store:{load:()=>null}}), /owner-authority/);
});

test('native rehearsal never takes ownership of an independent change during setup', async () => {
  const {ctx, patches, data, send} = localWindow();
  ctx.modes = nativeModeAdapter(async (...args) => {
    const r = await send(...args);
    if (args[0] === 'PATCH' && patches.length === 1) data.firestore.enforcementMode='UNENFORCED';
    return r;
  });
  await assert.rejects(rehearseNativeWindow(ctx), /restore-required/);
  assert.deepEqual(patches,[['email','AUDIT'],['email','OFF']]);
  assert.equal(data.firestore.enforcementMode,'UNENFORCED');
});

test('native rehearsal restores the three modes and flags protected changes without overwriting them', async () => {
  const {ctx, data, patches} = localWindow();
  ctx.control = ({ready}) => {
    if (ready) data.cfg.authorizedDomains.push('other.example.test');
    return {stop:false,userSteps:0};
  };
  const result = await rehearseNativeWindow(ctx);
  assert.equal(result.reason,'rehearsal-failed');
  assert.equal(result.protectedStateMatched,false);
  assert.equal(patches.length,6);
  assert.equal(data.cfg.authorizedDomains.at(-1),'other.example.test');
});

function reportFixture(change=()=>{}) {
  const calls=[];
  const cloud=createRegistrationCloud({operator:owner,send:async(method,url)=>{
    assert.equal(method,'GET');
    const params=new URL(url).searchParams,filter=params.get('filter');
    const type=filter.match(/metric.type="([^"]+)"/)[1],service=filter.match(/service_id="([^"]+)"/)?.[1];
    calls.push(filter);
    const timeSeries=[];
    function add(labels,count='1') {
      const row=counter(count,start,end,labels);row.metric.type=type;
      row.resource={type:filter.match(/resource.type="([^"]+)"/)?.[1]??'global',labels:{project_id:target.project}};
      if(service)row.resource.labels.service_id=service;
      if(type.endsWith('verdict_count')&&service) {
        row.resource.labels.app_id=labels.app_id;delete labels.app_id;
      }
      timeSeries.push(row);
    }
    if(service) {
      add({app_id:target.app,result:'ALLOW',security:'VALID'});
      if(service==='firestore.googleapis.com')add({app_id:'other-app',result:'ALLOW',security:'VALID'},'2');
    } else if(!type.endsWith('risk_scores')) {
      const fields={provider:'passwordProvider',client_type:'web'};
      const state=type.endsWith('token_count')?{token_state:'valid'}:{verdict_state:'passed'};
      add({...fields,api_name:'getOobCode',...state});
      add({...fields,api_name:'getOobCode',...state,client_type:'android'});
      add({...fields,api_name:'signUpPassword',...state});
      if(state.verdict_state)add({...fields,api_name:'signUpPassword',verdict_state:'failed_in_audit'});
    }
    const body={timeSeries};change(body,type,service);return {status:200,body};
  }});
  return {calls,run:()=>nativeAuditReport(cloud.readMetrics,{start,end},Date.parse(end))};
}

test('report isolates web password reset, adverse decisions, missing login and independent App Check resource formats',async()=>{
  const f=reportFixture(),report=await f.run();
  assert.equal(new Set(f.calls).size,7);
  assert.deepEqual(report.auth.getOobCode.tokens,{status:'observed',expected:'1',other:'0'});
  assert.equal(report.auth.getOobCode.verdicts.expected,'1');
  assert.equal(report.auth.signInWithPassword.tokens.status,'no-data');
  assert.equal(report.auth.signUpPassword.verdicts.status,'review');
  assert.deepEqual(report.unclassified,{tokens:'1',verdicts:'1'});
  assert.equal(report.appCheck.auth.status,'observed');
  for(const key of ['firestoreService','firestoreResource','firestoreVerdict'])
    assert.deepEqual(report.appCheck[key],{status:'review',expected:'1',other:'2'});
  assert.equal(report.authorizesLiveChanges,false);
  assert(!JSON.stringify(report).includes('other-app'));
});

test('report stops on late partial Firestore data and refuses cross-project, service, time and filter drift',async()=>{
  for(const change of [b=>b.unreachable=['x'],b=>b.executionErrors=[{}],b=>b.timeSeries[0].resource.labels.service_id='other',
    b=>b.timeSeries[0].resource.labels.project_id='other',b=>b.timeSeries[0].metric.type='other']) {
    const f=reportFixture((body,type,service)=>{if(service==='firestore.googleapis.com'&&type.endsWith('verdict_count'))change(body);});
    await assert.rejects(f.run(),/incomplete-metric-response|metric-.*-mismatch/);
    assert.equal(f.calls.length,7);
  }
  for(const to of [start,'invalid',new Date(Date.parse(start)+1800001).toISOString()])
    await assert.rejects(nativeAuditReport(()=>assert.fail(),{start,end:to},Date.parse(start)+3600000),/invalid-native-report-window/);
  await assert.rejects(nativeAuditReport(()=>assert.fail(),{start,end},Date.parse(end)-1),/invalid-native-report-window/);
  const noData=await nativeAuditReport(async()=>({status:200,body:{}}),{start,end},Date.parse(end));
  assert.equal(noData.appCheck.firestoreService.status,'no-data');
  const cloud=createRegistrationCloud({send:()=>assert.fail()});
  const url='https://monitoring.googleapis.com/v3/projects/'+target.project+'/timeSeries?filter=';
  await assert.rejects(cloud.readMetrics('GET',url+'metric.type="identitytoolkit.googleapis.com/recaptcha/token_count"&filter=foreign'),/filter-rejected/);
});
test('complete pages reach the stop boundary, a partial response never erases an earlier observation',async()=>{
  const journal={auditStartedAt:start,auditEndsAt:'2026-12-14T15:30:00Z',userSteps:2};
  const mid='2026-12-14T15:05:00Z';
  const send=async(_,url)=>{
    if(!url.includes('token_count'))return {status:200,body:{}};
    return {status:200,body:url.includes('pageToken=next')?{timeSeries:[counter('1',mid,end)]}:
      {timeSeries:[counter('99',start,mid)],nextPageToken:'next'}};
  };
  const metrics=await collectAuditMetrics(send,{start,end});
  assert.equal(auditStopReason(journal,metrics,Date.parse(end)),'unexpected-volume');
  assert.equal(metrics.tokens.breakdown[0].count,'100');
  const withOverlap=reportFixture((body,type)=>{
    if(type.endsWith('token_count'))body.timeSeries[0].points[0].interval.startTime='2026-12-14T14:59:59Z';
  });
  assert.deepEqual((await withOverlap.run()).overlap,['tokens']);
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

const previewArgs = ['--project=' + target.project, '--source-commit=' + sourceCommit, '--ci-run=123',
  '--artifact-digest=' + artifactDigest, '--hosting-version=current'];
const launchArgs = backup => ['start', ...previewArgs, '--apply', '--exclusive', '--backup-root=' + backup,
  '--cost-approved', '--client-ready', '--handover-verified', '--rollback-version=previous'];

function pilotFixture(t) {
  const root = temp(t), backup = temp(t);
  for (const cwd of [root, backup]) execFileSync('git', ['init','-q'], {cwd, windowsHide:true});
  const f = localWindow();
  const events = [], signals = new EventEmitter(), input = new PassThrough();
  input.isTTY = true;
  t.after(() => input.destroy());
  const file = join(backup, 'docs', 'local', 'registration-guard-window', 'native-window.json');
  f.ctx.store = {load: () => JSON.parse(readFileSync(file, 'utf8'))};
  const state = {version:'current', checks:0, sessions:0, metrics:0};
  const send = async (method, url, body, kind) => {
    if (method === 'PATCH') {
      if (state.unreachable && url.includes('firestore.') && body.enforcementMode === 'OFF') {
        throw Error('unreachable');
      }
      const result = await f.send(method, url, body, kind);
      if (state.breakAfter === f.patches.length) throw Error('provider-data-must-never-be-printed');
      return result;
    }
    if (url.includes('/channels/live')) {
      const site = 'sites/' + target.project;
      return {status:200, body:{name:site + '/channels/live', release:{type:'DEPLOY',
        version:{name:site + '/versions/' + state.version, status:'FINALIZED'}}}};
    }
    if (url.includes('/timeSeries?')) {
      state.metrics++;
      return {status:200, body:{}};
    }
    return f.nativeRead(method, url, body, kind);
  };
  const env = {
    root, clock:f.now, pause:async ms => { f.advance(ms); if (state.metrics >= 7) input.write('stop\n'); },
    terminal:options => terminalControls({...options, signals, input}),
    report:event => {
      events.push(clone(event));
      if (event.event === 'ready') input.write('step\n');
    },
    probe:() => ({distinctVolumes:true, cleaned:true, probeDigest:digest('simulated')}),
    verify:f.ctx.release, checkWeb:async () => { state.checks++; },
    openCloud:options => {
      state.sessions++;
      return createNativeCloud({...options, send, operator:owner, clock:f.now});
    },
  };
  const recover = ({record, checksum}) => ['restore','--project=' + target.project,'--apply','--exclusive',
    '--original-stopped','--backup-root=' + backup,'--run-id=' + record.runId,'--checksum=' + checksum];
  return {env, state, input, signals, events, backup, file, recover, launch:launchArgs(backup), ...f};
}

// Exercise the real session wiring and physical wire format. Only the HTTP
// boundary, the local release proof and the clock are fixtures.
function privateWire(t, rehearsal) {
  const f = pilotFixture(t);
  let storage;
  const seen = [];
  const requests = {};
  const credentials = {email:owner, bearer:async()=> 'mock-access',
    send:async(method,url,body,kind)=>{
      if (f.state.stopAtPreview && new URL(url).pathname.endsWith('/metricDescriptors')) f.input.write('stop\n');
      if (f.state.driftAtPreview && new URL(url).pathname.endsWith('/metricDescriptors')) {
        f.data.cfg.authorizedDomains = ['changed.example.invalid'];
      }
      if (url.includes('/channels/live')) {
        const site = 'sites/' + target.project;
        return {status:200,body:{name:site + '/channels/live',release:{type:'DEPLOY',
          version:{name:site + '/versions/' + f.state.version,status:'FINALIZED'}}}};
      }
      if (url.includes('/timeSeries?')) {
        f.state.metrics++;
        return {status:200,body:{}};
      }
      return f.nativeRead(method,url,body,kind);
    },
    prepareWrite:async(...args)=>({operator:owner,dispatch:()=>f.send(...args)}),
  };
  const open = async ({recovery, ...options})=>{
    seen.push(recovery.mode);
    assert.equal(recovery.rehearsal,rehearsal);
    // No run ID exists during the read-only preflight. Bind the mock object
    // prefix only when the real start command has allocated one.
    if (recovery.mode === 'start' && storage) {
      assert.equal(storage.files.size,0);
      assert.ok(storage.calls.every(([method]) => method === 'GET'));
      storage = undefined;
    }
    storage ??= transportFixture(rehearsal,recovery.runId);
    f.ctx.store = {load:()=>JSON.parse([...storage.files.values()].at(-1).bytes.toString())};
    const request = async (url,{method,headers,body,redirect,signal})=>{
      const key = new URL(url).hostname.split('.')[0] + '-' + method;
      requests[key] = (requests[key] ?? 0) + 1;
      assert.equal(headers.Authorization,'Bearer mock-access');
      assert.equal(redirect,'error');
      assert.ok(signal);
      if (url.endsWith('/registrationNativeDrill/recoveryV1') && !rehearsal) {
        assert.equal(method,'GET');
        if (f.state.drillBlocked) return new Response('{}',{status:403});
        if (f.state.stopAtCheck) f.input.write('stop\n');
      }
      if (method === 'POST') {
        if (storage.files.size === f.state.disconnectAt) throw Error('lost-connection');
        if (f.state.uploadMs) f.advance(f.state.uploadMs);
      }
      const contentType = headers['Content-Type'];
      const response = await storage.request(method,url,{contentType,
        media:url.includes('?alt=media&'),body:contentType === 'application/json' ? JSON.parse(body) : body});
      const data = response.status === 204 ? null :
        response.body instanceof Uint8Array ? response.body : JSON.stringify(response.body);
      return new Response(data,{status:response.status,headers:{date:new Date().toUTCString()}});
    };
    return bindRecoverySession({credentials, recovery, options:{...options,clock:f.now}, createCloud:createNativeCloud, request});
  };
  const args = ['--project='+target.project,...(rehearsal ? ['--rehearsal'] : [])];
  const command = (name,receipt)=>recoveryCommand([name,...args,'--cloud-shell',
    ...(name === 'preflight' && !rehearsal ? ['--pilot'] : []),
    ...(receipt ? ['--apply','--exclusive','--original-stopped','--run-id='+receipt.runId,'--checksum='+receipt.checksum] : [])],
  {openCloud:open,clock:f.now});
  const run = async (proof = null) => rehearseHandover([...previewArgs.slice(0,3),'--apply','--exclusive',
    '--preflight='+(proof ?? (await command('preflight')).proof)], {
    root:f.env.root, open, clock:f.now, verify:({sourceCommit,ciRun})=>({sourceCommit,ciRun})});
  return {...f, command, open, run, seen, requests, files:()=>storage.files, wire:()=>storage.calls};
}

test('preflight compares protected state across sessions, exposes only the digest and cannot stage changes', async t=>{
  const f = privateWire(t,true);
  const shell = await f.command('preflight');
  assert.match(shell.proof,/^[0-9a-f]{64}$/);
  assert.deepEqual(shell,{action:'preflight',project:target.project,rehearsal:true,proof:shell.proof});
  f.advance(1000);
  const pc = await recoveryCommand(['preflight','--project='+target.project,'--rehearsal'],{openCloud:f.open,clock:f.now});
  assert.deepEqual(pc,shell);
  assert.deepEqual(f.seen,['inspect','inspect']);
  assert.ok(f.reads.some(path=>path.endsWith('/tenants')));
  assert.ok(f.wire().every(([method])=>method==='GET'));
  f.state.version = 'changed';
  await assert.rejects(f.run(shell.proof),/native-preflight-mismatch/);
  assert.equal(f.files().size,0);
  assert.deepEqual(f.patches,[]);
  assert.ok(f.wire().every(([method])=>method==='GET'));
});

test('drift after matching preflights still stops before version one', async t=>{
  const f = privateWire(t,true);
  f.state.driftAtPreview = true;
  await assert.rejects(f.run(),/native-preflight-mismatch/);
  assert.equal(f.files().size,0);
  assert.ok(f.wire().every(([method])=>method==='GET'));
  assert.deepEqual(f.patches,[]);
});

test('preflight rejects unexpected modes, incomplete inventory and redacts service errors before writes', async t=>{
  const f = privateWire(t,true);
  for (const field of ['email','auth','firestore']) {
    const openCloud = async options=>{
      const session = await f.open(options);
      return {...session,modes:{read:async key=>{
        if (key===field) throw Error('private@example.invalid');
        return session.modes.read(key);
      }}};
    };
    await assert.rejects(recoveryCommand(['preflight','--project='+target.project,'--rehearsal','--cloud-shell'],
      {openCloud,clock:f.now}),e=>e.message==='native-'+field+'-mode-unproven');
  }
  f.data.app.enforcementMode = 'UNENFORCED';
  await assert.rejects(f.command('preflight'),/native-baseline-not-ready/);
  f.data.app.enforcementMode = 'OFF';
  delete f.data.cfg.blockingFunctions;
  await assert.rejects(f.command('preflight'),/native-baseline-not-ready|native-inventory-unproven/);
  assert.ok(f.wire().every(([method])=>method==='GET'));
  assert.deepEqual(f.patches,[]);
  assert.equal(f.files().size,0);
});

test('portable rehearsal stages seven versions, fresh session inspects, closes and cleans without mode writes', async t=>{
  const f = privateWire(t,true);
  const stage = await f.run();
  assert.equal(stage.ready,true,JSON.stringify(stage));
  assert.equal(stage.sequence,7);
  assert.equal(f.files().size,7);
  await assert.rejects(f.command('preflight'),/native-rehearsal-occupied/);
  const before = await f.command('inspect');
  assert.equal(before.checksum,stage.checksum);
  assert.equal(before.closed,false);
  await assert.rejects(f.command('restore',{...before,checksum:'f'.repeat(64)}),/mismatch/);
  const closed = await f.command('restore',before);
  assert.equal(closed.closed,true);
  assert.equal(closed.protectedStateMatched,true);
  assert.equal((await f.command('restore',closed)).alreadyClosed,true);
  const final = await f.command('inspect');
  assert.equal(final.closed,true);
  assert.equal(final.checksum,closed.checksum);
  assert.equal((await f.command('cleanup',final)).clean,true);
  assert.equal(f.files().size,0);
  assert.deepEqual(f.patches,[]);
  assert.equal(f.state.metrics,0);
  assert.doesNotMatch(JSON.stringify([before,closed,stage]),/mock-access|NEVER_PERSIST_THIS|@/);
});

test('portable rehearsal can retire pending simulated intents after interruption at each mode', async t=>{
  for (const sequence of [2,4,6]) {
    const f = privateWire(t,true);
    f.state.disconnectAt = sequence;
    await assert.rejects(f.run(),/native-recovery-mismatch/);
    f.state.disconnectAt = null;
    const pending = await f.command('inspect');
    assert.equal(pending.sequence,sequence);
    const closed = await f.command('restore',pending);
    assert.equal(closed.protectedStateMatched,true);
    assert.equal((await f.command('cleanup',closed)).clean,true);
    assert.deepEqual(f.patches,[]);
  }
});

test('portable rehearsal counts remote durability time and refuses readiness at 60 seconds', async t=>{
  const f = privateWire(t,true);
  f.state.uploadMs = 10000;
  const stage = await f.run();
  assert.equal(stage.ready,false);
  assert.equal(stage.reason,'setup-overrun');
  assert.ok(stage.elapsedMs >= 60000);
  const closed = await f.command('restore',await f.command('inspect'));
  assert.equal((await f.command('cleanup',closed)).clean,true);
  assert.deepEqual(f.patches,[]);
});

test('portable pilot refuses missing, changed or rehearsal proofs before any journal or mode write', async t=>{
  const shell = privateWire(t,false);
  const pilot = await shell.command('preflight');
  const drill = await privateWire(t,true).command('preflight');
  assert.notEqual(pilot.proof,drill.proof);
  assert.deepEqual(pilot,{action:'preflight',project:target.project,rehearsal:false,proof:pilot.proof});
  const same = await recoveryCommand(['preflight','--project='+target.project,'--pilot'],
    {openCloud:shell.open,clock:shell.now});
  assert.deepEqual(same,pilot);
  assert.ok(shell.wire().every(([method])=>method==='GET'));
  for (const reason of ['missing','drill','config','drift','stop','lateStop','unreadable']) {
    const f = privateWire(t,false);
    const args = f.launch.map(x=>x.startsWith('--backup-root=')?'--private-recovery':x);
    if (reason !== 'missing') args.push('--preflight='+(reason === 'drill' ? drill : pilot).proof);
    if (reason === 'config') f.data.cfg.authorizedDomains = ['changed.example.invalid'];
    f.state.driftAtPreview = reason === 'drift';
    f.state.stopAtCheck = reason === 'stop';
    f.state.stopAtPreview = reason === 'lateStop';
    f.state.drillBlocked = reason === 'unreadable';
    const expected = {missing:/confirmation-required/,stop:/input-stopped/,lateStop:/input-stopped/,unreadable:/native-/}[reason]
      ?? /native-preflight-mismatch/;
    await assert.rejects(runNativePilot(args,{...f.env,openCloud:f.open,privateSession:{shell:false,rehearsal:false}}),expected);
    if (reason !== 'missing') {
      assert.equal(f.files().size,0);
      assert.ok(f.wire().every(([method])=>method==='GET'));
    }
    assert.deepEqual(f.patches,[]);
  }
});

test('portable recovery reconciles an applied mode on a new session after losing the primary', async t=>{
  const f = privateWire(t,false);
  const args = f.launch.map(x=>x.startsWith('--backup-root=')?'--private-recovery':x);
  args.push('--preflight='+(await f.command('preflight')).proof);
  f.state.disconnectAt = 2;
  await assert.rejects(runNativePilot(args,{...f.env,openCloud:f.open,privateSession:{shell:false,rehearsal:false}}),
    /native-recovery-mismatch/);
  assert.deepEqual(f.patches,[['email','AUDIT']]);
  f.state.disconnectAt = null;
  f.state.drillBlocked = true; // An unrelated drill cannot prevent emergency OFF.
  const interrupted = await f.command('inspect');
  assert.equal(interrupted.sequence,2);
  const closed = await f.command('restore',interrupted);
  assert.equal(closed.protectedStateMatched,true);
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF']]);
  assert.equal((await f.command('cleanup',closed)).clean,true);
});

test('portable pilot on the non-rehearsal fixture executes both receipt checks, restores and retires', async t=>{
  const f=privateWire(t,false);
  const args = f.launch.map(x=>x.startsWith('--backup-root=')?'--private-recovery':x);
  args.push('--preflight='+(await f.command('preflight')).proof);
  const result = await runNativePilot(args,{...f.env,openCloud:f.open,privateSession:{shell:false,rehearsal:false}});
  assert.equal(result.closed,true);
  assert.equal(result.protectedStateMatched,true);
  assert.deepEqual(f.patches,[['email','AUDIT'],['auth','UNENFORCED'],['firestore','UNENFORCED'],
    ['firestore','OFF'],['auth','OFF'],['email','OFF']]);
  assert.equal((await f.command('inspect')).checksum,result.checksum);
  assert.equal((await f.command('cleanup',result)).clean,true);
  assert.deepEqual(f.seen,['inspect','start','inspect','cleanup']);
  assert.equal(f.files().size,0);
});

test('portable pilot counts physical journal requests through both preflights and cleanup', async t=>{
  const f = privateWire(t,false);
  const {proof} = await f.command('preflight');
  const pc = await recoveryCommand(['preflight','--project='+target.project,'--pilot'],{openCloud:f.open,clock:f.now});
  assert.equal(pc.proof,proof);
  const args = f.launch.map(x=>x.startsWith('--backup-root=')?'--private-recovery':x);
  const result = await runNativePilot([...args,'--preflight='+proof],{...f.env,
    openCloud:f.open,privateSession:{shell:false,rehearsal:false},pause:async ms=>f.advance(ms)});
  assert.equal(result.reason,'window-ended');
  assert.equal(result.protectedStateMatched,true);
  const receipt = await f.command('inspect');
  assert.equal(receipt.sequence,45);
  assert.equal((await f.command('cleanup',receipt)).clean,true);
  assert.equal(f.files().size,0);
  // The fake bucket lists the first object separately. Include the cleanup
  // marker and both pages, not only the 45 publications in the window.
  assert.deepEqual(f.requests,{
    'firestore-GET':265,'firestore-PATCH':46,'firestore-DELETE':1,
    'storage-GET':666,'storage-POST':45,'storage-DELETE':45,
  });
});

async function privatePilotFixture(t) {
  const f = pilotFixture(t), remote = recoveryFixture();
  const {proof} = await recoveryCommand(['preflight','--project='+target.project,'--pilot'], {
    openCloud:async options=>({...await f.env.openCloud(options),recoverySend:recoveryFixture().send}), clock:f.now});
  const usePrivate = args => args.map(a => a.startsWith('--backup-root=') ? '--private-recovery' : a);
  f.ctx.store = {load:remote.entry}; // The settings mock checks every PATCH against this remote intent.
  f.env.recoverySend = remote.send;
  f.env.probe = () => assert.fail('must not depend on a second local disk');
  const restore = (entry = remote.entry()) => runNativePilot(usePrivate(f.recover(entry)), {
    ...f.env, root:join(f.env.root, 'unavailable-machine'), verify:() => assert.fail(),
    terminal:() => assert.fail(), checkWeb:() => assert.fail(),
  });
  return {...f, remote, start:[...usePrivate(f.launch),'--preflight='+proof], restore};
}

test('native private pilot stays disabled without explicit injected transport and all start approvals', async t => {
  const {start, env, launch, state, remote} = await privatePilotFixture(t);
  await assert.rejects(runNativePilot(start, {...env,recoverySend:undefined}), /native-option-rejected/);
  await assert.rejects(runNativePilot(launch, env), /native-option-rejected/);
  for (const arg of start.slice(1)) {
    await assert.rejects(runNativePilot(start.filter(a => a !== arg), env), /native-confirmation-required/);
  }
  assert.equal(state.sessions,1); // Only the read-only preflight above.
  assert.deepEqual(remote.calls,[]);
});

test('native private pilot reconciles lost acknowledgements and binds all changes to verified objects', async t => {
  const f = await privatePilotFixture(t);
  f.env.recoverySend = async (...args) => {
    const reply = await f.remote.send(...args);
    if (args[0] !== 'GET') throw Error('provider-data-must-never-be-printed');
    return reply;
  };
  const result = await runNativePilot(f.start, f.env);
  assert.equal(result.reason,'operator-stop');
  assert.equal(result.protectedStateMatched,true);
  assert.equal(f.state.metrics,7);
  assert.deepEqual(f.patches,[['email','AUDIT'],['auth','UNENFORCED'],['firestore','UNENFORCED'],
    ['firestore','OFF'],['auth','OFF'],['email','OFF']]);
  const entry = f.remote.entry();
  assert.equal(entry.checksum,result.checksum);
  assert.equal(entry.record.sequence,f.remote.writes);
  assert.equal(f.remote.objects.size,f.remote.writes);
  assert.equal(f.remote.calls.filter(k => k === 'write').length,f.remote.writes);
  assert.equal(f.remote.calls.filter(k => k === 'object-create').length,f.remote.writes);
  assert.doesNotMatch(JSON.stringify([f.events,result,...[...f.remote.objects.values()].map(x => x.bytes.toString())]),
    /@|NEVER_PERSIST_THIS|refresh_token|provider-data/);
  const witness = join(f.env.root,'docs','local','registration-guard-window','native-window.json');
  assert.deepEqual(JSON.parse(readFileSync(witness)), {witness:entry});
  const writes = f.remote.writes;
  assert.equal((await f.restore()).alreadyClosed,true);
  assert.equal(f.remote.writes,writes);
  const disk = openNativeStore(f.backup);
  try { await disk.save(entry); } finally { disk.close(); }
  await assert.rejects(runNativePilot(f.recover(entry), {...f.env,recoverySend:undefined}), /handover-required/);
  const other = await privatePilotFixture(t);
  await assert.rejects(runNativePilot(other.start, {...other.env,recoverySend:f.remote.send}), /new-native-journal-required/);
  assert.equal(f.patches.length,6);
});

test('native private pilot interruption between services leaves an orphan, recovery uses only committed intents', async t => {
  const f = await privatePilotFixture(t);
  f.env.recoverySend = async (...args) => {
    if (args[3] === 'write' && f.remote.writes === 3) return {status:403};
    return f.remote.send(...args);
  };
  await assert.rejects(runNativePilot(f.start, f.env), /recovery-mismatch/);
  assert.equal(f.remote.objects.size,4);
  assert.equal(f.remote.entry().record.sequence,3);
  assert.deepEqual(f.patches,[['email','AUDIT']]);
  f.env.recoverySend = f.remote.send;
  const result = await f.restore();
  assert.equal(result.reason,'interrupted');
  assert.equal(result.protectedStateMatched,true);
  assert.equal(f.remote.entry().record.emergency,true);
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF']]);
});

test('native private pilot interrupted after activation uses the last remote intent without a primary or CI', async t => {
  const f = await privatePilotFixture(t);
  f.env.recoverySend = async (...args) => {
    if (args[3] === 'object-create' && f.remote.writes === 2) throw Error('lost');
    return f.remote.send(...args);
  };
  await assert.rejects(runNativePilot(f.start,f.env), /recovery-mismatch/);
  const old = f.remote.entry();
  assert.equal(old.record.unconfirmed,'email');
  f.env.recoverySend = f.remote.send;
  assert.equal((await f.restore()).closed,true);
  await assert.rejects(f.restore(old), /recovery-mismatch/);
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF']]);
});

test('native private pilot resumes an incomplete reverse pass and never replays successful changes', async t => {
  const f = await privatePilotFixture(t);
  f.state.unreachable = true;
  await assert.rejects(runNativePilot(f.start,f.env), /native-restore-required/);
  const previous = f.remote.entry();
  assert.deepEqual(previous.record.restored,['auth','email']);
  f.state.unreachable = false;
  assert.equal((await f.restore()).closed,true);
  assert.deepEqual(f.patches.slice(3),[['auth','OFF'],['email','OFF'],['firestore','OFF']]);
});

test('native private pilot retracts an unsent activation after a failed final read and restores earlier changes', async t => {
  const f = await privatePilotFixture(t);
  let reads = 0;
  f.env.recoverySend = async (...args) => {
    if (args[3] === 'object-media' && f.remote.writes === 4 && ++reads === 2) throw Error('read-lost');
    return f.remote.send(...args);
  };
  const result = await runNativePilot(f.start,f.env);
  assert.equal(result.reason,'observation-failed');
  assert.equal(result.closed,true);
  assert.deepEqual(f.remote.entry().record.attempted,['email']);
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF']]);
});

test('native private pilot refuses a foreign mode appearing while the pending intent is checked', async t => {
  const f = await privatePilotFixture(t);
  let reads = 0;
  f.env.recoverySend = async (...args) => {
    if (args[3] === 'object-media' && f.remote.writes === 2 && ++reads === 2) {
      f.data.cfg.recaptchaConfig.emailPasswordEnforcementState = 'ENFORCE';
    }
    return f.remote.send(...args);
  };
  await assert.rejects(runNativePilot(f.start,f.env), /native-restore-required/);
  assert.deepEqual(f.patches,[]);
  assert.equal(f.data.cfg.recaptchaConfig.emailPasswordEnforcementState,'ENFORCE');
});

test('native private pilot measures the recovery traffic of a complete simulated window', async t => {
  const f = await privatePilotFixture(t);
  f.env.pause = async ms => f.advance(ms);
  const result = await runNativePilot(f.start,f.env);
  assert.equal(result.reason,'window-ended');
  assert.equal(result.protectedStateMatched,true);
  assert.equal(f.state.metrics,29 * 7);
  assert.equal(f.remote.objects.size,45);
  const count = kind => f.remote.calls.filter(k => k === kind).length;
  assert.equal(count('write'),45);
  assert.equal(count('read'),201);
  assert.equal(count('object-create'),45);
  assert.equal(count('object-media'),96);
  assert.equal(count('object-bucket'),97);
  assert.equal(count('object-metadata'),96);
});

test('native private pilot enforces the setup deadline after the last remote check', async t => {
  const f = await privatePilotFixture(t);
  let reads = 0;
  f.env.recoverySend = async (...args) => {
    const reply = await f.remote.send(...args);
    if (args[3] === 'object-media' && f.remote.writes === 2 && ++reads === 2) f.advance(60000);
    return reply;
  };
  const result = await runNativePilot(f.start,f.env);
  assert.equal(result.reason,'observation-failed');
  assert.equal(result.closed,true);
  assert.deepEqual(f.patches,[]);
  assert.equal(f.remote.entry().record.unconfirmed,null);
});

test('native private pilot refuses a superseded version immediately before dispatch', async t => {
  const f = await privatePilotFixture(t);
  let reads = 0;
  f.env.recoverySend = async (...args) => {
    if (args[3] === 'read' && f.remote.writes === 2 && ++reads === 6) {
      f.remote.document.updateTime = new Date(5000).toISOString();
    }
    return f.remote.send(...args);
  };
  await assert.rejects(runNativePilot(f.start,f.env), /recovery-mismatch|pin-conflict/);
  assert.deepEqual(f.patches,[]);
  assert.equal(f.remote.writes,2);
});

test('native private pilot cannot close an ambiguous activation on OFF or rearm it on handover', async t => {
  const f = await privatePilotFixture(t);
  f.env.recoverySend = async (...args) => {
    if (args[3] === 'read' && f.remote.writes === 4) throw Error('unavailable');
    return f.remote.send(...args);
  };
  await assert.rejects(runNativePilot(f.start,f.env), /recovery-mismatch/);
  assert.equal(f.remote.entry().record.unconfirmed,'auth');
  assert.deepEqual(f.patches,[['email','AUDIT']]);
  f.env.recoverySend = f.remote.send;
  await assert.rejects(f.restore(), /native-restore-required/);
  assert.equal(f.remote.entry().record.unconfirmed,'auth');
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF']]);
  f.data.app.enforcementMode = 'UNENFORCED'; // A late activation becomes observable.
  assert.equal((await f.restore()).closed,true);
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF'],['auth','OFF']]);
});

test('native pilot rejects missing or ambiguous authorizations before any cloud access', async () => {
  const args = launchArgs(resolve('fictional'));
  let touched = false;
  const fail = () => { touched = true; throw Error('unexpected'); };
  for (const malformed of [[], ['preflight', ...previewArgs, '--apply'], [...args, '--apply'],
    args.map(a => a.startsWith('--project=') ? '--project=shoutout-production-a1b34' : a),
    args.map(a => a.startsWith('--rollback-version=') ? '--rollback-version=current' : a),
    args.map(a => a.startsWith('--backup-root=') ? '--backup-root=relative' : a),
    ...args.map((_, i) => args.filter((_, j) => i !== j))]) {
    await assert.rejects(runNativePilot(malformed, {probe:fail, openCloud:fail}), /native-(option|command|confirmation)/);
  }
  assert.equal(touched,false);
});

test('native pilot preflight pins DEV and never opens a journal or input', async t => {
  const f = pilotFixture(t);
  await assert.rejects(runNativePilot(f.launch, {...f.env,probe:()=>({cleaned:true})}), /backup-required/);
  assert.equal(f.state.checks,1);
  f.env.probe = f.env.terminal = () => assert.fail();
  const preview = await runNativePilot(['preflight', ...previewArgs], f.env);
  assert.equal(preview.preview.authorizesLiveChanges,false);
  assert.equal(preview.hostingVersion,'current');
  assert.equal(f.state.checks,2);
  assert.throws(f.ctx.store.load, /ENOENT/);
  f.state.version = 'changed';
  await assert.rejects(runNativePilot(['preflight', ...previewArgs], f.env), /channel-changed/);
  f.state.version = 'current';
  f.env.checkWeb = () => { f.state.version = 'replaced'; };
  await assert.rejects(runNativePilot(['preflight', ...previewArgs], f.env), /channel-changed/);
  await assert.rejects(runNativePilot(['preflight', ...previewArgs], {...f.env,
    verify: async () => ({...await f.ctx.release(), artifactDigest:digest('other')})}), /release-mismatch/);
  assert.deepEqual(f.patches,[]);
});

test('native pilot checks public bytes of all four entry points against the exact manifest', async t => {
  const manifestPath = join(temp(t), 'manifest.json');
  const names = ['index.html','app-config.json','main.dart.js','auth-action.html'];
  const manifest = {files:Object.fromEntries(names.map(name => [name,createHash('sha256').update(name).digest('hex')]))};
  writeFileSync(manifestPath, JSON.stringify(manifest));
  const release = {artifactDigest:digest(manifest)}, seen = [];
  const request = async (url, opts) => {
    const name = names[seen.length];
    assert.equal(url,'https://' + target.project + '.web.app/' + name);
    assert.equal(opts.redirect,'error');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.cache,'no-store');
    seen.push(name);
    return new Response(name);
  };
  await verifyPilotWeb({manifestPath, release, request});
  assert.deepEqual(seen,names);
  for (const response of [new Response('wrong'), new Response('', {status:302})]) {
    await assert.rejects(verifyPilotWeb({manifestPath,release,request:async () => response}),/native-web-/);
  }
  writeFileSync(manifestPath,'{}');
  await assert.rejects(verifyPilotWeb({manifestPath,release,request}), /manifest-changed/);
});

test('native pilot exercises transport, seven metrics, mirrored receipts, STOP and replay refusal together', async t => {
  const f = pilotFixture(t);
  const result = await runNativePilot(f.launch, f.env);
  assert.equal(result.reason,'operator-stop');
  assert.equal(result.acceptance,'manual-review-required');
  assert.equal(result.protectedStateMatched,true);
  assert.equal(f.state.metrics,7);
  assert.equal(result.userSteps,1);
  assert.equal(Date.parse(result.observationEnd) - Date.parse(result.startedAt),61000);
  assert.deepEqual(f.patches,[['email','AUDIT'],['auth','UNENFORCED'],['firestore','UNENFORCED'],
    ['firestore','OFF'],['auth','OFF'],['email','OFF']]);
  assert.equal(f.events.filter(e => e.event === 'ready').length,1);
  const last = f.ctx.store.load();
  assert.equal(last.checksum,result.checksum);
  assert.equal(last.record.kind,'dev-native-window-v1');
  assert.equal(f.events.at(-1).checksum,last.checksum);
  assert.doesNotMatch(JSON.stringify([f.events,last,result]), /@|NEVER_PERSIST_THIS|refresh_token|provider-data/);
  assert.equal(f.signals.listenerCount('SIGINT'),0);
  await assert.rejects(runNativePilot(f.launch, f.env),/new-native-journal-required/);
  const recovery = {...f.env, verify:()=>assert.fail(), probe:()=>assert.fail(), terminal:()=>assert.fail()};
  const closed = await runNativePilot(f.recover(last), recovery);
  assert.equal(closed.alreadyClosed,true);
  assert.equal(f.patches.length,6);
});

test('native pilot loss of Hosting after opening restores even when the channel stays unavailable', async t => {
  const f = pilotFixture(t);
  f.env.pause = async ms => { f.advance(ms); f.state.version = 'other'; };
  const result = await runNativePilot(f.launch, f.env);
  assert.equal(result.reason,'observation-failed');
  assert.equal(result.protectedStateMatched,true);
  assert.equal(f.state.metrics,0);
  assert.deepEqual(f.patches.slice(-3),[['firestore','OFF'],['auth','OFF'],['email','OFF']]);
});

test('native pilot stops activation on a lost ACK, then reconciles the actual change and restores', async t => {
  const f = pilotFixture(t);
  f.state.breakAfter = 2;
  const result = await runNativePilot(f.launch, f.env);
  assert.equal(result.reason,'observation-failed');
  assert.equal(f.events.some(e => e.event === 'ready'),false);
  assert.deepEqual(f.patches,[['email','AUDIT'],['auth','UNENFORCED'],['auth','OFF'],['email','OFF']]);
});

test('native pilot terminal rejects unattended start, bad input and steps before readiness', () => {
  assert.throws(() => terminalControls({input:new PassThrough()}), /terminal-required/);
  for (const trigger of ['step\n','other\n','stop\n','SIGTERM','SIGINT','close']) {
    const input = new PassThrough(), signals = new EventEmitter();
    input.isTTY = true;
    const c = terminalControls({input, signals, report:()=>assert.fail()});
    if (trigger.startsWith('SIG')) signals.emit(trigger);
    else if (trigger === 'close') input.end();
    else input.write(trigger);
    if (trigger !== 'close') assert.deepEqual(c.read({ready:false}), {stop:true,userSteps:0});
    c.close();
    assert.equal(c.read({ready:false}).stop,true);
    input.destroy();
  }
});

test('native pilot checks emergency handover before stale lock recovery and only completes missing OFF', async t => {
  const f = pilotFixture(t);
  f.state.unreachable = true;
  await assert.rejects(runNativePilot(f.launch,f.env), /restore-required/);
  const last = f.ctx.store.load();
  assert.equal(last.checksum,f.events.at(-1).checksum);
  assert.deepEqual(last.record.restored,['auth','email']);
  const dead = Number(execFileSync(process.execPath,['-p','process.pid'],{encoding:'utf8', windowsHide:true}));
  const lock = f.file + '.lock';
  const stale = JSON.stringify({nonce:'3'.repeat(32),pid:dead});
  writeFileSync(lock,stale);
  const recovery = {...f.env, verify:()=>assert.fail(), probe:()=>assert.fail(), terminal:()=>assert.fail()};
  const wrong = {...last, checksum:digest('obsolete')};
  await assert.rejects(runNativePilot(f.recover(wrong), recovery), /handover-required/);
  assert.equal(readFileSync(lock,'utf8'), stale);
  const mock = {...last.record,kind:'local-native-window-v2'};
  const fake = {record:mock,checksum:digest(mock)};
  writeFileSync(f.file, JSON.stringify(fake));
  await assert.rejects(runNativePilot(f.recover(fake), recovery), /handover-required/);
  assert.equal(readFileSync(lock,'utf8'), stale);
  writeFileSync(f.file, JSON.stringify(last));
  const before = f.patches.length;
  f.state.unreachable = false;
  const result = await runNativePilot(f.recover(last), recovery);
  assert.equal(result.closed,true);
  assert.equal(result.protectedStateMatched,true);
  assert.deepEqual(f.patches.slice(before),[['firestore','OFF']]);
  await assert.rejects(runNativePilot(f.recover(last), recovery), /handover-required/);
});

test('native pilot refuses to overwrite a changed emergency copy during the owner check', async t => {
  const f = pilotFixture(t);
  f.state.unreachable = true;
  await assert.rejects(runNativePilot(f.launch,f.env), /restore-required/);
  const last = f.ctx.store.load();
  const next = {...last.record, reason:'interrupted'};
  const foreign = {record:next,checksum:digest(next)};
  const before = f.patches.length;
  const openCloud = async options => {
    const session = await f.env.openCloud(options);
    let count = 0;
    return {...session, cloud:{...session.cloud, async verifyOperator() {
      if (++count === 3) writeFileSync(f.file,JSON.stringify(foreign));
      return session.cloud.verifyOperator();
    }}};
  };
  await assert.rejects(runNativePilot(f.recover(last), {...f.env,openCloud}),/restore-required|handover-changed/);
  assert.deepEqual(f.ctx.store.load(), foreign);
  assert.equal(f.patches.length,before);
});

test('native pilot stops in the middle of metrics instead of sending the remaining requests', async () => {
  for (const reason of ['monitor-overrun','operator-stop','window-ended','user-step-limit']) {
    const {ctx, advance, patches, controls} = localWindow();
    ctx.control = () => controls;
    let pages = 0;
    ctx.cloud.readMetrics = async () => {
      pages++;
      if (reason === 'operator-stop') controls.stop = true;
      if (reason === 'user-step-limit') controls.userSteps = 20;
      if (reason === 'window-ended') { advance(1740000); controls.userSteps = 4; }
      if (reason === 'monitor-overrun') advance(60000);
      return {status:200,body:{nextPageToken:'next'}};
    };
    assert.equal((await rehearseNativeWindow(ctx)).reason, reason);
    assert.equal(pages,1);
    assert.equal(ctx.store.load().record.userSteps,controls.userSteps);
    assert.equal(patches.length,6);
  }
});

test('native pilot STOP just before dispatch never records an ambiguous activation', async t => {
  const f = pilotFixture(t);
  const openCloud = ({authorizeChange,...options}) => f.env.openCloud({...options,
    authorizeChange: claim => {
      if (claim.field === 'auth' && claim.value === 'UNENFORCED') f.signals.emit('SIGTERM');
      return authorizeChange(claim);
    }});
  const result = await runNativePilot(f.launch,{...f.env,openCloud});
  assert.equal(result.closed,true);
  assert.equal(result.reason,'observation-failed');
  assert.equal(f.ctx.store.load().record.unconfirmed,null);
  assert.deepEqual(f.patches,[['email','AUDIT'],['email','OFF']]);
});

function nativeStoreFixture(t) {
  const root = temp(t), other = join(root, 'build', 'pilot');
  const git = (...args) => execFileSync('git', args, {cwd: root, windowsHide: true, stdio: 'pipe'});
  git('init', '-q');
  git('-c', 'user.name=Local test', '-c', 'user.email=synthetic@example.test', '-c', 'commit.gpgsign=false',
    'commit', '--allow-empty', '-qm', 'fixture');
  git('worktree', 'add', '--detach', other, 'HEAD');
  const directory = join(root, 'docs', 'local', 'registration-guard-window');
  return {root, other, directory, lock: join(directory, 'native-window.json.lock')};
}

test('native store shares one fixed journal between two worktrees and excludes a live owner', async t => {
  const {root, other} = nativeStoreFixture(t);
  assert.throws(() => openNativeStore(temp(t)), /repository-required/);
  assert.throws(() => openNativeStore(root, {session:'other.json'}), /store-options/);
  assert.throws(() => openNativeStore(root, {recover:true}), /record-required/);
  const first = openNativeStore(other);
  try {
    assert.equal(first.load(), null);
    await first.save({pending:'firestore'});
    assert.throws(() => openNativeStore(root), /already-locked/);
    assert.throws(() => openNativeStore(root, {recover:true}), /live-process/);
    first.assertOwned();
  } finally { first.close(); }
  assert.throws(() => first.assertOwned(), /closed/);
  const second = openNativeStore(root, {recover:true});
  try { assert.deepEqual(second.load(), {pending:'firestore'}); } finally { second.close(); }
});

test('native store serializes stale recovery even between the PID check and unlink', async t => {
  const {root, other, lock, directory} = nativeStoreFixture(t);
  const module = new URL('./registration_native_store.mjs', import.meta.url).href;
  execFileSync(process.execPath, ['--input-type=module', '-e',
    `import {openNativeStore} from ${JSON.stringify(module)};
     await openNativeStore(${JSON.stringify(root)}).save({pending:'auth'});`], {windowsHide:true});
  const stale = readFileSync(lock, 'utf8'), oldPid = JSON.parse(stale).pid;
  writeFileSync(lock, JSON.stringify({pid:oldPid, nonce:['a'.repeat(32)]}));
  assert.throws(() => openNativeStore(other, {recover:true}), /lock-invalid/);
  writeFileSync(lock, stale);
  const kill = process.kill;
  let interleaved = false;
  // Force another acquisition in the exact race window, without relying on process timing.
  const check = t.mock.method(process, 'kill', (pid, signal) => {
    if (pid === oldPid && signal === 0 && !interleaved) {
      interleaved = true;
      assert.throws(() => openNativeStore(root, {recover:true}), /already-locked/);
      assert.throws(() => openNativeStore(root), /already-locked/);
      assert.equal(readFileSync(lock, 'utf8'), stale);
    }
    return kill.call(process, pid, signal);
  });
  const next = openNativeStore(other, {recover:true});
  try {
    check.mock.restore();
    assert.equal(interleaved, true);
    assert.deepEqual(next.load(), {pending:'auth'});
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, process.pid);
    next.assertOwned();
  } finally { next.close(); }
  const abandoned = join(directory, 'native-open.json.lock');
  writeFileSync(abandoned, stale);
  assert.throws(() => openNativeStore(root, {recover:true}), /already-locked/);
  assert.equal(readFileSync(abandoned, 'utf8'), stale);
});

test('native store refuses lost ownership synchronously and never releases a foreign lock', async t => {
  const {root, lock} = nativeStoreFixture(t);
  const {unlinkSync} = await import('node:fs');
  for (const action of ['load', 'save', 'assertOwned', 'close']) {
    const store = openNativeStore(root);
    const actual = JSON.parse(readFileSync(lock, 'utf8'));
    const changed = JSON.stringify({...actual, nonce:actual.nonce === '0'.repeat(32) ? '1'.repeat(32) : '0'.repeat(32)});
    writeFileSync(lock, changed);
    assert.throws(() => store[action](), /store-lock-lost/);
    store.close();
    assert.equal(readFileSync(lock, 'utf8'), changed);
    unlinkSync(lock);
  }
});
