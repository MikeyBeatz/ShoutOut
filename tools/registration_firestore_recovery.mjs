// Local rehearsal only. The administrator model is independent of Firestore
// client reads. Neither entry point takes credentials or opens a connection.
import {join} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {kind, rehearseEnforcement, restoreEnforcement} from './registration_enforcement.mjs';
import {nativeModeResource} from './registration_native_window.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {digest} from './registration_protection_state.mjs';

function check(ok, reason) {
  if (!ok) throw Error('firestore-rehearsal-' + reason);
}

// Keep the plan (only hashes, modes and fixed DEV identifiers) alongside the
// receipt. The second session needs the independently retained run ID, plan
// digest and operator digest. It cannot change the approved baseline.
async function session(options, recovering) {
  const {allowedRoot, operator, runId, planDigest, model, exclusive} = options;
  const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  check(exclusive === true && (!recovering || options.originalStopped === true) &&
    typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId) &&
    model?.kind === kind && typeof model.verifyOperator === 'function' &&
    hash(planDigest) && hash(operator), 'binding');
  const file = join(allowedRoot, 'firestore-rehearsal-' + runId + '.json');
  const store = openRegistrationJournal(file, {allowedRoot, recover:recovering});
  try {
    const saved = store.load();
    check(recovering ? saved !== null : saved === null, recovering ? 'missing' : 'restore-only');
    const plan = recovering ? saved.plan : structuredClone(options.plan);
    check(plan?.field === 'firestore' && digest(plan) === planDigest, 'plan');
    const journal = {
      load() {
        const entry = store.load();
        if (entry === null) return null;
        const value = {operator, plan, receipt:entry.receipt};
        check(same(entry, {...value, checksum:digest(value)}), 'receipt');
        return entry.receipt;
      },
      async save(receipt) {
        // A failed admin check here is still safely before the restore intent.
        // Once the intent is durable the dispatch path requires no further I/O.
        if (receipt.phase === 'restoring') await verifyOperator();
        const value = {operator, plan, receipt};
        await store.save({...value, checksum:digest(value)});
      },
    };
    async function verifyOperator() {
      check(await model.verifyOperator() === operator && model.kind === kind, 'operator');
    }
    const {name, mask} = nativeModeResource('firestore');
    const admin = {
      kind,
      async read() {
        await verifyOperator();
        return model.read();
      },
      async patch(command) {
        const {etag, enforcementMode} = command.body;
        const restoring = enforcementMode === plan.baseline.firestore.mode;
        check((restoring || (!recovering && enforcementMode === 'ENFORCED')) &&
          same(command, {name, updateMask:mask, body:{name, etag, enforcementMode}}), 'command');
        if (!restoring) await verifyOperator();
        const receipt = journal.load();
        check(receipt.phase === (restoring ? 'restoring' : 'starting') &&
          digest(etag) === (restoring ? receipt.revision : plan.baseline.firestore.revision), 'revision');
        if (!restoring) options.signal?.throwIfAborted();
        return model.patch(command);
      },
    };
    const ctx = {plan, planDigest, runId, exclusive, journal, model:admin};
    if (recovering) {
      await restoreEnforcement(ctx);
    } else {
      const {evidence, signal, verifyOperations} = options;
      await rehearseEnforcement({...ctx, evidence, signal, verifyOperations});
    }
    const {checksum, phase} = journal.load();
    check(phase === 'closed', 'open');
    return {kind, runId, checksum, phase, authorizesLiveChanges:false};
  } finally {
    store.close();
  }
}

export const rehearseFirestore = options => session(options, false);
export const restoreFirestore = options => session(options, true);
