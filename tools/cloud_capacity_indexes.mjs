// Supplemental index-only transition. The original installation and payload
// keep their own immutable source/digest; no TTL or data writes are accepted.
import { readFileSync } from 'node:fs';
import { capacityProjectId as p } from '../functions/capacity_profile.js';
import { capacityProjectNumber as n } from './cloud_capacity_live.mjs';
import { lifecycleCompositeIndexes, lifecycleIndexMaps } from './content_lifecycle_index_plan.mjs';
import { archiveIdentityCompositeIndexes } from './archive_identity_index_plan.mjs';
import { digestCapacity, verifyCapacityDigest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const root = `projects/${p}/databases/(default)`, groups = root + '/collectionGroups/';
const shape = row => ({ queryScope: row.queryScope, fields: row.fields?.filter(f => f.fieldPath !== '__name__') });
const specKey = row => hash({ collectionGroup: row.collectionGroup, ...shape(row) });
const fieldKey = row => row.collectionGroup + '/' + row.fieldPath;
const fieldSpecs = row => (row.indexConfig?.indexes ?? []).map(shape).map(hash).sort();
const noTtl = row => !row.ttlConfig || row.ttlConfig.state === 'DISABLED';
// The empty database's first index took roughly8 minutes in the actual
// installation. Coarse polling protects the unchanged750-request work budget.
const pollMs = 15000;

export function capacityCurrentIndexProfile(base) {
  verifyCapacityDigest(base);
  check(base.projectId === p && base.projectNumber === n && base.indexes?.indexes.length === 17 &&
    base.indexes.fieldOverrides.length === 26 && base.ttlChanges === false, 'capacity-index-base-profile-required');
  const b4 = JSON.parse(readFileSync(new URL('../docs/plans/feed/B4_CLIENT_INDEX_PLAN.json', import.meta.url), 'utf8'));
  const indexes = [...base.indexes.indexes];
  for (const row of [...b4.indexes, ...[...lifecycleCompositeIndexes, ...archiveIdentityCompositeIndexes].map(({ collection, ...spec }) =>
    ({ collectionGroup: collection, ...spec }))]) if (!indexes.some(index => specKey(index) === specKey(row))) indexes.push(row);
  const fieldOverrides = [...base.indexes.fieldOverrides, ...b4.fieldOverrides,
    ...lifecycleIndexMaps.map(([collectionGroup, fieldPath]) => ({ collectionGroup, fieldPath, indexes: [] })),
    { collectionGroup: 'accessAudits', fieldPath: 'subjectUserIds', indexes: [
      { queryScope: 'COLLECTION', order: 'ASCENDING' }, { queryScope: 'COLLECTION', order: 'DESCENDING' },
      { queryScope: 'COLLECTION', arrayConfig: 'CONTAINS' }, { queryScope: 'COLLECTION_GROUP', arrayConfig: 'CONTAINS' },
    ] }];
  check(indexes.length === 23 && fieldOverrides.length === 52 && new Set(fieldOverrides.map(fieldKey)).size === 52,
    'capacity-index-current-profile-changed');
  return digestCapacity({ source: base.source, projectId: p, projectNumber: n, basePlanDigest: base.digest,
    indexes: { indexes, fieldOverrides }, ttlChanges: false });
}

export function validateCapacityIndexSupplement(proposal, base, approvedDigest) {
  verifyCapacityDigest(proposal);
  const profile = capacityCurrentIndexProfile(base);
  check(proposal.digest === approvedDigest && proposal.kind === 'proposed-capacity-current-index-supplement' &&
    proposal.projectId === p && proposal.projectNumber === n && proposal.payloadSource === base.source &&
    proposal.basePlanDigest === base.digest && proposal.originalDatabase?.name === root &&
    typeof proposal.originalDatabase.uid === 'string' && Number.isFinite(Date.parse(proposal.originalDatabase.createTime)) &&
    proposal.ttlChanges === false && proposal.newCompositeCount === 23 && proposal.newFieldOverrideCount === 52 &&
    proposal.creates?.length === 6 && proposal.patches?.length === 26, 'capacity-index-supplement-binding');
  const creates = profile.indexes.indexes.filter(row => !base.indexes.indexes.some(index => specKey(index) === specKey(row)))
    .map(({ collectionGroup, ...body }) => ({ method: 'POST', resource: groups + collectionGroup + '/indexes', body }));
  check(hash(creates) === hash(proposal.creates), 'capacity-index-supplement-create-scope');
  const extras = profile.indexes.fieldOverrides.filter(row => !base.indexes.fieldOverrides.some(field => fieldKey(field) === fieldKey(row)));
  for (const [i, field] of extras.entries()) {
    const action = proposal.patches[i], name = groups + field.collectionGroup + '/fields/' + field.fieldPath;
    const body = { name, indexConfig: { indexes: field.indexes.map(index => ({ queryScope: index.queryScope,
      fields: [{ fieldPath: field.fieldPath, ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] })) } };
    check(action?.method === 'PATCH' && action.resource === name && action.updateMask === 'indexConfig' &&
      hash(action.body) === hash(body) && action.before?.name === name && noTtl(action.before) &&
      action.before.indexConfig?.usesAncestorConfig === true && !action.before.indexConfig.reverting &&
      action.before.indexConfig.indexes?.every(index => index.state === 'READY'), 'capacity-index-supplement-field-scope');
  }
  return profile;
}

export async function executeCapacityIndexSupplement(proposal, base, port, { approvedDigest, load = () => null, save,
  wait = ms => new Promise(ok => setTimeout(ok, ms)) } = {}) {
  const profile = validateCapacityIndexSupplement(proposal, base, approvedDigest);
  check(typeof save === 'function', 'capacity-index-supplement-save-required');
  const state = load() ?? { digest: proposal.digest, basePlanDigest: base.digest, sequence: 0, actions: [], phase: 'prepared' };
  check(state.digest === proposal.digest && state.basePlanDigest === base.digest && Array.isArray(state.actions) && state.actions.length <= 32,
    'capacity-index-supplement-resume-mismatch');
  const request = async (label, method, path, body) => {
    const id = 'index-supplement/' + state.sequence++ + '/' + label; save(state);
    const response = await port.request({ id, api: 'firestore', method, path, ...(body ? { body } : {}) });
    check(response.status >= 200 && response.status < 300, 'capacity-index-supplement-api-' + response.status);
    return response.data;
  };
  const db = await request('database', 'GET', '/v1/' + root);
  check(db.uid === proposal.originalDatabase.uid && db.createTime === proposal.originalDatabase.createTime &&
    db.name === root && db.databaseEdition === 'STANDARD' && db.locationId === 'europe-west3', 'capacity-index-database-incarnation-changed');
  const inventory = await request('indexes', 'GET', '/v1/' + groups + '-/indexes');
  check(!inventory.nextPageToken && Array.isArray(inventory.indexes) && inventory.indexes.length <= 23, 'capacity-index-inventory-incomplete');
  const actual = inventory.indexes.map(row => {
    const collectionGroup = new RegExp('^' + groups.replaceAll('(', '\\(').replaceAll(')', '\\)') + '([^/]+)/indexes/[^/]+$').exec(row.name ?? '')?.[1];
    check(collectionGroup && ['READY', 'CREATING'].includes(row.state), 'capacity-index-inventory-foreign-or-failed');
    const found = profile.indexes.indexes.find(index => specKey(index) === specKey({ ...row, collectionGroup }));
    check(found && (!row.fields.some(field => field.fieldPath === '__name__') ||
      row.fields.at(-1).fieldPath === '__name__' && row.fields.at(-1).order === found.fields.at(-1).order), 'capacity-index-inventory-schema-changed');
    return { key: specKey(found), value: row };
  });
  check(new Set(actual.map(row => row.key)).size === actual.length && base.indexes.indexes.every(index =>
    actual.some(row => row.key === specKey(index) && row.value.state === 'READY')), 'capacity-index-base-inventory-changed');
  for (const row of actual) if (!base.indexes.indexes.some(index => specKey(index) === row.key)) {
    check(state.actions.some(action => action.method === 'POST' && action.resource === row.value.name.split('/indexes/')[0] + '/indexes' &&
      hash(shape(action.body)) === hash(shape(row.value))), 'capacity-index-unowned-addition');
  }
  const actions = [...proposal.creates, ...proposal.patches];
  // Validate all before-images before the first mutation. A restart permits
  // only desired states with a durable original intent, never a blind retry.
  for (const [i, action] of proposal.patches.entries()) {
    const current = await request('field-before-' + i, 'GET', '/v1/' + action.resource);
    check(current.name === action.resource && hash(current.ttlConfig ?? null) === hash(action.before.ttlConfig ?? null), 'capacity-index-field-ttl-changed');
    const prior = state.actions[6 + i];
    check(prior ? !current.indexConfig?.usesAncestorConfig && hash(fieldSpecs(current)) === hash(fieldSpecs(action.body)) :
      hash(current.indexConfig) === hash(action.before.indexConfig), 'capacity-index-field-before-changed');
  }
  for (const [i, action] of actions.entries()) {
    let intent = state.actions[i];
    const fingerprint = hash(action);
    if (intent) check(intent.fingerprint === fingerprint, 'capacity-index-intent-changed');
    else {
      intent = { fingerprint, ...action, response: null, complete: false }; state.actions.push(intent); save(state);
      // Exactly one attempt, persisted before I/O. An unknown result is
      // reconciled below using positive resource evidence on the next run.
      intent.response = await request('apply-' + i, action.method, '/v1/' + action.resource +
        (action.method === 'PATCH' ? '?updateMask=indexConfig' : ''), action.body); save(state);
    }
    if (!intent.response) {
      if (action.method === 'POST') {
        const found = actual.filter(row => row.value.name.startsWith(action.resource + '/') && hash(shape(row.value)) === hash(shape(action.body)));
        check(found.length === 1, 'capacity-index-unknown-create-needs-evidence');
        intent.recoveredResource = found[0].value.name;
      } else intent.recoveredResource = action.resource;
      save(state);
    }
  }
  for (const [i, intent] of state.actions.entries()) {
    if (intent.complete) continue;
    let operation = intent.response, polls = 0;
    if (intent.recoveredResource) {
      let resource;
      do {
        if (polls++) await wait(pollMs);
        resource = await request('recover-' + i, 'GET', '/v1/' + intent.recoveredResource);
        check(polls <= 80, 'capacity-index-operation-unfinished');
      } while (intent.method === 'POST' ? resource.state === 'CREATING' : resource.indexConfig?.indexes?.some(row => row.state === 'CREATING'));
      check(intent.method === 'POST' ? resource.state === 'READY' && hash(shape(resource)) === hash(shape(intent.body)) :
        !resource.indexConfig?.usesAncestorConfig && hash(fieldSpecs(resource)) === hash(fieldSpecs(intent.body)) &&
        (resource.indexConfig.indexes ?? []).every(row => row.state === 'READY'), 'capacity-index-recovery-not-ready');
    } else if (operation?.name?.includes('/operations/')) {
      check(operation.name.startsWith(root + '/operations/'), 'capacity-index-operation-foreign');
      while (!operation.done && polls++ < 80) { await wait(pollMs); operation = await request('poll-' + i, 'GET', '/v1/' + intent.response.name); }
      check(operation.done && !operation.error, 'capacity-index-operation-unfinished');
    } else check(operation && !operation.error, 'capacity-index-response-required');
    intent.complete = true; save(state);
  }
  state.phase = 'applied-awaiting-readiness'; state.profileDigest = profile.digest; save(state);
  return { applied: true, profileDigest: profile.digest, supplementDigest: proposal.digest, composites: 23, fieldOverrides: 52,
    ready: false, note: 'Fresh complete readiness and populated Query Explain are still required before load.' };
}
