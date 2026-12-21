import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createRegistrationPlan,verifyRegistrationPlan,metricQuery,summarizeCounter,summarizeRiskScores,estimateMonthlyUsd} from './registration_protection_plan.mjs';
const evidence = JSON.parse(readFileSync(new URL('../docs/operations/REGISTRATION_SECURITY_DEV_2026-12-14.json',import.meta.url)));
const now = new Date(evidence.checkedAt), sourceCommit = 'a'.repeat(40);
const clone = () => structuredClone(evidence);
const row = (e,label) => e.requests.find(x=>x.label===label).data;

test('proposal is exact-target, off, non-executable and has no blocking threshold', () => {
  const p = createRegistrationPlan(evidence,{sourceCommit,now});
  assert.equal(p.authorization,false); assert.equal(p.clientFlag.default,false);
  assert.equal(p.execution,'NO_CLOUD_EXECUTOR');
  assert.deepEqual(p.stages.map(x=>x.id),['upgrade','service-identity','observe-auth','observe-appcheck']);
  assert.equal(p.stages[2].threshold,null);
  assert.equal(verifyRegistrationPlan(p,evidence,sourceCommit,now).authorizesLiveChanges,false);
});
for (const [name,mutate] of [
  ['wrong project',e=>e.project='shoutout-production-a1b34'],
  ['wrong project number',e=>e.projectNumber='1'],
  ['failed observation',e=>e.requests[0].status=403],
  ['incomplete pagination',e=>row(e,'authProviders').complete=false],
  ['missing evidence',e=>e.requests.pop() && e.requests.shift()],
  ['duplicate evidence',e=>e.requests.push(e.requests[0])],
  ['already upgraded',e=>row(e,'authConfig').subtype='IDENTITY_PLATFORM'],
  ['captcha exists',e=>row(e,'authConfig').recaptcha={emailPasswordEnforcementState:'AUDIT'}],
  ['email privacy off',e=>row(e,'authConfig').emailPrivacy.enableImprovedEmailPrivacy=false],
  ['API disabled',e=>row(e,'api:identitytoolkit.googleapis.com').state='DISABLED'],
  ['billing not ready',e=>row(e,'billing').billingEnabled=false],
  ['auth App Check already active',e=>row(e,'appCheckAuthService').enforcementMode='ENFORCED'],
]) test(`reject ${name}`, () => { const e=clone(); mutate(e); assert.throws(()=>createRegistrationPlan(e,{sourceCommit,now})); });

test('stale/future inventory and source changes require replan',()=>{
  assert.throws(()=>createRegistrationPlan(evidence,{sourceCommit,now:new Date(+now+3600001)}));
  assert.throws(()=>createRegistrationPlan(evidence,{sourceCommit,now:new Date(+now-1)}));
  const p=createRegistrationPlan(evidence,{sourceCommit,now});
  assert.throws(()=>verifyRegistrationPlan(p,evidence,'b'.repeat(40),now));
});
test('drift in preserved quota/provider/key/domain/password state cannot pass',()=>{
  const p=createRegistrationPlan(evidence,{sourceCommit,now});
  for(const label of ['authConfig','authProviders','authQuotaMetrics','recaptchaKeys','appCheckEnterprise']) {
    const e=clone(); row(e,label).changed=true;
    assert.throws(()=>verifyRegistrationPlan(p,e,sourceCommit,now));
  }
  p.stages[2].emailPasswordEnforcementState='ENFORCE';
  assert.throws(()=>verifyRegistrationPlan(p,evidence,sourceCommit,now));
});
test('metric requests are bounded and distributions are never summed as counts',()=>{
  const interval={start:'2026-12-07T00:00:00Z',end:'2026-12-14T00:00:00Z'};
  assert.match(metricQuery('token_count',interval),/REDUCE_SUM/);
  assert.doesNotMatch(metricQuery('risk_scores',interval),/REDUCE_SUM|ALIGN_SUM/);
  assert.throws(()=>metricQuery('user_email',interval));
  assert.throws(()=>metricQuery('token_count',{...interval,end:'2026-12-15T00:00:00Z'}));
  for(const summarize of [summarizeCounter,summarizeRiskScores]) {
    for(const partial of [{executionErrors:[{code:14}]},{unreachable:['region']},{nextPageToken:0}])
      assert.throws(()=>summarize(partial),/incomplete-metric-response/);
  }
  assert.deepEqual(summarizeCounter({}),{status:'no-data',count:'0',points:0});
  assert.equal(summarizeCounter({timeSeries:[{points:[{value:{int64Value:'9007199254740993'}}]}]}).count,'9007199254740993');
  assert.throws(()=>summarizeCounter({nextPageToken:'next'}));
  assert.throws(()=>summarizeCounter({timeSeries:[{points:[{value:{distributionValue:{}}}]}]}));
});
test('cost estimate requires explicit shared allowance and grants no budget',()=>{
  assert.throws(()=>estimateMonthlyUsd({monthlyActiveUsers:100,projectAssessments:100}));
  const free=estimateMonthlyUsd({monthlyActiveUsers:50000,projectAssessments:100,sharedFreeAssessmentsRemaining:100});
  assert.equal(free.totalUpperBoundMicroUsd,'0');
  const paid=estimateMonthlyUsd({monthlyActiveUsers:100000,projectAssessments:100,sharedFreeAssessmentsRemaining:0});
  assert.equal(paid.identityPlatformMicroUsd,'275000000');
  assert.equal(paid.recaptchaUpperBoundMicroUsd,'8100000');
  assert.equal(paid.spendingAuthorization,false);
});
test('risk histograms retain buckets, omit labels and never invent a threshold',()=>{
  const distributionValue={count:'3',bucketOptions:{explicitBuckets:{bounds:[0.5]}},bucketCounts:['1','2']};
  const summary=summarizeRiskScores({timeSeries:[{metric:{labels:{arbitrary:'not-exported'}},points:[{value:{distributionValue}},{value:{distributionValue}}]}]});
  assert.deepEqual(summary.distributions[0].bucketCounts,['2','4']);
  assert.doesNotMatch(JSON.stringify(summary),/arbitrary|threshold/);
  assert.equal(summarizeRiskScores({}).status,'no-data');
  assert.throws(()=>summarizeRiskScores({nextPageToken:'next'}));
  assert.throws(()=>summarizeRiskScores({timeSeries:[{points:[{value:{distributionValue:{...distributionValue,count:'99'}}}]}]}));
});
