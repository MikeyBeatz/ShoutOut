// Measurements describe only the observed100-session run, never an extrapolated
// acceptance of5000 users. Keep physical retries separate from logical actions.
import { requireCapacity as check } from './cloud_capacity_core.mjs';

function distribution(values) {
  const ordered = values.filter(Number.isFinite).sort((a, b) => a - b);
  const at = p => ordered.length ? ordered[Math.max(0, Math.ceil(p * ordered.length) - 1)] : null;
  return { samples: ordered.length, p50: at(.5), p95: at(.95), p99: at(.99), max: ordered.at(-1) ?? null };
}
export function evaluateCapacityStage(report, oversight) {
  check(report?.kind === 'capacity-cloud-stage100' && report.stage === 100 && /^[a-f0-9]{40}$/.test(report.source ?? '') &&
    oversight?.digest === report.manifestDigest, 'capacity-evaluation-bound-report-required');
  const samples = report.result?.samples ?? [], attempts = report.transport?.attempts ?? [];
  const byEndpoint = {};
  for (const endpoint of new Set(attempts.map(row => row.endpoint))) {
    const physical = attempts.filter(row => row.endpoint === endpoint), logical = samples.filter(row => row.endpoint === endpoint);
    byEndpoint[endpoint] = { transportRequests: physical.length, uniqueTransportActions: new Set(physical.map(row => row.id)).size,
      repeatedTransportAttempts: physical.length - new Set(physical.map(row => row.id)).size,
      failedTransportAttempts: physical.filter(row => row.outcome !== 'response').length,
      httpElapsedMs: distribution(physical.map(row => row.elapsedMs)),
      logicalActions: logical.length, logicalElapsedMs: distribution(logical.map(row => row.elapsedMs)),
      offeredQueueLagMs: distribution(logical.map(row => row.queueLagMs)),
      returnedBytes: physical.reduce((sum, row) => sum + (row.responseBytes ?? 0), 0) };
  }
  const metricTypes = [...new Set((oversight.metrics ?? []).map(row => row.type))];
  const availability = metricTypes.map(type => {
    const snapshots = oversight.metrics.filter(row => row.type === type), latest = snapshots.at(-1);
    return { type, polls: snapshots.length, empty: latest.empty, truncated: latest.truncated,
      newestPointAt: latest.newestPointAt, checkedAt: latest.checkedAt };
  });
  return { source: report.source, manifestDigest: report.manifestDigest, stage: 100,
    measuredAndCleaned: report.complete === true && report.cleanupComplete === true,
    logicalActions: samples.length, failedLogicalActions: samples.filter(row => row.outcome !== 'done').length,
    transportRequests: attempts.length, byEndpoint, metricAvailability: availability,
    generator: { eventLoopLagMs: distribution((oversight.samples ?? []).map(row => row.eventLoopLagMs)),
      rssBytes: distribution((oversight.samples ?? []).map(row => row.rssBytes)) },
    timingMissingAfterRestart: report.result?.timingMissingAfterRestart ?? null,
    cloudCapacity5000Verified: false, higherStageAuthorized: false, actualInvoiceVerified: false,
    wireReadUnitsAreBillingUpperBounds: true, serverDistributionsPreservedSeparately: true,
    coldPlatformStartInferredFromClientLatency: false };
}
