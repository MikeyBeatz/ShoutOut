// Local, one-run campaign reservation ledger. No cloud authority or transport.
// Before any wire: reserveAttempt -> persist bank operation+campaignProofs ->
// confirmBankAttempt. An interrupted bank write leaves a charged orphan that
// can reconcile only the identical attempt. No uncertain charge is refunded.
// Canonical provenance assumes trusted operator inputs, not a hostile editor
// able to replace every local evidence/claim/ledger file with forged copies.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read,
  ownCapacityCheckpoint as own } from './cloud_capacity_runner.mjs';
import { openCapacityAppendStore, readCapacityAppendCheckpoint, readCapacityAppendEvidence,
  freezeCapacityAppendRows, isCapacityAppendImmutableRow } from './cloud_capacity_append_store.mjs';
import { inspectCapacityK6LiveSettlement } from './cloud_capacity_k6_live_settlement.mjs';

const check = (condition, message) => { if (!condition) throw Error(message); };
const integer = value => Number.isSafeInteger(value) && value >= 0;
const digest = value => /^[a-f0-9]{64}$/.test(value ?? '');
const source = value => /^[a-f0-9]{40}$/.test(value ?? '');
const id = value => /^[A-Za-z0-9_-]{1,80}$/.test(value ?? '');
const canonicalFile = file => {
  check(typeof file === 'string' && file.length > 0, 'capacity-campaign-path-required');
  const resolved = resolve(file);
  return existsSync(resolved) ? realpathSync(resolved) : resolve(realpathSync(dirname(resolved)), basename(resolved));
};
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };
export const capacityCampaignFinancials = Object.freeze({ grossMicros: 1000000000, taxBasisPoints: 2100,
  reserveBasisPoints: 3000, oldOperationMicros: 16902903, oldSetupMicros: 115000000,
  newSetupMicros: 115000000, newOperationCapMicros: 330000000 });
const evidenceNames = ['bank', 'outcome', 'buildCost', 'pricing'];
const proofFields = ['opId', 'attempt', 'endpoint', 'fingerprint', 'unitsDigest', 'costMicros', 'proof'];
const generatedRowShape = [...proofFields, 'bankApplied', 'status', 'resultHash'].sort().join();

function verifiedEvidence(evidence) {
  check(evidence && Object.keys(evidence).sort().join() === [...evidenceNames].sort().join(), 'capacity-campaign-old-evidence-required');
  const entries = {};
  for (const name of evidenceNames) {
    const item = evidence[name];
    check(item && Object.keys(item).sort().join() === 'path,sha256' && digest(item.sha256), 'capacity-campaign-evidence-shape');
    const path = canonicalFile(item.path);
    check(existsSync(path) && byteHash(path) === item.sha256, 'capacity-campaign-old-evidence-hash');
    entries[name] = { path, sha256: item.sha256 };
  }
  const bank = read(entries.bank.path), outcome = read(entries.outcome.path), pricing = read(entries.pricing.path), builds = read(entries.buildCost.path);
  check(bank.status === 'stopped' && Boolean(bank.preflightRecovery) && bank.totals?.costMicros === capacityCampaignFinancials.oldOperationMicros &&
    outcome.oneRecoveryWindowConsumed === true && outcome.originalStopAndReservationsPreserved === true &&
    outcome.reservations?.costMicros === bank.totals.costMicros && outcome.cleanup?.complete === true &&
    pricing.setupReserveCzk === 115 && pricing.grossApprovalCzk === 1000 && pricing.planningTaxFraction === .21 &&
    builds.builds && Object.keys(builds.builds).length === 8 &&
    Object.values(builds.builds).every(build => Number.isFinite(build.czkUpper) && build.czkUpper >= 0) &&
    Object.values(builds.builds).reduce((sum, build) => sum + build.czkUpper, 0) <= 50,
  'capacity-campaign-original-charges-required');
  return entries;
}

