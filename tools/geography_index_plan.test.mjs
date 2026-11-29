import test from 'node:test';
import assert from 'node:assert/strict';
import { geographyIndexFields, planGeographyIndexes } from './geography_index_plan.mjs';
const project = 'shoutout-dev-46c81';
const snapshots = () => Object.fromEntries(geographyIndexFields.map(([c, f]) => [`${c}/fields/${f}`, { status: 200,
  data: { name: `projects/${project}/databases/(default)/collectionGroups/${c}/fields/${f}`, ttlConfig: { state: 'ACTIVE' },
    indexConfig: { usesAncestorConfig: true, indexes: [{ queryScope: 'COLLECTION', fields: [{ fieldPath: f, order: 'ASCENDING' }] }] } } }]));
test('nine geography field changes preserve TTL, require exact snapshots and install query indexes before exemptions', () => {
  const before = snapshots(), serialized = JSON.stringify(before), plan = planGeographyIndexes(project, before);
  assert.equal(plan.actions.length, 9); assert.equal(plan.changesTTL, false); assert.equal(plan.noCompositeIndexes, true);
  assert.deepEqual(plan.applicationPhases, ['query-fields-ready', 'wildcard-exemptions']);
  assert(plan.actions.slice(0, 4).every(a => a.body.indexConfig.indexes.length === 1));
  assert(plan.actions.slice(4).every(a => a.body.indexConfig.indexes.length === 0));
  for (const a of plan.actions) { assert.equal(a.updateMask, 'indexConfig'); assert.equal(a.body.ttlConfig, undefined); }
  assert.equal(JSON.stringify(before), serialized); assert.equal(plan.digest, planGeographyIndexes(project, before).digest);
  const ready = Object.fromEntries(plan.actions.map(a => [a.resource.split('/collectionGroups/')[1], { status: 200,
    data: { ...a.body, indexConfig: { indexes: a.body.indexConfig.indexes.map(i => ({ ...i, state: 'READY' })) } } }]));
  assert.equal(planGeographyIndexes(project, ready).ready, true);
  ready['geographyJobs/fields/nextAttemptAt'].data.indexConfig.indexes[0].state = 'CREATING';
  assert.equal(planGeographyIndexes(project, ready).ready, false);
  for (const invalid of [undefined, {}, { ...before, 'geographyJobs/fields/expiresAt': { status: 404 } }]) assert.throws(() => planGeographyIndexes(project, invalid));
  assert.throws(() => planGeographyIndexes('production', before));
  before['geographyJobs/fields/expiresAt'].data.indexConfig.usesAncestorConfig = false;
  before['geographyJobs/fields/expiresAt'].data.indexConfig.indexes = [];
  assert.throws(() => planGeographyIndexes(project, before), /foreign-override/);
});
