// Real Firebase client SDK, strictly owned local Auth/App Check providers.
// It cannot issue or accept live Firebase tokens; no cloud identity transport in A.
import { createServer, request as httpRequest } from 'node:http';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInWithCustomToken } from 'firebase/auth';
import { FetchProvider } from '@firebase/auth/internal';
import { initializeAppCheck, CustomProvider, getToken } from 'firebase/app-check';
import { validateCapacityManifest, capacityViewerId, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
export async function withCapacitySdkFixture(manifest, bank, run, { fault } = {}) {
  validateCapacityManifest(manifest); check(manifest.mock && bank.manifest.digest === manifest.digest, 'capacity-sdk-owned-fixture-required');
  const allowed = new Set(Array.from({ length: manifest.sessions }, (_, n) => capacityViewerId(manifest, n))), apps = [], users = new Map(), pending = new Map();
  const fixtureId = randomUUID();
  const metrics = { wireRequests: 0, signins: 0, lookups: 0, refreshes: 0, appchecks: 0 };
  const token = uid => encode({ alg: 'none', typ: 'JWT' }) + '.' + encode({ sub: uid, user_id: uid, email: `${uid}@example.invalid`, email_verified: true,
    aud: manifest.projectId, iss: `https://securetoken.google.com/${manifest.projectId}`, auth_time: Math.floor(Date.now() / 1000),
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, firebase: { sign_in_provider: 'custom' } }) + '.local-fixture';
  const server = createServer(async (req, res) => {
    try {
      let raw = ''; for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) < 65536, 'capacity-sdk-payload-too-large'); }
      const path = req.url.split('?')[0]; let result;
      if (path.endsWith('/accounts:signInWithCustomToken')) {
        const uid = JSON.parse(raw).token.replace('fixture-custom/', ''); check(allowed.has(uid), 'capacity-sdk-unknown-user');
        metrics.signins++; result = { idToken: token(uid), refreshToken: 'fixture-refresh/' + uid, expiresIn: '3600', localId: uid, isNewUser: false };
      } else if (path.endsWith('/accounts:lookup')) {
        const claims = JSON.parse(Buffer.from(JSON.parse(raw).idToken.split('.')[1], 'base64url').toString('utf8'));
        check(allowed.has(claims.sub), 'capacity-sdk-unknown-user'); metrics.lookups++;
        result = { users: [{ localId: claims.sub, email: `${claims.sub}@example.invalid`, emailVerified: true,
          createdAt: String(Date.now()), lastLoginAt: String(Date.now()), providerUserInfo: [] }] };
      } else if (path.endsWith('/v1/token')) {
        const uid = new URLSearchParams(raw).get('refresh_token')?.replace('fixture-refresh/', ''); check(allowed.has(uid), 'capacity-sdk-unknown-user');
        metrics.refreshes++; result = { access_token: token(uid), expires_in: '3600', refresh_token: 'fixture-refresh/' + uid, user_id: uid, project_id: manifest.projectNumber, token_type: 'Bearer' };
      } else if (path === '/appcheck.exchange') {
        check(JSON.parse(raw).appId === manifest.appId, 'capacity-sdk-app-mismatch'); metrics.appchecks++;
        result = { token: encode({ alg: 'none' }) + '.' + encode({ sub: manifest.appId, aud: [`projects/${manifest.projectNumber}`],
          iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }) + '.local-app-fixture', expireTimeMillis: Date.now() + 3600000 };
      } else throw Error('capacity-sdk-unknown-route');
      if (fault?.(path) === 'after') { req.socket.destroy(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
    } catch { res.writeHead(400, { 'Content-Type': 'application/json' }).end('{"error":{"message":"INVALID_CUSTOM_TOKEN"}}'); }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const port = server.address().port, origin = `http://127.0.0.1:${port}`, previousFetch = globalThis.fetch;
  // Node Auth installs its own fetch provider at module load. Replacing only
  // globalThis.fetch would leave actual Auth HTTP attempts unobserved.
  const sdkFetch = FetchProvider.fetch(), sdkHeaders = FetchProvider.headers(), sdkResponse = FetchProvider.response();
  const network = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    check(url.origin === origin, 'capacity-sdk-external-target-denied');
    const endpoint = url.pathname.endsWith('/accounts:signInWithCustomToken') ? 'auth.signin' : url.pathname.endsWith('/accounts:lookup') ? 'auth.lookup' : url.pathname.endsWith('/v1/token') ? 'auth.refresh' :
      url.pathname === '/appcheck.exchange' ? 'appcheck.exchange' : null;
    check(endpoint && (options.method ?? 'GET') === 'POST', 'capacity-sdk-unknown-route');
    const raw = String(options.body ?? ''), id = 'sdk/' + bank.state.totals.attempts;
    bank.reserve({ id, endpoint, fingerprint: hash({ endpoint, path: url.pathname, raw }), bucket: 'lifecycle', retryable: false });
    metrics.wireRequests++;
    let result;
    try {
      result = await new Promise((ok, fail) => {
        const request = httpRequest({ host: '127.0.0.1', port, path: url.pathname + url.search, method: 'POST', agent: false,
          headers: { 'Content-Type': options.headers?.['Content-Type'] ?? 'application/json', 'Content-Length': Buffer.byteLength(raw) } }, response => {
          const chunks = []; let size = 0;
          response.on('data', chunk => { size += chunk.length; if (size > 65536) response.destroy(Error('capacity-sdk-response-too-large')); else chunks.push(chunk); });
          response.on('error', fail); response.on('end', () => ok({ status: response.statusCode, raw: Buffer.concat(chunks).toString('utf8') }));
        });
        request.on('error', fail); request.end(raw);
      });
    } catch {
      bank.settle(id, 'uncertain');
      bank.stop('sdk-identity-result-uncertain');
      throw Error('capacity-sdk-network-failed');
    }
    // A durable-checkpoint failure is not another wire attempt. The SDK may
    // retry internally, so stop the shared bank before returning the failure.
    try { bank.settle(id, result.status === 200 ? 'done' : 'rejected', hash({ endpoint, status: result.status })); }
    catch (error) { bank.stop('sdk-checkpoint-failed'); throw error; }
    return new Response(result.raw, { status: result.status, headers: { 'Content-Type': 'application/json' } });
  };
  globalThis.fetch = network; // Scope is explicitly owned and always restored below.
  FetchProvider.initialize(network, sdkHeaders, sdkResponse);
  const identity = { async get(uid, { forceRefresh = false } = {}) {
    check(allowed.has(uid), 'capacity-viewer-outside-manifest');
    if (pending.has(uid)) return pending.get(uid);
    const promise = (async () => {
      let client = users.get(uid);
      if (!client) {
        const app = initializeApp({ projectId: manifest.projectId, appId: manifest.appId, apiKey: 'fixture-api-key' }, 'capacity-' + fixtureId + '-' + uid);
        apps.push(app);
        const auth = initializeAuth(app, { persistence: inMemoryPersistence }); connectAuthEmulator(auth, origin, { disableWarnings: true });
        const appcheck = initializeAppCheck(app, { provider: new CustomProvider({ getToken: async () =>
          (await network(origin + '/appcheck.exchange', { method: 'POST', body: JSON.stringify({ appId: manifest.appId }) })).json() }), isTokenAutoRefreshEnabled: false });
        const signed = await signInWithCustomToken(auth, 'fixture-custom/' + uid);
        client = { user: signed.user, appcheck }; users.set(uid, client);
      }
      const [id, app] = await Promise.all([client.user.getIdTokenResult(forceRefresh), getToken(client.appcheck, forceRefresh)]);
      check(id.claims.aud === manifest.projectId && id.claims.sub === uid && id.claims.email_verified === true, 'capacity-sdk-identity-mismatch');
      return { uid, projectId: manifest.projectId, appId: manifest.appId, expiresAt: new Date(id.expirationTime).getTime(), idToken: id.token, appCheckToken: app.token };
    })();
    pending.set(uid, promise); try { return await promise; } finally { pending.delete(uid); }
  } };
  const verifyIdentity = bearer => {
    check(typeof bearer === 'string' && bearer.endsWith('.local-fixture'), 'capacity-sdk-not-fixture-token');
    const claims = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString('utf8'));
    check(claims.aud === manifest.projectId && allowed.has(claims.sub) && claims.exp > Date.now() / 1000, 'capacity-sdk-identity-mismatch'); return claims.sub;
  };
  const verifyAppCheck = bearer => {
    check(typeof bearer === 'string' && bearer.endsWith('.local-app-fixture'), 'capacity-sdk-not-fixture-app-token');
    const claims = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString('utf8'));
    return claims.sub === manifest.appId && claims.aud.includes('projects/' + manifest.projectNumber) && claims.exp > Date.now() / 1000;
  };
  try { return await run({ identity, verifyIdentity, verifyAppCheck, metrics }); }
  finally {
    await Promise.allSettled([...pending.values()]); await Promise.allSettled(apps.map(app => deleteApp(app)));
    server.closeAllConnections(); await new Promise(ok => server.close(ok));
    FetchProvider.initialize(sdkFetch, sdkHeaders, sdkResponse); globalThis.fetch = previousFetch;
  }
}
