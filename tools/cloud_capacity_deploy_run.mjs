import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { capacityProjectId as p, capacityEndpoints, capacityReleasePhase } from '../functions/capacity_profile.js';
import { capacityHttpsJson, capacityProjectNumber as n } from './cloud_capacity_live.mjs';
import { capacityOwnedBucket, capacityFunctionCreateBody } from './cloud_capacity_resources.mjs';
import { addCapacityIamBinding } from './cloud_capacity_management.mjs';
import { verifyCapacityServerArtifact, verifyCapacityFunctionDescriptor, verifyCapacityFunctionInventory } from './cloud_capacity_deployment.mjs';
import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

export async function zipCapacityServerArtifact(root, plan, proof) {
  const { artifact, configPath } = verifyCapacityServerArtifact(root, plan, proof);
  const require = createRequire(new URL('./package.json', import.meta.url)), archiver = require('archiver');
  const archive = archiver('zip', { zlib: { level: 9 } }), chunks = []; let bytes = 0;
  const result = new Promise((ok, fail) => {
    archive.on('data', chunk => { bytes += chunk.length; if (bytes > 10 * 1024 * 1024) archive.destroy(Error('capacity-source-zip-size')); else chunks.push(chunk); });
    archive.on('error', fail); archive.on('end', () => ok(Buffer.concat(chunks)));
  });
  for (const name of Object.keys(plan.fingerprints).filter(name => !name.startsWith('.env.')).sort()) {
    archive.append(readFileSync(resolve(artifact, name)), { name, date: new Date('2000-01-01T00:00:00Z'), mode: 0o644 });
  }
  await archive.finalize(); const data = await result, file = resolve(dirname(configPath), 'source.zip'); writeFileSync(file, data);
  return { file, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), md5: createHash('md5').update(data).digest('base64') };
}

