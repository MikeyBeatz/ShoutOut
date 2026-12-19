// Existing environment/worker proof. Read-only; no job creation or execution.
import {registrationDevTarget as target} from '../functions/registration_guard_profile.js';
import {registrationGuardEnvironment as fields} from '../functions/registration_guard_configuration.js';
import {registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
import {registrationGuardArchiveHashes, registrationGuardRuntimeConfiguration} from './registration_guard_cloud.mjs';
import {registrationGuardPreservedWorkerEnvironment} from './registration_guard_deployment.mjs';
import {verifyRevisionDrain} from './feed_revision_drain.mjs';
export const guardWorkerNames = Object.freeze(['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev']);
const location = `projects/${target.projectId}/locations/${target.region}`;
// jsonPayload is google.protobuf.Struct. Logging's partial-response selector
// can select the Struct itself, not its dynamic message/count child names.
// The bounded payload stays in memory; the proof below exposes known counts only.
export const guardWorkerLogUrl = 'https://logging.googleapis.com/v2/entries:list?fields=entries(timestamp,resource,jsonPayload),nextPageToken';
const fail = reason => {throw Error('registration-workers-' + reason);};
const equal = (a, b) => digest(a) === digest(b);
const readFailures = new WeakMap();
const quotaLimits = new Set(['ReadRequestsPerMinutePerProject', 'ReadRequestsPerMinutePerUser', 'ReadRequestsPerMinutePerProjectPerUser']);
function loggingQuotaProof(response) {
  if (response.status !== 429 || !Array.isArray(response.body?.error?.details)) return Object.freeze([]);
  const rows = [];
  for (const detail of response.body.error.details.slice(0, 20)) {
    if (detail?.['@type'] !== 'type.googleapis.com/google.rpc.ErrorInfo' || detail.domain !== 'googleapis.com' ||
        !['RATE_LIMIT_EXCEEDED', 'QUOTA_EXCEEDED'].includes(detail.reason) || detail.metadata?.service !== 'logging.googleapis.com') continue;
    const metadata = {service: 'logging.googleapis.com'};
    if (detail.metadata.quota_metric === 'logging.googleapis.com/read_requests') metadata.quota_metric = detail.metadata.quota_metric;
    if (quotaLimits.has(detail.metadata.quota_limit)) metadata.quota_limit = detail.metadata.quota_limit;
    const limit = detail.metadata.quota_limit_value;
    if (typeof limit === 'string' && /^(0|[1-9][0-9]{0,8})$/.test(limit)) metadata.quota_limit_value = Number(limit);
    rows.push(Object.freeze({reason: detail.reason, domain: 'googleapis.com', metadata: Object.freeze(metadata)}));
    if (rows.length === 5) break;
  }
  return Object.freeze(rows);
}
function failRead(operation, response) {
  const status = response?.status;
  if (![429, 503].includes(status)) fail('read-status');
  const retryAfterMs = Number.isSafeInteger(response.retryAfterMs) && response.retryAfterMs >= 0 && response.retryAfterMs <= 86400000
    ? response.retryAfterMs : null;
  const proof = Object.freeze({version: 1, operation, status, retryAfterMs,
    quota: operation === 'maintenance-log' ? loggingQuotaProof(response) : Object.freeze([])});
  const code = operation === 'maintenance-log' ? 'maintenance-log' : 'metadata';
  const error = Error('registration-workers-' + code + '-http-' + status);
  Object.defineProperty(error, 'registrationReadFailure', {value: proof, enumerable: true});
  readFailures.set(error, proof);throw error;
}
// Only errors produced by the read-only paths below can authorize bounded read
// recovery. Provider text, arbitrary error properties and mutation failures do not.
export function registrationGuardReadFailure(error) {
  return error !== null && (typeof error === 'object' || typeof error === 'function') ? readFailures.get(error) ?? null : null;
}
export function guardEnvironmentReadRoutes() {return [
  `https://cloudscheduler.googleapis.com/v1/${location}/jobs?pageSize=100`,
  `https://firebasehosting.googleapis.com/v1beta1/sites/${target.projectId}/releases?pageSize=1`,
  `https://firebaserules.googleapis.com/v1/projects/${target.projectId}/releases/cloud.firestore`,
  `https://firebaserules.googleapis.com/v1/projects/${target.projectId}/releases/firebase.storage/${target.projectId}.firebasestorage.app`,
];}
const get = async (send, url, partial = false) => {const result = await send('GET', url);
  if ([429, 503].includes(result?.status)) failRead('worker-metadata', result);
  if (result.status !== 200 || !partial && result.body?.nextPageToken || result.body?.unreachable?.length) fail('metadata-http-' + result.status);return result.body;};
const iamHash = row => {const {etag: ignored, ...policy} = row;return digest({...policy, version: policy.version ?? 1,
  bindings: (policy.bindings ?? []).map(b => ({...b, members: [...b.members ?? []].sort()})).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))});};
