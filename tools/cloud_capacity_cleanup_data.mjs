// Only the freshly created isolated database and its single synthetic cohort.
// Metadata queries deliberately exclude bodies, contacts, proofs and credentials.
import { capacityProjectId as p } from '../functions/capacity_profile.js';
import { capacityLive100SlotCount } from '../functions/capacity_run_admission.js';
import { capacityDatabaseIdentity, capacityDatabaseConfigurationDigest, capacityRestValue, capacityInitialDocuments } from './cloud_capacity_installation.mjs';
import { validateCapacityManifest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { isCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { existsSync } from 'node:fs';

const database = `projects/${p}/databases/(default)`, root = database + '/documents';
const roots = new Set(['capacityControl', 'capacityWorkload', 'capacityReadUploads', 'archiveIdentityAccounts', 'archiveIdentityBindings', 'archiveIdentityCurrent',
  'contentLifecycleArchive', 'contentLifecycleControl', 'contentLifecycleThreads', 'feedIndexControl', 'feedIndexGenerations', 'feedNewsControl',
  'maintenanceState', 'moderationCases', 'moderationQueueControl', 'publicProfiles', 'rateLimits', 'reports', 'serverOperations', 'shouts', 'users']);
const children = { users: ['legal', 'notifications', 'readState', 'readBuckets'], shouts: ['comments', 'reactions', 'saves'],
  feedIndexGenerations: ['cells', 'nodes', 'publicStates', 'publicationHeads', 'retiredRoots'], moderationCases: ['members'], rateLimits: ['actions'] };
const fields = ['authorId', 'userId', 'reporterId', 'subjectUserIds', 'sourcePath', 'threadId', 'shoutId', 'capacityManifest', 'capacitySource',
  'syntheticFixture', 'source', 'mode', 'v', 'revision', 'published', 'comments', 'reports'];
export const capacityCleanupMetadataFields = Object.freeze([...fields]);
const liveFields = ['kind', 'protocol', 'project', 'appId', 'runId', 'manifestDigest', 'uidPrefix', 'uids', 'openedAt', 'deadlineAt',
  'digest', 'runDigest', 'uid', 'preflight', 'measuredSlots', 'seedSlots'];
export const capacityCleanupMetadataFieldsFor = manifest => isCapacityK6LiveScope(manifest) ? [...new Set([...fields, ...liveFields])] : [...fields];
const allowedRoots = manifest => isCapacityK6LiveScope(manifest) ? new Set([...roots, 'capacityRuns']) : roots;
export function decodeCapacityRestValue(value) {
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decodeCapacityRestValue);
  if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([k, v]) => [k, decodeCapacityRestValue(v)]));
  if ('timestampValue' in value) return value.timestampValue;
  return null;
}
const dataOf = doc => Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, v]) => [k, decodeCapacityRestValue(v)]));
const compareReferences = (a, b) => {
  const left = a.split('/'), right = b.split('/');
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const compared = Buffer.compare(Buffer.from(left[i]), Buffer.from(right[i])); if (compared) return compared;
  }
  return left.length - right.length;
};

