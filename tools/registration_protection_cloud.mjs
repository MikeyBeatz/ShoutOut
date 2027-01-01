import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {target,agent,agentRole,member,digest,sanitizeAuth,policyState,addAgentRole,pick,mode} from './registration_protection_state.mjs';
import {fingerprint,validateConfig} from './web_environment.mjs';
import {createRegistrationGuardAuthReader} from './registration_guard_auth_read.mjs';
import {appCheckFilter,appCheckSources} from './registration_protection_audit.mjs';

const endpoints={
  config:`https://identitytoolkit.googleapis.com/admin/v2/projects/${target.project}/config`,
  providers:`https://identitytoolkit.googleapis.com/admin/v2/projects/${target.project}/defaultSupportedIdpConfigs?pageSize=100`,
  quota:`https://serviceusage.googleapis.com/v1beta1/projects/${target.number}/services/identitytoolkit.googleapis.com/consumerQuotaMetrics?view=FULL&pageSize=200`,
  appCheck:`https://firebaseappcheck.googleapis.com/v1/projects/${target.number}/services/identitytoolkit.googleapis.com`,
  key:`https://firebaseappcheck.googleapis.com/v1/projects/${target.number}/apps/${target.app}/recaptchaEnterpriseConfig`,
  keys:`https://recaptchaenterprise.googleapis.com/v1/projects/${target.project}/keys?pageSize=100`,
  billing:`https://cloudbilling.googleapis.com/v1/projects/${target.project}/billingInfo`,
  policy:`https://cloudresourcemanager.googleapis.com/v3/projects/${target.number}:getIamPolicy`,
  identity:`https://iam.googleapis.com/v1/projects/${target.project}/serviceAccounts/${agent}`,
};
export const permissions=Object.freeze(['firebaseauth.configs.get','firebaseauth.configs.create','firebaseauth.configs.update','resourcemanager.projects.getIamPolicy','resourcemanager.projects.setIamPolicy','firebaseappcheck.services.get','firebaseappcheck.services.update','iam.serviceAccounts.get']);

export function registrationCloudResponseBody(text,status) {
  if(!text)return {};
  try{return JSON.parse(text);}catch {
    if(status<200||status>=300)return {};
    throw Error('metadata-invalid-json');
  }
}

export function verifyReleaseGate({root,sourceCommit,ciRun,manifestPath,directory,exec=execFileSync}) {
  const git=args=>exec('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
  if(!/^[a-f0-9]{40}$/.test(sourceCommit??'')||git(['rev-parse','HEAD'])!==sourceCommit||git(['status','--porcelain','--untracked-files=all']))throw Error('clean-exact-source-required');
  if(!/^\d+$/.test(String(ciRun)))throw Error('ci-run-required');
  const ci=JSON.parse(exec(process.env.GH_BIN??'gh',['run','view',String(ciRun),'--repo','MikeyBeatz/ShoutOut','--json','headSha,status,conclusion,jobs,url'],{cwd:root,encoding:'utf8',windowsHide:true}));
  const steps=ci.jobs?.flatMap(j=>j.steps??[])??[];
  if(ci.headSha!==sourceCommit||ci.status!=='completed'||ci.conclusion!=='success'||
     ['Test','Test development tools','Test Firestore Rules and server transactions','Test final account retention cleanup','Build web'].some(name=>!steps.some(s=>s.name===name&&s.conclusion==='success')))throw Error('complete-exact-ci-required');
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
  validateConfig(manifest.config,'dev');
  if(manifest.mode!=='release'||manifest.sourceCommit!==sourceCommit||manifest.dirty!==false||
     manifest.config.firebase?.projectId!==target.project||manifest.config.hostingSite!==target.project||
     manifest.config.registrationProtectionClient!==true||!['compatible','observe'].includes(manifest.config.registrationProtectionPhase)||
     canonicalFiles(manifest.files)!==canonicalFiles(fingerprint(directory)))throw Error('exact-registration-artifact-required');
  return {sourceCommit,artifactDigest:digest(manifest),ciRun:String(ciRun),ciUrl:ci.url};
}
const canonicalFiles=o=>JSON.stringify(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b)));

