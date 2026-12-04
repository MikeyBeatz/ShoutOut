// Authorized live100 single-attempt bridge; k6 still addresses only owned loopback.
import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { validateCreateShout } from '../functions/create_shout.js';
import { capacityFixturePoint } from './cloud_capacity_workflow.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { validateCapacityK6ProbeConfig } from './cloud_capacity_k6_probe_profile.mjs';
import { validateCapacityK6LiveAuthorization, capacityK6LiveSeed } from './cloud_capacity_k6_live_authorization.mjs';
import { validateCapacityK6LiveUpstream } from './cloud_capacity_k6_live_transport.mjs';
import { validateCapacityK6LiveIdentity } from './cloud_capacity_k6_live_identity.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
const own = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join() === [...names].sort().join();
const safe = error => /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-k6-live-bridge-failed';
const pause = (ms, signal) => new Promise((ok, fail) => {
  if (signal?.aborted) { fail(Error('capacity-k6-live-bridge-seed-stopped')); return; }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); ok(); }, ms);
  const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); fail(Error('capacity-k6-live-bridge-seed-stopped')); };
  signal?.addEventListener('abort', abort, { once: true });
});

export function createCapacityK6LiveBridge(cap, prepaid, upstream, identity) {
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
  validateCapacityK6LiveUpstream(upstream, cap, prepaid);
  validateCapacityK6LiveIdentity(identity, cap, prepaid, upstream);
  const rows = [], pending = new Set(), seen = new Set(), cache = new Map(), activeAccounts = new Set();
  const ownedIds = new Set(), seedRecords = [], shutdown = new AbortController();
  let server, seedStarted = false, closed = false, failed = false, active = 0, peak = 0, rejected = 0, seedCalls = 0;
  const halt = reason => { failed = true; shutdown.abort(); try { prepaid.stop(reason); } catch { /* No new work or refund. */ } };
  async function invoke(endpoint, uid, data, phase, account, signal, slot) {
    validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' }); check(!closed && !failed && !signal?.aborted, 'capacity-k6-live-bridge-stopped');
    validateCapacityK6LiveIdentity(identity, cap, prepaid, upstream);
    const identityAt = performance.now(), tokens = await identity.get(uid, { signal }), identityMs = performance.now() - identityAt;
    validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
    validateCapacityK6LiveIdentity(identity, cap, prepaid, upstream);
    check(!closed && !signal?.aborted && tokens.uid === uid && tokens.projectId === cap.project && tokens.appId === cap.appId &&
      tokens.expiresAt > Date.now() + 1000, 'capacity-k6-live-bridge-identity-binding');
    const ticket = prepaid.take({ phase, endpoint, account }), began = performance.now(); let settlementAttempted = false;
    const sample = { endpoint, phase, account, startedAt: Date.now(), identityMs, upstreamMs: null, requestBodyBytes: 0,
      responseBodyBytes: 0, status: null, outcome: 'uncertain', wireReads: null, wireWrites: null, wireIndexReadBatches: null };
    rows.push(sample);
    try {
      const body = { data }; sample.requestBodyBytes = Buffer.byteLength(JSON.stringify(body));
      const response = await upstream.request(`https://europe-west3-${cap.project}.cloudfunctions.net/${endpoint}`, {
        body, headers: { Authorization: 'Bearer ' + tokens.idToken, 'X-Firebase-AppCheck': tokens.appCheckToken },
        signal: AbortSignal.any([shutdown.signal, AbortSignal.timeout(15000), ...(signal ? [signal] : [])]), ticket,
        admission: { phase: phase === 'seed-base' ? 'seed' : phase, slot } });
      sample.upstreamMs = performance.now() - began; sample.status = response.status; sample.responseBodyBytes = response.bytes;
      validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
      check(!signal?.aborted && !closed && !failed, 'capacity-k6-live-bridge-stopped-after-transport');
      if (response.status !== 200 || response.data?.error) { settlementAttempted = true; prepaid.settle(ticket, 'rejected');
        sample.outcome = 'rejected'; throw Error('capacity-k6-live-bridge-callable-rejected'); }
      const h = response.headers, bounds = liveCapacityBounds()[endpoint];
      check(h['x-capacity-source'] === cap.source, 'capacity-k6-live-bridge-source-proof');
      check(h['x-capacity-project'] === cap.project, 'capacity-k6-live-bridge-project-proof');
      check(h['x-capacity-app'] === cap.appId, 'capacity-k6-live-bridge-app-proof');
      for (const [field, header, limit] of [['wireReads', 'wirereadunits', bounds.reads], ['wireWrites', 'wirewrites', bounds.writes],
        ['wireIndexReadBatches', 'wireindexreadbatches', bounds.indexReadBatches]]) {
        const raw = h['x-capacity-work-' + header], value = typeof raw === 'string' && /^(?:0|[1-9][0-9]*)$/.test(raw) ? Number(raw) : NaN;
        check(Number.isSafeInteger(value) && value >= 0 && value <= limit, 'capacity-k6-live-bridge-work-proof'); sample[field] = value;
      }
      check(own(response.data, ['result']), 'capacity-k6-live-bridge-callable-envelope');
      return { response, sample, accept() { check(!settlementAttempted, 'capacity-k6-live-bridge-double-settle');
        settlementAttempted = true; prepaid.settle(ticket, 'done'); sample.outcome = 'done'; },
      reject() { if (!settlementAttempted) { settlementAttempted = true; prepaid.settle(ticket, 'uncertain'); } } };
    } catch (error) {
      sample.upstreamMs ??= performance.now() - began;
      try { if (!settlementAttempted) { settlementAttempted = true; prepaid.settle(ticket, 'uncertain'); } }
      finally { halt('live-single-attempt-failed'); } throw error;
    }
  }
  return {
    async seed({ signal, onPrepared = async () => {}, onConfirmed = async () => {}, wait } = {}) {
      check(seedCalls === 0 && !seedStarted, 'capacity-k6-live-bridge-seed-once');
      check(wait === undefined || upstream.mock === true && typeof wait === 'function', 'capacity-k6-live-bridge-test-wait');
      check(typeof onPrepared === 'function' && typeof onConfirmed === 'function', 'capacity-k6-live-bridge-seed-journal');
      seedStarted = true; let roundOneFinishedAt;
      try {
        for (let index = 0; index < 200; index++) {
          if (index === 100) { roundOneFinishedAt = Date.now(); await (wait ?? pause)(120000, signal); }
          check(!signal?.aborted && !closed, 'capacity-k6-live-bridge-seed-stopped');
          const uid = cap.uids[index % 100], tokens = await identity.get(uid, { signal });
          const expected = capacityK6LiveSeed(cap, index, tokens.serverIssuedSeconds);
          check(expected.uid === uid, 'capacity-k6-live-bridge-seed-owner');
          const data = { expectedUserId: uid, title: 'Synthetic capacity ' + index, text: 'Synthetic body. '.repeat(12), categories: ['Dotaz'],
            durationMinutes: 1440, location: { latitude: capacityFixturePoint.latitude + index / 100000, longitude: capacityFixturePoint.longitude },
            idempotencyKey: expected.idempotencyKey };
          validateCreateShout(data);
          const prepared = { index, uid, idempotencyKey: expected.idempotencyKey, expectedShoutId: expected.shoutId, data };
          await onPrepared(prepared); // Durable ownership intent precedes callable ticket/send.
          const result = await invoke('createShout', uid, data, 'seed-base', null, signal, Math.floor(index / 100));
          try {
            check(result.response.data.result?.shoutId === expected.shoutId, 'capacity-k6-live-bridge-seed-confirmation');
            await onConfirmed({ ...prepared, result: result.response.data.result });
            result.accept(); seedCalls++; ownedIds.add(expected.shoutId);
            seedRecords.push({ index, uid, idempotencyKey: expected.idempotencyKey, shoutId: expected.shoutId, dataHash: hash(data) });
          } catch (error) { result.reject(); throw error; }
        }
        check(seedCalls === 200 && ownedIds.size === 200, 'capacity-k6-live-bridge-complete-seed-required');
        return { publications: seedCalls, ownershipDigest: hash(seedRecords), records: structuredClone(seedRecords),
          roundOneFinishedAt, adminContentWrites: 0, ownedMockTransport: upstream.mock };
      } catch (error) { halt('live-seed-failed'); throw error; }
    },
    async listen() {
      check(!server && !closed && seedCalls === 200 && ownedIds.size === 200, 'capacity-k6-live-bridge-complete-seed-required');
      server = createServer(async (req, res) => {
        const controller = new AbortController(); let admitted = false, admittedAccount, result;
        const abort = () => { if (!res.writableEnded) { controller.abort(); halt('live-client-disconnected'); } };
        res.on('close', abort);
        const work = (async () => {
          try {
            check(!closed && req.method === 'POST' && req.url === '/getFeedPage' && req.socket.remoteAddress === '127.0.0.1' &&
              req.headers['content-type'] === 'application/json', 'capacity-k6-live-bridge-gate-route');
            let raw = ''; for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) <= 4096, 'capacity-k6-live-bridge-gate-size'); }
            const body = JSON.parse(raw), keys = ['runId', 'manifestDigest', 'probeDigest', 'phase', 'account', 'slot', 'cold'];
            check(own(body, keys) || own(body, [...keys, 'runStartedAt']), 'capacity-k6-live-bridge-gate-shape');
            const session = cap.profile.sessions[body.account];
            check(body.runId === cap.runId && body.manifestDigest === cap.profileDigest && body.probeDigest === cap.digest &&
              Number.isInteger(body.account) && session && ['preflight', 'measure'].includes(body.phase) && typeof body.cold === 'boolean',
            'capacity-k6-live-bridge-gate-binding');
            check(body.phase === 'preflight' ? body.slot === -1 && body.cold :
              Number.isInteger(body.slot) && body.slot >= 0 && body.slot < session.slotCount, 'capacity-k6-live-bridge-gate-slot');
            const key = `${body.phase}/${body.account}/${body.slot}`, accountKey = body.phase + '/' + body.account;
            check(!seen.has(key) && !activeAccounts.has(body.account) && active < 100, 'capacity-k6-live-bridge-gate-replay-or-concurrency');
            check(body.phase === 'preflight' || body.cold === (body.slot === 0) && body.cold === !cache.has(accountKey), 'capacity-k6-live-bridge-cache-phase');
            seen.add(key); activeAccounts.add(body.account); active++; admitted = true; admittedAccount = body.account; peak = Math.max(peak, active);
            const data = { expectedUserId: cap.uids[body.account], format: 'delta-v1', wireFormat: 'feed-packed-v1',
              context: { point: capacityFixturePoint, radiusKm: 50, order: 'nearest', category: null, readPolicy: 'confirmed-v1' }, cold: body.cold };
            result = await invoke('getFeedPage', data.expectedUserId, data, body.phase, body.account, controller.signal, body.phase === 'preflight' ? 0 : body.slot);
            const accepted = validateCapacityK6Reply(result.response.data, { project: cap.project, uid: data.expectedUserId,
              cold: body.cold, cache: cache.get(accountKey) });
            check(Object.keys(accepted.cache).every(id => ownedIds.has(id)), 'capacity-k6-live-bridge-foreign-body');
            cache.set(accountKey, accepted.cache); result.sample.slot = body.slot; result.sample.cold = body.cold; result.accept();
            const encoded = JSON.stringify(result.response.data); res.writeHead(200, { 'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(encoded) }).end(encoded);
          } catch (error) {
            rejected++; try { result?.reject(); } catch { /* STOP also covers uncertain settlement. */ }
            halt('live-gate-rejected');
            if (!res.headersSent && !res.destroyed) res.writeHead(403, { 'Content-Type': 'application/json' })
              .end(JSON.stringify({ error: { status: 'FAILED_PRECONDITION', message: safe(error) } }));
          } finally { if (admitted) { active--; activeAccounts.delete(admittedAccount); }
            res.removeListener('close', abort); }
        })();
        // Account ownership clears only after the actual request settles.
        pending.add(work); try { await work; } finally { pending.delete(work); }
      });
      server.requestTimeout = 20000; server.headersTimeout = 20000;
      await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
      const config = { gateOrigin: 'http://127.0.0.1:' + server.address().port, manifestDigest: cap.profileDigest,
        profile: cap.profile, project: cap.project, uids: cap.uids, probeDigest: cap.digest };
      validateCapacityK6ProbeConfig(config, hash); return config;
    },
    summary() { const feeds = rows.filter(row => row.endpoint === 'getFeedPage' && row.outcome === 'done'), measured = feeds.filter(row => row.phase === 'measure');
      return { workloadRequests: measured.length, preflightRequests: feeds.filter(row => row.phase === 'preflight').length,
        coldResponses: measured.filter(row => row.cold).length, warmResponses: measured.filter(row => !row.cold).length,
        missingSlots: cap.profile.measuredOpportunities - measured.length, rejectedRequests: rejected, active,
        peakConcurrent: peak, seedCalls, rows: structuredClone(rows), tokensSentToK6: false, credentialFieldsPersisted: false }; },
    async close() { closed = true; shutdown.abort(); server?.closeAllConnections(); await Promise.allSettled([...pending]);
      if (server) await new Promise(ok => server.close(ok)); },
  };
}
