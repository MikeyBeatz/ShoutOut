// Explicit local-only, one-shot financing. No transport, identity or body data.
import { existsSync, realpathSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read,
  ownCapacityCheckpoint as own } from './cloud_capacity_runner.mjs';
import { validateCapacityCampaignDefinition, capacityCampaignFinancials } from './cloud_capacity_campaign.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { validateCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';

const check = (ok, reason) => { if (!ok) throw Error(reason); };
const integer = value => Number.isSafeInteger(value) && value >= 0;
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const genuinePrepaid = new WeakSet();
export const isCapacityPrepaid = value => genuinePrepaid.has(value);
const terminal = new Set(['stopped', 'finished', 'cleaned']);
const localEndpoints = new Set(['getFeedPage', 'getReadStatePage', 'auth.sign', 'auth.signin', 'auth.lookup', 'auth.refresh',
  'appcheck.exchange', 'operator.install', 'operator.inspect', 'operator.cleanup', 'createShout']);
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };
const canonicalFile = file => {
  check(typeof file === 'string' && file && !/^[a-z][a-z0-9+.-]*:\/\//i.test(file) && !/^[/\\]{2}/.test(file), 'capacity-prepaid-local-path');
  const resolved = resolve(file);
  return existsSync(resolved) ? realpathSync(resolved) : resolve(realpathSync(dirname(resolved)), basename(resolved));
};
const allocationKey = row => JSON.stringify([row.phase, row.endpoint, row.account]);
const isCleanup = row => row.phase === 'cleanup' && row.endpoint === 'operator.cleanup';
const unused = row => row.phase === 'unused-reserve';

/** Unchanged lifecycle groups of the existing prepared admission: 1,883
 * attempts, including 650 cleanup slots. A regression test compares these
 * with the real admission builder; this is not a new cloud quota. */
export function capacityPrepaidLifecycleAllocations() {
  return [['seed-base', 'createShout', 200], ['seed-retry', 'createShout', 10],
    ['cleanup', 'operator.cleanup', 650], ['bootstrap', 'operator.install', 400],
    ['preparation', 'operator.inspect', 40], ['seededReadiness', 'operator.inspect', 40],
    ['recovery', 'operator.inspect', 10], ['monitoring-shared', 'operator.inspect', 101],
    ['identity', 'auth.sign', 100], ['identity', 'auth.signin', 100], ['identity', 'auth.lookup', 100],
    ['identity', 'auth.refresh', 100], ['identity', 'appcheck.exchange', 32]]
    .map(([phase, endpoint, attempts]) => ({ phase, endpoint, account: null, attempts }));
}

function allocationPlan(profile, allocations) {
  check(Array.isArray(allocations) && allocations.length > 0, 'capacity-prepaid-finite-plan-required');
  const bounds = liveCapacityBounds(), seen = new Set();
  const plan = allocations.map(row => {
    check(row && Object.keys(row).sort().join() === 'account,attempts,endpoint,phase' &&
      typeof row.phase === 'string' && /^[a-zA-Z][a-zA-Z0-9-]{0,39}$/.test(row.phase) && localEndpoints.has(row.endpoint) &&
      integer(row.attempts) && row.attempts > 0 && (row.account === null || integer(row.account) && row.account < 100),
    'capacity-prepaid-allocation-shape');
    check(row.endpoint === 'operator.cleanup' ? isCleanup(row) && row.account === null : row.phase !== 'cleanup',
      'capacity-prepaid-cleanup-binding');
    check(!unused(row) || row.endpoint === 'getFeedPage', 'capacity-prepaid-unused-reserve-binding');
    check(!row.endpoint.startsWith('operator.') && row.endpoint !== 'appcheck.exchange' || row.account === null,
      'capacity-prepaid-shared-account-binding');
    check(!['getFeedPage', 'getReadStatePage'].includes(row.endpoint) ||
      row.account !== null, 'capacity-prepaid-account-required');
    const key = allocationKey(row); check(!seen.has(key), 'capacity-prepaid-duplicate-allocation'); seen.add(key);
    return { ...row, units: { ...bounds[row.endpoint] } };
  }).sort((a, b) => allocationKey(a).localeCompare(allocationKey(b)));
  const feed = plan.filter(row => row.endpoint === 'getFeedPage');
  check(feed.reduce((sum, row) => sum + row.attempts, 0) === 5000 &&
    Array.from({ length: 100 }, (_, account) => feed.filter(row => row.account === account)
      .reduce((sum, row) => sum + row.attempts, 0)).every(value => value === 50), 'capacity-prepaid-feed-envelope');
  check(Array.isArray(profile.feedAllocations), 'capacity-prepaid-profile-allocations');
  const expected = [...profile.feedAllocations].sort((a, b) => allocationKey(a).localeCompare(allocationKey(b)));
  check(hash(feed.map(({ units: _units, ...row }) => row)) === hash(expected), 'capacity-prepaid-profile-allocations');
  const lifecycle = capacityPrepaidLifecycleAllocations().sort((a, b) => allocationKey(a).localeCompare(allocationKey(b)));
  check(hash(plan.filter(row => row.endpoint !== 'getFeedPage').map(({ units: _units, ...row }) => row)) === hash(lifecycle),
    'capacity-prepaid-lifecycle-allocations');
  return plan;
}

/** Both the profile and the complete finite allocation plan are sealed. Unit
 * prices are derived from the existing conservative model, never caller input. */
export function createCapacityPrepaidDefinition(profile, campaignDefinition, { allocations } = {}) {
  validateCapacityK6Profile(profile, hash); validateCapacityCampaignDefinition(campaignDefinition);
  check(profile.source === campaignDefinition.source && profile.runId === campaignDefinition.runId &&
    profile.localOnly === true && profile.executionAllowed === false && profile.cloudCapacityVerified === false &&
    profile.credentialsAllowed === false, 'capacity-prepaid-profile-binding');
  const plan = allocationPlan(profile, allocations ?? [...profile.feedAllocations, ...capacityPrepaidLifecycleAllocations()]);
  const totals = Object.fromEntries(Object.keys(plan[0].units).map(key => [key, 0]));
  for (const row of plan) for (const [key, value] of Object.entries(row.units)) {
    totals[key] += value * row.attempts; check(integer(totals[key]), 'capacity-prepaid-unsafe-total');
  }
  const financials = { ...capacityCampaignFinancials }, chargedCostMicros = totals.costMicros;
  check(chargedCostMicros <= financials.newOperationCapMicros &&
    BigInt(financials.oldOperationMicros + financials.oldSetupMicros + financials.newSetupMicros + chargedCostMicros) *
      BigInt(10000 + financials.taxBasisPoints) <= BigInt(financials.grossMicros) * BigInt(10000 - financials.reserveBasisPoints),
  'capacity-prepaid-budget-exhausted');
  const value = { v: 1, kind: 'capacity-local-prepaid-definition', localOnly: true, liveAllowed: false,
    source: profile.source, runId: profile.runId, profileDigest: profile.digest, campaignDigest: campaignDefinition.digest,
    ledgerPath: canonicalFile(campaignDefinition.ledgerPath), claimPath: canonicalFile(campaignDefinition.claimPath),
    profile: structuredClone(profile), campaignDefinition: structuredClone(campaignDefinition), allocations: plan,
    allocationDigest: hash(plan), financials, totals, chargedCostMicros, durationMs: 1800000 };
  return freeze({ ...value, digest: hash(value) });
}

export function validateCapacityPrepaidDefinition(definition) {
  const { digest, ...value } = definition ?? {};
  check(hex(digest) && hash(value) === digest, 'capacity-prepaid-definition-digest');
  const rebuilt = createCapacityPrepaidDefinition(definition.profile, definition.campaignDefinition,
    { allocations: definition.allocations.map(({ units: _units, ...row }) => row) });
  check(rebuilt.digest === digest, 'capacity-prepaid-definition-changed'); return definition;
}

// Reuse existing sealed atomic checkpoints, adding the explicit flush needed
// before this one-shot capability can enable transport. Unknown writes close it.
function durableWrite(file, value) {
  write(file, value); const fd = openSync(file, 'r+');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
function initialClaim(d) {
  return { v: 1, kind: 'capacity-prepaid-provenance', definitionDigest: d.digest, ledgerPath: d.ledgerPath,
    allocationDigest: d.allocationDigest, phase: 'prepared', reservationProof: null, ackProof: null, claimedAt: null };
}
function reservation(d, fundedAt) {
  return { v: 1, definitionDigest: d.digest, source: d.source, runId: d.runId, profileDigest: d.profileDigest,
    campaignDigest: d.campaignDigest, allocationDigest: d.allocationDigest, ledgerPath: d.ledgerPath,
    claimPath: d.claimPath, fundedAt, chargedCostMicros: d.chargedCostMicros, totals: d.totals, financials: d.financials };
}
const ackFor = (d, proof) => hash({ v: 1, kind: 'capacity-prepaid-full-ack', definitionDigest: d.digest,
  allocationDigest: d.allocationDigest, reservationProof: proof, chargedCostMicros: d.chargedCostMicros });
function initialLedger(d, fundedAt) {
  const reserved = reservation(d, fundedAt);
  return { v: 1, kind: 'capacity-prepaid-ledger', definitionDigest: d.digest, reservation: reserved,
    reservationProof: hash(reserved), ackProof: null, status: 'reserved', claimedAt: null,
    stopReason: null, cleanupIssued: {}, cleanupSettlements: {}, outcome: null, inventoryDigest: null };
}
function validatePair(d, claim, state) {
  check(claim?.v === 1 && claim.kind === 'capacity-prepaid-provenance' && claim.definitionDigest === d.digest &&
    claim.ledgerPath === d.ledgerPath && claim.allocationDigest === d.allocationDigest &&
    ['prepared', 'funded', 'claimed'].includes(claim.phase), 'capacity-prepaid-provenance-conflict');
  check(state?.v === 1 && state.kind === 'capacity-prepaid-ledger' && state.definitionDigest === d.digest &&
    integer(state.reservation?.fundedAt) && hash(state.reservation) === hash(reservation(d, state.reservation.fundedAt)) &&
    state.reservationProof === hash(state.reservation) &&
    ['reserved', 'funded', 'claimed', 'stopped', 'finished', 'cleaned'].includes(state.status), 'capacity-prepaid-reservation-conflict');
  const ackProof = ackFor(d, state.reservationProof);
  if (claim.phase === 'prepared') check(claim.reservationProof === null && claim.ackProof === null &&
    claim.claimedAt === null && state.status === 'reserved' && state.ackProof === null, 'capacity-prepaid-unacknowledged');
  else check(claim.reservationProof === state.reservationProof && claim.ackProof === ackProof &&
    (state.ackProof === ackProof || state.status === 'reserved' && state.ackProof === null), 'capacity-prepaid-ack-conflict');
  if (claim.phase === 'claimed') check(integer(claim.claimedAt) && claim.claimedAt >= state.reservation.fundedAt &&
    (state.claimedAt === claim.claimedAt || state.status === 'funded' && state.claimedAt === null), 'capacity-prepaid-claim-conflict');
  else check(claim.claimedAt === null && state.claimedAt === null && !['claimed', 'finished'].includes(state.status),
    'capacity-prepaid-claim-conflict');
  check(state.cleanupIssued && state.cleanupSettlements && typeof state.cleanupIssued === 'object' &&
    !Array.isArray(state.cleanupIssued) && typeof state.cleanupSettlements === 'object' && !Array.isArray(state.cleanupSettlements),
  'capacity-prepaid-cleanup-state');
  const cleanup = new Map(d.allocations.filter(isCleanup).map(row => [allocationKey(row), row.attempts]));
  for (const [key, count] of Object.entries(state.cleanupIssued)) check(cleanup.has(key) && integer(count) && count <= cleanup.get(key),
    'capacity-prepaid-cleanup-counter');
  for (const [key, result] of Object.entries(state.cleanupSettlements)) {
    const split = key.lastIndexOf('/'), group = key.slice(0, split), ordinal = Number(key.slice(split + 1));
    check(cleanup.has(group) && integer(ordinal) && ordinal > 0 && String(ordinal) === key.slice(split + 1) &&
      ordinal <= (state.cleanupIssued[group] ?? 0) &&
      ['done', 'rejected', 'uncertain'].includes(result), 'capacity-prepaid-cleanup-settlement');
  }
  return state.ackProof === ackProof && claim.ackProof === ackProof;
}

function open(definition, { now = () => Date.now(), recoverDeadOwner = false, initialize = false } = {}) {
  const d = freeze(structuredClone(validateCapacityPrepaidDefinition(definition)));
  check(typeof now === 'function', 'capacity-prepaid-clock-required');
  const releaseClaim = own(d.claimPath + '.lock', recoverDeadOwner); let releaseLedger = () => {}, closed = false, active = false;
  let state, claim, fresh = false, acknowledged = false, lastAt = null;
  const knownWork = initialize;
  const used = new Map(), settlements = new Map(), tickets = new WeakMap();
  const plans = new Map(d.allocations.map(row => [allocationKey(row), row]));
  const stopFile = resolve(dirname(d.ledgerPath), 'STOP');
  const close = () => { if (!closed) { closed = true; active = false;
    try { releaseLedger(); } finally { releaseClaim(); } } };
  const writeUnknown = (file, value) => { try { durableWrite(file, value); }
    catch (error) { close(); throw error; } };
  const time = () => { const at = now();
    if (!integer(at) || lastAt !== null && at < lastAt) { active = false; fresh = false; throw Error('capacity-prepaid-clock-regressed'); }
    lastAt = at; return at;
  };
  try {
    releaseLedger = own(d.ledgerPath + '.lock', recoverDeadOwner);
    if (initialize) {
      check(!existsSync(d.claimPath) && !existsSync(d.ledgerPath) && !existsSync(d.claimPath + '.tmp') &&
        !existsSync(d.ledgerPath + '.tmp'), 'capacity-prepaid-fresh-provenance-required');
      claim = initialClaim(d); writeUnknown(d.claimPath, claim);
      state = initialLedger(d, time()); writeUnknown(d.ledgerPath, state);
      // The ACK is based on a fresh checked durable reservation, before any
      // capability is exposed. Neither phase can release an older allocation.
      const actual = read(d.ledgerPath); validatePair(d, read(d.claimPath), actual);
      check(hash(actual) === hash(state), 'capacity-prepaid-funding-witness');
      const ackProof = ackFor(d, state.reservationProof);
      claim = { ...claim, phase: 'funded', reservationProof: state.reservationProof, ackProof }; writeUnknown(d.claimPath, claim);
      state = { ...state, status: 'funded', ackProof }; writeUnknown(d.ledgerPath, state); fresh = true;
    } else {
      check(existsSync(d.claimPath) && existsSync(d.ledgerPath), 'capacity-prepaid-existing-ledger-required');
      claim = read(d.claimPath); state = read(d.ledgerPath);
    }
    acknowledged = validatePair(d, claim, state);
  } catch (error) { close(); throw error; }
  function persist() {
    check(!closed, 'capacity-prepaid-closed');
    // A crash after the irreversible shared claim may leave the ledger at
    // funded. Only cleanup may copy that already-durable claim timestamp;
    // the reopened instance never acquires the RAM workload capability.
    if (claim.phase === 'claimed' && state.claimedAt === null) state = { ...state, claimedAt: claim.claimedAt };
    validatePair(d, claim, state); writeUnknown(d.ledgerPath, state);
  }
  const workIssued = () => [...used.values()].reduce((a, b) => a + b, 0);
  const workPhaseCounts = () => Object.fromEntries([...new Set(d.allocations.map(row => row.phase))].map(phase =>
    [phase, [...used].filter(([key]) => JSON.parse(key)[0] === phase).reduce((sum, [, count]) => sum + count, 0)]));
  const workOutcome = final => ({ issuedTickets: workIssued(), settledTickets: settlements.size,
    uncertainTickets: [...settlements.values()].filter(value => value === 'uncertain').length,
    phaseCounts: workPhaseCounts(), settlementsFinal: final });
  function stop(reason) {
    if (closed || !acknowledged || terminal.has(state.status)) return;
    check(typeof reason === 'string' && /^[a-z0-9-]{1,120}$/.test(reason), 'capacity-prepaid-stop-reason');
    active = false; fresh = false; state = { ...state, status: 'stopped', stopReason: reason,
      ...(knownWork ? { outcome: workOutcome(false) } : {}) }; persist();
  }
  function checkWork() {
    check(!closed, 'capacity-prepaid-closed'); check(active && claim.phase === 'claimed' && state.status === 'claimed', 'capacity-prepaid-workload-resume-forbidden');
    const at = time();
    if (existsSync(stopFile)) { stop('manual-stop-file'); throw Error('capacity-prepaid-stopped'); }
    if (at - state.reservation.fundedAt >= d.durationMs) { stop('time-budget'); throw Error('capacity-prepaid-deadline'); }
    return at;
  }
  const summary = () => ({ v: 1, kind: 'capacity-local-prepaid-summary', localOnly: true, liveAllowed: false,
    source: d.source, profileDigest: d.profileDigest, runId: d.runId, definitionDigest: d.digest,
    status: state.status, acknowledged, funded: acknowledged, fundingStatus: acknowledged ? 'acked' : 'uncertain',
    cleanupOnly: !active, closed, claimed: claim.phase === 'claimed',
    carriedOperationMicros: d.financials.oldOperationMicros, carriedSetupMicros: d.financials.oldSetupMicros,
    newSetupMicros: d.financials.newSetupMicros, newOperationCapMicros: d.financials.newOperationCapMicros,
    chargedCostMicros: state.reservation.chargedCostMicros, actualInvoiceVerified: false,
    fundedAt: state.reservation.fundedAt, deadlineAt: state.reservation.fundedAt + d.durationMs,
    fundedTickets: d.allocations.reduce((sum, row) => sum + row.attempts, 0),
    fundedFeedTickets: 5000, unusedFeedReserveTickets: d.allocations.filter(unused).reduce((sum, row) => sum + row.attempts, 0),
    issuedWorkTicketsKnown: knownWork || state.outcome !== null,
    issuedWorkTickets: knownWork ? workIssued() : state.outcome?.issuedTickets ?? null,
    unresolvedWorkTickets: knownWork ? workIssued() - [...settlements.values()].filter(value => value !== 'uncertain').length : null,
    phaseCounts: Object.fromEntries([...new Set(d.allocations.map(row => row.phase))].map(phase => [phase, {
      funded: d.allocations.filter(row => row.phase === phase).reduce((sum, row) => sum + row.attempts, 0),
      issued: phase === 'cleanup' ? Object.values(state.cleanupIssued).reduce((a, b) => a + b, 0) :
        knownWork ? workPhaseCounts()[phase] : state.outcome?.phaseCounts?.[phase] ?? null,
    }])),
    issuedCleanupTickets: Object.values(state.cleanupIssued).reduce((a, b) => a + b, 0),
    unresolvedCleanupTickets: Object.values(state.cleanupIssued).reduce((a, b) => a + b, 0) -
      Object.values(state.cleanupSettlements).filter(value => value !== 'uncertain').length,
    stopReason: state.stopReason, inventoryDigest: state.inventoryDigest, actualWireRequests: null,
    transportRequestsInferredFromTickets: false });
  const handle = Object.freeze({ definition: d, summary,
    claim() {
      check(!closed && fresh && !active && state.status === 'funded' && claim.phase === 'funded' && acknowledged,
        'capacity-prepaid-workload-resume-forbidden');
      const at = time();
      if (existsSync(stopFile) || at - state.reservation.fundedAt >= d.durationMs) { stop('claim-not-admitted'); throw Error('capacity-prepaid-claim-not-admitted'); }
      check(hash(read(d.ledgerPath)) === hash(state) && hash(read(d.claimPath)) === hash(claim), 'capacity-prepaid-claim-witness');
      claim = { ...claim, phase: 'claimed', claimedAt: at }; writeUnknown(d.claimPath, claim);
      state = { ...state, status: 'claimed', claimedAt: at }; persist();
      active = true; fresh = false; return freeze({ definitionDigest: d.digest, reservationProof: state.reservationProof, ackProof: state.ackProof });
    },
    take({ phase, endpoint, account } = {}) {
      check(!closed && acknowledged, 'capacity-prepaid-fully-funded-required');
      const key = allocationKey({ phase, endpoint, account }), plan = plans.get(key);
      check(plan && !unused(plan), 'capacity-prepaid-ticket-route');
      if (isCleanup(plan)) {
        check(state.status !== 'cleaned', 'capacity-prepaid-cleanup-complete');
        const ordinal = (state.cleanupIssued[key] ?? 0) + 1; check(ordinal <= plan.attempts, 'capacity-prepaid-ticket-exhausted');
        // Entering cleanup permanently revokes this instance's fresh work
        // capability too; cleanup must never precede a later workload claim.
        active = false; fresh = false;
        state = { ...state, ...(!terminal.has(state.status) ? { status: 'stopped', stopReason: 'cleanup-only' } : {}),
          cleanupIssued: { ...state.cleanupIssued, [key]: ordinal } }; persist();
        const ticket = freeze({ phase, endpoint, account, ordinal }); tickets.set(ticket, { key, cleanup: true, settled: false }); return ticket;
      }
      checkWork(); const ordinal = (used.get(key) ?? 0) + 1; check(ordinal <= plan.attempts, 'capacity-prepaid-ticket-exhausted');
      used.set(key, ordinal); const ticket = freeze({ phase, endpoint, account, ordinal });
      tickets.set(ticket, { key, cleanup: false, settled: false }); return ticket;
    },
    settle(ticket, outcome) {
      try {
        check(!closed && ['done', 'rejected', 'uncertain'].includes(outcome), 'capacity-prepaid-settlement');
        const entry = tickets.get(ticket); check(entry && !entry.settled, 'capacity-prepaid-ticket-ownership');
        if (entry.cleanup) {
          state = { ...state, cleanupSettlements: { ...state.cleanupSettlements, [entry.key + '/' + ticket.ordinal]: outcome } }; persist();
        } else settlements.set(entry.key + '/' + ticket.ordinal, outcome);
        entry.settled = true;
      } catch (error) {
        try { stop('settlement-unknown'); } catch { /* Preserve original settlement/IO failure and the charged envelope. */ }
        close(); throw error;
      }
    },
    stop,
    finish() {
      checkWork(); check(settlements.size === workIssued(), 'capacity-prepaid-unsettled-work'); active = false; fresh = false;
      state = { ...state, status: 'finished', outcome: workOutcome(true) }; persist();
      return summary();
    },
    finishCleanup(inventoryDigest) {
      check(!closed && acknowledged && hex(inventoryDigest), 'capacity-prepaid-cleanup-inventory');
      active = false; fresh = false; state = { ...state, status: 'cleaned', inventoryDigest }; persist(); return summary();
    },
    close,
  });
  genuinePrepaid.add(handle); return handle;
}

export function initializeCapacityPrepaid(definition, options = {}) {
  check(!Object.hasOwn(options, 'initialize'), 'capacity-prepaid-explicit-initialization');
  return open(definition, { ...options, initialize: true });
}
export function openCapacityPrepaid(definition, options = {}) {
  check(!Object.hasOwn(options, 'initialize'), 'capacity-prepaid-explicit-initialization'); return open(definition, options);
}
