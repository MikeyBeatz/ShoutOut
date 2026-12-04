import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { observeCapacityResources } from './cloud_capacity_resources.mjs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';
import { teardownCapacityResources } from './cloud_capacity_teardown_resources.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', source = 'a'.repeat(40), app = `1:${n}:web:` + 'b'.repeat(22);
const legacyBaseline = () => ({ appId: app, evidenceDigest: 'd'.repeat(64),
  builds: Array.from({ length: 8 }, (_, i) => `projects/${n}/locations/europe-west3/builds/` + String(i).padStart(32, '0')) });
function fixture(t, legacyResources) {
  const folder = testCapacityFolder(t), base = testCapacityManifest({ sessions: 100, projectNumber: n, appId: app }), born = Date.now() - 30000;
  const { digest: _digest, ...body } = base, m = legacyResources ? { ...body, legacyResources,
    digest: hash({ ...body, legacyResources }) } : base;
  const b = capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
  const bucket = `gcf-v2-uploads-${n}-europe-west3`, repo = `projects/${p}/locations/europe-west3/repositories/gcf-artifacts`;
  const build = { name: `projects/${p}/locations/europe-west3/builds/` + 'c'.repeat(32), status: 'SUCCESS' }, md5 = Buffer.alloc(16, 1).toString('base64');
  const currentBuilds = [build], legacyBuilds = (legacyResources?.builds ?? []).map(name => ({ name, status: 'SUCCESS' })),
    apps = [{ appId: app, ...(legacyResources ? { state: 'ACTIVE' } : {}) }];
  const fn = { name: `projects/${p}/locations/europe-west3/functions/getFeedPage`, createTime: new Date(born + 1000).toISOString(), labels: { shoutout_capacity_source: source },
    serviceConfig: { environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: source } }, buildConfig: { build: build.name } };
  const bucketData = { name: bucket, projectNumber: n, metageneration: '1' };
  const blobs = [0, 1].map(i => ({ bucket, name: 'source-' + i + '.zip', generation: String(i + 1), md5Hash: md5, size: '123' }));
  // Actual provider resource names contain the canonical base64url UUID,
  // unlike the old hex-only fixture which missed the management-port refusal.
  const debugName = `projects/${n}/apps/${app}/debugTokens/` +
    Buffer.from('a231233c-56d1-4d04-a15c-9fa6d4e0e533').toString('base64url');
  const resource = new Map([
    ['functions:' + fn.name, fn], ['storage:' + bucket, bucketData], ['artifacts:' + repo, { name: repo, format: 'DOCKER', createTime: new Date(born + 1000).toISOString() }],
    ['appcheck:' + debugName, { name: debugName }],
    ...['SHOUTOUT_FEED_CURSOR_KEY', 'SHOUTOUT_ARCHIVE_IDENTITY_KEY'].map(name => ['secrets:projects/' + p + '/secrets/' + name, { labels: { shoutout_capacity_source: source } }]),
    ...['capacity-runtime', 'capacity-signer'].map(name => ['iam:projects/' + p + '/serviceAccounts/' + name + '@' + p + '.iam.gserviceaccount.com',
      { email: `${name}@${p}.iam.gserviceaccount.com`, displayName: 'Capacity ' + source.slice(0, 12) }]),
  ]);
  let projectState = 'ACTIVE', billing = true, lostBlob = false, lostLegacy = false, allowLegacyRepository = false, lostRepository = false, functionDeletion = null;
  const calls = [], observed = { buckets: [], builds: [], sources: [] }, rows = new Map();
  function reply(r) {
    const url = new URL(r.path, 'https://owned.invalid'), path = decodeURIComponent(url.pathname);
    if (r.api === 'project') { if (r.method === 'DELETE') { projectState = 'DELETE_REQUESTED'; return {}; }
      return { projectId: p, name: 'projects/' + n, state: projectState }; }
    if (r.api === 'billing') { if (r.method === 'PUT') billing = false; return { billingAccountName: billing ? 'billingAccounts/ABCDEF-123456-ABCDEF' : '', billingEnabled: billing }; }
    if (r.api === 'firestore' && path.endsWith('/databases')) return { databases: [] };
    if (r.api === 'firebase' && path.endsWith('/webApps')) return { apps };
    if (r.api === 'builds') { if (path.endsWith(':cancel')) { build.status = 'CANCELLED'; return build; }
      return path.endsWith('/builds') ? { builds: path.includes('/global/') ? [] : [...currentBuilds, ...legacyBuilds] } : build; }
    if (r.api === 'functions' && path.endsWith('/functions')) return { functions: resource.has('functions:' + fn.name) ? [resource.get('functions:' + fn.name)] : [] };
    if (r.api === 'storage' && path === '/storage/v1/b') return { items: resource.has('storage:' + bucket) ? [bucketData] : [] };
    if (r.api === 'storage' && path.endsWith('/o')) return { items: blobs };
    if (r.api === 'storage' && path.includes('/o/')) {
      if (r.method === 'DELETE' && !url.searchParams.has('generation') && lostLegacy) { lostLegacy = false; throw Error('legacy-delete-outcome-unknown'); }
      const object = path.split('/o/')[1], index = blobs.findIndex(blob => blob.name === object && blob.generation === url.searchParams.get('generation'));
      if (index < 0) return null;
      if (r.method === 'DELETE') { assert.equal(url.searchParams.get('ifGenerationMatch'), blobs[index].generation);
        blobs.splice(index, 1); if (lostBlob) { lostBlob = false; throw Error('lost-blob-delete'); } return {}; }
      return blobs[index];
    }
    if (r.api === 'artifacts' && path.endsWith('/repositories')) return { repositories: resource.has('artifacts:' + repo) ? [resource.get('artifacts:' + repo)] : [] };
    const key = r.api + ':' + (r.api === 'storage' ? bucket : path.replace(/^\/v[123]\//, ''));
    const value = resource.get(key); if (!value) return null;
    if (r.api === 'functions' && functionDeletion) {
      if (r.method === 'DELETE') {
        functionDeletion.started = true;
        resource.set(key, { name: fn.name, state: 'DELETING', ...functionDeletion.projection });
        if (functionDeletion.lose) throw Error('lost-function-delete');
        return {};
      }
      if (functionDeletion.started && --functionDeletion.reads < 0) { resource.delete(key); return null; }
    }
    if (r.method === 'DELETE') { resource.delete(key); return {}; }
    return value;
  }
  const port = { summary: () => ({ requests: calls.length }), resources: () => structuredClone(observed), request: async r => {
    const legacyRepository = r.api === 'artifacts' && r.method === 'DELETE' && r.path === '/v1/' + repo + '?force=true';
    // Capture the OLD transport's received400 without allowing its unsupported
    // query through the corrected management boundary used for all new calls.
    if (legacyRepository && allowLegacyRepository) {
      calls.push(r); if (lostRepository) throw Error('legacy-repository-outcome-unknown');
      return { status: 400, data: { error: { code: 400, status: 'INVALID_ARGUMENT' } } };
    }
    capacityManagementRequest(b, r.api, r.method, r.path, r.body, { resources: observed }); calls.push(r);
    const data = reply(r); if (data) observeCapacityResources(observed, r.api, data, source);
    return { status: data === null ? 404 : 200, data };
  } };
  const escrow = { async request(proof, run) { assert(rows.size < 650); rows.set(proof, { state: 'uncertain' }); const value = await run(); rows.get(proof).state = 'done'; return value; },
    inspect: key => rows.get(key), reconcile(key) { rows.get(key).state = 'done'; } };
  const install = { source, preparedAt: born, private: { debugTokenName: debugName, appId: app } }, options = {
    dataGoneProof: { manifestDigest: m.digest, databaseAbsent: true, identitiesAbsent: true, ownershipDigest: 'e'.repeat(64) },
    sourceMd5: md5, billingAccountName: 'billingAccounts/ABCDEF-123456-ABCDEF', wait: async () => {},
  };
  const session = () => createCapacityTeardownSession(m, port, escrow, resolve(folder, 'transport'), { wait: async () => {} });
  const run = () => teardownCapacityResources(m, install, port, session(), resolve(folder, 'resources'), options);
  return { m, calls, resource, fn, blobs, bucketData, build, apps, currentBuilds, legacyBuilds, observed,
    resourcesFile: resolve(folder, 'resources'), options, run, session, loseBlob: () => { lostBlob = true; },
    loseLegacy: () => { lostLegacy = true; }, legacyRepository: ({ unknown = false } = {}) => { allowLegacyRepository = true; lostRepository = unknown; },
    delayFunction: (options = {}) => { functionDeletion = { reads: Infinity, projection: {}, ...options }; },
    finishFunction: () => { functionDeletion.reads = 0; }, rows };
}
test('owned resources disappear, only this project billing detaches, shutdown is explicitly pending physical deletion', async t => {
  const f = fixture(t), result = await f.run();
  assert.equal(result.complete, true); assert.equal(result.billingDisabledVerified, true); assert.equal(result.physicalProjectDeletionComplete, false);
  assert.equal(result.removedFunctions, 1); assert.equal(result.removedSourceObjects, 2); assert.equal(f.resource.size, 0);
  assert.equal(f.calls.filter(r => r.method === 'PUT').length, 1);
  assert(f.calls.every(r => !r.path.includes('shoutout-dev-46c81')));
  const again = await f.run(); assert.equal(again.projectState, 'DELETE_REQUESTED');
  assert.equal(f.calls.filter(r => r.api === 'project' && r.method === 'DELETE').length, 1);
});

test('exact old SUCCESS build history survives cleanup without becoming mutable run-owned resources', async t => {
  const baseline = legacyBaseline(), f = fixture(t, baseline), original = structuredClone(f.legacyBuilds);
  assert.equal((await f.run()).complete, true);
  assert.deepEqual(f.legacyBuilds, original);
  assert.deepEqual(read(f.resourcesFile).preflight.retainedLegacyBuilds, baseline.builds);
  assert(baseline.builds.every(name => !f.observed.builds.includes(name)));
  assert(!f.calls.some(r => r.api === 'builds' && r.method !== 'GET'));
  assert.equal(f.calls.filter(r => r.api === 'builds' && r.path.includes('/builds?')).length, 2);
  assert(f.calls.filter(r => r.api === 'builds' && r.path.includes('/builds?')).every(r => r.path.endsWith('pageSize=50')));
  assert.equal((await f.run()).complete, true);
  const count = f.calls.length; baseline.evidenceDigest = 'e'.repeat(64);
  await assert.rejects(f.run(), /legacy-resource-binding/); assert.equal(f.calls.length, count);
});

test('unproven or ACTIVE old builds and duplicated old history fail before any destructive cleanup', async t => {
  for (const change of [f => { f.legacyBuilds[0].status = 'WORKING'; },
    f => { f.legacyBuilds[0].status = 'CANCELLED'; },
    f => { f.legacyBuilds[0].name += '0'; },
    f => { f.legacyBuilds.push({ ...f.legacyBuilds[0] }); },
    f => { f.observed.builds.push(f.legacyBuilds[0].name); }]) {
    const f = fixture(t, legacyBaseline()); change(f);
    await assert.rejects(f.run(), /legacy-build-history|foreign-build|build-count/);
    assert.equal(f.calls.filter(r => ['DELETE', 'PUT', 'POST'].includes(r.method)).length, 0);
  }
});

test('old history does not raise the ceiling of eight current owned builds or admit another app', async t => {
  const f = fixture(t, legacyBaseline());
  for (let i = 0; i < 8; i++) { const name = `projects/${p}/locations/europe-west3/builds/` + 'e'.repeat(30) + String(i).padStart(2, '0');
    f.currentBuilds.push({ name, status: 'SUCCESS' }); f.observed.builds.push(name); }
  await assert.rejects(f.run(), /build-count/); assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 0);
  for (const change of [g => { g.apps.push({ appId: `1:${n}:web:` + 'f'.repeat(22), state: 'ACTIVE' }); },
    g => { g.apps[0].state = 'DELETED'; }, g => { g.apps.push({ ...g.apps[0] }); }]) {
    const g = fixture(t, legacyBaseline()); change(g);
    await assert.rejects(g.run(), /foreign-app/); assert.equal(g.calls.filter(r => r.method === 'DELETE').length, 0);
  }
});
test('foreign function/source/bucket or missing data proof stops before deletion', async t => {
  const f = fixture(t); f.fn.labels.shoutout_capacity_source = 'foreign';
  await assert.rejects(f.run(), /foreign-function/); assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 0);
  const g = fixture(t); g.blobs[0].md5Hash = Buffer.alloc(16, 2).toString('base64');
  await assert.rejects(g.run(), /foreign-source-object/); assert.equal(g.calls.filter(r => r.method === 'DELETE').length, 0);
  const h = fixture(t); h.options.dataGoneProof.identitiesAbsent = false;
  await assert.rejects(h.run(), /data-proof/); assert.equal(h.calls.length, 0);
});

