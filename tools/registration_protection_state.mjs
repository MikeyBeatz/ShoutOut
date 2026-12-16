import {createHash} from 'node:crypto';
export const target=Object.freeze({project:'shoutout-dev-46c81',number:'696035472864',app:'1:696035472864:web:744f27eac9135ba91ae785'});
export const agent=`service-${target.number}@gcp-sa-identitytoolkit.iam.gserviceaccount.com`;
export const agentRole='roles/identitytoolkit.serviceAgent';
export const member=`serviceAccount:${agent}`;
export const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export const digest=v=>createHash('sha256').update(canonical(v)).digest('hex');
export const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o?.[k]!==undefined).map(k=>[k,o[k]]));
export const mode=v=>v??'OFF';

export function sanitizeAuth(config) {
  if(config.name!==`projects/${target.number}/config`)throw Error('wrong-auth-project');
  const protectedFields=pick(config,['signIn','notification','quota','monitoring','multiTenant','authorizedDomains','client','mfa','smsRegionConfig','passwordPolicyConfig','emailPrivacyConfig','mobileLinksConfig','defaultHostingSite','blockingFunctions']);
  const legacyProtectedHash=digest(protectedFields);
  // Output-only update metadata changes even on a mode-only Auth PATCH. Keep
  // every policy setting (including unknown future settings) in the guard.
  const passwordPolicy=structuredClone(config.passwordPolicyConfig??{});
  delete passwordPolicy.lastUpdateTime;
  if(Object.hasOwn(protectedFields,'passwordPolicyConfig'))protectedFields.passwordPolicyConfig=passwordPolicy;
  const recap=config.recaptchaConfig??{};
  return {subtype:config.subtype,protectedSchemaVersion:2,protectedHash:digest(protectedFields),
    legacyHashes:{protectedHash:legacyProtectedHash,passwordPolicyHash:digest(config.passwordPolicyConfig??{}),recapProtectedHash:digest({phoneEnforcementState:mode(recap.phoneEnforcementState),useSmsBotScore:recap.useSmsBotScore===true,useSmsTollFraudProtection:recap.useSmsTollFraudProtection===true,useAccountDefender:recap.useAccountDefender===true,tollFraudManagedRules:recap.tollFraudManagedRules??[]})},
    protectedFieldHashes:Object.fromEntries(Object.entries(protectedFields).map(([k,v])=>[k,digest(v)])),
    permissions:{disabledUserSignup:config.client?.permissions?.disabledUserSignup===true,disabledUserDeletion:config.client?.permissions?.disabledUserDeletion===true},
    emailEnabled:config.signIn?.email?.enabled===true,passwordRequired:config.signIn?.email?.passwordRequired===true,
    emailPrivacy:config.emailPrivacyConfig?.enableImprovedEmailPrivacy===true,
    domains:[...(config.authorizedDomains??[])].sort(),
    passwordPolicy:pick(config.passwordPolicyConfig,['passwordPolicyEnforcementState']),
    passwordPolicyHash:digest(passwordPolicy),
    emailMode:mode(recap.emailPasswordEnforcementState),
    recapProtectedHash:digest({phoneEnforcementState:recap.phoneEnforcementState??'RECAPTCHA_PROVIDER_ENFORCEMENT_STATE_UNSPECIFIED',useSmsBotScore:recap.useSmsBotScore===true,useSmsTollFraudProtection:recap.useSmsTollFraudProtection===true,useAccountDefender:recap.useAccountDefender===true,tollFraudManagedRules:recap.tollFraudManagedRules??[]}),
    managedRules:recap.managedRules??[],keys:(recap.recaptchaKeys??[]).map(k=>pick(k,['key','type']))};
}
export function policyState(policy) {
  const normalized=(policy.bindings??[]).map(b=>({...b,members:[...(b.members??[])].sort()}));
  const relevant=normalized.filter(b=>b.members.includes(member));
  const base=normalized.map(b=>b.role===agentRole&&!b.condition?{...b,members:b.members.filter(m=>m!==member)}:b).filter(b=>b.members.length).sort((a,b)=>canonical(a).localeCompare(canonical(b)));
  return {baseHash:digest({bindings:base,auditConfigs:policy.auditConfigs??[],version:policy.version??1}),hasRole:relevant.some(b=>b.role===agentRole&&!b.condition),agentOtherRoles:relevant.filter(b=>b.role!==agentRole||b.condition).map(b=>digest(b)).sort()};
}
export function addAgentRole(policy,expectedBaseHash) {
  if(!policy.etag||policyState(policy).baseHash!==expectedBaseHash)throw Error('iam-drift-or-etag');
  const out=structuredClone(policy);
  let binding=out.bindings?.find(b=>b.role===agentRole&&!b.condition);
  if(!binding){binding={role:agentRole,members:[]};(out.bindings??=[]).push(binding);}
  if(!binding.members.includes(member))binding.members.push(member);
  return out;
}

