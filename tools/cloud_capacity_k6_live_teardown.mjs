// Reuse the proven teardown selectors/intents. This escrow journals only proof
// and uncertainty: live management already buys one cleanup ticket per socket.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { validateCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { validateCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { teardownCapacityProject } from './cloud_capacity_teardown.mjs';
import { teardownCapacityAuth } from './cloud_capacity_teardown_auth.mjs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read,
  ownCapacityCheckpoint as own } from './cloud_capacity_runner.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const authorize = (cap, prepaid, port) => {
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'cleanup', cleanup: true });
  validateCapacityK6LiveManagement(port, cap, prepaid);
};

export function createCapacityK6LiveCleanupEscrow(cap, prepaid, management, file = resolve(dirname(prepaid.fundingDefinition.ledgerPath), 'cleanup-escrow.json'), {
  recoverDeadOwner = false,
} = {}) {
  authorize(cap, prepaid, management);
  check(resolve(file) === resolve(dirname(prepaid.fundingDefinition.ledgerPath), 'cleanup-escrow.json'), 'capacity-live-cleanup-canonical-journal');
  const release = own(file + '.lock', recoverDeadOwner);
  let state, accepting = true, revoked = false, released = false, busy = false, closing;
  const pending = new Set(), inFlightProofs = new Set(), releaseOnce = () => { if (!released) { released = true; release(); } };
  const revoke = () => { accepting = false; revoked = true; releaseOnce(); };
  const persist = () => { check(!revoked && !released, 'capacity-live-cleanup-journal-closed');
    try { write(file, state); } catch (error) { revoke(); throw error; } };
  try {
    state = existsSync(file) ? read(file) : { v: 1, kind: 'capacity-live100-cleanup-proof-journal',
      definitionDigest: cap.definitionDigest, fundingDefinitionDigest: cap.fundingDefinitionDigest,
      source: cap.source, runId: cap.runId, slots: 650, next: 0, terminal: false, results: [] };
    check(state.v === 1 && state.kind === 'capacity-live100-cleanup-proof-journal' &&
      state.definitionDigest === cap.definitionDigest && state.fundingDefinitionDigest === cap.fundingDefinitionDigest &&
      state.source === cap.source && state.runId === cap.runId && state.slots === 650 &&
      Number.isInteger(state.next) && state.next >= 0 && state.next <= 650 && Array.isArray(state.results) && state.results.length === state.next &&
      typeof state.terminal === 'boolean' && new Set(state.results.map(row => row.proof)).size === state.results.length &&
      state.results.every(row => hex(row.proof) && ['uncertain', 'done'].includes(row.state) &&
        (row.resultHash === null || hex(row.resultHash)) && (row.inventoryProof === undefined || hex(row.inventoryProof)) &&
        (row.state !== 'done' || hex(row.resultHash))) && (!state.terminal || state.results.every(row => row.state === 'done')),
    'capacity-live-cleanup-journal-binding');
    if (!existsSync(file)) persist();
  } catch (error) { revoke(); throw error; }
  return {
    request(proof, send) {
      check(accepting && !revoked && !state.terminal && state.next < 650 && hex(proof) && typeof send === 'function' &&
        !busy && pending.size === 0 && !state.results.some(row => row.proof === proof), 'capacity-live-cleanup-proof-or-budget');
      authorize(cap, prepaid, management);
      const before = management.summary().requests;
      const row = { proof, state: 'uncertain', resultHash: null }; state.results.push(row); state.next++;
      persist(); // Durable intent precedes callback/socket; never allocates money.
      inFlightProofs.add(proof); busy = true;
      const work = (async () => {
        const reply = await send();
        const history = management.history(), operation = history[before];
        check(history.length === before + 1 && operation?.phase === 'cleanup' && operation.state === 'done' &&
          hash(operation.response) === hash(reply), 'capacity-live-cleanup-single-financed-request');
        row.resultHash = hash(reply); row.state = 'done'; persist(); return reply;
      })();
      pending.add(work); return work.finally(() => { pending.delete(work); inFlightProofs.delete(proof); busy = false; });
    },
    inspect(proof) { const row = state.results.find(row => row.proof === proof); return row ? { ...row } : null; },
    reconcile(proof, inventoryProof) {
      check(accepting && !revoked && hex(inventoryProof), 'capacity-live-cleanup-inventory-proof');
      const row = state.results.find(row => row.proof === proof);
      check(row && row.state === 'uncertain' && !inFlightProofs.has(proof), 'capacity-live-cleanup-reconcile-required');
      // Do not settle/refund the old financial unknown. Only a fresh inventory
      // can establish operational absence for the original proof journal row.
      row.resultHash = hash({ proof, inventoryProof, originalResponseUnknown: true });
      row.inventoryProof = inventoryProof; row.state = 'done'; persist();
    },
    finish() {
      check(accepting && !revoked && pending.size === 0 && state.results.every(row => row.state === 'done'),
        'capacity-live-cleanup-reconcile-required');
      if (!state.terminal) { state.terminal = true; persist(); }
    },
    remaining: () => state.terminal ? 0 : 650 - state.next,
    summary: () => ({ definitionDigest: state.definitionDigest, slots: 650, requests: state.next,
      uncertain: state.results.filter(row => row.state === 'uncertain').length, terminal: state.terminal,
      financialReservationsByEscrow: 0, managementOwnsFinancialTickets: true, closed: !accepting || revoked }),
    close() { if (!closing) { accepting = false; closing = (async () => {
      try { await Promise.allSettled([...pending]); } finally { releaseOnce(); }
    })(); } return closing; },
  };
}