test('confirmed Function deletion tolerates missing source metadata only while DELETING and still waits for404', async t => {
  const f = fixture(t); f.delayFunction({ reads: 2 });
  const result = await f.run(); assert.equal(result.complete, true);
  const calls = f.calls.filter(r => r.api === 'functions' && r.path.endsWith('/getFeedPage'));
  assert.equal(calls.filter(r => r.method === 'DELETE').length, 1);
  assert.equal(calls.filter(r => r.method === 'GET').length, 4);
  assert.equal(f.session().intent('fn-getFeedPage').done, true);
  assert.equal(f.session().intent('fn-getFeedPage').confirmed, true);
});

test('pending Function deletion restarts through partial list metadata without a second DELETE or released reservation', async t => {
  const f = fixture(t); f.delayFunction();
  await assert.rejects(f.run(), /deletion-still-pending/);
  assert.equal(f.session().intent('fn-getFeedPage').done, false);
  const priorSlots = f.rows.size;
  f.finishFunction(); assert.equal((await f.run()).complete, true);
  assert(f.rows.size > priorSlots); assert([...f.rows.values()].every(row => row.state === 'done'));
  assert.equal(f.calls.filter(r => r.api === 'functions' && r.method === 'DELETE').length, 1);
});

test('unknown Function DELETE cannot use the confirmed transient-metadata exception', async t => {
  const f = fixture(t); f.delayFunction({ lose: true });
  await assert.rejects(f.run(), /lost-function-delete/);
  await assert.rejects(f.run(), /function-recreated/);
  assert.equal(f.session().intent('fn-getFeedPage').confirmed, undefined);
  assert.equal(f.session().intent('fn-getFeedPage').done, false);
  assert.equal(f.calls.filter(r => r.api === 'functions' && r.method === 'DELETE').length, 1);
  assert([...f.rows.values()].some(row => row.state === 'uncertain'));
});

