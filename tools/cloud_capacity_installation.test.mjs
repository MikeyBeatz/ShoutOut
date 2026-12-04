import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { planCapacityCloudInstallation, executeCapacityCloudInstallation, capacityInitialDocuments, capacityNewsInitialDocuments } from './cloud_capacity_installation.mjs';
import { capacityCurrentIndexProfile } from './cloud_capacity_indexes.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40), p = 'shoutout-capacity-20261201', n = '256947301604', appId = `1:${n}:web:` + 'b'.repeat(22);
const binding = () => capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
const legacyResources = (originalApp = appId) => ({ appId: originalApp, evidenceDigest: 'c'.repeat(64),
  builds: Array.from({ length: 8 }, (_, i) => `projects/${n}/locations/europe-west3/builds/` + String(i).padStart(32, '0')) });
function fixture() {
  const calls = [], projects = binding(), operations = new Set(); let state, failAt = null;
  const fieldProfile = capacityCurrentIndexProfile(planCapacityCloudInstallation(projects));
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
    else if (api === 'firestore' && method === 'GET' && path.includes('/collectionGroups/') && path.includes('/fields/')) {
      const field = fieldProfile.indexes.fieldOverrides.find(row => path.endsWith(`/collectionGroups/${row.collectionGroup}/fields/${row.fieldPath}`));
      assert(field); data = { name: path.slice(4), indexConfig: { usesAncestorConfig: false, indexes: field.indexes.map(index => ({
        queryScope: index.queryScope, fields: [{ fieldPath: field.fieldPath,
          ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }], state: 'READY' })) } };
    }
    else if (api === 'firestore' && path.endsWith('/documents/feedIndexGenerations/feed-v3')) data = {
      name: `projects/${p}/databases/(default)/documents/feedIndexGenerations/feed-v3`,
      createTime: '2026-12-01T10:00:00.123456789Z', updateTime: '2026-12-01T10:00:00.123456789Z' };
    if (data.name?.includes('operations/')) operations.add(api + ':' + data.name);
    return { status: 200, data };
  } };
  return { port, calls, operations, binding: projects, save: next => { state = structuredClone(next); }, load: () => structuredClone(state), fail: path => { failAt = path; } };
}

test('poll timeout resumes with one fresh completion read, retaining old observations without duplicate creates or delays', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), base = f.port.request; let ready = false, waits = 0;
  f.port.request = async r => {
    const result = await base(r);
    if (r.api === 'services') return { status: 200, data: { name: 'operations/owned-services', done: ready } };
    return result;
  };
  const options = { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid', wait: async () => { waits++; } };
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, options), /operation-unfinished/);
  const old = f.load().steps.filter(r => r.request.method === 'GET').map(r => structuredClone(r));
  assert.equal(old.length, 80); ready = true; waits = 0;
  await executeCapacityCloudInstallation(plan, f.binding, f.port, options);
  assert.equal(f.calls.filter(r => r.path.endsWith('services:batchEnable')).length, 1);
  assert.equal(f.calls.filter(r => r.path === '/v1/operations/owned-services').length, 81);
  assert.equal(waits, 1); assert(old.every(r => r.response.data.done === false));
});

test('resumed poll keeps following operation positions intact and does not recreate any indexes', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), base = f.port.request; let ready = false, created = 0;
  f.port.request = async r => {
    const result = await base(r);
    if (r.path.endsWith('/indexes') && created++ < 2) {
      const name = `projects/${p}/databases/(default)/operations/index-${created}`;
      f.operations.add('firestore:' + name); return { status: 200, data: { name, done: false } };
    }
    if (r.path.includes('/operations/index-')) return { status: 200, data: { done: ready } };
    return result;
  };
  const options = { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid', wait: async () => {} };
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, options), /operation-unfinished/);
  assert.equal(f.load().pending, 'indexes'); ready = true;
  assert.equal((await executeCapacityCloudInstallation(plan, f.binding, f.port, options)).state, 'installed-not-deployed');
  assert.equal(f.calls.filter(r => r.path.endsWith('/indexes')).length, 17);
  assert.equal(f.calls.filter(r => r.path.includes('/operations/index-1')).length, 81);
  assert.equal(f.calls.filter(r => r.path.includes('/operations/index-2')).length, 1);
});