export function createCapacityCampaignDefinition({ campaignId, ledgerPath, runId, source: commit, evidence, settlement } = {}) {
  check(id(campaignId) && id(runId) && source(commit), 'capacity-campaign-identity-required');
  const oldEvidence = verifiedEvidence(evidence), file = canonicalFile(ledgerPath);
  // The provenance claim follows the original canonical bank, never the new
  // run directory. Repointing a new definition to a fresh ledger cannot create
  // a second allocation from the same historical experiment.
  let claimPath = oldEvidence.bank.path + '.campaign-claim', continuation = null;
  if (settlement !== undefined) {
    check(settlement && Object.keys(settlement).sort().join() === 'canonicalPath,digest' && digest(settlement.digest),
      'capacity-campaign-settlement-reference');
    const inspected = inspectCapacityK6LiveSettlement(settlement);
    check(inspected.complete === true && hash(inspected.oldEvidence) === hash(oldEvidence) &&
      hash(inspected.financials) === hash(capacityCampaignFinancials) &&
      inspected.canonicalClaimPath === oldEvidence.bank.path + '.campaign-claim' &&
      inspected.successorClaimPath === settlement.canonicalPath + '.continuation-claim',
    'capacity-campaign-settlement-provenance');
    continuation = { canonicalPath: canonicalFile(inspected.reference.canonicalPath), digest: inspected.reference.digest };
    check(hash(continuation) === hash(settlement), 'capacity-campaign-settlement-canonical-reference');
    claimPath = canonicalFile(inspected.successorClaimPath);
  }
  check(file !== claimPath && !Object.values(oldEvidence).some(item => item.path === file), 'capacity-campaign-ledger-overlaps-evidence');
  check(!continuation || file !== continuation.canonicalPath && file !== oldEvidence.bank.path + '.campaign-claim',
    'capacity-campaign-ledger-overlaps-settlement');
  const value = { v: continuation ? 2 : 1, kind: 'capacity-local-campaign', campaignId, ledgerPath: file, claimPath,
    runId, source: commit, localOnly: true, liveAuthorized: false, financials: capacityCampaignFinancials, oldEvidence,
    ...(continuation ? { prepaidOnly: true, settlement: continuation } : {}) };
  return freeze({ ...value, digest: hash(value) });
}

export function validateCapacityCampaignDefinition(definition) {
  const { digest: expected, ...data } = definition ?? {};
  check(digest(expected) && hash(data) === expected && definition.localOnly === true && definition.liveAuthorized === false,
    'capacity-campaign-definition-digest');
  const rebuilt = createCapacityCampaignDefinition({ ...definition, evidence: definition.oldEvidence });
  check(rebuilt.digest === expected, 'capacity-campaign-definition-changed');
  return definition;
}

const claimValue = (definition, phase) => ({ v: 1, definitionDigest: definition.digest, ledgerPath: definition.ledgerPath, phase });
function requireClaim(definition) {
  check(existsSync(definition.claimPath), 'capacity-campaign-provenance-missing');
  const claim = read(definition.claimPath);
  check(hash(claim) === hash(claimValue(definition, 'initialized')), 'capacity-campaign-provenance-conflict');
}
const initialState = definition => ({ v: 1, definitionDigest: definition.digest, ledgerPath: definition.ledgerPath,
  status: 'open', stopReason: null, run: null, chargedCostMicros: 0, reservations: {} });

export function capacityCampaignAppendBinding(definition) {
  validateCapacityCampaignDefinition(definition);
  check(definition.v === 1, 'capacity-campaign-continuation-prepaid-only');
  return { v: 1, kind: 'campaign', definitionDigest: definition.digest, source: definition.source, runId: definition.runId };
}
export function readCapacityCampaignAppendEvidence(file, definition) {
  return readCapacityAppendCheckpoint(file, { kind: 'campaign', binding: capacityCampaignAppendBinding(definition) });
}
export function readCapacityCampaignCheckpoint(file, definition, { storageFormat } = {}) {
  if (storageFormat === 'append-v1') return readCapacityCampaignAppendEvidence(file, definition).state;
  check(storageFormat === undefined, 'capacity-storage-format-unsupported');
  const value = read(file); check(value.kind !== 'capacity-append-marker', 'capacity-append-opt-in-required'); return value;
}

