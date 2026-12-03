// Local protocol identity binding only. This descriptor never authorizes a
// provider, creates identities, or promotes a local funding receipt to live.
import { types } from 'node:util';
import { capacityProjectId } from '../functions/capacity_profile.js';
import { createCapacityManifest, capacityViewerId } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { isCapacityPrepaid, validateCapacityPrepaidDefinition } from './cloud_capacity_prepaid.mjs';
import { validateCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

const projectNumber = '256947301604', appId = '1:256947301604:web:0123456789abcdef01234567';
const genuine = new WeakSet(), bindings = new WeakMap();
const check = (ok, reason) => { if (!ok) throw Error(reason); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };

function proofCopy(proof) {
  check(proof && typeof proof === 'object' && !Array.isArray(proof) && !types.isProxy(proof) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(proof)) &&
    Reflect.ownKeys(proof).length === 3, 'capacity-k6-probe-claim-proof');
  const result = {};
  for (const key of ['definitionDigest', 'reservationProof', 'ackProof']) {
    const descriptor = Object.getOwnPropertyDescriptor(proof, key);
    check(descriptor?.enumerable && Object.hasOwn(descriptor, 'value') && hex(descriptor.value), 'capacity-k6-probe-claim-proof');
    result[key] = descriptor.value;
  }
  return result;
}

function activeBinding(prepaid, profile, definitionDigest) {
  check(isCapacityPrepaid(prepaid), 'capacity-k6-probe-genuine-prepaid-required');
  const d = prepaid.definition, state = prepaid.summary();
  check(d.digest === definitionDigest && d.profileDigest === profile.digest && d.source === profile.source && d.runId === profile.runId &&
    d.localOnly === true && d.liveAllowed === false && state.definitionDigest === d.digest && state.profileDigest === profile.digest &&
    state.localOnly === true && state.liveAllowed === false && state.acknowledged === true && state.claimed === true &&
    state.cleanupOnly === false && state.closed === false && state.status === 'claimed', 'capacity-k6-probe-active-funding-required');
}

function basis(profile, prepaidDefinitionDigest, allocationDigest, claimProof) {
  validateCapacityK6Profile(profile, hash);
  check(hex(prepaidDefinitionDigest) && hex(allocationDigest), 'capacity-k6-probe-funding-digests');
  const proof = proofCopy(claimProof);
  check(proof.definitionDigest === prepaidDefinitionDigest, 'capacity-k6-probe-claim-binding');
  // The legacy v1 bounds remain visible and unchanged. This mock manifest is
  // for the existing local SDK identity codec, not the 5,000-slot budget.
  const identityManifest = createCapacityManifest({ source: profile.source, mock: true, sessions: 100,
    projectNumber, appId, bounds: liveCapacityBounds() });
  return { v: 1, kind: 'capacity-local-k6-protocol-probe', localOnly: true, mock: true,
    executionAllowed: false, liveAuthorized: false, cloudCapacityVerified: false,
    profile: structuredClone(profile), profileDigest: profile.digest, source: profile.source, runId: profile.runId,
    prepaidDefinitionDigest, allocationDigest, claimProof: proof, identityManifest,
    project: capacityProjectId, appId,
    uids: Array.from({ length: 100 }, (_, index) => capacityViewerId(identityManifest, index)),
    fixtureIds: Array.from({ length: 200 }, (_, index) => hash({ kind: 'capacity-local-k6-probe-fixture',
      profileDigest: profile.digest, prepaidDefinitionDigest, index })),
  };
}

function verifyDurableClaim(prepaid, proof) {
  const d = validateCapacityPrepaidDefinition(prepaid.definition), ledger = read(d.ledgerPath), claim = read(d.claimPath);
  const fundedAt = ledger.reservation?.fundedAt;
  check(integer(fundedAt), 'capacity-k6-probe-funding-witness');
  const expected = { v: 1, definitionDigest: d.digest, source: d.source, runId: d.runId, profileDigest: d.profileDigest,
    campaignDigest: d.campaignDigest, allocationDigest: d.allocationDigest, ledgerPath: d.ledgerPath,
    claimPath: d.claimPath, fundedAt, chargedCostMicros: d.chargedCostMicros, totals: d.totals, financials: d.financials };
  check(ledger.kind === 'capacity-prepaid-ledger' && ledger.v === 1 && ledger.definitionDigest === d.digest &&
    hash(ledger.reservation) === hash(expected) && ledger.reservationProof === hash(expected) &&
    ledger.reservationProof === proof.reservationProof, 'capacity-k6-probe-funding-witness');
  const ackProof = hash({ v: 1, kind: 'capacity-prepaid-full-ack', definitionDigest: d.digest,
    allocationDigest: d.allocationDigest, reservationProof: ledger.reservationProof, chargedCostMicros: d.chargedCostMicros });
  check(proof.ackProof === ackProof && ledger.ackProof === ackProof && claim.ackProof === ackProof &&
    claim.v === 1 && claim.kind === 'capacity-prepaid-provenance' && claim.definitionDigest === d.digest &&
    claim.ledgerPath === d.ledgerPath && claim.allocationDigest === d.allocationDigest &&
    claim.reservationProof === ledger.reservationProof && claim.phase === 'claimed' && ledger.status === 'claimed' &&
    integer(claim.claimedAt) && claim.claimedAt >= fundedAt && ledger.claimedAt === claim.claimedAt &&
    ledger.stopReason === null && ledger.outcome === null && ledger.inventoryDigest === null &&
    Object.keys(ledger.cleanupIssued ?? {}).length === 0 && Object.keys(ledger.cleanupSettlements ?? {}).length === 0,
  'capacity-k6-probe-ack-witness');
}

export function createCapacityK6ProbeContract(profile, prepaid, claimProof) {
  validateCapacityK6Profile(profile, hash);
  check(isCapacityPrepaid(prepaid), 'capacity-k6-probe-genuine-prepaid-required');
  const proof = proofCopy(claimProof), d = prepaid.definition;
  activeBinding(prepaid, profile, proof.definitionDigest);
  verifyDurableClaim(prepaid, proof);
  const value = basis(profile, d.digest, d.allocationDigest, proof), descriptor = freeze({ ...value, digest: hash(value) });
  genuine.add(descriptor); bindings.set(descriptor, prepaid); return descriptor;
}

export const isCapacityK6ProbeContract = value => genuine.has(value);

/** Without prepaid this validates and freezes only a serializable descriptor;
 * it grants no capability. Node transport supplies prepaid and then requires
 * the original branded descriptor and the exact still-active owner, with no IO. */
export function validateCapacityK6ProbeContract(value, prepaid) {
  if (prepaid !== undefined) {
    check(genuine.has(value) && bindings.get(value) === prepaid, 'capacity-k6-probe-owner-binding-required');
    activeBinding(prepaid, value.profile, value.prepaidDefinitionDigest); return value;
  }
  if (genuine.has(value)) return value;
  check(value && typeof value === 'object' && !types.isProxy(value) && !Array.isArray(value), 'capacity-k6-probe-descriptor');
  const { digest, ...data } = value;
  check(hex(digest) && hash(data) === digest, 'capacity-k6-probe-descriptor-digest');
  const expected = basis(value.profile, value.prepaidDefinitionDigest, value.allocationDigest, value.claimProof);
  check(hash(expected) === digest, 'capacity-k6-probe-descriptor-changed');
  return freeze(structuredClone(value));
}