test('continued pending or failed operations remain bounded and cannot start later installation phases', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), base = f.port.request; let failed = false;
  f.port.request = async r => {
    const result = await base(r);
    return r.api === 'services' ? { status: 200, data: { name: 'operations/owned-services', done: failed,
      ...(failed ? { error: { code: 13 } } : {}) } } : result;
  };
  const options = { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid', wait: async () => {} };
  for (let attempt = 0; attempt < 2; attempt++) await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, options), /operation-unfinished/);
  assert.equal(f.calls.filter(r => r.path === '/v1/operations/owned-services').length, 160);
  failed = true;
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, options), /operation-unfinished/);
  assert.equal(f.calls.filter(r => r.path === '/v1/operations/owned-services').length, 161);
  assert.equal(f.calls.filter(r => r.path.endsWith('services:batchEnable')).length, 1);
  assert.equal(f.calls.filter(r => r.api === 'firestore').length, 0);
});

test('installation enables Cloud Billing API required by project-scoped admission and teardown readback', () => {
  const plan = planCapacityCloudInstallation(binding());
  assert(plan.serviceIds.includes('cloudbilling.googleapis.com'));
  assert.equal(new Set(plan.serviceIds).size, plan.serviceIds.length);
  assert.doesNotThrow(() => capacityManagementRequest(binding(), 'services', 'POST', `/v1/projects/${n}/services:batchEnable`, { serviceIds: plan.serviceIds }));
});

test('explicit original baseline reuses the sole fresh ACTIVE web app and never creates another', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), original = f.port.request;
  f.port.request = async r => { const response = await original(r);
    return r.api === 'firebase' && r.method === 'GET' && r.path.endsWith('/webApps?pageSize=50') ?
      { status: 200, data: { apps: [{ appId, state: 'ACTIVE' }] } } : response; };
  const options = { legacyResources: legacyResources(), save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' };
  assert.equal((await executeCapacityCloudInstallation(plan, f.binding, f.port, options)).appId, appId);
  assert.equal(f.calls.filter(r => r.api === 'firebase' && r.method === 'POST' && r.path.endsWith('/webApps')).length, 0);
  assert.equal(f.calls.filter(r => r.path.endsWith('/webApps?pageSize=50')).length, 2);
  assert.equal(f.calls.filter(r => r.api === 'firebase' && r.path.endsWith('/config')).length, 1);
  assert.equal(f.load().legacyResourcesDigest, hash(options.legacyResources));
  const before = f.calls.length; await executeCapacityCloudInstallation(plan, f.binding, f.port, options);
  assert.equal(f.calls.length, before + 1); assert.equal(f.calls.at(-1).method, 'GET');
});

test('an empty original app inventory creates one new app, then binds that saved incarnation on restart', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), original = f.port.request; let created = false;
  f.port.request = async r => { const response = await original(r);
    if (r.api === 'firebase' && r.method === 'POST' && r.path.endsWith('/webApps')) created = true;
    return r.path.endsWith('/webApps?pageSize=50') ? { status: 200, data: { apps: created ? [{ appId, state: 'ACTIVE' }] : [] } } : response; };
  const options = { legacyResources: legacyResources(`1:${n}:web:` + 'd'.repeat(22)), save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' };
  await executeCapacityCloudInstallation(plan, f.binding, f.port, options);
  await executeCapacityCloudInstallation(plan, f.binding, f.port, options);
  assert.equal(f.calls.filter(r => r.api === 'firebase' && r.method === 'POST' && r.path.endsWith('/webApps')).length, 1);
  const count = f.calls.length, changed = structuredClone(options.legacyResources); changed.evidenceDigest = 'd'.repeat(64);
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { ...options, legacyResources: changed }), /legacy-resume-mismatch/);
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { ...options, legacyResources: undefined }), /legacy-resume-mismatch/);
  assert.equal(f.calls.length, count);
});

