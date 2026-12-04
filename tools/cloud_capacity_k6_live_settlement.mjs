// Explicit model settlement for a fully evidenced, zero-mutation stopped run.
// It changes no original evidence, reservation, claim, deadline or invoice.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, openSync, writeFileSync,
  fsyncSync, closeSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { runnerDigest as hash, readCapacityCheckpoint as read, ownCapacityCheckpoint as own } from './cloud_capacity_runner.mjs';

export const capacityK6LiveSettlementApproval = 'call_247de1b0526144ba837865bbbce655c9';
const source = 'e38e97563d70a3312710981c1b7c6330e434037b', repair = '11f51922e08abf70cf9634d4fff1a72e14bfb8de';
const p = 'shoutout-capacity-20261201', n = '256947301604', credit = 259785743, setup = 115000000;
const financials = Object.freeze({ grossMicros: 1000000000, taxBasisPoints: 2100, reserveBasisPoints: 3000,
  oldOperationMicros: 16902903, oldSetupMicros: setup, newSetupMicros: setup, newOperationCapMicros: 330000000 });
const check = (ok, code) => { if (!ok) throw Error('capacity-live-settlement-' + code); };
const integer = x => Number.isSafeInteger(x) && x >= 0;
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const keys = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join() === [...names].sort().join();
const freeze = value => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value); };
const fileHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
function canonical(file) {
  check(typeof file === 'string' && file && !/^[a-z][a-z0-9+.-]*:\/\//i.test(file) && !/^[/\\]{2}/.test(file), 'local-path');
  const resolved = resolve(file), actual = existsSync(resolved) ? realpathSync(resolved) : resolve(realpathSync(dirname(resolved)), resolved.slice(dirname(resolved).length + 1));
  check(actual === resolved, 'canonical-path'); return actual;
}
function snapshot(file, sealed = true) {
  file = canonical(file); check(lstatSync(file).isFile() && !lstatSync(file).isSymbolicLink(), 'regular-evidence');
  const bytes = readFileSync(file), sha256 = createHash('sha256').update(bytes).digest('hex');
  return { proof: { path: file, sha256 }, value: sealed ? read(file) : JSON.parse(bytes.toString('utf8')) };
}
function digestValue(value) { const { digest, ...body } = value ?? {}; check(hex(digest) && hash(body) === digest, 'definition-hash'); }
function verifyOldEvidence(oldEvidence) {
  check(keys(oldEvidence, ['bank', 'outcome', 'buildCost', 'pricing']), 'old-evidence');
  const values = {};
  for (const [name, item] of Object.entries(oldEvidence)) {
    check(keys(item, ['path', 'sha256']) && hex(item.sha256), 'old-evidence-shape');
    const actual = snapshot(item.path); check(actual.proof.sha256 === item.sha256, 'old-evidence-changed'); values[name] = actual.value;
  }
  check(values.bank.status === 'stopped' && values.bank.preflightRecovery && values.bank.totals?.costMicros === 16902903 &&
    values.outcome.oneRecoveryWindowConsumed === true && values.outcome.originalStopAndReservationsPreserved === true &&
    values.outcome.reservations?.costMicros === 16902903 && values.outcome.cleanup?.complete === true &&
    values.pricing.setupReserveCzk === 115 && values.pricing.grossApprovalCzk === 1000 && values.pricing.planningTaxFraction === .21 &&
    Object.keys(values.buildCost.builds ?? {}).length === 8 && Object.values(values.buildCost.builds).every(x => Number.isFinite(x.czkUpper) && x.czkUpper >= 0) &&
    Object.values(values.buildCost.builds).reduce((sum, x) => sum + x.czkUpper, 0) <= 50, 'old-financial-model');
}

export function createCapacityK6LiveSettlement({ directory } = {}) {
  directory = canonical(directory); check(lstatSync(directory).isDirectory(), 'prior-directory');
  const proofs = {}, values = {};
  for (const name of ['definition', 'release', 'inventory', 'outcome', 'cleanup-outcome', 'cleanup-execution',
    'campaign', 'management', 'cleanup-escrow', 'teardown-no-mutation-bootstrap']) {
    const row = snapshot(resolve(directory, name + '.json')); proofs[name] = row.proof; values[name] = row.value;
  }
  for (const [name, file] of [['firstAttempt', 'live100-first-attempt-evidence.json'], ['cleanupCI', 'live100-cleanup-full-ci-verified.json']]) {
    const row = snapshot(resolve(dirname(directory), file), false); proofs[name] = row.proof; values[name] = row.value;
  }
  const d = values.definition, f = d.fundingDefinition, first = values.firstAttempt, release = values.release,
    outcome = values['cleanup-outcome'], execution = values['cleanup-execution'], ledger = values.campaign,
    management = values.management, escrow = values['cleanup-escrow'], ci = values.cleanupCI, original = values.outcome,
    noMutation = values['teardown-no-mutation-bootstrap'], inventory = values.inventory;
  digestValue(d); digestValue(f); digestValue(f.campaignDefinition);
  check(d.kind === 'capacity-live-k6-funding-definition' && d.source === source && f.source === source &&
    d.fundingDefinitionDigest === f.digest && f.kind === 'capacity-local-prepaid-definition' &&
    d.approval === 'call_f459414217984b0d98c84aea5306a827' && d.target?.projectId === p && d.target.projectNumber === n &&
    d.target.region === 'europe-west3' && f.chargedCostMicros === credit && f.totals?.costMicros === credit &&
    f.totals.reads === 10541850 && f.totals.indexReadBatches === 12093 && hash(f.financials) === hash(financials) &&
    hash(f.campaignDefinition.financials) === hash(financials) && d.allocationDigest === f.allocationDigest &&
    f.allocationDigest === hash(f.allocations) && d.runId === f.runId && d.profileDigest === f.profileDigest,
  'original-definition');
  verifyOldEvidence(f.campaignDefinition.oldEvidence);
  const claimPath = canonical(f.claimPath), expectedClaim = canonical(f.campaignDefinition.oldEvidence.bank.path) + '.campaign-claim';
  check(claimPath === expectedClaim && canonical(f.ledgerPath) === resolve(directory, 'campaign.json') &&
    f.campaignDefinition.claimPath === claimPath && f.campaignDefinition.ledgerPath === f.ledgerPath, 'canonical-funding');
  const claimRow = snapshot(claimPath), claim = claimRow.value; proofs.claim = claimRow.proof;
  check(first.kind === 'capacity-first-attempt-frozen-proof' && first.source === source && first.runId === d.runId &&
    first.workloadRequests === 0 && first.managementRequests === 2 && first.managementMutations === 0 &&
    first.issuedCleanupTickets === 1 && first.reservedMicros === credit && first.stopped === true && first.measuredAccepted === false &&
    keys(first.hashes, ['definition.json', 'release.json', 'inventory.json', 'outcome.json']) &&
    Object.entries(first.hashes).every(([name, sha]) => proofs[name.replace(/\.json$/, '')]?.sha256 === sha), 'frozen-first-attempt');
  check(release.commit === source && release.dirty === '' && release.ci?.headSha === source && release.ci.status === 'completed' &&
    release.ci.conclusion === 'success' && d.evidence?.ci?.headSha === source && d.evidence.ci.mode === 'full' &&
    d.evidence.ci.url.endsWith('/47314217015') && hash({ ...release.ci, mode: 'full', url: d.evidence.ci.url }) === d.evidence.ciEvidenceDigest &&
    ci.verified === true && ci.fullMode === true && ci.actualHeadSha === repair && ci.runId === 47321672693 && ci.conclusion === 'success' &&
    execution.source === repair && execution.fundingSource === source && execution.definitionDigest === d.digest &&
    execution.cleanupOnly === true && execution.changedCleanupExecutor === true && execution.noNewWorkAuthorized === true &&
    execution.ci?.headSha === repair && execution.ci.status === 'completed' && execution.ci.conclusion === 'success' &&
    execution.executorCIUrl.endsWith('/47321672693') && outcome.execution?.source === repair &&
    outcome.execution.fundingSource === source && outcome.execution.cleanupOnly === true && outcome.execution.noNewWorkAuthorized === true,
  'source-ci');
  const reservation = ledger.reservation, ack = hash({ v: 1, kind: 'capacity-prepaid-full-ack', definitionDigest: f.digest,
    allocationDigest: f.allocationDigest, reservationProof: ledger.reservationProof, chargedCostMicros: credit });
  check(ledger.v === 1 && ledger.kind === 'capacity-prepaid-ledger' && ledger.status === 'cleaned' && ledger.definitionDigest === f.digest &&
    ledger.reservationProof === hash(reservation) && ledger.ackProof === ack && claim.ackProof === ack &&
    claim.reservationProof === ledger.reservationProof && claim.definitionDigest === f.digest && claim.phase === 'claimed' &&
    keys(claim, ['v', 'kind', 'definitionDigest', 'ledgerPath', 'allocationDigest', 'phase', 'reservationProof', 'ackProof', 'claimedAt']) &&
    claim.v === 1 && claim.kind === 'capacity-prepaid-provenance' && claim.ledgerPath === f.ledgerPath &&
    claim.allocationDigest === f.allocationDigest && claim.claimedAt === ledger.claimedAt &&
    integer(claim.claimedAt) && reservation.v === 1 && reservation.source === source && reservation.definitionDigest === f.digest &&
    reservation.runId === d.runId && reservation.profileDigest === d.profileDigest && reservation.campaignDigest === f.campaignDigest &&
    reservation.allocationDigest === f.allocationDigest && reservation.ledgerPath === f.ledgerPath && reservation.claimPath === claimPath &&
    reservation.chargedCostMicros === credit && hash(reservation.financials) === hash(financials) && hash(reservation.totals) === hash(f.totals) &&
    integer(first.fundedAt) && first.deadlineAt === first.fundedAt + 1800000 && reservation.fundedAt === first.fundedAt &&
    original.funding?.fundedAt === first.fundedAt && original.funding.chargedCostMicros === credit &&
    ledger.stopReason === 'capacity-live100-setup-http-403' && original.funding.stopReason === ledger.stopReason, 'funding-ack');
  const rows = management.requests, expected = [
    ['live-setup/0/project', 'bootstrap', 'project', '/v3/projects/' + n, 403],
    ['teardown/0/bootstrap-project', 'cleanup', 'project', '/v3/projects/' + n, 403],
    ['teardown/1/no-mutation-project', 'cleanup', 'project', '/v3/projects/' + n, 200],
    ['teardown/2/no-mutation-billing', 'cleanup', 'billing', `/v1/projects/${p}/billingInfo`, 200],
  ];
  check(management.source === source && management.definitionDigest === d.digest && Array.isArray(rows) && rows.length === 4 &&
    rows.every((r, i) => r.id === expected[i][0] && r.phase === expected[i][1] && r.api === expected[i][2] && r.path === expected[i][3] &&
      r.method === 'GET' && r.state === 'done' && r.response?.status === expected[i][4] &&
      r.endpoint === (i === 0 ? 'operator.install' : 'operator.cleanup') &&
      r.fingerprint === hash({ service: r.api, method: 'GET', path: r.path, body: null }) &&
      integer(r.startedAt) && integer(r.completedAt) && r.completedAt >= r.startedAt &&
      (i === 0 || r.startedAt >= rows[i - 1].completedAt)) &&
    hash(management.resources) === hash({ buckets: [], builds: [], sources: [] }) && hash(management.operations) === hash([]), 'four-readonly-requests');
  const finance = outcome.funding, phases = finance?.phaseCounts;
  check(outcome.source === source && outcome.runId === d.runId && outcome.definitionDigest === d.digest && outcome.measuredAccepted === false &&
    outcome.failure === 'capacity-live100-requested-cleanup' && outcome.evaluation === null && outcome.identity === null && outcome.serverAdmission === null &&
    finance.status === 'cleaned' && finance.acknowledged === true && finance.fundedAt === first.fundedAt && finance.deadlineAt === first.deadlineAt &&
    finance.chargedCostMicros === credit && finance.issuedWorkTicketsKnown === true && finance.issuedWorkTickets === 1 &&
    finance.issuedCleanupTickets === 3 && finance.unresolvedCleanupTickets === 0 && phases &&
    Object.entries(phases).every(([phase, row]) => row.issued === (phase === 'bootstrap' ? 1 : phase === 'cleanup' ? 3 : 0)) &&
    phases.bootstrap?.issued === 1 && phases.cleanup?.issued === 3 && escrow.slots === 650 && escrow.next === 3 && escrow.terminal === true &&
    escrow.definitionDigest === d.digest && escrow.fundingDefinitionDigest === f.digest && escrow.source === source && escrow.runId === d.runId &&
    Array.isArray(escrow.results) && escrow.results.length === 3 && escrow.results.every(r => r.state === 'done' && hex(r.proof) && hex(r.resultHash)) &&
    new Set(escrow.results.map(r => r.proof)).size === 3 &&
    hash(ledger.cleanupIssued) === hash({ '["cleanup","operator.cleanup",null]': 3 }) &&
    hash(ledger.cleanupSettlements) === hash(Object.fromEntries([1, 2, 3].map(i => ['["cleanup","operator.cleanup",null]/' + i, 'done']))) &&
    ledger.outcome?.issuedTickets === 1 && ledger.outcome.settledTickets === 1 && ledger.outcome.uncertainTickets === 0 &&
    Object.entries(ledger.outcome.phaseCounts).every(([k, v]) => v === (k === 'bootstrap' ? 1 : 0)), 'no-other-tickets');
  const project = rows[2].response.data, billing = rows[3].response.data, prior = inventory.response?.data;
  check(inventory.response?.status === 200 && prior?.projectId === p && prior.name === 'projects/' + n && prior.state === 'DELETE_REQUESTED' &&
    typeof prior.deleteTime === 'string' && project?.projectId === p && project.name === prior.name && project.state === prior.state &&
    project.deleteTime === prior.deleteTime && ['createTime', 'updateTime'].every(k => project[k] === undefined || project[k] === prior[k]) &&
    billing?.projectId === p && billing.billingEnabled === false && !billing.billingAccountName &&
    noMutation.source === source && noMutation.runId === d.runId && noMutation.definitionDigest === d.digest &&
    noMutation.projectState === project.state && outcome.cleanup?.projectState === project.state &&
    noMutation.originalInventoryDigest === hash(inventory) && noMutation.originalHistoryDigest === hash(rows.slice(0, 2)) &&
    noMutation.observedProjectDigest === hash(project) && noMutation.observedBillingDigest === hash(billing) &&
    ['complete', 'noMutationBootstrap', 'ownedRunCreatedZero', 'billingDisabledVerified'].every(k => noMutation[k] === true && outcome.cleanup?.[k] === true) &&
    ['currentDatabaseAbsenceVerified', 'currentAuthAbsenceVerified', 'physicalProjectDeletionComplete'].every(k => noMutation[k] === false && outcome.cleanup?.[k] === false) &&
    outcome.cleanup?.cleanupOwnsExtraFinancialReservations === false && outcome.cleanup.finance?.status === 'cleaned', 'cleanup-evidence');
  const canonicalPath = claimPath + '.zero-mutation-settlement';
  const value = { v: 1, kind: 'capacity-live100-zero-mutation-settlement-definition', approval: capacityK6LiveSettlementApproval,
    localOnly: true, liveAuthorized: false, actualInvoiceVerified: false, directory, canonicalPath,
    canonicalClaimPath: claimPath, successorClaimPath: canonicalPath + '.continuation-claim',
    prior: { source, cleanupSource: repair, runId: d.runId, definitionDigest: d.digest, fundingDefinitionDigest: f.digest,
      fundedAt: first.fundedAt, deadlineAt: first.deadlineAt, reservedMicros: credit },
    financials: { ...financials }, operationCreditMicros: credit, setupTransferMicros: setup,
    oldEvidence: structuredClone(f.campaignDefinition.oldEvidence), evidence: proofs };
  return freeze({ ...value, digest: hash(value) });
}

export function validateCapacityK6LiveSettlement(definition) {
  digestValue(definition); const current = createCapacityK6LiveSettlement({ directory: definition.directory });
  check(current.digest === definition.digest, 'evidence-changed'); return current;
}
function receiptFor(definition, phase, createdAt) {
  return { v: 1, kind: 'capacity-live100-zero-mutation-settlement', approval: capacityK6LiveSettlementApproval,
    phase, definitionDigest: definition.digest, definition, createdAt,
    operationCreditMicros: credit, setupTransferMicros: setup, oneUse: true, originalFilesChanged: false };
}
function validateReceipt(receipt, definition, complete = false) {
  check(receipt && integer(receipt.createdAt) && ['prepared', 'complete'].includes(receipt.phase) &&
    (!complete || receipt.phase === 'complete') && hash(receipt) === hash(receiptFor(definition, receipt.phase, receipt.createdAt)), 'receipt-conflict');
}
function durableWrite(file, value) {
  const temporary = file + '.tmp', bytes = JSON.stringify({ ...value, checksum: hash(value) });
  const fd = openSync(temporary, 'wx');
  try { writeFileSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(temporary, file);
  const sealed = openSync(file, 'r+'); try { fsyncSync(sealed); } finally { closeSync(sealed); }
}

export function initializeCapacityK6LiveSettlement(definition, { recoverDeadOwner = false } = {}) {
  definition = validateCapacityK6LiveSettlement(definition);
  const file = definition.canonicalPath, release = own(file + '.lock', recoverDeadOwner);
  try {
    // Validate again after obtaining exclusive ownership. No new directory or
    // copied definition can create a second canonical credit or successor.
    definition = validateCapacityK6LiveSettlement(definition);
    check(!existsSync(file + '.tmp'), 'unknown-temporary-write');
    let receipt;
    if (existsSync(file)) { receipt = read(file); validateReceipt(receipt, definition); }
    else {
      check(!existsSync(definition.successorClaimPath) && !existsSync(definition.successorClaimPath + '.lock'), 'successor-without-receipt');
      receipt = receiptFor(definition, 'prepared', Date.now()); durableWrite(file, receipt);
    }
    if (receipt.phase === 'prepared') {
      check(!existsSync(definition.successorClaimPath) && !existsSync(definition.successorClaimPath + '.lock'), 'prepared-already-used');
      receipt = receiptFor(definition, 'complete', receipt.createdAt); durableWrite(file, receipt);
    }
    const actual = read(file); validateReceipt(actual, definition, true);
    // A previous caller may have lost the acknowledgement immediately after
    // rename. Do not return an ACK until the existing complete file is synced.
    const sealed = openSync(file, 'r+'); try { fsyncSync(sealed); } finally { closeSync(sealed); }
    return freeze({ canonicalPath: file, digest: hash(actual) });
  } finally { release(); }
}

export function inspectCapacityK6LiveSettlement(reference) {
  check(keys(reference, ['canonicalPath', 'digest']) && hex(reference.digest), 'reference');
  const file = canonical(reference.canonicalPath); check(!existsSync(file + '.tmp'), 'unknown-temporary-write');
  const receipt = read(file), definition = validateCapacityK6LiveSettlement(receipt.definition);
  check(file === definition.canonicalPath && hash(receipt) === reference.digest, 'canonical-reference'); validateReceipt(receipt, definition, true);
  return freeze({ reference: { canonicalPath: file, digest: reference.digest }, definition, complete: true,
    canonicalClaimPath: definition.canonicalClaimPath, successorClaimPath: definition.successorClaimPath,
    oldEvidence: definition.oldEvidence, financials: definition.financials,
    operationCreditMicros: credit, setupTransferMicros: setup });
}