// An installer may fail before receiving the original database UID. In that
// case only fresh complete absence is usable. Never adopt or delete an unknown
// present database, nor infer an empty Auth cohort from a missing local journal.
async function teardownCapacityK6LiveEmptyBootstrap(manifest, installation, _ownership, cohort, session, file) {
  check(!installation.private?.database && installation.source === manifest.source, 'capacity-live-bootstrap-original-database-proof');
  const project = await session.request('bootstrap-project', 'project', 'GET', '/v3/projects/256947301604');
  check(project.status === 200 && project.data?.projectId === 'shoutout-capacity-20261201' &&
    project.data.name === 'projects/256947301604' && project.data.state === 'ACTIVE', 'capacity-live-bootstrap-project-proof');
  const databases = await session.request('bootstrap-databases', 'firestore', 'GET', '/v1/projects/shoutout-capacity-20261201/databases');
  check(databases.status === 200 && Array.isArray(databases.data?.databases ?? []) &&
    (databases.data.databases ?? []).length === 0 && !(databases.data.unreachable ?? []).length,
  'capacity-live-bootstrap-unknown-present-database');
  const auth = await teardownCapacityAuth(manifest, cohort, session, file + '.auth');
  check(auth.complete && auth.identitiesAbsent, 'capacity-live-bootstrap-auth-absence');
  return { complete: true, manifestDigest: manifest.digest, databaseAbsent: true, identitiesAbsent: true,
    partialBootstrap: true, documentsObserved: 0, priorInventoryAvailable: false,
    ownershipDigest: hash({ digest: manifest.digest, project: project.data, databaseList: databases.data, auth }) };
}

function verifyDeletedBootstrapInventory(cap, prepaid, inventory) {
  const original = inventory.response?.data;
  check(hash(inventory) === prepaid.definition.evidence.inventoryDigest && inventory.response?.status === 200 &&
    original?.projectId === cap.projectId && original.name === 'projects/' + cap.projectNumber &&
    original.state === 'DELETE_REQUESTED' && typeof original.deleteTime === 'string' && Number.isFinite(Date.parse(original.deleteTime)) &&
    ['createTime', 'updateTime'].every(key => original[key] === undefined || typeof original[key] === 'string' && Number.isFinite(Date.parse(original[key]))),
  'capacity-live-no-mutation-original-inventory');
  return original;
}

