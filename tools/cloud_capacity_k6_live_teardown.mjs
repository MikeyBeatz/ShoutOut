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
    const result = await teardownCapacityProject(scope, { directory, installation, ownership, port: management, escrow,
      billingAccountName, sourceMd5, cohort }, {
      createSession: (...args) => createCapacityTeardownSession(...args, { wait }),
      ...(!installation.private?.database ? { teardownData: teardownCapacityK6LiveEmptyBootstrap } : {}),
    });
    escrow.finish(); prepaid.finishCleanup(hash(result)); return { ...result, cleanupProofs: escrow.summary(),
      finance: prepaid.summary(), cleanupOwnsExtraFinancialReservations: false };
  } finally { await escrow.close(); }
}
