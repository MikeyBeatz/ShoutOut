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

// The last buckets may be omitted when their counts are zero. Keep the
// representation sparse even if the descriptor has many empty buckets.
function bucketCount(options) {
  const keys = Object.keys(options);
  const fields = options[keys[0]];
  if (keys.length !== 1 || !fields || typeof fields !== 'object') throw Error('distribution-options');
  const valid = names => Object.keys(fields).every(k => names.includes(k));
  if (keys[0] === 'explicitBuckets') {
    const {bounds} = fields;
    if (!valid(['bounds']) || !Array.isArray(bounds) || !bounds.length ||
        !bounds.every((v,i) => Number.isFinite(v) && (!i || v > bounds[i-1]))) throw Error('distribution-options');
    return bounds.length + 1;
  }
  const {numFiniteBuckets: n, width, offset = 0, scale, growthFactor} = fields;
  if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) throw Error('distribution-options');
  if (keys[0] === 'linearBuckets' && valid(['numFiniteBuckets','width','offset']) &&
      Number.isFinite(offset) && Number.isFinite(width) && width > 0) return n + 2;
  if (keys[0] === 'exponentialBuckets' && valid(['numFiniteBuckets','scale','growthFactor']) &&
      Number.isFinite(scale) && scale > 0 && Number.isFinite(growthFactor) && growthFactor > 1) return n + 2;
  throw Error('distribution-options');
}

// Google Distribution uses [lower, upper), with implicit tails. Keep the
// bucket containing the exact threshold uncertain (including equality).
export function riskBucketBounds(options, i) {
  const {explicitBuckets, linearBuckets, exponentialBuckets} = options;
  function cut(k) {
    if (k < 0) return -Infinity;
    if (explicitBuckets) return explicitBuckets.bounds[k] ?? Infinity;
    const shape = linearBuckets ?? exponentialBuckets;
    if (k > shape.numFiniteBuckets) return Infinity;
    const value = linearBuckets ? (shape.offset ?? 0) + k * shape.width :
      shape.scale * shape.growthFactor ** k;
    if (!Number.isFinite(value)) throw Error('distribution-bound');
    return value;
  }
  const low = cut(i - 1), high = cut(i);
  if (low >= high || high <= 0 || low > 1) throw Error('distribution-score-range');
  return [low, high];
}

export function summarizeRiskScores(response) {
  checkMetricPage(response);
  const distributions = new Map();
  const count = x => typeof x === 'string' && /^\d+$/.test(x);
  let points = 0;
  for (const series of response.timeSeries || []) for (const point of series.points || []) {
    const value = point.value?.distributionValue;
    if (!value || !count(value.count) || !value.bucketOptions || !Array.isArray(value.bucketCounts) ||
        !value.bucketCounts.every(count)) throw Error('distribution-required');
    if (value.bucketCounts.reduce((sum,n) => sum + BigInt(n), 0n) !== BigInt(value.count)) throw Error('distribution-count');
    if (value.bucketCounts.length > bucketCount(value.bucketOptions)) throw Error('distribution-shape');
    const key = canonical(value.bucketOptions);
    if (!distributions.has(key)) distributions.set(key, {bucketOptions: value.bucketOptions, counts: []});
    const {counts} = distributions.get(key);
    value.bucketCounts.forEach((n,i) => {
      const amount = BigInt(n);
      if (amount) riskBucketBounds(value.bucketOptions, i);
      counts[i] = (counts[i] ?? 0n) + amount;
    });
    points++;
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