// Identity Platform refreshes this timestamp even on a mode-only PATCH.
// Only its generated UTC format is metadata. Preserve all other trigger fields.
export function nativeSnapshotConfig(config) {
  const trigger = config.blockingFunctions?.triggers?.beforeCreate;
  if (!trigger || !Object.hasOwn(trigger, 'updateTime')) return {snapshotConfig:config};
  const time = trigger.updateTime;
  const match = typeof time === 'string' &&
    /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(?:\d{3}){1,3})?Z$/.exec(time);
  if (!match || time.startsWith('0000') || !Number.isFinite(Date.parse(time)) ||
      new Date(time).toISOString().slice(0, 19) !== match[1]) throw Error('native-trigger-update-time-invalid');

  const snapshotConfig = structuredClone(config);
  const copy = snapshotConfig.blockingFunctions.triggers.beforeCreate;
  // Reconstruct the old comparison for the closed Jan 1 run only, in memory.
  let legacyTriggerAuth;
  if (time === '2027-01-01T14:40:03.864Z') {
    copy.updateTime = '2026-12-20T11:41:23.158Z';
    legacyTriggerAuth = sanitizeAuth(snapshotConfig);
  }
  delete copy.updateTime;
  return {snapshotConfig, legacyTriggerAuth};
}

// Transport is injected for hermetic tests; the live factory supplies only the
// existing CLI OAuth session. Error bodies may contain secrets: never expose them.
export function createRegistrationCloud({send,operator,authorizeWrite=async()=>{throw Error('write-not-authorized');},clock=()=>Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}) {
  async function read(name,{missing=false}={}) {
    const r=await send('GET',endpoints[name]);
    if(missing&&r.status===404)return null;
    if(r.status!==200)throw Error(`metadata-${name}-http-${r.status}`);
    if(r.body?.nextPageToken)throw Error(`incomplete-${name}`);
    return r.body;
  }
  const policy=async()=>{
    const r=await send('POST',endpoints.policy,{options:{requestedPolicyVersion:3}},'read');
    if(r.status!==200||!r.body.etag)throw Error(`iam-policy-http-${r.status}`);return r.body;
  };
  async function write(method,url,body) { await authorizeWrite();const r=await send(method,url,body,'write');if(r.status<200||r.status>=300)throw Error(`mutation-http-${r.status}`);return r.body; }
  const snapshotFromConfig=async (cfg,{parallelServices=false}={})=>{
    const [providers,quota,appCheck,key,keys,billing,iam,identity]=await Promise.all([
      read('providers'),read('quota'),read('appCheck'),read('key'),read('keys'),read('billing'),policy(),read('identity',{missing:true}),
    ]);
    const services=['identitytoolkit.googleapis.com','recaptchaenterprise.googleapis.com','firebaseappcheck.googleapis.com'];
    const readState=async service=>{
      const r=await send('GET',`https://serviceusage.googleapis.com/v1/projects/${target.number}/services/${service}`);
      if(r.status!==200||r.body.name!==`projects/${target.number}/services/${service}`)throw Error('service-state-unproven');
      return r.body.state;
    };
    const apiStates={};
    if(parallelServices) {
      const states=await Promise.all(services.map(readState));
      services.forEach((service,i)=>{apiStates[service]=states[i];});
    } else {
      for(const service of services)apiStates[service]=await readState(service);
    }
    if(appCheck.name!==`projects/${target.number}/services/identitytoolkit.googleapis.com`||key.name!==`projects/${target.number}/apps/${target.app}/recaptchaEnterpriseConfig`)throw Error('appcheck-target');
    if(identity&&(identity.email!==agent||identity.disabled))throw Error('unexpected-service-identity');
    const result={project:target.project,number:target.number,checkedAt:new Date(clock()).toISOString(),
      auth:sanitizeAuth(cfg),providersHash:digest(providers),quotaHash:digest(quota),
      appCheckMode:mode(appCheck.enforcementMode),appCheckOtherHash:digest({replayProtectionEnforcementMode:mode(appCheck.replayProtectionEnforcementMode)}),appCheckKeyHash:digest(key),apiStates,
      billingEnabled:billing.billingEnabled===true,iam:policyState(iam),
      // Google service agents are Google-owned, not ordinary accounts in this
      // consumer project. A project-scoped 404 does NOT establish absence.
      identity:{exists:identity?true:null,disabled:identity?identity.disabled===true:null,observation:identity?'direct-iam':'not-directly-addressable'},
      keys:(keys.keys??[]).map(k=>({...pick(k,['name','displayName']),web:pick(k.webSettings,['integrationType','allowedDomains','allowAllDomains'])}))};
    return result;
  };
  return {snapshot:async()=>snapshotFromConfig(await read('config')),
    async nativeInventory() {
      // Reuse a single Auth observation for the hook and the protected hashes.
      const {inventory,config}=await createRegistrationGuardAuthReader({send,clock}).readForMutation();
      const {snapshotConfig,legacyTriggerAuth}=nativeSnapshotConfig(config);
      const name=`projects/${target.number}/services/firestore.googleapis.com`;
      const [r,state]=await Promise.all([send('GET','https://firebaseappcheck.googleapis.com/v1/'+name),
        snapshotFromConfig(snapshotConfig,{parallelServices:true})]);
      if(r.status!==200||r.body?.name!==name)throw Error('firestore-appcheck-target');
      const view={state,inventory,firestoreMode:mode(r.body.enforcementMode)};
      if(legacyTriggerAuth)view.legacyTriggerAuth=legacyTriggerAuth;
      return view;
    },
    guardAuthInventory: () => createRegistrationGuardAuthReader({send, clock}).inspect(),
    async inspectPilotAddresses(addresses) {
      if(!Array.isArray(addresses)||addresses.length!==2||addresses.some(e=>typeof e!=='string'||e.length>=256||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))||addresses[0].toLowerCase()===addresses[1].toLowerCase())throw Error('two-private-addresses-required');
      const result=[];
      for(let i=0;i<addresses.length;i++) {
        const url=`https://identitytoolkit.googleapis.com/v1/projects/${target.project}/accounts:lookup?fields=users(localId)`;
        const r=await send('POST',url,{email:[addresses[i]]},'read');
        if(r.status!==200||r.body.error||r.body.users&&(!Array.isArray(r.body.users)||r.body.users.length>1))throw Error('pilot-address-lookup-unproven');
        result.push({kind:i===0?'personal':'business',present:!!r.body.users?.length});
      }
      return result;
    },
    upgrade:()=>write('POST',`https://identitytoolkit.googleapis.com/v2/projects/${target.project}/identityPlatform:initializeAuth`),
    async createIdentity() {
      const op=await write('POST',`https://serviceusage.googleapis.com/v1beta1/projects/${target.number}/services/identitytoolkit.googleapis.com:generateServiceIdentity`);
      // Unknown/incomplete LRO is not retried. Reconcile through service-account
      // GET on the next explicit call; never follow an arbitrary returned URL.
      let completed=op;
      if(!op.done&& !/^operations\/[a-zA-Z0-9._-]+$/.test(op.name??''))throw Error('invalid-identity-operation');
      for(let attempt=0;!completed.done&&attempt<15;attempt++) {
        await pause(2000);
        const r=await send('GET',`https://serviceusage.googleapis.com/v1beta1/${op.name}`);
        if(r.status!==200)throw Error('identity-operation-read-failed');completed=r.body;
      }
      if(!completed.done)throw Error('identity-operation-pending-reconcile');
      if(completed.error)throw Error('identity-operation-failed');
      if(completed.response?.email!==agent)throw Error('generated-identity-unproven');
      return {email:agent,...pick(completed.response,['uniqueId'])};
    },
    async grantRole(baseHash) {
      const before=await policy();
      const next=addAgentRole(before,baseHash);
      if(policyState(before).hasRole)return;
      await write('POST',`https://cloudresourcemanager.googleapis.com/v3/projects/${target.number}:setIamPolicy`,{policy:next});
    },
    setEmailMode:state=>{
      if(!['OFF','AUDIT'].includes(state))throw Error('enforcement-not-authorized');
      return write('PATCH',`${endpoints.config}?updateMask=recaptchaConfig.emailPasswordEnforcementState`,{recaptchaConfig:{emailPasswordEnforcementState:state}});
    },
    setAppCheckMode:state=>{
      if(!['OFF','UNENFORCED'].includes(state))throw Error('enforcement-not-authorized');
      return write('PATCH',`${endpoints.appCheck}?updateMask=enforcementMode`,{name:`projects/${target.number}/services/identitytoolkit.googleapis.com`,enforcementMode:state});
    },
    async verifyMetricDescriptors() {
      const out=[];
      for(const [suffix,type]of [['token_count','INT64'],['verdict_count','INT64'],['risk_scores','DISTRIBUTION']]) {
        const metric=`identitytoolkit.googleapis.com/recaptcha/${suffix}`;
        const r=await send('GET',`https://monitoring.googleapis.com/v3/projects/${target.project}/metricDescriptors/${metric}`);
        if(r.status!==200||r.body.type!==metric||r.body.metricKind!=='DELTA'||r.body.valueType!==type)throw Error(`unsupported-metric-${suffix}-http-${r.status}-kind-${r.body.metricKind??'absent'}-type-${r.body.valueType??'absent'}`);
        out.push({...pick(r.body,['type','metricKind','valueType','metadata']),labels:(r.body.labels??[]).map(l=>pick(l,['key','valueType']))});
      }
      return out;
    },
    async appCheckDescriptors() {
      const q=new URLSearchParams({filter:'metric.type = starts_with("firebaseappcheck.googleapis.com/")',pageSize:'100'});
      const r=await send('GET',`https://monitoring.googleapis.com/v3/projects/${target.project}/metricDescriptors?${q}`);
      if(r.status!==200||r.body.nextPageToken||r.body.unreachable?.length||r.body.executionErrors?.length)throw Error('appcheck-descriptors-unproven');
      const descriptors=(r.body.metricDescriptors??[]).map(m=>({...pick(m,['type','metricKind','valueType','monitoredResourceTypes']),labels:(m.labels??[]).map(l=>pick(l,['key','valueType']))}));
      const resources=[];
      for(const type of new Set(descriptors.flatMap(m=>m.monitoredResourceTypes??[]))) {
        if(!/^(?:firebaseappcheck\.googleapis\.com\/)?[a-zA-Z0-9_]+$/.test(type))throw Error('resource-type-rejected');
        const resource=await send('GET',`https://monitoring.googleapis.com/v3/projects/${target.project}/monitoredResourceDescriptors/${type}`);
        if(resource.status!==200)throw Error('resource-descriptor-unproven');
        resources.push({type:resource.body.type,labels:(resource.body.labels??[]).map(l=>pick(l,['key','valueType']))});
      }
      const auth=descriptors.find(m=>m.type==='firebaseappcheck.googleapis.com/services/verification_count');
      if(auth?.metricKind!=='DELTA'||auth.valueType!=='INT64'||
        !auth.monitoredResourceTypes?.includes('firebaseappcheck.googleapis.com/Service')||
        !resources.some(r=>r.type==='firebaseappcheck.googleapis.com/Service'&&r.labels.some(l=>l.key==='service_id')))throw Error('auth-appcheck-metric-unproven');
      return {descriptors,resources};
    },
    readMetrics:async(method,url)=>{
      if(method!=='GET')throw Error('metric-method-rejected');
      const u=new URL(url);
      if(u.origin!=='https://monitoring.googleapis.com'||u.pathname!==`/v3/projects/${target.project}/timeSeries`)throw Error('metric-url-rejected');
      const filter=u.searchParams.get('filter')??'';
      const native=/^metric.type="identitytoolkit.googleapis.com\/recaptcha\/(token_count|verdict_count|risk_scores)"$/.test(filter);
      if(u.searchParams.getAll('filter').length!==1)throw Error('metric-filter-rejected');
      const appCheck=Object.keys(appCheckSources).some(key=>filter===appCheckFilter(key));
      if(!native&&!appCheck)throw Error('metric-filter-rejected');
      return send('GET',url);
    },
    async verifyOperator() {
      const p=await policy();
      if(!p.bindings?.some(b=>b.role==='roles/owner'&&!b.condition&&b.members?.includes(`user:${operator}`)))throw Error('existing-owner-authority-unproven');
      return digest(operator);
    },
  };
}

