import test from 'node:test';
import assert from 'node:assert/strict';
import { digestCapacity, capacityViewerId } from './cloud_capacity_core.mjs';
import { verifyCapacityIndexes, explainCapacityQuery, inspectCapacityReadiness } from './cloud_capacity_readiness.mjs';
import { testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { capacityRestValue } from './cloud_capacity_installation.mjs';

const root = 'projects/shoutout-capacity-20261201/databases/(default)';
function indexes() {
  const definition = { queryScope: 'COLLECTION', fields: [{ fieldPath: 'authorId', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }] };
  const plan = digestCapacity({ indexes: { indexes: [{ collectionGroup: 'shouts', ...definition }],
    fieldOverrides: [{ collectionGroup: 'private', fieldPath: 'text', indexes: [] }] } });
  const composite = { indexes: [{ name: root + '/collectionGroups/shouts/indexes/one', state: 'READY', ...definition,
    fields: [...structuredClone(definition.fields), { fieldPath: '__name__', order: 'DESCENDING' }] }] };
  const fields = [{ name: root + '/collectionGroups/private/fields/text', indexConfig: { indexes: [] } }];
  return { plan, composite, fields };
}
test('readiness compares complete ready index schemas including implicit document ID and disabled overrides without TTL', () => {
  const f = indexes(); assert.deepEqual(verifyCapacityIndexes(f.plan, f.composite, f.fields), { composites: 1, fieldOverrides: 1, ttlEnabled: false });
  for (const change of [x => x.composite.nextPageToken = 'more', x => x.composite.indexes[0].state = 'CREATING',
    x => x.composite.indexes[0].fields[1].order = 'ASCENDING', x => x.fields[0].indexConfig.usesAncestorConfig = true,
    x => x.fields[0].ttlConfig = { state: 'ACTIVE' }, x => x.composite.indexes.push(x.composite.indexes[0])]) {
    const bad = indexes(); change(bad); assert.throws(() => verifyCapacityIndexes(bad.plan, bad.composite, bad.fields), /capacity-ready-/);
  }
});
test('Explain admission requires actual provider execution counters and bounded metadata-only queries', async () => {
  const query = { from: [{ collectionId: 'cells' }], select: { fields: [{ fieldPath: '__name__' }] }, limit: 202 };
  let calls = 0;
  const port = { request: async r => { calls++; assert.equal(r.body.explainOptions.analyze, true);
    return { status: 200, data: [{ explainMetrics: { planSummary: { indexesUsed: [] }, executionStats: {
      readOperations: '202', debugStats: { index_entries_scanned: '202', documents_scanned: '202' } } } }] }; } };
  const proof = await explainCapacityQuery(port, root + '/documents', query, 'explain/cells'); assert.equal(proof.documentsScanned, 202);
  for (const bad of [{ ...query, limit: 0 }, { ...query, limit: -1 }, { ...query, limit: 203 }, { ...query, select: undefined },
    { ...query, select: { fields: [{ fieldPath: 'text' }] } }]) await assert.rejects(explainCapacityQuery(port, root + '/documents', bad, 'bad'), /query-scope/);
  await assert.rejects(explainCapacityQuery(port, root + '/documents-foreign', query, 'bad'), /query-scope/);
  assert.equal(calls, 1);
  for (const value of [{}, { explainMetrics: { planSummary: {}, executionStats: { readOperations: '1', debugStats: { index_entries_scanned: '1001', documents_scanned: '1' } } } }]) {
    await assert.rejects(explainCapacityQuery({ request: async () => ({ status: 200, data: [value] }) }, root + '/documents', query, 'bad'), /capacity-explain-/);
  }
});

test('connected readiness checks project incarnation, all Functions and the whole active metadata hierarchy before accepting a seed', async () => {
  const m = testCapacityManifest({ sessions: 100, projectNumber: '256947301604', appId: '1:256947301604:web:' + 'b'.repeat(22) });
  const db = { name: root, uid: 'original-uid', createTime: '2026-12-01T10:00:00Z', etag: 'etag', locationId: 'europe-west3', databaseEdition: 'STANDARD', type: 'FIRESTORE_NATIVE' };
  const artifact = digestCapacity({ source: m.source, projectId: m.projectId, projectNumber: m.projectNumber, appId: m.appId, uidPrefix: 'cap_' + m.digest.slice(0, 12) + '_' });
  const functions = capacityEndpoints.map(name => ({ name: `projects/${m.projectId}/locations/europe-west3/functions/${name}`, state: 'ACTIVE',
    buildConfig: { runtime: 'nodejs22', entryPoint: name }, serviceConfig: { availableMemory: '512Mi', availableCpu: '1', timeoutSeconds: 15,
      maxInstanceCount: name === 'getFeedPage' ? 5 : 2, maxInstanceRequestConcurrency: 8, serviceAccountEmail: `capacity-runtime@${m.projectId}.iam.gserviceaccount.com`,
      environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: m.source, SHOUTOUT_CAPACITY_PROJECT_NUMBER: m.projectNumber,
        SHOUTOUT_CAPACITY_APP_ID: m.appId, SHOUTOUT_CAPACITY_UID_PREFIX: artifact.uidPrefix,
        GCLOUD_PROJECT: m.projectId, FIREBASE_CONFIG: JSON.stringify({ projectId: m.projectId }) },
      secretEnvironmentVariables: [{ key: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY',
        secret: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY', projectId: m.projectId, version: '1' }] } }));
  const doc = (path, fields) => ({ name: root + '/documents/' + path, fields: capacityRestValue(fields).mapValue.fields });
  const docs = [doc('capacityControl/current', { source: m.source, mode: 'active' }), doc('capacityWorkload/current', { source: m.source, published: 1, comments: 0, reports: 0 }),
    doc('shouts/one', { authorId: capacityViewerId(m, 0) })];
  let projectNumber = m.projectNumber, calls = 0;
  const port = { summary: () => ({ requests: calls }), request: async r => { calls++;
    if (r.api === 'project') return { status: 200, data: { projectId: m.projectId, name: 'projects/' + projectNumber, state: 'ACTIVE' } };
    if (r.api === 'functions') return { status: 200, data: { functions } };
    if (r.path.endsWith('/databases')) return { status: 200, data: { databases: [db] } };
    if (r.path === '/v1/' + root) return { status: 200, data: db };
    if (r.path.endsWith(':listCollectionIds')) return { status: 200, data: { collectionIds: ['capacityControl', 'capacityWorkload', 'shouts'] } };
    assert(r.path.endsWith(':runQuery')); return { status: 200, data: docs.map(document => ({ document })) };
  } };
  const installation = { source: m.source, private: { appId: m.appId, database: db } }, plan = { source: m.source };
  const options = { ownership: { digest: m.digest, users: Array.from({ length: 100 }, (_, i) => capacityViewerId(m, i)), paths: ['shouts/one'] }, expectedPublications: 1, includeIndexes: false };
  const proof = await inspectCapacityReadiness(m, artifact, installation, plan, port, options);
  assert.equal(proof.ready, true); assert.equal(proof.data.writersPaused, false); assert.match(proof.evidenceDigest, /^[a-f0-9]{64}$/);
  projectNumber = '111111111111'; await assert.rejects(inspectCapacityReadiness(m, artifact, installation, plan, port, options), /project-number/);
  projectNumber = m.projectNumber; functions[0].serviceConfig.maxInstanceCount = 99;
  await assert.rejects(inspectCapacityReadiness(m, artifact, installation, plan, port, options), /resource-or-source/);
  functions[0].serviceConfig.maxInstanceCount = 5; docs.push(doc('users/foreign/hidden/data', {}));
  await assert.rejects(inspectCapacityReadiness(m, artifact, installation, plan, port, options), /foreign-schema/);
});