test('changed incarnation, source or ACTIVE metadata after DELETE is rejected even when deletion was accepted', async t => {
  for (const projection of [{ createTime: '2099-01-01T00:00:00Z' }, { labels: { shoutout_capacity_source: 'foreign' } },
    { serviceConfig: { environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: 'foreign' } } }, { state: 'ACTIVE' }]) {
    const f = fixture(t); f.delayFunction({ projection });
    await assert.rejects(f.run(), /function-recreated/);
    assert.equal(f.session().intent('fn-getFeedPage').done, false);
    assert.equal(f.calls.filter(r => r.api === 'functions' && r.method === 'DELETE').length, 1);
  }
});

test('partial DELETING metadata without a prior owned incarnation cannot authorize a DELETE', async t => {
  const f = fixture(t); delete f.fn.labels; delete f.fn.serviceConfig; f.fn.state = 'DELETING';
  await assert.rejects(f.run(), /foreign-function/);
  assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 0);
});

test('a prior source match without an incarnation timestamp cannot relax the post-DELETE verifier', async t => {
  const f = fixture(t); delete f.fn.createTime; f.delayFunction();
  await assert.rejects(f.run(), /function-recreated/);
  assert.equal(f.session().intent('fn-getFeedPage').done, false);
  assert.equal(f.calls.filter(r => r.api === 'functions' && r.method === 'DELETE').length, 1);
});
test('lost object deletion resumes from the immutable original resource plan rather than shifted list indices', async t => {
  const f = fixture(t); f.loseBlob();
  await assert.rejects(f.run(), /lost-blob-delete/);
  assert.equal(f.blobs.length, 1);
  const result = await f.run(); assert.equal(result.complete, true); assert.equal(f.blobs.length, 0);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path.includes('/o/') && r.path.includes('ifGenerationMatch=1')).length, 1);
  assert([...f.rows.values()].every(row => row.state === 'done'));
});