test('foreign, multiple, inactive or incomplete original app inventories stop before installer mutations', async () => {
  for (const data of [{ apps: [{ appId: `1:${n}:web:` + 'f'.repeat(22), state: 'ACTIVE' }] },
    { apps: [{ appId, state: 'ACTIVE' }, { appId, state: 'ACTIVE' }] },
    { apps: [{ appId, state: 'DELETED' }] }, { apps: [{ appId }] }, { apps: [], nextPageToken: 'more' }]) {
    const f = fixture(), plan = planCapacityCloudInstallation(f.binding);
    f.port.request = async r => { f.calls.push(r); return { status: 200, data }; };
    await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { legacyResources: legacyResources(), save: f.save }), /legacy-app-inventory/);
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].method, 'GET');
  }
});

test('a resumed installer refreshes the original app inventory before any further phase mutation', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), original = f.port.request; let foreign = false;
  f.port.request = async r => { const response = await original(r);
    return r.path.endsWith('/webApps?pageSize=50') ? { status: 200, data: { apps: [{
      appId: foreign ? `1:${n}:web:` + 'd'.repeat(22) : appId, state: 'ACTIVE' }] } } : response; };
  const options = { legacyResources: legacyResources(), save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' };
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { ...options, afterPhase: async phase => {
    if (phase === 'services') throw Error('after-services'); } }), /after-services/);
  const count = f.calls.length; foreign = true;
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, options), /legacy-app-inventory/);
  assert.equal(f.calls.length, count + 1); assert.equal(f.calls.at(-1).method, 'GET');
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

test('optional approved23/52 profile submits one index wave on the proven new DB, retains noTTL and stays within400 controlled calls', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), indexProfile = capacityCurrentIndexProfile(plan), base = f.port.request;
  const waits = [], hooks = []; let operations = 0, indexPolls = 0;
  const isIndexMutation = r => r.api === 'firestore' && (r.method === 'POST' && r.path.endsWith('/indexes') ||
    r.method === 'PATCH' && r.path.includes('/collectionGroups/'));
  f.port.request = async r => {
    const reply = await base(r);
    if (isIndexMutation(r)) {
      assert(!JSON.stringify(r.body).includes('ttlConfig')); assert(!r.path.includes('ttl'));
      const name = `projects/${p}/databases/(default)/operations/full-index-${operations++}`;
      f.operations.add('firestore:' + name); return { status: 200, data: { name, done: false } };
    }
    if (r.path.includes('/operations/full-index-')) {
      assert.equal(operations, 75); indexPolls++; return { status: 200, data: { done: true } };
    }
    return reply;
  };
  const result = await executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile, save: f.save, load: f.load,
    operatorEmail: 'owner@example.invalid', wait: async ms => { waits.push(ms); }, afterPhase: async name => {
      assert.equal(f.load().completed[name], true); assert.equal(f.load().pending, null); hooks.push(name);
      if (name === 'debug-token') { assert(f.load().private.debugTokenName); assert.equal(operations, 0); }
    } });
  assert.equal(result.state, 'installed-not-deployed'); assert.equal(operations, 75); assert.equal(indexPolls, 23);
  assert.equal(f.calls.filter(r => r.method === 'POST' && r.path.endsWith('/indexes')).length, 23);
  assert.equal(f.calls.filter(r => r.method === 'PATCH' && r.path.includes('/collectionGroups/')).length, 52);
  assert.equal(f.load().indexProfileDigest, indexProfile.digest); assert.equal(new Set(hooks).size, hooks.length);
  assert.equal(waits.length, 1); assert(waits.every(ms => ms === 15000));
  assert.equal(23 * 15000 - waits.reduce((sum, ms) => sum + ms, 0), 22 * 15000);
  assert.equal(f.calls.filter(r => r.method === 'GET' && r.path.includes('/collectionGroups/') && r.path.includes('/fields/')).length, 52);
  assert(!f.calls.some(r => r.method === 'GET' && /\/operations\/full-index-(?:2[3-9]|[3-6][0-9]|7[0-4])$/.test(r.path)));
  const fields = f.load().private.indexFieldEvidence;
  assert.equal(fields.profileDigest, indexProfile.digest); assert.equal(fields.fields.length, 52);
  assert.equal(fields.fieldsDigest, hash(fields.fields)); assert(Number.isSafeInteger(fields.checkedAt));
  assert.equal(f.calls.length, 180); assert(f.calls.length <= 400); assert.equal(result.requests, f.calls.length);
  const count = f.calls.length;
  await executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile, save: f.save, load: f.load, afterPhase: async () => {
    throw Error('completed-hook-must-not-repeat'); } });
  assert.equal(f.calls.length, count);
});

