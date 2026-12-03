// Runtime-neutral local workload/codec. No Node imports, credentials or transport.
const fail = code => { throw Error(code); };
const integer = value => Number.isSafeInteger(value) && value >= 0;
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const plain = value => value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, names) => plain(value) && Object.keys(value).sort().join() === [...names].sort().join();
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
export const capacityK6GatePath = '/getFeedPage';

export function capacityK6ProfileCanonicalText(value) {
  return JSON.stringify(value, (_, row) => row && typeof row === 'object' && !Array.isArray(row)
    ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row);
}

export function capacityK6ProfileBasis(input) {
  if (!plain(input) || Object.keys(input).some(key => !['source', 'runId', 'fastFixture'].includes(key)) ||
    typeof input.source !== 'string' || !/^[a-f0-9]{40}$/.test(input.source) || !id(input.runId) ||
    input.fastFixture !== undefined && typeof input.fastFixture !== 'boolean') fail('capacity-k6-profile-input');
  const fastFixture = input.fastFixture === true, scale = fastFixture ? 100 : 1;
  const sessions = Array.from({ length: 100 }, (_, account) => {
    const nominalStart = 600 + 1200 * account, slotCount = Math.ceil((720000 - nominalStart) / 15000);
    return { account, scenario: 'session_' + account, startMs: nominalStart / scale,
      durationMs: (720000 - nominalStart) / scale, slotCount };
  });
  const measuredOpportunities = sessions.reduce((sum, row) => sum + row.slotCount, 0);
  if (measuredOpportunities !== 4448) fail('capacity-k6-fixed-profile-changed');
  const feedAllocations = sessions.flatMap(row => [
    { phase: 'preflight', endpoint: 'getFeedPage', account: row.account, attempts: 1 },
    { phase: 'measure', endpoint: 'getFeedPage', account: row.account, attempts: row.slotCount },
    { phase: 'unused-reserve', endpoint: 'getFeedPage', account: row.account, attempts: 49 - row.slotCount },
  ]);
  return { v: 1, kind: 'capacity-local-k6-read-baseline', source: input.source, runId: input.runId,
    localOnly: true, executionAllowed: false, cloudCapacityVerified: false, actualInvoiceVerified: false,
    credentialsAllowed: false, fastFixture, timingMode: fastFixture ? 'accelerated-fixture' : 'real-clock',
    accounts: 100, rampMs: 120000 / scale, steadyMs: 600000 / scale, periodMs: 15000 / scale,
    offeredWindowMs: 720000 / scale, measuredOpportunities, measuredColdCalls: 100, measuredWarmCalls: 4348,
    preflightCalls: 100, plannedCalls: 4548, maxFeedAttempts: 5000,
    maxConcurrent: 100, maxPerAccountConcurrent: 1, requestTimeoutMs: 15000,
    dispatchPrecisionMs: 1, maxDispatchLagMs: fastFixture ? 75 : 250,
    redirects: 0, retries: 0, continuationRequests: 0, sessions, feedAllocations,
    fixture: { project: 'shoutout-capacity-local', sources: 200, pageRows: 50,
      context: { point: { latitude: 50.6603327, longitude: 14.0381357 }, radiusKm: 50,
        order: 'nearest', category: null, readPolicy: 'confirmed-v1' } },
  };
}

export function createCapacityK6Profile(input, digestFn) {
  if (typeof digestFn !== 'function') fail('capacity-k6-digest-function-required');
  const value = capacityK6ProfileBasis(input), digest = digestFn(value);
  if (!hex(digest)) fail('capacity-k6-digest-function-required');
  return { ...value, digest };
}

export function validateCapacityK6Profile(profile, digestFn) {
  if (!plain(profile) || !hex(profile.digest) || typeof digestFn !== 'function') fail('capacity-k6-profile-digest');
  const { digest, ...value } = profile;
  const expected = capacityK6ProfileBasis({ source: value.source, runId: value.runId, fastFixture: value.fastFixture });
  if (capacityK6ProfileCanonicalText(value) !== capacityK6ProfileCanonicalText(expected) || digestFn(value) !== digest)
    fail('capacity-k6-profile-changed');
  return profile;
}

