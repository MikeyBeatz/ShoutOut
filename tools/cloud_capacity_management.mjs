// Approved B management boundary, fixed to the newly created isolated project.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Buffer } from 'node:buffer';
import { dirname, resolve } from 'node:path';
import { capacityProjectId, capacityEndpoints, capacityReleasePhase } from '../functions/capacity_profile.js';
import { capacityProjectNumber, capacityHttpsJson } from './cloud_capacity_live.mjs';
import { requireCapacity as check, digestCapacity, verifyCapacityDigest } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint, ownCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
import { capacityExtraHosts, capacityResourceRequest, observeCapacityResources, registerCapacitySource, capacityFunctionCreateBody } from './cloud_capacity_resources.mjs';

export const capacityRequiredChecks = Object.freeze([...requiredTransitionChecks,
  'Test prepared capacity profile and owned cloud adapter', 'Test capacity cost bounds and continuing retention']);
export function capacityManagementBinding(proof) {
  check(proof?.dirty === '' && /^[a-f0-9]{40}$/.test(proof.commit ?? '') && proof.ci?.headSha === proof.commit &&
    proof.ci.status === 'completed' && proof.ci.conclusion === 'success' && proof.ci.workflowName === 'Flutter checks' &&
    capacityRequiredChecks.every(name => proof.ci.jobs?.some(job => job.conclusion === 'success' &&
      job.steps?.some(step => step.name === name && step.conclusion === 'success'))), 'capacity-management-exact-full-ci-required');
  return digestCapacity({ v: 1, projectId: capacityProjectId, projectNumber: capacityProjectNumber, source: proof.commit,
    ciDigest: hash(proof.ci), approval: 'call_461fe16d71564391b486d047dfbffe6d', budgetCzkGross: 1000, maxRequests: 1400 });
}
const runtime = `serviceAccount:capacity-runtime@${capacityProjectId}.iam.gserviceaccount.com`;
export function addCapacityIamBinding(policy, role, member, scope, operatorEmail) {
  const allowed = scope === 'project' ? ['roles/datastore.user', 'roles/firebaseauth.viewer'].includes(role) && member === runtime :
    scope === 'secret' ? role === 'roles/secretmanager.secretAccessor' && member === runtime :
    scope === 'signer' ? role === 'roles/iam.serviceAccountTokenCreator' && member === 'user:' + operatorEmail :
    scope === 'callable' ? role === 'roles/run.invoker' && member === 'allUsers' : false;
  check(allowed && policy?.etag && Array.isArray(policy.bindings), 'capacity-iam-binding-not-approved');
  const result = structuredClone(policy);
  let binding = result.bindings.find(row => row.role === role && !row.condition);
  if (!binding) { binding = { role, members: [] }; result.bindings.push(binding); }
  if (!binding.members.includes(member)) binding.members.push(member);
  return result;
}
export function removeCapacityIamBinding(policy, role, member, scope, operatorEmail) {
  addCapacityIamBinding(policy, role, member, scope, operatorEmail); // Same approved role/member boundary.
  const result = structuredClone(policy);
  for (const row of result.bindings) if (row.role === role && !row.condition) row.members = row.members.filter(value => value !== member);
  result.bindings = result.bindings.filter(row => row.members.length);
  return result;
}

const services = new Set(['firestore.googleapis.com', 'cloudfunctions.googleapis.com', 'run.googleapis.com',
  'cloudbuild.googleapis.com', 'artifactregistry.googleapis.com', 'secretmanager.googleapis.com', 'iam.googleapis.com',
  'iamcredentials.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'firebaseappcheck.googleapis.com',
  'firebase.googleapis.com', 'logging.googleapis.com', 'monitoring.googleapis.com', 'cloudbilling.googleapis.com']);
const hosts = { project: 'cloudresourcemanager.googleapis.com', firestore: 'firestore.googleapis.com',
  iam: 'iam.googleapis.com', secrets: 'secretmanager.googleapis.com', firebase: 'firebase.googleapis.com',
  appcheck: 'firebaseappcheck.googleapis.com', auth: 'identitytoolkit.googleapis.com', services: 'serviceusage.googleapis.com',
  functions: 'cloudfunctions.googleapis.com', run: 'run.googleapis.com', monitoring: 'monitoring.googleapis.com', logging: 'logging.googleapis.com' };