// Keep the OAuth bearer and the general transport private. Native windows
// need one additional GET to the current DEV live channel, never a site list.
export const nativeHostingUrl = 'https://firebasehosting.googleapis.com/v1beta1/sites/' +
  target.project + '/channels/live?fields=name,release(type,version(name,status))';
async function firebasePrincipal(bindNativeOperator) {
  const cli=createRequire(new URL('./package.json',import.meta.url)),sdk=createRequire(new URL('../functions/package.json',import.meta.url));
  const login=cli('firebase-tools/lib/auth.js'),account=login.getGlobalDefaultAccount();
  if(!account?.tokens?.refresh_token)throw Error('existing-cli-login-required');
  const native=typeof bindNativeOperator==='function';
  const refresh=account.tokens.refresh_token;
  const expected=account.user?.email;
  if(native) {
    if(typeof expected!=='string'||!expected)throw Error('existing-cli-login-required');
    login.setActiveAccount({}, account);
  }
  const token=async()=>{
    const active=login.getGlobalDefaultAccount();
    if(native&&(active?.user?.email!==expected||active.tokens?.refresh_token!==refresh))throw Error('native-account-changed');
    return (await login.getAccessToken(refresh,['https://www.googleapis.com/auth/cloud-platform','email','openid'])).access_token;
  };
  const auth=new (sdk('google-auth-library').OAuth2Client)();
  async function identify(bearer) {
    const info=await auth.getTokenInfo(bearer);
    if(!info.email||![true,'true'].includes(info.email_verified)||!info.scopes?.includes('https://www.googleapis.com/auth/cloud-platform'))throw Error('verified-operator-required');
    return info.email;
  }
  const {email,bearer}=native ? await bindNativeOperator({token,identify,refresh}) :
    {email:await identify(await token()),bearer:token};
  if(native && email!==expected)throw Error('native-account-changed');
  return {email,bearer};
}

