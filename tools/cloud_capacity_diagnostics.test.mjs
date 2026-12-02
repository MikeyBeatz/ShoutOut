import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityStageDiagnostic, safeCapacityFailure } from './cloud_capacity_diagnostics.mjs';

const manifest = { digest: 'a'.repeat(64), source: 'b'.repeat(40) };
test('diagnostic exports fixed categories and numeric metadata, never arbitrary error text, IDs, headers or content', () => {
  const secret = 'PRIVATE-UNTRUSTED', error = Object.assign(Error(secret), { name: secret, stack: secret });
  const result = capacityStageDiagnostic(manifest, { phase: secret, primaryFailure: error, cleanupFailure: error,
    transport: { requests: 2, requestBytes: 3, responseBytes: 4, wireReadsReserved: 5, wireWrites: 6, token: secret,
      attempts: [{ id: secret, endpoint: secret, url: secret, headers: secret, body: secret, outcome: secret,
        startedAt: 123, completedAt: 124, elapsedMs: 1.234, responseBytes: 10, status: 500 }] },
    identity: { signins: 100, authorization: secret }, reservations: { attempts: 9, costMicros: 10, secret } });
  assert(!JSON.stringify(result).includes(secret)); assert.equal(result.phase, 'unknown');
  assert.equal(result.primaryFailure.reason, 'capacity-provider-or-runtime-failure');
  assert.equal(result.transport.attempts[0].status, 500); assert.equal(result.transport.attempts[0].elapsedMs, 1.23);
  assert.equal(result.transport.attempts[0].endpoint, 'unknown'); assert.equal(result.identity.signins, 100);
  assert.equal(result.reservations.costMicros, 10); assert.equal(result.cloudCapacityVerified, false);
});

test('malformed provider counters are observations of unknown values, not success or a refund', () => {
  const result = capacityStageDiagnostic(manifest, { measuredStarted: 'yes', cleanupComplete: 'yes',
    transport: { requests: -1, attempts: [null, { endpoint: 'createShout', status: 999, elapsedMs: Infinity, responseBytes: -1 }] } });
  assert.equal(result.measuredStarted, false); assert.equal(result.cleanupComplete, false);
  assert.equal(result.transport.requests, null); assert.equal(result.transport.attempts[0].status, null);
  assert.equal(result.transport.attempts[1].elapsedMs, null); assert.equal(result.transport.attempts[1].responseBytes, null);
  assert.equal(result.identity, null); assert.equal(result.reservations, null);
  assert.equal(safeCapacityFailure(null), null);
  assert.equal(safeCapacityFailure(Error('capacity-secret-looking-but-not-an-approved-category')).reason, 'capacity-provider-or-runtime-failure');
});
