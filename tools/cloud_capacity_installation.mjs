import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { capacityProjectId } from '../functions/capacity_profile.js';
import { capacityProjectNumber } from './cloud_capacity_live.mjs';
import { addCapacityIamBinding } from './cloud_capacity_management.mjs';
import { capacityCurrentIndexProfile } from './cloud_capacity_indexes.mjs';
import { validateCapacityK6LiveLegacyResources } from './cloud_capacity_k6_live_legacy_resources.mjs';
import { digestCapacity, verifyCapacityDigest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

const p = capacityProjectId, n = capacityProjectNumber;
const enabledServices = ['firestore.googleapis.com', 'cloudfunctions.googleapis.com', 'run.googleapis.com', 'cloudbuild.googleapis.com',
  'artifactregistry.googleapis.com', 'secretmanager.googleapis.com', 'iam.googleapis.com', 'iamcredentials.googleapis.com',
  'identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'firebaseappcheck.googleapis.com', 'firebase.googleapis.com',
  'logging.googleapis.com', 'monitoring.googleapis.com', 'cloudbilling.googleapis.com'];
const secrets = ['SHOUTOUT_FEED_CURSOR_KEY', 'SHOUTOUT_ARCHIVE_IDENTITY_KEY'];
function verifyInstalledField(override, field) {
  const name = `projects/${p}/databases/(default)/collectionGroups/${override.collectionGroup}/fields/${override.fieldPath}`;
  const config = field?.indexConfig;
  check(field?.name === name && config && !config.reverting && !config.usesAncestorConfig &&
    (!field.ttlConfig || field.ttlConfig.state === 'DISABLED'), 'capacity-installation-field-readback-required');
  const shape = index => ({ queryScope: index.queryScope, fields: index.fields?.map(row => ({ fieldPath: row.fieldPath,
    ...(row.order ? { order: row.order } : { arrayConfig: row.arrayConfig }) })) });
  const wanted = override.indexes.map(index => hash(shape({ queryScope: index.queryScope, fields: [{ fieldPath: override.fieldPath,
    ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] }))).sort();
  check(Array.isArray(config.indexes ?? []), 'capacity-installation-field-readback-required');
  const found = (config.indexes ?? []).map(index => {
    check(index.state === 'READY', 'capacity-installation-field-not-ready'); return hash(shape(index));
  }).sort();
  check(hash(wanted) === hash(found), 'capacity-installation-field-schema-changed');
}
export function planCapacityCloudInstallation(binding) {
  verifyCapacityDigest(binding); check(binding.projectId === p && binding.projectNumber === n, 'capacity-installation-binding-required');
  const catalog = JSON.parse(readFileSync(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
  // Two unrelated existing log collections have TTL in the shared catalog.
  // This project installs indexConfig only; it must not copy their TTL policy.
  const indexes = { indexes: catalog.indexes, fieldOverrides: catalog.fieldOverrides.map(row => {
    const value = { ...row }; delete value.ttl; return value;
  }) };
  check(indexes.indexes.length === 17 && indexes.fieldOverrides.length === 26, 'capacity-installation-index-catalog-changed');
  return digestCapacity({ v: 1, projectId: p, projectNumber: n, source: binding.source, bindingDigest: binding.digest,
    serviceIds: enabledServices, database: { databaseEdition: 'STANDARD', locationId: 'europe-west3', type: 'FIRESTORE_NATIVE' },
    serviceAccounts: ['capacity-runtime', 'capacity-signer'], secrets, indexes, ttlChanges: false,
    webDisplayName: 'ShoutOut isolated capacity100 ' + binding.source.slice(0, 8),
    scheduler: false, newPublicHosting: false, liveFixtureAccounts: 100 });
}
export function capacityRestValue(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'number' && Number.isFinite(value)) return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(capacityRestValue) } };
  check(value && Object.getPrototypeOf(value) === Object.prototype, 'capacity-fixture-value-refused');
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, capacityRestValue(item)])) } };
}
export function capacityRestCreate(path, data) {
  check(typeof path === 'string' && !path.includes('..') && path.split('/').length % 2 === 0, 'capacity-fixture-path-required');
  return { update: { name: `projects/${p}/databases/(default)/documents/${path}`, fields: capacityRestValue(data).mapValue.fields }, currentDocument: { exists: false } };
}
export function capacityDatabaseIdentity(value, createdAfter = 0) {
  check(value?.name === `projects/${p}/databases/(default)` && value.databaseEdition === 'STANDARD' &&
    value.locationId === 'europe-west3' && value.type === 'FIRESTORE_NATIVE' &&
    typeof value.uid === 'string' && value.uid.length >= 8 && typeof value.etag === 'string' && value.etag.length > 0 &&
    Number.isFinite(Date.parse(value.createTime)) && Date.parse(value.createTime) >= createdAfter, 'capacity-database-incarnation-required');
  return { name: value.name, uid: value.uid, createTime: value.createTime, etag: value.etag };
}
export function capacityDatabaseConfigurationDigest(value) {
  capacityDatabaseIdentity(value);
  // Both changed between consecutive real GETs without a configuration change.
  // Keep every other field, including creation identity and mutable settings.
  const { etag, earliestVersionTime, ...configuration } = value;
  return hash(configuration);
}
export function capacityInitialDocuments(source) {
  check(/^[a-f0-9]{40}$/.test(source ?? ''), 'capacity-source-required');
  const records = [['capacityControl/current', { v: 1, revision: 1, source, mode: 'active' }],
    ['capacityWorkload/current', { v: 1, source, published: 0, comments: 0, reports: 0 }],
    ['feedIndexControl/current', { schemaVersion: 2, revision: 1, mode: 'active', readGenerationId: 'feed-v3',
      writeGenerationIds: ['feed-v1', 'feed-v2', 'feed-v3'], cardWriteGenerationIds: ['feed-v3'], cardReadGenerationId: 'feed-v3' }],
    ['contentLifecycleControl/current', { schemaVersion: 1, revision: 1, mode: 'active' }],
    ['moderationQueueControl/current', { schemaVersion: 1, revision: 1, mode: 'active', incarnation: hash({ source, p, queue: 1 }) }],
    ['maintenanceState/readSyncControl', { v: 1, revision: 1, mode: 'active' }],
    ['maintenanceState/retentionControl', { v: 1, revision: 1, mode: 'paused' }]];
  for (let i = 1; i <= 3; i++) records.push(['feedIndexGenerations/feed-v' + i, { schemaVersion: 1, v: i === 3 ? 2 : 1,
    accountRetention: true, erasureRevision: 0, prunedThrough: -1, ...(i >= 2 ? { readIdentity: 1 } : {}),
    ...(i === 3 ? { cardProjection: 1, cardReady: true } : {}) }]);
  return records.map(([path, data]) => capacityRestCreate(path, data));
}
export function capacityNewsInitialDocuments(marker, token = randomUUID()) {
  check(marker?.name === `projects/${p}/databases/(default)/documents/feedIndexGenerations/feed-v3`, 'capacity-news-marker-required');
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(marker.createTime ?? '');
  check(match, 'capacity-news-create-time-required');
  const incarnation = [Date.parse(match[1] + 'Z') / 1000, Number((match[2] ?? '').padEnd(9, '0'))];
  const name = marker.name;
  return [
    { update: { name, fields: { newsIncarnation: capacityRestValue(incarnation) } }, updateMask: { fieldPaths: ['newsIncarnation'] }, currentDocument: { updateTime: marker.updateTime } },
    capacityRestCreate('feedNewsControl/current', { v: 1, revision: 1, mode: 'active', generation: 'feed-v3', incarnation }),
    capacityRestCreate('feedIndexGenerations/feed-v3/publicationHeads/_control', { v: 1, token }),
  ];
}

