import { createHash } from 'node:crypto';

export const DEV = Object.freeze({ project: 'shoutout-dev-46c81', number: '696035472864' });
const canonical = value => JSON.stringify(value, (_, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
const required = ['authConfig','authProviders','api:identitytoolkit.googleapis.com','api:recaptchaenterprise.googleapis.com','api:firebaseappcheck.googleapis.com','authQuotaMetrics','appCheckServices','appCheckAuthService','appCheckEnterprise','recaptchaKeys','billing','relevantIam'];

function state(inventory) {
  if (inventory.project !== DEV.project || inventory.projectNumber !== DEV.number || inventory.readOnly !== true) throw Error('inventory-target');
  const rows = new Map();
  for (const row of inventory.requests || []) {
    if (rows.has(row.label)) throw Error('duplicate-observation');
    if (row.status !== 200 || row.error || (row.method !== 'GET' && !(row.label === 'relevantIam' && row.method === 'POST_READ_IAM_POLICY'))) throw Error('unverified-observation');
    if (row.data?.complete === false) throw Error('incomplete-observation');
    rows.set(row.label, row.data);
  }
  if (required.some(key => !rows.has(key))) throw Error('missing-observation');
  const config = rows.get('authConfig');
  if (config.name !== `projects/${DEV.number}/config` || config.subtype !== 'FIREBASE_AUTH' || config.recaptcha !== null || config.blockingFunctionEvents?.length) throw Error('auth-state-requires-replan');
  if (!config.signIn?.email?.enabled || !config.signIn.email.passwordRequired || !config.emailPrivacy?.enableImprovedEmailPrivacy) throw Error('auth-state-requires-replan');
  if (!rows.get('billing').billingEnabled || !rows.get('billing').linked) throw Error('billing-requires-decision');
  for (const service of ['identitytoolkit.googleapis.com','recaptchaenterprise.googleapis.com','firebaseappcheck.googleapis.com']) {
    const api = rows.get(`api:${service}`);
    if (api.name !== `projects/${DEV.number}/services/${service}` || api.state !== 'ENABLED') throw Error('api-requires-decision');
  }
  if (rows.get('appCheckAuthService').enforcementMode && rows.get('appCheckAuthService').enforcementMode !== 'OFF') throw Error('appcheck-requires-replan');
  // Exclude capture times, principal identity and usage data from configuration drift.
  return Object.fromEntries(required.map(key => [key, rows.get(key)]));
}

export function createRegistrationPlan(inventory, { sourceCommit, now = new Date() } = {}) {
  if (!/^[a-f0-9]{40}$/.test(sourceCommit || '')) throw Error('exact-source-required');
  const age = now.getTime() - Date.parse(inventory.checkedAt);
  if (!Number.isFinite(age) || age < 0 || age > 3600000) throw Error('fresh-inventory-required');
  const before = state(inventory);
  const plan = {
    version: 1, kind: 'registration-protection-local-proposal', authorization: false,
    target: DEV, sourceCommit, baselineDigest: digest(before),
    clientFlag: { name: 'SHOUTOUT_AUTH_PROTECTION_CLIENT', default: false },
    stages: [
      { id: 'upgrade', from: 'FIREBASE_AUTH', to: 'IDENTITY_PLATFORM', liveApprovalRequired: true, downgradeProven: false },
      { id: 'service-identity', principal: `service-${DEV.number}@gcp-sa-identitytoolkit.iam.gserviceaccount.com`, role: 'roles/identitytoolkit.serviceAgent', liveApprovalRequired: true },
      { id: 'observe-auth', emailPasswordEnforcementState: 'AUDIT', managedKey: 'provider-created-only', threshold: null, liveApprovalRequired: true },
      { id: 'observe-appcheck', service: 'identitytoolkit.googleapis.com', enforcementMode: 'UNENFORCED', liveApprovalRequired: true },
    ],
    preserve: ['providers','authorizedDomains','passwordPolicy','emailPrivacy','quotas','existingAppCheckKey','accounts','legalConsent','retention'],
    execution: 'NO_CLOUD_EXECUTOR', enforcementApproval: false,
    rollback: { auth: 'AUDIT', appCheck: 'UNENFORCED', serviceDowngrade: 'NOT_PROVEN' },
    unresolved: ['billing-and-cost-response','managed-key-provisioning','client-token-coverage-including-google','score-threshold','global-and-ip-abuse-guards','live-acceptance'],
  };
  return { ...plan, digest: digest(plan) };
}

export function verifyRegistrationPlan(plan, freshInventory, sourceCommit, now = new Date()) {
  const { digest: expected, ...body } = plan;
  if (digest(body) !== expected || plan.authorization !== false || plan.execution !== 'NO_CLOUD_EXECUTOR') throw Error('plan-integrity');
  const rebuilt = createRegistrationPlan(freshInventory, { sourceCommit, now });
  if (rebuilt.digest !== expected) throw Error('configuration-or-source-drift');
  return { validLocalProposal: true, authorizesLiveChanges: false };
}

export function metricQuery(metric, { start, end }) {
  if (!['verdict_count','token_count','risk_scores'].includes(metric)) throw Error('metric-not-allowed');
  const from = Date.parse(start), to = Date.parse(end);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to-from > 7*86400000) throw Error('bounded-interval-required');
  const query = new URLSearchParams({filter: `metric.type="identitytoolkit.googleapis.com/recaptcha/${metric}"`, 'interval.startTime': start, 'interval.endTime': end, view: 'FULL', pageSize: '100'});
  // Histograms must be merged as distributions; never add scores as counters.
  if (metric !== 'risk_scores') {
    query.set('aggregation.alignmentPeriod','3600s');
    query.set('aggregation.perSeriesAligner','ALIGN_SUM');
    query.set('aggregation.crossSeriesReducer','REDUCE_SUM');
  }
  return `https://monitoring.googleapis.com/v3/projects/${DEV.project}/timeSeries?${query}`;
}

// Monitoring may return HTTP 200 with partial results on any page.
// Only the paging collector can accept a continuation token.
export function checkMetricPage(body, {paging = false} = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.hasOwn(body, 'error') ||
      ['executionErrors', 'unreachable'].some(key => Object.hasOwn(body, key) &&
        (!Array.isArray(body[key]) || body[key].length !== 0)) ||
      (Object.hasOwn(body, 'timeSeries') && !Array.isArray(body.timeSeries)) ||
      (Object.hasOwn(body, 'nextPageToken') && (typeof body.nextPageToken !== 'string' ||
        (!paging && body.nextPageToken)))) throw Error('incomplete-metric-response');
}