function capacityDebugTokenId(id) {
  if (/^[a-f0-9-]+$/.test(id)) return true; // Previously supported resource IDs.
  if (!/^[A-Za-z0-9_-]{48}$/.test(id)) return false;
  // The actual provider create response encodes its UUID resource ID. Accept
  // that canonical representation, not arbitrary opaque paths or token values.
  const decoded = Buffer.from(id, 'base64url').toString('utf8');
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(decoded) &&
    Buffer.from(decoded, 'utf8').toString('base64url') === id;
}

export function capacityManagementRequest(binding, api, method, path, body, { operations = new Set(), resources = {} } = {}) {
  verifyCapacityDigest(binding);
  check(binding.projectId === capacityProjectId && binding.projectNumber === capacityProjectNumber &&
    binding.maxRequests === 1400 && binding.budgetCzkGross === 1000 && binding.approval === 'call_461fe16d71564391b486d047dfbffe6d', 'capacity-management-binding-required');
  if (Object.hasOwn(capacityExtraHosts, api)) {
    const operation = typeof path === 'string' ? path.replace(/^\/v[123]\//, '') : '';
    if (method === 'GET' && operations.has(api + ':' + operation)) return 'https://' + capacityExtraHosts[api] + path;
    return capacityResourceRequest(api, method, path, body, resources);
  }
  check(Object.hasOwn(hosts, api) && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method) && typeof path === 'string' &&
    /^\/v[123](?:beta\d*)?\//.test(path) && !path.includes('..') && !path.includes('\\'), 'capacity-management-target-refused');
  const target = new URL(path, 'https://' + hosts[api]);
  check(!/%2[fFeE]|%5[cC]/i.test(target.pathname) && new Set(target.searchParams.keys()).size === target.searchParams.size,
    'capacity-management-target-refused');
  const plain = decodeURIComponent(target.pathname), p = capacityProjectId, n = capacityProjectNumber;
  const matchProject = plain.startsWith('/v1/projects/' + p + '/') || plain.startsWith('/v1/projects/' + n + '/') ||
    plain.startsWith('/v2/projects/' + p + '/') || plain.startsWith('/v1beta1/projects/' + p + '/') ||
    plain.startsWith('/v1beta/projects/' + n + '/') || plain.startsWith('/v1beta/projects/' + p + '/') || plain.startsWith('/v3/projects/' + p + '/');
  const operation = plain.replace(/^\/v[^/]+\//, '');
  let allowed = operations.has(api + ':' + operation) && method === 'GET';
  if (api === 'project') allowed ||= (plain === '/v3/projects/' + n && ['GET', 'DELETE'].includes(method) && target.search === '' && body === undefined) ||
    (['/v1/projects/' + p + ':getIamPolicy', '/v1/projects/' + p + ':setIamPolicy'].includes(plain) && method === 'POST');
  else if (api === 'iam') allowed ||= ['capacity-runtime', 'capacity-signer'].some(name => {
    const ref = `/v1/projects/${p}/serviceAccounts/${name}@${p}.iam.gserviceaccount.com`;
    return plain === ref && ['GET', 'DELETE'].includes(method) ||
      [ref + ':getIamPolicy', ref + ':setIamPolicy'].includes(plain) && method === 'POST';
  }) || plain === `/v1/projects/${p}/serviceAccounts` && method === 'POST';
  else if (api === 'services') {
    allowed ||= plain === '/v1/projects/' + n + '/services:batchEnable' && method === 'POST' &&
      Array.isArray(body?.serviceIds) && body.serviceIds.length <= services.size && body.serviceIds.every(name => services.has(name));
    allowed ||= plain.startsWith('/v1/projects/' + n + '/services/') && method === 'GET' && services.has(plain.split('/').at(-1));
  } else if (api === 'firestore') {
    allowed ||= matchProject && /^\/v1\/projects\/[^/]+\/databases(?:\/\(default\)(?:\/(?:documents|collectionGroups)(?:[/:].*)?)?)?$/.test(plain);
    if (method === 'POST' && plain.endsWith('/databases')) check(body?.databaseEdition === 'STANDARD' && body.locationId === 'europe-west3' &&
      body.type === 'FIRESTORE_NATIVE' && target.searchParams.get('databaseId') === '(default)', 'capacity-standard-frankfurt-required');
    if (plain.endsWith('/documents:commit')) check(body?.writes?.length <= 50 && body.writes.every(write => {
      const name = write.update?.name ?? write.delete;
      return name?.startsWith(`projects/${p}/databases/(default)/documents/`) && !name.includes('..');
    }), 'capacity-management-write-batch-refused');
    if (plain.endsWith(':runQuery')) {
      const query = body?.structuredQuery, limit = Number(query?.limit?.value ?? query?.limit);
      const explain = body?.explainOptions?.analyze === true && query?.select?.fields?.length > 0 &&
        query.select.fields.every(field => field.fieldPath === '__name__');
      check(Number.isInteger(limit) && limit >= 1 && limit <= (explain ? 202 : 50), 'capacity-management-query-limit-required');
    }
    if (method === 'GET' && plain.includes('/documents/')) {
      const parts = plain.split('/documents/')[1].split('/');
      if (parts.length % 2 === 1) check(Number(target.searchParams.get('pageSize')) >= 1 && Number(target.searchParams.get('pageSize')) <= 50, 'capacity-management-list-limit-required');
    }
    if (plain.endsWith(':listCollectionIds')) check(Number(body?.pageSize) >= 1 && Number(body.pageSize) <= 50, 'capacity-management-list-limit-required');
    if (plain.endsWith(':batchGet')) check(Array.isArray(body?.documents) && body.documents.length <= 50 && body.documents.every(name => name.startsWith(`projects/${p}/databases/(default)/documents/`)), 'capacity-management-read-batch-refused');
    if (method === 'PATCH') check(!Object.hasOwn(body ?? {}, 'ttlConfig') && !target.searchParams.get('updateMask')?.includes('ttl'), 'capacity-no-ttl-change');
    if (method === 'DELETE') check(plain === `/v1/projects/${p}/databases/(default)` && target.searchParams.size === 1 &&
      Boolean(target.searchParams.get('etag')), 'capacity-database-delete-precondition-required');
  } else if (api === 'secrets') allowed ||= matchProject && /^\/v1\/projects\/[^/]+\/secrets(?:\/SHOUTOUT_(?:FEED_CURSOR|ARCHIVE_IDENTITY)_KEY(?:\/versions(?:\/\d+(?::access)?)?|:addVersion|:getIamPolicy|:setIamPolicy)?)?$/.test(plain);
  else if (api === 'firebase') allowed ||= matchProject && /^\/v1beta1\/projects\/[^/]+\/webApps(?:\/1:[0-9]+:web:[a-f0-9]+(?:\/config)?)?$/.test(plain);
  else if (api === 'appcheck') {
    const tokenPath = /^\/v1(?:beta)?\/projects\/[^/]+\/apps\/1:256947301604:web:[a-f0-9]+\/debugTokens(?:\/([^/]+))?$/.exec(plain);
    allowed ||= matchProject && tokenPath && (!tokenPath[1] || capacityDebugTokenId(tokenPath[1]));
  }
  else if (api === 'auth') allowed ||= matchProject && (/^\/v1\/projects\/[^/]+\/(?:accounts:batchGet|accounts:batchCreate|accounts:batchDelete)$/.test(plain) ||
    plain === '/v2/projects/' + p + '/config' && (method === 'GET' || method === 'PATCH' &&
      target.searchParams.get('updateMask') === 'client.permissions' &&
      hash(body) === hash({ client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } })) ||
    plain === '/v2/projects/' + p + '/identityPlatform:initializeAuth' && method === 'POST' && Object.keys(body ?? {}).length === 0);
  else if (api === 'functions' || api === 'run') {
    const names = capacityEndpoints.map(name => api === 'run' ? name.toLowerCase() : name);
    if (api === 'functions' && method === 'GET' && plain === `/v2/projects/${p}/locations/-/functions`) {
      allowed ||= target.searchParams.size === 1 && target.searchParams.get('pageSize') === '50';
    }
    allowed ||= matchProject && plain.startsWith('/v2/projects/' + p + '/locations/europe-west3/') &&
      (method === 'GET' && plain.endsWith(api === 'run' ? '/services' : '/functions') || names.some(name =>
        plain.endsWith('/' + name) && (method === 'GET' || api === 'functions' && method === 'DELETE') ||
        method === (api === 'run' ? 'GET' : 'POST') && plain.endsWith('/' + name + ':getIamPolicy') ||
        method === 'POST' && plain.endsWith('/' + name + ':setIamPolicy')));
    if (api === 'functions' && plain === `/v2/projects/${p}/locations/europe-west3/functions:generateUploadUrl`) allowed ||= method === 'POST' && target.search === '' && hash(body) === hash({ environment: 'GEN_2' });
    if (api === 'functions' && plain === `/v2/projects/${p}/locations/europe-west3/functions` && method === 'POST') {
      const name = target.searchParams.get('functionId'), env = body?.serviceConfig?.environmentVariables;
      check(target.searchParams.size === 1 && target.searchParams.has('functionId'), 'capacity-function-create-query-refused');
      const source = body?.buildConfig?.source?.storageSource;
      const expected = capacityFunctionCreateBody({ projectId: p, projectNumber: n, source: binding.source,
        appId: env?.SHOUTOUT_CAPACITY_APP_ID, uidPrefix: env?.SHOUTOUT_CAPACITY_UID_PREFIX }, name, source);
      check(hash(body) === hash(expected) && resources.sources?.some(row => hash(row) === hash(source)), 'capacity-function-create-not-approved'); allowed = true;
    }
  } else if (api === 'monitoring') allowed ||= matchProject && method === 'GET' && plain.endsWith('/timeSeries');
  else if (api === 'logging') allowed ||= method === 'POST' && plain === '/v2/entries:list' && body?.resourceNames?.length === 1 && body.resourceNames[0] === 'projects/' + p;
  check(allowed, 'capacity-management-resource-not-approved');
  if (api === 'secrets' && plain.endsWith(':getIamPolicy')) check(method === 'GET' && body === undefined,
    'capacity-secret-policy-read-get-required');
  if (api === 'run' && plain.endsWith(':getIamPolicy')) check(method === 'GET' && body === undefined && target.search === '',
    'capacity-run-policy-read-get-required');
  if (api === 'iam' && plain.endsWith('/serviceAccounts') && method === 'POST') check(['capacity-runtime', 'capacity-signer'].includes(body?.accountId), 'capacity-service-account-not-approved');
  if (api === 'secrets' && plain.endsWith('/secrets') && method === 'POST') check(['SHOUTOUT_FEED_CURSOR_KEY', 'SHOUTOUT_ARCHIVE_IDENTITY_KEY'].includes(target.searchParams.get('secretId')), 'capacity-secret-not-approved');
  if (api === 'auth' && method === 'POST' && /:batch(?:Create|Delete)$/.test(plain)) {
    check(Object.keys(body ?? {}).every(key => plain.endsWith(':batchCreate') ? key === 'users' : ['localIds', 'force'].includes(key)), 'capacity-auth-extra-fields-refused');
    const records = plain.endsWith(':batchCreate') ? body?.users : body?.localIds?.map(localId => ({ localId }));
    check(Array.isArray(records) && records.length > 0 && records.length <= 100 && new Set(records.map(row => row.localId)).size === records.length && records.every(record =>
      /^cap_[a-f0-9]{12}_(?:0|[1-9][0-9]?)$/.test(record.localId ?? '') &&
      (plain.endsWith(':batchDelete') || record.email === record.localId + '@example.invalid' && record.emailVerified === true &&
        Object.keys(record).every(key => ['localId', 'email', 'emailVerified', 'displayName', 'createdAt'].includes(key)))), 'capacity-synthetic-auth-only');
  }
  if (api === 'auth' && plain.endsWith('/accounts:batchGet')) check(method === 'GET' &&
    Number(target.searchParams.get('maxResults')) >= 1 && Number(target.searchParams.get('maxResults')) <= 100, 'capacity-auth-inventory-limit-required');
  check(!target.searchParams.has('key') && !target.searchParams.has('access_token'), 'capacity-management-token-in-url-refused');
  return target.href;
}

export async function capacityOperatorAccessToken() {
  const require = createRequire(new URL('./package.json', import.meta.url));
  const auth = require('firebase-tools/lib/auth.js'), account = auth.getGlobalDefaultAccount();
  check(account?.tokens?.refresh_token, 'capacity-operator-login-required');
  const token = await auth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform']);
  return token.access_token;
}
export function capacityOperatorEmail() {
  const require = createRequire(new URL('./package.json', import.meta.url));
  const account = require('firebase-tools/lib/auth.js').getGlobalDefaultAccount();
  check(typeof account?.user?.email === 'string' && account.user.email.includes('@'), 'capacity-operator-login-required');
  return account.user.email;
}

export function capacityCleanupFunding(requests, manifestDigest, escrow, bank) {
  check(bank?.digest === manifestDigest && escrow?.digest === manifestDigest && escrow.slots === 650 &&
    escrow.next === escrow.results?.length && escrow.next <= 650 && Array.isArray(requests) && requests.length <= 1400,
    'capacity-management-funding-binding');
  check(new Set(requests.map(row => row.id)).size === requests.length && requests.every(row => typeof row.id === 'string' &&
    /^[a-f0-9]{64}$/.test(row.fingerprint ?? '')), 'capacity-management-funding-history');
  const slots = new Map();
  for (const [slot, row] of escrow.results.entries()) {
    const op = bank.operations?.['cleanup/' + slot];
    check(!slots.has(row.proof) && /^[a-f0-9]{64}$/.test(row.proof ?? '') &&
      op?.endpoint === 'operator.cleanup' && op.fingerprint === hash({ digest: manifestDigest, slot }),
      'capacity-management-funding-reservation-required');
    slots.set(row.proof, slot);
  }
  const funded = {}, used = new Set();
  for (const [index, row] of requests.entries()) {
    const proof = row.id.startsWith('teardown/') ? hash({ digest: manifestDigest, id: row.id, fingerprint: row.fingerprint }) :
      /^(preflight-guard|preflight-bootstrap|ready)\//.test(row.id) ? hash({ manifest: manifestDigest, admission: row.id, at: index }) : null;
    if (proof && slots.has(proof)) {
      check(!used.has(proof), 'capacity-management-funding-slot-reused'); used.add(proof); funded[row.id] = proof;
    }
  }
  return { funded, workRequests: requests.length - used.size, cleanupRequests: used.size };
}

export function createCapacityManagementPort(binding, file, { accessToken = capacityOperatorAccessToken, network = capacityHttpsJson, operatorEmail, recoverDeadOwner = false,
  cleanupFinancing = null,
  releasePhase = capacityReleasePhase } = {}) {
  check(releasePhase === 'off' || releasePhase === capacityReleasePhase, 'capacity-management-release-escalation');
  verifyCapacityDigest(binding); const release = ownCapacityCheckpoint(file + '.lock', recoverDeadOwner);
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: binding.digest, requests: [], operations: [], policyHashes: {}, authImport: null };
  check(state.digest === binding.digest && Array.isArray(state.requests) && state.requests.length <= 1400, 'capacity-management-checkpoint-mismatch');
  const policies = new Map();
  state.resources ??= { buckets: [], builds: [], sources: [] }; state.functionCreates ??= [];
  const updateFunding = () => {
    if (!cleanupFinancing) return null;
    check(cleanupFinancing.escrowFile === resolve(dirname(file), 'cleanup-escrow.json') &&
      cleanupFinancing.bankFile === resolve(dirname(file), 'bank.json'), 'capacity-management-funding-files');
    const bank = readCapacityCheckpoint(cleanupFinancing.bankFile);
    check(bank.kind !== 'capacity-append-marker', 'capacity-management-append-local-only');
    const counts = capacityCleanupFunding(state.requests, cleanupFinancing.manifestDigest,
      readCapacityCheckpoint(cleanupFinancing.escrowFile), bank);
    check(Object.entries(state.cleanupFunding ?? {}).every(([id, proof]) => counts.funded[id] === proof), 'capacity-management-funding-proof-lost');
    state.cleanupFunding = counts.funded; return counts;
  };
  let funding;
  try { funding = updateFunding(); } catch (error) { release(); throw error; }
  let closed = false;
  return {
    async request({ id, api, method = 'GET', path, body }) {
      check(!closed && /^[a-zA-Z0-9_/-]{1,120}$/.test(id ?? '') && state.requests.length < binding.maxRequests, 'capacity-management-request-budget');
      const url = capacityManagementRequest(binding, api, method, path, body, { operations: new Set(state.operations), resources: state.resources });
      const readOnly = method === 'GET' || method === 'POST' && /:(?:getIamPolicy|batchGet|runQuery|listCollectionIds)$/.test(path) ||
        api === 'logging' && method === 'POST' && path === '/v2/entries:list';
      check(network !== capacityHttpsJson || releasePhase === 'active' || readOnly, 'capacity-management-release-off');
      const fingerprint = hash({ api, method, path, body: body ?? null });
      check(!state.requests.some(row => row.id === id), 'capacity-management-inventory-before-retry');
      if (api === 'functions' && method === 'POST' && new URL(url).pathname.endsWith('/functions')) {
        const name = body.name.split('/').at(-1);
        check(!state.functionCreates.includes(name) && state.functionCreates.length < 8, 'capacity-function-create-once-required');
        state.functionCreates.push(name);
      }
      if (api === 'auth' && path.endsWith('/accounts:batchCreate')) {
        const users = body.users, prefix = users[0]?.localId.slice(0, -users[0].localId.split('_').at(-1).length);
        check(!state.authImport && users.length === 100 && users.every(user => user.localId.startsWith(prefix)), 'capacity-auth-single-cohort-required');
        state.authImport = { prefix, uids: users.map(user => user.localId).sort(), fingerprint };
      }
      if (api === 'auth' && path.endsWith('/accounts:batchDelete')) check(state.authImport &&
        body.localIds.every(uid => state.authImport.uids.includes(uid)), 'capacity-auth-delete-outside-owned-cohort');
      if (path.endsWith(':setIamPolicy')) {
        const key = api + ':' + path.replace(':setIamPolicy', ''), old = policies.get(key), policy = body?.policy;
        check(old && old.etag === policy?.etag, 'capacity-iam-observation-required');
        let candidate = structuredClone(old);
        const scope = api === 'project' ? 'project' : api === 'secrets' ? 'secret' : api === 'run' ? 'callable' : 'signer';
        for (const oldBinding of old.bindings) for (const member of oldBinding.members) {
          if (!policy.bindings.some(row => row.role === oldBinding.role && hash(row.condition ?? null) === hash(oldBinding.condition ?? null) && row.members.includes(member))) {
            check(!oldBinding.condition, 'capacity-iam-conditional-removal-refused');
            candidate = removeCapacityIamBinding(candidate, oldBinding.role, member, scope, operatorEmail);
          }
        }
        for (const binding of policy.bindings) for (const member of binding.members) {
          if (old.bindings.some(row => row.role === binding.role && hash(row.condition ?? null) === hash(binding.condition ?? null) && row.members.includes(member))) continue;
          candidate = addCapacityIamBinding(candidate, binding.role, member, scope, operatorEmail);
        }
        check(hash(candidate) === hash(policy), 'capacity-iam-unapproved-policy-change');
      }
      const row = { id, fingerprint, api, method, state: 'uncertain', responseHash: null };
      state.requests.push(row); funding = updateFunding(); writeCapacityCheckpoint(file, state);
      const token = await accessToken();
      const response = await network(url, { method, body, headers: { Authorization: 'Bearer ' + token, 'x-goog-user-project': capacityProjectId }, signal: AbortSignal.timeout(25000) });
      row.state = response.status >= 200 && response.status < 300 ? 'done' : 'rejected'; row.status = response.status; row.responseHash = hash(response.data);
      if (typeof response.data?.name === 'string' && /(?:^|\/)operations\//.test(response.data.name)) state.operations.push(api + ':' + response.data.name);
      if (row.state === 'done') observeCapacityResources(state.resources, api, response.data, binding.source);
      if (path.endsWith(':getIamPolicy') && row.state === 'done') {
        const key = api + ':' + path.replace(':getIamPolicy', '');
        const policy = { ...response.data, bindings: response.data.bindings ?? [] };
        policies.set(key, policy); state.policyHashes[key] = hash(policy);
      }
      funding = updateFunding(); writeCapacityCheckpoint(file, state);
      return response;
    },
    summary: () => ({ digest: binding.digest, requests: state.requests.length, uncertain: state.requests.filter(row => row.state === 'uncertain').length,
      ...(funding ? { workRequests: funding.workRequests, cleanupRequests: funding.cleanupRequests } : {}) }),
    history: () => state.requests.map(({ id, fingerprint, state, responseHash }) => ({ id, fingerprint, state, responseHash })),
    resources: () => structuredClone(state.resources),
    registerSource(source, metadata, md5) { registerCapacitySource(state.resources, source, metadata, md5); writeCapacityCheckpoint(file, state); },
    close() { if (!closed) { closed = true; release(); } },
  };
}