// Select before any new socket, rather than trying the zero-mutation path and
// catching its rejection. Accepted restoration/billing/service mutations need
// the normal fresh data/Auth/resource audit. Unpaired or ambiguous work cannot
// choose either path merely because the database journal is still missing.
function hasNoMutationBootstrapHistory(cap, prepaid, management) {
  const history = management.history(), finance = prepaid.summary(), resources = management.resources(),
    endpoints = { bootstrap: 'operator.install', cleanup: 'operator.cleanup', preparation: 'operator.inspect',
      seededReadiness: 'operator.inspect', 'monitoring-shared': 'operator.inspect', recovery: 'operator.inspect' };
  check(finance.issuedWorkTicketsKnown === true && finance.issuedWorkTickets === history.filter(row => row.phase !== 'cleanup').length &&
    finance.issuedCleanupTickets === history.filter(row => row.phase === 'cleanup').length &&
    Object.entries(finance.phaseCounts).every(([phase, value]) => Number.isSafeInteger(value.issued) &&
      value.issued === history.filter(row => row.phase === phase).length) &&
    history.every(row => Object.hasOwn(endpoints, row.phase) && row.endpoint === endpoints[row.phase]),
  'capacity-live-no-mutation-history-required');
  const noMutation = Object.entries(finance.phaseCounts).every(([phase, value]) => ['bootstrap', 'cleanup'].includes(phase) || value.issued === 0) &&
    history.every(row => row.method === 'GET' &&
      (row.api === 'project' && row.path === '/v3/projects/' + cap.projectNumber ||
       row.api === 'billing' && row.path === '/v1/projects/' + cap.projectId + '/billingInfo')) &&
    ['buckets', 'builds', 'sources'].every(key => Array.isArray(resources[key]) && resources[key].length === 0);
  if (noMutation) return true;
  const readOnly = row => row.method === 'GET' || row.method === 'POST' &&
    (/:(?:getIamPolicy|batchGet|runQuery|listCollectionIds)$/.test(row.path) || row.api === 'logging' && row.path === '/v2/entries:list');
  const mutations = history.filter(row => !readOnly(row)), accepted = row => row.state === 'done' &&
    row.response?.status >= 200 && row.response.status < 300 && !row.response.data?.error,
    rejected = row => row.state === 'done' && row.response?.status >= 400 && row.response.status < 500 && row.response.status !== 408;
  // A later explicit403 must not strand an earlier accepted restore/billing
  // change. An unknown/timeout mutation still cannot select general cleanup.
  check(mutations.some(accepted) && mutations.every(row => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(row.method) &&
    (accepted(row) || rejected(row))),
  'capacity-live-no-mutation-history-required');
  return false;
}

// A run that never restored its already-deleted project owns no new resources.
// This proves that narrow fact, not current database/Auth absence through APIs
// that are unavailable while the project remains DELETE_REQUESTED.
async function teardownCapacityK6LiveNoMutationBootstrap(cap, prepaid, management, escrow, scope, directory, inventory, wait) {
  const original = verifyDeletedBootstrapInventory(cap, prepaid, inventory), history = management.history();
  const session = createCapacityTeardownSession(scope, management, escrow, resolve(directory, 'teardown-transport.json'), { wait });
  const project = await session.request('no-mutation-project', 'project', 'GET', '/v3/projects/' + cap.projectNumber), fresh = project.data;
  check(project.status === 200 && fresh?.projectId === original.projectId && fresh.name === original.name &&
    fresh.state === 'DELETE_REQUESTED' && fresh.deleteTime === original.deleteTime &&
    ['createTime', 'updateTime'].every(key => fresh[key] === undefined || fresh[key] === original[key]),
  'capacity-live-no-mutation-project-changed');
  const billing = await session.request('no-mutation-billing', 'billing', 'GET', '/v1/projects/' + cap.projectId + '/billingInfo');
  check(billing.status === 200 && billing.data?.billingEnabled === false && !billing.data.billingAccountName,
    'capacity-live-no-mutation-billing-enabled');
  const result = { complete: true, manifestDigest: scope.digest, noMutationBootstrap: true,
    ownedRunCreatedZero: true, currentDatabaseAbsenceVerified: false, currentAuthAbsenceVerified: false,
    physicalProjectDeletionComplete: false, projectState: 'DELETE_REQUESTED', billingDisabledVerified: true,
    delayedChargesPossible: true, originalInventoryDigest: hash(inventory), originalHistoryDigest: hash(history),
    observedProjectDigest: hash(fresh), observedBillingDigest: hash(billing.data),
    source: cap.source, runId: cap.runId, definitionDigest: cap.definitionDigest };
  write(resolve(directory, 'teardown-no-mutation-bootstrap.json'), result);
  return result;
}

