// Finite approved control-plane transport. The old policy is a URL/body
// allowlist, never the live financial authority of this new run.
import { existsSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { capacityManagementBinding, capacityManagementRequest, capacityOperatorAccessToken,
  createCapacityManagementPort, addCapacityIamBinding, removeCapacityIamBinding } from './cloud_capacity_management.mjs';
import { capacityHttpsJson } from './cloud_capacity_live.mjs';
import { capacityOwnedBucket } from './cloud_capacity_resources.mjs';
import { validateCapacityK6LiveAuthorization, capacityK6LiveApproval, capacityK6LiveContinuationApproval } from './cloud_capacity_k6_live_authorization.mjs';
import { isCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read,
  ownCapacityCheckpoint as own } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604';
const check = (ok, code) => { if (!ok) throw Error(code); };
const safe = error => /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-live-management-failed';
const managements = new WeakMap();
export function validateCapacityK6LiveManagement(port, capability, prepaid) {
  const owner = managements.get(port);
  check(owner && owner.prepaid === prepaid && owner.cap() === capability && !owner.closed() &&
    (capability.stage === 'cleanup' ? owner.phase() === 'cleanup' : owner.phase() !== 'cleanup'),
  'capacity-live-management-genuine-owner-required');
  validateCapacityK6LiveAuthorization(capability, prepaid, { stage: capability.stage, cleanup: capability.stage === 'cleanup' });
  return port;
}

export function capacityK6LiveManagementTarget(binding, request, resources, operations, billingAccountHash) {
  check(binding.projectId === p && binding.projectNumber === n, 'capacity-live-management-target');
  const { api, method = 'GET', path, body } = request;
  if (api === 'project' && path === `/v3/projects/${n}:undelete`) {
    check(method === 'POST' && hash(body) === hash({}), 'capacity-live-project-restore-body');
    return 'https://cloudresourcemanager.googleapis.com' + path;
  }
  if (api === 'billing' && path === `/v1/projects/${p}/billingInfo` && method === 'PUT' && body?.billingAccountName) {
    check(Object.keys(body).join() === 'billingAccountName' && /^billingAccounts\/[A-F0-9-]+$/.test(body.billingAccountName) &&
      hash(body.billingAccountName) === billingAccountHash, 'capacity-live-billing-original-account-only');
    return 'https://cloudbilling.googleapis.com' + path;
  }
  return capacityManagementRequest(binding, api, method, path, body, { resources, operations });
}

// Restoring or observing the original deleted project cannot use that same
// project as an active quota consumer. The common policy port still validates
// every target/body; only these exact control-plane calls omit its quota hint.
// No replacement quota project is selected, and the original options stay intact.
export function capacityK6LiveManagementQuotaOptions(target, options, operations = []) {
  const method = options.method ?? 'GET', resourceManager = 'https://cloudresourcemanager.googleapis.com',
    billing = `https://cloudbilling.googleapis.com/v1/projects/${p}/billingInfo`;
  const knownProjectOperation = method === 'GET' && target.startsWith(resourceManager + '/v3/') &&
    !new URL(target).search && !new URL(target).hash &&
    operations.includes('project:' + target.slice((resourceManager + '/v3/').length));
  const quotaIndependent = target === `${resourceManager}/v3/projects/${n}` && method === 'GET' ||
    target === `${resourceManager}/v3/projects/${n}:undelete` && method === 'POST' && hash(options.body) === hash({}) ||
    knownProjectOperation || target === billing && (method === 'GET' || method === 'PUT' &&
      hash(options.body) === hash({ billingAccountName: '' }));
  if (!quotaIndependent) return options;
  return { ...options, headers: Object.fromEntries(Object.entries(options.headers ?? {}).filter(([key]) =>
    key.toLowerCase() !== 'x-goog-user-project')) };
}

export function createCapacityK6LiveManagement(capability, prepaid, proof, file, {
  billingAccountHash, operatorEmail, accessToken = capacityOperatorAccessToken, mock = null, recoverDeadOwner = false,
} = {}) {
  const binding = capacityManagementBinding(proof);
  const approval = prepaid.definition.approval;
  check([capacityK6LiveApproval, capacityK6LiveContinuationApproval].includes(approval) && capability.approval === approval,
    'capacity-live-management-current-approval');
  check(binding.source === capability.source && /^[a-f0-9]{64}$/.test(billingAccountHash ?? ''), 'capacity-live-management-source');
  validateCapacityK6LiveAuthorization(capability, prepaid, { stage: capability.stage, cleanup: capability.stage === 'cleanup' });
  check(mock === null || isCapacityK6LiveOwnedMock(mock), 'capacity-live-management-owned-mock');
  const network = mock ? (target, options) => mock.request(target, options) : capacityHttpsJson;
  // Acquire before reading either journal. A waiting/restarted owner cannot
  // overwrite history it read before the previous owner released its lease.
  const release = own(file + '.lock', recoverDeadOwner);
  let state, inner;
  try { state = existsSync(file) ? read(file) : {
    v: 1, kind: 'capacity-live100-management', approval, definitionDigest: prepaid.definition.digest,
    source: capability.source, billingAccountHash, requests: [], resources: { buckets: [], builds: [], sources: [] }, operations: [],
  };
    check(state.v === 1 && state.kind === 'capacity-live100-management' && Array.isArray(state.requests) && state.requests.length <= 1400 &&
      new Set(state.requests.map(row => row.id)).size === state.requests.length &&
      state.definitionDigest === prepaid.definition.digest && state.source === capability.source &&
      state.billingAccountHash === billingAccountHash && state.approval === approval, 'capacity-live-management-journal-binding');
  } catch (error) { release(); throw error; }
  const pending = new Map(), context = new AsyncLocalStorage(), policies = new Map();
  let closed = false, revoked = false, closing = null, controlObservation = null,
    cap = capability, phase = capability.stage === 'cleanup' ? 'cleanup' : 'bootstrap';
  const revoke = () => { revoked = true; try { prepaid.stop('live-management-unknown-journal'); } catch { /* full reservation remains charged */ } };
  const persist = () => { try { write(file, state); } catch (error) { revoke(); throw error; } };
  function authorize() { check(!closed && !revoked, 'capacity-live-management-closed');
    validateCapacityK6LiveAuthorization(cap, prepaid, { stage: cap.stage, cleanup: phase === 'cleanup' }); }
  function route() {
    if (phase === 'bootstrap') return { phase, endpoint: 'operator.install', account: null };
    if (phase === 'cleanup') return { phase, endpoint: 'operator.cleanup', account: null };
    check(['preparation', 'seededReadiness', 'monitoring-shared', 'recovery'].includes(phase), 'capacity-live-management-phase');
    return { phase, endpoint: 'operator.inspect', account: null };
  }
  const guardedToken = async () => {
    const ctx = context.getStore(); check(ctx && !ctx.tokenRequested, 'capacity-live-management-context');
    authorize(); ctx.ticket = prepaid.take(ctx.route); ctx.tokenRequested = true;
    const token = await accessToken(); authorize(); return token;
  };
  const guardedNetwork = async (target, options) => {
    const ctx = context.getStore(); check(ctx && ctx.ticket && !ctx.sent, 'capacity-live-management-context');
    authorize(); prepaid.claimTicket(ctx.ticket, ctx.route); ctx.sent = true;
    const wireOptions = capacityK6LiveManagementQuotaOptions(target, options, state.operations);
    const response = await network(target, { ...wireOptions, signal: AbortSignal.timeout(15000) });
    ctx.received = true; return response;
  };
  // The legacy port supplies only its proven resource/IAM/CAS/cohort policy.
  // It owns no live financial capability: every socket must cross the genuine
  // new-run context above. Its isolated policy journal never migrates old files.
  try {
    const policyFile = file + '.policy.json';
    if (existsSync(policyFile)) {
      const saved = read(policyFile);
      check(saved.digest === binding.digest && Array.isArray(saved.requests) && saved.requests.length <= 1400,
        'capacity-live-management-policy-binding');
    }
    inner = createCapacityManagementPort(binding, policyFile, { accessToken: guardedToken, network: guardedNetwork,
      operatorEmail, recoverDeadOwner }); persist();
  } catch (error) { inner?.close(); release(); throw error; }
  function cleanupRequest(request) {
    if (phase !== 'cleanup') return;
    const { api, method = 'GET', path, body } = request;
    if (method === 'GET' || method === 'DELETE' || method === 'POST' && /:(?:getIamPolicy|batchGet|runQuery|listCollectionIds)$/.test(path) ||
      api === 'logging' && method === 'POST' && path === '/v2/entries:list' ||
      api === 'auth' && method === 'POST' && path.endsWith('/accounts:batchDelete') ||
      api === 'billing' && method === 'PUT' && hash(body) === hash({ billingAccountName: '' })) return;
    if (api === 'builds' && method === 'POST' && hash(body) === hash({}) &&
        inner.resources().builds.some(name => path === '/v1/' + name + ':cancel')) return;
    if (method === 'POST' && path.endsWith(':setIamPolicy')) {
      const old = policies.get(api + ':' + path.replace(':setIamPolicy', '')), next = body?.policy;
      check(old && old.etag === next?.etag && Array.isArray(next.bindings) && next.bindings.every(row =>
        Array.isArray(row.members) && row.members.every(member => old.bindings.some(prior => prior.role === row.role &&
          hash(prior.condition ?? null) === hash(row.condition ?? null) && prior.members.includes(member)))),
      'capacity-live-cleanup-iam-removal-only'); return;
    }
    if (api === 'firestore' && method === 'POST' && path === `/v1/projects/${p}/databases/(default)/documents:commit`) {
      const writes = body?.writes, w = writes?.[0];
      const old = controlObservation, fields = w?.update?.fields;
      const modeOnly = hash(fields ?? null) === hash({ mode: { stringValue: 'paused' } }) && hash(w?.updateMask ?? null) === hash({ fieldPaths: ['mode'] });
      const withRevision = old && hash(fields ?? null) === hash({ mode: { stringValue: 'paused' }, revision: { integerValue: String(old.revision + 1) } }) &&
        hash(w?.updateMask ?? null) === hash({ fieldPaths: ['mode', 'revision'] });
      check(hash(Object.keys(body ?? {}).sort()) === hash(['writes']) && Array.isArray(writes) && writes.length === 1 &&
        hash(Object.keys(w ?? {}).sort()) === hash(['currentDocument', 'update', 'updateMask']) &&
        hash(Object.keys(w.update ?? {}).sort()) === hash(['fields', 'name']) &&
        w.update.name === `projects/${p}/databases/(default)/documents/capacityControl/current` &&
        old && (modeOnly || withRevision) && w.currentDocument?.updateTime === old.updateTime &&
        Object.keys(w.currentDocument).join() === 'updateTime',
      'capacity-live-cleanup-pause-cas-only'); return;
    }
    throw Error('capacity-live-cleanup-mutation-refused');
  }
  function track(work, monitoring = false) { pending.set(work, monitoring); return work.finally(() => pending.delete(work)); }
  async function execute(row, operation) {
    const ctx = { route: { phase: row.phase, endpoint: row.endpoint, account: null }, ticket: null, tokenRequested: false, sent: false };
    let settlementAttempted = false;
    try {
      const response = await context.run(ctx, operation);
      row.state = 'received'; row.response = response; row.completedAt = Date.now(); persist();
      check(ctx.sent && ctx.ticket, 'capacity-live-management-missing-send');
      settlementAttempted = true; prepaid.settle(ctx.ticket, response.status >= 200 && response.status < 500 ? 'done' : 'uncertain');
      if (response.status >= 500) throw Error('capacity-live-management-http-uncertain');
      row.state = 'done'; state.resources = inner.resources(); persist(); return response;
    } catch (error) {
      if (ctx.policy && (ctx.received || typeof error?.code === 'string' && /^E[A-Z]+$/.test(error.code))) revoke();
      if (ctx.ticket && !settlementAttempted) { try { prepaid.settle(ctx.ticket, 'uncertain'); } catch { /* no refund */ } }
      row.state = 'uncertain'; row.failure = safe(error);
      // An unknown journal replacement closes this owner. Never overwrite it
      // again from stale memory; close() still drains work and releases leases.
      if (!revoked) { try { persist(); } catch { /* persist revoked the owner */ } }
      try { prepaid.stop('live-management-no-automatic-retry'); } catch { /* already stopped */ }
      throw Error(safe(error));
    }
  }
  const api = {
    setPhase(next, nextCapability = cap) {
      check(['bootstrap', 'preparation', 'seededReadiness', 'monitoring-shared', 'recovery', 'cleanup'].includes(next) &&
        !closed && !revoked && (pending.size === 0 || next !== 'cleanup' && [...pending.values()].every(Boolean)) &&
        (phase !== 'cleanup' || next === 'cleanup'), 'capacity-live-management-phase-transition');
      check(nextCapability.definitionDigest === cap.definitionDigest, 'capacity-live-management-capability-changed');
      validateCapacityK6LiveAuthorization(nextCapability, prepaid, { stage: nextCapability.stage, cleanup: next === 'cleanup' });
      check(next === 'cleanup' ? nextCapability.stage === 'cleanup' : ['bootstrap', 'workload'].includes(nextCapability.stage),
        'capacity-live-management-stage');
      cap = nextCapability; phase = next; route();
    },
    async request(request) {
      authorize();
      check(typeof request.id === 'string' && /^[A-Za-z0-9_/-]{1,160}$/.test(request.id) && state.requests.length < 1400,
        'capacity-live-management-finite-id');
      const { id, api: service, method = 'GET', path, body } = request;
      cleanupRequest(request);
      if (phase === 'bootstrap' && service === 'firestore' && path.endsWith(':runQuery')) {
        const limit = Number(body?.structuredQuery?.limit?.value ?? body?.structuredQuery?.limit);
        check(Number.isInteger(limit) && limit >= 1 && limit <= 50 && !body?.explainOptions?.analyze,
          'capacity-live-bootstrap-query-fifty-read-ceiling');
      }
      if (!['bootstrap', 'cleanup'].includes(phase)) check(method === 'GET' || method === 'POST' &&
        (/:(?:getIamPolicy|batchGet|runQuery|listCollectionIds)$/.test(path) || service === 'logging' && path === '/v2/entries:list'),
      'capacity-live-management-inspection-read-only');
      const target = capacityK6LiveManagementTarget(binding, { api: service, method, path, body }, inner.resources(), new Set(state.operations), billingAccountHash),
        fingerprint = hash({ service, method, path, body: body ?? null }), prior = state.requests.find(row => row.id === id);
      if (prior) { check(prior.fingerprint === fingerprint && prior.state === 'done', 'capacity-live-management-uncertain-no-retry');
        return structuredClone(prior.response); }
      const monitoring = service === 'monitoring' && method === 'GET' && new URL(target).pathname.endsWith('/timeSeries');
      check(!monitoring || phase !== 'cleanup', 'capacity-live-cleanup-monitoring-refused');
      const ticketRoute = monitoring ? { phase: 'monitoring-shared', endpoint: 'operator.inspect', account: null } : route();
      const row = { id, api: service, method, path, fingerprint,
        phase: ticketRoute.phase, endpoint: ticketRoute.endpoint, startedAt: Date.now(), state: 'intent', response: null };
      state.requests.push(row); persist();
      return track(execute(row, async () => {
          const special = service === 'project' && path === `/v3/projects/${n}:undelete` ||
            service === 'billing' && method === 'PUT' && Boolean(body?.billingAccountName) ||
            method === 'GET' && state.operations.includes(service + ':' + path.replace(/^\/v[^/]+\//, ''));
          context.getStore().policy = !special;
          const response = special ? await guardedNetwork(target, { method, body,
            headers: { Authorization: 'Bearer ' + await guardedToken() } }) : await inner.request({ id, api: service, method, path, body });
          if (response.data?.name && /(?:^|\/)operations\//.test(response.data.name)) {
            state.operations = [...new Set([...state.operations, service + ':' + response.data.name])];
          }
          if (path.endsWith(':getIamPolicy') && response.status >= 200 && response.status < 300)
            policies.set(service + ':' + path.replace(':getIamPolicy', ''), { ...response.data, bindings: response.data.bindings ?? [] });
          if (service === 'firestore' && method === 'GET' && path === `/v1/projects/${p}/databases/(default)/documents/capacityControl/current`) {
            const revision = response.data?.fields?.revision?.integerValue;
            controlObservation = response.status === 200 && /^(?:0|[1-9][0-9]*)$/.test(revision ?? '') &&
              Number.isSafeInteger(Number(revision)) && Number(revision) < Number.MAX_SAFE_INTEGER && typeof response.data?.updateTime === 'string'
              ? { updateTime: response.data.updateTime, revision: Number(revision) } : null;
          }
          if (service === 'firestore' && method === 'POST' && path.endsWith('/documents:commit')) controlObservation = null;
          return response;
      }), monitoring);
    },
    async upload(target, options) {
      authorize(); check(phase === 'bootstrap' && options.method === 'PUT' && Buffer.isBuffer(options.rawBody) &&
        options.rawBody.length <= 10 * 1024 * 1024, 'capacity-live-source-upload-shape');
      const url = new URL(target), path = decodeURIComponent(url.pathname), m = /^\/([^/]+)\/(.+\.zip)$/.exec(path);
      check(url.origin === 'https://storage.googleapis.com' && !url.hash && !url.username && !url.password && m && capacityOwnedBucket(m[1]) &&
        inner.resources().buckets.includes(m[1]), 'capacity-live-source-upload-target');
      const fingerprint = hash({ path, bytes: hash(options.rawBody.toString('base64')) });
      check(!state.requests.some(row => row.id === 'source-upload'), 'capacity-live-source-upload-once');
      const ticketRoute = route(), row = { id: 'source-upload', api: 'storage', method: 'PUT', path,
        fingerprint, phase, endpoint: ticketRoute.endpoint, startedAt: Date.now(), state: 'intent' };
      state.requests.push(row); persist();
      return track(execute(row, async () => { await guardedToken();
        const response = await guardedNetwork(target, options);
        check(response.status >= 200 && response.status < 300, 'capacity-live-source-upload-rejected'); return response; }));
    },
    resources: () => inner.resources(),
    registerSource(source, metadata, md5) { authorize();
      try { inner.registerSource(source, metadata, md5); state.resources = inner.resources(); persist(); }
      catch (error) { revoke(); throw error; } },
    history: () => structuredClone(state.requests),
    summary: () => ({ requests: state.requests.length, workRequests: state.requests.filter(row => row.phase !== 'cleanup').length,
      cleanupRequests: state.requests.filter(row => row.phase === 'cleanup').length,
      uncertainRequests: state.requests.filter(row => row.state !== 'done').length, phase, closed: closed || revoked, revoked }),
    close() { if (!closing) { closed = true; closing = (async () => {
      try { await Promise.allSettled([...pending.keys()]); } finally { inner.close(); release(); }
    })(); } return closing; },
  };
  managements.set(api, { prepaid, cap: () => cap, phase: () => phase, closed: () => closed || revoked });
  return Object.freeze(api);
}

// Re-exporting the existing exact role/member mutation logic avoids adding
// any new IAM role or broadening its project/secret/signer scopes.
export { addCapacityIamBinding, removeCapacityIamBinding };