function normalizedSecrets(rows = []) {return rows.map(row => ({...row, projectId: target.projectId, version: String(row.version)})).sort((a, b) => a.key.localeCompare(b.key));}
function normalizedTrigger(row) {
  if (!Array.isArray(row?.eventFilters)) return row;
  return {...row, eventFilters: [...row.eventFilters].sort((a, b) => digest(a).localeCompare(digest(b)))};
}
// Cloud Functions returns eventFilters in arbitrary order. Preserve the old
// byte-bound baseline: accept only hashes of permutations of these SAME filters,
// with every other metadata byte unchanged. Existing DEV triggers have 3 filters;
// larger legacy arrays remain exact-order/fail-closed rather than factorial work.
function equivalentMetadataDigests(row) {
  const filters = row.eventTrigger?.eventFilters;
  if (!Array.isArray(filters) || filters.length > 3) return [digest(row)];
  const permutations = rows => rows.length ? rows.flatMap((item, i) => permutations(rows.filter((_, n) => n !== i)).map(rest => [item, ...rest])) : [[]];
  return [...new Set(permutations(filters).map(eventFilters => digest({...row, eventTrigger: {...row.eventTrigger, eventFilters}})))].sort();
}
function normalizedFunction(row) {
  const s = row.serviceConfig;if (!row.name?.startsWith(location + '/functions/') || !s) fail('function-target');
  return {name: row.name.split('/').at(-1), state: row.state, runtime: row.buildConfig?.runtime, revision: s.revision, service: s.service,
    cpu: s.availableCpu, memory: s.availableMemory, min: s.minInstanceCount ?? 0, max: s.maxInstanceCount, concurrency: s.maxInstanceRequestConcurrency, timeout: s.timeoutSeconds,
    metadataDigest: digest(row), equivalentMetadataDigests: equivalentMetadataDigests(row)};
}
export async function collectRegistrationGuardEnvironment(send) {
  const functions = await get(send, `https://cloudfunctions.googleapis.com/v2/${location}/functions?pageSize=100`);
  if (!Array.isArray(functions.functions) || functions.functions.length > 100) fail('functions-incomplete');
  const [jobs, hosting, firestore, storage] = await Promise.all(guardEnvironmentReadRoutes().map(url => get(send, url, url.includes('firebasehosting.googleapis.com'))));
  if (!Array.isArray(jobs.jobs) || jobs.jobs.some(row => !row.name.startsWith(location + '/jobs/')) || !hosting.releases?.[0]?.version?.name ||
      !firestore.rulesetName?.startsWith(`projects/${target.projectId}/rulesets/`) || !storage.rulesetName?.startsWith(`projects/${target.projectId}/rulesets/`)) fail('environment-incomplete');
  const body = {projectId: target.projectId, functions: functions.functions.map(normalizedFunction).sort((a, b) => a.name.localeCompare(b.name)),
    workers: functions.functions.filter(row => guardWorkerNames.includes(row.name.split('/').at(-1))).map(row => ({...row, fullName: row.name, name: row.name.split('/').at(-1), runtime: row.buildConfig.runtime})),
    jobs: jobs.jobs.map(row => {const result = structuredClone(row);for (const key of ['lastAttemptTime', 'scheduleTime', 'status', 'userUpdateTime', 'satisfiesPzs']) delete result[key];return result;}).sort((a, b) => a.name.localeCompare(b.name)),
    hosting: hosting.releases[0].version.name, rules: {firestore: firestore.rulesetName, storage: storage.rulesetName}};
  if (body.workers.length !== 2) fail('workers-incomplete');return {...body, digest: digest(body)};
}
export function assertRegistrationGuardEnvironment(before, after, {webMayChange = false, guardPresent = true} = {}) {
  for (const snapshot of [before, after]) {const {digest: hash, ...body} = snapshot ?? {};if (body.projectId !== target.projectId || hash !== digest(body)) fail('snapshot');}
  if (!equal(before.rules, after.rules) || !equal(before.jobs, after.jobs) || !webMayChange && before.hosting !== after.hosting) fail('unrelated-environment-change');
  const selected = [...guardWorkerNames, 'registrationCreateGuardDev'];
  const unchanged = rows => rows.filter(row => !selected.includes(row.name));
  const oldRows = unchanged(before.functions), newRows = unchanged(after.functions);
  const sameFunction = (old, current) => {
    const {metadataDigest: oldHash, equivalentMetadataDigests: ignoredOld, ...oldFields} = old;
    const {metadataDigest: currentHash, equivalentMetadataDigests: alternatives, ...currentFields} = current;
    return equal(oldFields, currentFields) && (oldHash === currentHash || alternatives?.includes(oldHash));
  };
  if (oldRows.length !== newRows.length || oldRows.some((row, i) => !sameFunction(row, newRows[i])) ||
      after.functions.length !== before.functions.length + (guardPresent ? 1 : 0)) fail('unrelated-function-change');
  return true;
}
function sourceOf(row) {return row.buildConfig?.sourceProvenance?.resolvedStorageSource ?? row.buildConfig?.source?.storageSource;}
export async function collectRegistrationGuardWorkerProof({send, plan, before, bundles, context, previousRegistration, names = guardWorkerNames, guardPresent = true, archiveHashes = registrationGuardArchiveHashes}) {
  if (!Array.isArray(bundles) || bundles.length !== 2) fail('bundles');
  if (!Array.isArray(names) || !names.length || names.length > 2 || new Set(names).size !== names.length || names.some(name => !guardWorkerNames.includes(name))) fail('worker-selection');
  const after = await collectRegistrationGuardEnvironment(send);
  assertRegistrationGuardEnvironment(before, after, {webMayChange: true, guardPresent});
  const services = [], revisions = {}, evidence = [];
  for (const name of names) {
    const fn = after.workers.find(row => row.name === name), old = before.workers.find(row => row.name === name), bundle = bundles.find(row => row.name === name);
    if (!fn || !old || !bundle || fn.state !== 'ACTIVE' || fn.runtime !== 'nodejs22') fail('worker-state');
    const s = fn.serviceConfig, previous = old.serviceConfig;
    for (const key of ['runtime', 'entryPoint', 'dockerRepository', 'workerPool', 'environmentVariables', 'automaticUpdatePolicy', 'onDeployUpdatePolicy']) {
      if (!equal(fn.buildConfig[key] ?? null, old.buildConfig[key] ?? null)) fail('worker-build-drift');
    }
    for (const key of ['availableCpu', 'availableMemory', 'minInstanceCount', 'maxInstanceCount', 'maxInstanceRequestConcurrency', 'timeoutSeconds', 'serviceAccountEmail', 'ingressSettings', 'vpcConnector', 'secretVolumes']) {
      if (!equal(s[key] ?? null, previous[key] ?? null)) fail('worker-resource-drift');
    }
    if (!equal(normalizedSecrets(s.secretEnvironmentVariables), normalizedSecrets(previous.secretEnvironmentVariables)) || !equal(normalizedTrigger(fn.eventTrigger ?? null), normalizedTrigger(old.eventTrigger ?? null))) fail('worker-trigger-or-secret-drift');
    let runtime;try {runtime = JSON.parse(s.environmentVariables?.[fields.config] ?? 'null');} catch {fail('worker-environment');}
    if (s.environmentVariables?.[fields.maintenance] !== 'true' || !equal(runtime, registrationGuardRuntimeConfiguration(plan, context))) fail('worker-environment');
    const expected = registrationGuardPreservedWorkerEnvironment({environment: previous.environmentVariables, previousRegistration, plan, context});
    const observed = Object.fromEntries(Object.entries(s.environmentVariables).filter(([key]) => key.startsWith('SHOUTOUT_') && ![fields.config, fields.maintenance].includes(key)));
    if (!equal(expected, observed)) fail('worker-preserved-environment');
    const source = sourceOf(fn);
    if (!source?.bucket?.startsWith(`gcf-v2-sources-${target.number}-${target.region}`) || !/^[1-9][0-9]*$/.test(String(source.generation)) || !source.object?.endsWith('.zip')) fail('source');
    const bytes = await get(send, `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(source.bucket)}/o/${encodeURIComponent(source.object)}?alt=media&generation=${source.generation}`);
    const hashes = archiveHashes(bytes);
    if (Object.keys(hashes).length !== Object.keys(bundle.hashes).length) fail('source-files');
    for (const [file, hash] of Object.entries(bundle.hashes)) {
      const matches = Object.keys(hashes).filter(path => path === file || path.endsWith('/' + file));if (matches.length !== 1 || hashes[matches[0]] !== hash) fail('source-bytes');
    }
    const iam = await get(send, `https://run.googleapis.com/v2/${s.service}:getIamPolicy`), previousIam = old.iamDigest;
    if (!previousIam || iamHash(iam) !== previousIam) fail('worker-invoker-drift');
    services.push(await get(send, `https://run.googleapis.com/v2/${s.service}`));
    const page = await get(send, `https://run.googleapis.com/v2/${s.service}/revisions?pageSize=100`);revisions[s.service.split('/').at(-1)] = page.revisions ?? [];
    evidence.push({name, revision: s.revision, sourceDigest: digest(hashes)});
  }
  const drain = verifyRevisionDrain(target.projectId, before.functions, after.functions, services, revisions, names);
  const result = {planDigest: plan.digest, ready: true, workers: evidence, drain};return {...result, digest: digest(result)};
}
export function registrationGuardLogRequest(plan, revision) {
  if (!/^resumeaccountdeletionjobsdev-[a-z0-9-]+$/.test(revision ?? '')) fail('log-revision');
  return {resourceNames: [`projects/${target.projectId}`], pageSize: 5, orderBy: 'timestamp desc',
    filter: `resource.type="cloud_run_revision" AND resource.labels.service_name="resumeaccountdeletionjobsdev" AND resource.labels.revision_name="${revision}" AND jsonPayload.message="account-deletion-job-recovery" AND timestamp>="${new Date(plan.createdAt).toISOString()}"`};
}
export function registrationGuardWorkerLogRoute(method, url, body) {
  if (method !== 'POST' || url !== guardWorkerLogUrl || !equal(body?.resourceNames, [`projects/${target.projectId}`]) || body.pageSize !== 5 || body.orderBy !== 'timestamp desc') return false;
  return /^resource\.type="cloud_run_revision" AND resource\.labels\.service_name="resumeaccountdeletionjobsdev" AND resource\.labels\.revision_name="resumeaccountdeletionjobsdev-[a-z0-9-]+" AND jsonPayload\.message="account-deletion-job-recovery" AND timestamp>="[0-9TZ:.\-]+"$/.test(body.filter ?? '');
}
export async function observeRegistrationGuardMaintenance({send, plan, revision}) {
  const response = await send('POST', guardWorkerLogUrl, registrationGuardLogRequest(plan, revision));
  // Keep bad selectors and transient read rejection distinguishable. Only a
  // bounded technical projection leaves this boundary; no request is retried.
  if ([429, 503].includes(response?.status)) failRead('maintenance-log', response);
  if (response?.status === 400) fail('maintenance-log-http-400');
  if (response?.status !== 200 || !response.body || typeof response.body !== 'object' || Array.isArray(response.body) ||
      response.body.error !== undefined || !Array.isArray(response.body.entries === undefined ? [] : response.body.entries) ||
      (response.body.entries?.length ?? 0) > 5) fail('maintenance-log');
  const matching = (response.body.entries ?? []).find(row => row?.resource?.labels?.revision_name === revision &&
    row.resource.labels.service_name === 'resumeaccountdeletionjobsdev' && Date.parse(row.timestamp) >= plan.createdAt &&
    row.jsonPayload?.message === 'account-deletion-job-recovery' && row.jsonPayload.registrationWorkBudget === 16 &&
    ['registrationScanned', 'registrationRemoved'].every(key => Number.isSafeInteger(row.jsonPayload[key]) && row.jsonPayload[key] >= 0 && row.jsonPayload[key] <= 16) &&
    row.jsonPayload.registrationRemoved <= row.jsonPayload.registrationScanned);
  return matching ? {observed: true, planDigest: plan.digest, revision, timestamp: matching.timestamp, workBudget: 16,
    scanned: matching.jsonPayload.registrationScanned, removed: matching.jsonPayload.registrationRemoved} : {observed: false};
}
// Binding recorded before deployment, never inferred from absence of metrics.
export async function bindRegistrationGuardWorkerIam(send, environment) {
  const value = structuredClone(environment);delete value.digest;
  for (const row of value.workers) row.iamDigest = iamHash(await get(send, `https://run.googleapis.com/v2/${row.serviceConfig.service}:getIamPolicy`));
  return {...value, digest: digest(value)};
}
