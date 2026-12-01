// Real Firebase SDK with observed, fixed Auth/App Check HTTPS routes.
import { initializeApp, deleteApp } from 'firebase/app';
import { Agent } from 'node:https';
import { initializeAuth, inMemoryPersistence, signInWithCustomToken } from 'firebase/auth';
import { FetchProvider } from '@firebase/auth/internal';
import { initializeAppCheck, CustomProvider, getToken } from 'firebase/app-check';
import { capacityProjectId } from '../functions/capacity_profile.js';
import { capacityHttpsJson, validateCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { capacityOperatorAccessToken } from './cloud_capacity_management.mjs';
import { capacityViewerId, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const claims = value => {
  try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8')); }
  catch { throw Error('capacity-identity-invalid-token'); }
};
export async function withCapacityCloudIdentity(manifest, authorization, bank, config, run, {
  network = capacityHttpsJson, operatorAccessToken = capacityOperatorAccessToken,
} = {}) {
  validateCapacityLiveAuthorization(authorization, manifest);
  check(bank.manifest.digest === manifest.digest && config.projectId === capacityProjectId && config.appId === manifest.appId &&
    /^[a-zA-Z0-9_-]{20,100}$/.test(config.apiKey ?? '') && /^[a-f0-9-]{36}$/.test(config.debugToken ?? ''), 'capacity-sdk-live-config-required');
  const allowed = new Set(Array.from({ length: 100 }, (_, i) => capacityViewerId(manifest, i)));
  const apps = [], users = new Map(), pending = new Map();
  const agent = new Agent({ keepAlive: true, maxSockets: 100 });
  const signer = `capacity-signer@${capacityProjectId}.iam.gserviceaccount.com`;
  const priorFetch = globalThis.fetch, sdkFetch = FetchProvider.fetch(), sdkHeaders = FetchProvider.headers(), sdkResponse = FetchProvider.response();
  const metrics = { wireRequests: 0, signings: 0, signins: 0, lookups: 0, refreshes: 0, appchecks: 0 };
  async function reserved(endpoint, pathIdentity, send) {
    const id = 'identity/' + bank.state.totals.attempts;
    bank.reserve({ id, endpoint, fingerprint: hash({ endpoint, pathIdentity }), bucket: 'lifecycle', retryable: false });
    let response;
    try { metrics.wireRequests++; response = await send(); }
    catch { bank.settle(id, 'uncertain'); bank.stop('identity-wire-uncertain'); throw Error('capacity-identity-network-failed'); }
    try { bank.settle(id, response.status === 200 ? 'done' : 'rejected', hash({ status: response.status, bytes: response.bytes })); }
    catch (error) { bank.stop('identity-checkpoint-failed'); throw error; }
    check(response.status === 200, 'capacity-identity-rejected'); return response;
  }
  async function customToken(uid) {
    check(allowed.has(uid), 'capacity-signer-user-outside-manifest');
    const issued = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({ iss: signer, sub: signer, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      uid, iat: issued, exp: issued + 3600 });
    const response = await reserved('auth.sign', uid, async () => {
      const token = await operatorAccessToken(); metrics.signings++;
      return network(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${signer}:signJwt`, {
        body: { payload }, agent, headers: { Authorization: 'Bearer ' + token, 'x-goog-user-project': capacityProjectId }, signal: AbortSignal.timeout(15000) });
    });
    check(typeof response.data?.signedJwt === 'string' && claims(response.data.signedJwt).uid === uid, 'capacity-signer-response-mismatch');
    return response.data.signedJwt;
  }
  let appToken = null, appPending = null;
  const exchangeApp = async () => {
    if (appToken && appToken.expireTimeMillis > Date.now() + 30000) return appToken;
    appPending ??= reserved('appcheck.exchange', manifest.appId, () => {
      metrics.appchecks++;
      return network(`https://firebaseappcheck.googleapis.com/v1/projects/${manifest.projectNumber}/apps/${manifest.appId}:exchangeDebugToken?key=${config.apiKey}`, {
        body: { debugToken: config.debugToken }, agent, signal: AbortSignal.timeout(15000) });
    }).then(response => {
      const c = claims(response.data?.token ?? '');
      check(c.sub === manifest.appId && Array.isArray(c.aud) && c.aud.includes('projects/' + manifest.projectNumber) &&
        Number.isSafeInteger(c.exp) && c.exp > Date.now() / 1000, 'capacity-appcheck-response-mismatch');
      return appToken = { token: response.data.token, expireTimeMillis: c.exp * 1000 };
    }).finally(() => { appPending = null; });
    return appPending;
  };
  const sdkNetwork = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const endpoint = url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:signInWithCustomToken' ? 'auth.signin' :
      url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:lookup' ? 'auth.lookup' :
      url.origin === 'https://securetoken.googleapis.com' && url.pathname === '/v1/token' ? 'auth.refresh' : null;
    check(endpoint && url.searchParams.get('key') === config.apiKey && (options.method ?? 'GET') === 'POST' && !url.username && !url.password && !url.port, 'capacity-sdk-route-refused');
    let body;
    if (endpoint === 'auth.refresh') {
      // Refresh tokens stay only inside the SDK; pass its form data verbatim.
      body = String(options.body);
    } else {
      body = JSON.parse(String(options.body));
      const c = claims(endpoint === 'auth.signin' ? body.token : body.idToken);
      check(allowed.has(c.uid ?? c.sub) && (endpoint !== 'auth.lookup' || c.aud === capacityProjectId), 'capacity-sdk-user-mismatch');
    }
    const response = await reserved(endpoint, hash({ endpoint, body }), () => {
      metrics[endpoint === 'auth.signin' ? 'signins' : endpoint === 'auth.lookup' ? 'lookups' : 'refreshes']++;
      return network(url.href, { ...(endpoint === 'auth.refresh'
        ? { rawBody: body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : { body }), agent, signal: AbortSignal.timeout(15000) });
    });
    return new Response(JSON.stringify(response.data), { status: response.status, headers: { 'Content-Type': 'application/json' } });
  };
  globalThis.fetch = sdkNetwork; FetchProvider.initialize(sdkNetwork, sdkHeaders, sdkResponse);
  const identity = { async get(uid, { signal } = {}) {
    check(allowed.has(uid) && !signal?.aborted, 'capacity-identity-binding-required');
    if (pending.has(uid)) return pending.get(uid);
    const loading = (async () => {
      let client = users.get(uid);
      if (!client) {
        const app = initializeApp({ projectId: config.projectId, appId: config.appId, apiKey: config.apiKey }, 'capacity-live-' + manifest.digest.slice(0, 12) + '-' + uid);
        apps.push(app); const auth = initializeAuth(app, { persistence: inMemoryPersistence });
        const appcheck = initializeAppCheck(app, { provider: new CustomProvider({ getToken: exchangeApp }), isTokenAutoRefreshEnabled: false });
        const signed = await signInWithCustomToken(auth, await customToken(uid));
        client = { user: signed.user, appcheck }; users.set(uid, client);
      }
      const [id, app] = await Promise.all([client.user.getIdTokenResult(), getToken(client.appcheck)]);
      check(id.claims.aud === capacityProjectId && id.claims.sub === uid && id.claims.email_verified === true, 'capacity-sdk-live-identity-mismatch');
      return { uid, projectId: capacityProjectId, appId: manifest.appId, idToken: id.token, appCheckToken: app.token,
        expiresAt: Math.min(new Date(id.expirationTime).getTime(), claims(app.token).exp * 1000), serverIssuedSeconds: id.claims.iat };
    })();
    pending.set(uid, loading); try { return await loading; } finally { pending.delete(uid); }
  } };
  try { return await run({ identity, metrics }); }
  finally {
    await Promise.allSettled([...pending.values()]); await Promise.allSettled(apps.map(app => deleteApp(app)));
    agent.destroy();
    FetchProvider.initialize(sdkFetch, sdkHeaders, sdkResponse); globalThis.fetch = priorFetch;
  }
}
