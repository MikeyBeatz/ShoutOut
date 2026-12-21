import {readFileSync,writeFileSync,mkdirSync,realpathSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {openRegistrationCloud,verifyReleaseGate} from './registration_protection_cloud.mjs';
import {makeTransitionPlan,makeAuditRetryPlan,retryEvidence,validateTransitionPlan,transitionStep,digest,invariant} from './registration_protection_state.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {collectAuditMetrics,auditStopReason,verifyManagedWebKey} from './registration_protection_audit.mjs';
import {reserveRetryClaim,checkRetryClaim,retryClaimName} from './registration_protection_retry_claim.mjs';
import {checkReportWindow,nativeAuditPlan,nativeAuditReport} from './registration_native_audit.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sessionRoot=resolve(root,'build/registration-protection-dev');
const json=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
function artifactPath(path) {
  const found=realpathSync(resolve(root,path));
  if(!found.startsWith(realpathSync(resolve(root,'build'))+sep))throw Error('artifact-outside-build');return found;
}
function options(args) {
  const out={};for(const arg of args){const m=/^--([a-z-]+)(?:=(.+))?$/.exec(arg);if(!m||Object.hasOwn(out,m[1]))throw Error('invalid-option');out[m[1]]=m[2]??true;}
  for(const key of Object.keys(out))if(!['session','source','ci','manifest','directory','apply','recover','client-ready','step','prior','restored','fixtures','metrics','addresses-controlled'].includes(key))throw Error('unknown-option');
  return out;
}
function ownFile(name) {if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}\.json$/.test(name??''))throw Error('session-name-required');return resolve(sessionRoot,name);}
function sharedClaimRoot() {
  const common=execFileSync('git',['rev-parse','--git-common-dir'],{cwd:root,encoding:'utf8',windowsHide:true}).trim();
  return resolve(root,common,'..','build','registration-protection-control');
}

export function readPilotAddresses(path=resolve(sessionRoot,'pilot-addresses.txt')) {
  const rows=readFileSync(path,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')).map(x=>{
    const i=x.indexOf('=');if(i<1)throw Error('invalid-private-input');return [x.slice(0,i).trim(),x.slice(i+1).trim().toLowerCase()];
  });
  const input=Object.fromEntries(rows);
  if(rows.length!==2||Object.keys(input).length!==2||!input.personalEmail||!input.businessEmail)throw Error('two-private-addresses-required');
  return input;
}
async function retryGuard(journal,path,{consume=false,cloud,recover=false}={}) {
  if(journal.plan.kind!=='registration-dev-audit-retry')return;
  const f=journal.retryFiles;
  if(!f||digest(json(ownFile(f.prior)))!==journal.plan.evidence.checkpointDigest||
     digest(json(ownFile(f.restored)))!==journal.plan.evidence.prior.manualRestore.postStateDigest||
     digest(json(ownFile(f.fixtures)))!==journal.plan.evidence.manifest.digest||
     digest(json(ownFile(f.metrics)))!==digest(journal.plan.evidence.metrics)||
     digest(readPilotAddresses())!==journal.plan.addresses.digest)throw Error('retry-input-drift');
  if(consume) {
    const v=readPilotAddresses(),accounts=await cloud.inspectPilotAddresses([v.personalEmail,v.businessEmail]);
    if(accounts.some(a=>a.present))throw Error('pilot-address-already-used');
  }
  await checkRetryClaim({root:sharedClaimRoot(),child:path,plan:journal.plan,consume,recover});
}

