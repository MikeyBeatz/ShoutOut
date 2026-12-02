// Provider resources belonging solely to the approved isolated experiment.
import { capacityProjectId as p, capacityEndpoints } from '../functions/capacity_profile.js';
import { requireCapacity as check } from './cloud_capacity_core.mjs';

const n = '256947301604', location = 'europe-west3';
export const capacityExtraHosts = Object.freeze({ storage: 'storage.googleapis.com', artifacts: 'artifactregistry.googleapis.com',
  builds: 'cloudbuild.googleapis.com', billing: 'cloudbilling.googleapis.com' });
export const capacityOwnedBucket = name => typeof name === 'string' &&
  new RegExp(`^gcf-v2-(?:sources|uploads)-${n}[.-]${location}(?:\\.cloudfunctions\\.appspot\\.com)?$`).test(name);
export function capacityBuildName(name) {
  return typeof name === 'string' && new RegExp(`^projects/(?:${p}|${n})/locations/(?:${location}|global)/builds/[a-f0-9-]{20,50}$`).test(name);
}
export function capacityResourceRequest(api, method, path, body, resources = {}) {
  check(Object.hasOwn(capacityExtraHosts, api) && typeof path === 'string' && path.startsWith('/') && !path.includes('\\'), 'capacity-resource-target-required');
  const url = new URL(path, 'https://' + capacityExtraHosts[api]);
  check(url.origin === 'https://' + capacityExtraHosts[api] && !url.hash && !url.username && !url.password, 'capacity-resource-origin-mismatch');
  const plain = url.pathname, allowedQuery = (...keys) => new Set(url.searchParams.keys()).size === url.searchParams.size && [...url.searchParams.keys()].every(key => keys.includes(key));
  let allowed = false;
  if (api === 'storage') {
    if (plain === '/storage/v1/b') allowed = method === 'GET' && url.searchParams.get('project') === p &&
      Number(url.searchParams.get('maxResults')) === 50 && allowedQuery('project', 'maxResults', 'pageToken');
    else {
      const m = /^\/storage\/v1\/b\/([^/]+)(?:\/o(?:\/(.+))?)?$/.exec(plain);
      check(m && capacityOwnedBucket(m[1]) && resources.buckets?.includes(m[1]), 'capacity-resource-bucket-not-observed');
      if (!plain.includes('/o')) allowed = method === 'GET' && allowedQuery() || method === 'DELETE' &&
        /^[1-9][0-9]*$/.test(url.searchParams.get('ifMetagenerationMatch') ?? '') && allowedQuery('ifMetagenerationMatch');
      else if (!m[2]) allowed = method === 'GET' && url.searchParams.get('maxResults') === '50' && allowedQuery('maxResults', 'pageToken', 'versions');
      else {
        const object = decodeURIComponent(m[2]);
        check(object.length > 0 && object.length <= 1024 && !/[\x00-\x1f]/.test(object), 'capacity-resource-object-invalid');
        allowed = method === 'GET' && allowedQuery('generation') || method === 'DELETE' &&
          /^[1-9][0-9]*$/.test(url.searchParams.get('ifGenerationMatch') ?? '') &&
          (!url.searchParams.has('generation') || url.searchParams.get('generation') === url.searchParams.get('ifGenerationMatch')) &&
          allowedQuery('ifGenerationMatch', 'generation');
      }
    }
  } else if (api === 'artifacts') {
    const root = `/v1/projects/${p}/locations/${location}/repositories`;
    allowed = plain === root && method === 'GET' && url.searchParams.get('pageSize') === '50' && allowedQuery('pageSize', 'pageToken') ||
      plain === root + '/gcf-artifacts/files' && method === 'GET' && url.searchParams.get('pageSize') === '50' && allowedQuery('pageSize', 'pageToken') ||
      plain === root + '/gcf-artifacts' && (method === 'GET' && allowedQuery() || method === 'DELETE' && url.searchParams.get('force') === 'true' && allowedQuery('force'));
  } else if (api === 'builds') {
    const name = decodeURIComponent(plain).replace(/^\/v1\//, '').replace(/:cancel$/, '');
    const list = [`/v1/projects/${p}/locations/${location}/builds`, `/v1/projects/${p}/locations/global/builds`].includes(plain);
    allowed = list && method === 'GET' && url.searchParams.get('pageSize') === '50' && allowedQuery('pageSize', 'pageToken', 'filter') ||
      capacityBuildName(name) && resources.builds?.includes(name) && (method === 'GET' && allowedQuery() ||
        method === 'POST' && plain.endsWith(':cancel') && allowedQuery() && Object.keys(body ?? {}).length === 0);
  } else if (api === 'billing') allowed = plain === `/v1/projects/${p}/billingInfo` &&
    (method === 'GET' || method === 'PUT' && body?.billingAccountName === '' && Object.keys(body).length === 1) && allowedQuery();
  check(allowed && !url.searchParams.has('access_token') && !url.searchParams.has('key'), 'capacity-resource-request-not-approved');
  return url.href;
}
export function observeCapacityResources(resources, api, data, source) {
  resources.buckets ??= []; resources.builds ??= [];
  if (api === 'storage') for (const bucket of data?.items ?? []) {
    if (capacityOwnedBucket(bucket.name) && String(bucket.projectNumber) === n && !resources.buckets.includes(bucket.name)) resources.buckets.push(bucket.name);
  }
  const addBuild = name => { if (capacityBuildName(name) && !resources.builds.includes(name)) resources.builds.push(name); };
  if (api === 'functions') for (const fn of data?.functions ?? (data?.buildConfig ? [data] : [])) {
    const name = fn.name?.split('/').at(-1);
    if (capacityEndpoints.includes(name) && fn.name === `projects/${p}/locations/${location}/functions/${name}` &&
      fn.serviceConfig?.environmentVariables?.SHOUTOUT_CAPACITY_SOURCE === source) addBuild(fn.buildConfig?.build);
  }
  // A bucket alone is not ownership evidence for every build inside it.
  if (api === 'builds') for (const build of data?.builds ?? []) {
    const source = build.source?.storageSource;
    if (resources.sources?.some(row => row.bucket === source?.bucket && row.object === source.object && row.generation === source.generation)) addBuild(build.name);
  }
  return resources;
}
export function registerCapacitySource(resources, source, metadata, md5) {
  check(resources.buckets?.includes(source?.bucket) && capacityOwnedBucket(source.bucket) && metadata?.bucket === source.bucket &&
    metadata.name === source.object && metadata.generation === source.generation && /^[1-9][0-9]*$/.test(source.generation ?? '') &&
    metadata.md5Hash === md5 && /^[A-Za-z0-9+/]{22}==$/.test(md5 ?? '') && Number(metadata.size) > 0 && Number(metadata.size) <= 10 * 1024 * 1024,
  'capacity-resource-source-proof-required');
  resources.sources ??= [];
  if (!resources.sources.some(row => row.bucket === source.bucket && row.object === source.object && row.generation === source.generation)) resources.sources.push({ ...source });
  check(resources.sources.length <= 8, 'capacity-resource-source-count');
}

export function capacityFunctionCreateBody(plan, name, storageSource) {
  check(plan.projectId === p && plan.projectNumber === n && /^[a-f0-9]{40}$/.test(plan.source ?? '') &&
    new RegExp(`^1:${n}:web:[a-f0-9]{20,40}$`).test(plan.appId ?? '') && /^cap_[a-f0-9]{12}_$/.test(plan.uidPrefix ?? '') &&
    capacityEndpoints.includes(name) && capacityOwnedBucket(storageSource?.bucket) && typeof storageSource.object === 'string' &&
    storageSource.object.endsWith('.zip') && /^[1-9][0-9]*$/.test(storageSource.generation ?? '') &&
    Object.keys(storageSource).sort().join() === 'bucket,generation,object', 'capacity-function-source-binding-required');
  const secret = ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY';
  return { name: `projects/${p}/locations/${location}/functions/${name}`, environment: 'GEN_2',
    labels: { shoutout_capacity_source: plan.source },
    buildConfig: { runtime: 'nodejs22', entryPoint: name, source: { storageSource } },
    serviceConfig: { availableCpu: '1', availableMemory: '512Mi', timeoutSeconds: 15, minInstanceCount: 0,
      maxInstanceCount: name === 'getFeedPage' ? 5 : 2, maxInstanceRequestConcurrency: 8,
      serviceAccountEmail: `capacity-runtime@${p}.iam.gserviceaccount.com`,
      environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: plan.source, SHOUTOUT_CAPACITY_PROJECT_NUMBER: n,
        SHOUTOUT_CAPACITY_APP_ID: plan.appId, SHOUTOUT_CAPACITY_UID_PREFIX: plan.uidPrefix,
        GCLOUD_PROJECT: p, FIREBASE_CONFIG: JSON.stringify({ projectId: p }) },
      secretEnvironmentVariables: [{ key: secret, secret, projectId: p, version: '1' }] } };
}