export function invariant(state,baseline,{upgraded=false}={}) {
  if((state.auth.protectedSchemaVersion??1)!==(baseline.auth.protectedSchemaVersion??1))throw Error('protected-state-schema-mismatch');
  if(state.project!==target.project||state.number!==target.number||state.auth.protectedHash!==baseline.auth.protectedHash||
     state.auth.recapProtectedHash!==baseline.auth.recapProtectedHash||state.providersHash!==baseline.providersHash||
     state.appCheckKeyHash!==baseline.appCheckKeyHash||state.quotaHash!==baseline.quotaHash||
     state.iam.baseHash!==baseline.iam.baseHash||canonical(state.iam.agentOtherRoles)!==canonical(baseline.iam.agentOtherRoles)||
     !state.billingEnabled||['identitytoolkit.googleapis.com','recaptchaenterprise.googleapis.com','firebaseappcheck.googleapis.com'].some(k=>state.apiStates[k]!=='ENABLED')||
     state.appCheckOtherHash!==baseline.appCheckOtherHash||
     !['OFF','AUDIT'].includes(state.auth.emailMode)||!['OFF','UNENFORCED'].includes(state.appCheckMode)||
     state.auth.subtype!==(upgraded?'IDENTITY_PLATFORM':baseline.auth.subtype))throw Error('protected-state-drift');
  for(const key of baseline.keys??[])if(!state.keys?.some(k=>k.name===key.name&&digest(k)===digest(key)))throw Error('existing-recaptcha-key-drift');
}

// Restoring the two owned observation modes must remain possible when another
// protected setting drifts. Never copy the baseline config over that change.
// Source/owner/artifact/plan gates still apply in transitionStep and the cloud
// adapter; this only separates the OFF safety action from pilot acceptance.
function restoreGuard(state,plan,journal) {
  const baseline=plan.baseline;
  if(state.project!==target.project||state.number!==target.number||baseline.project!==target.project||baseline.number!==target.number||
     baseline.auth.emailMode!=='OFF'||baseline.appCheckMode!=='OFF'||
     !['FIREBASE_AUTH','IDENTITY_PLATFORM'].includes(baseline.auth.subtype)||
     ![baseline.auth.subtype,'IDENTITY_PLATFORM'].includes(state.auth.subtype)||
     !['OFF','AUDIT'].includes(state.auth.emailMode)||!['OFF','UNENFORCED'].includes(state.appCheckMode))throw Error('unsafe-restore-state');
  if((state.auth.emailMode!=='OFF'||state.appCheckMode!=='OFF')&&!Number.isFinite(Date.parse(journal.auditStartedAt)))throw Error('unowned-audit-state');
  try {invariant(state,baseline,{upgraded:state.auth.subtype==='IDENTITY_PLATFORM'});return {protectedStateMatched:true};}
  catch(error) {
    if(!['protected-state-drift','protected-state-schema-mismatch','existing-recaptcha-key-drift'].includes(error.message))throw error;
    return {protectedStateMatched:false,driftReason:error.message};
  }
}

