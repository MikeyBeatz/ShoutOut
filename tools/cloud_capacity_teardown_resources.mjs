// Teardown of only the approved temporary project's observed resources.
import { existsSync } from 'node:fs';
import { capacityProjectId as p, capacityEndpoints } from '../functions/capacity_profile.js';
import { capacityProjectNumber as n } from './cloud_capacity_live.mjs';
import { capacityOwnedBucket } from './cloud_capacity_resources.mjs';
import { validateCapacityK6LiveLegacyResources } from './cloud_capacity_k6_live_legacy_resources.mjs';
import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

// Only an already-owned incarnation with a durably accepted DELETE may have
// its source projection disappear while DELETING. This is not absence proof:
// every present identity field must still match and only404 finishes teardown.
function verifyFunction(actual, expected, source, deletingConfirmed = false) {
  const label = actual.labels?.shoutout_capacity_source;
  const environment = actual.serviceConfig?.environmentVariables?.SHOUTOUT_CAPACITY_SOURCE;
  const transitional = deletingConfirmed && actual.state === 'DELETING' && typeof expected.createTime === 'string' &&
    Number.isFinite(Date.parse(expected.createTime));
  check(actual.name === expected.name && (transitional ?
    (actual.createTime === undefined || actual.createTime === expected.createTime) &&
    (label === undefined || label === source) && (environment === undefined || environment === source) :
    actual.createTime === expected.createTime && label === source && environment === source),
  'capacity-teardown-function-recreated');
}