test('a received legacy404 is preserved while the exact noncurrent generation is deleted once', async t => {
  const f = fixture(t), blob = f.blobs[0], base = `/storage/v1/b/${blob.bucket}/o/${encodeURIComponent(blob.name)}`;
  const label = 'blob-' + (await import('./cloud_capacity_runner.mjs')).runnerDigest({ bucket: blob.bucket, name: blob.name, generation: blob.generation }).slice(0, 20);
  const old = f.session();
  await old.request('bucket-observe', 'storage', 'GET', `/storage/v1/b?project=${p}&maxResults=50`);
  await assert.rejects(old.erase(label, 'storage', base + '?generation=' + blob.generation, {
    verify: actual => assert.equal(actual.generation, blob.generation), deletePath: () => base + '?ifGenerationMatch=' + blob.generation,
  }), /delete-unconfirmed/);
  assert.equal(f.blobs.length, 2);
  const result = await f.run(); assert.equal(result.complete, true); assert.equal(f.blobs.length, 0);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path === base + '?ifGenerationMatch=' + blob.generation).length, 1);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path === base + '?generation=' + blob.generation + '&ifGenerationMatch=' + blob.generation).length, 1);
  assert.equal(f.session().intent(label).done, true);
  assert.equal(f.session().intent(label + '-revision').done, true);
});