export function verifyCapacityCleanupDocument(manifest, ownership, doc, databaseCreatedAt) {
  check(doc?.name?.startsWith(root + '/'), 'capacity-cleanup-foreign-database');
  const path = doc.name.slice(root.length + 1), parts = path.split('/'), users = new Set(ownership.users), owned = new Set(ownership.paths);
  const live = isCapacityK6LiveScope(manifest);
  check(allowedRoots(manifest).has(parts[0]) && parts.length % 2 === 0 && (parts.length === 2 || parts.length === 4 &&
    (children[parts[0]]?.includes(parts[2]) || live && parts[0] === 'capacityRuns' && parts[2] === 'viewers')),
  'capacity-cleanup-foreign-schema');
  if (doc.createTime !== undefined) check(Date.parse(doc.createTime) >= Date.parse(databaseCreatedAt), 'capacity-cleanup-preexisting-document');
  const d = dataOf(doc);
  if (parts[0] === 'capacityRuns') {
    check(live && manifest.expectedRun && parts[1] === manifest.runId, 'capacity-cleanup-live-run-binding');
    if (parts.length === 2) check(hash(d) === hash(manifest.expectedRun), 'capacity-cleanup-live-run-proof');
    else {
      const account = manifest.uids.indexOf(parts[3]), max = account < 0 ? 0 : capacityLive100SlotCount(account);
      const slots = (value, limit) => Array.isArray(value) && Object.keys(value).length === value.length && value.length <= limit &&
        Array.from({ length: value.length }, (_, index) => Number.isSafeInteger(value[index]) && value[index] >= 0 && value[index] < limit &&
          (index === 0 || value[index - 1] < value[index])).every(Boolean);
      check(account >= 0 && Object.keys(d).sort().join() === 'measuredSlots,preflight,runDigest,seedSlots,uid,v' &&
        d.v === 1 && d.uid === parts[3] && d.runDigest === manifest.serverEnvelopeDigest && typeof d.preflight === 'boolean' &&
        slots(d.measuredSlots, max) && slots(d.seedSlots, 2), 'capacity-cleanup-live-viewer-binding');
    }
  }
  for (const key of ['authorId', 'userId', 'reporterId']) if (d[key] !== undefined) check(users.has(d[key]), 'capacity-cleanup-foreign-owner');
  if (d.subjectUserIds !== undefined) check(Array.isArray(d.subjectUserIds) && d.subjectUserIds.length > 0 && d.subjectUserIds.every(uid => users.has(uid)), 'capacity-cleanup-foreign-subject');
  if (d.sourcePath !== undefined) check(owned.has(d.sourcePath), 'capacity-cleanup-unowned-source');
  for (const key of ['threadId', 'shoutId']) if (d[key] !== undefined) check(owned.has('shouts/' + d[key]), 'capacity-cleanup-unowned-thread');
  if (['users', 'publicProfiles', 'rateLimits', 'archiveIdentityCurrent', 'capacityReadUploads'].includes(parts[0])) check(users.has(parts[1]), 'capacity-cleanup-foreign-user');
  if (parts[0] === 'shouts') {
    check(owned.has(parts.slice(0, parts[2] === 'comments' ? 4 : 2).join('/')), 'capacity-cleanup-unregistered-content');
    if (parts.length === 2 || parts[2] === 'comments') check(users.has(d.authorId), 'capacity-cleanup-source-author-required');
    if (['saves', 'reactions'].includes(parts[2])) check(users.has(parts[3]), 'capacity-cleanup-foreign-interaction');
  }
  if (parts[0] === 'reports') check(owned.has(path) && users.has(d.reporterId), 'capacity-cleanup-unregistered-report');
  if (parts[0] === 'contentLifecycleArchive') check(owned.has(d.sourcePath) && d.subjectUserIds?.length, 'capacity-cleanup-archive-binding-required');
  if (parts[0] === 'contentLifecycleThreads') check(owned.has('shouts/' + parts[1]), 'capacity-cleanup-foreign-thread');
  if (parts[0] === 'feedIndexGenerations') check(['feed-v1', 'feed-v2', 'feed-v3'].includes(parts[1]), 'capacity-cleanup-foreign-generation');
  if (['users', 'publicProfiles'].includes(parts[0]) && parts.length === 2) check(d.capacityManifest === manifest.digest &&
    d.capacitySource === manifest.source && d.syntheticFixture === true, 'capacity-cleanup-profile-manifest-required');
  return { path, data: d, updateTime: doc.updateTime ?? null };
}