export async function main(args) {
  // Deliberately outside the transition/journal path. No --apply, recovery,
  // account lookup or reuse of the historical approval for these commands.
  if(args[0]==='native-plan'||args[0]==='native-report') {
    const [action,start,end]=args;
    if(args.length!==(action==='native-plan'?1:3))throw Error('invalid-native-arguments');
    if(action==='native-report')checkReportWindow({start,end});
    const {cloud}=await openRegistrationCloud({root});
    const result=action==='native-plan'?await nativeAuditPlan(cloud):await nativeAuditReport(cloud.readMetrics,{start,end});
    console.log(JSON.stringify(result));return;
  }
  const [command,...rest]=args,o=options(rest);
  if(!['inventory','plan','retry-plan','status','upgrade','identity','audit','restore','record-step'].includes(command))throw Error('invalid-command');
  mkdirSync(sessionRoot,{recursive:true});
  if(command==='inventory') {
    if(o.apply)throw Error('inventory-is-read-only');
    const {cloud,operator}=await openRegistrationCloud({root});
    const snapshot=await cloud.snapshot(),descriptors=await cloud.verifyMetricDescriptors(),appCheckDescriptors=await cloud.appCheckDescriptors();
    const path=ownFile(o.session??'inventory.json');
    writeFileSync(path,JSON.stringify({operator,snapshot,descriptors,appCheckDescriptors},null,2)+'\n',{mode:0o600});
    console.log(JSON.stringify({readOnly:true,project:snapshot.project,subtype:snapshot.auth.subtype,path}));return;
  }
  const path=ownFile(o.session),store=openRegistrationJournal(path,{allowedRoot:sessionRoot,recover:o.recover===true});
  let audit=false;
  try {
    let journal=store.load();
    if(command==='plan'||command==='retry-plan') {
      if(o.apply||journal)throw Error('new-plan-only');
      const request={root,sourceCommit:o.source,ciRun:o.ci,manifestPath:artifactPath(o.manifest),directory:artifactPath(o.directory)};
      const release=verifyReleaseGate(request);
      const {cloud,operator}=await openRegistrationCloud({root});
      const baseline=await cloud.snapshot();await cloud.verifyMetricDescriptors();await cloud.appCheckDescriptors();
      if(command==='retry-plan') {
        if(o['addresses-controlled']!==true||o.session===retryClaimName)throw Error('controlled-addresses-required');
        const prior=openRegistrationJournal(ownFile(o.prior),{allowedRoot:sessionRoot});
        try {
          const previous=prior.load();if(!previous)throw Error('prior-session-required');
          const evidence=retryEvidence(previous,json(ownFile(o.restored)),json(ownFile(o.fixtures)),json(ownFile(o.metrics)));
          const inputs=readPilotAddresses(),accounts=await cloud.inspectPilotAddresses([inputs.personalEmail,inputs.businessEmail]);
          if(accounts.some(a=>a.present))throw Error('pilot-address-already-used');
          verifyManagedWebKey(baseline);
          const plan=makeAuditRetryPlan(baseline,{...release,operator,evidence,addresses:{digest:digest(inputs),controlled:true,accounts}});
          await reserveRetryClaim({root:sharedClaimRoot(),child:path,plan,saveChild:()=>store.save({version:1,plan,planDigest:plan.digest,sourceCommit:plan.sourceCommit,ciRun:release.ciRun,
            manifestPath:request.manifestPath,directory:request.directory,completed:[],pending:null,stopped:false,
            retryFiles:{prior:o.prior,restored:o.restored,fixtures:o.fixtures,metrics:o.metrics}})});
          console.log(JSON.stringify({planDigest:plan.digest,project:plan.target.project,source:plan.sourceCommit,cloudWrites:0,localReservation:true}));return;
        } finally {prior.close();}
      }
      let priorJournal;
      if(o.prior) {
        const prior=openRegistrationJournal(ownFile(o.prior),{allowedRoot:sessionRoot});
        try{priorJournal=prior.load();if(!priorJournal)throw Error('prior-session-required');}finally{prior.close();}
      }
      const plan=makeTransitionPlan(baseline,{...release,operator,priorJournal});
      await store.save({version:1,plan,planDigest:plan.digest,sourceCommit:plan.sourceCommit,ciRun:release.ciRun,
        manifestPath:request.manifestPath,directory:request.directory,completed:plan.predecessor?['upgrade']:[],pending:null,stopped:false});
      console.log(JSON.stringify({planDigest:plan.digest,project:plan.target.project,source:plan.sourceCommit,readOnly:true}));return;
    }
    if(!journal?.plan)throw Error('existing-session-required');
    if(command==='record-step') {
      if(!/^([1-9]|1\d|20)$/.test(String(o.step))||!journal.auditStartedAt||journal.stopped||Date.now()>=Date.parse(journal.auditEndsAt))throw Error('invalid-user-step');
      journal.steps=[...new Set([...(journal.steps??[]),Number(o.step)])];journal.userSteps=journal.steps.length;
      await store.save(journal);console.log(JSON.stringify({userSteps:journal.userSteps}));return;
    }
    if(command==='status') {
      if(o.apply)throw Error('status-is-read-only');
      const {cloud}=await openRegistrationCloud({root});const snapshot=await cloud.snapshot();
      console.log(JSON.stringify({subtype:snapshot.auth.subtype,emailMode:snapshot.auth.emailMode,appCheckMode:snapshot.appCheckMode,
        identity:snapshot.identity,iam:snapshot.iam,completed:journal.completed,pending:journal.pending,stopped:journal.stopped}));return;
    }
    if(o.apply!==true)throw Error('explicit-apply-required');
    const release=verifyReleaseGate({root,sourceCommit:journal.sourceCommit,ciRun:journal.ciRun,manifestPath:artifactPath(journal.manifestPath),directory:artifactPath(journal.directory)});
    const {cloud,operator}=await openRegistrationCloud({apply:true,root,gate:{...release,manifestPath:journal.manifestPath,directory:journal.directory}});
    const gate={...release,operator};
    if(command==='audit') {
      if(o['client-ready']!==true)throw Error('client-ready-required');
      if(journal.stopped||journal.auditStartedAt||journal.pending||o.recover)throw Error('existing-audit-restore-only');
      await cloud.verifyMetricDescriptors();
      await cloud.appCheckDescriptors();
      if(journal.plan.kind==='registration-dev-audit-retry') {
        validateTransitionPlan(journal.plan,{...gate});
        await retryGuard(journal,path,{consume:true,cloud,recover:o.recover===true});
        journal.retryClaimConsumedAt=new Date().toISOString();
      }
      journal.auditOwnerPid=process.pid;await store.save(journal);
    }
    let snapshot;
    try {
      snapshot=await transitionStep({plan:journal.plan,journal,store,cloud,gate,phase:command,recover:o.recover===true,clientReady:o['client-ready']===true});
    } catch (error) {
      // A failure between the two audit PATCH requests still needs OFF. The
      // original error remains a failed pilot, even when restoration succeeds.
      if(command==='audit'&&journal.auditStartedAt) {
        try {
          await transitionStep({plan:journal.plan,journal,store,cloud,gate,phase:'restore'});
          error.restored=true;
        } catch {error.manualCheckRequired=true;}
      }else if(command==='audit'&&journal.plan.kind==='registration-dev-audit-retry') {
        journal.stopped=true;journal.failedPhase='audit';journal.stopReason='retry-start-failed';await store.save(journal);
      }
      throw error;
    }
    console.log(JSON.stringify({phase:command,subtype:snapshot.auth.subtype,emailMode:snapshot.auth.emailMode,appCheckMode:snapshot.appCheckMode}));
    audit=command==='audit';
  } finally {store.close();}
  if(audit)await monitor(path);
}

