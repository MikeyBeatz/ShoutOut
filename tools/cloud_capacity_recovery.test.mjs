import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { planCapacityCloudInstallation, executeCapacityCloudInstallation } from './cloud_capacity_installation.mjs';
import { reconcileCapacityInstallation } from './cloud_capacity_recovery.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', source = 'a'.repeat(40), appId = `1:${n}:web:` + 'b'.repeat(22);
const binding = () => capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
function pending(request, data, { status = 200 } = {}) {
  const b = binding(), plan = planCapacityCloudInstallation(b), calls = [];
  const step = { request: { id: 'install/1/owned', ...request }, fingerprint: hash({ api: request.api, method: request.method, path: request.path, body: request.body ?? null }), response: null };
  let state = { source, planDigest: plan.digest, pending: 'owned', preparedAt: 0, requests: 2, private: {}, steps: [step] };
  const port = { async request(request) {
    calls.push(request); capacityManagementRequest(b, request.api, request.method, request.path, request.body);
    if (request.api === 'project') return { status: 200, data: { projectId: p, name: 'projects/' + n, state: 'ACTIVE' } };
    return { status, data: typeof data === 'function' ? data(request) : data };
  } };
  return { b, plan, port, calls, state: () => state, load: () => structuredClone(state), save: value => { state = structuredClone(value); } };
}
const recover = f => reconcileCapacityInstallation(f.plan, f.b, f.port, { load: f.load, save: f.save });
const isObservation = row => row.method === 'GET' || row.path.endsWith(':getIamPolicy') || row.path.endsWith(':batchGet');

test('legacy secret policy POST is corrected only by a successful GET, retaining original intent evidence', async () => {
  const request = { api: 'secrets', method: 'POST', path: `/v1/projects/${p}/secrets/SHOUTOUT_FEED_CURSOR_KEY:getIamPolicy`, body: {} };
  const f = pending(request, { etag: 'current', bindings: [] }), original = f.state().steps[0].fingerprint;
  await recover(f);
  const step = f.state().steps[0];
  assert.equal(step.request.method, 'GET'); assert.equal(step.request.body, undefined);
  assert.equal(step.fingerprint, hash({ api: 'secrets', method: 'GET', path: request.path, body: null }));
  assert.equal(f.state().recoveryProofs[0].originalFingerprint, original);
  assert.equal(f.state().recoveryProofs[0].correctedReadOnlyIntent, true);
  assert(f.calls.every(row => row.method === 'GET'));
  for (const status of [403, 404, 500]) {
    const bad = pending(request, {}, { status });
    await assert.rejects(recover(bad), /observation-unavailable/);
    assert.equal(bad.state().steps[0].response, null);
    assert.equal(bad.state().steps[0].request.method, 'POST');
    assert.equal(bad.state().steps[0].fingerprint, original);
  }
});

test('lost secret policy write is verified through GET without repeating the mutation', async () => {
  const policy = { etag: 'original', bindings: [{ role: 'roles/secretmanager.secretAccessor', members: ['serviceAccount:capacity-runtime@' + p + '.iam.gserviceaccount.com'] }] };
  const f = pending({ api: 'secrets', method: 'POST', path: `/v1/projects/${p}/secrets/SHOUTOUT_FEED_CURSOR_KEY:setIamPolicy`, body: { policy } },
    { ...policy, etag: 'current' });
  assert.equal((await recover(f)).mutations, 0);
  assert(f.calls.every(row => row.method === 'GET'));
});

