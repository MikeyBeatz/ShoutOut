// Owned loopback protocol fixture. Logical Google URLs never become sockets.
import { createServer, request } from 'node:http';
import { performance } from 'node:perf_hooks';
import { packFeedReply } from '../functions/feed_wire.js';
import { validateCreateShout } from '../functions/create_shout.js';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { capacityFixturePoint } from './cloud_capacity_workflow.mjs';
import { validateCapacityK6ProbeContract, isCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { isCapacityPrepaid } from './cloud_capacity_prepaid.mjs';

const owned = new WeakSet();
export const isCapacityK6ProbeUpstream = value => owned.has(value);
const check = (ok, code) => { if (!ok) throw Error(code); };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = value => encode({ alg: 'none' }) + '.' + encode(value) + '.owned-mock';
const claims = value => { try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url')); }
  catch { throw Error('capacity-probe-mock-token'); } };
const same = (a, b) => hash(a) === hash(b);
const point = capacityFixturePoint;
const config = Object.freeze({ apiKey: 'local_mock_capacity_key_0123456789', debugToken: '00000000-0000-4000-8000-000000000001' });
const routes = new Set(['sign', 'signin', 'lookup', 'refresh', 'appcheck', 'seed', 'feed']);
const kinds = new Set(['disconnect', 'redirect', 'wrong-project', 'wrong-uid', 'wrong-app', 'wrong-source',
  'expired-token', 'missing-work', 'preparing', 'bad-body', 'delay']);

export async function createCapacityK6ProbeUpstream(contract, { fault = null, delayMs = 0 } = {}) {
  check(isCapacityK6ProbeContract(contract), 'capacity-probe-genuine-contract'); validateCapacityK6ProbeContract(contract);
  check(Number.isSafeInteger(delayMs) && delayMs >= 0 && delayMs <= 15000, 'capacity-probe-mock-delay');
  check(fault === null || fault && routes.has(fault.route) && kinds.has(fault.kind) && fault.once === true &&
    Object.keys(fault).every(key => ['route', 'kind', 'once', 'delayMs'].includes(key)) &&
    (fault.delayMs === undefined || Number.isSafeInteger(fault.delayMs) && fault.delayMs >= 0 && fault.delayMs <= 15000),
  'capacity-probe-mock-fault');
  const ids = new Set(contract.uids), accounts = new Set(), sources = new Map(), pending = new Set();
  const wire = [], active = new Set(); let closed = false, faultUsed = false, prepared = false, cleanupCalls = 0, ownerPrepaid;
  const idToken = (uid, ttl = 3600, faultKind) => jwt({ sub: faultKind === 'wrong-uid' ? contract.uids[(contract.uids.indexOf(uid) + 1) % 100] : uid,
    user_id: uid, aud: faultKind === 'wrong-project' ? 'shoutout-dev-46c81' : contract.project,
    iss: 'https://securetoken.google.com/' + contract.project, email: uid + '@example.invalid', email_verified: true,
    auth_time: Math.floor(Date.now() / 1000), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + ttl,
    firebase: { sign_in_provider: 'custom' } });
  const identify = target => {
    const url = new URL(target);
    check(!url.username && !url.password && !url.port && !url.hash && url.protocol === 'https:', 'capacity-probe-mock-url');
    if (url.hostname === 'iamcredentials.googleapis.com' && url.pathname ===
      `/v1/projects/-/serviceAccounts/capacity-signer@${contract.project}.iam.gserviceaccount.com:signJwt` && !url.search) return 'sign';
    if (url.searchParams.get('key') === config.apiKey && [...url.searchParams.keys()].join() === 'key') {
      if (url.hostname === 'identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:signInWithCustomToken') return 'signin';
      if (url.hostname === 'identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:lookup') return 'lookup';
      if (url.hostname === 'securetoken.googleapis.com' && url.pathname === '/v1/token') return 'refresh';
      if (url.hostname === 'firebaseappcheck.googleapis.com' && url.pathname ===
        `/v1/projects/${contract.identityManifest.projectNumber}/apps/${contract.appId}:exchangeDebugToken`) return 'appcheck';
    }
    if (url.hostname === `europe-west3-${contract.project}.cloudfunctions.net` && !url.search) {
      if (url.pathname === '/getFeedPage') return 'feed'; if (url.pathname === '/createShout') return 'seed';
    }
    throw Error('capacity-probe-mock-route');
  };
  const server = createServer(async (req, res) => {
    const work = (async () => {
      let sample;
      try {
        check(req.method === 'POST' && req.url === '/wire' && req.socket.remoteAddress === '127.0.0.1', 'capacity-probe-owned-wire');
        let raw = ''; for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) < 512 * 1024, 'capacity-probe-wire-size'); }
        const input = JSON.parse(raw), route = identify(input.target), body = input.body, headers = input.headers;
        sample = { route, startedAt: Date.now(), durationMs: null, requestBodyBytes: Buffer.byteLength(JSON.stringify(body ?? input.rawBody ?? null)),
          responseBodyBytes: 0, status: null }; wire.push(sample);
        const selected = fault && !faultUsed && fault.route === route ? fault : null; if (selected) faultUsed = true;
        const delay = selected?.kind === 'delay' ? selected.delayMs ?? 100 : delayMs;
        if (delay) await new Promise(ok => setTimeout(ok, delay));
        if (selected?.kind === 'disconnect') { req.socket.destroy(); return; }
        if (selected?.kind === 'redirect') { res.writeHead(302, { Location: 'https://example.invalid/' }).end(); sample.status = 302; return; }
        check(prepared, 'capacity-probe-mock-not-prepared');
        let data, uid;
        if (route === 'sign') {
          check(headers.Authorization === 'Bearer owned-mock-operator' && headers['x-goog-user-project'] === contract.project,
            'capacity-probe-mock-operator');
          const c = JSON.parse(body.payload); uid = c.uid;
          check(ids.has(uid) && accounts.has(uid) && c.iss === `capacity-signer@${contract.project}.iam.gserviceaccount.com` &&
            c.sub === c.iss && c.aud === 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
          'capacity-probe-mock-signing'); data = { signedJwt: jwt(c) };
        } else if (route === 'signin') {
          uid = claims(body.token).uid; check(accounts.has(uid), 'capacity-probe-mock-user');
          data = { idToken: idToken(uid, selected?.kind === 'expired-token' ? -60 : 3600, selected?.kind), refreshToken: 'owned-refresh-' + uid,
            expiresIn: selected?.kind === 'expired-token' ? '-60' : '3600', localId: uid, isNewUser: false };
        } else if (route === 'lookup') {
          uid = claims(body.idToken).sub; check(accounts.has(uid), 'capacity-probe-mock-user');
          data = { users: [{ localId: uid, email: uid + '@example.invalid', emailVerified: true,
            createdAt: String(Date.now()), lastLoginAt: String(Date.now()), providerUserInfo: [] }] };
        } else if (route === 'refresh') {
          const form = new URLSearchParams(input.rawBody); uid = form.get('refresh_token')?.replace(/^owned-refresh-/, '');
          check(form.get('grant_type') === 'refresh_token' && accounts.has(uid), 'capacity-probe-mock-refresh');
          data = { access_token: idToken(uid, selected?.kind === 'expired-token' ? -60 : 3600, selected?.kind),
            id_token: idToken(uid), refresh_token: 'owned-refresh-' + uid,
            expires_in: '3600', user_id: uid, project_id: contract.project };
        } else if (route === 'appcheck') {
          check(body.debugToken === config.debugToken, 'capacity-probe-mock-appcheck');
          data = { token: jwt({ sub: selected?.kind === 'wrong-app' ? 'invalid-app' : contract.appId,
            aud: ['projects/' + contract.identityManifest.projectNumber], iat: Math.floor(Date.now() / 1000),
            exp: Math.floor(Date.now() / 1000) + (selected?.kind === 'expired-token' ? -60 : 3600) }), ttl: '3600s' };
        } else {
          const c = claims((headers.Authorization ?? '').replace(/^Bearer /, '')), a = claims(headers['X-Firebase-AppCheck']); uid = c.sub;
          check(accounts.has(uid) && c.aud === contract.project && c.exp > Date.now() / 1000 && a.sub === contract.appId &&
            a.exp > Date.now() / 1000 && body.data?.expectedUserId === uid && Object.keys(body).join() === 'data', 'capacity-probe-mock-auth');
          if (route === 'seed') {
            const value = body.data; validateCreateShout(value);
            const index = Number(value.title.replace('Synthetic capacity ', ''));
            check(Number.isInteger(index) && index >= 0 && index < 200 && uid === contract.uids[index % 100] &&
              value.title === 'Synthetic capacity ' + index && !sources.has(contract.fixtureIds[index]), 'capacity-probe-mock-seed');
            sources.set(contract.fixtureIds[index], { uid, value }); data = { result: { shoutId: contract.fixtureIds[index] } };
          } else {
            check(sources.size === 200 && same(Object.keys(body.data).sort(), ['cold', 'context', 'expectedUserId', 'format', 'wireFormat']) &&
              body.data.format === 'delta-v1' && body.data.wireFormat === 'feed-packed-v1' && typeof body.data.cold === 'boolean' &&
              same(body.data.context, { point, radiusKm: 50, order: 'nearest', category: null, readPolicy: 'confirmed-v1' }),
            'capacity-probe-mock-first-page');
            const rows = contract.fixtureIds.slice(0, 50).map((id, index) => {
              const bodyVersion = hash(sources.get(id).value), selectionVersion = hash({ id, index });
              return { id, bodyVersion, selectionVersion, frozenContentHash: hash({ id }), read: false, distanceKm: index / 100,
                state: { bodyVersion, selectionVersion, expiresAt: sources.get(id).value.createdAt ?? Date.now() + 86400000,
                  likeCount: 0, dislikeCount: 0, savesCount: 0, commentsCount: 0 } };
            });
            const page = { project: selected?.kind === 'wrong-project' ? 'shoutout-dev-46c81' : contract.project,
              uid: selected?.kind === 'wrong-uid' ? contract.uids[(contract.uids.indexOf(uid) + 1) % 100] : uid,
              token: 'owned-mock-page-proof', rows, bodies: body.data.cold ? rows.map(row => ({ id: row.id, bodyVersion: row.bodyVersion,
                body: { title: sources.get(row.id).value.title, text: sources.get(row.id).value.text } })) : [] };
            if (selected?.kind === 'bad-body') page.bodies = [];
            data = { result: packFeedReply({ version: 2, state: selected?.kind === 'preparing' ? 'preparing' : 'ready', bodyPage: page }) };
          }
        }
        const responseHeaders = { 'content-type': 'application/json' };
        if (route === 'feed' || route === 'seed') Object.assign(responseHeaders, {
          'x-capacity-source': selected?.kind === 'wrong-source' ? '0'.repeat(40) : contract.profile.source,
          'x-capacity-project': selected?.kind === 'wrong-project' ? 'shoutout-dev-46c81' : contract.project,
          'x-capacity-app': selected?.kind === 'wrong-app' ? 'invalid-app' : contract.appId,
          'x-capacity-work-wirereadunits': '50', 'x-capacity-work-wirewrites': route === 'seed' ? '10' : '1',
          'x-capacity-work-wireindexreadbatches': '1', 'x-capacity-work-wirerequests': '1' });
        if (selected?.kind === 'missing-work') delete responseHeaders['x-capacity-work-wireindexreadbatches'];
        const encoded = JSON.stringify(data); sample.status = 200; sample.responseBodyBytes = Buffer.byteLength(encoded);
        res.writeHead(200, responseHeaders).end(encoded);
      } catch { if (!res.destroyed && !res.headersSent) res.writeHead(400, { 'content-type': 'application/json' })
        .end(JSON.stringify({ error: { status: 'INVALID_ARGUMENT', message: 'capacity-probe-mock-rejected' } })); }
      finally { if (sample) sample.durationMs = Date.now() - sample.startedAt; }
    })(); pending.add(work); try { await work; } finally { pending.delete(work); }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const port = server.address().port;
  const api = Object.freeze({ contract, contractDigest: contract.digest, mockConfig: config, operatorToken: 'owned-mock-operator',
    async prepare(prepaid) {
      validateCapacityK6ProbeContract(contract, prepaid); check(!prepared, 'capacity-probe-mock-already-prepared');
      check(!ownerPrepaid || ownerPrepaid === prepaid, 'capacity-probe-mock-funding-owner'); ownerPrepaid = prepaid;
      const ticket = prepaid.take({ phase: 'bootstrap', endpoint: 'operator.install', account: null });
      for (const uid of contract.uids) accounts.add(uid); prepared = true; prepaid.settle(ticket, 'done');
      const inspect = prepaid.take({ phase: 'preparation', endpoint: 'operator.inspect', account: null });
      check(accounts.size === 100, 'capacity-probe-mock-cohort'); prepaid.settle(inspect, 'done');
    },
    request(target, options = {}) {
      check(!closed, 'capacity-probe-mock-closed'); identify(target); check(!options.signal?.aborted, 'capacity-probe-mock-aborted');
      const encoded = JSON.stringify({ target, body: options.body, rawBody: options.rawBody, headers: options.headers ?? {} });
      return new Promise((ok, fail) => {
        const began = performance.now(), req = request({ host: '127.0.0.1', port, path: '/wire', method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(encoded) } }, res => {
          let raw = ''; res.on('data', chunk => { raw += chunk; if (Buffer.byteLength(raw) > 512 * 1024) req.destroy(Error('capacity-probe-mock-reply-size')); });
          res.on('error', fail); res.on('end', () => {
            try { check(res.statusCode !== 302, 'capacity-probe-mock-redirect');
              ok({ status: res.statusCode, data: JSON.parse(raw), bytes: Buffer.byteLength(raw), headers: res.headers,
                elapsedMs: performance.now() - began }); } catch { fail(Error('capacity-probe-mock-response')); }
          });
        });
        active.add(req); const abort = () => req.destroy(Error('capacity-probe-mock-aborted'));
        options.signal?.addEventListener('abort', abort, { once: true });
        req.setTimeout(15000, () => req.destroy(Error('capacity-probe-mock-timeout')));
        req.on('error', () => fail(Error('capacity-probe-mock-transport')));
        req.on('close', () => { active.delete(req); options.signal?.removeEventListener('abort', abort); }); req.end(encoded);
      });
    },
    async cleanup(prepaid) {
      check(isCapacityPrepaid(prepaid) && prepaid === ownerPrepaid && prepaid.definition.digest === contract.prepaidDefinitionDigest,
        'capacity-probe-cleanup-binding');
      const ticket = prepaid.take({ phase: 'cleanup', endpoint: 'operator.cleanup', account: null }); cleanupCalls++;
      sources.clear(); accounts.clear(); prepared = false; prepaid.settle(ticket, 'done');
      return { complete: true, identities: accounts.size, sources: sources.size };
    },
    summary: () => ({ ownedLoopbackOnly: true, physicalProviderRequests: 0, mockAccounts: accounts.size, mockSources: sources.size,
      cleanupCalls, requests: wire.length, routes: Object.fromEntries([...routes].map(route => [route, wire.filter(row => row.route === route).length])),
      rows: structuredClone(wire), closed }),
    async close() { if (closed) return; closed = true; for (const req of active) req.destroy(); server.closeAllConnections();
      await Promise.allSettled([...pending]); await new Promise(ok => server.close(ok)); },
  }); owned.add(api); return api;
}
