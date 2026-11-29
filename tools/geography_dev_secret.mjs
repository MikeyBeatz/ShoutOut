// No key values are returned, logged or stored in the transition plan.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { geographyProject as project } from './geography_dev_release.mjs';
import { canonical } from '../functions/feed_block_index.js';
export const geographySecretResource = `projects/${project}/secrets/GEOAPIFY_SERVER_KEY`;
const base = `https://secretmanager.googleapis.com/v1/${geographySecretResource}`;
export function geographyAccessorPolicy(policy, account) {
  if (!/^(?:\d+-compute@developer\.gserviceaccount\.com|[a-z][a-z0-9-]{4,28}@shoutout-dev-46c81\.iam\.gserviceaccount\.com)$/.test(account ?? '') ||
      !policy || typeof policy !== 'object' || !Array.isArray(policy.bindings ?? [])) throw Error('geography-secret-existing-account-required');
  const result = structuredClone(policy), member = `serviceAccount:${account}`;
  result.bindings ??= [];
  let binding = result.bindings.find(b => b.role === 'roles/secretmanager.secretAccessor' && !b.condition);
  if (!binding) { binding = { role: 'roles/secretmanager.secretAccessor', members: [] }; result.bindings.push(binding); }
  if (!binding.members.includes(member)) binding.members.push(member);
  return result;
}
export function geographySecretRequest(method, url, body, { account, policy, noVersions = false } = {}) {
  const u = new URL(url), path = `/v1/${geographySecretResource}`;
  if (u.protocol !== 'https:' || u.hostname !== 'secretmanager.googleapis.com' || u.username || u.password || u.hash) return false;
  if (method === 'GET') return !u.search && [path, path + ':getIamPolicy', path + '/versions', path + '/versions/latest'].includes(u.pathname) ||
    !u.search && new RegExp(`^${path}/versions/[1-9][0-9]*$`).test(u.pathname);
  if (method !== 'POST') return false;
  if (u.pathname === `/v1/projects/${project}/secrets` && u.search === '?secretId=GEOAPIFY_SERVER_KEY') return canonical(body) === canonical({ replication: { automatic: {} } });
  if (u.search) return false;
  if (u.pathname === path + ':addVersion') return noVersions && Object.keys(body ?? {}).join(',') === 'payload' &&
    Object.keys(body.payload ?? {}).join(',') === 'data' && typeof body.payload.data === 'string' &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(body.payload.data) && Buffer.from(body.payload.data, 'base64').length <= 512;
  if (u.pathname === path + ':setIamPolicy') return policy !== undefined && canonical(body) === canonical({ policy: geographyAccessorPolicy(policy, account) });
  return false;
}
async function optional(call, url) { try { return await call('GET', url); } catch (e) { if (e.status === 404) return null; throw e; } }
export async function geographyEnabledSecret(call, account) {
  const versions = await call('GET', base + '/versions');
  if (versions.nextPageToken || versions.versions?.length !== 1 || versions.versions[0].state !== 'ENABLED') throw Error('geography-secret-single-enabled-version-required');
  const version = versions.versions[0];
  if (!/\/secrets\/GEOAPIFY_SERVER_KEY\/versions\/[1-9][0-9]*$/.test(version.name ?? '')) throw Error('geography-secret-version-resource');
  const policy = await call('GET', base + ':getIamPolicy');
  if (canonical(policy) !== canonical(geographyAccessorPolicy(policy, account))) throw Error('geography-secret-accessor-missing');
  if (policy.bindings?.some(b => b.members?.some(m => ['allUsers', 'allAuthenticatedUsers'].includes(m)))) throw Error('geography-secret-public-access');
  return { version: version.name.split('/').at(-1), state: version.state, accessorVerified: true };
}
export async function provisionGeographySecret(call, account, keyPath) {
  const raw = readFileSync(keyPath, 'utf8').replace(/^\uFEFF/, '').trim();
  if (!/^[A-Za-z0-9_-]{8,512}$/.test(raw)) throw Error('geography-secret-invalid-local-file');
  const browserPath = resolve(dirname(keyPath), '../../.geoapify.json');
  if (existsSync(browserPath) && JSON.parse(readFileSync(browserPath, 'utf8').replace(/^\uFEFF/, '')).GEOAPIFY_API_KEY?.trim() === raw) throw Error('geography-secret-separate-backend-key-required');
  // A lost addVersion response is deliberately not followed by another version.
  // Existing versions require read-only verification; their value is never read.
  const existing = await optional(call, base);
  if (existing) {
    const versions = await call('GET', base + '/versions');
    if (versions.nextPageToken || (versions.versions ?? []).length) throw Error('geography-secret-already-versioned-use-verification');
  } else await call('POST', `https://secretmanager.googleapis.com/v1/projects/${project}/secrets?secretId=GEOAPIFY_SERVER_KEY`, { replication: { automatic: {} } });
  const empty = await call('GET', base + '/versions');
  if (empty.nextPageToken || (empty.versions ?? []).length) throw Error('geography-secret-concurrent-version');
  const version = await call('POST', base + ':addVersion', { payload: { data: Buffer.from(raw).toString('base64') } });
  if (version.state !== 'ENABLED') throw Error('geography-secret-not-enabled');
  const policy = await call('GET', base + ':getIamPolicy');
  const desired = geographyAccessorPolicy(policy, account);
  if (canonical(policy) !== canonical(desired)) await call('POST', base + ':setIamPolicy', { policy: desired });
  return geographyEnabledSecret(call, account);
}
