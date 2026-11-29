// Pure, exact DEV proposal only. No REST client, deploy or TTL mutation.
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';

const project = 'shoutout-dev-46c81';
export const geographyIndexFields = Object.freeze([
  ['geographyCache', 'expiresAt'], ['geographyJobs', 'nextAttemptAt'],
  ['geographyJobs', 'expiresAt'], ['geographyUsage', 'expiresAt'],
  ...['geographyControl', 'geographyCache', 'geographyJobs', 'geographyUsage', 'geographyBackfills'].map(c => [c, '*']),
]);
const desired = field => field === '*' ? [] : [{ queryScope: 'COLLECTION', fields: [{ fieldPath: field, order: 'ASCENDING' }] }];
const shape = indexes => canonical(indexes.map(({ queryScope, fields }) => ({ queryScope, fields })).sort((a, b) => canonical(a).localeCompare(canonical(b))));
export function planGeographyIndexes(projectId, snapshots) {
  if (projectId !== project) throw Error('geography-index-explicit-dev-required');
  const actions = [], pending = [], observations = [];
  for (const [collection, field] of geographyIndexFields) {
    const path = `${collection}/fields/${field}`, name = `projects/${project}/databases/(default)/collectionGroups/${path}`;
    const row = snapshots?.[path], data = row?.data, indexes = data?.indexConfig?.indexes;
    if (row?.status !== 200 || data?.name !== name || row.nextPageToken || data.nextPageToken || !data.indexConfig ||
        indexes !== undefined && !Array.isArray(indexes) || indexes === undefined && data.indexConfig.usesAncestorConfig === true) throw Error('geography-index-complete-snapshot-required');
    const wanted = desired(field), same = shape(indexes ?? []) === shape(wanted);
    if (data.indexConfig.usesAncestorConfig !== true && !same) throw Error('geography-index-foreign-override-needs-review');
    observations.push({ path, indexConfig: structuredClone(data.indexConfig), ttlConfig: structuredClone(data.ttlConfig ?? null) });
    if (!same || data.indexConfig.usesAncestorConfig === true) actions.push({ method: 'PATCH', resource: name, updateMask: 'indexConfig',
      body: { name, indexConfig: { indexes: wanted } } });
    else {
      if ((indexes ?? []).some(i => !['READY', 'CREATING'].includes(i.state))) throw Error('geography-index-invalid-state');
      pending.push(...(indexes ?? []).filter(i => i.state === 'CREATING').map(i => `${path}:${i.state}`));
    }
  }
  // Required ascending indexes must be READY before applying any wildcard exemption.
  const body = { schemaVersion: 1, kind: 'geography-indexes', projectId: project, database: '(default)',
    changesTTL: false, noCompositeIndexes: true, observations, actions, pending,
    applicationPhases: ['query-fields-ready', 'wildcard-exemptions'], ready: actions.length === 0 && pending.length === 0 };
  return { ...body, digest: createHash('sha256').update(canonical(body)).digest('hex') };
}