test('legacy installer resumes after correcting its secret read without recreating completed resources', async () => {
  const b = binding(), plan = planCapacityCloudInstallation(b), path = `/v1/projects/${p}/secrets/SHOUTOUT_FEED_CURSOR_KEY:getIamPolicy`;
  const request = { id: 'install/26/iam-get', api: 'secrets', method: 'POST', path, body: {} };
  const create = { id: 'install/24/secret-create', api: 'secrets', method: 'POST', path: `/v1/projects/${p}/secrets?secretId=SHOUTOUT_FEED_CURSOR_KEY`,
    body: { replication: { automatic: {} }, labels: { shoutout_capacity_source: source } } };
  const version = { id: 'install/25/secret-version', api: 'secrets', method: 'POST', path: `/v1/projects/${p}/secrets/SHOUTOUT_FEED_CURSOR_KEY:addVersion`,
    body: { payload: { data: Buffer.from('retained-seed').toString('base64') } } };
  const makeStep = (r, response) => ({ request: r, fingerprint: hash({ api: r.api, method: r.method, path: r.path, body: r.body ?? null }), response });
  let state = { source, planDigest: plan.digest, preparedAt: 0, pending: 'SHOUTOUT_FEED_CURSOR_KEY', phase: 'SHOUTOUT_FEED_CURSOR_KEY', requests: 27,
    private: { secretSeeds: { SHOUTOUT_FEED_CURSOR_KEY: 'retained-seed' } },
    completed: Object.fromEntries(['project', 'services', 'empty-database', 'closed-auth-cohort', 'capacity-runtime', 'capacity-signer', 'runtime-project-iam'].map(key => [key, true])),
    steps: [makeStep(create, { status: 200, data: {} }), makeStep(version, { status: 200, data: {} }), makeStep(request, null)] };
  const calls = [], port = { async request(r) {
    calls.push(r); capacityManagementRequest(b, r.api, r.method, r.path, r.body);
    if (r.api === 'project') return { status: 200, data: { projectId: p, name: 'projects/' + n, state: 'ACTIVE' } };
    if (r.path.endsWith(':getIamPolicy')) return { status: 200, data: { etag: 'fresh', bindings: [] } };
    if (r.path.endsWith(':setIamPolicy')) return { status: 200, data: r.body.policy };
    throw Error('next-secret-boundary');
  } }, options = { save: value => { state = structuredClone(value); }, load: () => structuredClone(state), operatorEmail: 'owner@example.invalid' };
  await reconcileCapacityInstallation(plan, b, port, options);
  await assert.rejects(executeCapacityCloudInstallation(plan, b, port, options), /next-secret-boundary/);
  assert.equal(calls.filter(r => r.path.endsWith(':addVersion')).length, 0);
  assert.equal(calls.filter(r => r.method === 'POST' && r.path.includes('secretId=SHOUTOUT_FEED_CURSOR_KEY')).length, 0);
  assert.equal(calls.filter(r => r.path.endsWith(':setIamPolicy')).length, 1);
  assert(calls.filter(r => r.path.endsWith(':getIamPolicy')).every(r => r.method === 'GET'));
});

test('ambiguous resource creation is resolved by positive inventory; mismatch remains unresolved without mutation', async () => {
  const req = { api: 'iam', method: 'POST', path: `/v1/projects/${p}/serviceAccounts`, body: { accountId: 'capacity-runtime', serviceAccount: { displayName: 'Capacity ' + source.slice(0, 12) } } };
  const actual = { email: `capacity-runtime@${p}.iam.gserviceaccount.com`, projectId: p, uniqueId: '123', displayName: req.body.serviceAccount.displayName };
  const good = pending(req, actual); assert.equal((await recover(good)).mutations, 0); assert(good.state().steps[0].response);
  assert(good.calls.every(isObservation));
  const bad = pending(req, { ...actual, displayName: 'another-installation' });
  await assert.rejects(recover(bad), /account-mismatch/); assert.equal(bad.state().steps[0].response, null); assert(bad.calls.every(isObservation));
});

test('secret recovery compares the original value and accepts the owned canonical project number, without journaling access payload', async () => {
  const name = `/v1/projects/${p}/secrets/SHOUTOUT_FEED_CURSOR_KEY`, data = Buffer.alloc(32, 1).toString('base64');
  const req = { api: 'secrets', method: 'POST', path: name + ':addVersion', body: { payload: { data } } };
  const proof = { name: `projects/${n}/secrets/SHOUTOUT_FEED_CURSOR_KEY/versions/1`, state: 'ENABLED' };
  const f = pending(req, row => row.path.endsWith(':access') ? { payload: { data } } : { versions: [proof] });
  await recover(f); assert.deepEqual(f.state().steps[0].response.data, proof); assert(f.calls.every(isObservation));
  assert(!JSON.stringify(f.state().steps[0].response).includes(data));
  const bad = pending(req, row => row.path.endsWith(':access') ? { payload: { data: 'different' } } : { versions: [proof] });
  await assert.rejects(recover(bad), /value-mismatch/);
});

test('debug-token metadata cannot attest its hidden UUID; recovery requires a real exchange before workload', async () => {
  const path = `/v1/projects/${n}/apps/${appId}/debugTokens`, request = { api: 'appcheck', method: 'POST', path,
    body: { displayName: 'owned source', token: '11111111-2222-4333-8444-555555555555' } };
  const f = pending(request, { debugTokens: [{ name: path.slice(4) + '/owned', displayName: 'owned source' }] });
  await recover(f); assert.equal(f.state().private.debugTokenRequiresExchange, true); assert(f.calls.every(isObservation));
});

