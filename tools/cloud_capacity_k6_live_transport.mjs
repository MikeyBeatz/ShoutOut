// Explicit live100 transport. Socket targets are derived only from its genuine
// owner; the optional test fixture always sends physically to owned loopback.
import { createServer, request } from 'node:http';
import { Agent } from 'node:https';
import { performance } from 'node:perf_hooks';
import { capacityHttpsJson } from './cloud_capacity_live.mjs';
import { capacityOperatorAccessToken } from './cloud_capacity_management.mjs';
import { validateCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const ownedMocks = new WeakSet(), upstreams = new WeakMap();
export const isCapacityK6LiveOwnedMock = value => ownedMocks.has(value);
const check = (ok, code) => { if (!ok) throw Error(code); };
const own = (row, keys) => row && typeof row === 'object' && !Array.isArray(row) &&
  Object.keys(row).sort().join() === [...keys].sort().join();
const claims = value => { try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url')); }
  catch { throw Error('capacity-k6-live-transport-token'); } };

/** Local test dependency; no callback can change its physical socket target. */
export async function createCapacityK6LiveOwnedMock(handler) {
  check(typeof handler === 'function', 'capacity-k6-live-mock-handler');
  let closed = false, calls = 0;
  const active = new Set(), pending = new Set();
  const server = createServer(async (req, res) => {
    const work = (async () => {
      try {
        check(req.method === 'POST' && req.url === '/wire' && req.socket.remoteAddress === '127.0.0.1', 'capacity-k6-live-owned-wire');
        let raw = ''; for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) <= 512 * 1024, 'capacity-k6-live-mock-size'); }
        calls++; const response = await handler(JSON.parse(raw));
        if (response?.disconnect) { req.socket.destroy(); return; }
        res.writeHead(response.status ?? 200, { 'content-type': 'application/json', ...response.headers }).end(JSON.stringify(response.data));
      } catch { if (!res.destroyed && !res.headersSent) res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":{"message":"OWNED_MOCK_REJECTED"}}'); }
    })(); pending.add(work); try { await work; } finally { pending.delete(work); }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const port = server.address().port;
  const mock = Object.freeze({
    async request(target, options) {
      check(!closed && !options.signal?.aborted, 'capacity-k6-live-owned-mock-closed');
      const body = JSON.stringify({ target, method: options.method ?? 'GET', body: options.body, rawBody: options.rawBody, headers: options.headers });
      return new Promise((ok, fail) => {
        const req = request({ host: '127.0.0.1', port, path: '/wire', method: 'POST', signal: options.signal,
          headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, res => {
          let raw = ''; res.on('data', chunk => { raw += chunk; if (Buffer.byteLength(raw) > 512 * 1024) req.destroy(Error('capacity-k6-live-mock-size')); });
          res.on('error', fail); res.on('end', () => {
            try { check(res.statusCode < 300 || res.statusCode >= 400, 'capacity-k6-live-redirect-denied');
              ok({ status: res.statusCode, data: JSON.parse(raw), bytes: Buffer.byteLength(raw), headers: res.headers }); }
            catch { fail(Error('capacity-k6-live-mock-response')); }
          });
        });
        active.add(req); req.on('close', () => active.delete(req)); req.on('error', () => fail(Error('capacity-k6-live-mock-uncertain')));
        req.setTimeout(15000, () => req.destroy(Error('capacity-k6-live-mock-timeout'))); req.end(body);
      });
    },
    summary: () => ({ ownedLoopbackOnly: true, physicalProviderRequests: 0, requests: calls, closed }),
    async close() { if (closed) return; closed = true; for (const req of active) req.destroy(); server.closeAllConnections();
      await Promise.allSettled([...pending]); await new Promise(ok => server.close(ok)); },
  }); ownedMocks.add(mock); return mock;
}

export const isCapacityK6LiveUpstream = value => upstreams.has(value);
export function validateCapacityK6LiveUpstream(upstream, cap, prepaid) {
  const binding = upstreams.get(upstream);
  check(binding && binding.cap === cap && binding.prepaid === prepaid && !binding.closed, 'capacity-k6-live-upstream-owner');
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' }); return upstream;
}

export function createCapacityK6LiveUpstream(cap, prepaid, privateConfig, options = {}) {
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
  check(own(privateConfig, ['projectId', 'appId', 'apiKey', 'debugToken']) && privateConfig.projectId === cap.project &&
    privateConfig.appId === cap.appId && /^[A-Za-z0-9_-]{20,100}$/.test(privateConfig.apiKey) &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(privateConfig.debugToken), 'capacity-k6-live-private-config');
  check(Object.keys(options).every(key => ['ownedMock'].includes(key)) &&
    (options.ownedMock === undefined || ownedMocks.has(options.ownedMock)), 'capacity-k6-live-explicit-owned-mock');
  const config = Object.freeze({ ...privateConfig }), mock = options.ownedMock, agent = new Agent({ keepAlive: true, maxSockets: 100 });
  const binding = { cap, prepaid, closed: false }, controllers = new Set(), refreshOwners = new Map(), rows = [];
  const uidSet = new Set(cap.uids);
  function route(target, { body, rawBody, admission }) {
    const url = new URL(target);
    check(url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash, 'capacity-k6-live-https-scope');
    const signer = `capacity-signer@${cap.project}.iam.gserviceaccount.com`;
    if (url.origin === 'https://iamcredentials.googleapis.com' && url.pathname === `/v1/projects/-/serviceAccounts/${signer}:signJwt` && !url.search) {
      const value = JSON.parse(body?.payload);
      check(own(body, ['payload']) && own(value, ['iss', 'sub', 'aud', 'uid', 'iat', 'exp']) && uidSet.has(value.uid) &&
        value.iss === signer && value.sub === signer && value.aud === 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      'capacity-k6-live-signer-scope'); return { phase: 'identity', endpoint: 'auth.sign', account: null };
    }
    if (url.searchParams.get('key') === config.apiKey && [...url.searchParams.keys()].join() === 'key') {
      if (url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:signInWithCustomToken') {
        check(uidSet.has(claims(body?.token).uid), 'capacity-k6-live-signin-scope'); return { phase: 'identity', endpoint: 'auth.signin', account: null };
      }
      if (url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:lookup') {
        const value = claims(body?.idToken); check(uidSet.has(value.sub) && value.aud === cap.project, 'capacity-k6-live-lookup-scope');
        return { phase: 'identity', endpoint: 'auth.lookup', account: null };
      }
      if (url.origin === 'https://securetoken.googleapis.com' && url.pathname === '/v1/token') {
        const form = new URLSearchParams(rawBody); check(form.get('grant_type') === 'refresh_token' &&
          uidSet.has(refreshOwners.get(form.get('refresh_token'))), 'capacity-k6-live-refresh-scope');
        return { phase: 'identity', endpoint: 'auth.refresh', account: null };
      }
      if (url.origin === 'https://firebaseappcheck.googleapis.com' && url.pathname === `/v1/projects/${cap.projectNumber}/apps/${cap.appId}:exchangeDebugToken`) {
        check(own(body, ['debugToken']) && body.debugToken === config.debugToken, 'capacity-k6-live-appcheck-scope');
        return { phase: 'identity', endpoint: 'appcheck.exchange', account: null };
      }
    }
    check(url.origin === `https://europe-west3-${cap.project}.cloudfunctions.net` && !url.search && own(body, ['data']) &&
      uidSet.has(body.data?.expectedUserId) && own(admission, ['phase', 'slot']), 'capacity-k6-live-callable-scope');
    const account = cap.uids.indexOf(body.data.expectedUserId);
    if (url.pathname === '/getFeedPage') {
      check(['preflight', 'measure'].includes(admission.phase) && Number.isSafeInteger(admission.slot) && admission.slot >= 0 &&
        (admission.phase === 'preflight' ? admission.slot === 0 : admission.slot < cap.profile.sessions[account].slotCount), 'capacity-k6-live-feed-slot');
      check(own(body.data, ['expectedUserId', 'format', 'wireFormat', 'context', 'cold']) && body.data.format === 'delta-v1' &&
        body.data.wireFormat === 'feed-packed-v1' && hash(body.data.context) === hash(cap.profile.fixture.context) &&
        body.data.cold === (admission.phase === 'preflight' || admission.slot === 0), 'capacity-k6-live-fixed-first-page');
      return { phase: admission.phase, endpoint: 'getFeedPage', account };
    }
    check(url.pathname === '/createShout' && admission.phase === 'seed' && [0, 1].includes(admission.slot), 'capacity-k6-live-seed-slot');
    return { phase: 'seed-base', endpoint: 'createShout', account: null };
  }
  const upstream = Object.freeze({ sdkConfig: config, authorizationDigest: cap.digest, mock: Boolean(mock),
    async getOperatorToken() { validateCapacityK6LiveUpstream(upstream, cap, prepaid);
      return mock ? 'owned-live-mock-operator' : capacityOperatorAccessToken(); },
    async request(target, options = {}) {
      validateCapacityK6LiveUpstream(upstream, cap, prepaid); check(!options.signal?.aborted, 'capacity-k6-live-transport-stopped');
      check(Object.keys(options).every(key => ['body', 'rawBody', 'headers', 'signal', 'ticket', 'admission'].includes(key)), 'capacity-k6-live-transport-options');
      const routed = route(target, options), headers = { ...options.headers };
      check(!Object.keys(headers).some(key => key.toLowerCase() === 'x-capacity-run'), 'capacity-k6-live-private-run-header');
      if (routed.endpoint === 'getFeedPage' || routed.endpoint === 'createShout') headers['X-Capacity-Run'] = JSON.stringify({
        protocol: 'live100-v1', runId: cap.runId, manifestDigest: cap.definitionDigest, phase: options.admission.phase, slot: options.admission.slot });
      prepaid.claimTicket(options.ticket, routed); // Irreversible before any socket.
      validateCapacityK6LiveUpstream(upstream, cap, prepaid); check(!options.signal?.aborted, 'capacity-k6-live-transport-stopped');
      const controller = new AbortController(); controllers.add(controller);
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000), ...(options.signal ? [options.signal] : [])]);
      const began = performance.now(), row = { endpoint: routed.endpoint, phase: routed.phase, account: routed.account,
        startedAt: Date.now(), elapsedMs: null, status: null, requestBodyBytes: Buffer.byteLength(options.rawBody ?? JSON.stringify(options.body ?? null)), responseBodyBytes: null };
      rows.push(row);
      try {
        const response = await (mock ? mock.request(target, { ...options, method: 'POST', headers, signal }) : capacityHttpsJson(target,
          { body: options.body, rawBody: options.rawBody, headers, signal, agent }));
        row.status = response.status; row.responseBodyBytes = response.bytes;
        if (routed.endpoint === 'auth.signin' && typeof response.data?.refreshToken === 'string') refreshOwners.set(response.data.refreshToken, response.data.localId);
        if (routed.endpoint === 'auth.refresh' && typeof response.data?.refresh_token === 'string') refreshOwners.set(response.data.refresh_token, response.data.user_id);
        return response;
      } finally { row.elapsedMs = performance.now() - began; controllers.delete(controller); }
    },
    summary: () => ({ source: cap.source, runId: cap.runId, authorizationDigest: cap.digest, ownedMock: Boolean(mock),
      requests: rows.length, physicalProviderRequests: mock ? 0 : rows.length, rows: structuredClone(rows), closed: binding.closed }),
    close() { binding.closed = true; for (const controller of controllers) controller.abort(); agent.destroy(); },
  }); upstreams.set(upstream, binding); return upstream;
}
