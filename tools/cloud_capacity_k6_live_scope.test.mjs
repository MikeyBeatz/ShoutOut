import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, openCapacityK6LivePrepaid,
  createCapacityK6LiveBootstrapAuthorization, createCapacityK6LiveAuthorization, createCapacityK6LiveCleanupAuthorization,
  validateCapacityK6LiveAuthorization, capacityK6LiveSeed } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveScope, isCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { validateCapacityManifest, createCapacityManifest, capacityViewerId } from './cloud_capacity_core.mjs';
import { createCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { capacityCohortRecords } from './cloud_capacity_cohort.mjs';
import { createCapacityWriteRegistry } from './cloud_capacity_registry.mjs';
import { capacityRestValue } from './cloud_capacity_installation.mjs';
import { inventoryCapacityCleanupData, inventoryCapacityBootstrapData, verifyCapacityCleanupDocument,
  capacityCleanupMetadataFields, capacityCleanupMetadataFieldsFor } from './cloud_capacity_cleanup_data.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', base = `projects/${p}/databases/(default)`, root = base + '/documents';
const appId = '1:256947301604:web:0123456789abcdef01234567';
const database = { name: base, uid: 'original-uid', createTime: '2026-12-01T10:00:00Z', etag: 'etag',
  locationId: 'europe-west3', databaseEdition: 'STANDARD', type: 'FIRESTORE_NATIVE' };
function fixture(t) {
  const f = createCapacityPreparedFixture({ deferCampaign: true }), profile = createCapacityK6Profile({
    source: f.definition.source, runId: f.definition.runId }, hash);
  const definition = createCapacityK6LiveDefinition(profile, f.definition, { projectId: p, projectNumber: '256947301604',
    ci: { headSha: profile.source, status: 'completed', conclusion: 'success', mode: 'full',
      url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345' },
    pricingDigest: '1'.repeat(64), inventoryDigest: '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) });
  const handles = [], prepaid = initializeCapacityK6LivePrepaid(definition); handles.push(prepaid);
  const proof = prepaid.claim(), bootstrap = createCapacityK6LiveBootstrapAuthorization(definition, prepaid, proof),
    envelope = capacityK6LiveServerEnvelope({ source: bootstrap.source, appId, runId: bootstrap.runId,
      manifestDigest: definition.digest, uidPrefix: bootstrap.uidPrefix, uids: bootstrap.uids, openedAt: prepaid.summary().fundedAt }),
    cap = createCapacityK6LiveAuthorization(definition, prepaid, proof, { appId, serverEnvelopeDigest: envelope.run.digest }),
    scope = createCapacityK6LiveScope(cap, prepaid);
  t.after(async () => { for (const h of handles) h.close(); await f.dispose(); });
  return { ...f, profile, definition, prepaid, proof, bootstrap, cap, scope, envelope,
    reopen() { const h = openCapacityK6LivePrepaid(definition); handles.push(h); return h; } };
}
const doc = (path, fields) => ({ name: root + '/' + path, fields: capacityRestValue(fields).mapValue.fields,
  createTime: '2026-12-01T10:01:00Z', updateTime: '2026-12-01T10:02:00Z' });
function dataFixture(f) {
  const uid = f.scope.uids[0], ownership = { digest: f.scope.digest, users: [...f.scope.uids], paths: ['shouts/owned'] }, queries = [];
  const docs = [doc('capacityControl/current', { ...f.envelope.control, mode: 'paused', revision: 2 }),
    doc('capacityWorkload/current', { source: f.scope.source, published: 1, comments: 0, reports: 0 }),
    doc('capacityRuns/' + f.scope.runId, f.envelope.run),
    doc('capacityRuns/' + f.scope.runId + '/viewers/' + uid, { v: 1, uid, runDigest: f.envelope.run.digest,
      preflight: true, measuredSlots: [0, 1], seedSlots: [0, 1] }),
    doc('shouts/owned', { authorId: uid }), doc('users/' + uid, { capacityManifest: f.scope.digest,
      capacitySource: f.scope.source, syntheticFixture: true })];
  const request = async (_label, _method, path, body) => {
    if (path === '/v1/' + base) return { status: 200, data: database };
    if (path.endsWith(':listCollectionIds')) return { status: 200, data: { collectionIds: [...new Set(docs.map(row => row.name.slice(root.length + 1).split('/')[0]))] } };
    assert(path.endsWith(':runQuery')); queries.push(body.structuredQuery);
    const after = body.structuredQuery.startAt?.values[0].referenceValue;
    return { status: 200, data: docs.filter(row => !after || row.name > after).sort((a, b) => a.name < b.name ? -1 : 1)
      .slice(0, 50).map(document => ({ document })) };
  };
  return { uid, ownership, docs, queries, request };
}

test('genuine v3 scope reuses exact old cohort resources and actual UID mapping without becoming a legacy permit', t => {
  const f = fixture(t), m = f.scope;
  assert.equal(isCapacityK6LiveScope(m), true); assert.equal(m.v, 3); assert.equal(m.digest, f.definition.digest);
  assert.equal(validateCapacityManifest(m), m); assert.throws(() => validateCapacityManifest(m, 'b'.repeat(40)), /source-mismatch/);
  for (let n = 0; n < 100; n++) assert.equal(capacityViewerId(m, n), f.cap.uids[n]);
  assert.throws(() => capacityViewerId(m, 100), /outside-manifest/);
  assert.equal(m.appId, appId); assert.equal(m.projectId, p); assert.equal(m.mock, false); assert.equal(m.transportAuthority, false);
  assert.equal(m.liveAuthorized, false); assert.equal(m.executionAllowed, false);
  assert.equal(m.resources.cpu, 1); assert.equal(m.resources.memory, '512MiB'); assert.equal(m.resources.concurrency, 8);
  assert.equal(m.resources.timeoutSeconds, 15); assert.equal(m.resources.minInstances, 0);
  assert.equal(Object.keys(m.resources.maxInstances).length, 8); assert.equal(m.resources.maxInstances.getFeedPage, 5);
  assert.equal(m.resources.initialShouts, 200); assert.equal(m.resources.authAccounts, 100); assert.equal(m.resources.scheduler, false);
  assert.equal(m.limits.reads, 10541850); assert.equal(m.limits.indexReadBatches, 12093); assert.equal(m.limits.costMicros, 330000000);
  assert.equal(m.deadlineAt, m.fundedAt + 1800000); assert.deepEqual(m.expectedRun, f.envelope.run);
  assert.throws(() => createCapacityLiveAuthorization(m, { pricingDigest: '1'.repeat(64), inventoryDigest: '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) }), /live-proof-required/);
  const rows = capacityCohortRecords(m); assert.equal(rows.length, 100); assert.equal(rows.flatMap(row => row.writes).length, 400);
  assert(rows.every((row, n) => row.uid === m.uids[n] && row.auth.email === row.uid + '@example.invalid'));
  assert.throws(() => { m.uids[0] = 'foreign'; }, TypeError); assert.throws(() => { m.resources.maxInstances.getFeedPage = 50; }, TypeError);
});

test('scope brand rejects plain copies/proxies and source or target rebinding; ordinary v1/v2 stay unchanged', t => {
  const f = fixture(t);
  for (const fake of [{ ...f.scope }, JSON.parse(JSON.stringify(f.scope)), new Proxy(f.scope, {})]) {
    assert.equal(isCapacityK6LiveScope(fake), false); assert.throws(() => validateCapacityManifest(fake), /capacity/);
    assert.throws(() => capacityViewerId(fake, 0), /genuine-required/);
  }
  assert.throws(() => createCapacityK6LiveScope({ ...f.cap }, f.prepaid), /genuine-capability/);
  assert.throws(() => createCapacityK6LiveScope(f.cap, { ...f.prepaid }), /genuine-authorization/);
  assert.throws(() => createCapacityK6LiveScope(f.cap, f.prepaid, { appId: appId.replace('0123', 'ffff') }), /target-rebind/);
  assert.throws(() => createCapacityK6LiveScope(f.bootstrap, f.prepaid, { appId }), /bootstrap-target/);
  const v1 = createCapacityManifest({ source: f.profile.source, mock: true }); assert.equal(validateCapacityManifest(v1), v1);
  assert.equal(capacityViewerId(v1, 0), 'cap_' + v1.digest.slice(0, 12) + '_0');
  const v2 = createCapacityManifest({ source: f.profile.source, mock: true, bounds: f.scope.bounds,
    run: { id: 'existing-local-v2', campaignDigest: '1'.repeat(64), admissionDigest: '2'.repeat(64) } });
  assert.equal(validateCapacityManifest(v2), v2); assert.equal(capacityViewerId(v2, 0), 'cap_' + v2.digest.slice(0, 12) + '_0');
});

test('legacy registry records the genuine new source scope and the real writer-derived fixture IDs', t => {
  const f = fixture(t), registry = createCapacityWriteRegistry(f.scope, resolve(f.directory, 'live-scope-registry.json')),
    seed = capacityK6LiveSeed(f.cap, 0, 1796256000);
  registry.record({ id: 'seed/0/0', endpoint: 'createShout', viewer: seed.uid,
    data: { expectedUserId: seed.uid, title: 'Synthetic capacity 0', text: 'Synthetic fixture.', categories: ['Dotaz'],
      durationMinutes: 1440, location: { latitude: 50.66, longitude: 14.03 }, idempotencyKey: seed.idempotencyKey } });
  const snapshot = registry.snapshot(); assert.equal(snapshot.digest, f.scope.digest); assert.equal(snapshot.users.length, 100);
  assert.deepEqual(snapshot.paths, ['shouts/' + seed.shoutId]); assert.equal(registry.summary().retainedText, false);
  assert.equal(seed.shoutId, createHash('sha256').update(seed.uid + '\n' + seed.idempotencyKey).digest('hex'));
});

test('post-STOP and reopened cleanup scopes retain the original UID/target/run proof and grant no workload', t => {
  const f = fixture(t); f.prepaid.stop('test-stop');
  assert.equal(validateCapacityManifest(f.scope), f.scope); // Metadata remains valid; transport independently checks live authority.
  assert.throws(() => createCapacityK6LiveScope(f.cap, f.prepaid), /active-owner/); f.prepaid.close();
  const reopened = f.reopen(), cleanup = createCapacityK6LiveCleanupAuthorization(f.definition, reopened), options = {
    appId, serverEnvelopeDigest: f.envelope.run.digest }, m = createCapacityK6LiveScope(cleanup, reopened, options);
  assert.equal(m.digest, f.scope.digest); assert.deepEqual(m.uids, f.scope.uids); assert.equal(m.authorizationStage, 'cleanup');
  assert.equal(m.serverEnvelopeDigest, f.scope.serverEnvelopeDigest); assert.deepEqual(m.expectedRun, f.scope.expectedRun);
  assert.throws(() => validateCapacityK6LiveAuthorization(cleanup, reopened), /genuine-authorization/);
  assert.throws(() => reopened.take({ phase: 'preflight', endpoint: 'getFeedPage', account: 0 }), /workload-resume-forbidden/);
  assert.throws(() => createCapacityK6LiveScope(cleanup, reopened, { appId }), /cleanup-target/);
  assert.throws(() => createCapacityK6LiveScope(cleanup, reopened, { ...options, serverEnvelopeDigest: 'f'.repeat(64) }), /envelope-proof/);
  assert.equal(createCapacityK6LiveScope(cleanup, reopened).expectedRun, null);
});

test('genuine new cleanup admits only one exact immutable capacityRuns root and its hundred owned viewer slots', async t => {
  const f = fixture(t), d = dataFixture(f), result = await inventoryCapacityCleanupData(f.scope, d.ownership, database, d.request);
  assert.equal(result.fullHierarchyVerified, true); assert.equal(result.documents, 6); assert.equal(result.publications, 1);
  assert(result.roots.includes('capacityRuns')); assert(!JSON.stringify(result).includes(d.uid));
  assert(d.queries.every(q => q.select.fields.some(field => field.fieldPath === 'runDigest') &&
    !q.select.fields.some(field => ['text', 'token', 'reason', 'idToken'].includes(field.fieldPath))));
  assert(capacityCleanupMetadataFieldsFor(f.scope).includes('measuredSlots'));
  assert(!capacityCleanupMetadataFields.includes('measuredSlots'));
  const checkDoc = row => verifyCapacityCleanupDocument(f.scope, d.ownership, row, database.createTime), runPath = 'capacityRuns/' + f.scope.runId;
  for (const row of [doc('capacityRuns/foreign-run', f.envelope.run), doc(runPath, { ...f.envelope.run, source: 'f'.repeat(40) }),
    doc(runPath, { ...f.envelope.run, manifestDigest: 'f'.repeat(64) }), doc(runPath, { ...f.envelope.run, digest: 'f'.repeat(64) }),
    doc(runPath + '/viewers/foreign-user', { v: 1, uid: 'foreign-user', runDigest: f.envelope.run.digest, preflight: false, measuredSlots: [], seedSlots: [] }),
    doc(runPath + '/unapproved/' + d.uid, {}), doc(runPath + '/viewers/' + d.uid + '/extra/orphan', {}),
    doc(runPath + '/viewers/' + d.uid, { v: 1, uid: d.uid, runDigest: 'f'.repeat(64), preflight: true, measuredSlots: [], seedSlots: [] }),
    doc(runPath + '/viewers/' + d.uid, { v: 1, uid: d.uid, runDigest: f.envelope.run.digest, preflight: true, measuredSlots: [0, 0], seedSlots: [] }),
    doc(runPath + '/viewers/' + d.uid, { v: 1, uid: d.uid, runDigest: f.envelope.run.digest, preflight: true, measuredSlots: [100], seedSlots: [] })])
    assert.throws(() => checkDoc(row), /capacity-cleanup/);
  await assert.rejects(inventoryCapacityCleanupData(f.scope, { ...d.ownership, users: Array(100).fill(d.uid) }, database, d.request), /live-cohort/);
});

test('bootstrap can inventory the already installed exact run root, never viewers, source content or an unknown run', async t => {
  const f = fixture(t), d = dataFixture(f); d.docs.splice(3); // Keep controls and the run, before any cohort/content.
  d.docs[1] = doc('capacityWorkload/current', { source: f.scope.source, published: 0, comments: 0, reports: 0 });
  assert.equal((await inventoryCapacityBootstrapData(f.scope, database, d.request)).documents, 3);
  const bootstrapScope = createCapacityK6LiveScope(f.bootstrap, f.prepaid);
  await assert.rejects(inventoryCapacityBootstrapData(bootstrapScope, database, d.request), /unexpected-data/);
  d.docs.push(doc('capacityRuns/' + f.scope.runId + '/viewers/' + d.uid, { v: 1, uid: d.uid, runDigest: f.envelope.run.digest,
    preflight: false, measuredSlots: [], seedSlots: [] }));
  await assert.rejects(inventoryCapacityBootstrapData(f.scope, database, d.request), /unexpected-data/);
  d.docs.pop(); d.docs[2] = doc('capacityRuns/' + f.scope.runId, { ...f.envelope.run, deadlineAt: f.envelope.run.deadlineAt + 1 });
  await assert.rejects(inventoryCapacityBootstrapData(f.scope, database, d.request), /live-run-proof/);
});

test('all100 viewer rows remain paged and active readiness requires the exact run/control binding', async t => {
  const f = fixture(t), d = dataFixture(f); d.docs.splice(3, 1);
  for (const uid of f.scope.uids) d.docs.push(doc('capacityRuns/' + f.scope.runId + '/viewers/' + uid,
    { v: 1, uid, runDigest: f.envelope.run.digest, preflight: true, measuredSlots: [], seedSlots: [0, 1] }));
  const result = await inventoryCapacityCleanupData(f.scope, d.ownership, database, d.request);
  assert.equal(result.documents, 105); assert.equal(d.queries.length, 3); assert(d.queries.slice(1).every(q => q.startAt));
  d.docs[0] = doc('capacityControl/current', { ...f.envelope.control, mode: 'active', revision: 1 });
  assert.equal((await inventoryCapacityCleanupData(f.scope, d.ownership, database, d.request, { controlMode: 'active' })).writersPaused, false);
  for (const control of [{ ...f.envelope.control, runDigest: 'f'.repeat(64) }, { ...f.envelope.control, manifestDigest: 'f'.repeat(64) },
    { source: f.scope.source, mode: 'active' }]) {
    d.docs[0] = doc('capacityControl/current', { ...control, mode: 'active' });
    await assert.rejects(inventoryCapacityCleanupData(f.scope, d.ownership, database, d.request, { controlMode: 'active' }), /live-control-binding/);
  }
});

test('old manifests never gain new run metadata projections, roots or descendants', async t => {
  const f = fixture(t), d = dataFixture(f), old = createCapacityManifest({ source: f.scope.source, mock: true }), ownership = {
    ...d.ownership, digest: old.digest };
  assert.deepEqual(capacityCleanupMetadataFieldsFor(old), capacityCleanupMetadataFields);
  assert.throws(() => verifyCapacityCleanupDocument(old, ownership, d.docs[2], database.createTime), /foreign-schema/);
  assert.throws(() => verifyCapacityCleanupDocument({ ...f.scope }, d.ownership, d.docs[3], database.createTime), /foreign-schema/);
  await assert.rejects(inventoryCapacityCleanupData(old, ownership, database, d.request), /foreign-root/);
  await assert.rejects(inventoryCapacityBootstrapData(old, database, d.request), /unexpected-data/);
});
