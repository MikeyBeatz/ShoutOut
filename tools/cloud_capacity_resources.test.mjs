import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { capacityResourceRequest, capacityFunctionCreateBody, observeCapacityResources, registerCapacitySource } from './cloud_capacity_resources.mjs';
import { capacityManagementBinding, capacityManagementRequest, createCapacityManagementPort, capacityRequiredChecks, removeCapacityIamBinding, addCapacityIamBinding } from './cloud_capacity_management.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', source = 'a'.repeat(40), bucket = `gcf-v2-uploads-${n}-europe-west3`;
const blob = { bucket, object: 'owned/source.zip', generation: '123' }, md5 = Buffer.alloc(16, 1).toString('base64');
const plan = { projectId: p, projectNumber: n, source, appId: `1:${n}:web:` + 'b'.repeat(22), uidPrefix: 'cap_0123456789ab_' };
const binding = () => capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });

test('Cloud Run IAM read is GET without a body only for the eight approved regional services', () => {
  const b = binding(), path = `/v2/projects/${p}/locations/europe-west3/services/getfeedpage:getIamPolicy`;
  assert.equal(capacityManagementRequest(b, 'run', 'GET', path), 'https://run.googleapis.com' + path);
  assert.throws(() => capacityManagementRequest(b, 'run', 'POST', path, {}));
  assert.throws(() => capacityManagementRequest(b, 'run', 'GET', path, {}));
  assert.throws(() => capacityManagementRequest(b, 'run', 'GET', path + '?unexpected=1'));
  for (const bad of [path.replace(p, 'shoutout-dev-46c81'), path.replace('europe-west3', 'us-central1'), path.replace('getfeedpage', 'unapproved')]) {
    assert.throws(() => capacityManagementRequest(b, 'run', 'GET', bad));
  }
});