export function makeTransitionPlan(state,{sourceCommit,operator,artifactDigest,now=Date.now(),priorJournal}={}) {
  if(!/^[a-f0-9]{40}$/.test(sourceCommit??'')||!/^[a-f0-9]{64}$/.test(artifactDigest??'')||!/^[a-f0-9]{64}$/.test(operator??''))throw Error('source-artifact-operator-required');
  if(!Number.isFinite(Date.parse(state.checkedAt))||now-Date.parse(state.checkedAt)>3600000||now<Date.parse(state.checkedAt))throw Error('fresh-inventory-required');
  let predecessor;
  if(priorJournal) {
    const prior=priorJournal.plan;
    if(!prior||prior.predecessor||priorJournal.planDigest!==prior.digest||priorJournal.sourceCommit!==prior.sourceCommit||
      priorJournal.stopped||priorJournal.auditStartedAt||priorJournal.pending!=='identity'||
      canonical(priorJournal.completed)!==canonical(['upgrade'])||prior.baseline.auth.subtype!=='FIREBASE_AUTH'||state.auth.subtype!=='IDENTITY_PLATFORM')throw Error('identity-continuation-unproven');
    validateTransitionPlan(prior,{sourceCommit:prior.sourceCommit,artifactDigest:prior.artifactDigest,operator,now,fresh:false});
    invariant(state,prior.baseline,{upgraded:true});
    predecessor={plan:prior,checkpointDigest:digest(priorJournal),mode:'bind-existing-service-agent-only'};
  }
  if(state.auth.subtype!==(predecessor?'IDENTITY_PLATFORM':'FIREBASE_AUTH')||state.auth.emailMode!=='OFF'||state.appCheckMode!=='OFF'||
     state.auth.permissions.disabledUserSignup||state.auth.permissions.disabledUserDeletion||!state.auth.emailEnabled||!state.auth.passwordRequired||!state.auth.emailPrivacy||state.identity.disabled)throw Error('baseline-requires-replan');
  invariant(state,state);
  const body={version:2,kind:'registration-dev-transition',target,sourceCommit,operator,artifactDigest,baseline:state,
    ...(predecessor?{predecessor}:{}),
    constraints:{minutes:30,userSteps:20,observedCountStop:100,monitorIntervalSeconds:60},
    approval:'USER_APPROVED_DEV_2026_12_14',enforcement:false};
  return {...body,digest:digest(body)};
}
export function validateTransitionPlan(plan,{sourceCommit,operator,artifactDigest,now=Date.now(),fresh=true}) {
  if(plan.kind==='registration-dev-audit-retry')return validateAuditRetryPlan(plan,{sourceCommit,operator,artifactDigest,now,fresh});
  const {digest:expected,...body}=plan;
  if(digest(body)!==expected||plan.kind!=='registration-dev-transition'||canonical(plan.target)!==canonical(target)||plan.sourceCommit!==sourceCommit||
     plan.operator!==operator||plan.artifactDigest!==artifactDigest||plan.enforcement!==false||plan.version!==2||plan.approval!=='USER_APPROVED_DEV_2026_12_14'||
     canonical(plan.constraints)!==canonical({minutes:30,userSteps:20,observedCountStop:100,monitorIntervalSeconds:60}))throw Error('plan-gate-mismatch');
  if(fresh&&(now-Date.parse(plan.baseline.checkedAt)>3600000||now<Date.parse(plan.baseline.checkedAt)))throw Error('plan-expired');
  if(plan.baseline.auth.subtype==='IDENTITY_PLATFORM') {
    const p=plan.predecessor;
    if(!p||p.mode!=='bind-existing-service-agent-only'||p.plan?.predecessor||p.plan?.baseline?.auth.subtype!=='FIREBASE_AUTH'||!/^[a-f0-9]{64}$/.test(p.checkpointDigest??''))throw Error('identity-continuation-unproven');
    validateTransitionPlan(p.plan,{sourceCommit:p.plan.sourceCommit,artifactDigest:p.plan.artifactDigest,operator,now,fresh:false});
    invariant(plan.baseline,p.plan.baseline,{upgraded:true});
  } else if(plan.predecessor)throw Error('identity-continuation-unproven');
}

