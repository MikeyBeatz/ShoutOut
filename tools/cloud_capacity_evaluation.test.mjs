import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCapacityStage } from './cloud_capacity_evaluation.mjs';

test('evaluation separates retries, measured logical queueing and missing metrics without claiming5000-session acceptance', () => {
  const digest = 'b'.repeat(64), source = 'a'.repeat(40), report = { kind: 'capacity-cloud-stage100', manifestDigest: digest, source, stage: 100, complete: true, cleanupComplete: true,
    result: { samples: [{ endpoint: 'getFeedPage', elapsedMs: 200, queueLagMs: 30, outcome: 'done' }] },
    transport: { attempts: [{ id: 'one', endpoint: 'getFeedPage', elapsedMs: 80, outcome: 'transport-or-parse-failed' },
      { id: 'one', endpoint: 'getFeedPage', elapsedMs: 100, outcome: 'response', responseBytes: 240 }] } };
  const metrics = { digest, samples: [{ eventLoopLagMs: 12, rssBytes: 1024 }], metrics: [
    { type: 'latency', checkedAt: 2000, newestPointAt: 1000, empty: false, truncated: false, series: [{ distributionValue: { count: 10 } }] },
    { type: 'writes', checkedAt: 2000, newestPointAt: null, empty: true, truncated: false, series: [] }] };
  const result = evaluateCapacityStage(report, metrics), endpoint = result.byEndpoint.getFeedPage;
  assert.equal(endpoint.repeatedTransportAttempts, 1); assert.equal(endpoint.failedTransportAttempts, 1);
  assert.equal(endpoint.httpElapsedMs.p95, 100); assert.equal(endpoint.logicalElapsedMs.p95, 200); assert.equal(endpoint.offeredQueueLagMs.p95, 30);
  assert.equal(result.generator.eventLoopLagMs.max, 12); assert.equal(result.metricAvailability[1].empty, true);
  assert.equal(result.cloudCapacity5000Verified, false); assert.equal(result.actualInvoiceVerified, false);
  assert.equal(result.coldPlatformStartInferredFromClientLatency, false);
  assert(!JSON.stringify(result).includes('distributionValue'));
  assert.throws(() => evaluateCapacityStage(report, { ...metrics, digest: 'c'.repeat(64) }), /bound-report/);
});