test('actual management port observes Cloud Run policy with GET and permits only its existing approved invoker CAS', async t => {
  const file = resolve(testCapacityFolder(t), 'port.json'), b = binding(), path = `/v2/projects/${p}/locations/europe-west3/services/getfeedpage`;
  const calls = [], original = { etag: 'etag', bindings: [{ role: 'roles/run.invoker', members: ['user:existing@example.invalid'] }] };
  const port = createCapacityManagementPort(b, file, { accessToken: async () => 'mock-private', network: async (url, options) => {
    calls.push({ method: options.method, url });
    if (url.endsWith(':getIamPolicy')) { assert.equal(options.method, 'GET'); assert.equal(options.body, undefined); return { status: 200, data: original }; }
    assert.equal(options.method, 'POST'); return { status: 200, data: options.body.policy };
  } }); t.after(() => port.close());
  const read = await port.request({ id: 'iam/read', api: 'run', method: 'GET', path: path + ':getIamPolicy' });
  const policy = addCapacityIamBinding(read.data, 'roles/run.invoker', 'allUsers', 'callable');
  assert.equal((await port.request({ id: 'iam/set', api: 'run', method: 'POST', path: path + ':setIamPolicy', body: { policy } })).status, 200);
  assert(policy.bindings[0].members.includes('user:existing@example.invalid'));
  const bad = structuredClone(policy); bad.bindings.push({ role: 'roles/editor', members: ['allUsers'] });
  await assert.rejects(port.request({ id: 'iam/bad', api: 'run', method: 'POST', path: path + ':setIamPolicy', body: { policy: bad } }), /not-approved/);
  assert.deepEqual(calls.map(r => r.method), ['GET', 'POST']);
});
function resources() {
  const state = observeCapacityResources({}, 'storage', { items: [{ name: bucket, projectNumber: n }, { name: 'foreign-bucket', projectNumber: '123' }] }, source);
  registerCapacitySource(state, blob, { ...blob, name: blob.object, md5Hash: md5, size: '123' }, md5); return state;
}
test('storage requests require observed project-number-owned buckets and generation preconditions', () => {
  const r = resources(); assert.deepEqual(r.buckets, [bucket]);
  assert(capacityResourceRequest('storage', 'GET', `/storage/v1/b?project=${p}&maxResults=50`, null, r));
  assert(capacityResourceRequest('storage', 'DELETE', `/storage/v1/b/${bucket}/o/${encodeURIComponent(blob.object)}?ifGenerationMatch=123`, null, r));
  assert(capacityResourceRequest('storage', 'DELETE', `/storage/v1/b/${bucket}/o/${encodeURIComponent(blob.object)}?generation=123&ifGenerationMatch=123`, null, r));
  assert.throws(() => capacityResourceRequest('storage', 'DELETE', `/storage/v1/b/${bucket}/o/x?generation=124&ifGenerationMatch=123`, null, r));
  assert.throws(() => capacityResourceRequest('storage', 'DELETE', `/storage/v1/b/${bucket}/o/x?generation=123`, null, r));
  for (const path of [`/storage/v1/b?project=shoutout-dev-46c81&maxResults=50`, `/storage/v1/b?project=${p}&project=other&maxResults=50`,
    `/storage/v1/b/${bucket}/o/x?ifGenerationMatch=1&ifGenerationMatch=2`, `/storage/v1/b/foreign-bucket/o/x?ifGenerationMatch=1`]) {
    assert.throws(() => capacityResourceRequest('storage', path.includes('/o/') ? 'DELETE' : 'GET', path, null, r));
  }
  assert.throws(() => capacityResourceRequest('storage', 'DELETE', `/storage/v1/b/${bucket}/o/x`, null, r));
  assert.throws(() => capacityResourceRequest('storage', 'GET', `/storage/v1/b/${bucket}`, null, {}));
  assert.throws(() => registerCapacitySource(r, blob, { ...blob, name: blob.object, md5Hash: 'wrong', size: '123' }, md5));
});
test('build listing does not grant cancellation of an unrelated object inside the same bucket', () => {
  const r = resources(), build = { name: `projects/${p}/locations/europe-west3/builds/` + 'a'.repeat(32), source: { storageSource: blob } };
  observeCapacityResources(r, 'builds', { builds: [build, { ...build, name: build.name.replace(/a+$/, 'b'.repeat(32)), source: { storageSource: { ...blob, object: 'foreign.zip' } } }] }, source);
  assert.equal(r.builds.length, 1);
  assert(capacityResourceRequest('builds', 'POST', '/v1/' + build.name + ':cancel', {}, r));
  assert.throws(() => capacityResourceRequest('builds', 'POST', '/v1/' + build.name.replace(/a+$/, 'b'.repeat(32)) + ':cancel', {}, r));
  assert.throws(() => capacityResourceRequest('artifacts', 'DELETE', `/v1/projects/${p}/locations/europe-west3/repositories/foreign?force=true`, null, r));
  assert(capacityResourceRequest('artifacts', 'DELETE', `/v1/projects/${p}/locations/europe-west3/repositories/gcf-artifacts`, undefined, r));
  assert.throws(() => capacityResourceRequest('artifacts', 'DELETE', `/v1/projects/${p}/locations/europe-west3/repositories/gcf-artifacts?force=true`, undefined, r));
  assert.throws(() => capacityResourceRequest('billing', 'PUT', `/v1/projects/${p}/billingInfo`, { billingAccountName: 'billingAccounts/foreign' }, r));
});
test('exact function create spec rejects arbitrary endpoints, project, secret, resources and duplicate query parameters', () => {
  const b = binding(), r = resources(), body = capacityFunctionCreateBody(plan, 'getFeedPage', blob);
  const path = `/v2/projects/${p}/locations/europe-west3/functions?functionId=getFeedPage`;
  assert(capacityManagementRequest(b, 'functions', 'POST', path, body, { resources: r }));
  for (const change of [x => x.serviceConfig.availableCpu = '2', x => x.serviceConfig.maxInstanceCount = 99,
    x => x.eventTrigger = {}, x => x.serviceConfig.secretEnvironmentVariables[0].projectId = 'shoutout-dev-46c81']) {
    const changed = structuredClone(body); change(changed);
    assert.throws(() => capacityManagementRequest(b, 'functions', 'POST', path, changed, { resources: r }));
  }
  assert.throws(() => capacityManagementRequest(b, 'functions', 'POST', path + '&functionId=unapproved', body, { resources: r }));
  assert.throws(() => capacityFunctionCreateBody(plan, 'cleanupOperationReceipts', blob));
});

