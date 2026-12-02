import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { planCapacityCloudInstallation } from './cloud_capacity_installation.mjs';
import { capacityCurrentIndexProfile, validateCapacityIndexSupplement, executeCapacityIndexSupplement } from './cloud_capacity_indexes.mjs';
import { verifyCapacityIndexes } from './cloud_capacity_readiness.mjs';
import { digestCapacity } from './cloud_capacity_core.mjs';
import { parseCapacityIndexCommand } from './cloud_capacity_index_command.mjs';

const p = 'shoutout-capacity-20261201', root = `projects/${p}/databases/(default)`, groups = root + '/collectionGroups/';
const readyIndex = (spec, i) => { const { collectionGroup, ...body } = spec; return { ...body, name: groups + collectionGroup + '/indexes/' + i, state: 'READY',
  fields: body.fields.at(-1).fieldPath === '__name__' ? body.fields : [...body.fields, { fieldPath: '__name__', order: body.fields.at(-1).order }] }; };
function fixture() {
  const binding = capacityManagementBinding({ dirty: '', commit: 'a'.repeat(40), ci: { headSha: 'a'.repeat(40), status: 'completed', conclusion: 'success',
    workflowName: 'Flutter checks', jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
  const base = planCapacityCloudInstallation(binding), profile = capacityCurrentIndexProfile(base), db = { name: root, uid: 'original-uid',
    createTime: '2026-12-02T06:51:40Z', etag: 'etag', databaseEdition: 'STANDARD', locationId: 'europe-west3' };
  const defaults = fieldPath => ['ASCENDING', 'DESCENDING', 'CONTAINS'].map(value => ({ queryScope: 'COLLECTION',
    fields: [{ fieldPath, ...(value === 'CONTAINS' ? { arrayConfig: value } : { order: value }) }], state: 'READY' }));
  const patches = profile.indexes.fieldOverrides.slice(26).map(field => {
    const name = groups + field.collectionGroup + '/fields/' + field.fieldPath;
    return { method: 'PATCH', resource: name, updateMask: 'indexConfig', before: { name, indexConfig: { usesAncestorConfig: true, indexes: defaults(field.fieldPath) } },
      body: { name, indexConfig: { indexes: field.indexes.map(index => ({ queryScope: index.queryScope, fields: [{ fieldPath: field.fieldPath,
        ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] })) } } };
  });
  const proposal = digestCapacity({ kind: 'proposed-capacity-current-index-supplement', projectId: p, projectNumber: '256947301604', payloadSource: base.source,
    basePlanDigest: base.digest, originalDatabase: structuredClone(db), ttlChanges: false, newCompositeCount: 23, newFieldOverrideCount: 52,
    creates: profile.indexes.indexes.slice(17).map(({ collectionGroup, ...body }) => ({ method: 'POST', resource: groups + collectionGroup + '/indexes', body })), patches });
  const fields = new Map(patches.map(action => [action.resource, structuredClone(action.before)])), composite = base.indexes.indexes.map(readyIndex);
  let state, failAt = null, failed = false, finish = true;
  const operations = new Set(), calls = [], waits = [];
  const port = { request: async r => {
    calls.push(r); capacityManagementRequest(binding, r.api, r.method, r.path, r.body, { operations });
    const path = r.path.split('?')[0].slice(4); let data;
    if (path === root) data = db;
    else if (path === groups + '-/indexes') { assert(!r.path.includes('pageSize')); data = { indexes: structuredClone(composite) }; }
    else if (r.method === 'POST' && path.endsWith('/indexes')) {
      composite.push(readyIndex({ ...r.body, collectionGroup: path.split('/').at(-2) }, composite.length));
      data = { name: root + '/operations/' + composite.length, done: false }; operations.add('firestore:' + data.name);
    } else if (r.method === 'PATCH') {
      assert.equal(r.path.split('?')[1], 'updateMask=indexConfig');
      fields.set(path, { ...structuredClone(r.body), indexConfig: { indexes: r.body.indexConfig.indexes.map(index => ({ ...index, state: 'READY' })) } });
      data = { name: root + '/operations/field-' + fields.size + '-' + calls.length, done: false }; operations.add('firestore:' + data.name);
    } else if (path.includes('/operations/')) data = { name: path, done: finish };
    else data = structuredClone(fields.get(path) ?? composite.find(row => row.name === path));
    if (r.method === failAt && !failed) { failed = true; throw Error('lost-reply'); }
    return { status: 200, data };
  } };
  const options = { approvedDigest: proposal.digest, save: value => { state = structuredClone(value); }, load: () => structuredClone(state), wait: async ms => { waits.push(ms); } };
  return { base, profile, proposal, db, calls, fields, composite, options, port, waits, fail: value => { failAt = value; }, finish: value => { finish = value; },
    load: options.load, run: () => executeCapacityIndexSupplement(proposal, base, port, options) };
}

test('combined profile preserves original plan and matches existing B4, lifecycle and archive definitions including actual Home query', () => {
  const f = fixture(); assert.equal(f.base.indexes.indexes.length, 17); assert.equal(f.base.indexes.fieldOverrides.length, 26);
  assert.equal(f.profile.indexes.indexes.length, 23); assert.equal(f.profile.indexes.fieldOverrides.length, 52);
  assert.equal(validateCapacityIndexSupplement(f.proposal, f.base, f.proposal.digest).digest, f.profile.digest);
  const home = readFileSync(new URL('../lib/src/home.dart', import.meta.url), 'utf8');
  assert(home.includes("where('status', isEqualTo: 'active')")); assert(home.includes("orderBy('createdAt', descending: true)"));
  assert(f.profile.indexes.indexes.some(index => index.collectionGroup === 'publicStates' && index.fields[0].fieldPath === 'status' &&
    index.fields[1].fieldPath === 'createdAt' && index.fields[1].order === 'DESCENDING'));
});

test('supplement uses the actual management parser, applies32 intents once and leaves full fresh readiness mandatory', async () => {
  const f = fixture(), result = await f.run(); assert.equal(result.ready, false); assert.equal(result.composites, 23);
  assert.equal(f.calls.filter(r => r.method !== 'GET').length, 32); await f.run();
  assert.equal(f.calls.filter(r => r.method !== 'GET').length, 32); assert(f.load().actions.every(row => row.complete));
  const baseFields = f.base.indexes.fieldOverrides.map(field => ({ name: groups + field.collectionGroup + '/fields/' + field.fieldPath,
    indexConfig: { indexes: field.indexes.map(index => ({ queryScope: index.queryScope, state: 'READY', fields: [{ fieldPath: field.fieldPath,
      ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] })) } }));
  assert.deepEqual(verifyCapacityIndexes(f.profile, { indexes: f.composite }, [...baseFields, ...f.fields.values()]),
    { composites: 23, fieldOverrides: 52, ttlEnabled: false });
});

for (const method of ['POST', 'PATCH']) test('lost ' + method + ' reply is positively reconciled without resending the mutation', async () => {
  const f = fixture(); f.fail(method); await assert.rejects(f.run(), /lost-reply/); await f.run();
  assert.equal(f.calls.filter(r => r.method !== 'GET').length, 32); assert(f.load().actions.some(row => row.recoveredResource));
});

test('pending operation resumes only bounded fresh polls, without new creates', async () => {
  const f = fixture(); f.finish(false); await assert.rejects(f.run(), /operation-unfinished/);
  assert.equal(f.calls.filter(r => r.path.includes('/operations/')).length, 80);
  assert.equal(f.waits.length, 80); assert(f.waits.every(ms => ms === 15000));
  f.finish(true); await f.run(); assert.equal(f.calls.filter(r => r.method !== 'GET').length, 32);
});

test('unknown create without a positive matching resource and failed LRO never become a retry or success', async () => {
  const f = fixture(); f.fail('POST'); await assert.rejects(f.run(), /lost-reply/); f.composite.pop();
  await assert.rejects(f.run(), /unknown-create-needs-evidence/);
  assert.equal(f.calls.filter(r => r.method !== 'GET').length, 1);
  const g = fixture(), original = g.port.request;
  g.port.request = async r => { const result = await original(r);
    return r.path.includes('/operations/') ? { status: 200, data: { done: true, error: { code: 13 } } } : result; };
  await assert.rejects(g.run(), /operation-unfinished/); assert(!g.load().actions.some(row => row.complete));
});

test('index command requires both release proofs, exact project/number/digest and a private payload build directory', () => {
  const args = ['indexes', '--project', p, '--project-number', '256947301604', '--payload-root', '/payload', '--directory', '/payload/build/live',
    '--payload-ci', '123', '--ci-run', '456', '--approved-digest', 'a'.repeat(64)];
  assert.equal(parseCapacityIndexCommand(args).action, 'indexes');
  for (const [option, value] of [['--project', 'shoutout-dev-46c81'], ['--project-number', '111111111111'], ['--payload-ci', 'none'],
    ['--approved-digest', 'bad'], ['--directory', '/payload-other/build/live']]) {
    const bad = [...args]; bad[bad.indexOf(option) + 1] = value; assert.throws(() => parseCapacityIndexCommand(bad), /capacity-index-command-/);
  }
  assert.throws(() => parseCapacityIndexCommand(args.slice(0, -2)), /usage/);
});

test('database replacement, foreign or duplicate indexes, changed field override and TTL refuse before first mutation', async () => {
  for (const change of [f => f.db.uid = 'replacement', f => f.composite.push(f.composite[0]),
    f => f.composite[0].name = f.composite[0].name.replace(p, 'foreign-project'),
    f => f.fields.get(f.proposal.patches[0].resource).indexConfig.usesAncestorConfig = false,
    f => f.fields.get(f.proposal.patches[0].resource).ttlConfig = { state: 'ACTIVE' }]) {
    const f = fixture(); change(f); await assert.rejects(f.run(), /capacity-index-/); assert.equal(f.calls.filter(r => r.method !== 'GET').length, 0);
  }
});

test('approved digest and exact write shapes reject altered targets, TTL and preservation of unexpected audit indexes', () => {
  const f = fixture(); assert.throws(() => validateCapacityIndexSupplement(f.proposal, f.base, '0'.repeat(64)), /supplement-binding/);
  for (const change of [x => x.projectId = 'shoutout-dev-46c81', x => x.creates[0].body.fields[1].order = 'ASCENDING',
    x => x.patches[0].body.ttlConfig = { state: 'ACTIVE' }, x => x.patches.at(-1).body.indexConfig.indexes.shift()]) {
    const { digest: _, ...data } = structuredClone(f.proposal); change(data); const bad = digestCapacity(data);
    assert.throws(() => validateCapacityIndexSupplement(bad, f.base, bad.digest), /capacity-index-/);
  }
});
