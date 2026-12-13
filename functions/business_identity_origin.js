// Immutable, non-contact provenance retained with a private identity claim.
// It records a present adoption, never a reconstructed historical approval.
import { Timestamp } from 'firebase-admin/firestore';
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const same = (a, b) => a instanceof Timestamp && b instanceof Timestamp && a.isEqual(b);
const after = (a, b) => a.seconds > b.seconds || a.seconds === b.seconds && a.nanoseconds > b.nanoseconds;
export function validBusinessAdoption(value) {
  return value?.schemaVersion === 1 && ['shoutout-dev-46c81', 'shoutout-rules-test'].includes(value.projectId) &&
    ['integration-seed', 'manual-approved'].includes(value.kind) &&
    ['planDigest', 'operationId', 'evidenceHash', 'originalIdentityHash', 'baseIdentityHash'].every(k => hex(value[k])) &&
    value.profileCreateTime instanceof Timestamp && value.adoptedAt instanceof Timestamp && !after(value.profileCreateTime, value.adoptedAt) &&
    Object.keys(value).sort().join(',') === 'adoptedAt,baseIdentityHash,evidenceHash,kind,operationId,originalIdentityHash,planDigest,profileCreateTime,projectId,schemaVersion';
}
export function businessIdentityProfileOriginMatches(claim, binding, profileCreateTime, projectId) {
  if (!(profileCreateTime instanceof Timestamp)) return false;
  if (claim?.adoption === undefined) return !after(binding.applicationCreateTime, profileCreateTime);
  const proof = claim.adoption;
  return validBusinessAdoption(proof) && proof.projectId === projectId && same(proof.profileCreateTime, profileCreateTime) &&
    !after(binding.authCreatedAt, profileCreateTime) && !after(binding.applicationCreateTime, proof.adoptedAt) &&
    (proof.kind === 'integration-seed' ? after(binding.applicationCreateTime, profileCreateTime) : !after(binding.applicationCreateTime, profileCreateTime));
}
