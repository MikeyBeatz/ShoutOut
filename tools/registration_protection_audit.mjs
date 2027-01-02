import {checkMetricPage,metricQuery,summarizeCounter,summarizeRiskScores} from './registration_protection_plan.mjs';
import {target,canonical} from './registration_protection_state.mjs';

export function auditStopReason(journal,{tokens,verdicts},now=Date.now()) {
  const start=Date.parse(journal.auditStartedAt),end=Date.parse(journal.auditEndsAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end-start!==1800000||now<start||!Number.isSafeInteger(journal.userSteps)||journal.userSteps<0)throw Error('invalid-audit-window');
  if(now>=end)return 'window-ended';
  if(journal.userSteps>=20)return 'user-step-limit';
  for(const [name,counter] of [['tokens',tokens],['verdicts',verdicts]]) {
    if(!counter||!['no-data','observed'].includes(counter.status)||!/^\d+$/.test(counter.count))throw Error('invalid-audit-counter');
    const carried=journal.plan?.kind==='registration-dev-audit-retry'?journal.plan.evidence.metrics.metrics[name].count:'0';
    if(!/^\d+$/.test(carried))throw Error('invalid-carried-counter');
    if(BigInt(counter.count)+BigInt(carried)>=100n)return 'unexpected-volume';
  }
  return null;
}
export function verifyManagedWebKey(snapshot) {
  const prefix=`projects/${target.number}/keys/`;
  const web=snapshot.auth.keys.filter(k=>k.type==='WEB'&&k.key?.startsWith(prefix));
  const key=snapshot.keys.find(k=>web.some(w=>w.key===k.name)&&k.web?.integrationType==='SCORE');
  if(!key)throw Error('managed-web-key-not-ready');
  return {name:key.name,web:key.web,managedReferenceConfirmed:true};
}

export const appCheckSources=Object.freeze({
  appCheck:Object.freeze(['identitytoolkit.googleapis.com','services/verification_count','Service']),
  firestoreService:Object.freeze(['firestore.googleapis.com','services/verification_count','Service']),
  firestoreResource:Object.freeze(['firestore.googleapis.com','resources/verification_count','Resource']),
  firestoreVerdict:Object.freeze(['firestore.googleapis.com','services/verdict_count','Instance']),
});
export function appCheckFilter(key) {
  if(!Object.hasOwn(appCheckSources,key))throw Error('unknown-metric-source');
  const [service,metric,resource]=appCheckSources[key];
  return `metric.type="firebaseappcheck.googleapis.com/${metric}" AND resource.type="firebaseappcheck.googleapis.com/${resource}" AND resource.labels.service_id="${service}"`;
}

export const passwordFlows = Object.freeze(['signUpPassword', 'signInWithPassword', 'getOobCode']);
export function passwordFlow(labels) {
  return labels?.provider === 'passwordProvider' && labels.client_type === 'web' &&
    passwordFlows.includes(labels.api_name) ? labels.api_name : 'unclassified';
}