export const retryApproval='USER_APPROVED_DEV_2026_12_16';
export function retryEvidence(prior,restored,manifest,metrics) {
  const summary={digest:digest(manifest),project:manifest.project,source:manifest.source,planDigest:manifest.planDigest,
    phase:manifest.phase,approvedMaxNewAccounts:manifest.approvedMaxNewAccounts,ownerConfirmedAddressControl:manifest.ownerConfirmedAddressControl,
    accountsCreatedByPilot:manifest.accountsCreatedByPilot,userSteps:manifest.userSteps,
    accounts:manifest.accounts?.map(a=>({kind:a.kind,hasUid:!!a.uid,existedBeforePilot:a.existedBeforePilot}))};
  return {prior:structuredClone(prior),checkpointDigest:digest(prior),restored:structuredClone(restored),manifest:summary,metrics:structuredClone(metrics)};
}
function validateRetryEvidence(e,operator,now) {
  const p=e?.prior,restore=p?.manualRestore,m=e?.manifest;
  if(!p?.plan||p.plan.kind!=='registration-dev-transition'||e.checkpointDigest!==digest(p)||p.planDigest!==p.plan.digest||p.sourceCommit!==p.plan.sourceCommit||
     !p.stopped||p.pending!==null||p.failedPhase!=='audit'||p.stopReason!=='protected-state-drift-manual-mode-restored'||
     canonical(p.completed)!==canonical(['upgrade','identity','restore'])||p.userSteps!==0||p.steps?.length||
     !Number.isFinite(Date.parse(p.auditStartedAt))||!Number.isFinite(Date.parse(e.restored?.checkedAt))||
     Date.parse(p.auditEndsAt)-Date.parse(p.auditStartedAt)!==1800000||
     restore?.modeEmail!=='OFF'||restore.modeAppCheck!=='OFF'||restore.postStateDigest!==digest(e.restored)||
     !Number.isFinite(Date.parse(restore.confirmedAt))||Date.parse(restore.confirmedAt)<Date.parse(p.auditStartedAt)||Date.parse(restore.confirmedAt)>now||
     Math.abs(Date.parse(restore.confirmedAt)-Date.parse(e.restored.checkedAt))>60000||
     e.restored.project!==target.project||e.restored.number!==target.number||e.restored.auth.subtype!=='IDENTITY_PLATFORM'||
     e.restored.auth.emailMode!=='OFF'||e.restored.appCheckMode!=='OFF'||
     m?.project!==target.project||m.source!==p.sourceCommit||m.planDigest!==p.planDigest||m.phase!=='AUDIT_STOPPED'||
     m.approvedMaxNewAccounts!==2||m.ownerConfirmedAddressControl!==true||m.accountsCreatedByPilot!==0||m.userSteps?.length!==0||
     canonical(m.accounts?.map(a=>a.kind))!==canonical(['personal','business'])||m.accounts.some(a=>a.hasUid||a.existedBeforePilot!==false)||
     !/^[a-f0-9]{64}$/.test(m.digest??''))throw Error('retry-history-unproven');
  validateTransitionPlan(p.plan,{sourceCommit:p.sourceCommit,artifactDigest:p.plan.artifactDigest,operator,now,fresh:false});
  if(e.metrics?.readOnly!==true||e.metrics.start!==p.auditStartedAt||e.metrics.end!==restore.confirmedAt||
     !Number.isFinite(Date.parse(e.metrics.checkedAt))||Date.parse(e.metrics.checkedAt)<Date.parse(e.metrics.end)||Date.parse(e.metrics.checkedAt)>now)throw Error('retry-metrics-unproven');
  for(const name of ['tokens','verdicts']) {
    const c=e.metrics.metrics?.[name];
    if(!['no-data','observed'].includes(c?.status)||!/^\d+$/.test(c?.count??'')||BigInt(c.count)>=100n||!Number.isSafeInteger(c.points)||c.points<0||
       c.status==='no-data'&&(c.count!=='0'||c.points!==0)||c.status==='observed'&&c.points===0)throw Error('retry-counter-unproven');
  }
}
function validateRetryBridge(state,old) {
  // Both hash schemes come from the SAME fresh raw config read. Exact legacy
  // equality proves continuity; opaque historical hashes are never guessed.
  if(state.auth.protectedSchemaVersion!==2||state.auth.legacyHashes?.protectedHash!==old.auth.protectedHash||
     state.auth.legacyHashes?.recapProtectedHash!==old.auth.recapProtectedHash||state.auth.legacyHashes?.passwordPolicyHash!==old.auth.passwordPolicyHash||
     canonical(state.auth.managedRules)!==canonical(old.auth.managedRules))throw Error('retry-legacy-bridge-mismatch');
  const bridge={...old,auth:{...old.auth,protectedSchemaVersion:2,protectedHash:state.auth.protectedHash,recapProtectedHash:state.auth.recapProtectedHash}};
  invariant(state,bridge,{upgraded:true});
  if(state.auth.emailMode!=='OFF'||state.appCheckMode!=='OFF'||!state.iam.hasRole||state.identity.disabled===true||
     state.auth.permissions.disabledUserSignup||state.auth.permissions.disabledUserDeletion||!state.auth.emailEnabled||!state.auth.passwordRequired||!state.auth.emailPrivacy)throw Error('retry-baseline-not-ready');
}
export function makeAuditRetryPlan(state,{sourceCommit,artifactDigest,operator,evidence,addresses,now=Date.now()}={}) {
  verifyRetryContinuity(state,evidence,operator,now);
  const body={version:1,kind:'registration-dev-audit-retry',target,sourceCommit,artifactDigest,operator,baseline:state,evidence,
    addresses,approval:retryApproval,enforcement:false,constraints:{minutes:30,userSteps:20,observedCountStop:100,monitorIntervalSeconds:60,maxNewAccounts:2}};
  const plan={...body,digest:digest(body)};validateAuditRetryPlan(plan,{sourceCommit,artifactDigest,operator,now});return plan;
}
export function validateAuditRetryPlan(plan,{sourceCommit,artifactDigest,operator,now=Date.now(),fresh=true}) {
  const {digest:expected,...body}=plan;
  if(expected!==digest(body)||plan.kind!=='registration-dev-audit-retry'||plan.version!==1||plan.approval!==retryApproval||plan.enforcement!==false||
     canonical(plan.target)!==canonical(target)||plan.sourceCommit!==sourceCommit||plan.operator!==operator||plan.artifactDigest!==artifactDigest||
     !/^[a-f0-9]{40}$/.test(sourceCommit??'')||!/^[a-f0-9]{64}$/.test(operator??'')||!/^[a-f0-9]{64}$/.test(artifactDigest??'')||
     canonical(plan.constraints)!==canonical({minutes:30,userSteps:20,observedCountStop:100,monitorIntervalSeconds:60,maxNewAccounts:2})||
     plan.baseline.auth.protectedSchemaVersion!==2||plan.baseline.auth.subtype!=='IDENTITY_PLATFORM'||!plan.baseline.iam.hasRole||
     plan.baseline.auth.emailMode!=='OFF'||plan.baseline.appCheckMode!=='OFF'||
     !/^[a-f0-9]{64}$/.test(plan.addresses?.digest??'')||plan.addresses?.controlled!==true||
     canonical(plan.addresses?.accounts)!==canonical([{kind:'personal',present:false},{kind:'business',present:false}]))throw Error('retry-plan-gate-mismatch');
  if(!Number.isFinite(Date.parse(plan.baseline.checkedAt))||fresh&&(now-Date.parse(plan.baseline.checkedAt)>3600000||now<Date.parse(plan.baseline.checkedAt)))throw Error('plan-expired');
  verifyRetryContinuity(plan.baseline,plan.evidence,operator,now);
}
export function verifyRetryContinuity(state,evidence,operator,now=Date.now()) {
  validateRetryEvidence(evidence,operator,now);validateRetryBridge(state,evidence.restored);
}

