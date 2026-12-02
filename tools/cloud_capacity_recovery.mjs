// Resolve an ambiguous installer step using fresh, read-only observations.
// No resource is recreated and no failed mutation is sent a second time.
import { capacityProjectId } from '../functions/capacity_profile.js';
import { requireCapacity as check, verifyCapacityDigest } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { planCapacityCloudInstallation } from './cloud_capacity_installation.mjs';

const p = capacityProjectId, n = '256947301604';
const indexShape = value => {
  const fields = value.fields?.map(field => ({ fieldPath: field.fieldPath, ...(field.order ? { order: field.order } : { arrayConfig: field.arrayConfig }) }));
  // The API appends __name__ to composite indexes, but not single-field ones.
  if (fields?.length > 1 && fields.at(-1).fieldPath !== '__name__') fields.push({ fieldPath: '__name__', order: fields.at(-1).order ?? 'ASCENDING' });
  return { queryScope: value.queryScope, fields };
};
const policyContains = (actual, expected) => expected.bindings?.every(binding => binding.members.every(member =>
  actual.bindings?.some(row => row.role === binding.role && hash(row.condition ?? null) === hash(binding.condition ?? null) && row.members.includes(member))));

export async function reconcileCapacityInstallation(plan, binding, port, { save, load } = {}) {
  verifyCapacityDigest(plan);
  check(plan.digest === planCapacityCloudInstallation(binding).digest && typeof save === 'function' && typeof load === 'function', 'capacity-recovery-plan-required');
  const state = load();
  check(state?.source === plan.source && state.planDigest === plan.digest && state.pending && Array.isArray(state.steps), 'capacity-recovery-pending-step-required');
  const unresolved = state.steps.filter(step => !step.response);
  check(unresolved.length === 1 && state.steps.at(-1) === unresolved[0], 'capacity-recovery-single-last-step-required');
  const step = unresolved[0], desired = step.request;
  check(step.fingerprint === hash({ api: desired.api, method: desired.method, path: desired.path, body: desired.body ?? null }), 'capacity-recovery-intent-changed');
  const observe = async (label, api, path, body) => {
    const id = 'recover/' + state.requests++ + '/' + label; save(state);
    const response = await port.request({ id, api, method: body ? 'POST' : 'GET', path, ...(body ? { body } : {}) });
    check(response.status === 200, 'capacity-recovery-observation-unavailable-' + response.status);
    return response;
  };
  // Always recheck the project number before using an old private checkpoint.
  const project = (await observe('project', 'project', '/v3/projects/' + n)).data;
  check(project.projectId === p && project.name === 'projects/' + n && project.state === 'ACTIVE', 'capacity-recovery-foreign-project');
  let response;
  const target = new URL(desired.path, 'https://owned.invalid'), path = target.pathname, body = desired.body;
  const legacySecretPolicyRead = desired.api === 'secrets' && desired.method === 'POST' && path.endsWith(':getIamPolicy') &&
    hash(desired.body) === hash({});
  if (legacySecretPolicyRead) {
    // Repair only the read-only request shape after a fresh successful GET.
    // Preserve its original intent fingerprint in the recovery proof below.
    response = await observe('secret-policy-get', 'secrets', desired.path);
  } else if (desired.method === 'GET' || path.endsWith(':getIamPolicy')) {
    response = await observe('read', desired.api, desired.path, body);
  } else if (desired.api === 'services' && path.endsWith('/services:batchEnable')) {
    for (const service of body.serviceIds) {
      const current = (await observe('service', 'services', `/v1/projects/${n}/services/${service}`)).data;
      check(current.state === 'ENABLED', 'capacity-recovery-service-not-enabled');
    }
    response = { status: 200, data: {} };
  } else if (desired.api === 'firestore' && path.endsWith('/databases')) {
    const value = (await observe('database', 'firestore', `/v1/projects/${p}/databases/(default)`)).data;
    check(value.name === `projects/${p}/databases/(default)` && value.databaseEdition === 'STANDARD' && value.locationId === 'europe-west3' &&
      value.type === 'FIRESTORE_NATIVE' && Date.parse(value.createTime) >= state.preparedAt, 'capacity-recovery-database-mismatch');
    response = { status: 200, data: value };
  } else if (desired.api === 'iam' && path.endsWith('/serviceAccounts')) {
    const name = `/v1/projects/${p}/serviceAccounts/${body.accountId}@${p}.iam.gserviceaccount.com`;
    const value = (await observe('account', 'iam', name)).data;
    check(value.email === `${body.accountId}@${p}.iam.gserviceaccount.com` && value.displayName === body.serviceAccount.displayName &&
      value.projectId === p && typeof value.uniqueId === 'string', 'capacity-recovery-account-mismatch');
    response = { status: 200, data: value };
  } else if (path.endsWith(':setIamPolicy')) {
    response = await observe('policy', desired.api, path.replace(':setIamPolicy', ':getIamPolicy'), desired.api === 'secrets' ? undefined : {});
    check(policyContains(response.data, body.policy), 'capacity-recovery-policy-mismatch');
  } else if (desired.api === 'secrets' && path.endsWith('/secrets')) {
    response = await observe('secret', 'secrets', `/v1/projects/${p}/secrets/${target.searchParams.get('secretId')}`);
    check(response.data.labels?.shoutout_capacity_source === plan.source, 'capacity-recovery-secret-ownership-mismatch');
  } else if (desired.api === 'secrets' && path.endsWith(':addVersion')) {
    const name = path.replace(':addVersion', '');
    const list = (await observe('versions', 'secrets', name + '/versions?pageSize=50')).data;
    const secret = name.split('/').at(-1);
    check(!list.nextPageToken && list.versions?.length === 1 && [p, n].some(project => list.versions[0].name === `projects/${project}/secrets/${secret}/versions/1`) &&
      list.versions[0].state === 'ENABLED', 'capacity-recovery-secret-version-mismatch');
    const payload = (await observe('version-value', 'secrets', name + '/versions/1:access')).data?.payload?.data;
    check(typeof payload === 'string' && hash(payload) === hash(body.payload.data), 'capacity-recovery-secret-value-mismatch');
    // Keep only version metadata; do not copy the access response into the journal.
    response = { status: 200, data: list.versions[0] };
  } else if (desired.api === 'firebase' && path.endsWith('/webApps')) {
    const list = (await observe('apps', 'firebase', path + '?pageSize=50')).data;
    const matches = list.apps?.filter(app => app.displayName === body.displayName && app.appId?.startsWith('1:' + n + ':web:')) ?? [];
    check(!list.nextPageToken && matches.length === 1 && matches[0].projectId === p, 'capacity-recovery-app-mismatch');
    response = { status: 200, data: matches[0] };
  } else if (desired.api === 'appcheck' && path.endsWith('/debugTokens')) {
    const list = (await observe('debug-tokens', 'appcheck', path + '?pageSize=50')).data;
    const matches = list.debugTokens?.filter(row => row.displayName === body.displayName) ?? [];
    check(!list.nextPageToken && matches.length === 1 && matches[0].name.startsWith(path.slice(4) + '/'), 'capacity-recovery-debug-token-mismatch');
    // list/get never return the UUID. The real SDK must successfully exchange
    // the persisted UUID before any workload request; metadata is not attestation.
    state.private.debugTokenRequiresExchange = true;
    response = { status: 200, data: matches[0] };
  } else if (desired.api === 'firestore' && path.endsWith('/indexes')) {
    const list = (await observe('indexes', 'firestore', path + '?pageSize=50')).data;
    const matches = list.indexes?.filter(row => hash(indexShape(row)) === hash(indexShape(body))) ?? [];
    check(!list.nextPageToken && matches.length === 1 && matches[0].state === 'READY', 'capacity-recovery-index-not-ready');
    response = { status: 200, data: matches[0] };
  } else if (desired.api === 'firestore' && desired.method === 'PATCH' && target.searchParams.get('updateMask') === 'indexConfig') {
    response = await observe('field', 'firestore', path);
    const indexes = response.data.indexConfig?.indexes ?? [];
    const canonical = rows => rows.map(indexShape).map(hash).sort();
    check(response.data.indexConfig?.usesAncestorConfig !== true && hash(canonical(indexes)) === hash(canonical(body.indexConfig.indexes)) &&
      indexes.every(row => row.state === 'READY'), 'capacity-recovery-field-not-ready');
  } else if (desired.api === 'firestore' && path.endsWith('/documents:commit')) {
    check(body.writes.every(row => row.update && !row.delete), 'capacity-recovery-create-update-only');
    const found = (await observe('documents', 'firestore', path.replace(':commit', ':batchGet'), { documents: body.writes.map(row => row.update.name) })).data;
    check(Array.isArray(found) && found.length === body.writes.length, 'capacity-recovery-document-proof-missing');
    const names = new Set();
    for (const write of body.writes) {
      const actual = found.find(row => row.found?.name === write.update.name)?.found;
      check(actual && !names.has(actual.name), 'capacity-recovery-document-absent'); names.add(actual.name);
      const fields = write.updateMask?.fieldPaths;
      check(fields ? fields.every(key => hash(actual.fields[key]) === hash(write.update.fields[key])) :
        hash(actual.fields) === hash(write.update.fields), 'capacity-recovery-document-mismatch');
    }
    response = { status: 200, data: {} };
  } else if (desired.api === 'auth' && (path.endsWith('/identityPlatform:initializeAuth') || desired.method === 'PATCH' && path.endsWith('/config'))) {
    const actual = (await observe('auth-config', 'auth', `/v2/projects/${p}/config`)).data;
    check([p, n].some(project => actual.name === `projects/${project}/config`), 'capacity-recovery-auth-config-mismatch');
    if (desired.method === 'PATCH') check(actual.client?.permissions?.disabledUserSignup === true &&
      actual.client.permissions.disabledUserDeletion === true, 'capacity-recovery-auth-permissions-mismatch');
    response = { status: 200, data: actual };
  } else throw Error('capacity-recovery-resource-needs-review');
  const originalFingerprint = step.fingerprint;
  if (legacySecretPolicyRead) {
    step.request = { ...step.request, method: 'GET' }; delete step.request.body;
    step.fingerprint = hash({ api: desired.api, method: 'GET', path: desired.path, body: null });
  }
  step.response = response;
  state.recoveryProofs ??= []; state.recoveryProofs.push({ requestId: desired.id, proof: hash(response), at: Date.now(),
    ...(legacySecretPolicyRead ? { originalFingerprint, observedMethod: 'GET', correctedReadOnlyIntent: true } : {}) }); save(state);
  return { phase: state.pending, reconciled: true, requestId: desired.id, mutations: 0, proof: hash(response) };
}
