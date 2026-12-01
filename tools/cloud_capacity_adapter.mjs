import { createServer, request as httpRequest, Agent } from 'node:http';
import { capacityEndpoints, capacityReleasePhase } from '../functions/capacity_profile.js';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { validateCapacityManifest, capacityViewerId, requireCapacity as check } from './cloud_capacity_core.mjs';

const fixtures = new WeakMap();
export function cloudCapacityEndpoint(manifest, endpoint) {
  validateCapacityManifest(manifest); check(capacityEndpoints.includes(endpoint), 'capacity-endpoint-not-allowlisted');
  return `https://europe-west3-${manifest.projectId}.cloudfunctions.net/${endpoint}`;
}
function safeCode(error) {
  const code = error?.message;
  return typeof code === 'string' && /^capacity-[a-z-]+$/.test(code) ? code : 'capacity-request-failed';
}
export function createCapacityAdapter(manifest, { source, bank, fixture, identity } = {}) {
  manifest = structuredClone(validateCapacityManifest(manifest, source));
  const target = fixtures.get(fixture);
  if (!target) {
    check(capacityReleasePhase !== 'off' && manifest.liveAuthorized === true, 'capacity-live-transport-disabled');
    throw Error('capacity-live-transport-not-installed');
  }
  check(manifest.mock && target.digest === manifest.digest && bank.manifest.digest === manifest.digest, 'capacity-owned-target-required');
  const active = new Set(); let closed = false;
  return {
    async invoke({ id, endpoint, data, viewer, retryable = true, bucket = 'measure' }, signal) {
      check(!closed && fixtures.has(fixture), 'capacity-adapter-closed');
      check(capacityEndpoints.includes(endpoint), 'capacity-endpoint-not-allowlisted');
      const onStop = () => {
        closed = true;
        try { bank.stop('manual-stop'); } catch { /* The in-memory stop still forbids another reservation. */ }
        for (const controller of active) controller.abort();
      };
      signal?.addEventListener('abort', onStop); if (signal?.aborted) onStop();
      try {
      const fingerprint = hash({ viewer, endpoint, data });
      for (;;) {
        check(!signal?.aborted, 'capacity-request-stopped');
        // Token acquisition itself uses the same bank, through an observed identity provider.
        const tokens = await identity.get(viewer, { signal });
        check(!signal?.aborted && !closed && fixtures.has(fixture), 'capacity-request-stopped');
        check(tokens.uid === viewer && tokens.projectId === manifest.projectId && tokens.appId === manifest.appId &&
          typeof tokens.idToken === 'string' && typeof tokens.appCheckToken === 'string' &&
          tokens.expiresAt > Date.now() + 1000, 'capacity-identity-mismatch');
        const reservation = bank.reserve({ id, endpoint, fingerprint, retryable, bucket });
        if (reservation.done) return { replayed: true, resultHash: reservation.resultHash };
        const controller = new AbortController(); active.add(controller); target.active.add(controller);
        const abort = () => controller.abort(); signal?.addEventListener('abort', abort);
        if (signal?.aborted) controller.abort();
        const timeout = setTimeout(abort, 15000);
        let response, rejected = false;
        try {
          response = await ownedRequest(target, endpoint, { data }, {
            Authorization: 'Bearer ' + tokens.idToken, 'X-Firebase-AppCheck': tokens.appCheckToken,
          }, controller.signal);
          check(response.headers['x-capacity-source'] === source && response.headers['x-capacity-project'] === manifest.projectId &&
            response.headers['x-capacity-app'] === manifest.appId, 'capacity-target-proof-mismatch');
          if (response.status !== 200 || response.data?.error) { rejected = true; throw Error('capacity-callable-rejected'); }
          check(response.data && Object.hasOwn(response.data, 'result'), 'capacity-invalid-callable-response');
        } catch (error) {
          controller.abort();
          bank.settle(id, rejected ? 'rejected' : 'uncertain');
          if (safeCode(error) === 'capacity-target-proof-mismatch') { bank.stop('target-proof-mismatch'); throw error; }
          if (signal?.aborted || closed || !fixtures.has(fixture)) { bank.stop('manual-or-target-stop'); throw Error('capacity-request-stopped'); }
          if (rejected || !retryable) throw Error(rejected ? 'capacity-callable-rejected' : 'capacity-unsafe-replay');
          continue;
        } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); active.delete(controller); target.active.delete(controller); }
        // Persistence failures must not be reclassified as a network retry.
        bank.settle(id, 'done', hash(response.data.result));
        return { result: response.data.result, responseBytes: response.bytes };
      }
      } finally { signal?.removeEventListener('abort', onStop); }
    },
    close() { closed = true; for (const controller of active) controller.abort(); },
    metrics: () => ({ ...target.metrics }),
  };
}

function ownedRequest(target, endpoint, body, headers = {}, signal) {
  return new Promise((ok, fail) => {
    const raw = JSON.stringify(body);
    const request = httpRequest({ host: '127.0.0.1', port: target.port, path: '/' + endpoint, method: 'POST',
      agent: target.agent, signal, headers: { ...headers, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400) { response.destroy(); fail(Error('capacity-redirect-denied')); return; }
      let bytes = 0; const chunks = [];
      response.on('data', chunk => { bytes += chunk.length; if (bytes > 4 * 1024 * 1024) response.destroy(Error('capacity-response-too-large')); else chunks.push(chunk); });
      response.on('error', fail);
      response.on('end', () => { try { ok({ status: response.statusCode, data: JSON.parse(Buffer.concat(chunks).toString('utf8')), bytes, headers: response.headers }); } catch { fail(Error('capacity-invalid-callable-response')); } });
    });
    request.on('error', fail); request.end(raw);
  });
}

