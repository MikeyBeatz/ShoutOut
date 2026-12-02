import { capacityProjectId as p } from '../functions/capacity_profile.js';
import { capacityProjectNumber as n } from './cloud_capacity_live.mjs';
import { verifyCapacityFunctionInventory } from './cloud_capacity_deployment.mjs';
import { inventoryCapacityCleanupData } from './cloud_capacity_cleanup_data.mjs';
import { requireCapacity as check, verifyCapacityDigest } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const shape = (index, composite = false) => {
  const fields = index.fields?.map(field => ({ fieldPath: field.fieldPath,
    ...(field.order ? { order: field.order } : { arrayConfig: field.arrayConfig }) }));
  if (composite && fields?.at(-1)?.fieldPath !== '__name__') fields.push({ fieldPath: '__name__', order: fields.at(-1)?.order ?? 'ASCENDING' });
  return { queryScope: index.queryScope, fields };
};
export function verifyCapacityIndexes(plan, composite, fields) {
  verifyCapacityDigest(plan);
  check(!composite.nextPageToken && (composite.indexes ?? []).length === plan.indexes.indexes.length, 'capacity-ready-index-count');
  const expected = plan.indexes.indexes.map(({ collectionGroup, ...index }) => hash({ collectionGroup, ...shape(index, true) })).sort();
  const actual = (composite.indexes ?? []).map(index => {
    const match = new RegExp(`^projects/${p}/databases/\\(default\\)/collectionGroups/([^/]+)/indexes/[^/]+$`).exec(index.name ?? '');
    check(match && index.state === 'READY', 'capacity-ready-index-not-ready'); return hash({ collectionGroup: match[1], ...shape(index, true) });
  }).sort();
  check(hash(expected) === hash(actual), 'capacity-ready-index-schema-mismatch');
  check(Array.isArray(fields) && fields.length === plan.indexes.fieldOverrides.length, 'capacity-ready-field-count');
  for (const override of plan.indexes.fieldOverrides) {
    const name = `projects/${p}/databases/(default)/collectionGroups/${override.collectionGroup}/fields/${override.fieldPath}`;
    const field = fields.find(row => row.name === name), config = field?.indexConfig;
    check(field && config && !config.reverting && !config.usesAncestorConfig && (!field.ttlConfig || field.ttlConfig.state === 'DISABLED'), 'capacity-ready-field-inherited-or-ttl');
    const wanted = override.indexes.map(index => hash(shape({ queryScope: index.queryScope, fields: [{ fieldPath: override.fieldPath,
      ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] }))).sort();
    const found = (config.indexes ?? []).map(index => { check(index.state === 'READY', 'capacity-ready-field-index-not-ready'); return hash(shape(index)); }).sort();
    check(hash(wanted) === hash(found), 'capacity-ready-field-schema-mismatch');
  }
  return { composites: expected.length, fieldOverrides: fields.length, ttlEnabled: false };
}

export async function inspectCapacityReadiness(manifest, artifact, installation, plan, port, {
  ownership, expectedPublications, includeIndexes = true, controlMode = 'active',
} = {}) {
  check(plan.source === manifest.source && artifact.source === manifest.source && installation.source === manifest.source &&
    installation.private?.appId === manifest.appId && Number.isInteger(expectedPublications) && expectedPublications >= 0 && expectedPublications <= 200,
    'capacity-ready-source-binding');
  let sequence = port.summary().requests;
  const request = async (label, api, method, path, body) => port.request({ id: 'ready/' + sequence++ + '/' + label, api, method, path, ...(body ? { body } : {}) });
  const get = async (label, api, path) => { const r = await request(label, api, 'GET', path); check(r.status === 200, 'capacity-ready-api-observation-required'); return r.data; };
  const project = await get('project', 'project', '/v3/projects/' + n);
  check(project.projectId === p && project.name === 'projects/' + n && project.state === 'ACTIVE', 'capacity-ready-project-number-mismatch');
  const databases = await get('databases', 'firestore', `/v1/projects/${p}/databases`);
  check((databases.databases ?? []).length === 1 && databases.databases[0].name === `projects/${p}/databases/(default)` &&
    databases.databases[0].uid === installation.private.database.uid && !(databases.unreachable ?? []).length, 'capacity-ready-database-set-mismatch');
  const inventory = await get('functions', 'functions', `/v2/projects/${p}/locations/-/functions?pageSize=50`);
  check(!inventory.nextPageToken && !(inventory.unreachable ?? []).length, 'capacity-ready-function-region-unreachable');
  const functions = verifyCapacityFunctionInventory(artifact, inventory.functions);
  let indexes = null;
  if (includeIndexes) {
    // This Standard backend supports only the default ListIndexes page size.
    // Full schema/count and continuation checks still reject partial results.
    const composite = await get('indexes', 'firestore', `/v1/projects/${p}/databases/(default)/collectionGroups/-/indexes`);
    const fields = [];
    for (const [i, override] of plan.indexes.fieldOverrides.entries()) fields.push(await get('field-' + i, 'firestore',
      `/v1/projects/${p}/databases/(default)/collectionGroups/${override.collectionGroup}/fields/${override.fieldPath}`));
    indexes = verifyCapacityIndexes(plan, composite, fields);
  }
  const data = await inventoryCapacityCleanupData(manifest, ownership, installation.private.database,
    (label, method, path, body) => request(label, 'firestore', method, path, body), { controlMode });
  check(data.publications === expectedPublications && data.comments === 0 && data.reports === 0 && data.fullHierarchyVerified,
    'capacity-ready-unexpected-dataset');
  return { ready: true, manifestDigest: manifest.digest, evidenceDigest: hash({ source: manifest.source, functions, indexes, data }),
    functions, indexes, data };
}

// Analyze the actual bounded query shape; no full text is selected. Provider
// Explain is required, not inferred from observed document count alone.
export async function explainCapacityQuery(port, parent, structuredQuery, id) {
  const root = `projects/${p}/databases/(default)/documents`;
  check((parent === root || parent.startsWith(root + '/')) && !parent.includes('..') &&
    Number.isInteger(structuredQuery.limit) && structuredQuery.limit > 0 && structuredQuery.limit <= 202 &&
    structuredQuery.select?.fields?.length > 0 && structuredQuery.select.fields.every(field => field.fieldPath === '__name__'),
    'capacity-explain-query-scope');
  const result = await port.request({ id, api: 'firestore', method: 'POST', path: '/v1/' + parent + ':runQuery',
    body: { structuredQuery, explainOptions: { analyze: true } } });
  check(result.status === 200 && Array.isArray(result.data), 'capacity-explain-provider-required');
  const explain = result.data.find(row => row.explainMetrics)?.explainMetrics, stats = explain?.executionStats;
  check(explain?.planSummary && stats && stats.readOperations !== undefined && Number.isSafeInteger(Number(stats.readOperations)) &&
    Number(stats.readOperations) >= 0 && Number(stats.readOperations) <= 250 && stats.debugStats,
    'capacity-explain-complete-metrics-required');
  const entries = Number(stats.debugStats.index_entries_scanned), documents = Number(stats.debugStats.documents_scanned);
  check(Number.isSafeInteger(entries) && entries >= 0 && entries <= 1000 && Number.isSafeInteger(documents) && documents >= 0 && documents <= 202,
    'capacity-explain-query-ceiling-exceeded');
  return { queryDigest: hash({ parent, structuredQuery }), readOperations: Number(stats.readOperations),
    indexEntriesScanned: entries, documentsScanned: documents, planSummary: explain.planSummary };
}
