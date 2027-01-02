// Read-only preparation for projects that already use Identity Platform.
// Produces neither a transition journal nor an approval for a live window.
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {riskBucketBounds} from './registration_protection_plan.mjs';
import {digest, invariant, target} from './registration_protection_state.mjs';
import {appCheckSources, collectAuditMetrics, passwordFlow, passwordFlows as flows, verifyManagedWebKey} from './registration_protection_audit.mjs';

const limitMs = 30 * 60 * 1000;

function checkDescriptors({descriptors, resources}) {
  for (const [, suffix, resource] of Object.values(appCheckSources)) {
    const type = 'firebaseappcheck.googleapis.com/' + resource;
    const metric = descriptors.find(m => m.type === 'firebaseappcheck.googleapis.com/' + suffix);
    const labels = resources.find(r => r.type === type)?.labels ?? [];
    const includes = (list, key) => list?.some(l => l.key === key);
    if (metric?.metricKind !== 'DELTA' || metric.valueType !== 'INT64' ||
        !metric.monitoredResourceTypes?.includes(type) || !includes(labels, 'service_id') ||
        !includes(metric.labels, 'result') || !includes(metric.labels, 'security') ||
        !includes(resource === 'Instance' ? labels : metric.labels, 'app_id')) {
      throw Error('native-appcheck-descriptor-mismatch');
    }
  }
}

export function verifyNativeInventory({state, inventory, firestoreMode}, expected, started, now) {
  const times = [started, inventory.observedAt, Date.parse(state.checkedAt), now];
  if (times.some((n, i) => !Number.isSafeInteger(n) || n < 0 || (i && n < times[i-1])) ||
      now - started > 60000) throw Error('native-inventory-stale');
  invariant(state, state, {upgraded: true});
  if (inventory.projectId !== target.project || inventory.number !== target.number ||
      inventory.subtype !== 'IDENTITY_PLATFORM' || inventory.hook !== registrationDevEndpointUri ||
      !inventory.providerInventoryComplete || inventory.emailMode !== expected.email ||
      state.auth.emailMode !== expected.email || state.appCheckMode !== expected.auth ||
      firestoreMode !== expected.firestore || !state.iam.hasRole || state.identity.disabled === true ||
      !state.billingEnabled || state.auth.permissions.disabledUserSignup || state.auth.permissions.disabledUserDeletion ||
      !state.auth.emailEnabled || !state.auth.passwordRequired || !state.auth.emailPrivacy) {
    throw Error('native-baseline-not-ready');
  }
  verifyManagedWebKey(state);
}

export async function nativeAuditPlan(cloud, clock = Date.now) {
  const started = clock();
  const [{state, inventory, firestoreMode}, native, appCheck] = await Promise.all([
    cloud.nativeInventory(), cloud.verifyMetricDescriptors(), cloud.appCheckDescriptors(),
  ]);
  const now = clock();
  verifyNativeInventory({state, inventory, firestoreMode},
    {email: 'OFF', auth: 'OFF', firestore: 'OFF'}, started, now);
  checkDescriptors(appCheck);
  // Never publish the inventory, key names, IAM bindings, contacts or Auth config.
  return {
    kind: 'registration-native-preview', version: 1, project: target.project,
    readOnly: true, authorizesLiveChanges: false, checkedAt: new Date(now).toISOString(),
    inventoryDigest: digest({state, inventory, firestoreMode, native, appCheck}),
    existingPlatform: true, existingGuard: true, managedWebKey: true,
    baseline: {email: state.auth.emailMode, auth: state.appCheckMode, firestore: firestoreMode},
    proposedObservation: {email: 'AUDIT', auth: 'UNENFORCED', firestore: 'UNENFORCED'},
    limits: {minutes: 30, userSteps: 20, observedCountStop: 100, monitorIntervalSeconds: 60},
    flows: [...flows], enforcement: false,
  };
}