test('full-profile validation and stored binding reject drift or switching an old/new install before any transport', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), current = capacityCurrentIndexProfile(plan);
  for (const mutate of [v => v.indexes.indexes.pop(), v => v.indexes.fieldOverrides[0].ttl = true,
    v => v.basePlanDigest = 'f'.repeat(64), v => v.source = 'b'.repeat(40)]) {
    const changed = structuredClone(current); mutate(changed); const { digest: _digest, ...body } = changed; changed.digest = hash(body);
    await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile: changed, save: f.save }), /index-profile-changed/);
  }
  assert.equal(f.calls.length, 0);
  await executeCapacityCloudInstallation(plan, f.binding, f.port, { save: f.save, load: f.load, operatorEmail: 'owner@example.invalid' });
  const oldCount = f.calls.length; assert.equal('indexProfileDigest' in f.load(), false);
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile: current, save: f.save, load: f.load }), /profile-resume-mismatch/);
  assert.equal(f.calls.length, oldCount);
  const g = fixture(), newPlan = planCapacityCloudInstallation(g.binding), newProfile = capacityCurrentIndexProfile(newPlan);
  await executeCapacityCloudInstallation(newPlan, g.binding, g.port, { indexProfile: newProfile, save: g.save, load: g.load, operatorEmail: 'owner@example.invalid' });
  const newCount = g.calls.length;
  await assert.rejects(executeCapacityCloudInstallation(newPlan, g.binding, g.port, { save: g.save, load: g.load }), /profile-resume-mismatch/);
  assert.equal(g.calls.length, newCount);
});

test('afterPhase runs only after a saved successful phase and its failure prevents every later phase', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), hooks = [];
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { save: f.save, load: f.load,
    afterPhase: async name => { hooks.push(name); assert.equal(f.load().completed[name], true); assert.equal(f.load().pending, null);
      if (name === 'services') throw Error('stop-after-completed-services'); } }), /stop-after-completed-services/);
  assert.deepEqual(hooks, ['project', 'services']); assert.equal(f.calls.filter(r => r.api === 'firestore').length, 0);
  assert.equal(f.load().completed.services, true);
  const untouched = fixture();
  await assert.rejects(executeCapacityCloudInstallation(plan, untouched.binding, untouched.port, { save: untouched.save, afterPhase: null }), /plan-changed/);
  assert.equal(untouched.calls.length, 0);
});