async function openCliTransport({apply, bindNativeOperator, shell=false}) {
  const native=typeof bindNativeOperator==='function';
  if(process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST||process.env.GOOGLE_APPLICATION_CREDENTIALS||process.env.FIREBASE_SERVICE_ACCOUNT_PATH||
    native&&(process.env.FIREBASE_STORAGE_EMULATOR_HOST||process.env.STORAGE_EMULATOR_HOST))throw Error('existing-cli-login-only');
  const {email,bearer}=shell ? await (await import('./registration_native_session.mjs')).cloudShellOperator() :
    await firebasePrincipal(bindNativeOperator);
  const ownedOperations=new Set();
  const send=async(method,url,body,kind='read',prepared)=>{
    const u=new URL(url);
    const hosts=['identitytoolkit.googleapis.com','serviceusage.googleapis.com','firebaseappcheck.googleapis.com','recaptchaenterprise.googleapis.com','cloudbilling.googleapis.com','cloudresourcemanager.googleapis.com','iam.googleapis.com','monitoring.googleapis.com'];
    const belongs=u.pathname.includes(`/projects/${target.project}/`)||u.pathname.includes(`/projects/${target.number}/`)||u.pathname.startsWith(`/v3/projects/${target.number}:`);
    const billing=u.href===endpoints.billing;
    const ownOperation=method==='GET'&&u.hostname==='serviceusage.googleapis.com'&&ownedOperations.has(u.pathname.slice('/v1beta1/'.length))&&u.pathname.startsWith('/v1beta1/operations/');
    const hosting=native&&method==='GET'&&kind==='read'&&body===undefined&&url===nativeHostingUrl;
    if(!hosting&&(u.protocol!=='https:'||u.username||u.password||u.hash||!hosts.includes(u.hostname)||(!belongs&&!billing&&!ownOperation)))throw Error('cloud-target-rejected');
    if(kind==='write'&&!apply)throw Error('read-only-session');
    if(native&&kind==='write'&&(method!=='PATCH'||!prepared))throw Error('native-patch-not-prepared');
    const pilotLookup=method==='POST'&&url===`https://identitytoolkit.googleapis.com/v1/projects/${target.project}/accounts:lookup?fields=users(localId)`;
    if(kind==='read'&&!(method==='GET'||(method==='POST'&&url===endpoints.policy)||pilotLookup))throw Error('read-method-rejected');
    // A prepared native PATCH must reach fetch synchronously after its final
    // journal, STOP and deadline check. No token lookup on that path.
    const credential=prepared??await bearer();
    const headers={Authorization:`Bearer ${credential}`,...(body===undefined?{}:{'content-type':'application/json'})};
    // gcloud's selected project does not set the quota project for raw REST.
    // Shell sessions can only restore OFF. Pin DEV before the first dispatch.
    if(shell&&(kind==='read'||(native&&kind==='write'&&method==='PATCH'&&prepared))){
      headers['x-goog-user-project']=target.project;
    }
    const response=await fetch(url,{method,redirect:'error',headers,...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
    const at=Date.parse(response.headers.get('date')??'');
    if(!Number.isFinite(at)||Math.abs(Date.now()-at)>60000)throw Error('server-clock-unproven');
    const text=await response.text();
    if(!text&&response.ok&&u.hostname==='monitoring.googleapis.com')throw Error('empty-monitoring-response');
    const value=registrationCloudResponseBody(text,response.status);
    if(kind==='write'&&response.ok&&url===`https://serviceusage.googleapis.com/v1beta1/projects/${target.number}/services/identitytoolkit.googleapis.com:generateServiceIdentity`&&/^operations\/[a-zA-Z0-9._-]+$/.test(value.name??''))ownedOperations.add(value.name);
    return {status:response.status,body:value};
  };
  const prepareWrite=async(method,url,body,kind)=>{
    if(!native||method!=='PATCH'||kind!=='write')throw Error('native-patch-required');
    const prepared=await bearer();
    return {operator:email,dispatch:()=>send(method,url,body,kind,prepared)};
  };
  return {send, email, prepareWrite, bearer};
}

export async function openNativeSession({authorizeChange, recoveryOnly = true, confirmIntent, confirmVersion, recovery} = {}) {
  if (typeof authorizeChange !== 'function' || typeof recoveryOnly !== 'boolean' ||
      ((confirmIntent !== undefined || confirmVersion !== undefined) &&
       (typeof confirmIntent !== 'function' || typeof confirmVersion !== 'function')) ||
      (recovery?.shell && !recoveryOnly)) throw Error('native-authorization-required');
  const {createNativeCloud, bindNativeOperator} = await import('./registration_native_cloud.mjs');
  const options = {authorizeChange, recoveryOnly, confirmIntent, confirmVersion};
  const credentials = await openCliTransport({apply: !recovery || (!recovery.rehearsal &&
    ['start','restore'].includes(recovery.mode)), bindNativeOperator, shell:recovery?.shell === true})
    .catch(() => { throw Error('native-cli-session-unavailable'); });
  if (recovery) {
    const {bindRecoverySession} = await import('./registration_native_session.mjs');
    return bindRecoverySession({credentials, createCloud:createNativeCloud, options, recovery});
  }
  const {send,email,prepareWrite}=credentials;
  return createNativeCloud({send, operator:email, prepareWrite, ...options});
}

export async function openRegistrationCloud({apply=false,gate,root}) {
  const {send,email}=await openCliTransport({apply});
  const cloud=createRegistrationCloud({send,operator:email,authorizeWrite:async()=>{
    if(!apply)throw Error('read-only-session');
    const verified=verifyReleaseGate({...gate,root});
    if(verified.sourceCommit!==gate.sourceCommit||verified.artifactDigest!==gate.artifactDigest)throw Error('gate-drift');
    await cloud.verifyOperator();
  }});
  const operator=await cloud.verifyOperator();
  return {cloud,operator};
}