// Store must hold an exclusive lock for the whole call. Persist intent BEFORE
// transport. A restart may reconcile/restore, never replay a pending mutation.
export async function transitionStep({plan,journal,store,cloud,gate,phase,recover=false,clientReady=false,now=Date.now}) {
  const restore=phase==='restore';
  const retry=plan.kind==='registration-dev-audit-retry';
  validateTransitionPlan(plan,{...gate,now:now(),fresh:!restore&&!recover&&(retry?!journal.auditStartedAt:!journal.completed?.includes('upgrade'))});
  if(!['upgrade','identity','audit','restore'].includes(phase))throw Error('invalid-phase');
  if(retry&&!['audit','restore'].includes(phase))throw Error('retry-audit-only');
  if(journal.planDigest!==plan.digest||journal.sourceCommit!==plan.sourceCommit)throw Error('journal-plan-mismatch');
  if(journal.pending&&journal.pending!==phase&&!restore)throw Error('pending-phase-requires-reconcile');
  if(journal.stopped&&!restore)throw Error('stopped-restore-only');
  if(phase==='audit'&&recover){journal.stopped=true;await store.save(journal);throw Error('recovery-restore-only');}
  if(retry&&phase==='audit'&&!Number.isFinite(Date.parse(journal.retryClaimConsumedAt)))throw Error('retry-claim-required');
  let current=await cloud.snapshot();
  if(!Number.isFinite(Date.parse(current.checkedAt))||now()-Date.parse(current.checkedAt)>60000||now()<Date.parse(current.checkedAt))throw Error('fresh-observation-required');
  if(restore)restoreGuard(current,plan,journal);
  else invariant(current,plan.baseline,{upgraded:current.auth.subtype==='IDENTITY_PLATFORM'});
  const upgraded=current.auth.subtype==='IDENTITY_PLATFORM';
  if(phase!=='upgrade'&&!upgraded&&!restore)throw Error('upgrade-required');
  const done=()=>phase==='upgrade'?upgraded:phase==='identity'?current.iam.hasRole&&current.identity.disabled!==true:phase==='audit'?current.auth.emailMode==='AUDIT'&&current.appCheckMode==='UNENFORCED':current.auth.emailMode==='OFF'&&current.appCheckMode==='OFF';
  if(done()) {
    if(phase==='audit'&&!journal.auditStartedAt)throw Error('unowned-audit-state');
    journal.pending=null;journal.completed=[...new Set([...(journal.completed??[]),phase])];
    if(restore){journal.stopped=true;journal.modeRestoration={modeOnly:true,...restoreGuard(current,plan,journal),confirmedAt:current.checkedAt};}
    await store.save(journal);return current;
  }
  if(!restore&&(recover||journal.pending)){journal.stopped=true;await store.save(journal);throw Error('recovery-restore-only');}
  if(phase==='audit'&&(!clientReady||!retry&&!journal.completed?.includes('identity')||journal.auditStartedAt))throw Error('fresh-client-window-required');
  if(phase==='audit'&&!current.iam.hasRole)throw Error('service-agent-role-required');
  if(!restore&&(current.auth.emailMode!=='OFF'||current.appCheckMode!=='OFF'))throw Error('unexpected-active-observation');
  journal.pending=phase;
  if(phase==='audit'){journal.auditStartedAt=new Date(now()).toISOString();journal.auditEndsAt=new Date(now()+1800000).toISOString();journal.userSteps=0;}
  if(restore)journal.stopped=true;
  await store.save(journal);
  if(phase==='upgrade')await cloud.upgrade();
  if(phase==='identity') {
    // The continuation never repeats the generator or the upgrade. The IAM
    // server validates the exact existing principal when applying this one
    // approved role; a missing principal must fail rather than be recreated.
    if(!plan.predecessor&&!current.identity.exists&&!current.iam.hasRole) {
      const proof=await cloud.createIdentity();
      if(proof?.email!==agent)throw Error('generated-identity-unproven');
      journal.identityProvision=proof;await store.save(journal);
    }
    current=await cloud.snapshot();invariant(current,plan.baseline,{upgraded:true});
    if(current.identity.disabled===true)throw Error('identity-not-ready');
    if(!current.iam.hasRole)await cloud.grantRole(plan.baseline.iam.baseHash);
  }
  if(phase==='audit'||restore) {
    const emailMode=restore?'OFF':'AUDIT',appMode=restore?'OFF':'UNENFORCED';
    if(current.auth.emailMode!==emailMode)await cloud.setEmailMode(emailMode);
    if(current.appCheckMode!==appMode)await cloud.setAppCheckMode(appMode);
  }
  current=await cloud.snapshot();
  if(restore)restoreGuard(current,plan,journal);
  else invariant(current,plan.baseline,{upgraded:current.auth.subtype==='IDENTITY_PLATFORM'});
  const confirmed=phase==='upgrade'?current.auth.subtype==='IDENTITY_PLATFORM':phase==='identity'?current.iam.hasRole&&current.identity.disabled!==true:phase==='audit'?current.auth.emailMode==='AUDIT'&&current.appCheckMode==='UNENFORCED':current.auth.emailMode==='OFF'&&current.appCheckMode==='OFF';
  if(!confirmed)throw Error('mutation-not-confirmed');
  if(restore)journal.modeRestoration={modeOnly:true,...restoreGuard(current,plan,journal),confirmedAt:current.checkedAt};
  journal.pending=null;journal.completed=[...new Set([...(journal.completed??[]),phase])];await store.save(journal);return current;
}