export async function collectAuditMetrics(send,{start,end},{nativeReport=false}={}) {
  const result={};
  const sources=nativeReport?Object.keys(appCheckSources):['appCheck'];
  for(const [suffix,key]of [['token_count','tokens'],['verdict_count','verdicts'],['risk_scores','risk'],...sources.map(k=>['appcheck',k])]) {
    const url=new URL(metricQuery(suffix==='appcheck'?'token_count':suffix,{start,end}));
    if(suffix==='appcheck')url.searchParams.set('filter',appCheckFilter(key));
    // Avoid alignment that could fold old activity into our window. Include
    // crossing raw intervals conservatively for STOP and report their overlap.
    url.searchParams.delete('aggregation.alignmentPeriod');
    url.searchParams.delete('aggregation.perSeriesAligner');url.searchParams.delete('aggregation.crossSeriesReducer');
    const seen=new Set();
    let token,rows=[],pages=0,boundaryOverlapPoints=0;
    do {
      if(++pages>10)throw Error('metric-page-bound');
      if(token)url.searchParams.set('pageToken',token);
      const r=await send('GET',url.href);
      if(r.status!==200)throw Error(`metric-http-${r.status}`);
      checkMetricPage(r.body,{paging:true});
      for(const row of r.body.timeSeries??[]) {
        if(!Array.isArray(row?.points)||!row.points.length)throw Error('incomplete-metric-series');
        if(nativeReport) {
          const labels=row.resource?.labels;
          for(const project of [labels?.project_id,labels?.resource_container]) {
            if(project!==undefined&&![target.project,target.number,'projects/'+target.project,'projects/'+target.number].includes(project))throw Error('metric-project-mismatch');
          }
          if(suffix==='appcheck') {
            const [service,metric,resource]=appCheckSources[key];
            if(row.metric?.type!=='firebaseappcheck.googleapis.com/'+metric||
               row.resource?.type!=='firebaseappcheck.googleapis.com/'+resource||
               row.resource?.labels?.service_id!==service)throw Error('metric-source-mismatch');
          } else if(row.metric?.type!=='identitytoolkit.googleapis.com/recaptcha/'+suffix)throw Error('metric-source-mismatch');
        }
        if(row.metricKind!=='DELTA'||row.valueType!==(suffix==='risk_scores'?'DISTRIBUTION':'INT64'))throw Error('metric-kind-drift');
        const points=(row.points??[]).filter(p=>{
          const a=Date.parse(p.interval?.startTime),b=Date.parse(p.interval?.endTime);
          if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)throw Error('invalid-metric-interval');
          if(b<=Date.parse(start)||a>=Date.parse(end))return false;
          if(a<Date.parse(start)||b>Date.parse(end))boundaryOverlapPoints++;
          return true;
        });
        rows.push({...row,points});
      }
      token=r.body.nextPageToken;
      if(token&&seen.has(token))throw Error('metric-pagination-loop');
      if(token)seen.add(token);
    }while(token);
    // Duplicate/overlapping intervals in a series must not inflate counts.
    const groups=new Map();
    for(const row of rows) {
      const id=canonical({metric:row.metric,resource:row.resource});
      const intervals=groups.get(id)??[];
      for(const p of row.points??[]) {
        const a=Date.parse(p.interval.startTime),b=Date.parse(p.interval.endTime);
        if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a||intervals.some(([x,y])=>a<y&&b>x))throw Error('metric-interval-overlap');
        intervals.push([a,b]);
      }
      groups.set(id,intervals);
    }
    result[key]=suffix==='risk_scores'?summarizeRiskScores({timeSeries:rows}):summarizeCounter({timeSeries:rows});
    result[key].boundaryOverlapPoints=boundaryOverlapPoints;
    if (nativeReport && suffix === 'risk_scores') {
      // Classify before combining identical bucket descriptors. Never export
      // account, resource, arbitrary label or provider values from a raw row.
      const groups = Object.groupBy(rows, row => passwordFlow(row.metric?.labels));
      result.risk.byFlow = Object.fromEntries([...passwordFlows, 'unclassified'].map(flow =>
        [flow, summarizeRiskScores({timeSeries: groups[flow] ?? []})]));
    }
    if(suffix!=='risk_scores') {
      const breakdown=new Map();
      for(const row of rows) {
        const keys=suffix==='appcheck'?['result','security']:['provider','api_name','client_type',suffix==='token_count'?'token_state':'verdict_state'];
        const labels=Object.fromEntries(keys.map(k=>[k,/^[a-zA-Z0-9_.-]{1,80}$/.test(row.metric?.labels?.[k]??'')?row.metric.labels[k]:'UNKNOWN']));
        if(suffix==='appcheck')labels.targetApp=(key==='firestoreVerdict'?row.resource?.labels?.app_id:row.metric?.labels?.app_id)===target.app;
        const id=canonical(labels),old=breakdown.get(id)??{labels,count:0n};
        old.count+=BigInt(summarizeCounter({timeSeries:[row]}).count);breakdown.set(id,old);
        if(breakdown.size>100)throw Error('metric-classification-bound');
      }
      result[key].breakdown=[...breakdown.values()].map(x=>({...x,count:x.count.toString()}));
    }
  }
  return result;
}
