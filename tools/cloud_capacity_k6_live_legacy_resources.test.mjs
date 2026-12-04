import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';
import { createCapacityK6LiveLegacyResources, validateCapacityK6LiveLegacyResources } from './cloud_capacity_k6_live_legacy_resources.mjs';

const source = 'a'.repeat(40), n = '256947301604', appId = `1:${n}:web:` + 'b'.repeat(22);
const digest = value => ({ ...value, digest: hash(value) });
function fixture(t) {
  const directory = testCapacityFolder(t), plan = digest({ source }), manifest = digest({ source, appId }),
    builds = capacityEndpoints.map((_, i) => `projects/${n}/locations/europe-west3/builds/` + String(i).padStart(32, '0'));
  const values = { 'plan.json': plan, 'manifest.json': manifest,
    'installation.json': { source, planDigest: plan.digest, private: { appId, config: { apiKey: 'not-for-evidence' }, secretSeeds: 'never-copy' } },
    'build-cost.json': { source, created: [...capacityEndpoints], builds: Object.fromEntries(capacityEndpoints.map((name, i) =>
      [name, { name: builds[i], elapsedMillis: 1000, czkUpper: .1 }])) },
    'teardown-resources.json': { digest: manifest.digest, complete: true, billingDisabled: true, preflight: { builds } } };
  const save = name => write(resolve(directory, name), values[name]); Object.keys(values).forEach(save);
  return { directory, values, builds, save };
}

test('legacy resources bind all five sealed original captures without copying configuration or secrets', t => {
  const f = fixture(t), result = createCapacityK6LiveLegacyResources(f.directory);
  assert.deepEqual(result.resources, { appId, builds: [...f.builds].sort(), evidenceDigest: hash(result.evidence) });
  assert.equal(result.evidence.files.length, 5);
  for (const row of result.evidence.files) assert.equal(row.sha256,
    createHash('sha256').update(readFileSync(resolve(f.directory, row.file))).digest('hex'));
  assert(!JSON.stringify(result).includes('not-for-evidence')); assert(!JSON.stringify(result).includes('never-copy'));
  const cloned = validateCapacityK6LiveLegacyResources(result.resources); cloned.builds.pop(); assert.equal(result.resources.builds.length, 8);
});

test('legacy baseline rejects incomplete, foreign, duplicated or mismatched archived provenance', t => {
  for (const [file, mutate] of [
    ['installation.json', v => { v.source = 'c'.repeat(40); }],
    ['installation.json', v => { v.private.appId = `1:${n}:web:` + 'c'.repeat(22); }],
    ['teardown-resources.json', v => { v.complete = false; }],
    ['teardown-resources.json', v => { v.billingDisabled = false; }],
    ['teardown-resources.json', v => { v.preflight.builds[0] = v.preflight.builds[1]; }],
    ['build-cost.json', v => { delete v.builds.getFeedPage; }],
    ['build-cost.json', v => { v.builds.getFeedPage.elapsedMillis = -1; }],
    ['build-cost.json', v => { v.created.pop(); }],
  ]) {
    const f = fixture(t); mutate(f.values[file]); f.save(file);
    assert.throws(() => createCapacityK6LiveLegacyResources(f.directory), /legacy/);
  }
  const plain = fixture(t); writeFileSync(resolve(plain.directory, 'installation.json'), JSON.stringify(plain.values['installation.json']));
  assert.throws(() => createCapacityK6LiveLegacyResources(plain.directory), /checkpoint/);
});

test('legacy metadata exact shape never accepts arbitrary additional apps, builds or permissions', t => {
  const f = fixture(t), resources = createCapacityK6LiveLegacyResources(f.directory).resources;
  for (const mutate of [v => { v.other = true; }, v => { v.builds.push(v.builds[0]); },
    v => { v.builds[0] = v.builds[1]; }, v => { v.builds.reverse(); },
    v => { v.appId = v.appId.replace(n, '123456789012'); }, v => { v.evidenceDigest = 'bad'; }]) {
    const changed = structuredClone(resources); mutate(changed);
    assert.throws(() => validateCapacityK6LiveLegacyResources(changed), /resource-shape/);
  }
});