async function monitor(path) {
  let requestedStop=false;
  const stop=()=>{requestedStop=true;};process.on('SIGINT',stop);process.on('SIGTERM',stop);
  try {
    for(;;) {
      const store=openRegistrationJournal(path,{allowedRoot:sessionRoot});let delay=60000;
      try {
        const journal=store.load();
        if(journal.auditOwnerPid!==process.pid||!journal.auditStartedAt||journal.pending||journal.stopped)throw Error('audit-owner-lost-restore-required');
        const release=verifyReleaseGate({root,sourceCommit:journal.sourceCommit,ciRun:journal.ciRun,manifestPath:journal.manifestPath,directory:journal.directory});
        const {cloud,operator}=await openRegistrationCloud({apply:true,root,gate:{...release,manifestPath:journal.manifestPath,directory:journal.directory}});
        let reason=requestedStop?'operator-stop':null;
        try {
          const now=Date.now();
          if(now>=Date.parse(journal.auditEndsAt)||journal.userSteps>=20)reason=now>=Date.parse(journal.auditEndsAt)?'window-ended':'user-step-limit';
          if(!reason) {
            await retryGuard(journal,path);
            if(journal.lastPollAt&&now-Date.parse(journal.lastPollAt)<60000)throw Error('poll-too-frequent');
            journal.lastPollAt=new Date(now).toISOString();await store.save(journal);
            const snapshot=await cloud.snapshot();invariant(snapshot,journal.plan.baseline,{upgraded:true});
            if(!snapshot.iam.hasRole)throw Error('service-agent-role-required');
            let key=null;try{key=verifyManagedWebKey(snapshot);}catch(e){if(now-Date.parse(journal.auditStartedAt)>300000)throw e;}
            const metrics=await collectAuditMetrics(cloud.readMetrics,{start:journal.auditStartedAt,end:new Date(now).toISOString()});
            journal.lastMetrics=metrics;journal.managedKey=key;await store.save(journal);
            reason=auditStopReason(journal,metrics,now);
            console.log(JSON.stringify({observing:true,tokens:metrics.tokens,verdicts:metrics.verdicts,managedKeyReady:!!key}));
          }
        } catch {reason='monitor-failed';}
        if(reason) {
          journal.stopReason=reason;await store.save(journal);
          await transitionStep({plan:journal.plan,journal,store,cloud,gate:{...release,operator},phase:'restore'});
          console.log(JSON.stringify({restored:true,reason,acceptance:'REQUIRES_SEPARATE_EVIDENCE_REVIEW'}));return;
        }
        delay=Math.min(60000,Math.max(1,Date.parse(journal.auditEndsAt)-Date.now()));
      } finally {store.close();}
      // Short waits allow Ctrl+C/STOP to restore promptly, without more polls.
      const until=Date.now()+delay;while(!requestedStop&&Date.now()<until)await new Promise(r=>setTimeout(r,Math.min(1000,until-Date.now())));
    }
  } finally {process.off('SIGINT',stop);process.off('SIGTERM',stop);}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(e=>{
  const error=/^[a-z0-9:-]+$/i.test(e.message??'')?e.message:'registration-operation-failed';
  const mutation=['upgrade','identity','audit','restore'].includes(process.argv[2]);
  console.error(JSON.stringify({error,success:false,...(mutation?{manualCheckRequired:e.restored!==true,restored:e.restored===true}:{})}));process.exitCode=1;
});