function summarize(rows, positive) {
  let total = 0n, expected = 0n;
  for (const {labels, count} of rows) {
    total += BigInt(count);
    if (positive(labels)) expected += BigInt(count);
  }
  return {status: total === 0n ? 'no-data' : expected === total ? 'observed' : 'review',
    expected: String(expected), other: String(total - expected)};
}

// Counts describe the window, not individual accounts or completed resets.
// These three Firestore series can describe the same request. Never sum them.
export function checkReportWindow({start, end}, now = Date.now()) {
  const from = Date.parse(start), to = Date.parse(end);
  const utc = (text, ms) => typeof text === 'string' &&
    [new Date(ms).toISOString(), new Date(ms).toISOString().replace('.000Z','Z')].includes(text);
  if (![from, to, now].every(Number.isSafeInteger) || to <= from || to > now ||
      !utc(start, from) || !utc(end, to) ||
      to - from > limitMs) throw Error('invalid-native-report-window');
}

function reviewRisk({distributions, points}, counters) {
  let total = 0n;
  const bands = new Set();
  const candidates = [0.1, 0.3, 0.5].map(threshold => ({threshold, min: 0n, max: 0n}));
  for (const {bucketOptions, bucketCounts} of distributions) {
    bucketCounts.forEach((value, i) => {
      const n = BigInt(value);
      if (!n) return;
      const [low, high] = riskBucketBounds(bucketOptions, i);
      total += n;
      bands.add([low, high].join(','));
      for (const estimate of candidates) {
        if (high <= estimate.threshold) estimate.min += n;
        // Never narrow the upper estimate because e.g. 3 * 0.1 rounds up.
        if (low <= estimate.threshold + Number.EPSILON) estimate.max += n;
      }
    });
  }
  const flags = [];
  if (!total) flags.push('no-scores');
  if (bands.size === 1) flags.push('single-band');
  if (counters) {
    for (const [name, counter] of Object.entries(counters)) {
      if (counter.status !== 'observed') flags.push(name + '-' + counter.status);
      if (BigInt(counter.expected) + BigInt(counter.other) !== total) flags.push(name + '-count-mismatch');
    }
  } else if (total) flags.push('unclassified');
  return {
    points, observations: String(total), flags,
    rejected: total ? candidates.map(({threshold, min, max}) =>
      ({threshold, min: String(min), max: String(max)})) : [],
  };
}

export async function nativeAuditReport(send, {start, end}, now = Date.now()) {
  checkReportWindow({start, end}, now);
  const metrics = await collectAuditMetrics(send, {start, end}, {nativeReport: true});
  const auth = {};
  for (const flow of flows) {
    const select = m => m.breakdown.filter(row => passwordFlow(row.labels) === flow);
    auth[flow] = {
      tokens: summarize(select(metrics.tokens), l => l.token_state === 'valid'),
      verdicts: summarize(select(metrics.verdicts), l => l.verdict_state === 'passed'),
    };
  }
  const unclassified = {};
  for (const key of ['tokens', 'verdicts']) {
    unclassified[key] = metrics[key].breakdown.reduce((sum, row) =>
      passwordFlow(row.labels) !== 'unclassified' ? sum : sum + BigInt(row.count), 0n).toString();
  }
  for (const [flow, data] of Object.entries(metrics.risk.byFlow)) {
    metrics.risk.byFlow[flow] = reviewRisk(data, auth[flow]);
  }
  const appCheck = {};
  for (const key of Object.keys(appCheckSources)) {
    appCheck[key === 'appCheck' ? 'auth' : key] = summarize(metrics[key].breakdown,
      l => l.targetApp && l.result === 'ALLOW' && l.security === 'VALID');
  }
  const overlap = Object.entries(metrics).filter(([, m]) => m.boundaryOverlapPoints > 0).map(([key]) => key);
  return {project: target.project, start, end, readOnly: true, authorizesLiveChanges: false,
    auth, unclassified, appCheck, overlap, risk: metrics.risk, acceptance: 'manual-review-required'};
}
