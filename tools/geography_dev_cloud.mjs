// Narrow transport and read-back proof for the approved DEV transition.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { collectModerationCloudSnapshot } from './moderation_queue_cloud.mjs';
import { canonical } from '../functions/feed_block_index.js';
import { geographyIndexFields, planGeographyIndexes } from './geography_index_plan.mjs';
import { geographyContentFunctions, geographyAccountFunctions, geographyProject as project } from './geography_dev_release.mjs';
import { verifyRevisionDrain } from './feed_revision_drain.mjs';
import { geographyBytesHash, assertGeographyArtifact, assertGeographyCompatibilityArtifact } from './geography_dev_artifact.mjs';
import { geographySecretRequest } from './geography_dev_secret.mjs';
import { geographyTransitionHash as hash } from './geography_transition_core.mjs';
export async function geographyCloudTransport({ runtimeAccount } = {}) {
  if (process.env.FIRESTORE_EMULATOR_HOST) throw Error('geography-cloud-live-only');
  const require = createRequire(resolve(import.meta.dirname, 'package.json')), auth = require('firebase-tools/lib/auth.js');
  const account = auth.getGlobalDefaultAccount(); if (!account?.tokens?.refresh_token) throw Error('geography-cloud-existing-auth-required');
  const token = await auth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform']);
  let policy, noVersions = false;
  return async (method, resource, body = null) => {
    const url = new URL(resource);
    const field = `/v1/projects/${project}/databases/(default)/collectionGroups/`;
    const patch = method === 'PATCH' && url.hostname === 'firestore.googleapis.com' && url.pathname.startsWith(field) &&
      geographyIndexFields.some(([c, f]) => url.pathname === field + c + '/fields/' + f) && url.search === '?updateMask=indexConfig' &&
      Object.keys(body ?? {}).sort().join(',') === 'indexConfig,name' && body.name === url.pathname.slice(4) &&
      canonical(body.indexConfig) === canonical({ indexes: url.pathname.endsWith('/fields/*') ? [] :
        [{ queryScope: 'COLLECTION', fields: [{ fieldPath: url.pathname.split('/').at(-1), order: 'ASCENDING' }] }] });
    const secretRequest = url.hostname === 'secretmanager.googleapis.com' && geographySecretRequest(method, resource, body, { account: runtimeAccount, policy, noVersions });
    if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
        method !== 'GET' && !patch && !secretRequest || method === 'GET' && !['cloudfunctions.googleapis.com', 'cloudscheduler.googleapis.com',
          'firebasehosting.googleapis.com', 'firebaserules.googleapis.com', 'run.googleapis.com', 'storage.googleapis.com', 'firestore.googleapis.com', 'secretmanager.googleapis.com'].includes(url.hostname)) throw Error('geography-cloud-request-rejected');
    if (url.hostname === 'secretmanager.googleapis.com' && !secretRequest) throw Error('geography-cloud-secret-scope');
    if (method === 'POST' && url.pathname.endsWith(':addVersion')) noVersions = false;
    const result = await fetch(url, { method, redirect: 'error', headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!result.ok) { const error = Error(`geography-cloud-http-${result.status}`); error.status = result.status; throw error; }
    if (url.hostname === 'storage.googleapis.com' && url.searchParams.get('alt') === 'media') return Buffer.from(await result.arrayBuffer());
    const data = await result.json();
    if (url.hostname === 'secretmanager.googleapis.com' && method === 'GET') {
      if (url.pathname.endsWith(':getIamPolicy')) policy = data;
      if (url.pathname.endsWith('/versions')) noVersions = !data.nextPageToken && !(data.versions ?? []).length;
    }
    return data;
  };
}
export async function geographyIndexSnapshot(call) {
  const rows = {};
  for (const [c, f] of geographyIndexFields) { const path = `${c}/fields/${f}`;
    rows[path] = { status: 200, data: await call('GET', `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/collectionGroups/${path}`) }; }
  return planGeographyIndexes(project, rows);
}
export async function geographyCloudSnapshot(call) {
  const snapshot = await collectModerationCloudSnapshot(call);
  const raw = await call('GET', `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/europe-west3/functions?pageSize=100`);
  if (raw.nextPageToken || raw.functions.length !== snapshot.functions.length) throw Error('geography-cloud-incomplete-functions');
  const selected = [...geographyContentFunctions, ...geographyAccountFunctions, 'enrichShoutGeography'];
  for (const f of snapshot.functions) {
    const original = raw.functions.find(v => v.name.split('/').at(-1) === f.name);
    if (!original || original.serviceConfig?.revision !== f.revision || original.state !== f.state) throw Error('geography-cloud-function-drift');
    f.codebase = original.labels?.['firebase-functions-codebase'] ?? 'default';
    if (selected.includes(f.name) && !f.iamSha256) {
      const policy = await call('GET', `https://run.googleapis.com/v2/${f.service}:getIamPolicy`);
      f.iamSha256 = hash({ version: policy.version ?? 1, bindings: (policy.bindings ?? []).map(b => ({ role: b.role, members: [...b.members ?? []].sort(), condition: b.condition ?? null })).sort((a,b) => canonical(a).localeCompare(canonical(b))) });
      if (f.name === 'enrichShoutGeography' && policy.bindings?.some(b => b.members?.some(m => ['allUsers', 'allAuthenticatedUsers'].includes(m)))) throw Error('geography-trigger-public-iam');
    }
    if (f.name === 'enrichShoutGeography') f.trigger = original.eventTrigger;
  }
  const { digest, ...body } = snapshot; return { ...body, digest: hash(body) };
}
async function revisionsFor(call, service) {
  const rows = []; let token = '';
  do { const response = await call('GET', `https://run.googleapis.com/v2/${service}/revisions?pageSize=100${token ? '&pageToken='+encodeURIComponent(token) : ''}`);
    rows.push(...response.revisions ?? []); token = response.nextPageToken ?? ''; if (rows.length > 1000) throw Error('geography-revision-budget'); } while (token);
  return rows;
}
export function assertGeographyEventTrigger(trigger) {
  if (!Array.isArray(trigger?.eventFilters) || new Set(trigger.eventFilters.map(v => v.attribute)).size !== trigger.eventFilters.length) throw Error('geography-event-trigger-drift');
  const filters = Object.fromEntries((trigger?.eventFilters ?? []).map(v => [v.attribute, v]));
  if (trigger?.eventType !== 'google.cloud.firestore.document.v1.created' || trigger.retryPolicy !== 'RETRY_POLICY_DO_NOT_RETRY' ||
      filters.document?.value !== 'shouts/{shoutId}' || filters.document.operator !== 'match-path-pattern' || filters.database?.value !== '(default)' ||
      filters.database.operator || filters.namespace?.value !== '(default)' || filters.namespace.operator || Object.keys(filters).length !== 3) throw Error('geography-event-trigger-drift');
}
export async function proveGeographyDeployment(root, call, plan, manifest, { before = plan.before, secretVersion,
  compatibleManifest = null, webManifest = null, readPublic = url => fetch(url, { cache: 'no-store' }) } = {}) {
  assertGeographyArtifact(root, manifest);
  if (compatibleManifest) assertGeographyCompatibilityArtifact(root, compatibleManifest, plan.compatibilityCommit, manifest.runtimeAccount);
  const groups = [...Object.values(compatibleManifest?.functions ?? {}), ...Object.values(manifest.functions)];
  const selected = [...new Set(groups.flatMap(g => g.names))], after = await geographyCloudSnapshot(call);
  if (canonical(after.jobs) !== canonical(before.jobs) || canonical(after.rules) !== canonical(before.rules) ||
      after.functions.length !== before.functions.length + (manifest.phase === 'active' && !before.functions.some(f => f.name === 'enrichShoutGeography') ? 1 : 0)) throw Error('geography-environment-drift');
  const verified = [], services = [], revisions = {}, archives = new Map();
  for (const f of after.functions) {
    const old = before.functions.find(x => x.name === f.name);
    if (!selected.includes(f.name)) { if (canonical(f) !== canonical(old)) throw Error('geography-unrelated-function-drift'); continue; }
    const group = groups.findLast(g => g.names.includes(f.name));
    const expectedPhase = Object.values(manifest.functions).includes(group) ? manifest.effectivePhase : 'compatibility';
    if (f.state !== 'ACTIVE' || f.runtime !== 'nodejs22' || !['256Mi','256MiB','256M'].includes(f.memory) || f.min !== 0 || f.max !== 1 || f.concurrency !== 1 ||
        f.timeout !== (['cleanupOperationReceipts', ...geographyAccountFunctions].includes(f.name) ? 60 : 15) || f.codebase !== group.codebase ||
        f.env.SHOUTOUT_ARCHIVE_RELEASE_PHASE !== 'active' || f.env.SHOUTOUT_MODERATION_QUEUE_PHASE !== 'active' ||
        f.env.SHOUTOUT_BUSINESS_LOGO_PHASE !== 'active' || f.env.SHOUTOUT_GEOGRAPHY_RELEASE_PHASE !== expectedPhase ||
        f.env.SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT !== manifest.runtimeAccount || f.serviceAccount !== manifest.runtimeAccount) throw Error('geography-resources-or-phase-drift');
    if (old) for (const key of ['runtime', 'memory', 'min', 'max', 'concurrency', 'timeout', 'cpu', 'ingress', 'serviceAccount', 'service', 'iamSha256', 'codebase']) {
      if (canonical(old[key]) !== canonical(f[key])) throw Error('geography-existing-resource-drift'); }
    const geoSecret = f.secrets.filter(v => v.key === 'GEOAPIFY_SERVER_KEY');
    const mountsKey = expectedPhase === 'active' && ['cleanupOperationReceipts', 'enrichShoutGeography'].includes(f.name);
    if (mountsKey && !/^[1-9][0-9]*$/.test(String(secretVersion ?? '')) || geoSecret.length !== Number(mountsKey) ||
        geoSecret.some(v => v.secret !== 'GEOAPIFY_SERVER_KEY' || String(v.version) !== String(secretVersion))) throw Error('geography-secret-binding-drift');
    if (canonical(f.secrets.filter(v => v.key !== 'GEOAPIFY_SERVER_KEY')) !== canonical(old?.secrets.filter(v => v.key !== 'GEOAPIFY_SERVER_KEY') ?? [])) throw Error('geography-unrelated-secret-drift');
    if (f.name === 'enrichShoutGeography') {
      assertGeographyEventTrigger(f.trigger);
    }
    const source = f.source, key = canonical(source); if (!source?.bucket?.startsWith('gcf-v2-sources-') || !source.generation) throw Error('geography-source-missing');
    if (!archives.has(key)) {
      const bytes = await call('GET', `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(source.bucket)}/o/${encodeURIComponent(source.object)}?alt=media&generation=${source.generation}`);
      archives.set(key, JSON.parse(execFileSync('python', ['-c', "import sys,io,zipfile,json,hashlib;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if not n.endswith('/')}))"], { input: bytes, encoding: 'utf8', windowsHide: true, maxBuffer: 2*1024*1024 })));
    }
    const hashes = archives.get(key);
    for (const [name, expected] of Object.entries(group.hashes)) { const matches = Object.keys(hashes).filter(k => k === name || k.endsWith('/'+name));
      if (matches.length !== 1 || hashes[matches[0]] !== expected) throw Error('geography-source-hash-drift'); }
    if (Object.keys(hashes).filter(n => n.endsWith('.js')).length !== Object.keys(group.hashes).filter(n => n.endsWith('.js')).length) throw Error('geography-extra-source-modules');
    verified.push(f.name);
    if (old) { services.push(await call('GET', `https://run.googleapis.com/v2/${f.service}`)); revisions[f.service.split('/').at(-1)] = await revisionsFor(call, f.service); }
  }
  if (verified.length !== selected.length) throw Error('geography-missing-deployed-function');
  const drain = verifyRevisionDrain(project, before.functions, after.functions, services, revisions, selected.filter(n => before.functions.some(f => f.name === n)));
  let web = null;
  if (manifest.phase === 'compatibility' || compatibleManifest) {
    web = webManifest ?? JSON.parse(readFileSync(resolve(root, 'build/environments/dev.manifest.json'), 'utf8'));
    if (web.mode !== 'release' || geographyBytesHash(JSON.stringify(web.config,null,2)+'\n') !== manifest.configSha256) throw Error('geography-web-config');
    for (const [name, expected] of Object.entries(web.files)) {
      if (name.startsWith('/') || name.split('/').includes('..')) throw Error('geography-web-path');
      const response = await readPublic(`https://${project}.web.app/${name.split('/').map(encodeURIComponent).join('/')}?geography-proof=${manifest.sourceCommit}`);
      if (!response.ok || geographyBytesHash(new Uint8Array(await response.arrayBuffer())) !== expected) throw Error('geography-web-hash');
    }
  } else if (after.hosting !== before.hosting) throw Error('geography-unexpected-hosting-change');
  const body = { projectId: project, sourceCommit: manifest.sourceCommit, planDigest: plan.digest, phase: manifest.phase,
    functionsVerified: true, rulesVerified: true, webVerified: manifest.phase === 'compatibility' ? true : null,
    manifest, beforeDigest: before.digest, after, drain, webManifest: web };
  return { ...body, digest: hash(body) };
}
