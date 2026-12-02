import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { planCapacityCloudInstallation, executeCapacityCloudInstallation, capacityInitialDocuments, capacityNewsInitialDocuments } from './cloud_capacity_installation.mjs';

const source = 'a'.repeat(40), p = 'shoutout-capacity-20261201', n = '256947301604', appId = `1:${n}:web:` + 'b'.repeat(22);
const binding = () => capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
function fixture() {
  const calls = [], projects = binding(), operations = new Set(); let state, failAt = null;
  const port = { async request(request) {
    calls.push(request); capacityManagementRequest(projects, request.api, request.method, request.path, request.body, { operations });
    if (failAt === request.path) throw Error('lost-response');
    const { api, method, path, body } = request; let data = {};
    if (api === 'project' && method === 'GET') data = { projectId: p, name: 'projects/' + n, state: 'ACTIVE' };
    else if (api === 'services') data = { name: 'operations/owned-services', done: true };
    else if (api === 'auth' && path.endsWith('/config')) data = { client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } };
    else if (path.endsWith('/databases') && method === 'GET') data = {};
    else if (path.includes('/databases?')) data = { name: `projects/${p}/databases/(default)/operations/create`, done: true };
    else if (path.endsWith('/databases/(default)')) data = { name: `projects/${p}/databases/(default)`, uid: 'owned-database-uid', etag: 'owned-etag', createTime: new Date().toISOString(), databaseEdition: 'STANDARD', locationId: 'europe-west3', type: 'FIRESTORE_NATIVE' };
    else if (api === 'iam' && path.endsWith('/serviceAccounts')) data = { email: `${body.accountId}@${p}.iam.gserviceaccount.com` };
    else if (path.endsWith(':getIamPolicy')) {
      assert.equal(method, api === 'secrets' ? 'GET' : 'POST');
      assert.deepEqual(body, api === 'secrets' ? undefined : {});
      data = { etag: 'etag', bindings: [] };
    }
    else if (api === 'firebase' && path.endsWith('/webApps')) data = { name: 'operations/owned-web', done: true, response: { appId } };
    else if (api === 'firebase' && path.endsWith('/config')) data = { projectId: p, appId, apiKey: 'A'.repeat(39) };
    else if (api === 'appcheck') data = { name: `projects/${n}/apps/${appId}/debugTokens/owned` };
    else if (api === 'firestore' && path.endsWith('/documents/feedIndexGenerations/feed-v3')) data = {
      name: `projects/${p}/databases/(default)/documents/feedIndexGenerations/feed-v3`,
      createTime: '2026-12-01T10:00:00.123456789Z', updateTime: '2026-12-01T10:00:00.123456789Z' };
    if (data.name?.includes('operations/')) operations.add(api + ':' + data.name);
    return { status: 200, data };
  } };
  return { port, calls, binding: projects, save: next => { state = structuredClone(next); }, load: () => structuredClone(state), fail: path => { failAt = path; } };
}

test('installation enables Cloud Billing API required by project-scoped admission and teardown readback', () => {
  const plan = planCapacityCloudInstallation(binding());
  assert(plan.serviceIds.includes('cloudbilling.googleapis.com'));
  assert.equal(new Set(plan.serviceIds).size, plan.serviceIds.length);
  assert.doesNotThrow(() => capacityManagementRequest(binding(), 'services', 'POST', `/v1/projects/${n}/services:batchEnable`, { serviceIds: plan.serviceIds }));
});
test('installation plan preserves full17/26 no-TTL catalog and creates only owned minimal controls', () => {
  const plan = planCapacityCloudInstallation(binding()); assert.equal(plan.indexes.indexes.length, 17); assert.equal(plan.indexes.fieldOverrides.length, 26);
  assert.equal(plan.scheduler, false); assert.equal(plan.ttlChanges, false); assert.equal(plan.newPublicHosting, false);
  const documents = capacityInitialDocuments(source); assert.equal(documents.length, 10);
  assert(documents.every(row => row.currentDocument.exists === false));
  assert(documents.some(row => row.update.name.endsWith('maintenanceState/retentionControl') && row.update.fields.mode.stringValue === 'paused'));
  const marker = { name: `projects/${p}/databases/(default)/documents/feedIndexGenerations/feed-v3`, createTime: '2026-12-01T10:00:00.123456789Z', updateTime: 'same' };
  const news = capacityNewsInitialDocuments(marker);
  assert.equal(news[0].update.fields.newsIncarnation.arrayValue.values[1].integerValue, '123456789');
  assert.equal(news[0].currentDocument.updateTime, 'same');
  assert.throws(() => capacityNewsInitialDocuments({ ...marker, name: marker.name.replace(p, 'shoutout-dev-46c81') }));
});

test('complete orchestration sends only approved management shapes; completed checkpoint is not replayed', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding);
  const result = await executeCapacityCloudInstallation(plan, f.binding, f.port, { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' });
  assert.equal(result.state, 'installed-not-deployed'); assert.equal(result.identities, 0); assert.equal(result.loadStarted, false);
  assert.equal(f.calls.filter(row => row.path.endsWith('/indexes')).length, 17);
  assert.equal(f.calls.filter(row => row.method === 'PATCH').length, 27);
  assert.equal(f.calls.filter(row => row.api === 'appcheck').length, 1);
  assert.equal(f.calls.filter(row => row.api === 'functions' || row.api === 'run').length, 0);
  assert.equal(f.calls.filter(row => row.api === 'secrets' && row.path.endsWith(':getIamPolicy') && row.method === 'GET').length, 2);
  assert.throws(() => capacityManagementRequest(f.binding, 'secrets', 'POST', `/v1/projects/${p}/secrets/SHOUTOUT_FEED_CURSOR_KEY:getIamPolicy`, {}), /policy-read-get-required/);
  const count = f.calls.length;
  await executeCapacityCloudInstallation(plan, f.binding, f.port, { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' });
  assert.equal(f.calls.length, count);
});

test('lost mutation is not reissued on restart; source/plan mismatch stops before transport', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding);
  f.fail(`/v1/projects/${p}/serviceAccounts`);
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' }), /lost-response/);
  const count = f.calls.length;
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' }), /reconciliation/);
  assert.equal(f.calls.length, count);
  await assert.rejects(executeCapacityCloudInstallation({ ...plan, source: 'b'.repeat(40) }, f.binding, f.port, { save: f.save }), /digest/);
});
