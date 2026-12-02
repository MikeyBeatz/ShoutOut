// A redacted failure observation, independent of successful final-report IO.
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { unitNames } from './cloud_capacity_core.mjs';

const reasons = new Set(['capacity-stage-stopped', 'capacity-seed-stopped', 'capacity-live-callable-rejected',
  'capacity-wire-deadline', 'capacity-live-target-proof-mismatch', 'capacity-live-work-proof-mismatch',
  'capacity-stage-seeded-readiness-required', 'capacity-stage-cleanup-incomplete', 'capacity-stage-incomplete-schedule',
  'capacity-identity-exchange-failed', 'capacity-supervision-lost', 'capacity-request-stopped',
  'capacity-teardown-function-recreated', 'capacity-management-resource-not-approved', 'capacity-teardown-delete-unconfirmed',
  'capacity-teardown-preflight-resource-recreated', 'capacity-teardown-resource-inventory-failed',
  'capacity-teardown-deletion-still-pending', 'capacity-teardown-billing-still-enabled']);
const classes = new Set(['Error', 'TypeError', 'RangeError', 'AbortError', 'HttpsError']);
export const safeCapacityFailure = error => error ? {
  reason: reasons.has(error.message) ? error.message : 'capacity-provider-or-runtime-failure',
  errorClass: classes.has(error.name) ? error.name : 'Error',
} : null;
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const counts = (value, names) => value ? Object.fromEntries(names.map(name => [name, integer(value[name])])) : null;

export function capacityStageDiagnostic(manifest, { phase, primaryFailure = null, cleanupFailure = null,
  transport, identity, reservations, measuredStarted = false, cleanupComplete = false } = {}) {
  const methods = new Set(['response', 'rejected-response', 'transport-or-parse-failed', 'unknown']);
  const attempts = Array.isArray(transport?.attempts) ? transport.attempts.map(value => {
    const row = value && typeof value === 'object' ? value : {};
    return {
    endpoint: capacityEndpoints.includes(row.endpoint) ? row.endpoint : 'unknown',
    startedAt: integer(row.startedAt), completedAt: integer(row.completedAt),
    elapsedMs: Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0 ? Math.round(row.elapsedMs * 100) / 100 : null,
    status: Number.isInteger(row.status) && row.status >= 100 && row.status <= 599 ? row.status : null,
    outcome: methods.has(row.outcome) ? row.outcome : 'unknown', responseBytes: integer(row.responseBytes),
  }; }) : [];
  return { kind: 'capacity-stage-diagnostic', manifestDigest: manifest.digest, source: manifest.source,
    phase: ['preparing', 'seeding', 'measuring', 'recovery', 'measured', 'stopped', 'cleanup'].includes(phase) ? phase : 'unknown',
    measuredStarted: measuredStarted === true, cleanupComplete: cleanupComplete === true,
    primaryFailure: safeCapacityFailure(primaryFailure), cleanupFailure: safeCapacityFailure(cleanupFailure),
    transport: transport ? { ...counts(transport, ['requests', 'requestBytes', 'responseBytes', 'wireReadsReserved', 'wireWrites']), attempts } : null,
    identity: counts(identity, ['wireRequests', 'signings', 'signins', 'lookups', 'refreshes', 'appchecks']),
    reservations: counts(reservations, ['attempts', 'measureAttempts', 'lifecycleAttempts', ...unitNames]),
    cloudCapacityVerified: false };
}
