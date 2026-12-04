// Explicit approved live100 authority. The unchanged prepaid module remains a
// financial primitive: its local record is never relabelled as cloud authority.
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { capacityProjectId } from '../functions/capacity_profile.js';
import { capacityProjectNumber, liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityPrepaidDefinition, validateCapacityPrepaidDefinition,
  initializeCapacityPrepaid, openCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { validateCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { validateCapacityK6LiveLegacyResources } from './cloud_capacity_k6_live_legacy_resources.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

export const capacityK6LiveApproval = 'call_f459414217984b0d98c84aea5306a827';
export const capacityK6LiveContinuationApproval = 'call_247de1b0526144ba837865bbbce655c9';
const check = (ok, code) => { if (!ok) throw Error(code); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };
const genuinePrepaid = new WeakMap(), genuineAuthorization = new WeakMap();
export const isCapacityK6LivePrepaid = value => genuinePrepaid.has(value);
export const isCapacityK6LiveAuthorization = value => genuineAuthorization.has(value);
const sha = value => createHash('sha256').update(value).digest('hex');

function exact(value, names, code) {
  check(value && typeof value === 'object' && !Array.isArray(value) && !types.isProxy(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Reflect.ownKeys(value).length === names.length && names.every(key => {
      const d = Object.getOwnPropertyDescriptor(value, key);
      return d?.enumerable === true && Object.hasOwn(d, 'value');
    }), code);
}
function proofCopy(proof) {
  const names = ['definitionDigest', 'reservationProof', 'ackProof']; exact(proof, names, 'capacity-k6-live-claim-proof');
  check(names.every(name => hex(proof[name])), 'capacity-k6-live-claim-proof');
  return Object.fromEntries(names.map(name => [name, proof[name]]));
}
function evidenceCopy(evidence, source, continuation = false) {
  exact(evidence, ['projectId', 'projectNumber', 'ci', 'pricingDigest', 'inventoryDigest', 'boundsEvidenceDigest',
    ...(continuation ? ['legacyResources'] : [])],
    'capacity-k6-live-evidence-shape');
  const { ci } = evidence;
  check(evidence.projectId === capacityProjectId && evidence.projectNumber === capacityProjectNumber,
    'capacity-k6-live-exact-project');
  check(ci?.headSha === source && ci.status === 'completed' && ci.conclusion === 'success' && ci.mode === 'full' &&
    /^https:\/\/github\.com\/MikeyBeatz\/ShoutOut\/actions\/runs\/[1-9][0-9]*$/.test(ci.url ?? ''),
  'capacity-k6-live-exact-full-ci');
  check(['pricingDigest', 'inventoryDigest', 'boundsEvidenceDigest'].every(name => hex(evidence[name])),
    'capacity-k6-live-evidence-digests');
  // Store only noncredential CI fields; its complete supplied evidence is bound
  // by a digest. The operator independently verifies the actual CI API proof.
  return { projectId: capacityProjectId, projectNumber: capacityProjectNumber,
    ci: { headSha: ci.headSha, status: ci.status, conclusion: ci.conclusion, mode: ci.mode, url: ci.url },
    ciEvidenceDigest: hash(ci), pricingDigest: evidence.pricingDigest, inventoryDigest: evidence.inventoryDigest,
    boundsEvidenceDigest: evidence.boundsEvidenceDigest,
    ...(continuation ? { legacyResources: validateCapacityK6LiveLegacyResources(evidence.legacyResources) } : {}) };
}

export function createCapacityK6LiveDefinition(profile, campaignDefinition, evidence) {
  validateCapacityK6Profile(profile, hash);
  check(profile.fastFixture === false && profile.timingMode === 'real-clock', 'capacity-k6-live-full-profile-required');
  const continuation = campaignDefinition.v === 2;
  const fundingDefinition = createCapacityPrepaidDefinition(profile, campaignDefinition), proofs = evidenceCopy(evidence, profile.source, continuation);
  check(fundingDefinition.chargedCostMicros === 259785743 && fundingDefinition.totals.reads === 10541850 &&
    fundingDefinition.totals.indexReadBatches === 12093 && fundingDefinition.financials.grossMicros === 1000000000 &&
    fundingDefinition.financials.newOperationCapMicros === 330000000, 'capacity-k6-live-approved-envelope');
  const value = { v: 1, kind: 'capacity-live-k6-funding-definition',
    approval: continuation ? capacityK6LiveContinuationApproval : capacityK6LiveApproval,
    executionAllowed: false, liveAuthorized: false, cloudCapacityVerified: false,
    source: profile.source, runId: profile.runId, profileDigest: profile.digest, profile: structuredClone(profile),
    campaignDigest: campaignDefinition.digest, fundingDefinition, fundingDefinitionDigest: fundingDefinition.digest,
    allocationDigest: fundingDefinition.allocationDigest, bounds: liveCapacityBounds(), boundsDigest: hash(liveCapacityBounds()),
    target: { projectId: capacityProjectId, projectNumber: capacityProjectNumber, region: 'europe-west3' },
    evidence: proofs, durationMs: 1800000, oversightMs: 30000, permitHigherStage: false, permitDevProduction: false };
  return freeze({ ...value, digest: hash(value) });
}

export function validateCapacityK6LiveDefinition(definition) {
  check(definition && hex(definition.digest), 'capacity-k6-live-definition');
  const { digest, ...value } = definition; check(hash(value) === digest, 'capacity-k6-live-definition-digest');
  validateCapacityPrepaidDefinition(definition.fundingDefinition);
  // Rebuild using normalized CI while retaining the original full proof hash.
  const e = definition.evidence, rebuilt = createCapacityK6LiveDefinition(definition.profile,
    definition.fundingDefinition.campaignDefinition, { projectId: e?.projectId, projectNumber: e?.projectNumber,
      ci: e?.ci, pricingDigest: e?.pricingDigest, inventoryDigest: e?.inventoryDigest, boundsEvidenceDigest: e?.boundsEvidenceDigest,
      ...(definition.fundingDefinition.campaignDefinition.v === 2 ? { legacyResources: e?.legacyResources } : {}) });
  check(hex(e?.ciEvidenceDigest), 'capacity-k6-live-ci-evidence');
  const expected = { ...rebuilt, evidence: { ...rebuilt.evidence, ciEvidenceDigest: e.ciEvidenceDigest } };
  delete expected.digest;
  check(hash(expected) === digest, 'capacity-k6-live-definition-changed'); return definition;
}

function wrap(definition, inner, now) {
  const state = { inner, now, lastAt: null, bootstrap: null, workload: null, cleanup: null, proof: null }, tickets = new WeakMap();
  // The financial owner is private and can change only through these methods.
  // Cache its small authority state, never mutable public summaries or totals.
  // Normal RAM ticket/settlement paths do not rebuild the full reporting map.
  const refresh = () => { const s = inner.summary(); state.view = Object.fromEntries(['closed', 'acknowledged', 'definitionDigest',
    'claimed', 'cleanupOnly', 'status', 'fundedAt', 'deadlineAt'].map(key => [key, s[key]])); };
  state.refresh = refresh; refresh();
  const transition = run => { try { return run(); } finally { refresh(); } };
  const summary = () => ({ ...inner.summary(), kind: 'capacity-live-k6-financing-summary',
    liveDefinitionDigest: definition.digest, fundingDefinitionDigest: inner.definition.digest,
    target: definition.target, transportAuthority: false });
  const handle = Object.freeze({ definition, fundingDefinition: inner.definition, summary,
    claim: () => transition(() => inner.claim()),
    take(route) {
      exact(route, ['phase', 'endpoint', 'account'], 'capacity-k6-live-ticket-route');
      try { const ticket = inner.take(route); tickets.set(ticket, { route: { ...route }, used: false, settled: false });
        if (route.phase === 'cleanup') refresh(); return ticket;
      } catch (error) { refresh(); throw error; }
    },
    claimTicket(ticket, route) {
      exact(route, ['phase', 'endpoint', 'account'], 'capacity-k6-live-ticket-route');
      const entry = tickets.get(ticket);
      check(entry && !entry.used && !entry.settled && ['phase', 'endpoint', 'account'].every(key => entry.route[key] === route[key]),
        'capacity-k6-live-ticket-ownership');
      if (route.phase !== 'cleanup' && existsSync(resolve(dirname(inner.definition.ledgerPath), 'STOP'))) {
        transition(() => inner.stop('manual-stop-file')); throw Error('capacity-k6-live-stopped');
      }
      owner(definition, handle, route.phase === 'cleanup' && route.endpoint === 'operator.cleanup');
      entry.used = true; // An uncertain response never makes this ticket reusable.
    },
    settle(ticket, outcome) { try { const result = inner.settle(ticket, outcome); const entry = tickets.get(ticket);
      if (entry) entry.settled = true; return result; } catch (error) { refresh(); throw error; } },
    stop: reason => transition(() => inner.stop(reason)), finish: () => transition(() => inner.finish()),
    finishCleanup: proof => transition(() => inner.finishCleanup(proof)), close: () => transition(() => inner.close()) });
  genuinePrepaid.set(handle, state); return handle;
}
function open(definition, options, initialize) {
  const d = freeze(structuredClone(validateCapacityK6LiveDefinition(definition)));
  const now = options?.now ?? (() => Date.now()); check(typeof now === 'function', 'capacity-k6-live-clock');
  const inner = (initialize ? initializeCapacityPrepaid : openCapacityPrepaid)(d.fundingDefinition, options);
  return wrap(d, inner, now);
}
export const initializeCapacityK6LivePrepaid = (definition, options = {}) => open(definition, options, true);
export const openCapacityK6LivePrepaid = (definition, options = {}) => open(definition, options, false);

function owner(definition, prepaid, cleanup = false) {
  const binding = genuinePrepaid.get(prepaid);
  check(binding && prepaid.definition.digest === definition.digest, 'capacity-k6-live-owner-binding');
  const status = binding.view;
  check(!status.closed && status.acknowledged && status.definitionDigest === definition.fundingDefinitionDigest,
    'capacity-k6-live-funded-owner-required');
  if (cleanup) check(status.status !== 'cleaned', 'capacity-k6-live-cleanup-complete');
  if (!cleanup) {
    check(status.claimed && !status.cleanupOnly && status.status === 'claimed', 'capacity-k6-live-active-owner-required');
    const at = binding.now();
    if (!integer(at) || at < status.fundedAt || binding.lastAt !== null && at < binding.lastAt || at >= status.deadlineAt) {
      try { binding.inner.stop('live-authorization-deadline'); } finally { binding.refresh(); }
      throw Error('capacity-k6-live-authorization-deadline');
    }
    binding.lastAt = at;
  }
  return binding;
}
function durableProof(definition, binding, proof, cleanup = false) {
  check(proof.definitionDigest === definition.fundingDefinitionDigest, 'capacity-k6-live-proof-binding');
  const d = binding.inner.definition, ledger = read(d.ledgerPath), claim = read(d.claimPath), fundedAt = ledger.reservation?.fundedAt;
  check(integer(fundedAt), 'capacity-k6-live-reservation-witness');
  const reservation = { v: 1, definitionDigest: d.digest, source: d.source, runId: d.runId, profileDigest: d.profileDigest,
    campaignDigest: d.campaignDigest, allocationDigest: d.allocationDigest, ledgerPath: d.ledgerPath,
    claimPath: d.claimPath, fundedAt, chargedCostMicros: d.chargedCostMicros, totals: d.totals, financials: d.financials };
  const ack = hash({ v: 1, kind: 'capacity-prepaid-full-ack', definitionDigest: d.digest,
    allocationDigest: d.allocationDigest, reservationProof: hash(reservation), chargedCostMicros: d.chargedCostMicros });
  check(ledger.kind === 'capacity-prepaid-ledger' && ledger.v === 1 && ledger.definitionDigest === d.digest &&
    hash(ledger.reservation) === hash(reservation) && ledger.reservationProof === hash(reservation) &&
    proof.reservationProof === hash(reservation) && proof.ackProof === ack && ledger.ackProof === ack &&
    claim.v === 1 && claim.kind === 'capacity-prepaid-provenance' && claim.definitionDigest === d.digest &&
    claim.ledgerPath === d.ledgerPath && claim.allocationDigest === d.allocationDigest &&
    claim.reservationProof === proof.reservationProof && claim.ackProof === ack &&
    (cleanup ? ['funded', 'claimed'].includes(claim.phase) && ['funded', 'claimed', 'stopped', 'finished'].includes(ledger.status) &&
      (claim.phase === 'funded' ? claim.claimedAt === null && ledger.claimedAt === null :
        integer(claim.claimedAt) && claim.claimedAt >= fundedAt && [null, claim.claimedAt].includes(ledger.claimedAt)) :
      claim.phase === 'claimed' && ledger.status === 'claimed' && integer(claim.claimedAt) && claim.claimedAt >= fundedAt &&
      ledger.claimedAt === claim.claimedAt && ledger.stopReason === null && ledger.outcome === null && ledger.inventoryDigest === null &&
      Object.keys(ledger.cleanupIssued ?? {}).length === 0 && Object.keys(ledger.cleanupSettlements ?? {}).length === 0),
  'capacity-k6-live-ack-witness');
}
function common(definition, proof, stage) {
  const prefix = 'cap_' + hash({ kind: 'capacity-live-k6-cohort', definitionDigest: definition.digest }).slice(0, 12) + '_';
  return { v: 1, kind: 'capacity-live-k6-authorization', stage, approval: definition.approval,
    localOnly: false, mock: false, liveAuthorized: true, executionAllowed: true, cloudCapacityVerified: false,
    project: capacityProjectId, projectId: capacityProjectId, projectNumber: capacityProjectNumber,
    source: definition.source, runId: definition.runId, profile: definition.profile, profileDigest: definition.profileDigest,
    definitionDigest: definition.digest, fundingDefinitionDigest: definition.fundingDefinitionDigest,
    campaignDigest: definition.campaignDigest, allocationDigest: definition.allocationDigest, claimProof: proof,
    bounds: definition.bounds, boundsDigest: definition.boundsDigest, totals: definition.fundingDefinition.totals,
    operationCeilingMicros: 330000000, budgetCzkGross: 1000, durationMs: 1800000, oversightMs: 30000,
    uidPrefix: prefix, uids: Array.from({ length: 100 }, (_, index) => prefix + index),
    seedEntropy: Array.from({ length: 200 }, (_, index) => hash({ kind: 'capacity-live-k6-seed', definitionDigest: definition.digest, index }).slice(0, 32)),
    permitHigherStage: false, permitDevProduction: false,
    ...(definition.evidence.legacyResources ? { legacyResources: structuredClone(definition.evidence.legacyResources) } : {}) };
}
export function createCapacityK6LiveBootstrapAuthorization(definition, prepaid, claimProof) {
  const binding = owner(definition, prepaid), proof = proofCopy(claimProof);
  if (binding.bootstrap) { check(hash(proof) === hash(binding.proof), 'capacity-k6-live-proof-changed'); return binding.bootstrap; }
  durableProof(definition, binding, proof);
  const value = { ...common(prepaid.definition, proof, 'bootstrap'), appId: null, serverEnvelopeDigest: null,
    allowedEndpoints: ['operator.install', 'operator.inspect', 'operator.cleanup'] };
  const cap = freeze({ ...value, digest: hash(value) }); binding.proof = proof; binding.bootstrap = cap;
  genuineAuthorization.set(cap, { prepaid, definition: prepaid.definition }); return cap;
}
export function createCapacityK6LiveAuthorization(definition, prepaid, claimProof, target) {
  const binding = owner(definition, prepaid), proof = proofCopy(claimProof);
  check(binding.bootstrap && hash(proof) === hash(binding.proof), 'capacity-k6-live-bootstrap-required');
  exact(target, ['appId', 'serverEnvelopeDigest'], 'capacity-k6-live-target-proof');
  check(new RegExp(`^1:${capacityProjectNumber}:web:[a-f0-9]{20,40}$`).test(target.appId) && hex(target.serverEnvelopeDigest),
    'capacity-k6-live-target-proof');
  if (binding.workload) { check(binding.workload.appId === target.appId && binding.workload.serverEnvelopeDigest === target.serverEnvelopeDigest,
    'capacity-k6-live-target-rebind-forbidden'); return binding.workload; }
  const value = { ...common(prepaid.definition, proof, 'workload'), appId: target.appId,
    serverEnvelopeDigest: target.serverEnvelopeDigest,
    allowedEndpoints: ['getFeedPage', 'createShout', 'auth.sign', 'auth.signin', 'auth.lookup', 'auth.refresh',
      'appcheck.exchange', 'operator.install', 'operator.inspect', 'operator.cleanup'] };
  const cap = freeze({ ...value, digest: hash(value) }); binding.workload = cap;
  genuineAuthorization.set(cap, { prepaid, definition: prepaid.definition }); return cap;
}

export function createCapacityK6LiveCleanupAuthorization(definition, prepaid) {
  const binding = owner(definition, prepaid, true);
  if (binding.cleanup) return binding.cleanup;
  // This is an irreversible handover even for a fresh funded-but-unclaimed
  // owner. A cleanup capability must never coexist with a later work claim.
  try { binding.inner.stop('live-cleanup-only'); } finally { binding.refresh(); }
  const ledger = read(binding.inner.definition.ledgerPath), proof = proofCopy({ definitionDigest: definition.fundingDefinitionDigest,
    reservationProof: ledger.reservationProof, ackProof: ledger.ackProof });
  durableProof(definition, binding, proof, true);
  const value = { ...common(prepaid.definition, proof, 'cleanup'), appId: null, serverEnvelopeDigest: null,
    allowedEndpoints: ['operator.cleanup'] };
  const cap = freeze({ ...value, digest: hash(value) }); binding.cleanup = cap;
  genuineAuthorization.set(cap, { prepaid, definition: prepaid.definition }); return cap;
}

/** Node callers supply the original prepaid owner. A JSON/copy/proxy can never
 * become authority. No financial files are read in this per-transport check. */
export function validateCapacityK6LiveAuthorization(cap, prepaid, { stage = 'workload', cleanup = false } = {}) {
  check(['bootstrap', 'workload', 'cleanup'].includes(stage) && typeof cleanup === 'boolean' && cleanup === (stage === 'cleanup'),
    'capacity-k6-live-validation-options');
  const provenance = genuineAuthorization.get(cap);
  check(provenance && provenance.prepaid === prepaid && cap.stage === stage, 'capacity-k6-live-genuine-authorization-required');
  owner(provenance.definition, prepaid, cleanup); return cap;
}

/** The actual writer derives the ID from UID and the Auth-issued timed key;
 * mock fixture IDs must never be treated as real publication IDs. */
export function capacityK6LiveSeed(cap, index, serverIssuedSeconds) {
  check(genuineAuthorization.has(cap) && cap.stage === 'workload' && Number.isInteger(index) && index >= 0 && index < 200 &&
    Number.isSafeInteger(serverIssuedSeconds) && serverIssuedSeconds > 0 && serverIssuedSeconds <= 9999999999999,
  'capacity-k6-live-seed-binding');
  const uid = cap.uids[index % 100], idempotencyKey = `op1_${serverIssuedSeconds}_${cap.seedEntropy[index]}`;
  return freeze({ uid, idempotencyKey, shoutId: sha(uid + '\n' + idempotencyKey) });
}