test('App Check cleanup accepts the actual encoded UUID resource ID but rejects foreign and malformed names', async t => {
  const b = binding(), app = `1:${n}:web:` + 'b'.repeat(22), uuid = 'a231233c-56d1-4d04-a15c-9fa6d4e0e533';
  const base = `/v1/projects/${n}/apps/${app}/debugTokens/`, encoded = Buffer.from(uuid).toString('base64url');
  for (const id of [uuid, encoded, 'd'.repeat(32)]) for (const method of ['GET', 'DELETE'])
    assert(capacityManagementRequest(b, 'appcheck', method, base + id));
  const invalid = [base + encoded + '=', base + Buffer.from('x'.repeat(36)).toString('base64url'),
    base + encoded + '/other', base.replace(n, '123456789012') + encoded,
    base.replace(`1:${n}:web:`, '1:123456789012:web:') + encoded];
  let credentials = 0, requests = 0;
  const port = createCapacityManagementPort(b, resolve(testCapacityFolder(t), 'debug-port.json'), {
    accessToken: async () => { credentials++; return 'mock-private'; }, network: async () => {
      requests++; return { status: 404, data: {}, bytes: 2, headers: {} };
    },
  });
  try {
    for (const [i, path] of invalid.entries()) await assert.rejects(port.request({ id: 'invalid/' + i, api: 'appcheck', method: 'DELETE', path }));
    assert.equal(credentials, 0); assert.equal(requests, 0);
    await port.request({ id: 'encoded-observe', api: 'appcheck', path: base + encoded });
    assert.equal(credentials, 1); assert.equal(requests, 1);
  } finally { port.close(); }
});
test('uncertain create is never resent under another action ID, even after reopening management checkpoint', async t => {
  const file = resolve(testCapacityFolder(t), 'port.json'), b = binding(); let count = 0;
  const options = { accessToken: async () => 'mock-private', network: async url => {
    count++; if (url.includes('/storage/v1/b?')) return { status: 200, data: { items: [{ name: bucket, projectNumber: n }] }, headers: {}, bytes: 42 };
    throw Error('lost-create');
  } };
  let port = createCapacityManagementPort(b, file, options);
  await port.request({ id: 'list/0', api: 'storage', path: `/storage/v1/b?project=${p}&maxResults=50` });
  port.registerSource(blob, { ...blob, name: blob.object, md5Hash: md5, size: '123' }, md5);
  const req = { api: 'functions', method: 'POST', path: `/v2/projects/${p}/locations/europe-west3/functions?functionId=getFeedPage`, body: capacityFunctionCreateBody(plan, 'getFeedPage', blob) };
  await assert.rejects(port.request({ ...req, id: 'create/0' }), /lost-create/); port.close();
  port = createCapacityManagementPort(b, file, options); t.after(() => port.close());
  await assert.rejects(port.request({ ...req, id: 'create/1' }), /create-once/); assert.equal(count, 2);
});
test('IAM cleanup removes only the owned member and preserves other users and conditions', () => {
  const member = `serviceAccount:capacity-runtime@${p}.iam.gserviceaccount.com`;
  const policy = { etag: 'etag', bindings: [{ role: 'roles/datastore.user', members: [member, 'user:other@example.invalid'] },
    { role: 'roles/owner', members: ['user:owner@example.invalid'] }] };
  const result = removeCapacityIamBinding(policy, 'roles/datastore.user', member, 'project');
  assert.deepEqual(result.bindings[0].members, ['user:other@example.invalid']); assert.equal(policy.bindings[0].members.length, 2);
  assert.throws(() => removeCapacityIamBinding(policy, 'roles/owner', 'user:owner@example.invalid', 'project'));
});