test('an unknown legacy DELETE cannot use the definitive404 recovery path', async t => {
  const f = fixture(t), blob = f.blobs[0], base = `/storage/v1/b/${blob.bucket}/o/${encodeURIComponent(blob.name)}`;
  const label = 'blob-' + (await import('./cloud_capacity_runner.mjs')).runnerDigest({ bucket: blob.bucket, name: blob.name, generation: blob.generation }).slice(0, 20);
  const old = f.session(); await old.request('bucket-observe', 'storage', 'GET', `/storage/v1/b?project=${p}&maxResults=50`);
  f.loseLegacy();
  await assert.rejects(old.erase(label, 'storage', base + '?generation=' + blob.generation, {
    verify: actual => assert.equal(actual.generation, blob.generation), deletePath: () => base + '?ifGenerationMatch=' + blob.generation,
  }), /outcome-unknown/);
  await assert.rejects(f.run(), /deletion-still-pending/);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path.includes('/o/')).length, 1);
  assert.equal(f.blobs.length, 2); assert.equal(f.session().intent(label + '-revision'), null);
});

test('changed source bytes prevent the versioned recovery after a legacy404', async t => {
  const f = fixture(t), blob = f.blobs[0], base = `/storage/v1/b/${blob.bucket}/o/${encodeURIComponent(blob.name)}`;
  const label = 'blob-' + (await import('./cloud_capacity_runner.mjs')).runnerDigest({ bucket: blob.bucket, name: blob.name, generation: blob.generation }).slice(0, 20);
  const old = f.session(); await old.request('bucket-observe', 'storage', 'GET', `/storage/v1/b?project=${p}&maxResults=50`);
  await assert.rejects(old.erase(label, 'storage', base + '?generation=' + blob.generation, {
    verify: actual => assert.equal(actual.generation, blob.generation), deletePath: () => base + '?ifGenerationMatch=' + blob.generation,
  }), /delete-unconfirmed/);
  blob.md5Hash = Buffer.alloc(16, 2).toString('base64');
  await assert.rejects(f.run(), /foreign-source-object/);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path.includes('/o/')).length, 1);
});
test('an owned active build is cancelled before source snapshots and project removal', async t => {
  const f = fixture(t); f.build.status = 'WORKING';
  await f.run(); assert.equal(f.build.status, 'CANCELLED');
  const cancelled = f.calls.findIndex(r => r.path.endsWith(':cancel')), sourceRead = f.calls.findIndex(r => r.api === 'storage');
  assert(cancelled >= 0 && cancelled < sourceRead);
});

test('a received repository400 preserves its intent and uses the standard endpoint once after ownership verification', async t => {
  const f = fixture(t), path = `/v1/projects/${p}/locations/europe-west3/repositories/gcf-artifacts`;
  f.legacyRepository(); const old = f.session();
  await assert.rejects(old.erase('repository', 'artifacts', path, {
    verify: actual => assert.equal(actual.format, 'DOCKER'), deletePath: () => path + '?force=true',
  }), /delete-unconfirmed/);
  assert.equal((await f.run()).complete, true);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path === path + '?force=true').length, 1);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path === path).length, 1);
  assert.equal(f.session().intent('repository').done, true);
  assert.equal(f.session().intent('repository-standard').done, true);
});

test('an unknown repository DELETE cannot use the received400 recovery path', async t => {
  const f = fixture(t), path = `/v1/projects/${p}/locations/europe-west3/repositories/gcf-artifacts`;
  f.legacyRepository({ unknown: true }); const old = f.session();
  await assert.rejects(old.erase('repository', 'artifacts', path, {
    verify: actual => assert.equal(actual.format, 'DOCKER'), deletePath: () => path + '?force=true',
  }), /outcome-unknown/);
  await assert.rejects(f.run(), /deletion-still-pending/);
  assert.equal(f.calls.filter(r => r.method === 'DELETE' && r.path === path).length, 0);
  assert.equal(f.session().intent('repository-standard'), null);
});