export async function teardownCapacityResources(manifest, installation, port, session, file, {
  dataGoneProof, sourceMd5, billingAccountName, wait = ms => new Promise(ok => setTimeout(ok, ms)),
} = {}) {
  check(manifest.projectId === p && manifest.projectNumber === n && installation.source === manifest.source &&
    dataGoneProof?.manifestDigest === manifest.digest && dataGoneProof.databaseAbsent === true && dataGoneProof.identitiesAbsent === true &&
    /^[a-f0-9]{64}$/.test(dataGoneProof.ownershipDigest ?? '') && (sourceMd5 == null || /^[A-Za-z0-9+/]{22}==$/.test(sourceMd5)) &&
    /^billingAccounts\/[A-F0-9-]+$/.test(billingAccountName ?? ''), 'capacity-teardown-concrete-data-proof-required');
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, preflight: null, complete: false };
  check(state.digest === manifest.digest, 'capacity-teardown-resource-manifest-mismatch');
  const legacy = manifest.legacyResources === undefined ? null : validateCapacityK6LiveLegacyResources(manifest.legacyResources);
  check((state.legacyResourcesDigest ?? null) === (legacy ? hash(legacy) : null) ||
    !existsSync(file) && legacy, 'capacity-teardown-legacy-resource-binding');
  if (legacy) state.legacyResourcesDigest = hash(legacy);
  const save = () => writeCapacityCheckpoint(file, state); save();
  const get = async (label, api, path) => {
    const reply = await session.request(label, api, 'GET', path); check(reply.status === 200, 'capacity-teardown-resource-inventory-failed'); return reply.data;
  };
  const projectPath = '/v3/projects/' + n;
  const project = await get('project', 'project', projectPath);
  check(project.projectId === p && project.name === 'projects/' + n && ['ACTIVE', 'DELETE_REQUESTED'].includes(project.state), 'capacity-teardown-project-number-mismatch');
  if (project.state === 'DELETE_REQUESTED') {
    check(state.preflight && state.billingDisabled === true, 'capacity-teardown-unowned-project-deletion');
    if (session.intent('project')) session.markGone('project', hash(project));
    state.complete = true; save(); return { complete: true, manifestDigest: manifest.digest, billingDisabledVerified: true,
      projectState: 'DELETE_REQUESTED', physicalProjectDeletionComplete: false, delayedChargesPossible: true };
  }

  const databases = await get('databases', 'firestore', `/v1/projects/${p}/databases`);
  check(!(databases.databases ?? []).length && !(databases.unreachable ?? []).length, 'capacity-teardown-databases-remain');
  const apps = await get('apps', 'firebase', `/v1beta1/projects/${p}/webApps?pageSize=50`);
  check(!apps.nextPageToken && (apps.apps ?? []).every(app => legacy && app.appId === legacy.appId ?
    app.state === 'ACTIVE' : app.appId === installation.private?.appId) &&
    (!legacy || (apps.apps ?? []).length <= (installation.private?.appId === legacy.appId ? 1 : 2) &&
      new Set((apps.apps ?? []).map(app => app.appId)).size === (apps.apps ?? []).length), 'capacity-teardown-foreign-app');
  const functions = await get('functions', 'functions', `/v2/projects/${p}/locations/-/functions?pageSize=50`);
  check(!functions.nextPageToken && !(functions.unreachable ?? []).length && (functions.functions ?? []).length <= 8 && (functions.functions ?? []).every(fn =>
    capacityEndpoints.some(name => fn.name === `projects/${p}/locations/europe-west3/functions/${name}`)), 'capacity-teardown-foreign-function');
  const functionInventory = (functions.functions ?? []).map(fn => {
    const previous = state.preflight?.functions.find(old => old.name === fn.name);
    const intent = session.intent('fn-' + fn.name.split('/').at(-1));
    const confirmed = previous && intent?.confirmed === true && !intent.done && intent.api === 'functions' && intent.resourcePath === '/v2/' + fn.name &&
      intent.requestState === 'received' && intent.requestStatus >= 200 && intent.requestStatus < 300;
    if (!previous) check(fn.serviceConfig?.environmentVariables?.SHOUTOUT_CAPACITY_SOURCE === manifest.source &&
      fn.labels?.shoutout_capacity_source === manifest.source, 'capacity-teardown-foreign-function');
    verifyFunction(fn, previous ?? fn, manifest.source, Boolean(confirmed));
    return { name: fn.name, createTime: fn.createTime ?? previous?.createTime };
  });
  check(!(functions.functions ?? []).length || sourceMd5, 'capacity-teardown-function-source-bytes-required');
  // A build in the same bucket is insufficient proof; it must have been tied
  // to a source-pinned Function or exact uploaded source by the management port.
  const builds = [], retainedBuilds = [];
  for (const region of ['europe-west3', 'global']) {
    const list = await get('builds-' + region, 'builds', `/v1/projects/${p}/locations/${region}/builds?pageSize=50`);
    check(!list.nextPageToken && (list.builds ?? []).every(build => {
      if (legacy?.builds.includes(build.name)) {
        check(build.status === 'SUCCESS' && !port.resources().builds.includes(build.name), 'capacity-teardown-legacy-build-history');
        retainedBuilds.push(build); return true;
      }
      builds.push(build); return port.resources().builds.includes(build.name);
    }), 'capacity-teardown-foreign-build');
  }
  check(new Set([...builds, ...retainedBuilds].map(build => build.name)).size === builds.length + retainedBuilds.length &&
    retainedBuilds.length <= (legacy?.builds.length ?? 0), 'capacity-teardown-build-count');
  check(new Set(builds.map(build => build.name)).size === builds.length && builds.length <= 8, 'capacity-teardown-build-count');
  for (const build of builds) {
    const label = 'cancel-' + hash(build.name).slice(0, 12);
    if (!['SUCCESS', 'FAILURE', 'TIMEOUT', 'CANCELLED', 'EXPIRED'].includes(build.status)) {
      if (!session.intent(label)) {
        const reply = await session.request(label, 'builds', 'POST', '/v1/' + build.name + ':cancel', {},
          { deleteIntent: label, intentResourcePath: build.name });
        check(reply.status === 200, 'capacity-teardown-build-cancel-unconfirmed');
      }
      let actual = build;
      for (let i = 0; i < 20 && !['SUCCESS', 'FAILURE', 'TIMEOUT', 'CANCELLED', 'EXPIRED'].includes(actual.status); i++) {
        await wait(1500); actual = await get('build-after-cancel', 'builds', '/v1/' + build.name);
      }
      check(['SUCCESS', 'FAILURE', 'TIMEOUT', 'CANCELLED', 'EXPIRED'].includes(actual.status), 'capacity-teardown-build-still-active');
      session.markGone(label, hash(actual));
    } else if (session.intent(label)) session.markGone(label, hash(build));
  }
  const buckets = await get('buckets', 'storage', `/storage/v1/b?project=${p}&maxResults=50`);
  check(!buckets.nextPageToken && (buckets.items ?? []).every(bucket => capacityOwnedBucket(bucket.name) && String(bucket.projectNumber) === n), 'capacity-teardown-foreign-bucket');
  const blobs = [];
  for (const bucket of buckets.items ?? []) {
    let token;
    for (let page = 0; page < 8; page++) {
      const list = await get('objects', 'storage', `/storage/v1/b/${bucket.name}/o?maxResults=50&versions=true` + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
      for (const object of list.items ?? []) {
        check(object.bucket === bucket.name && object.md5Hash === sourceMd5 && object.name?.endsWith('.zip') &&
          /^[1-9][0-9]*$/.test(object.generation ?? '') && Number(object.size) <= 10 * 1024 * 1024, 'capacity-teardown-foreign-source-object');
        blobs.push({ bucket: bucket.name, name: object.name, generation: object.generation });
      }
      token = list.nextPageToken; if (!token) break;
      check(page < 7, 'capacity-teardown-source-inventory-overflow');
    }
  }
  const repositories = await get('repositories', 'artifacts', `/v1/projects/${p}/locations/europe-west3/repositories?pageSize=50`);
  const repoName = `projects/${p}/locations/europe-west3/repositories/gcf-artifacts`;
  check(!repositories.nextPageToken && (repositories.repositories ?? []).every(repo => repo.name === repoName && repo.format === 'DOCKER' &&
    Date.parse(repo.createTime) >= installation.preparedAt), 'capacity-teardown-foreign-repository');
  // Fresh isolated-project provenance and the complete known build inventory
  // bind this sole managed repository, including build caches not in image lists.
  const observed = { dataOwnershipDigest: dataGoneProof.ownershipDigest, sourceMd5,
    functions: functionInventory, builds: builds.map(build => build.name),
    buckets: (buckets.items ?? []).map(bucket => ({ name: bucket.name, metageneration: bucket.metageneration })), blobs,
    repository: (repositories.repositories ?? [])[0] ? { createTime: repositories.repositories[0].createTime } : null,
    ...(legacy ? { retainedLegacyBuilds: retainedBuilds.map(build => build.name).sort() } : {}) };
  if (!state.preflight) state.preflight = observed;
  else {
    check(state.preflight.sourceMd5 === sourceMd5 && state.preflight.dataOwnershipDigest === dataGoneProof.ownershipDigest &&
      observed.functions.every(fn => state.preflight.functions.some(old => old.name === fn.name && old.createTime === fn.createTime)) &&
      observed.buckets.every(bucket => state.preflight.buckets.some(old => old.name === bucket.name && old.metageneration === bucket.metageneration)) &&
      (!observed.repository || observed.repository.createTime === state.preflight.repository?.createTime), 'capacity-teardown-preflight-resource-recreated');
    for (const blob of observed.blobs) if (!state.preflight.blobs.some(old => hash(old) === hash(blob))) state.preflight.blobs.push(blob);
  }
  save();
  for (const fn of state.preflight.functions) await session.erase('fn-' + fn.name.split('/').at(-1), 'functions', '/v2/' + fn.name, {
    verify: (actual, context) => verifyFunction(actual, fn, manifest.source, context.deleteConfirmed && !context.beforeDelete),
  });
  if (installation.private?.debugTokenName) await session.erase('debug-token', 'appcheck', '/v1/' + installation.private.debugTokenName,
    { verify: actual => check(actual.name === installation.private.debugTokenName, 'capacity-teardown-debug-token-mismatch') });
  for (const name of ['SHOUTOUT_FEED_CURSOR_KEY', 'SHOUTOUT_ARCHIVE_IDENTITY_KEY']) await session.erase('secret-' + name, 'secrets', `/v1/projects/${p}/secrets/${name}`, {
    verify: actual => check(actual.labels?.shoutout_capacity_source === manifest.source, 'capacity-teardown-secret-source-mismatch'),
  });
  for (const name of ['capacity-runtime', 'capacity-signer']) await session.erase('sa-' + name, 'iam', `/v1/projects/${p}/serviceAccounts/${name}@${p}.iam.gserviceaccount.com`, {
    verify: actual => check(actual.email === `${name}@${p}.iam.gserviceaccount.com` && actual.displayName === 'Capacity ' + manifest.source.slice(0, 12), 'capacity-teardown-service-account-mismatch'),
  });
  for (const blob of state.preflight.blobs) {
    const label = 'blob-' + hash(blob).slice(0, 20), base = `/storage/v1/b/${blob.bucket}/o/${encodeURIComponent(blob.name)}`;
    const old = session.intent(label), legacyPath = base + '?ifGenerationMatch=' + blob.generation;
    // A definitive404 from the old path did not delete this noncurrent object.
    // Preserve that intent; a separately journalled, generation-addressed
    // deletion is allowed only after the same ownership verifier reads it.
    const legacy = old && !old.done && old.requestState === 'received' && old.requestStatus === 404 && old.requestPath === legacyPath;
    if (legacy) check(old.api === 'storage' && old.resourcePath === base + '?generation=' + blob.generation &&
      old.attempts === 1 && (!session.intent(label + '-revision') || session.intent(label + '-revision').attempts === 1),
      'capacity-teardown-source-recovery-attempts');
    await session.erase(legacy ? label + '-revision' : label, 'storage', base + '?generation=' + blob.generation, {
      verify: actual => check(actual.bucket === blob.bucket && actual.name === blob.name && actual.generation === blob.generation && actual.md5Hash === sourceMd5, 'capacity-teardown-source-generation-changed'),
      deletePath: () => base + '?generation=' + blob.generation + '&ifGenerationMatch=' + blob.generation,
    });
    if (legacy) session.markGone(label, hash({ legacyNotFound: old.requestId, generationAbsent: blob.generation,
      proof: session.intent(label + '-revision') }));
  }
  for (const bucket of state.preflight.buckets) await session.erase('bucket-' + hash(bucket.name).slice(0, 20), 'storage', `/storage/v1/b/${bucket.name}`, {
    verify: actual => check(actual.name === bucket.name && String(actual.projectNumber) === n && actual.metageneration === bucket.metageneration, 'capacity-teardown-bucket-changed'),
    deletePath: () => `/storage/v1/b/${bucket.name}?ifMetagenerationMatch=${bucket.metageneration}`,
  });
  if (state.preflight.repository) {
    const path = '/v1/' + repoName, old = session.intent('repository');
    const legacy = old && !old.done && old.requestState === 'received' && old.requestStatus === 400 && old.requestPath === path + '?force=true';
    if (legacy) check(old.api === 'artifacts' && old.resourcePath === path && old.attempts === 1 &&
      (!session.intent('repository-standard') || session.intent('repository-standard').attempts === 1), 'capacity-teardown-repository-recovery-attempts');
    await session.erase(legacy ? 'repository-standard' : 'repository', 'artifacts', path, {
      verify: actual => check(actual.name === repoName && actual.format === 'DOCKER' && actual.createTime === state.preflight.repository.createTime, 'capacity-teardown-repository-changed'),
    });
    if (legacy) session.markGone('repository', hash({ legacyBadRequest: old.requestId, repositoryAbsent: repoName,
      proof: session.intent('repository-standard') }));
  }
  const billingPath = `/v1/projects/${p}/billingInfo`, billing = await get('billing', 'billing', billingPath);
  check(!billing.billingAccountName || billing.billingAccountName === billingAccountName, 'capacity-teardown-billing-account-changed');
  if (billing.billingEnabled || billing.billingAccountName) {
    check(!session.intent('billing'), 'capacity-teardown-billing-reconcile-required');
    const reply = await session.request('billing-disable', 'billing', 'PUT', billingPath, { billingAccountName: '' },
      { deleteIntent: 'billing', intentResourcePath: billingPath });
    check(reply.status === 200, 'capacity-teardown-billing-disable-unconfirmed');
  }
  const after = await get('billing-after', 'billing', billingPath);
  check(after.billingEnabled === false && !after.billingAccountName, 'capacity-teardown-billing-still-enabled');
  if (session.intent('billing')) session.markGone('billing', hash(after));
  state.billingDisabled = true; save();
  await session.erase('project', 'project', projectPath, {
    verify: actual => check(actual.projectId === p && actual.name === 'projects/' + n && actual.state === 'ACTIVE', 'capacity-teardown-project-mismatch'),
    gone: reply => reply.status === 200 && reply.data.projectId === p && reply.data.name === 'projects/' + n && reply.data.state === 'DELETE_REQUESTED',
  });
  state.complete = true; save();
  return { complete: true, manifestDigest: manifest.digest, billingDisabledVerified: true, projectState: 'DELETE_REQUESTED',
    physicalProjectDeletionComplete: false, delayedChargesPossible: true, removedFunctions: state.preflight.functions.length,
    removedSourceObjects: state.preflight.blobs.length, removedBuckets: state.preflight.buckets.length };
}
