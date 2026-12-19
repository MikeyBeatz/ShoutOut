// Existing CLI OAuth only; no private JSON key. Ordinary reads never access
// secret values; explicit setup recovery is limited to the newly owned key.
import {createRequire} from 'node:module';
import {registrationDevTarget as target} from '../functions/registration_guard_profile.js';
import {registrationGuardSecretName} from '../functions/registration_guard_configuration.js';
import {openRegistrationCloud, registrationCloudResponseBody} from './registration_protection_cloud.mjs';
import {createRegistrationGuardAuthReader} from './registration_guard_auth_read.mjs';
import {registrationTransitionDigest} from './registration_guard_transition.mjs';
import {registrationGuardSetupRoute} from './registration_guard_setup.mjs';
import {createRegistrationGuardInstallationPort} from './registration_guard_cloud.mjs';
import {guardEnvironmentReadRoutes, registrationGuardWorkerLogRoute} from './registration_guard_workers.mjs';

const location = `projects/${target.projectId}/locations/${target.region}`;
const functions = `https://cloudfunctions.googleapis.com/v2/${location}/functions`;
const auth = `https://identitytoolkit.googleapis.com/admin/v2/projects/${target.projectId}`;
const app = `https://firebaseappcheck.googleapis.com/v1/projects/${target.number}/services/identitytoolkit.googleapis.com`;
const secret = `https://secretmanager.googleapis.com/v1/projects/${target.projectId}/secrets/${registrationGuardSecretName}`;
const fail = reason => {throw Error('registration-transport-' + reason);};
export function createRegistrationGuardTransport({token, request = fetch, clock = Date.now, apply = false, authorizeWrite, setup = false, authorizeSetup}) {
  if (typeof token !== 'function' || typeof request !== 'function' || typeof apply !== 'boolean' || typeof setup !== 'boolean') fail('capability');
  const learned = new Set();
  const allowed = url => url === functions + '?pageSize=100' || url.startsWith(functions + '/') && /^[A-Za-z][A-Za-z0-9]{0,62}$/.test(url.slice(functions.length + 1)) ||
    [auth + '/config', ...['defaultSupportedIdpConfigs', 'oauthIdpConfigs', 'inboundSamlConfigs'].map(s => auth + '/' + s + '?pageSize=100'),
      `https://identitytoolkit.googleapis.com/v2/projects/${target.projectId}/tenants?pageSize=100`, app, secret,
      `https://iam.googleapis.com/v1/projects/${target.projectId}/serviceAccounts?pageSize=100`, ...guardEnvironmentReadRoutes()].includes(url) ||
    url.startsWith(secret + '/versions/') && /^[1-9][0-9]{0,19}$/.test(url.slice((secret + '/versions/').length)) ||
    url.startsWith(`https://iam.googleapis.com/v1/projects/${target.projectId}/serviceAccounts/`) &&
      new RegExp(`^[a-z][a-z0-9-]{4,28}[a-z0-9]@${target.projectId}\\.iam\\.gserviceaccount\\.com$`).test(decodeURIComponent(url.split('/').at(-1))) || learned.has(url);
  function learn(fn) {
    if (!fn?.name?.startsWith(location + '/functions/')) return;
    const service = fn.serviceConfig?.service;
    if (new RegExp(`^projects/(${target.projectId}|${target.number})/locations/${target.region}/services/[a-z][a-z0-9-]{0,62}$`).test(service ?? '')) {
      learned.add(`https://run.googleapis.com/v2/${service}:getIamPolicy`);learned.add(`https://run.googleapis.com/v2/${service}`);
      learned.add(`https://run.googleapis.com/v2/${service}/revisions?pageSize=100`);
    }
    const source = fn.buildConfig?.sourceProvenance?.resolvedStorageSource ?? fn.buildConfig?.source?.storageSource;
    if (source && new RegExp(`^gcf-v2-sources-${target.number}-${target.region}(?:-[a-z0-9-]+)?$`).test(source.bucket ?? '') &&
        typeof source.object === 'string' && source.object.endsWith('.zip') && /^[1-9][0-9]*$/.test(String(source.generation))) {
      learned.add(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(source.bucket)}/o/${encodeURIComponent(source.object)}?alt=media&generation=${source.generation}`);
    }
  }
  return async (method, url, body) => {
    let parsed;try {parsed = new URL(url);} catch {fail('url');}
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash || parsed.port || parsed.href !== url) fail('url');
    const setupKind = setup && registrationGuardSetupRoute(method, url, body);
    const authWrite = method === 'PATCH' && url === auth + '/config?updateMask=blockingFunctions';
    const write = authWrite || setupKind === 'write';
    if (setupKind) {
      if (setupKind === 'write' || url.endsWith(':access')) {
        if (!apply || typeof authorizeSetup !== 'function') fail('setup-read-only');
        await authorizeSetup({method, url, sensitive: url.endsWith(':access')});
      }
    } else if (authWrite) {
      if (!apply || typeof authorizeWrite !== 'function' || !body || Object.keys(body).join(',') !== 'blockingFunctions') fail('read-only');
      await authorizeWrite();
    } else if (!registrationGuardWorkerLogRoute(method, url, body) && (method !== 'GET' || body !== undefined || !allowed(url))) fail('route');
    let response;
    try {response = await request(url, {method, redirect: 'error', headers: {Authorization: `Bearer ${await token()}`,
      ...(body === undefined ? {} : {'content-type': 'application/json'})}, ...(body === undefined ? {} : {body: JSON.stringify(body)}), signal: AbortSignal.timeout(30000)});}
    catch {fail(write ? 'mutation-unconfirmed' : 'request-failed');}
    const at = Date.parse(response.headers.get('date') ?? '');
    if (!Number.isFinite(at) || Math.abs(clock() - at) > 60000) fail('server-clock');
    const binary = parsed.hostname === 'storage.googleapis.com' && response.status === 200;
    const maximum = binary ? 8 * 1024 * 1024 : 2 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > maximum) fail('size');
    const reader = response.body?.getReader(), parts = [];let size = 0;
    if (!reader) fail('response');
    try {for (;;) {const chunk = await reader.read();if (chunk.done) break;size += chunk.value.byteLength;
      if (size > maximum) {await reader.cancel();fail('size');}parts.push(chunk.value);}} catch {fail('response');}
    const bytes = new Uint8Array(size);let offset = 0;for (const part of parts) {bytes.set(part, offset);offset += part.byteLength;}
    const value = binary ? bytes : registrationCloudResponseBody(new TextDecoder().decode(bytes), response.status);
    if (method === 'GET' && response.status === 200 && parsed.hostname === 'cloudfunctions.googleapis.com') {
      if (Array.isArray(value.functions)) value.functions.forEach(learn);else learn(value);
    }
    // Keep only a bounded delay, never raw headers. This supplies advice to the
    // explicitly read-only waiter; it does not retry any request here.
    const retry = response.headers.get('retry-after');let retryAfterMs = null;
    if (!write && [429, 503].includes(response.status) && typeof retry === 'string') {
      const delay = /^[0-9]{1,5}$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - at;
      if (Number.isSafeInteger(delay) && delay >= 0 && delay <= 86400000) retryAfterMs = delay;
    }
    return {status: response.status, body: value, ...(retryAfterMs === null ? {} : {retryAfterMs})};
  };
}
export async function openRegistrationGuardTransport({root}) {
  // This read-only factory verifies the current CLI operator against existing
  // project ownership. It neither expands IAM nor returns the OAuth identity.
  await openRegistrationCloud({root, apply: false});
  const cli = createRequire(new URL('./package.json', import.meta.url)), login = cli('firebase-tools/lib/auth.js');
  const account = login.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token) fail('cli-login');
  return createRegistrationGuardTransport({token: async () => {
    const value = await login.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform', 'email', 'openid']);
    return value.access_token;
  }});
}
// Reuse the repository's server Firestore constructor with an OAuth2 client.
// Admin getFirestore(app) does not accept a generic getAccessToken credential.
// Refreshes stay in memory and use the same verified CLI principal.
export function createRegistrationGuardDatabase({getToken, clock = Date.now}) {
  if (typeof getToken !== 'function' || typeof clock !== 'function' || process.env.FIRESTORE_EMULATOR_HOST) fail('database-credential');
  const sdk = createRequire(new URL('../functions/package.json', import.meta.url));
  const {Firestore} = sdk('firebase-admin/firestore'), {OAuth2Client} = sdk('google-auth-library');
  const client = new OAuth2Client({eagerRefreshThresholdMillis: 30000});
  client.refreshHandler = async () => {
    const value = await getToken();
    if (typeof value?.access_token !== 'string' || !value.access_token || !Number.isSafeInteger(value.expires_at) || value.expires_at <= clock()) fail('expired-token');
    return {access_token: value.access_token, expiry_date: value.expires_at};
  };
  return new Firestore({projectId: target.projectId, databaseId: '(default)', authClient: client});
}
// Mutating capability is separate from the public read-only factory. Both
// transport and SDK writes are default off and require supplied authorization.
export async function openRegistrationGuardSession({root, apply = false, authorizeWrite, authorizeSetup, authorizeDatabase}) {
  const {cloud, operator} = await openRegistrationCloud({root, apply: false});
  const cli = createRequire(new URL('./package.json', import.meta.url)), sdk = createRequire(new URL('../functions/package.json', import.meta.url));
  const login = cli('firebase-tools/lib/auth.js'), account = login.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token) fail('cli-login');
  const getToken = () => login.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform', 'email', 'openid']);
  const info = await new (sdk('google-auth-library').OAuth2Client)().getTokenInfo((await getToken()).access_token);
  if (!info.email || registrationTransitionDigest(info.email) !== operator) fail('operator-drift');
  const token = async () => (await getToken()).access_token;
  const db = createRegistrationGuardDatabase({getToken});
  return {operatorMember: `user:${info.email}`, verifyOperator: () => cloud.verifyOperator(), inspectPilotAddresses: addresses => cloud.inspectPilotAddresses(addresses), send: createRegistrationGuardTransport({token, apply, authorizeWrite}),
    setupSend: createRegistrationGuardTransport({token, apply, setup: true, authorizeSetup}),
    installation: createRegistrationGuardInstallationPort({db, apply, authorize: authorizeDatabase}),
    async close() {await db.terminate();}};
}
export async function collectRegistrationGuardReadiness(send, clock = Date.now) {
  const read = async url => {const result = await send('GET', url);if (result.status !== 200 || result.body.nextPageToken || result.body.unreachable?.length) fail('inventory-incomplete');return result.body;};
  const [inventory, accounts, authState, check, secretState] = await Promise.all([
    read(functions + '?pageSize=100'), read(`https://iam.googleapis.com/v1/projects/${target.projectId}/serviceAccounts?pageSize=100`),
    createRegistrationGuardAuthReader({send, clock}).inspect(), read(app), send('GET', secret)]);
  if (![200, 404].includes(secretState.status) || check.name !== `projects/${target.number}/services/identitytoolkit.googleapis.com`) fail('inventory-target');
  if (!['OFF', 'UNENFORCED', 'ENFORCED'].includes(check.enforcementMode ?? 'OFF') || secretState.status === 200 &&
      ![target.projectId, target.number].some(id => secretState.body.name === `projects/${id}/secrets/${registrationGuardSecretName}`)) fail('inventory-target');
  const rows = inventory.functions ?? [];
  if (!Array.isArray(rows) || rows.some(row => !row.name.startsWith(location + '/functions/')) || !Array.isArray(accounts.accounts) ||
      accounts.accounts.some(row => ![target.projectId, target.number].includes(row.projectId) || !/^[0-9]{16,24}$/.test(row.uniqueId ?? '') ||
        typeof row.email !== 'string' || !row.email.endsWith('.gserviceaccount.com'))) fail('inventory-target');
  // Persist only hashes of arbitrary environment/source configuration, never
  // unfiltered configuration, provider client secrets, addresses or tokens.
  return {version: 1, projectId: target.projectId, number: target.number, observedAt: clock(), auth: authState,
    appCheckMode: check.enforcementMode ?? 'OFF', guardSecretPresent: secretState.status === 200,
    functions: rows.map(row => ({name: row.name.split('/').at(-1), state: row.state, runtime: row.buildConfig?.runtime,
      entryPoint: row.buildConfig?.entryPoint, serviceAccount: row.serviceConfig?.serviceAccountEmail,
      revision: row.serviceConfig?.revision ?? null, resources: {cpu: row.serviceConfig?.availableCpu, memory: row.serviceConfig?.availableMemory,
        min: row.serviceConfig?.minInstanceCount ?? 0, max: row.serviceConfig?.maxInstanceCount, concurrency: row.serviceConfig?.maxInstanceRequestConcurrency,
        timeout: row.serviceConfig?.timeoutSeconds}, configurationDigest: registrationTransitionDigest(row)})).sort((a, b) => a.name.localeCompare(b.name)),
    runtimeAccounts: accounts.accounts.map(row => ({email: row.email, uniqueId: row.uniqueId, disabled: row.disabled === true})).sort((a, b) => a.email.localeCompare(b.email))};
}