export function validateCapacityK6LocalConfig(config, digestFn) {
  if (!exact(config, ['gateOrigin', 'manifestDigest', 'profile', 'project', 'uids']) || !hex(config.manifestDigest) ||
    typeof config.gateOrigin !== 'string') fail('capacity-k6-local-config');
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(config.gateOrigin);
  if (!match || Number(match[1]) > 65535) fail('capacity-k6-loopback-only');
  validateCapacityK6Profile(config.profile, digestFn);
  if (config.project !== config.profile.fixture.project || !Array.isArray(config.uids) || config.uids.length !== 100 ||
    new Set(config.uids).size !== 100 || config.uids.some(uid => typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)))
    fail('capacity-k6-local-scope');
  return config;
}

export function capacityK6LocalUid(profile, account) {
  if (!hex(profile?.digest) || !integer(account) || account >= 100) fail('capacity-k6-account');
  return 'local_k6_' + profile.digest.slice(0, 12) + '_' + account;
}

export function capacityK6Scenarios(profile) {
  return Object.fromEntries(profile.sessions.map(row => [row.scenario, {
    executor: 'constant-arrival-rate', exec: 'readFeed', rate: 1, timeUnit: profile.periodMs + 'ms',
    startTime: row.startMs + 'ms', duration: row.durationMs + 'ms', preAllocatedVUs: 1, maxVUs: 1,
    gracefulStop: profile.requestTimeoutMs + 'ms',
  }]));
}

/** Absolute opportunity identity, independent of successful iteration count.
 * Native dropped_iterations is separate. A missing slot is never caught up.
 * Returned lag describes the chosen retained opportunity, not dropped time.
 */
export function capacityK6DispatchSlot(profile, account, elapsedMs, previousSlot = -1) {
  const session = profile.sessions[account];
  if (!session || session.account !== account || !Number.isFinite(elapsedMs) || elapsedMs < 0 ||
    !Number.isInteger(previousSlot) || previousSlot < -1 || previousSlot >= session.slotCount) fail('capacity-k6-slot-input');
  if (elapsedMs < session.startMs - profile.dispatchPrecisionMs) return { state: 'early', missed: 0 };
  if (elapsedMs >= profile.offeredWindowMs) return { state: 'closed', missed: session.slotCount - previousSlot - 1 };
  const slot = Math.floor((elapsedMs - session.startMs + profile.dispatchPrecisionMs) / profile.periodMs);
  if (slot <= previousSlot) return { state: 'duplicate', missed: 0 };
  if (slot >= session.slotCount) return { state: 'closed', missed: session.slotCount - previousSlot - 1 };
  const plannedAtMs = session.startMs + slot * profile.periodMs;
  return { state: 'send', slot, plannedAtMs, actualStartMs: elapsedMs,
    dispatchLagMs: Math.max(0, elapsedMs - plannedAtMs), earlyByMs: Math.max(0, plannedAtMs - elapsedMs),
    missed: slot - previousSlot - 1 };
}

/** Native arrival executors can invoke a final callback at the half-open end.
 * It offers no request when the last planned slot has already been visited.
 * Any remaining slot, duplicate or early callback retains failure accounting.
 */
export function capacityK6CallbackDisposition(choice) {
  if (!plain(choice) || !['send', 'closed', 'duplicate', 'early'].includes(choice.state) || !integer(choice.missed))
    fail('capacity-k6-callback-input');
  if (choice.state === 'send') return 'send';
  return choice.state === 'closed' && choice.missed === 0 ? 'closed-complete' : 'skipped';
}