test('lost final atomic control commit resumes the whole installer from cached completed steps, with zero reissued mutations', async () => {
  const b = binding(), plan = planCapacityCloudInstallation(b), calls = [], docs = new Map(), operations = new Set(); let state, lost = false;
  const save = value => { state = structuredClone(value); }, load = () => structuredClone(state);
  const port = { async request(request) {
    calls.push(request); capacityManagementRequest(b, request.api, request.method, request.path, request.body, { operations });
    const { api, method, path, body } = request; let data = {};
    if (api === 'project' && method === 'GET') data = { projectId: p, name: 'projects/' + n, state: 'ACTIVE' };
    else if (api === 'services') data = { done: true };
    else if (api === 'auth' && path.endsWith('/config')) data = { client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } };
    else if (path.endsWith('/databases/(default)')) data = { name: `projects/${p}/databases/(default)`, uid: 'owned-database-uid', etag: 'owned-etag', createTime: new Date().toISOString(), databaseEdition: 'STANDARD', locationId: 'europe-west3', type: 'FIRESTORE_NATIVE' };
    else if (api === 'iam' && path.endsWith('/serviceAccounts')) data = { email: `${body.accountId}@${p}.iam.gserviceaccount.com` };
    else if (path.endsWith(':getIamPolicy')) data = { etag: 'etag', bindings: [] };
    else if (api === 'firebase' && path.endsWith('/webApps')) data = { appId };
    else if (api === 'firebase' && path.endsWith('/config')) data = { projectId: p, appId, apiKey: 'A'.repeat(39) };
    else if (api === 'appcheck') data = { name: `projects/${n}/apps/${appId}/debugTokens/owned` };
    else if (path.endsWith('/documents/feedIndexGenerations/feed-v3')) data = { name: `projects/${p}/databases/(default)/documents/feedIndexGenerations/feed-v3`,
      createTime: '2026-12-01T10:00:00.123456789Z', updateTime: '2026-12-01T10:00:00.123456789Z' };
    else if (path.endsWith('/documents:batchGet')) data = body.documents.map(name => docs.has(name) ? { found: { name, fields: docs.get(name) } } : { missing: name });
    else if (path.endsWith('/documents:commit')) {
      for (const write of body.writes) docs.set(write.update.name, { ...(write.updateMask ? docs.get(write.update.name) : {}), ...write.update.fields });
      if (body.writes.length === 3 && !lost) { lost = true; throw Error('lost-final-commit'); }
    }
    return { status: 200, data };
  } };
  const options = { save, load, operatorEmail: 'owner@example.invalid' };
  await assert.rejects(executeCapacityCloudInstallation(plan, b, port, options), /lost-final/);
  const count = calls.length;
  const reconciliation = await reconcileCapacityInstallation(plan, b, port, options);
  assert.equal(reconciliation.mutations, 0); assert(calls.slice(count).every(isObservation));
  const after = calls.length;
  assert.equal((await executeCapacityCloudInstallation(plan, b, port, options)).state, 'installed-not-deployed');
  assert.equal(calls.length, after); assert.equal(docs.size, 12); assert(!state.private.secretSeeds); assert.equal(state.steps.length, 0);
});

test('restart between IAM read and write obtains a fresh etag and preserves concurrently added bindings', async () => {
  const b = binding(), plan = planCapacityCloudInstallation(b), path = `/v1/projects/${p}:getIamPolicy`;
  const original = { etag: 'old', bindings: [{ role: 'roles/owner', members: ['user:owner@example.invalid'] }] };
  const request = { id: 'install/1/iam-get', api: 'project', method: 'POST', path, body: {} };
  let state = { source, planDigest: plan.digest, preparedAt: 0, pending: 'runtime-project-iam', phase: 'runtime-project-iam', requests: 2, private: {},
    completed: Object.fromEntries(['project', 'services', 'empty-database', 'closed-auth-cohort', 'capacity-runtime', 'capacity-signer'].map(key => [key, true])),
    steps: [{ request, fingerprint: hash({ api: 'project', method: 'POST', path, body: {} }), response: { status: 200, data: original } }] };
  const fresh = { etag: 'fresh', bindings: [...original.bindings, { role: 'roles/logging.viewer', members: ['user:other@example.invalid'] }] };
  const calls = []; let reads = 0;
  const port = { async request(request) {
    calls.push(request); capacityManagementRequest(b, request.api, request.method, request.path, request.body);
    if (request.path.endsWith(':getIamPolicy')) { if (++reads > 1) throw Error('end-observation-test'); return { status: 200, data: fresh }; }
    assert.equal(request.body.policy.etag, 'fresh');
    assert(request.body.policy.bindings.some(row => row.role === 'roles/logging.viewer' && row.members.includes('user:other@example.invalid')));
    return { status: 200, data: request.body.policy };
  } };
  await assert.rejects(executeCapacityCloudInstallation(plan, b, port, { save: value => { state = structuredClone(value); },
    load: () => structuredClone(state), operatorEmail: 'owner@example.invalid' }), /end-observation-test/);
  assert.equal(calls.filter(row => row.path.endsWith(':setIamPolicy')).length, 1);
  assert.equal(calls[0].path, path);
});
