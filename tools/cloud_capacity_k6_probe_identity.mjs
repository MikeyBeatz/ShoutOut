// Genuine Firebase client SDK, confined to a branded owned loopback upstream.
// No HTTPS implementation, credentials loader or legacy live authorization.
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, signInWithCustomToken } from 'firebase/auth';
import { FetchProvider } from '@firebase/auth/internal';
import { initializeAppCheck, CustomProvider, getToken } from 'firebase/app-check';
import { isCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { validateCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { isCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';

const genuine = new WeakSet(), bindings = new WeakMap();
let activeScope = null;
const fail = code => { throw Error('capacity-k6-probe-identity-' + code); };
const check = (ok, code) => { if (!ok) fail(code); };
const endpointMetric = { 'auth.sign': 'signings', 'auth.signin': 'signins', 'auth.lookup': 'lookups',
  'auth.refresh': 'refreshes', 'appcheck.exchange': 'appchecks' };
const claims = value => {
  check(typeof value === 'string' && value.length < 65536 && value.split('.').length === 3, 'invalid-token');
  let decoded;
  try { decoded = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8')); }
  catch { fail('invalid-token'); }
  check(decoded && typeof decoded === 'object' && !Array.isArray(decoded), 'invalid-token');
  return decoded;
};
const validTimes = row => Number.isSafeInteger(row.iat) && Number.isSafeInteger(row.exp) &&
  row.iat <= Math.floor(Date.now() / 1000) + 5 && row.exp * 1000 > Date.now() + 1000 && row.exp > row.iat;
export const isCapacityK6ProbeIdentity = identity => genuine.has(identity);
export function validateCapacityK6ProbeIdentity(identity, contract, prepaid, upstream) {
  const binding = bindings.get(identity);
  check(genuine.has(identity) && binding?.contract === contract && binding.prepaid === prepaid && binding.upstream === upstream,
    'owner-binding-required');
  validateCapacityK6ProbeContract(contract, prepaid);
  check(isCapacityK6ProbeUpstream(upstream) && upstream.contractDigest === contract.digest, 'owned-upstream-required');
  binding.active(); return identity;
}

/** Scope owns the SDK's process-global fetch hook and always restores it.
 * Identity/App Check values exist only in SDK/RAM and the owned upstream.
 */
export async function withCapacityK6ProbeIdentity(contract, prepaid, upstream, run) {
  check(isCapacityPrepaid(prepaid), 'funding-required');
  validateCapacityK6ProbeContract(contract, prepaid);
  check(isCapacityK6ProbeUpstream(upstream) && upstream.contractDigest === contract.digest, 'owned-upstream-required');
  check(typeof run === 'function', 'callback-required');
  check(upstream.mockConfig?.apiKey === 'local_mock_capacity_key_0123456789' &&
    upstream.mockConfig?.debugToken === '00000000-0000-4000-8000-000000000001' &&
    upstream.operatorToken === 'owned-mock-operator', 'mock-config-required');
  check(activeScope === null, 'scope-already-active');
  const owner = {}; activeScope = owner;
  const allowed = new Set(contract.uids), project = contract.project, appId = contract.appId;
  const projectNumber = contract.identityManifest.projectNumber;
  const signer = `capacity-signer@${project}.iam.gserviceaccount.com`;
  const config = upstream.mockConfig;
  const apps = [], users = new Map(), pending = new Map(), wirePending = new Set(), refreshOwners = new Map();
  const stopController = new AbortController();
  const metrics = { wireRequests: 0, signings: 0, signins: 0, lookups: 0, refreshes: 0, appchecks: 0 };
  let closed = false, failed = false, appToken = null, appPending = null;
  const previousFetch = globalThis.fetch;
  const previousSdk = [FetchProvider.fetch(), FetchProvider.headers(), FetchProvider.response()];
  function halt(reason) {
    if (failed || closed) return;
    failed = true; stopController.abort();
    try { prepaid.stop(reason); } catch { /* No unobserved follow-up or refund is permitted. */ }
  }
  function active(signal) {
    check(!closed && !failed && !signal?.aborted && !stopController.signal.aborted, 'stopped');
    try { validateCapacityK6ProbeContract(contract, prepaid); } catch { fail('funding-stopped'); }
  }
  function validateIdToken(token, expectedUid) {
    const row = claims(token);
    check(allowed.has(row.sub) && (!expectedUid || row.sub === expectedUid) &&
      row.user_id === row.sub && row.aud === project && row.iss === 'https://securetoken.google.com/' + project &&
      row.email_verified === true && row.email === row.sub + '@example.invalid' && validTimes(row), 'claims-mismatch');
    return row;
  }
  async function wire(endpoint, target, options, validate, signal) {
    active(signal);
    const ticket = prepaid.take({ phase: 'identity', endpoint, account: null });
    let response, sent = false, settlementAttempted = false, outcome = 'uncertain';
    try {
      // Recheck after the irreversible ticket and immediately before wire.
      active(signal);
      const requestSignal = AbortSignal.any([stopController.signal, AbortSignal.timeout(15000), ...(signal ? [signal] : [])]);
      sent = true; metrics.wireRequests++; metrics[endpointMetric[endpoint]]++;
      const promise = upstream.request(target, { ...options, signal: requestSignal });
      wirePending.add(promise);
      try { response = await promise; } finally { wirePending.delete(promise); }
      check(response?.status === 200 && !response.data?.error && Number.isSafeInteger(response.bytes) && response.bytes >= 0,
        'wire-rejected');
      outcome = 'rejected';
      if (validate) validate(response.data);
      settlementAttempted = true; prepaid.settle(ticket, 'done');
      return response;
    } catch (error) {
      if (!sent || response) outcome = 'rejected';
      if (!settlementAttempted) try { prepaid.settle(ticket, outcome); } catch { /* Funding failure also forbids another send. */ }
      halt('probe-identity-failed');
      if (error?.message?.startsWith('capacity-k6-probe-identity-')) throw error;
      fail(sent && !response ? 'wire-uncertain' : 'wire-failed');
    }
  }
  async function customToken(uid, signal) {
    const issued = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({ iss: signer, sub: signer,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      uid, iat: issued, exp: issued + 3600 });
    const response = await wire('auth.sign',
      `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${signer}:signJwt`,
      { body: { payload }, headers: { Authorization: 'Bearer ' + upstream.operatorToken, 'x-goog-user-project': project } },
      value => {
        const row = claims(value?.signedJwt);
        check(row.uid === uid && row.iss === signer && row.sub === signer &&
          row.aud === 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit' &&
          row.iat === issued && row.exp === issued + 3600, 'signer-mismatch');
      }, signal);
    return response.data.signedJwt;
  }
  const exchangeApp = async () => {
    active();
    if (appToken && appToken.expireTimeMillis > Date.now() + 30000) return appToken;
    appPending ??= wire('appcheck.exchange',
      `https://firebaseappcheck.googleapis.com/v1/projects/${projectNumber}/apps/${appId}:exchangeDebugToken?key=${config.apiKey}`,
      { body: { debugToken: config.debugToken } }, value => {
        const row = claims(value?.token);
        check(row.sub === appId && Array.isArray(row.aud) && row.aud.includes('projects/' + projectNumber) && validTimes(row),
          'appcheck-mismatch');
      }).then(response => {
      const row = claims(response.data.token);
      return appToken = { token: response.data.token, expireTimeMillis: row.exp * 1000 };
    }).finally(() => { appPending = null; });
    return appPending;
  };
  async function sdkNetwork(input, options = {}) {
    try {
      active();
      const target = new URL(typeof input === 'string' ? input : input.url);
      const endpoint = target.origin === 'https://identitytoolkit.googleapis.com' && target.pathname === '/v1/accounts:signInWithCustomToken' ? 'auth.signin' :
        target.origin === 'https://identitytoolkit.googleapis.com' && target.pathname === '/v1/accounts:lookup' ? 'auth.lookup' :
        target.origin === 'https://securetoken.googleapis.com' && target.pathname === '/v1/token' ? 'auth.refresh' : null;
      check(endpoint && (options.method ?? 'GET') === 'POST' && !target.username && !target.password && !target.port && !target.hash &&
        [...target.searchParams.keys()].length === 1 && target.searchParams.get('key') === config.apiKey, 'route-refused');
      let body, uid;
      if (endpoint === 'auth.refresh') {
        body = String(options.body);
        const form = new URLSearchParams(body);
        check(form.get('grant_type') === 'refresh_token' && typeof form.get('refresh_token') === 'string' && form.get('refresh_token'), 'refresh-request');
        uid = refreshOwners.get(form.get('refresh_token')); check(allowed.has(uid), 'refresh-owner-mismatch');
      } else {
        body = JSON.parse(String(options.body));
        uid = endpoint === 'auth.signin' ? claims(body.token).uid : validateIdToken(body.idToken).sub;
        check(allowed.has(uid), 'uid-mismatch');
      }
      const response = await wire(endpoint, target.href,
        endpoint === 'auth.refresh' ? { rawBody: body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : { body },
        value => {
          if (endpoint === 'auth.lookup') {
            check(Array.isArray(value?.users) && value.users.length === 1 && value.users[0].localId === uid &&
              value.users[0].emailVerified === true && value.users[0].email === uid + '@example.invalid' && value.users[0].disabled !== true,
            'lookup-mismatch');
          } else {
            const row = validateIdToken(endpoint === 'auth.refresh' ? value?.access_token : value?.idToken, uid);
            const refreshToken = endpoint === 'auth.refresh' ? value?.refresh_token : value?.refreshToken;
            check((endpoint === 'auth.refresh' ? value?.user_id : value?.localId) === row.sub &&
              typeof refreshToken === 'string' && refreshToken.length > 0 &&
              (!refreshOwners.has(refreshToken) || refreshOwners.get(refreshToken) === row.sub), 'auth-response-mismatch');
            refreshOwners.set(refreshToken, row.sub);
          }
        }, options.signal);
      return new Response(JSON.stringify(response.data), { status: response.status, headers: { 'Content-Type': 'application/json' } });
    } catch (error) {
      halt('probe-identity-failed');
      if (error?.message?.startsWith('capacity-k6-probe-identity-')) throw error;
      fail('sdk-route-failed');
    }
  }
  const identity = Object.freeze({ async get(uid, { signal, forceRefresh = false } = {}) {
    let abort;
    try {
      active(signal);
      check(allowed.has(uid) && typeof forceRefresh === 'boolean', 'binding-required');
      abort = () => halt('probe-identity-aborted'); signal?.addEventListener('abort', abort, { once: true });
      if (pending.has(uid)) { const value = await pending.get(uid); active(signal); return value; }
      const loading = (async () => {
        let client = users.get(uid);
        if (!client) {
          const app = initializeApp({ projectId: project, appId, apiKey: config.apiKey },
            'capacity-k6-probe-' + contract.digest.slice(0, 12) + '-' + apps.length);
          apps.push(app);
          const auth = initializeAuth(app, { persistence: inMemoryPersistence });
          const appcheck = initializeAppCheck(app, { provider: new CustomProvider({ getToken: exchangeApp }), isTokenAutoRefreshEnabled: false });
          const signed = await signInWithCustomToken(auth, await customToken(uid, signal));
          client = { user: signed.user, appcheck }; users.set(uid, client);
        }
        const [id, app] = await Promise.all([client.user.getIdTokenResult(forceRefresh), getToken(client.appcheck, forceRefresh)]);
        active(signal); const row = validateIdToken(id.token, uid), appClaims = claims(app.token);
        check(appClaims.sub === appId && Array.isArray(appClaims.aud) && appClaims.aud.includes('projects/' + projectNumber) && validTimes(appClaims), 'appcheck-mismatch');
        return { uid, projectId: project, appId, idToken: id.token, appCheckToken: app.token,
          expiresAt: Math.min(row.exp, appClaims.exp) * 1000, serverIssuedSeconds: row.iat };
      })();
      pending.set(uid, loading);
      try { return await loading; } finally { pending.delete(uid); }
    } catch (error) {
      halt('probe-identity-failed');
      if (error?.message?.startsWith('capacity-k6-probe-identity-')) throw error;
      fail('sdk-failed');
    } finally { signal?.removeEventListener('abort', abort); }
  } });
  globalThis.fetch = sdkNetwork; FetchProvider.initialize(sdkNetwork, previousSdk[1], previousSdk[2]);
  genuine.add(identity); bindings.set(identity, { contract, prepaid, upstream, active });
  try { return await run({ identity, metrics }); }
  catch (error) { halt('probe-identity-run-failed'); throw error; }
  finally {
    closed = true; genuine.delete(identity); bindings.delete(identity); stopController.abort();
    try {
      await Promise.allSettled([...pending.values(), ...wirePending]);
      await Promise.allSettled(apps.map(app => deleteApp(app)));
    } finally {
      FetchProvider.initialize(...previousSdk); globalThis.fetch = previousFetch;
      if (activeScope === owner) activeScope = null;
    }
  }
}
