// Genuine metadata scope for reusing the existing cohort/readiness/teardown.
// It is not a legacy manifest or a transport authorization. In particular its
// digest names the immutable live funding definition, not these projected data.
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';
import { isCapacityK6LiveAuthorization, validateCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';

const genuine = new WeakSet();
const check = (ok, code) => { if (!ok) throw Error(code); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };
export const isCapacityK6LiveScope = value => genuine.has(value);

export function createCapacityK6LiveScope(cap, prepaid, options = {}) {
  check(isCapacityK6LiveAuthorization(cap), 'capacity-k6-live-scope-genuine-capability');
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: cap.stage, cleanup: cap.stage === 'cleanup' });
  check(options && Object.getPrototypeOf(options) === Object.prototype &&
    Object.keys(options).every(key => ['appId', 'serverEnvelopeDigest'].includes(key)), 'capacity-k6-live-scope-options');
  let appId = cap.appId, serverEnvelopeDigest = cap.serverEnvelopeDigest;
  if (cap.stage === 'bootstrap') check(Object.keys(options).length === 0, 'capacity-k6-live-scope-bootstrap-target');
  else if (cap.stage === 'workload') {
    check((options.appId === undefined || options.appId === cap.appId) &&
      (options.serverEnvelopeDigest === undefined || options.serverEnvelopeDigest === cap.serverEnvelopeDigest),
    'capacity-k6-live-scope-target-rebind');
  } else {
    check((options.appId === undefined) === (options.serverEnvelopeDigest === undefined), 'capacity-k6-live-scope-cleanup-target');
    appId = options.appId ?? null; serverEnvelopeDigest = options.serverEnvelopeDigest ?? null;
  }
  check(appId === null || new RegExp(`^1:${cap.projectNumber}:web:[a-f0-9]{20,40}$`).test(appId) && hex(serverEnvelopeDigest),
    'capacity-k6-live-scope-app-proof');
  const fundedAt = prepaid.summary().fundedAt;
  const expectedRun = appId === null ? null : capacityK6LiveServerEnvelope({ source: cap.source, appId,
    runId: cap.runId, manifestDigest: cap.definitionDigest, uidPrefix: cap.uidPrefix, uids: cap.uids, openedAt: fundedAt }).run;
  check(expectedRun === null || expectedRun.digest === serverEnvelopeDigest, 'capacity-k6-live-scope-envelope-proof');
  const totals = prepaid.fundingDefinition.totals;
  const scope = freeze({ v: 3, kind: 'capacity-live-k6-metadata-scope', digest: cap.definitionDigest,
    source: cap.source, runId: cap.runId, run: { id: cap.runId }, projectId: cap.projectId, projectNumber: cap.projectNumber,
    appId, serverEnvelopeDigest, expectedRun, authorizationStage: cap.stage, profileDigest: cap.profileDigest,
    allocationDigest: cap.allocationDigest, fundingDefinitionDigest: cap.fundingDefinitionDigest,
    sessions: 100, uids: [...cap.uids], uidPrefix: cap.uidPrefix, mock: false,
    executionAllowed: false, liveAuthorized: false, transportAuthority: false,
    phase: 'active', ci: prepaid.definition.evidence.ci, bounds: cap.bounds, fundedAt, deadlineAt: fundedAt + 1800000,
    limits: { ...totals, costMicros: 330000000, attempts: 6883, measureAttempts: 5000, lifecycleAttempts: 1883,
      durationMs: 1800000, oversightMs: 30000, maxConcurrent: 100, perAction: 1 },
    resources: { cpu: 1, memory: '512MiB', concurrency: 8, timeoutSeconds: 15, minInstances: 0,
      maxInstances: Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, endpoint === 'getFeedPage' ? 5 : 2])),
      secrets: ['SHOUTOUT_FEED_CURSOR_KEY', 'SHOUTOUT_ARCHIVE_IDENTITY_KEY'], authAccounts: 100, initialShouts: 200,
      scheduler: false, geographyProvider: false },
    schedule: { rampMs: cap.profile.rampMs, steadyMs: cap.profile.steadyMs, recoveryMs: 0, refreshSpreadMs: 0 },
    ...(cap.legacyResources ? { legacyResources: structuredClone(cap.legacyResources) } : {}) });
  genuine.add(scope); return scope;
}
