// DEV-only release evidence. No deploy command or credential is persisted.
import {readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {registrationGuardEnvironmentFile, registrationGuardArchiveHashes, assertRegistrationGuardSource} from './registration_guard_cloud.mjs';
import {readRegistrationRuntimeConfiguration} from '../functions/registration_guard_configuration.js';
import {inspectRegistrationInstallation} from '../functions/registration_guard_installation.js';
import {verifyRevisionDrain} from './feed_revision_drain.mjs';
import {verifyInventoryCi} from './nickname_inventory.mjs';
import {prepareFunctionArtifact} from './function_artifact.mjs';
import {branchPremiumRulesCandidate} from './rules/business_branch_premium_candidate.mjs';
import {nicknameRulesCandidate} from './rules/nickname_candidate.mjs';
import {canonical} from '../functions/feed_block_index.js';

const root = resolve(import.meta.dirname,'..');
const project = 'shoutout-dev-46c81', region = 'europe-west3';
const parent = 'projects/' + project + '/locations/' + region;
const baseline = Object.freeze({
  accountDeletionRequestCreatedDev:'accountdeletionrequestcreateddev-00034-cav',
  resumeAccountDeletionJobsDev:'resumeaccountdeletionjobsdev-00039-cuc',
  cleanupOperationReceipts:'cleanupoperationreceipts-00022-cuj',
});
const hook = 'registrationCreateGuardDev', names = [...Object.keys(baseline),'setNickname'];
const check = (v,reason) => { if (!v) throw Error('nickname-dev-' + reason); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = value => sha(canonical(value));
const read = path => readFileSync(resolve(root,path),'utf8');
const envName = '.env.' + project;
const ciRepo = 'MikeyBeatz/ShoutOut';
const run = (exe,...args) => execFileSync(exe,args,{cwd:root,windowsHide:true,encoding:'utf8',timeout:45000,stdio:['ignore','pipe','pipe']}).trim();
export function checkSource(ci) {
  check(process.versions.node === read('.nvmrc').trim() && /^[1-9]\d{0,19}$/.test(ci) &&
    !process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST &&
    run('git','branch','--show-current') === 'fix/nickname-reconciliation','runtime');
  const source = run('git','rev-parse','HEAD');
  const clean = () => check(run('git','status','--porcelain','--untracked-files=all') === '' &&
    run('git','rev-parse','HEAD') === source,'source');
  clean();
  const proof = JSON.parse(run('gh','run','view',ci,'--repo',ciRepo,'--json','headSha,status,conclusion,jobs,url'));
  const path = run('gh','api','repos/'+ciRepo+'/actions/runs/'+ci,'--jq','.path');
  verifyInventoryCi({...proof,path},source,ci);
  clean();
  return {source,clean};
}
export function candidate() {
  const composed = branchPremiumRulesCandidate(JSON.parse(read('config/dev.json')),read('firestore.rules'));
  return nicknameRulesCandidate(composed,true);
}
const normalizedHash = text => sha(text.replaceAll('\r\n','\n').trim());
const oldRules = 'da788ff70e7c787ed85c037aabee52ec86b4b1d94b383495e7785dcba821348b';
export function guardRules(files, closed) {
  check(files?.length === 1 && normalizedHash(files[0].content) === (closed ? normalizedHash(candidate()) : oldRules),'rules-drift');
}
const req = createRequire(import.meta.url);
export async function cloudReader() {
  const cli = req('firebase-tools/lib/auth.js');
  const token = cli.getGlobalDefaultAccount()?.tokens?.refresh_token;
  check(token,'cli-auth');
  const {access_token} = await cli.getAccessToken(token,['https://www.googleapis.com/auth/cloud-platform']);
  return async function get(url,kind='json') {
    const res = await fetch(url,{headers:{authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(30000)});
    if (kind === 'optional' && res.status === 404) return null;
    check(res.ok, 'http-' + res.status + '-' + new URL(url).hostname.split('.')[0]);
    return kind === 'zip' ? new Uint8Array(await res.arrayBuffer()) : res.json();
  };
}
export function endpoint(f,name) {
  const s = f?.serviceConfig, b = f?.buildConfig;
  check(f?.name === parent+'/functions/'+name && f.state === 'ACTIVE' && b.runtime === 'nodejs22' &&
    b.entryPoint === name && s.allTrafficOnLatestRevision === true && s.availableCpu === '1' &&
    ['256Mi','256MiB'].includes(s.availableMemory) && (s.minInstanceCount ?? 0) === 0 && s.maxInstanceCount === 1 &&
    s.maxInstanceRequestConcurrency === 1 && s.timeoutSeconds === (name === hook ? 7 : name === 'setNickname' ? 15 : 60) &&
    s.service === parent + '/services/' + name.toLowerCase() && !s.secretVolumes?.length,'profile-'+name);
  const event = f.eventTrigger;
  if (name === 'accountDeletionRequestCreatedDev') check(event?.eventType === 'google.cloud.firestore.document.v1.created' &&
    event.eventFilters.some(v=>v.attribute==='document' && v.value==='accountDeletionRequests/{userId}'),'trigger');
  else check(!event,'unexpected-trigger');
  const secrets = s.secretEnvironmentVariables ?? [];
  const secret = name === hook ? 'SHOUTOUT_REGISTRATION_GUARD_KEY' : name === 'cleanupOperationReceipts' ? 'GEOAPIFY_SERVER_KEY' : null;
  check(secret ? secrets.length === 1 && secrets[0].key === secret && secrets[0].secret === secret &&
    [project,'696035472864'].includes(String(secrets[0].projectId)) && /^[1-9]\d*$/.test(secrets[0].version) : !secrets.length,'secret');
  const env = Object.fromEntries(Object.entries(s.environmentVariables).filter(([k])=>k.startsWith('SHOUTOUT_')));
  const settings = {env,secrets,account:s.serviceAccountEmail,ingress:s.ingressSettings,
    event:event && {type:event.eventType,filters:[...event.eventFilters].sort((a,b)=>a.attribute.localeCompare(b.attribute)),
      account:event.serviceAccountEmail,retry:event.retryPolicy ?? 'RETRY_POLICY_DO_NOT_RETRY'}};
  return {name,service:s.service,revision:s.revision,state:f.state,memory:s.availableMemory,max:s.maxInstanceCount,
    min:s.minInstanceCount??0,concurrency:s.maxInstanceRequestConcurrency,timeout:s.timeoutSeconds,settings:hash(settings),env};
}
async function cloudState(get,db,installed) {
  const raw = {}, rows = {}, guards = [];
  await Promise.all([...names,hook].map(async name=>{
    const f = await get('https://cloudfunctions.googleapis.com/v2/'+parent+'/functions/'+name,'optional');
    if (!installed && name === 'setNickname') {check(f===null,'already-installed');return;}
    const r = endpoint(f,name);raw[name]=f;rows[name]=r;
    if (name===hook || name.endsWith('Dev')) {
      const conf = readRegistrationRuntimeConfiguration({...r.env,GCLOUD_PROJECT:project},{maintenance:name!==hook});
      check(conf.enabled && conf.proof.sourceCommit==='6aab1a2ffaf98766d731777161e1e2d49c90d144','registration');
      guards.push(conf);
    }
    if (name===hook) check(r.revision==='registrationcreateguarddev-00001-qot','hook');
    if (!installed && name!==hook) check(baseline[name]===r.revision,'baseline-'+name);
    if (['resumeAccountDeletionJobsDev','cleanupOperationReceipts'].includes(name)) {
      const job = await get('https://cloudscheduler.googleapis.com/v1/'+parent+'/jobs/firebase-schedule-'+name+'-europe-west3');
      check(job.schedule==='* * * * *' && job.state==='ENABLED' && !job.status?.code &&
        Date.now()-Date.parse(job.lastAttemptTime)<140000,'scheduler-'+name);
      r.schedule = hash([job.name,job.schedule,job.timeZone,job.httpTarget?.uri,job.httpTarget?.oidcToken?.serviceAccountEmail]);
    }
    const iam = await get('https://run.googleapis.com/v2/'+r.service+':getIamPolicy');
    r.iam = hash((iam.bindings??[]).map(b=>({...b,members:[...b.members].sort()})).sort((a,b)=>canonical(a).localeCompare(canonical(b))));
  }));
  check(guards.length===3 && guards.every(g=>hash(g)===hash(guards[0])),'binding');
  const guard = await inspectRegistrationInstallation({db,policy:guards[0].policy,proof:guards[0].proof});
  check(guard.ready && guard.mode==='enforce' && !guard.retired,'guard');
  return {raw,rows};
}
function envFile(row) {
  return row ? row.env : {SHOUTOUT_NICKNAME_PHASE:'active',SHOUTOUT_ARCHIVE_RELEASE_PHASE:'active'};
}
const save = (path,bytes) => writeFileSync(path,bytes,{flag:'wx',mode:0o600});
const folder = source => resolve(root,'build/nickname-dev-'+source.slice(0,12));
const entry = name => name==='setNickname'?'nickname_host.js':name==='cleanupOperationReceipts'?'receipt_cleanup_schedule.js':'account_deletion_dev.js';
function prepare(source,raw,rows) {
  const where=folder(source);
  mkdirSync(where);
  const functions = {};
  for(const name of names) {
    const dir = 'nick-'+name.toLowerCase()+'-'+source.slice(0,12);
    check(!existsSync(resolve(root,'build',dir)),'existing-artifact');
    const {target,files}=prepareFunctionArtifact(root,dir,entry(name));
    const environment={...envFile(rows[name])};
    for (const secret of raw[name]?.serviceConfig.secretEnvironmentVariables??[]) {
      environment['FIREBASE_SECRET_REF_'+secret.key]=secret.secret+':'+secret.version;
    }
    save(resolve(target,envName),registrationGuardEnvironmentFile(environment));
    const config=resolve(where,name+'.json');
    save(config,JSON.stringify({functions:{source:target,codebase:'default'}},null,2)+'\n');
    const expected=Object.fromEntries([...files,'package.json','package-lock.json'].map(n=>[n,sha(readFileSync(resolve(target,n)))]));
    functions[name]={target,files:expected,envFileHash:sha(readFileSync(resolve(target,envName))),envHash:hash(environment),configHash:sha(readFileSync(config))};
  }
  const rules=resolve(where,'firestore.rules');
  save(rules,candidate());
  const config=resolve(where,'rules.json');
  save(config,JSON.stringify({firestore:{rules:'firestore.rules'}},null,2)+'\n');
  const before=Object.values(rows).map(({env,...r})=>r).sort((a,b)=>a.name.localeCompare(b.name));
  return {functions,before,rulesHash:sha(readFileSync(rules)),rulesConfig:sha(readFileSync(config))};
}

function localCheck(plan) {
  const dir=folder(plan.source);
  check(sha(readFileSync(resolve(dir,'rules.json')))===plan.rulesConfig &&
    sha(readFileSync(resolve(dir,'firestore.rules')))===plan.rulesHash && plan.rulesHash===sha(candidate()),'candidate');
  for(const name of names) {
    const f=plan.functions[name];
    check(sha(readFileSync(resolve(dir,name+'.json')))===f.configHash && !lstatSync(f.target).isSymbolicLink(),'artifact-config');
    const expected = {...f.files,[envName]:f.envFileHash};
    for(const n of readdirSync(f.target,{withFileTypes:true})) {
      check(!n.isSymbolicLink() && (n.isFile() && Object.hasOwn(expected,n.name) ||
        n.isDirectory() && n.name==='node_modules'),'artifact-extra');
    }
    for (const [file,h] of Object.entries(expected)) check(sha(readFileSync(resolve(f.target,file)))===h,'artifact-changed');
  }
}
async function checkDrain(get,plan,raw,rows) {
  const services=[], revisions={};
  for (const old of plan.before) {
    const r=rows[old.name];
    check(r.settings===old.settings && r.schedule===old.schedule && r.iam===old.iam,'drift-'+old.name);
  }
  check(hash(rows.setNickname.env)===hash(envFile(null)) &&
    rows.setNickname.service===parent+'/services/setnickname','new-env');
  await Promise.all(names.map(async name=>{
    const f=raw[name],s=f.buildConfig.source?.storageSource, group=plan.functions[name];
    check(/^gcf-v2-sources-696035472864-europe-west3(?:-[a-z0-9-]+)?$/.test(s?.bucket) &&
      s.object?.endsWith('.zip') && /^[1-9]\d*$/.test(s.generation),'zip');
    const zip=await get('https://storage.googleapis.com/storage/v1/b/'+encodeURIComponent(s.bucket)+'/o/'+encodeURIComponent(s.object)+'?alt=media&generation='+s.generation,'zip');
    const environment={...rows[name].env};
    for(const secret of f.serviceConfig.secretEnvironmentVariables??[]) environment['FIREBASE_SECRET_REF_'+secret.key]=secret.secret+':'+secret.version;
    check(hash(environment)===group.envHash,'artifact-env');
    assertRegistrationGuardSource(registrationGuardArchiveHashes(zip),group,environment);
    const url='https://run.googleapis.com/v2/'+rows[name].service;
    const service=await get(url), history=await get(url+'/revisions?pageSize=100');
    check(!history.nextPageToken && service.latestReadyRevision?.split('/').at(-1)===rows[name].revision &&
      service.trafficStatuses?.length===1 && service.trafficStatuses[0].percent===100 &&
      service.trafficStatuses[0].revision?.split('/').at(-1)===rows[name].revision && !service.trafficStatuses[0].tag &&
      !service.reconciling,'traffic-'+name);
    services.push(service); revisions[name.toLowerCase()]=history.revisions;
  }));
  verifyRevisionDrain(project,plan.before,Object.values(rows),services,revisions,Object.keys(baseline));
}
async function rulesState(get,closed) {
  const base='https://firebaserules.googleapis.com/v1/projects/'+project+'/';
  const release=await get(base+'releases/cloud.firestore');
  const id=release.rulesetName.split('/').at(-1);
  check(/^[A-Za-z0-9_-]+$/.test(id) && release.rulesetName==='projects/'+project+'/rulesets/'+id,'rules-target');
  guardRules((await get(base+'rulesets/'+id)).source.files,closed);
  return id;
}
export async function inspectBaseline(get,db) {
  check(db.projectId===project,'baseline-project');
  const {rows}=await cloudState(get,db,false);
  await rulesState(get,false);
  for (const row of Object.values(rows)) registrationGuardEnvironmentFile(row.env);
  return Object.keys(rows).sort();
}
export async function releaseEvidence({source,clean,get,db,action,ci,approval,scope}) {
  const dir=folder(source);
  const initial=action==='prepare', installed=!['prepare','check'].includes(action);
  const closed=['adopt','activate','verify','pause'].includes(action);
  const {raw,rows}=await cloudState(get,db,installed);
  const rulesId=await rulesState(get,closed);
  const path=resolve(dir,'plan.json');
  if(initial) {
    check(!approval && !existsSync(dir),'existing-plan');
    const web=await get('https://firebasehosting.googleapis.com/v1beta1/sites/'+project+'/releases?pageSize=1');
    check(web.releases[0].version.name.endsWith('/versions/363865e7968b809b'),'web-baseline');
    const artifacts=prepare(source,raw,rows);
    const now=await db.doc('nicknameAuthorityControl/current').get();
    check(!now.exists,'existing-marker');
    const body={source,projectId:project,ci,rulesId,scope,operationKey:'op1_'+now.readTime.seconds+'_'+sha(source+':nickname-dev').slice(0,32),...artifacts};
    save(path,JSON.stringify(body,null,2)+'\n');
  }
  const plan=JSON.parse(readFileSync(path,'utf8'));
  const commitment=hash(plan);
  check((initial || approval===commitment) && plan.source===source && plan.ci===ci && plan.projectId===project &&
    hash(plan.scope)===hash(scope) && (closed || plan.rulesId===rulesId),'plan');
  clean();localCheck(plan);
  if(installed) await checkDrain(get,plan,raw,rows);
  else for(const old of plan.before) check(old.settings===rows[old.name].settings && old.iam===rows[old.name].iam,'baseline');
  const confirm=async()=>{
    clean();
    check(await rulesState(get,closed)===rulesId,'rules-changed');
    await Promise.all(Object.values(rows).map(async r=>{
      const f=await get('https://cloudfunctions.googleapis.com/v2/'+parent+'/functions/'+r.name);
      const current=endpoint(f,r.name);
      check(current.revision===r.revision && current.settings===r.settings,'revision-'+r.name);
    }));
  };
  return {commitment,operationKey:plan.operationKey,confirm};
}