test('optional current profile refuses existing or incomplete database inventory before creating indexes or a database', async () => {
  for (const observed of [{ databases: [{ name: `projects/${p}/databases/(default)` }] },
    { databases: [], unreachable: ['europe-west3'] }, { databases: [], nextPageToken: 'not-complete' }]) {
    const f = fixture(), plan = planCapacityCloudInstallation(f.binding), original = f.port.request;
    f.port.request = async r => { const response = await original(r);
      return r.api === 'firestore' && r.method === 'GET' && r.path.endsWith('/databases') ? { status: 200, data: observed } : response; };
    await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile: capacityCurrentIndexProfile(plan),
      save: f.save, load: f.load }), /database-not-empty/);
    assert.equal(f.calls.filter(r => r.api === 'firestore' && ['POST', 'PATCH'].includes(r.method)).length, 0);
  }
});

test('optional field resource evidence requires exact effective READY schemas and noTTL before publishing index completion', async () => {
  for (const corrupt of [field => field.name += '-foreign', field => field.indexConfig.usesAncestorConfig = true,
    field => field.indexConfig.reverting = true, field => field.ttlConfig = { state: 'ACTIVE' },
    field => field.indexConfig.indexes[0].state = 'CREATING', field => field.indexConfig.indexes[0].queryScope = 'COLLECTION_GROUP',
    field => field.indexConfig.indexes[0].fields[0].fieldPath = 'foreignField', field => field.indexConfig.indexes = []]) {
    const f = fixture(), plan = planCapacityCloudInstallation(f.binding), indexProfile = capacityCurrentIndexProfile(plan),
      chosen = indexProfile.indexes.fieldOverrides.find(row => row.indexes.length > 0 && row.indexes[0].queryScope === 'COLLECTION'),
      path = `/v1/projects/${p}/databases/(default)/collectionGroups/${chosen.collectionGroup}/fields/${chosen.fieldPath}`,
      base = f.port.request;
    f.port.request = async r => { const response = await base(r); if (r.method === 'GET' && r.path === path) corrupt(response.data); return response; };
    await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile, save: f.save, load: f.load,
      operatorEmail: 'owner@example.invalid' }), /field-readback|required|field-not-ready|field-schema/);
    assert.equal(f.load().pending, 'indexes'); assert.equal(f.load().completed.indexes, undefined);
    assert.equal(f.load().private.indexFieldEvidence, undefined);
    assert.equal(f.calls.filter(r => r.path.endsWith('/documents:commit')).length, 0);
  }
});

test('a later pending composite gets one immediate real GET then at most79coarse polls, never a false READY result', async () => {
  const f = fixture(), plan = planCapacityCloudInstallation(f.binding), indexProfile = capacityCurrentIndexProfile(plan), base = f.port.request;
  let created = 0, laterReads = 0; const waits = [];
  f.port.request = async r => {
    const reply = await base(r);
    if (r.api === 'firestore' && r.method === 'POST' && r.path.endsWith('/indexes')) {
      const name = `projects/${p}/databases/(default)/operations/coarse-${created++}`;
      f.operations.add('firestore:' + name); return { status: 200, data: { name, done: false } };
    }
    if (r.path.endsWith('/operations/coarse-0')) return { status: 200, data: { done: true } };
    if (r.path.endsWith('/operations/coarse-1')) { laterReads++; return { status: 200, data: { done: false } }; }
    return reply;
  };
  await assert.rejects(executeCapacityCloudInstallation(plan, f.binding, f.port, { indexProfile, save: f.save, load: f.load,
    operatorEmail: 'owner@example.invalid', wait: async ms => { waits.push(ms); } }), /operation-unfinished/);
  assert.equal(created, 23); assert.equal(laterReads, 80); assert.equal(waits.length, 80); // first LRO1wait + later79waits
  assert(waits.every(ms => ms === 15000)); assert.equal(f.load().pending, 'indexes');
  assert.equal(f.load().completed.indexes, undefined); assert.equal(f.load().private.indexFieldEvidence, undefined);
  assert.equal(f.calls.filter(r => r.method === 'GET' && r.path.includes('/fields/')).length, 0);
});