/** Local owned HTTP implementation of the callable wire contract. Not an Auth attestation. */
export async function startCapacityCallableFixture(manifest, { handler, fault, delayMs = 0, verifyIdentity, verifyAppCheck } = {}) {
  manifest = structuredClone(validateCapacityManifest(manifest)); check(manifest.mock, 'capacity-mock-manifest-required');
  const state = { digest: manifest.digest, active: new Set(), agent: new Agent({ keepAlive: true, maxSockets: 100 }),
    metrics: { requests: 0, requestBytes: 0, responseBytes: 0 }, attempts: new Map() };
  const allowedUsers = new Set(Array.from({ length: manifest.sessions }, (_, n) => capacityViewerId(manifest, n)));
  let open = true;
  const server = createServer(async (req, res) => {
    try {
      const endpoint = req.url.slice(1);
      check(req.method === 'POST' && capacityEndpoints.includes(endpoint), 'capacity-invalid-route');
      let raw = ''; for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) <= 1024 * 1024, 'capacity-request-too-large'); }
      state.metrics.requests++; state.metrics.requestBytes += Buffer.byteLength(raw);
      const uid = verifyIdentity ? verifyIdentity(req.headers.authorization?.replace(/^Bearer /, '')) : req.headers.authorization?.replace('Bearer fixture-id/', '');
      check(allowedUsers.has(uid) && (verifyAppCheck ? verifyAppCheck(req.headers['x-firebase-appcheck']) === true :
        req.headers['x-firebase-appcheck'] === 'fixture-app/' + manifest.appId), 'capacity-fixture-identity-required');
      const data = JSON.parse(raw).data, key = hash({ endpoint, data, uid });
      const attempt = (state.attempts.get(key) ?? 0) + 1; state.attempts.set(key, attempt);
      if (delayMs) await new Promise(ok => setTimeout(ok, delayMs));
      if (!open) { req.socket.destroy(); return; }
      const failure = fault?.(endpoint, data, attempt);
      if (failure === 'before') { req.socket.destroy(); return; }
      const value = await handler(endpoint, data, uid);
      if (failure === 'after') { req.socket.destroy(); return; }
      if (failure === 'redirect') { res.writeHead(302, { Location: 'https://example.invalid' }).end(); return; }
      const reply = JSON.stringify({ result: value }); state.metrics.responseBytes += Buffer.byteLength(reply);
      res.writeHead(200, { 'Content-Type': 'application/json', 'x-capacity-source': failure === 'source' ? 'wrong' : manifest.source,
        'x-capacity-project': manifest.projectId, 'x-capacity-app': manifest.appId }).end(reply);
    } catch (error) {
      if (!res.headersSent) res.writeHead(400, { 'Content-Type': 'application/json', 'x-capacity-source': manifest.source,
        'x-capacity-project': manifest.projectId, 'x-capacity-app': manifest.appId });
      res.end(JSON.stringify({ error: { status: 'FAILED_PRECONDITION', message: safeCode(error) } }));
    }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  state.port = server.address().port;
  const capability = Object.freeze({}); fixtures.set(capability, state);
  return { capability, metrics: () => ({ ...state.metrics }),
    close: async () => { open = false; fixtures.delete(capability); for (const c of state.active) c.abort(); state.agent.destroy(); server.closeAllConnections(); await new Promise(ok => server.close(ok)); } };
}

/** Identity contract: only this fixture supplies the mock bearer. Each exchange is reserved. */
export function createFixtureIdentityProvider(manifest, bank, { clock = () => Date.now(), resolveUser, tokenLifetimeMs = 60000 } = {}) {
  validateCapacityManifest(manifest); check(manifest.mock, 'capacity-mock-identity-only');
  const users = new Map(), pending = new Map(); let app = null;
  const allowedUsers = new Set(Array.from({ length: manifest.sessions }, (_, n) => capacityViewerId(manifest, n)));
  async function exchange(endpoint, viewer, run) {
    const id = 'identity/' + bank.state.totals.attempts, fingerprint = hash({ endpoint, viewer, id });
    bank.reserve({ id, endpoint, fingerprint, bucket: 'lifecycle' });
    try { const result = await run(); bank.settle(id, 'done', hash({ viewer, endpoint })); return result; }
    catch { bank.settle(id, 'uncertain'); throw Error('capacity-identity-exchange-failed'); }
  }
  let appPending;
  return { async get(viewer, { signal } = {}) {
    check(allowedUsers.has(viewer), 'capacity-viewer-outside-manifest');
    check(!signal?.aborted, 'capacity-request-stopped');
    if (pending.has(viewer)) return pending.get(viewer);
    const load = (async () => {
      let cached = users.get(viewer);
      if (!cached || cached.expiresAt <= clock() + 30000) {
        const user = await exchange(cached ? 'auth.refresh' : 'auth.signin', viewer, () => resolveUser(viewer, Boolean(cached)));
        check(user.uid === viewer && user.emailVerified === true && user.projectId === manifest.projectId, 'capacity-identity-mismatch');
        cached = { ...user, expiresAt: clock() + tokenLifetimeMs }; users.set(viewer, cached);
      }
      if (!app || app.expiresAt <= clock() + 30000) {
        appPending ??= exchange('appcheck.exchange', 'app', async () => ({ appId: manifest.appId, expiresAt: clock() + tokenLifetimeMs }))
          .then(value => { app = value; return value; }).finally(() => { appPending = null; });
        await appPending;
      }
      return { uid: viewer, projectId: manifest.projectId, appId: app.appId, expiresAt: Math.min(cached.expiresAt, app.expiresAt),
        idToken: 'fixture-id/' + viewer, appCheckToken: 'fixture-app/' + app.appId };
    })();
    pending.set(viewer, load); try { return await load; } finally { pending.delete(viewer); }
  } };
}