export function initializeCapacityCampaign(definition, { recoverDeadOwner = false, storageFormat, initialState: genesis,
  initialWitness } = {}) {
  validateCapacityCampaignDefinition(definition);
  check(definition.v === 1, 'capacity-campaign-continuation-prepaid-only');
  check(storageFormat === undefined || storageFormat === 'append-v1', 'capacity-storage-format-unsupported');
  check((genesis === undefined && initialWitness === undefined) || storageFormat === 'append-v1', 'capacity-append-genesis-local-only');
  const release = own(definition.claimPath + '.lock', recoverDeadOwner);
  try {
    let claim;
    if (existsSync(definition.claimPath)) {
      claim = read(definition.claimPath);
      check(['prepared', 'initialized'].includes(claim.phase) && hash(claim) === hash(claimValue(definition, claim.phase)),
        'capacity-campaign-provenance-conflict');
    } else {
      check(!existsSync(definition.ledgerPath), 'capacity-campaign-unclaimed-ledger');
      claim = claimValue(definition, 'prepared'); write(definition.claimPath, claim);
    }
    if (claim.phase === 'initialized') {
      check(existsSync(definition.ledgerPath), 'capacity-campaign-ledger-missing');
      readCapacityCampaignCheckpoint(definition.ledgerPath, definition, { storageFormat });
      return definition;
    }
    // A prepared claim has never authorized a run. Only the exact pristine
    // initial ledger can finish a crash interrupted initialization.
    if (storageFormat === 'append-v1') {
      const expected = genesis ?? initialState(definition);
      const store = openCapacityAppendStore(definition.ledgerPath, { kind: 'campaign', binding: capacityCampaignAppendBinding(definition),
        recoverDeadOwner, ...(!existsSync(definition.ledgerPath) ? { initialState: expected, initialWitness } : {}) });
      try { check(hash(store.read()) === hash(expected), 'capacity-campaign-initialization-conflict'); }
      finally { store.close(); }
    } else if (existsSync(definition.ledgerPath)) check(hash(readCapacityCampaignCheckpoint(definition.ledgerPath, definition)) === hash(initialState(definition)),
      'capacity-campaign-initialization-conflict');
    else write(definition.ledgerPath, initialState(definition));
    write(definition.claimPath, claimValue(definition, 'initialized'));
    return definition;
  } finally { release(); }
}

function binding(definition, value) {
  check(value?.runId === definition.runId && value.source === definition.source && digest(value.manifestDigest) &&
    value.bounds && typeof value.bounds === 'object' && !Array.isArray(value.bounds), 'capacity-campaign-run-binding');
  const bounds = structuredClone(value.bounds);
  check(Object.keys(bounds).length > 0 && Object.values(bounds).every(units => units && Object.keys(units).length > 0 &&
    Object.values(units).every(integer) && integer(units.costMicros) && units.costMicros > 0), 'capacity-campaign-request-bounds');
  return { runId: value.runId, source: value.source, manifestDigest: value.manifestDigest,
    bankPath: canonicalFile(value.bankPath), bounds };
}