export function summarizeCounter(response) {
  checkMetricPage(response);
  let total = 0n, points = 0;
  for (const series of response.timeSeries || []) for (const point of series.points || []) {
    if (!/^\d+$/.test(point.value?.int64Value || '')) throw Error('counter-required');
    total += BigInt(point.value.int64Value); points++;
  }
  return { status: points ? 'observed' : 'no-data', count: total.toString(), points };
}

export function summarizeRiskScores(response) {
  checkMetricPage(response);
  const distributions = new Map();
  let points = 0;
  for (const series of response.timeSeries || []) for (const point of series.points || []) {
    const value = point.value?.distributionValue;
    if (!value || !/^\d+$/.test(value.count || '') || !value.bucketOptions || !Array.isArray(value.bucketCounts) || !value.bucketCounts.every(x=>/^\d+$/.test(x))) throw Error('distribution-required');
    if (value.bucketCounts.reduce((sum,n)=>sum+BigInt(n),0n) !== BigInt(value.count)) throw Error('distribution-count');
    const options = value.bucketOptions;
    const type = Object.keys(options);
    if (type.length !== 1 || !['explicitBuckets','linearBuckets','exponentialBuckets'].includes(type[0])) throw Error('distribution-options');
    const fields = options[type[0]];
    const allowed = type[0] === 'explicitBuckets' ? ['bounds'] : type[0] === 'linearBuckets' ? ['numFiniteBuckets','width','offset'] : ['numFiniteBuckets','growthFactor','scale'];
    if (!fields || Object.keys(fields).some(k=>!allowed.includes(k))) throw Error('distribution-options');
    if (type[0] === 'explicitBuckets') {
      if (!Array.isArray(fields.bounds) || !fields.bounds.every((n,i)=>Number.isFinite(n) && (!i || n > fields.bounds[i-1]))) throw Error('distribution-options');
    } else if (Object.values(fields).some(n=>!Number.isFinite(n))) throw Error('distribution-options');
    const key = canonical(options);
    let merged = distributions.get(key);
    if (!merged) { merged = {bucketOptions: value.bucketOptions, counts: value.bucketCounts.map(()=>0n)}; distributions.set(key,merged); }
    if (merged.counts.length !== value.bucketCounts.length) throw Error('distribution-shape');
    value.bucketCounts.forEach((n,i)=>merged.counts[i]+=BigInt(n)); points++;
  }
  return {status:points ? 'observed' : 'no-data',points,distributions:[...distributions.values()].map(x=>({bucketOptions:x.bucketOptions,bucketCounts:x.counts.map(String)}))};
}

export function estimateMonthlyUsd({ monthlyActiveUsers, projectAssessments, sharedFreeAssessmentsRemaining }) {
  for (const value of [monthlyActiveUsers, projectAssessments, sharedFreeAssessmentsRemaining]) if (!Number.isSafeInteger(value) || value < 0) throw Error('explicit-usage-required');
  if (sharedFreeAssessmentsRemaining > 10000) throw Error('shared-allowance');
  let remaining = Math.max(0, monthlyActiveUsers-50000), auth = 0n;
  for (const [size, microUsd] of [[50000,5500],[900000,4600],[9000000,3200],[Infinity,2500]]) {
    const used = Math.min(remaining,size); auth += BigInt(used)*BigInt(microUsd); remaining -= used;
  }
  const billable = Math.max(0,projectAssessments-sharedFreeAssessmentsRemaining);
  // Conservative bound, not a quotation: includes flat fee AND per-assessment
  // charge, covering uncertainty about the organisation's shared paid tier.
  const recaptchaUpperBound = billable ? 8000000n + BigInt(billable)*1000n : 0n;
  return { currency: 'USD', identityPlatformMicroUsd: auth.toString(), recaptchaUpperBoundMicroUsd: recaptchaUpperBound.toString(), totalUpperBoundMicroUsd: (auth+recaptchaUpperBound).toString(), actualBill: false, spendingAuthorization: false, covers: 'AUTH_AND_ASSESSMENTS_ONLY_EXCLUDES_TAX_FX_LOGGING' };
}
