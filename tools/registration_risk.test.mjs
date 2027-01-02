import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeAuditReport} from './registration_native_audit.mjs';
import {auditStopReason, collectAuditMetrics} from './registration_protection_audit.mjs';
import {summarizeRiskScores} from './registration_protection_plan.mjs';

const signup = 'signUpPassword', login = 'signInWithPassword', code = 'getOobCode';
const start = '2027-01-01T10:00:00Z', end = '2027-01-01T10:02:00Z';
const interval = {startTime: start, endTime: end};
const linear = {linearBuckets: {numFiniteBuckets: 11, width: 0.1}};
const high = n => [...Array(11).fill('0'), String(n)];
const labels = api_name => ({api_name, provider:'passwordProvider', client_type:'web'});
const score = (flow, bucketCounts, bucketOptions = linear) => ({
  labels: labels(flow), value: {distributionValue: {bucketCounts, bucketOptions,
    count: String(bucketCounts.reduce((s,n) => s + BigInt(n), 0n))}},
});
const counter = (flow, key, state, n) => ({
  labels: {...labels(flow), [key + '_state']: state}, value: {int64Value: String(n)},
});
function mock(risk_scores, token_count = [], verdict_count = []) {
  return async (method,url) => {
    assert.equal(method, 'GET');
    const type = new URL(url).searchParams.get('filter').split('"')[1];
    const rows = type.startsWith('identitytoolkit.googleapis.com/') ?
      {risk_scores, token_count, verdict_count}[type.split('/').at(-1)] : [];
    return {status:200, body: {timeSeries: rows.map(row => ({
      metric: {type, labels: row.labels}, metricKind:'DELTA',
      valueType: type.endsWith('risk_scores') ? 'DISTRIBUTION' : 'INT64',
      points: [{interval: row.interval ?? interval, value: row.value}],
    }))}};
  };
}

function run(...args) {
  return nativeAuditReport(mock(...args), {start,end}, Date.parse(end));
}

test('global stop covers unclassified traffic independently of risk grouping', async () => {
  const send = mock([score(signup,high(99))], [
    counter(signup,'token','valid',99),counter('other','token','missing',1),
  ]);
  const metrics = await collectAuditMetrics(send,{start,end},{nativeReport:true});
  assert.equal(metrics.tokens.count,'100');
  assert.equal(auditStopReason({auditStartedAt:start,auditEndsAt:'2027-01-01T10:30:00Z',userSteps:1},
    metrics,Date.parse(end)), 'unexpected-volume');
  await assert.rejects(collectAuditMetrics(mock([score(signup,['1'])]),{start,end},{nativeReport:true}),
    /distribution-score-range/);
});

test('swapping risk between signup and login changes the per-flow report only', async () => {
  const low = ['0','2'];
  const a = await run([score(signup, low), score(login, high(2))]);
  const b = await run([score(login, low), score(signup, high(2))]);
  assert.deepEqual(a.risk.distributions, b.risk.distributions);
  assert.deepEqual(a.risk.byFlow[signup], b.risk.byFlow[login]);
  assert.notDeepEqual(a.risk.byFlow[signup], b.risk.byFlow[signup]);
  assert.deepEqual(a.risk.byFlow[signup].rejected.map(x=>x.min), ['2','2','2']);
  assert.equal(a.risk.byFlow[signup].points, 1);
  assert.equal(a.risk.byFlow[signup].observations, '2');
  assert.deepEqual(a.risk.byFlow[code].rejected, []);
  assert.equal(a.authorizesLiveChanges, false);
  assert.equal(a.acceptance, 'manual-review-required');
});

