import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { capacityRequiredChecks, capacityManagementBinding, capacityManagementRequest } from './cloud_capacity_management.mjs';
import { prepareCapacityServerArtifact, verifyCapacityServerArtifact, verifyCapacityFunctionInventory } from './cloud_capacity_deployment.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { zipCapacityServerArtifact, deployCapacityFunctions } from './cloud_capacity_deploy_run.mjs';
import { capacityFunctionCreateBody, observeCapacityResources, registerCapacitySource } from './cloud_capacity_resources.mjs';
const p = 'shoutout-capacity-20261201', n = '256947301604', appId = `1:${n}:web:` + 'b'.repeat(22);
function fixture(t) {
  const root = testCapacityFolder(t), functions = resolve(root, 'functions'); mkdirSync(functions);
  writeFileSync(resolve(functions, 'capacity_host.js'), `// Owned test artifact\nexport {${capacityEndpoints.join(',')}} from './content.js';\n`);
  writeFileSync(resolve(functions, 'content.js'), capacityEndpoints.map(name => `export const ${name} = () => {};`).join('\n'));
  writeFileSync(resolve(functions, 'package.json'), '{"type":"module","engines":{"node":"22"}}');
  writeFileSync(resolve(functions, 'package-lock.json'), '{"lockfileVersion":3}');
  writeFileSync(resolve(root, '.gitignore'), '/build/\n');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  git(['init', '-q']); git(['add', 'functions', '.gitignore']); git(['-c', 'user.name=Capacity test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'owned fixture']);
  const source = git(['rev-parse', 'HEAD']);
  const proof = { commit: source, dirty: '', ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } };
  const plan = prepareCapacityServerArtifact(root, proof, { appId, uidPrefix: 'cap_0123456789ab_' });
  return { root, proof, plan };
}
test('artifact preserves exact committed source, allows only8 exports and rejects late files/config changes', t => {
  const f = fixture(t); assert.equal(verifyCapacityServerArtifact(f.root, f.plan, f.proof).target, p);
  writeFileSync(resolve(f.root, f.plan.artifact, 'extra.json'), '{"notAllowed":true}');
  assert.throws(() => verifyCapacityServerArtifact(f.root, f.plan, f.proof), /unexpected-file/);
  writeFileSync(resolve(f.root, 'functions/capacity_host.js'), "export * from './content.js';\n");
  assert.throws(() => prepareCapacityServerArtifact(f.root, f.proof, { appId, uidPrefix: 'cap_0123456789ab_' }), /clean-exact-checkout/);
  const git = args => execFileSync('git', args, { cwd: f.root, encoding: 'utf8', windowsHide: true }).trim();
  git(['add', 'functions/capacity_host.js']); git(['-c', 'user.name=Capacity test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'invalid owned entry']);
  f.proof.commit = git(['rev-parse', 'HEAD']); f.proof.ci.headSha = f.proof.commit;
  assert.throws(() => prepareCapacityServerArtifact(f.root, f.proof, { appId, uidPrefix: 'cap_0123456789ab_' }), /eight-exports/);
});
test('cloud metadata must match all8 source/app/number/runtime/secret/resource bindings', t => {
  const { plan } = fixture(t);
  const functions = capacityEndpoints.map(name => ({ name: `projects/${p}/locations/europe-west3/functions/${name}`, state: 'ACTIVE',
    buildConfig: { runtime: 'nodejs22', entryPoint: name }, serviceConfig: { availableMemory: '512Mi', availableCpu: '1', timeoutSeconds: 15,
      minInstanceCount: 0, maxInstanceCount: name === 'getFeedPage' ? 5 : 2, maxInstanceRequestConcurrency: 8,
      serviceAccountEmail: plan.runtimeAccount, environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: plan.source,
        SHOUTOUT_CAPACITY_PROJECT_NUMBER: n, SHOUTOUT_CAPACITY_APP_ID: appId, SHOUTOUT_CAPACITY_UID_PREFIX: plan.uidPrefix,
        GCLOUD_PROJECT: p, FIREBASE_CONFIG: JSON.stringify({ projectId: p }) },
      secretEnvironmentVariables: [{ key: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY',
        secret: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY', projectId: p, version: '1' }] } }));
  assert.equal(verifyCapacityFunctionInventory(plan, functions).functions, 8);
  for (const modify of [f => f.serviceConfig.maxInstanceCount++, f => f.serviceConfig.availableCpu = '2',
    f => f.serviceConfig.environmentVariables.SHOUTOUT_CAPACITY_SOURCE = 'b'.repeat(40),
    f => f.serviceConfig.secretEnvironmentVariables[0].projectId = 'shoutout-dev-46c81',
    f => f.serviceConfig.serviceAccountEmail = 'default-compute@developer.gserviceaccount.com']) {
    const copy = structuredClone(functions); modify(copy[0]); assert.throws(() => verifyCapacityFunctionInventory(plan, copy));
  }
});

test('deterministic source zip excludes dotenv and deploy creates exactly8 normal HTTP functions without resending upload', async t => {
  const { root, plan, proof } = fixture(t), first = await zipCapacityServerArtifact(root, plan, proof), second = await zipCapacityServerArtifact(root, plan, proof);
  assert.equal(first.sha256, second.sha256); assert(first.bytes > 0);
  const zipBytes = readFileSync(first.file);
  assert.equal(zipBytes.readUInt32LE(0), 0x04034b50); // ZIP local-file signature.
  assert(!zipBytes.includes(Buffer.from('.env.'))); assert(zipBytes.includes(Buffer.from('capacity_host.js')));
  const bucket = `gcf-v2-uploads-${n}-europe-west3`, source = { bucket, object: 'source.zip', generation: '123' }, functions = [], calls = [], resources = {};
  let uploaded = false, uploads = 0, buildChecks = 0;
  const port = {
    resources: () => structuredClone(resources), registerSource: (s, m, md5) => registerCapacitySource(resources, s, m, md5),
    async request(request) {
      capacityManagementRequest(capacityManagementBinding(proof), request.api, request.method, request.path, request.body, { resources });
      calls.push(request); let data = {}, status = 200;
      const { api, method, path, body } = request;
      if (api === 'project') data = { projectId: p, name: 'projects/' + n, state: 'ACTIVE' };
      else if (api === 'functions' && path.includes('generateUploadUrl')) data = { uploadUrl: `https://storage.googleapis.com/${bucket}/source.zip?opaque=mock`, storageSource: { ...source, generation: '0' } };
      else if (api === 'storage' && path.startsWith('/storage/v1/b?')) data = { items: [{ name: bucket, projectNumber: n }] };
      else if (api === 'storage') {
        if (!uploaded) status = 404;
        else data = { bucket, name: source.object, generation: '123', md5Hash: first.md5, size: String(first.bytes) };
      } else if (api === 'functions' && method === 'POST') {
        const name = new URL(path, 'https://owned.invalid').searchParams.get('functionId');
        assert.deepEqual(body, capacityFunctionCreateBody(plan, name, source));
        functions.push({ ...body, state: 'ACTIVE' }); data = { name: `projects/${p}/locations/europe-west3/operations/${name}`, done: true };
      } else if (api === 'functions') {
        const name = path.split('/').at(-1);
        data = name.startsWith('functions?') ? { functions } : functions.find(fn => fn.name.endsWith('/' + name));
      } else if (api === 'run' && method === 'GET') data = { etag: 'etag', bindings: [] };
      observeCapacityResources(resources, api, data, plan.source);
      return { status, data, headers: {}, bytes: 42 };
    },
  };
  const options = { upload: async (_url, options) => {
    uploads++; assert.equal(options.headers.Authorization, undefined); assert.equal(options.headers['Content-Type'], 'application/zip');
    uploaded = true; throw Error('lost-PUT-response');
  }, wait: async () => {}, onFunction: async () => { buildChecks++; } };
  const file = resolve(root, 'build/deploy.json');
  assert.equal((await deployCapacityFunctions(root, plan, proof, port, file, options)).functions, 8);
  assert.equal(uploads, 1); assert.equal(buildChecks, 8);
  const count = calls.filter(row => row.api === 'functions' && row.method === 'POST' && !row.path.includes('generateUploadUrl')).length;
  await deployCapacityFunctions(root, plan, proof, port, file, options);
  assert.equal(count, 8); assert.equal(uploads, 1);
  assert.equal(calls.filter(row => row.api === 'functions' && row.method === 'POST' && !row.path.includes('generateUploadUrl')).length, 8);
});