export async function deployCapacityFunctions(root, plan, proof, port, file, {
  upload = capacityHttpsJson, wait = ms => new Promise(ok => setTimeout(ok, ms)), onFunction, beforeCreate = async () => {},
} = {}) {
  check(upload !== capacityHttpsJson || capacityReleasePhase === 'active', 'capacity-deployment-release-off');
  check(typeof onFunction === 'function', 'capacity-deployment-build-budget-check-required');
  verifyCapacityServerArtifact(root, plan, proof);
  const zip = await zipCapacityServerArtifact(root, plan, proof);
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: plan.digest, zipSha256: zip.sha256, zipMd5: zip.md5, requests: 0, uploadAttempts: 0, upload: null, creates: {}, ready: [], phase: 'preflight' };
  check(state.digest === plan.digest && state.zipSha256 === zip.sha256, 'capacity-deployment-checkpoint-mismatch');
  const save = () => writeCapacityCheckpoint(file, state); save();
  const request = async (label, api, method, path, body) => {
    const id = 'deploy/' + state.requests++ + '/' + label; save();
    return port.request({ id, api, method, path, ...(body ? { body } : {}) });
  };
  const ok = reply => { check(reply.status >= 200 && reply.status < 300, 'capacity-deployment-api-rejected-' + reply.status); return reply.data; };
  const project = ok(await request('project', 'project', 'GET', '/v3/projects/' + n));
  check(project.projectId === p && project.name === 'projects/' + n && project.state === 'ACTIVE', 'capacity-deployment-project-mismatch');
  const initial = ok(await request('inventory', 'functions', 'GET', `/v2/projects/${p}/locations/europe-west3/functions?pageSize=50`));
  check(!initial.nextPageToken && (initial.functions ?? []).every(fn => state.creates[fn.name?.split('/').at(-1)]), 'capacity-deployment-existing-foreign-function');
  if (!state.upload) {
    check(state.uploadAttempts < 3, 'capacity-deployment-upload-url-limit'); state.uploadAttempts++; save();
    // Unknown URL responses may be replaced: no object/build is created by
    // generating a URL, and an unknown URL can never be used by this operator.
    state.upload = ok(await request('upload-url', 'functions', 'POST', `/v2/projects/${p}/locations/europe-west3/functions:generateUploadUrl`, { environment: 'GEN_2' })); save();
  }
  const source = state.upload.storageSource, url = state.upload.uploadUrl ? new URL(state.upload.uploadUrl) : null;
  check(capacityOwnedBucket(source?.bucket) && typeof source.object === 'string' && source.object.endsWith('.zip') &&
    (!url || url.origin === 'https://storage.googleapis.com' && !url.hash && decodeURIComponent(url.pathname) === '/' + source.bucket + '/' + source.object), 'capacity-deployment-upload-target');
  ok(await request('buckets', 'storage', 'GET', `/storage/v1/b?project=${p}&maxResults=50`));
  check(port.resources().buckets.includes(source.bucket), 'capacity-deployment-source-bucket-unverified');
  const objectPath = `/storage/v1/b/${source.bucket}/o/${encodeURIComponent(source.object)}`;
  let metadata = await request('source-inventory', 'storage', 'GET', objectPath);
  if (metadata.status === 404 && !state.uploadStarted) {
    check(url, 'capacity-deployment-upload-url-missing'); state.uploadStarted = true; save();
    try { await upload(url.href, { method: 'PUT', rawBody: readFileSync(zip.file), headers: { 'Content-Type': 'application/zip' }, signal: AbortSignal.timeout(25000) }); }
    catch { /* Only object metadata can resolve a lost/failed PUT. Never resend. */ }
    metadata = await request('source-after-upload', 'storage', 'GET', objectPath);
  }
  metadata = ok(metadata);
  check(metadata.md5Hash === zip.md5 && Number(metadata.size) === zip.bytes, 'capacity-deployment-source-bytes-mismatch');
  const pinnedSource = { bucket: source.bucket, object: source.object, generation: metadata.generation };
  port.registerSource(pinnedSource, metadata, zip.md5); state.pinnedSource = pinnedSource; delete state.upload.uploadUrl; state.phase = 'creating'; save();
  // Create/poll one at a time: an unknown build profile must be observable
  // before additional builds are started. No create automatically becomes PATCH.
  for (const name of capacityEndpoints) {
    const path = `/v2/projects/${p}/locations/europe-west3/functions/${name}`;
    if (!state.creates[name]) {
      await beforeCreate(name);
      state.creates[name] = { submitted: true }; save();
      const created = ok(await request('create-' + name, 'functions', 'POST', `/v2/projects/${p}/locations/europe-west3/functions?functionId=${name}`,
        capacityFunctionCreateBody(plan, name, pinnedSource)));
      state.creates[name].operation = created.name; save();
    }
    let fn;
    for (let poll = 0; poll < 120; poll++) {
      const observed = await request('poll-' + name, 'functions', 'GET', path);
      if (observed.status === 200) {
        fn = observed.data;
        check(!['FAILED', 'UNKNOWN', 'DELETING'].includes(fn.state), 'capacity-deployment-function-failed');
        if (fn.state === 'ACTIVE') break;
      } else {
        check(observed.status === 404, 'capacity-deployment-function-observation-failed');
        const operation = state.creates[name].operation;
        if (operation) {
          const progress = ok(await request('operation-' + name, 'functions', 'GET', '/v2/' + operation));
          check(!progress.error, 'capacity-deployment-create-operation-failed');
        }
      }
      await wait(10000);
    }
    verifyCapacityFunctionDescriptor(plan, fn ?? {});
    const service = `/v2/projects/${p}/locations/europe-west3/services/${name.toLowerCase()}`;
    const old = ok(await request('invoker-get', 'run', 'GET', service + ':getIamPolicy'));
    const before = { ...old, bindings: old.bindings ?? [] }, policy = addCapacityIamBinding(before, 'roles/run.invoker', 'allUsers', 'callable');
    if (hash(before) !== hash(policy)) ok(await request('invoker-set', 'run', 'POST', service + ':setIamPolicy', { policy }));
    if (!state.ready.includes(name)) state.ready.push(name); save(); await onFunction(fn);
  }
  const inventory = ok(await request('final', 'functions', 'GET', `/v2/projects/${p}/locations/europe-west3/functions?pageSize=50`));
  check(!inventory.nextPageToken, 'capacity-deployment-inventory-overflow');
  const result = verifyCapacityFunctionInventory(plan, inventory.functions);
  state.phase = 'deployed'; save(); return { ...result, zipSha256: zip.sha256, buildRequests: Object.keys(state.creates).length, hosting: false, scheduler: false };
}