test('uncertainty includes the exact boundary, implicit tails and decimal rounding', async () => {
  const {risk} = await run([
    score(signup, ['2','3','4'], {explicitBuckets:{bounds:[0.1,0.5]}}),
    score(login, ['0','0','0','0','2']),
    score(code, ['3','2','1'], {exponentialBuckets:{numFiniteBuckets:1, scale:0.1, growthFactor:5}}),
  ]);
  assert.deepEqual(risk.byFlow[signup].rejected, [
    {threshold:0.1, min:'2', max:'5'}, {threshold:0.3, min:'2', max:'5'},
    {threshold:0.5, min:'5', max:'9'},
  ]);
  assert.equal(risk.byFlow[login].rejected[1].max, '2');
  assert.equal(risk.byFlow[code].rejected[2].min, '5');
  assert.equal(risk.byFlow[code].rejected[2].max, '6');
});

test('unknowns and overlapping boundaries stay visible without raw labels', async () => {
  const other = score('private-label', high('9007199254740993'));
  const mobile = score(login, high(2));
  mobile.labels.client_type = 'android';
  other.interval = {...interval, startTime:'2027-01-01T09:59:00Z'};
  const r = await run([other, mobile]);
  assert.equal(r.risk.byFlow.unclassified.observations, '9007199254740995');
  assert.deepEqual(r.overlap, ['risk']);
  assert.equal(r.risk.byFlow[login].observations, '0');
  assert(!JSON.stringify(r).includes('private-label'));
  await assert.rejects(run([other,other]), /metric-interval-overlap/);
});

test('reject invalid distributions, incompatible shapes and out-of-domain observations', async () => {
  for (const shape of [
    {linearBuckets:{width:0,numFiniteBuckets:1}}, {linearBuckets:{width:0.1,numFiniteBuckets:1.5}},
    {exponentialBuckets:{scale:0.1,growthFactor:1,numFiniteBuckets:1}},
    {explicitBuckets:{bounds:[]}}, {explicitBuckets:{bounds:[1,0]}},
  ]) await assert.rejects(run([score(code,['1'],shape)]), /distribution-options/);
  await assert.rejects(run([score(signup, ['1'])]), /distribution-score-range/);
  await assert.rejects(run([score(code, ['1','2','3'], {explicitBuckets:{bounds:[0.1]}})]),
    /distribution-shape/);
  const a = score(login, high(2)).value;
  a.distributionValue.bucketCounts[11] = 2;
  assert.throws(() => summarizeRiskScores({timeSeries:[{points:[{value:a}]}]}), /distribution-required/);
});

test('replay of sanitized counts from the December audit and January Chrome and Safari audits', async () => {
  // Synthetic intervals, disjoint slices of the December totals. No raw user records.
  const totals = {[signup]:0,[login]:0,[code]:0};
  for (const [i, values] of [
    [[signup,1,1,1]], [[signup,1,1,1],[login,2,1,1]],
    [[signup,1,1,1],[login,1,1,1],[code,1,1,1]],
    [[signup,1,1,1],[login,0,1,1],[code,1,1,1]],
  ].entries()) {
    const tokens = values.filter(v=>v[1]).map(([flow,n])=>counter(flow,'token','valid',n));
    const verdicts = values.map(([flow,,n])=>counter(flow,'verdict','passed',n));
    if (i===0) {
      tokens.push(counter(signup,'token','missing',1));
      verdicts.push(counter(signup,'verdict','failed_in_audit',1));
    }
    const report = await run(values.map(([flow,,,n])=>score(flow,high(n))), tokens, verdicts);
    const {byFlow} = report.risk;
    for (const [flow] of values) {
      const row = byFlow[flow];
      totals[flow] += Number(row.observations);
      assert(row.flags.includes('single-band'));
      assert.deepEqual(row.rejected.map(x=>[x.min,x.max]), Array(3).fill(['0','0']));
    }
    if (i===0) assert(byFlow[signup].flags.includes('verdicts-review'));
    if (i===1) assert(byFlow[login].flags.includes('tokens-count-mismatch'));
    if (i===3) assert(byFlow[login].flags.includes('tokens-no-data'));
  }
  assert.deepEqual(totals, {[signup]:4,[login]:3,[code]:2});
});