// Completed phases are durable; deployment has a separate fresh inventory gate.
// A partially completed phase requires inventory reconciliation, never replay.
export async function executeCapacityCloudInstallation(plan, binding, port, { save, load = () => null,
  operatorEmail, wait = ms => new Promise(ok => setTimeout(ok, ms)), onPhase = () => {}, afterPhase = async () => {},
  indexProfile, legacyResources } = {}) {
  verifyCapacityDigest(plan);
  check(plan.digest === planCapacityCloudInstallation(binding).digest && typeof save === 'function' &&
    typeof wait === 'function' && typeof onPhase === 'function' && typeof afterPhase === 'function', 'capacity-installation-plan-changed');
  let selectedProfile = null;
  if (indexProfile !== undefined) {
    verifyCapacityDigest(indexProfile);
    check(indexProfile.digest === capacityCurrentIndexProfile(plan).digest, 'capacity-installation-index-profile-changed');
    selectedProfile = structuredClone(indexProfile);
  }
  const indexes = selectedProfile?.indexes ?? plan.indexes;
  const legacy = legacyResources === undefined ? null : validateCapacityK6LiveLegacyResources(legacyResources);
  const state = load() ?? { source: plan.source, planDigest: plan.digest,
    ...(selectedProfile ? { indexProfileDigest: selectedProfile.digest } : {}),
    ...(legacy ? { legacyResourcesDigest: hash(legacy) } : {}),
    preparedAt: Date.now(), phase: 'preflight', pending: null, completed: {}, private: {}, requests: 0, steps: [] };
  check(state.source === plan.source && state.planDigest === plan.digest, 'capacity-installation-resume-mismatch');
  check((state.indexProfileDigest ?? null) === (selectedProfile?.digest ?? null), 'capacity-installation-index-profile-resume-mismatch');
  check((state.legacyResourcesDigest ?? null) === (legacy ? hash(legacy) : null), 'capacity-installation-legacy-resume-mismatch');
  check(state.pending === null || state.steps?.length && state.steps.every(step => step.response), 'capacity-installation-inventory-reconciliation-required');
  let stepIndex = 0, phaseResuming = false;
  const request = async (label, api, method, path, body) => {
    const fingerprint = hash({ api, method, path, body: body ?? null }), index = stepIndex++;
    let step = state.steps[index];
    if (step) { check(step.fingerprint === fingerprint && step.response, 'capacity-installation-step-conflict'); return step.response.data; }
    const id = 'install/' + state.requests++ + '/' + label;
    step = { request: { id, api, method, path, ...(body ? { body } : {}) }, fingerprint, response: null };
    state.steps.push(step); save(state);
    const response = await port.request(step.request);
    check(response.status >= 200 && response.status < 300, 'capacity-installation-api-rejected-' + response.status);
    step.response = response; save(state);
    return response.data;
  };
  const poll = async (api, operation, delayMs = 1500, initialRead = false) => {
    if (!operation?.name || !/(?:^|\/)operations\//.test(operation.name)) return operation;
    let value = operation;
    const path = (api === 'firebase' ? '/v1beta1/' : '/v1/') + operation.name;
    // Keep old read evidence and step positions, but do not spend a new poll
    // window replaying its delays. A still-pending terminal observation needs
    // fresh GETs; completed resource-creation intents are never reissued.
    while (!value.done && state.steps[stepIndex]?.request.api === api &&
      state.steps[stepIndex].request.method === 'GET' && state.steps[stepIndex].request.path === path) {
      value = await request('poll', api, 'GET', path);
    }
    for (let i = 0; !value.done && i < 80; i++) {
      if (i !== 0 || !initialRead) await wait(delayMs);
      value = await request('poll', api, 'GET', path);
    }
    check(value.done && !value.error, 'capacity-installation-operation-unfinished'); return value.response;
  };
  const phase = async (label, run) => {
    if (state.completed[label]) return;
    check(state.pending === null || state.pending === label, 'capacity-installation-phase-order-changed');
    phaseResuming = state.pending === label;
    stepIndex = 0; state.steps ??= []; state.phase = label; state.pending = label; save(state); onPhase(label);
    await run(); state.completed[label] = true; state.pending = null; state.steps = []; save(state);
    await afterPhase(label);
  };
  const observeLegacyApp = async () => {
    const id = 'install/' + state.requests++ + '/legacy-web-apps'; save(state);
    // A fresh read on every invocation, including a restart. A cached list is
    // never enough to adopt an app or authorize later installation mutations.
    const response = await port.request({ id, api: 'firebase', method: 'GET', path: `/v1beta1/projects/${p}/webApps?pageSize=50` });
    const apps = response.data?.apps ?? [];
    check(response.status === 200 && !response.data?.nextPageToken && Array.isArray(apps) && apps.length <= 1 &&
      apps.every(app => app.appId === (state.private.appId ?? legacy.appId) && app.state === 'ACTIVE'),
    'capacity-installation-legacy-app-inventory');
    return apps[0] ?? null;
  };
  if (legacy) await observeLegacyApp();
  await phase('project', async () => {
    const project = await request('project', 'project', 'GET', '/v3/projects/' + n);
    check(project.projectId === p && project.name === 'projects/' + n && project.state === 'ACTIVE', 'capacity-installation-foreign-project');
  });
  await phase('services', async () => poll('services', await request('services', 'services', 'POST', '/v1/projects/' + n + '/services:batchEnable', { serviceIds: plan.serviceIds })));
  await phase('empty-database', async () => {
    const current = await request('database-list', 'firestore', 'GET', '/v1/projects/' + p + '/databases');
    check(!current.databases?.length && (!selectedProfile || Array.isArray(current.databases ?? []) &&
      !(current.unreachable ?? []).length && !current.nextPageToken), 'capacity-installation-database-not-empty');
    await poll('firestore', await request('database-create', 'firestore', 'POST', `/v1/projects/${p}/databases?databaseId=(default)`, plan.database));
    const actual = await request('database-get', 'firestore', 'GET', `/v1/projects/${p}/databases/(default)`);
    state.private.database = capacityDatabaseIdentity(actual, state.preparedAt); save(state);
  });
  await phase('closed-auth-cohort', async () => {
    await request('initialize-auth', 'auth', 'POST', `/v2/projects/${p}/identityPlatform:initializeAuth`, {});
    await request('close-client-signup', 'auth', 'PATCH', `/v2/projects/${p}/config?updateMask=client.permissions`,
      { client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } });
    const config = await request('verify-closed-auth', 'auth', 'GET', `/v2/projects/${p}/config`);
    check(config.client?.permissions?.disabledUserSignup === true && config.client.permissions.disabledUserDeletion === true, 'capacity-auth-cohort-not-closed');
  });
  for (const accountId of plan.serviceAccounts) await phase(accountId, async () => {
    const value = await request(accountId, 'iam', 'POST', '/v1/projects/' + p + '/serviceAccounts', { accountId, serviceAccount: { displayName: 'Capacity ' + plan.source.slice(0, 12) } });
    check(value.email === `${accountId}@${p}.iam.gserviceaccount.com`, 'capacity-installation-account-mismatch');
  });
  async function grant(api, path, role, member, scope) {
    // Secret Manager uses GET, unlike project/service-account getIamPolicy.
    const readMethod = api === 'secrets' ? 'GET' : 'POST', readBody = readMethod === 'GET' ? undefined : {};
    const observedStep = stepIndex, cached = Boolean(state.steps[observedStep]?.response);
    let before = await request('iam-get', api, readMethod, path + ':getIamPolicy', readBody);
    // A cached read is sufficient to replay a completed CAS, but never to
    // authorize a new policy write after a process restart. Refresh it without
    // changing the deterministic step order, preserving newly added bindings.
    if (phaseResuming && cached && !(state.steps[stepIndex]?.response && state.steps[stepIndex].request.path === path + ':setIamPolicy')) {
      const id = 'install/' + state.requests++ + '/iam-reobserve'; save(state);
      const response = await port.request({ id, api, method: readMethod, path: path + ':getIamPolicy', ...(readBody ? { body: readBody } : {}) });
      check(response.status === 200, 'capacity-installation-iam-observation-failed');
      state.steps[observedStep].response = response; before = response.data; save(state);
    }
    const policy = addCapacityIamBinding({ ...before, bindings: before.bindings ?? [] }, role, member, scope, operatorEmail);
    if (hash(policy) !== hash({ ...before, bindings: before.bindings ?? [] })) await request('iam-set', api, 'POST', path + ':setIamPolicy', { policy });
  }
  await phase('runtime-project-iam', async () => {
    for (const role of ['roles/datastore.user', 'roles/firebaseauth.viewer']) await grant('project', '/v1/projects/' + p, role, `serviceAccount:capacity-runtime@${p}.iam.gserviceaccount.com`, 'project');
    await grant('iam', `/v1/projects/${p}/serviceAccounts/capacity-signer@${p}.iam.gserviceaccount.com`, 'roles/iam.serviceAccountTokenCreator', 'user:' + operatorEmail, 'signer');
  });
  for (const name of plan.secrets) await phase(name, async () => {
    await request('secret-create', 'secrets', 'POST', `/v1/projects/${p}/secrets?secretId=${name}`,
      { replication: { automatic: {} }, labels: { shoutout_capacity_source: plan.source } });
    state.private.secretSeeds ??= {};
    const value = state.private.secretSeeds[name] ??= name === 'SHOUTOUT_FEED_CURSOR_KEY' ? randomBytes(32).toString('base64') : randomBytes(32).toString('hex');
    state.private[name + 'Hash'] = hash(value); save(state);
    await request('secret-version', 'secrets', 'POST', `/v1/projects/${p}/secrets/${name}:addVersion`, { payload: { data: Buffer.from(value).toString('base64') } });
    await grant('secrets', `/v1/projects/${p}/secrets/${name}`, 'roles/secretmanager.secretAccessor', `serviceAccount:capacity-runtime@${p}.iam.gserviceaccount.com`, 'secret');
  });
  await phase('web-app', async () => {
    const existing = legacy ? await observeLegacyApp() : null;
    const app = existing ?? await poll('firebase', await request('web-app', 'firebase', 'POST', `/v1beta1/projects/${p}/webApps`, { displayName: plan.webDisplayName }));
    check(app.appId?.startsWith('1:' + n + ':web:'), 'capacity-installation-app-mismatch'); state.private.appId = app.appId; save(state);
    const config = await request('web-config', 'firebase', 'GET', `/v1beta1/projects/${p}/webApps/${app.appId}/config`);
    check(config.projectId === p && config.appId === app.appId, 'capacity-installation-app-config-mismatch'); state.private.config = config; save(state);
  });
  await phase('debug-token', async () => {
    state.private.debugToken ??= randomUUID(); save(state);
    const debug = await request('debug-token', 'appcheck', 'POST', `/v1/projects/${n}/apps/${state.private.appId}/debugTokens`,
      { displayName: plan.webDisplayName, token: state.private.debugToken });
    state.private.debugTokenName = debug.name; save(state);
  });
  await phase('indexes', async () => {
    const operations = [];
    for (const [i, index] of indexes.indexes.entries()) {
      const { collectionGroup, ...body } = index;
      operations.push(await request('index-' + i, 'firestore', 'POST', `/v1/projects/${p}/databases/(default)/collectionGroups/${collectionGroup}/indexes`, body));
    }
    for (const [i, override] of indexes.fieldOverrides.entries()) {
      const { collectionGroup, fieldPath, indexes } = override;
      const name = `projects/${p}/databases/(default)/collectionGroups/${collectionGroup}/fields/${fieldPath}`;
      operations.push(await request('field-' + i, 'firestore', 'PATCH', '/v1/' + name + '?updateMask=indexConfig',
        { name, indexConfig: { indexes: indexes.map(index => ({ queryScope: index.queryScope, fields: [{ fieldPath, ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] })) } }));
    }
    if (selectedProfile) {
      // All75 mutations were submitted before waiting. Composite operations
      // keep their actual LRO completion proof. For the52 field overrides,
      // direct READY/schema/noTTL resource evidence replaces a redundant LRO
      // GET and can be reused by the final protected installation audit.
      for (const [i, operation] of operations.slice(0, indexes.indexes.length).entries())
        await poll('firestore', operation, 15000, i > 0);
      const fields = [];
      for (const [i, override] of indexes.fieldOverrides.entries()) {
        const name = `projects/${p}/databases/(default)/collectionGroups/${override.collectionGroup}/fields/${override.fieldPath}`;
        const field = await request('field-readback-' + i, 'firestore', 'GET', '/v1/' + name);
        verifyInstalledField(override, field); fields.push(field);
      }
      state.private.indexFieldEvidence = { profileDigest: selectedProfile.digest, checkedAt: Date.now(), fieldsDigest: hash(fields), fields };
      save(state);
    } else for (const operation of operations) await poll('firestore', operation);
  });
  await phase('controls', async () => {
    await request('controls', 'firestore', 'POST', `/v1/projects/${p}/databases/(default)/documents:commit`, { writes: capacityInitialDocuments(plan.source) });
    const marker = await request('generation-get', 'firestore', 'GET', `/v1/projects/${p}/databases/(default)/documents/feedIndexGenerations/feed-v3`);
    state.private.newsHeadToken ??= randomUUID(); save(state);
    await request('news-controls', 'firestore', 'POST', `/v1/projects/${p}/databases/(default)/documents:commit`, { writes: capacityNewsInitialDocuments(marker, state.private.newsHeadToken) });
  });
  delete state.private.secretSeeds;
  state.phase = 'installed-not-deployed'; save(state);
  return { state: state.phase, source: state.source, planDigest: plan.digest, requests: state.requests, appId: state.private.appId, secrets: 2, identities: 0, loadStarted: false };
}

export const saveCapacityInstallation = (file, value) => writeCapacityCheckpoint(file, value);
export const readCapacityInstallation = file => readCapacityCheckpoint(file);
