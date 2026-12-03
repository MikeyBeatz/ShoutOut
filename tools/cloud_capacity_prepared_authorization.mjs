// Local evidence only. Existing live adapters explicitly refuse mock manifests.
import { validateCapacityManifest, verifyCapacityDigest, digestCapacity, requireCapacity as check } from './cloud_capacity_core.mjs';
import { validateCapacityAdmission } from './cloud_capacity_admission.mjs';
import { validateCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';

export function createCapacityPreparedAuthorization(manifest, admission, definition) {
  validateCapacityManifest(manifest); validateCapacityAdmission(admission, manifest);
  validateCapacityCampaignDefinition(definition);
  check(manifest.v === 2 && manifest.mock === true && definition.digest === manifest.run.campaignDigest &&
    definition.source === manifest.source && definition.runId === manifest.run.id, 'capacity-prepared-local-binding');
  return digestCapacity({ v: 1, kind: 'capacity-local-next-run', manifestDigest: manifest.digest,
    source: manifest.source, runId: manifest.run.id, campaignDigest: definition.digest, admissionDigest: admission.digest,
    localOnly: true, liveAuthorized: false, executionAllowed: false, operationCeilingMicros: 330000000 });
}

export function validateCapacityPreparedAuthorization(value, manifest, admission, definition) {
  verifyCapacityDigest(value);
  check(value.digest === createCapacityPreparedAuthorization(manifest, admission, definition).digest,
    'capacity-prepared-authorization-changed');
  return value;
}
