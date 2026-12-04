// Read-only provenance for the exact resources retained by the original run.
// This metadata grants no transport authority or right to mutate old history.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const n = '256947301604', p = 'shoutout-capacity-20261201', check = (ok, code) => { if (!ok) throw Error(code); };
const buildName = value => typeof value === 'string' &&
  new RegExp(`^projects/(?:${p}|${n})/locations/(?:europe-west3|global)/builds/[a-f0-9-]{20,50}$`).test(value);
const verifyDigest = value => { const { digest, ...body } = value ?? {};
  check(typeof digest === 'string' && digest === hash(body), 'capacity-live-legacy-invalid-digest'); };

export function validateCapacityK6LiveLegacyResources(value) {
  check(value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).sort().join() === 'appId,builds,evidenceDigest' &&
    typeof value.appId === 'string' && new RegExp(`^1:${n}:web:[a-f0-9]{20,40}$`).test(value.appId) &&
    typeof value.evidenceDigest === 'string' && /^[a-f0-9]{64}$/.test(value.evidenceDigest) &&
    Array.isArray(value.builds) && value.builds.length === 8 && Object.keys(value.builds).length === 8 &&
    Object.keys(value.builds).every((key, index) => key === String(index)) &&
    value.builds.every(buildName) && new Set(value.builds).size === 8 &&
    hash(value.builds) === hash([...value.builds].sort()), 'capacity-live-legacy-resource-shape');
  return structuredClone(value);
}

export function createCapacityK6LiveLegacyResources(originalDirectory) {
  const files = ['installation.json', 'manifest.json', 'plan.json', 'build-cost.json', 'teardown-resources.json'];
  const values = {}, inputs = files.map(file => {
    const path = resolve(originalDirectory, file), raw = readFileSync(path);
    const { checksum, ...value } = JSON.parse(raw.toString('utf8'));
    check(checksum === hash(value), 'corrupt-checkpoint');
    values[file] = value; // Validate exactly the bytes whose SHA is recorded.
    return { file, sha256: createHash('sha256').update(raw).digest('hex') };
  });
  const installation = values['installation.json'], manifest = values['manifest.json'], plan = values['plan.json'],
    costs = values['build-cost.json'], teardown = values['teardown-resources.json'];
  verifyDigest(manifest); verifyDigest(plan);
  check(/^[a-f0-9]{40}$/.test(installation.source ?? '') && installation.source === manifest.source &&
    installation.source === plan.source && installation.source === costs.source && installation.planDigest === plan.digest &&
    installation.private?.appId === manifest.appId && teardown.digest === manifest.digest &&
    teardown.complete === true && teardown.billingDisabled === true && teardown.preflight &&
    Array.isArray(teardown.preflight.builds) && teardown.preflight.builds.length === 8,
  'capacity-live-legacy-resource-provenance');
  const names = Object.keys(costs.builds ?? {}).sort(), expected = [...capacityEndpoints].sort();
  check(hash(names) === hash(expected) && Array.isArray(costs.created) &&
    hash([...costs.created].sort()) === hash(expected), 'capacity-live-legacy-build-cost-provenance');
  // capacityFinishedBuildCost only publishes these normalized records after a
  // SUCCESS response. Cross-bind all eight to the completed teardown inventory.
  const builds = names.map(name => {
    const row = costs.builds[name];
    check(buildName(row?.name) && Number.isSafeInteger(row.elapsedMillis) && row.elapsedMillis >= 0 &&
      Number.isFinite(row.czkUpper) && row.czkUpper > 0, 'capacity-live-legacy-build-cost-provenance');
    return row.name;
  }).sort();
  check(hash(builds) === hash([...teardown.preflight.builds].sort()), 'capacity-live-legacy-build-inventory-mismatch');
  const evidence = { v: 1, kind: 'capacity-original-resource-evidence', source: installation.source, files: inputs };
  const resources = validateCapacityK6LiveLegacyResources({ appId: installation.private.appId, builds, evidenceDigest: hash(evidence) });
  return { resources, evidence };
}
