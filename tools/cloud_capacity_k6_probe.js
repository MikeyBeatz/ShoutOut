// Explicit local protocol bridge client. No Firebase SDK, credential tokens or remote imports.
import http from 'k6/http';
import execution from 'k6/execution';
import { Counter, Gauge, Trend } from 'k6/metrics';
import { sha256 } from 'k6/crypto';
import { capacityK6GatePath, capacityK6ProfileCanonicalText,
  capacityK6Scenarios, capacityK6DispatchSlot, capacityK6CallbackDisposition,
  validateCapacityK6Reply, capacityK6Utf8Bytes } from './cloud_capacity_k6_profile.mjs';
import { validateCapacityK6ProbeConfig } from './cloud_capacity_k6_probe_profile.mjs';

if (__ENV.K6_NO_USAGE_REPORT !== 'true') throw Error('capacity-k6-usage-report-must-be-disabled');
const configPath = __ENV.CAPACITY_K6_CONFIG, reportPath = __ENV.CAPACITY_K6_REPORT;
const localFile = value => typeof value === 'string' && value.endsWith('.json') &&
  !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^[/\\]{2}/.test(value) && !/[\r\n]/.test(value);
if (!localFile(configPath) || !localFile(reportPath)) throw Error('capacity-k6-local-files-required');
const config = validateCapacityK6ProbeConfig(JSON.parse(open(configPath)), value => sha256(capacityK6ProfileCanonicalText(value), 'hex'));
const profile = config.profile;

const attempts = new Counter('capacity_k6_attempts'), completed = new Counter('capacity_k6_completed'),
  coldCalls = new Counter('capacity_k6_cold_calls'), warmCalls = new Counter('capacity_k6_warm_calls'),
  errors = new Counter('capacity_k6_contract_errors'), missed = new Counter('capacity_k6_missed_slots'),
  skipped = new Counter('capacity_k6_skipped_iterations'), closed = new Counter('capacity_k6_closed_callbacks'),
  responseBytes = new Counter('capacity_k6_response_body_bytes'),
  requestBytes = new Counter('capacity_k6_request_body_bytes');
const dispatch = new Trend('capacity_k6_actual_dispatch_ms', true), planned = new Trend('capacity_k6_planned_dispatch_ms', true),
  lag = new Trend('capacity_k6_dispatch_lag_ms', true), early = new Trend('capacity_k6_early_dispatch_ms', true),
  httpElapsed = new Trend('capacity_k6_http_elapsed_ms', true), endToEnd = new Trend('capacity_k6_slot_elapsed_ms', true),
  nativeBase = new Gauge('capacity_k6_run_started_at_ms');

export const options = {
  scenarios: capacityK6Scenarios(profile), maxRedirects: 0, discardResponseBodies: false,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
  thresholds: {
    dropped_iterations: ['count==0'], capacity_k6_missed_slots: ['count==0'], capacity_k6_skipped_iterations: ['count==0'],
    capacity_k6_contract_errors: ['count==0'], capacity_k6_attempts: ['count==' + profile.measuredOpportunities],
    capacity_k6_completed: ['count==' + profile.measuredOpportunities], capacity_k6_cold_calls: ['count==100'],
    capacity_k6_warm_calls: ['count==4348'], capacity_k6_dispatch_lag_ms: ['max<=' + profile.maxDispatchLagMs],
    capacity_k6_early_dispatch_ms: ['max<=' + profile.dispatchPrecisionMs],
  },
};

// RAM is isolated per native VU. Each scenario owns exactly one VU/account.
let lastSlot = -1, cache = Object.create(null);
export function setup() { errors.add(0); missed.add(0); skipped.add(0); closed.add(0); }

function abortContract(code, tags) {
  errors.add(1, tags); execution.test.abort(code);
}
function markMissed(account, first, last) {
  for (let slot = first; slot <= last; slot++) missed.add(1, { account: String(account), slot: String(slot) });
}

