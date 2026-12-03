// Node-only admission and single-attempt callable bridge. No default live port.
import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { validateCreateShout } from '../functions/create_shout.js';
import { capacityFixturePoint } from './cloud_capacity_workflow.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { validateCapacityK6ProbeConfig } from './cloud_capacity_k6_probe_profile.mjs';
import { validateCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { isCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';
import { validateCapacityK6ProbeIdentity } from './cloud_capacity_k6_probe_identity.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
const own = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join() === [...names].sort().join();
const safe = error => /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-probe-failed';
const pause = (ms, signal) => new Promise((ok, fail) => {
  if (signal?.aborted) { fail(Error('capacity-probe-seed-stopped')); return; }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); ok(); }, ms);
  const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); fail(Error('capacity-probe-seed-stopped')); };
  signal?.addEventListener('abort', abort, { once: true });
});

export function createCapacityK6ProbeBridge(contract, prepaid, upstream, identity) {
  validateCapacityK6ProbeContract(contract, prepaid);
  check(isCapacityK6ProbeUpstream(upstream) && upstream.contractDigest === contract.digest, 'capacity-probe-owned-adapters');
  validateCapacityK6ProbeIdentity(identity, contract, prepaid, upstream);
  const rows = [], pending = new Set(), seen = new Set(), cache = new Map(), activeAccounts = new Set();
  const ownedIds = new Set(contract.fixtureIds); let server, closed = false, active = 0, peak = 0, rejected = 0, seedCalls = 0;
  async function invoke(endpoint, uid, data, phase, account, signal) {
    validateCapacityK6ProbeContract(contract, prepaid); check(!closed && !signal?.aborted, 'capacity-probe-stopped');
    validateCapacityK6ProbeIdentity(identity, contract, prepaid, upstream);
    const identityAt = performance.now(), tokens = await identity.get(uid, { signal }), identityMs = performance.now() - identityAt;
    validateCapacityK6ProbeContract(contract, prepaid);
    validateCapacityK6ProbeIdentity(identity, contract, prepaid, upstream);
    check(!closed && !signal?.aborted && tokens.uid === uid && tokens.projectId === contract.project && tokens.appId === contract.appId &&
      tokens.expiresAt > Date.now() + 1000, 'capacity-probe-identity-binding');
    const ticket = prepaid.take({ phase, endpoint, account }), began = performance.now(); let settled = false;
    const sample = { endpoint, phase, account, startedAt: Date.now(), identityMs, upstreamMs: null, requestBodyBytes: 0,
      responseBodyBytes: 0, status: null, outcome: 'uncertain', wireReads: null, wireWrites: null, wireIndexReadBatches: null };
    rows.push(sample);
    try {
      const body = { data }; sample.requestBodyBytes = Buffer.byteLength(JSON.stringify(body));
      const response = await upstream.request(`https://europe-west3-${contract.project}.cloudfunctions.net/${endpoint}`, {
        body, headers: { Authorization: 'Bearer ' + tokens.idToken, 'X-Firebase-AppCheck': tokens.appCheckToken },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000) });
      sample.upstreamMs = performance.now() - began; sample.status = response.status; sample.responseBodyBytes = response.bytes;
      check(!signal?.aborted && !closed && !prepaid.summary().cleanupOnly, 'capacity-probe-stopped-after-transport');
      const h = response.headers, bounds = liveCapacityBounds()[endpoint];
      check(h['x-capacity-source'] === contract.source && h['x-capacity-project'] === contract.project &&
        h['x-capacity-app'] === contract.appId, 'capacity-probe-target-proof');
      for (const [field, header, limit] of [['wireReads', 'wirereadunits', bounds.reads], ['wireWrites', 'wirewrites', bounds.writes],
        ['wireIndexReadBatches', 'wireindexreadbatches', bounds.indexReadBatches]]) {
        const raw = h['x-capacity-work-' + header], value = typeof raw === 'string' && /^(?:0|[1-9][0-9]*)$/.test(raw) ? Number(raw) : NaN;
        check(Number.isSafeInteger(value) && value >= 0 && value <= limit, 'capacity-probe-work-proof'); sample[field] = value;
      }
      if (response.status !== 200 || response.data?.error) { prepaid.settle(ticket, 'rejected'); settled = true;
        sample.outcome = 'rejected'; throw Error('capacity-probe-callable-rejected'); }
      check(own(response.data, ['result']), 'capacity-probe-callable-envelope');
      return { response, sample, accept() { check(!settled, 'capacity-probe-double-settle'); prepaid.settle(ticket, 'done');
        settled = true; sample.outcome = 'done'; }, reject() { if (!settled) { prepaid.settle(ticket, 'uncertain'); settled = true; } } };
    } catch (error) {
      sample.upstreamMs ??= performance.now() - began;
      if (!settled) prepaid.settle(ticket, 'uncertain'); prepaid.stop('probe-single-attempt-failed'); throw error;
    }
  }
  return {
    async seed({ signal, fastSetup = false } = {}) {
      check(seedCalls === 0 && (!fastSetup || contract.profile.fastFixture), 'capacity-probe-seed-once');
      let roundOneFinishedAt;
      for (let index = 0; index < 200; index++) {
        if (index === 100) { roundOneFinishedAt = Date.now(); if (!fastSetup) await pause(120000, signal); }
        check(!signal?.aborted, 'capacity-probe-seed-stopped');
        const uid = contract.uids[index % 100], tokens = await identity.get(uid, { signal });
        const data = { expectedUserId: uid, title: 'Synthetic capacity ' + index, text: 'Synthetic body. '.repeat(12), categories: ['Dotaz'],
          durationMinutes: 1440, location: { latitude: capacityFixturePoint.latitude + index / 100000, longitude: capacityFixturePoint.longitude },
          idempotencyKey: `op1_${tokens.serverIssuedSeconds}_${hash({ digest: contract.identityManifest.digest, id: `seed/${Math.floor(index / 100)}/${index % 100}` }).slice(0, 32)}` };
        validateCreateShout(data);
        const result = await invoke('createShout', uid, data, 'seed-base', null, signal);
        try { check(result.response.data.result?.shoutId === contract.fixtureIds[index], 'capacity-probe-seed-confirmation');
          result.accept(); seedCalls++; } catch (error) { result.reject(); prepaid.stop('probe-seed-confirmation'); throw error; }
      }
      const inspect = prepaid.take({ phase: 'seededReadiness', endpoint: 'operator.inspect', account: null });
      check(upstream.summary().mockSources === 200 && upstream.summary().mockAccounts === 100, 'capacity-probe-mock-readiness');
      prepaid.settle(inspect, 'done'); return { publications: seedCalls, fastSetup, roundOneFinishedAt, adminContentWrites: 0,
        setupScope: 'Owned mock cohort/readiness; current createShout validator and callable envelope. Not a cloud inventory.' };
    },
    async listen() {
      check(!server && !closed, 'capacity-probe-listen-once');
      server = createServer(async (req, res) => {
        const controller = new AbortController(); let admitted = false, admittedAccount, result;
        const abort = () => { if (!res.writableEnded) { controller.abort(); prepaid.stop('probe-client-disconnected'); } };
        res.on('close', abort);
        const work = (async () => {
          try {
            check(!closed && req.method === 'POST' && req.url === '/getFeedPage' && req.socket.remoteAddress === '127.0.0.1' &&
              req.headers['content-type'] === 'application/json', 'capacity-probe-gate-route');
            let raw = ''; for await (const chunk of req) { raw += chunk; check(Buffer.byteLength(raw) <= 4096, 'capacity-probe-gate-size'); }
            const body = JSON.parse(raw), keys = ['runId', 'manifestDigest', 'probeDigest', 'phase', 'account', 'slot', 'cold'];
            check(own(body, keys) || own(body, [...keys, 'runStartedAt']), 'capacity-probe-gate-shape');
            const session = contract.profile.sessions[body.account];
            check(body.runId === contract.runId && body.manifestDigest === contract.profileDigest && body.probeDigest === contract.digest &&
              Number.isInteger(body.account) && session && ['preflight', 'measure'].includes(body.phase) && typeof body.cold === 'boolean',
            'capacity-probe-gate-binding');
            check(body.phase === 'preflight' ? body.slot === -1 && body.cold :
              Number.isInteger(body.slot) && body.slot >= 0 && body.slot < session.slotCount, 'capacity-probe-gate-slot');
            const key = `${body.phase}/${body.account}/${body.slot}`, accountKey = body.phase + '/' + body.account;
            check(!seen.has(key) && !activeAccounts.has(body.account) && active < 100, 'capacity-probe-gate-replay-or-concurrency');
            check(body.phase === 'preflight' || body.cold === !cache.has(accountKey), 'capacity-probe-cache-phase');
            seen.add(key); activeAccounts.add(body.account); active++; admitted = true; admittedAccount = body.account; peak = Math.max(peak, active);
            const data = { expectedUserId: contract.uids[body.account], format: 'delta-v1', wireFormat: 'feed-packed-v1',
              context: { point: capacityFixturePoint, radiusKm: 50, order: 'nearest', category: null, readPolicy: 'confirmed-v1' }, cold: body.cold };
            result = await invoke('getFeedPage', data.expectedUserId, data, body.phase, body.account, controller.signal);
            const accepted = validateCapacityK6Reply(result.response.data, { project: contract.project, uid: data.expectedUserId,
              cold: body.cold, cache: cache.get(accountKey) });
            check(Object.keys(accepted.cache).every(id => ownedIds.has(id)), 'capacity-probe-foreign-body');
            cache.set(accountKey, accepted.cache); result.sample.slot = body.slot; result.sample.cold = body.cold; result.accept();
            const encoded = JSON.stringify(result.response.data); res.writeHead(200, { 'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(encoded) }).end(encoded);
          } catch (error) {
            rejected++; result?.reject(); prepaid.stop('probe-gate-rejected');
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
      const config = { gateOrigin: 'http://127.0.0.1:' + server.address().port, manifestDigest: contract.profileDigest,
        profile: contract.profile, project: contract.project, uids: contract.uids, probeDigest: contract.digest };
      validateCapacityK6ProbeConfig(config, hash); return config;
    },
    summary() { const feeds = rows.filter(row => row.endpoint === 'getFeedPage' && row.outcome === 'done'), measured = feeds.filter(row => row.phase === 'measure');
      return { workloadRequests: measured.length, preflightRequests: feeds.filter(row => row.phase === 'preflight').length,
        coldResponses: measured.filter(row => row.cold).length, warmResponses: measured.filter(row => !row.cold).length,
        missingSlots: contract.profile.measuredOpportunities - measured.length, rejectedRequests: rejected, active,
        peakConcurrent: peak, seedCalls, rows: structuredClone(rows), tokensSentToK6: false, credentialFieldsPersisted: false }; },
    async close() { closed = true; server?.closeAllConnections(); await Promise.allSettled([...pending]);
      if (server) await new Promise(ok => server.close(ok)); },
  };
}