// Derived solely from the pure unpackFeedReply path in functions/feed_wire.js.
// Its Node crypto dependency is used by packing, not by this bounded decoder.
export function unpackCapacityK6FeedReply(reply) {
  if (!plain(reply)) fail('capacity-k6-feed-reply');
  if (reply.wireFormat === undefined) return reply;
  if (reply.wireFormat !== 'feed-packed-v1' || !plain(reply.bodyPage)) fail('capacity-k6-feed-packing');
  const columns = ['id', 'bodyVersion', 'selectionVersion', 'frozenContentHash', 'read', 'distanceKm'];
  const validKey = key => typeof key === 'string' && !['__proto__', 'prototype', 'constructor'].includes(key);
  const { stateSchemas, rows, ...page } = reply.bodyPage;
  if (!Array.isArray(stateSchemas) || stateSchemas.length > 50 || !Array.isArray(rows) || rows.length > 50 ||
    stateSchemas.some(keys => !Array.isArray(keys) || keys.some(key => !validKey(key) || ['bodyVersion', 'selectionVersion'].includes(key)) ||
      new Set(keys).size !== keys.length)) fail('capacity-k6-feed-packing');
  const decoded = rows.map(row => {
    if (!Array.isArray(row) || !Number.isSafeInteger(row[0]) || !stateSchemas[row[0]] || row.length !== 7 + stateSchemas[row[0]].length)
      fail('capacity-k6-feed-packing');
    const state = Object.fromEntries(stateSchemas[row[0]].map((key, index) => [key, row[7 + index]]));
    const descriptor = Object.fromEntries(columns.map((key, index) => [key, row[index + 1]]));
    return { ...descriptor, state: { ...state, bodyVersion: descriptor.bodyVersion, selectionVersion: descriptor.selectionVersion } };
  });
  if (new Set(decoded.map(row => row.id)).size !== decoded.length) fail('capacity-k6-feed-packing');
  const root = { ...reply }; delete root.wireFormat;
  if (root.newsCheckpoint === true && page.newsCheckpoint === undefined) fail('capacity-k6-feed-packing');
  return { ...root, ...(root.newsCheckpoint === true ? { newsCheckpoint: page.newsCheckpoint } : {}), bodyPage: { ...page, rows: decoded } };
}

export function validateCapacityK6Reply(envelope, { project, uid, cold, cache = Object.create(null) }) {
  if (!plain(envelope) || Object.hasOwn(envelope, 'error') || !plain(envelope.result) || typeof cold !== 'boolean' || !plain(cache))
    fail('capacity-k6-callable-reply');
  const reply = unpackCapacityK6FeedReply(envelope.result), page = reply.bodyPage;
  if (reply.version !== 2 || reply.state !== 'ready' || !plain(page) || page.project !== project ||
    page.uid !== uid || !Array.isArray(page.rows) || page.rows.length !== 50 ||
    !Array.isArray(page.bodies) || typeof page.token !== 'string' || !page.token) fail('capacity-k6-first-page-not-ready');
  const ids = new Set(), bodyIds = new Set(), bodies = new Map(), nextCache = Object.assign(Object.create(null), cold ? {} : cache);
  for (const body of page.bodies) {
    if (!plain(body) || typeof body.id !== 'string' || bodyIds.has(body.id) || typeof body.bodyVersion !== 'string' || !body.bodyVersion ||
      !plain(body.body) || typeof body.body.title !== 'string' || typeof body.body.text !== 'string')
      fail('capacity-k6-invalid-body');
    bodyIds.add(body.id); bodies.set(body.id, body.bodyVersion);
  }
  for (const row of page.rows) {
    if (!plain(row) || typeof row.id !== 'string' || !row.id || ids.has(row.id) || typeof row.bodyVersion !== 'string' || !row.bodyVersion ||
      ['__proto__', 'prototype', 'constructor'].includes(row.id)) fail('capacity-k6-invalid-row');
    ids.add(row.id);
    if (cold ? bodies.get(row.id) !== row.bodyVersion : cache[row.id] !== row.bodyVersion) fail('capacity-k6-missing-body');
    nextCache[row.id] = row.bodyVersion;
  }
  if (cold ? bodyIds.size !== ids.size || [...bodyIds].some(bodyId => !ids.has(bodyId)) : bodyIds.size !== 0)
    fail('capacity-k6-body-transfer-mismatch');
  return { cache: nextCache, rows: page.rows.length, bodies: page.bodies.length };
}

export function capacityK6Utf8Bytes(value) {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes++;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length && value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
}