export async function inventoryCapacityCleanupData(manifest, ownership, originalDatabase, request, { controlMode = 'paused' } = {}) {
  validateCapacityManifest(manifest);
  check(ownership.digest === manifest.digest && ownership.users?.length === 100 && ownership.paths?.length <= 213 &&
    originalDatabase?.name === database && ['paused', 'active'].includes(controlMode), 'capacity-cleanup-binding-required');
  if (isCapacityK6LiveScope(manifest)) check(new Set(ownership.users).size === 100 &&
    ownership.users.every(uid => manifest.uids.includes(uid)), 'capacity-cleanup-live-cohort-binding');
  const ok = reply => { check(reply.status === 200, 'capacity-cleanup-inventory-failed'); return reply.data; };
  const databaseMetadata = ok(await request('database', 'GET', '/v1/' + database)), db = capacityDatabaseIdentity(databaseMetadata);
  check(db.uid === originalDatabase.uid && db.createTime === originalDatabase.createTime, 'capacity-cleanup-database-recreated');
  const collections = ok(await request('collections', 'POST', '/v1/' + root + ':listCollectionIds', { pageSize: 50 }));
  check(!collections.nextPageToken && (collections.collectionIds ?? []).every(name => allowedRoots(manifest).has(name)), 'capacity-cleanup-foreign-root');
  const records = new Map(), query = async () => {
    let after;
    for (let page = 0; page < 450; page++) {
      // CollectionSelector.collectionId is intentionally omitted: select every
      // descendant collection, including undeclared/orphan/deeper collections.
      // A whitelist of group names alone cannot prove a whole database is owned.
      const structuredQuery = { select: { fields: ['__name__', ...capacityCleanupMetadataFieldsFor(manifest)].map(fieldPath => ({ fieldPath })) }, from: [{ allDescendants: true }],
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: 50,
        ...(after ? { startAt: { values: [{ referenceValue: after }], before: false } } : {}) };
      const response = ok(await request('query-all-metadata', 'POST', '/v1/' + root + ':runQuery', { structuredQuery }));
      check(Array.isArray(response), 'capacity-cleanup-query-response');
      const docs = response.filter(row => row.document).map(row => row.document);
      check(docs.length <= 50 && docs.every(doc => !after || compareReferences(doc.name, after) > 0), 'capacity-cleanup-query-continuation');
      for (const doc of docs) {
        const row = verifyCapacityCleanupDocument(manifest, ownership, doc, db.createTime);
        check(!records.has(row.path), 'capacity-cleanup-duplicate-path'); records.set(row.path, row);
      }
      if (docs.length < 50) return;
      after = docs.at(-1).name;
    }
    throw Error('capacity-cleanup-inventory-overflow');
  };
  await query();
  const control = records.get('capacityControl/current');
  check(control?.data.source === manifest.source && control.data.mode === controlMode, 'capacity-cleanup-writers-not-paused');
  if (isCapacityK6LiveScope(manifest) && (controlMode === 'active' || control.data.protocol !== undefined)) {
    check(manifest.expectedRun && records.has('capacityRuns/' + manifest.runId) && control.data.protocol === 'live100-v1' &&
      control.data.runId === manifest.runId && control.data.manifestDigest === manifest.digest &&
      control.data.runDigest === manifest.serverEnvelopeDigest, 'capacity-cleanup-live-control-binding');
  }
  const all = [...records.values()], count = pattern => all.filter(row => pattern.test(row.path)).length;
  const publications = count(/^shouts\/[^/]+$/), comments = count(/^shouts\/[^/]+\/comments\/[^/]+$/), reports = count(/^reports\/[^/]+$/);
  check(publications <= 202 && comments <= 10 && reports <= 1, 'capacity-cleanup-dataset-overflow');
  const ledger = records.get('capacityWorkload/current')?.data;
  check(ledger?.source === manifest.source && ledger.published === publications && ledger.comments === comments && ledger.reports === reports,
    'capacity-cleanup-ledger-mismatch');
  return { manifestDigest: manifest.digest, database: db, databaseConfigurationDigest: capacityDatabaseConfigurationDigest(databaseMetadata), documents: records.size, publications, comments, reports,
    metadataDigest: hash(all), schema: 'approved-capacity-writers', fullHierarchyVerified: true,
    controlMode, writersPaused: controlMode === 'paused',
    hierarchyQuery: { allDescendants: true, collectionIdOmitted: true }, roots: [...(collections.collectionIds ?? [])].sort() };
}

// Before importing Auth/cohort data, an interrupted installer can contain only
// its initial controls. Never adopt arbitrary content merely because no cohort
// checkpoint exists. The global query also sees unexpected/orphan descendants.
export async function inventoryCapacityBootstrapData(manifest, originalDatabase, request) {
  validateCapacityManifest(manifest);
  const allowed = new Set(capacityInitialDocuments(manifest.source).map(write => write.update.name));
  allowed.add(root + '/feedNewsControl/current');
  allowed.add(root + '/feedIndexGenerations/feed-v3/publicationHeads/_control');
  if (isCapacityK6LiveScope(manifest) && manifest.expectedRun) allowed.add(root + '/capacityRuns/' + manifest.runId);
  const actual = await request('bootstrap-database', 'GET', '/v1/' + database);
  check(actual.status === 200, 'capacity-bootstrap-database-observation-required');
  const db = capacityDatabaseIdentity(actual.data);
  check(db.uid === originalDatabase.uid && db.createTime === originalDatabase.createTime, 'capacity-bootstrap-database-recreated');
  const reply = await request('bootstrap-all-metadata', 'POST', '/v1/' + root + ':runQuery', { structuredQuery: {
    select: { fields: ['__name__', ...capacityCleanupMetadataFieldsFor(manifest)].map(fieldPath => ({ fieldPath })) }, from: [{ allDescendants: true }],
    orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: 50 } });
  check(reply.status === 200 && Array.isArray(reply.data), 'capacity-bootstrap-complete-inventory-required');
  const docs = reply.data.filter(row => row.document).map(row => row.document);
  check(docs.length <= allowed.size && docs.every(doc => allowed.has(doc.name)) && new Set(docs.map(doc => doc.name)).size === docs.length,
    'capacity-bootstrap-unexpected-data');
  for (const doc of docs) {
    const data = dataOf(doc);
    check(!doc.createTime || Date.parse(doc.createTime) >= Date.parse(originalDatabase.createTime), 'capacity-bootstrap-preexisting-data');
    check(data.source === undefined || data.source === manifest.source, 'capacity-bootstrap-foreign-source');
    if (isCapacityK6LiveScope(manifest) && doc.name === root + '/capacityRuns/' + manifest.runId)
      check(hash(data) === hash(manifest.expectedRun), 'capacity-bootstrap-live-run-proof');
    if (doc.name === root + '/capacityControl/current') check(data.mode === 'paused', 'capacity-bootstrap-writers-not-paused');
    if (doc.name === root + '/capacityWorkload/current') check(data.published === 0 && data.comments === 0 && data.reports === 0,
      'capacity-bootstrap-cohort-already-started');
  }
  return { manifestDigest: manifest.digest, database: db, databaseConfigurationDigest: capacityDatabaseConfigurationDigest(actual.data), documents: docs.length, publications: 0, comments: 0, reports: 0,
    metadataDigest: hash(docs), fullHierarchyVerified: true, writersPaused: true, unseededBootstrapOnly: true };
}