export async function runCapacityK6LiveTeardown(cap, prepaid, { directory, installation, ownership, management,
  billingAccountName, sourceMd5 = null, cohort = null, serverEnvelopeDigest,
} = {}, { wait = ms => new Promise(ok => setTimeout(ok, ms)), recoverDeadOwner = false } = {}) {
  authorize(cap, prepaid, management);
  check(resolve(directory ?? '') === dirname(prepaid.fundingDefinition.ledgerPath) &&
    installation?.source === cap.source && typeof wait === 'function', 'capacity-live-teardown-bound-directory');
  const appId = installation.private?.appId;
  const envelopeFile = resolve(directory, 'server-envelope.json');
  const savedEnvelope = existsSync(envelopeFile) ? read(envelopeFile) : null;
  if (savedEnvelope) {
    check(savedEnvelope.run?.appId === appId && (serverEnvelopeDigest === undefined || serverEnvelopeDigest === savedEnvelope.run.digest),
      'capacity-live-teardown-envelope-journal');
    serverEnvelopeDigest = savedEnvelope.run.digest;
  }
  check(serverEnvelopeDigest === undefined || appId && hex(serverEnvelopeDigest), 'capacity-live-teardown-app-proof');
  const scope = createCapacityK6LiveScope(cap, prepaid, serverEnvelopeDigest === undefined ? {} : { appId, serverEnvelopeDigest });
  if (savedEnvelope) check(hash(savedEnvelope.run) === hash(scope.expectedRun), 'capacity-live-teardown-immutable-envelope');
  ownership ??= { digest: scope.digest, users: [...scope.uids], paths: [] };
  check(ownership.digest === scope.digest && ownership.users?.length === 100 && ownership.users.every(uid => scope.uids.includes(uid)),
    'capacity-live-teardown-owned-cohort');
  const escrow = createCapacityK6LiveCleanupEscrow(cap, prepaid, management, undefined, { recoverDeadOwner });
  try {
    const inventoryFile = resolve(directory, 'inventory.json'), inventory = !installation.private?.database && existsSync(inventoryFile) ? read(inventoryFile) : null;
    let noMutation = false;
    if (inventory?.response?.data?.state === 'DELETE_REQUESTED') {
      verifyDeletedBootstrapInventory(cap, prepaid, inventory);
      noMutation = hasNoMutationBootstrapHistory(cap, prepaid, management);
    }
    const result = noMutation
      ? await teardownCapacityK6LiveNoMutationBootstrap(cap, prepaid, management, escrow, scope, directory, inventory, wait)
      : await teardownCapacityProject(scope, { directory, installation, ownership, port: management, escrow,
      billingAccountName, sourceMd5, cohort }, {
      createSession: (...args) => createCapacityTeardownSession(...args, { wait }),
      ...(!installation.private?.database ? { teardownData: teardownCapacityK6LiveEmptyBootstrap } : {}),
    });
    escrow.finish(); prepaid.finishCleanup(hash(result)); return { ...result, cleanupProofs: escrow.summary(),
      finance: prepaid.summary(), cleanupOwnsExtraFinancialReservations: false };
  } finally { await escrow.close(); }
}