export function readFeed() {
  const session = profile.sessions.find(row => row.scenario === execution.scenario.name);
  if (!session) { abortContract('capacity-k6-scenario-binding', {}); return; }
  const account = session.account, runStartedAt = Math.round(execution.scenario.startTime - session.startMs);
  const elapsedMs = session.startMs + Date.now() - execution.scenario.startTime;
  const choice = capacityK6DispatchSlot(profile, account, elapsedMs, lastSlot);
  const disposition = capacityK6CallbackDisposition(choice);
  if (disposition === 'closed-complete') {
    closed.add(1, { account: String(account) }); return;
  }
  if (disposition !== 'send') {
    if (choice.state === 'closed') { markMissed(account, lastSlot + 1, session.slotCount - 1); lastSlot = session.slotCount - 1; }
    skipped.add(1, { account: String(account), state: choice.state }); return;
  }
  markMissed(account, lastSlot + 1, choice.slot - 1); lastSlot = choice.slot;
  const cold = choice.slot === 0, tags = { account: String(account), slot: String(choice.slot), phase: 'measure', cache: cold ? 'cold' : 'warm' };
  if (!cold && Object.keys(cache).length !== profile.fixture.pageRows) { abortContract('capacity-k6-warm-cache-unavailable', tags); return; }
  const body = JSON.stringify({ runId: profile.runId, manifestDigest: config.manifestDigest, probeDigest: config.probeDigest, phase: 'measure',
    account, slot: choice.slot, cold, runStartedAt });
  attempts.add(1, tags); (cold ? coldCalls : warmCalls).add(1, tags);
  planned.add(choice.plannedAtMs, tags); dispatch.add(choice.actualStartMs, tags); lag.add(choice.dispatchLagMs, tags);
  early.add(choice.earlyByMs, tags); nativeBase.add(runStartedAt, { account: String(account) });
  requestBytes.add(capacityK6Utf8Bytes(body), tags);
  const began = Date.now();
  const response = http.post(config.gateOrigin + capacityK6GatePath, body, {
    headers: { 'Content-Type': 'application/json' }, redirects: 0, timeout: profile.requestTimeoutMs + 'ms',
    responseType: 'text', tags: { ...tags, name: 'probe-getFeedPage' },
  });
  httpElapsed.add(response.timings.duration, tags); endToEnd.add(choice.dispatchLagMs + Date.now() - began, tags);
  responseBytes.add(typeof response.body === 'string' ? capacityK6Utf8Bytes(response.body) : 0, tags);
  if (response.status !== 200) { abortContract('capacity-k6-gate-rejected', tags); return; }
  try {
    const accepted = validateCapacityK6Reply(response.json(), { project: config.project, uid: config.uids[account], cold, cache });
    cache = accepted.cache; completed.add(1, tags);
  } catch { abortContract('capacity-k6-first-page-contract', tags); }
}

export function handleSummary(data) {
  const report = { v: 1, kind: 'capacity-local-k6-protocol-report', source: profile.source, runId: profile.runId,
    profileDigest: profile.digest, manifestDigest: config.manifestDigest, probeDigest: config.probeDigest, localOnly: true, executionAllowed: false,
    cloudCapacityVerified: false, actualInvoiceVerified: false, tokensSent: false, bodyTextsPersisted: false,
    feedProofsPersisted: false, credentialScope: 'Auth/App Check credentials stay in Node. Signed feed proofs are transient authorized response data only.',
    timingMode: profile.timingMode, fastFixture: profile.fastFixture, accounts: profile.accounts,
    measuredOpportunities: profile.measuredOpportunities, preflightCalls: profile.preflightCalls,
    maxFeedAttempts: profile.maxFeedAttempts, periodMs: profile.periodMs, offeredWindowMs: profile.offeredWindowMs,
    metricScope: 'HTTP duration measures the local protocol bridge end-to-end, not an upstream Function. Upstream transport is measured separately by Node. Native dropped_iterations and missed-slot counters are separate. Closed callbacks with no remaining planned slots are counted separately and send no request; closed callbacks with missing slots still fail missed/skipped thresholds. Dispatch lag is relative to each native scenario deadline; runStartedAt is reported, not used to rewrite a shared clock. HTTP duration excludes initial connection setup; builtin iteration/network metrics remain separate. Custom body byte counts are UTF-8 JSON bytes, not total billed transport.',
    perSlotEvidence: 'Custom metric points tagged only with synthetic account/slot are available in the separately configured local k6 JSON output. This summary contains aggregates, not a reconstruction of every point.',
    metrics: data.metrics,
  };
  return { [reportPath]: JSON.stringify(report, null, 2) + '\n' };
}