// Pause is CAS protected and may be resumed by observing exactly its resulting
// value. No uncertain write is blindly repeated. The root operator calls the
// inventory above before a conditional database delete.
export async function pauseCapacityWriters(manifest, request, wait = ms => new Promise(ok => setTimeout(ok, ms))) {
  const path = '/v1/' + root + '/capacityControl/current', before = await request('control-before', 'GET', path);
  check(before.status === 200, 'capacity-cleanup-control-missing'); const d = dataOf(before.data);
  check(d.source === manifest.source && ['active', 'paused'].includes(d.mode) && Number.isSafeInteger(d.revision), 'capacity-cleanup-control-mismatch');
  if (d.mode === 'active') {
    const change = await request('control-pause', 'POST', '/v1/' + root + ':commit', { writes: [{
      update: { name: root + '/capacityControl/current', fields: { mode: capacityRestValue('paused'), revision: capacityRestValue(d.revision + 1) } },
      updateMask: { fieldPaths: ['mode', 'revision'] }, currentDocument: { updateTime: before.data.updateTime },
    }] });
    check(change.status === 200, 'capacity-cleanup-pause-not-confirmed');
  }
  await wait(15000);
  const after = await request('control-after', 'GET', path), result = dataOf(after.data ?? {});
  check(after.status === 200 && result.source === manifest.source && result.mode === 'paused', 'capacity-cleanup-pause-lost');
  return { source: manifest.source, updateTime: after.data.updateTime, drainedMillis: 15000 };
}

export async function deleteCapacityOwnedDatabase(manifest, originalDatabase, inventory, port, escrow, file) {
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, attempted: false, complete: false };
  check(state.digest === manifest.digest && inventory.manifestDigest === manifest.digest &&
    inventory.fullHierarchyVerified === true && inventory.writersPaused === true &&
    inventory.database.uid === originalDatabase.uid && inventory.database.createTime === originalDatabase.createTime,
    'capacity-cleanup-database-proof-required');
  const save = () => writeCapacityCheckpoint(file, state); save();
  const request = async (label, method, path) => escrow.request(hash({ manifest: manifest.digest, label, request: port.summary().requests }),
    () => port.request({ id: 'cleanup-db/' + port.summary().requests + '/' + label, api: 'firestore', method, path }));
  const current = await request('observe', 'GET', '/v1/' + database);
  if (current.status === 404) { check(state.attempted, 'capacity-cleanup-unexpected-missing-database'); state.complete = true; save(); return { complete: true }; }
  const actual = capacityDatabaseIdentity(current.data);
  check(current.status === 200 && actual.uid === originalDatabase.uid && actual.createTime === originalDatabase.createTime &&
    actual.etag === inventory.database.etag, 'capacity-cleanup-database-changed');
  check(!state.attempted, 'capacity-cleanup-database-reconcile-required');
  state.attempted = true; save();
  const reply = await request('delete', 'DELETE', '/v1/' + database + '?etag=' + encodeURIComponent(actual.etag));
  check(reply.status >= 200 && reply.status < 300 && !reply.data?.error, 'capacity-cleanup-database-delete-unconfirmed');
  // DELETE is asynchronous. A fresh404, checked by the root operator after the
  // recorded operation completes, is required before complete can become true.
  state.operation = reply.data?.name ?? null; save(); return { complete: false, operation: state.operation };
}