export class CapacityCampaign {
  // Only an exact primitive proof preimage can reuse a previous hash result.
  // A new process starts empty and fully validates every row from disk again.
  #validatedProofs = new WeakMap();
  #validatedAppendRows = new WeakSet();
  #ackedKeys = new Set();
  constructor(definition, file = definition?.ledgerPath, { recoverDeadOwner = false, storageFormat } = {}) {
    this.definition = freeze(structuredClone(validateCapacityCampaignDefinition(definition)));
    check(definition.v === 1, 'capacity-campaign-continuation-prepaid-only');
    check(canonicalFile(file) === definition.ledgerPath, 'capacity-campaign-canonical-ledger-required');
    requireClaim(definition);
    check(existsSync(file), 'capacity-campaign-ledger-missing');
    check(storageFormat === undefined || storageFormat === 'append-v1', 'capacity-storage-format-unsupported');
    this.storageFormat = storageFormat;
    this.file = definition.ledgerPath;
    this.release = () => {};
    try {
      if (storageFormat === 'append-v1') {
        this.appendStore = openCapacityAppendStore(this.file, { kind: 'campaign', binding: capacityCampaignAppendBinding(definition), recoverDeadOwner });
        this.release = () => this.appendStore.close(); this.state = this.appendStore.read();
      } else {
        this.release = own(this.file + '.lock', recoverDeadOwner);
        this.state = readCapacityCampaignCheckpoint(this.file, definition);
      }
      this.validate(); this.verifyAppliedBank();
    }
    catch (error) { this.release(); throw error; }
  }
  validate() {
    const s = this.state, d = this.definition;
    check(s.v === 1 && s.definitionDigest === d.digest && s.ledgerPath === d.ledgerPath && ['open', 'stopped'].includes(s.status) &&
      integer(s.chargedCostMicros) && s.reservations && typeof s.reservations === 'object' && !Array.isArray(s.reservations),
    'capacity-campaign-ledger-invalid');
    if (s.run) check(hash(binding(d, s.run)) === hash(s.run), 'capacity-campaign-run-changed');
    const boundDigests = s.run ? Object.fromEntries(Object.entries(s.run.bounds).map(([endpoint, units]) => [endpoint, hash(units)])) : {};
    let sum = 0;
    for (const [key, row] of Object.entries(s.reservations)) {
      if (this.appendStore && this.#validatedAppendRows.has(row) && isCapacityAppendImmutableRow(row)) {
        check(s.run && key === `${row.opId}/${row.attempt}` && row.unitsDigest === boundDigests[row.endpoint] &&
          row.costMicros === s.run.bounds[row.endpoint]?.costMicros, 'capacity-campaign-reservation-invalid');
        sum += row.costMicros; continue;
      }
      check(s.run && key === `${row.opId}/${row.attempt}` && /^[A-Za-z0-9:/_-]{1,128}$/.test(row.opId) &&
        Number.isSafeInteger(row.attempt) && row.attempt >= 1 && row.attempt <= 3 && digest(row.fingerprint) &&
        row.unitsDigest === boundDigests[row.endpoint] && row.costMicros === s.run.bounds[row.endpoint]?.costMicros &&
        typeof row.bankApplied === 'boolean' && ['reserved', 'uncertain', 'done', 'rejected'].includes(row.status), 'capacity-campaign-reservation-invalid');
      const { proof, status, resultHash, bankApplied, ...identity } = row;
      const generated = Object.keys(row).sort().join() === generatedRowShape &&
        ['opId', 'endpoint', 'fingerprint', 'unitsDigest', 'proof'].every(name => typeof row[name] === 'string') &&
        Number.isSafeInteger(row.attempt) && Number.isSafeInteger(row.costMicros);
      const cached = generated ? this.#validatedProofs.get(row) : null;
      const reused = cached && proofFields.every((name, index) => row[name] === cached[index]);
      // Unknown identity fields retain their original canonical-hash contract;
      // merely adding a field cannot be hidden behind the known-field cache.
      check((reused || proof === hash({ definitionDigest: d.digest, runId: d.runId, ...identity })) &&
        (status !== 'done' || digest(resultHash)), 'capacity-campaign-reservation-proof');
      if (generated && !reused) this.#validatedProofs.set(row, proofFields.map(name => row[name]));
      if (this.appendStore && generated && isCapacityAppendImmutableRow(row)) this.#validatedAppendRows.add(row);
      sum += row.costMicros;
    }
    check(integer(sum) && sum === s.chargedCostMicros && sum <= d.financials.newOperationCapMicros,
      'capacity-campaign-reservations-corrupt');
  }
  persist({ bankWitness } = {}) {
    check(!this.closed, 'capacity-campaign-closed'); requireClaim(this.definition); this.validate();
    if (!this.appendStore) { write(this.file, this.state); return; }
    for (const key of this.#ackedKeys) check(this.state.reservations[key]?.bankApplied === true, 'capacity-append-ack-regressed');
    const added = Object.entries(this.state.reservations).filter(([key, row]) => row.bankApplied && !this.#ackedKeys.has(key)).map(([key]) => key);
    if (added.length) {
      check(bankWitness && hash([...bankWitness.keys].sort()) === hash([...added].sort()), 'capacity-append-ack-witness-required');
      this.#verifyBankWitness(bankWitness);
    } else check(bankWitness === undefined, 'capacity-append-unexpected-ack-witness');
    try {
      this.appendStore.write(this.state, added.length ? { witness: bankWitness } : {});
      for (const key of added) this.#ackedKeys.add(key);
      freezeCapacityAppendRows(this.state, 'campaign');
    } catch (error) { this.close(); throw error; }
  }
  bankEvidence(run = this.state.run, { metadataOnly = false } = {}) {
    check(run && this.storageFormat === 'append-v1', 'capacity-append-bank-binding-required');
    const readBank = metadataOnly ? readCapacityAppendEvidence : readCapacityAppendCheckpoint;
    return readBank(run.bankPath, { kind: 'bank', binding: { v: 1, kind: 'bank', source: run.source,
      manifestDigest: run.manifestDigest, runId: run.runId, campaignDigest: this.definition.digest } });
  }
  makeBankWitness(keys) {
    if (!this.appendStore) return undefined;
    const view = this.bankEvidence(this.state.run, { metadataOnly: true }); return { bank: view.receipt, keys: [...keys] };
  }
  #verifyBankWitness(witness, bank = null) {
    check(witness && Object.keys(witness).sort().join() === 'bank,keys' && Array.isArray(witness.keys) &&
      witness.keys.length > 0 && new Set(witness.keys).size === witness.keys.length, 'capacity-append-invalid-ack-witness');
    bank ??= this.bankEvidence(this.state.run, { metadataOnly: true });
    for (const key of witness.keys) {
      const row = this.state.reservations[key];
      check(row?.bankApplied === true, 'capacity-append-foreign-ack-witness');
      const operation = bank.at(witness.bank, ['operations', row.opId]);
      const proof = bank.at(witness.bank, ['campaignProofs', key]);
      this.requireBankAttempt({ operations: { [row.opId]: operation }, campaignProofs: { [key]: proof } }, row);
    }
  }
  verifyAppliedBank() {
    if (!this.state.run) return;
    // One coherent cold replay supplies every historical ACK check. Each at()
    // still checks its precise prefix and the live disk/HEAD guards.
    const bankView = this.appendStore ? this.bankEvidence() : null;
    const bank = bankView ? bankView.state : this.readBoundBank();
    check(bank.source === this.state.run.source && bank.digest === this.state.run.manifestDigest, 'capacity-campaign-bank-binding');
    for (const row of Object.values(this.state.reservations)) if (row.bankApplied) this.requireBankAttempt(bank, row);
    if (this.appendStore) {
      const covered = new Set();
      const bindingDigest = this.appendStore.receipt().bindingDigest;
      for (const record of this.appendStore.witnesses()) {
        this.#verifyBankWitness(record.witness, bankView);
        const receipt = { seq: record.seq, checksum: record.checksum, bindingDigest };
        for (const key of record.witness.keys) {
          const atAck = this.appendStore.at(receipt, ['reservations', key]);
          check(atAck?.bankApplied === true && !covered.has(key) && atAck.proof === this.state.reservations[key]?.proof,
            'capacity-append-ack-history-conflict');
          covered.add(key);
        }
      }
      for (const [key, row] of Object.entries(this.state.reservations)) if (row.bankApplied)
        check(covered.has(key), 'capacity-append-ack-witness-missing');
      this.#ackedKeys = covered;
    }
  }
  readBoundBank() {
    const run = this.state.run;
    check(run && existsSync(run.bankPath), 'capacity-campaign-bank-missing');
    const bank = this.appendStore ? this.bankEvidence(run).state : read(run.bankPath);
    check(bank.source === run.source && bank.digest === run.manifestDigest, 'capacity-campaign-bank-binding');
    return bank;
  }
  requireBankAttempt(bank, row) {
    const operation = bank.operations?.[row.opId];
    check(operation && operation.endpoint === row.endpoint && operation.fingerprint === row.fingerprint &&
      Number.isSafeInteger(operation.attempts) && operation.attempts >= row.attempt &&
      bank.campaignProofs?.[`${row.opId}/${row.attempt}`] === row.proof, 'capacity-campaign-applied-bank-regressed');
  }
  bindRun(value) {
    check(!this.closed, 'capacity-campaign-closed');
    const next = binding(this.definition, value);
    check(existsSync(next.bankPath), 'capacity-campaign-bank-missing');
    const bank = this.appendStore ? this.bankEvidence(next).state : read(next.bankPath);
    check(bank.digest === next.manifestDigest && bank.source === next.source, 'capacity-campaign-bank-binding');
    if (this.state.run) check(hash(this.state.run) === hash(next), 'capacity-campaign-run-already-bound');
    else {
      check(this.state.status === 'open' && bank.totals?.costMicros === 0 && Object.keys(bank.operations ?? {}).length === 0,
        'capacity-campaign-pristine-bank-required');
      this.state.run = next; this.persist();
    }
    return hash({ campaign: this.definition.digest, binding: next });
  }
  reserveAttempt({ runId, opId, attempt, endpoint, fingerprint, units }) {
    check(!this.closed && this.state.status === 'open', 'capacity-campaign-stopped');
    const run = this.state.run;
    check(run && runId === run.runId && /^[A-Za-z0-9:/_-]{1,128}$/.test(opId ?? '') &&
      Number.isSafeInteger(attempt) && attempt >= 1 && attempt <= 3 && digest(fingerprint) &&
      run.bounds[endpoint] && units && typeof units === 'object', 'capacity-campaign-attempt-binding');
    const unitsDigest = hash(units);
    check(unitsDigest === hash(run.bounds[endpoint]), 'capacity-campaign-attempt-binding');
    const key = `${opId}/${attempt}`, identity = { opId, attempt, endpoint, fingerprint,
      unitsDigest, costMicros: units.costMicros };
    const prior = this.state.reservations[key];
    if (prior) {
      const { proof, status, resultHash, bankApplied, ...previousIdentity } = prior;
      check(hash(previousIdentity) === hash(identity), 'capacity-campaign-attempt-conflict');
      return { proof, alreadyReserved: true };
    }
    check(this.state.chargedCostMicros + units.costMicros <= this.definition.financials.newOperationCapMicros,
      'capacity-campaign-budget-exhausted');
    const proof = hash({ definitionDigest: this.definition.digest, runId, ...identity });
    this.state.reservations[key] = { ...identity, proof, bankApplied: false, status: 'reserved', resultHash: null };
    this.state.chargedCostMicros += units.costMicros; this.persist();
    return { proof, alreadyReserved: false };
  }
  planCleanupSlots() {
    check(!this.closed, 'capacity-campaign-closed'); this.validate();
    const run = this.state.run, units = run?.bounds['operator.cleanup'];
    check(run && units && integer(units.costMicros) && units.costMicros > 0, 'capacity-campaign-cleanup-binding');
    const unitsDigest = hash(units), reservations = [], expected = new Map();
    let newReservations = 0, missingSeen = false;
    for (let slot = 0; slot < 650; slot++) {
      const identity = { opId: 'cleanup/' + slot, attempt: 1, endpoint: 'operator.cleanup',
        fingerprint: hash({ digest: run.manifestDigest, slot }), unitsDigest, costMicros: units.costMicros };
      const proof = hash({ definitionDigest: this.definition.digest, runId: this.definition.runId, ...identity });
      const row = { ...identity, proof }, key = identity.opId + '/1', previous = this.state.reservations[key];
      if (previous) check(!missingSeen && proofFields.every(name => previous[name] === row[name]) &&
        Object.keys(previous).sort().join() === generatedRowShape, 'capacity-campaign-cleanup-conflict');
      else { newReservations++; missingSeen = true; }
      expected.set(key, row); reservations.push(row);
    }
    for (const [key, row] of Object.entries(this.state.reservations)) if (row.opId.startsWith('cleanup/'))
      check(expected.has(key), 'capacity-campaign-cleanup-conflict');
    const addedCostMicros = newReservations * units.costMicros;
    check(integer(addedCostMicros) && integer(this.state.chargedCostMicros + addedCostMicros) &&
      this.state.chargedCostMicros + addedCostMicros <= this.definition.financials.newOperationCapMicros,
    'capacity-campaign-budget-exhausted');
    check(newReservations === 0 || this.state.status === 'open', 'capacity-campaign-stopped');
    return { reservations, newReservations, addedCostMicros };
  }
  reserveCleanupSlots() {
    const plan = this.planCleanupSlots();
    if (!plan.newReservations) return plan;
    const additions = Object.fromEntries(plan.reservations.filter(row => !this.state.reservations[row.opId + '/1'])
      .map(row => [row.opId + '/1', { ...row, bankApplied: false, status: 'reserved', resultHash: null }]));
    const previous = this.state;
    this.state = { ...previous, chargedCostMicros: previous.chargedCostMicros + plan.addedCostMicros,
      reservations: { ...previous.reservations, ...additions } };
    try { this.persist(); }
    catch (error) { this.state = previous; try { this.close(); } catch { /* Preserve the original unknown-write failure. */ } throw error; }
    return plan;
  }
  confirmCleanupSlots() {
    const plan = this.planCleanupSlots();
    check(plan.newReservations === 0, 'capacity-campaign-cleanup-not-funded');
    const bank = this.readBoundBank(), additions = {};
    for (const row of plan.reservations) {
      const key = row.opId + '/1', previous = this.state.reservations[key], operation = bank.operations?.[row.opId];
      this.requireBankAttempt(bank, previous);
      check(operation.attempts === 1 && operation.bucket === 'lifecycle' && operation.retryable === false,
        'capacity-campaign-cleanup-bank-conflict');
      if (!previous.bankApplied) additions[key] = { ...previous, bankApplied: true };
    }
    const newlyConfirmed = Object.keys(additions).length;
    if (newlyConfirmed) {
      const previous = this.state;
      this.state = { ...previous, reservations: { ...previous.reservations, ...additions } };
      try { this.persist({ bankWitness: this.makeBankWitness(Object.keys(additions)) }); }
      catch (error) { this.state = previous; try { this.close(); } catch { /* Preserve the original unknown-write failure. */ } throw error; }
    }
    return { confirmed: 650, newlyConfirmed };
  }
  confirmBankAttempt({ runId, opId, attempt, proof }) {
    check(!this.closed && runId === this.definition.runId, 'capacity-campaign-bank-confirmation-binding');
    const row = this.state.reservations[`${opId}/${attempt}`];
    check(row && row.proof === proof, 'capacity-campaign-bank-confirmation-conflict');
    this.requireBankAttempt(this.readBoundBank(), row);
    if (!row.bankApplied) {
      if (this.appendStore) this.state.reservations[`${opId}/${attempt}`] = { ...row, bankApplied: true };
      else row.bankApplied = true;
      this.persist({ bankWitness: this.makeBankWitness([`${opId}/${attempt}`]) });
    }
    return proof;
  }
  settleAttempt({ runId, opId, attempt, proof, status, resultHash = null }) {
    check(!this.closed && runId === this.definition.runId && ['uncertain', 'done', 'rejected'].includes(status) &&
      (resultHash === null || digest(resultHash)), 'capacity-campaign-settlement-binding');
    const row = this.state.reservations[`${opId}/${attempt}`];
    check(row && row.proof === proof && row.bankApplied && (status !== 'done' || digest(resultHash)) &&
      (row.status !== 'done' || status === 'done' && row.resultHash === resultHash), 'capacity-campaign-settlement-conflict');
    if (this.appendStore) this.state.reservations[`${opId}/${attempt}`] = { ...row, status, resultHash };
    else { row.status = status; row.resultHash = resultHash; }
    this.persist();
  }
  stop(reason = 'operator-stop') {
    check(!this.closed && typeof reason === 'string' && reason.length > 0 && reason.length <= 120, 'capacity-campaign-stop-reason');
    if (this.state.status !== 'stopped') { this.state.status = 'stopped'; this.state.stopReason = reason; this.persist(); }
  }
  summary() { return { campaignDigest: this.definition.digest, runId: this.definition.runId, status: this.state.status,
    bankPath: this.state.run?.bankPath ?? null,
    carriedOperationMicros: this.definition.financials.oldOperationMicros,
    carriedSetupMicros: this.definition.financials.oldSetupMicros, newSetupMicros: this.definition.financials.newSetupMicros,
    newOperationCapMicros: this.definition.financials.newOperationCapMicros,
    chargedCostMicros: this.state.chargedCostMicros, reservations: Object.keys(this.state.reservations).length,
    actualInvoiceVerified: false, liveAuthorized: false }; }
  close() { if (!this.closed) { this.closed = true; this.release(); } }
}
