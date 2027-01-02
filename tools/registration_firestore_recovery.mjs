// Shared persistence, separate receipt types. No client reads or credentials.
import {join} from 'node:path';
import {openSync, closeSync, fsyncSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {devAuthKind, devFirestoreKind, kind as localKind, rehearseEnforcement, restoreEnforcement} from './registration_enforcement.mjs';
import {NativeChangeNotSent, nativeModeResource} from './registration_native_window.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {digest} from './registration_protection_state.mjs';

// Keep the plan (only hashes, modes and fixed DEV identifiers) alongside the
// receipt. The second session needs the independently retained run ID, plan
// digest and operator digest. It cannot change the approved baseline.
export const devReceipt = 'firestore-window-v1.json';
export const authReceipt = 'auth-window-v1.json';

function openSlot(file, allowedRoot, recover) {
  // Serialize acquisition, including the dead-PID check and removal. Never
  // automatically remove a stale opening lock on a different VM.
  const opening = openRegistrationJournal(file + '.open.json', {allowedRoot});
  try { return openRegistrationJournal(file, {allowedRoot, recover}); }
  finally { opening.close(); }
}

async function session(options, recovering, kind) {
  // Select all destinations from the entry point, never from saved JSON.
  const auth = kind === devAuthKind;
  const portable = auth || kind === devFirestoreKind;
  const field = auth ? 'auth' : 'firestore';
  const serviceRead = auth ? 'readAuth' : 'readFirestore';
  function check(ok, reason) {
    if (!ok) throw Error(field + '-rehearsal-' + reason);
  }
  const {allowedRoot, operator, runId, planDigest, model, exclusive} = options;
  const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  check(exclusive === true && (!recovering || options.originalStopped === true) &&
    typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId) &&
    model?.kind === kind && typeof model.verifyOperator === 'function' &&
    (!portable || typeof model[serviceRead] === 'function') &&
    hash(planDigest) && hash(operator), 'binding');
  // One fixed slot across VM restarts, archive extractions and run IDs.
  const file = join(allowedRoot, portable ? (auth ? authReceipt : devReceipt) : 'firestore-rehearsal-' + runId + '.json');
  const store = openSlot(file, allowedRoot, recovering);
  try {
    const saved = store.load();
    check(recovering ? saved !== null : saved === null, recovering ? 'missing' : 'restore-only');
    const plan = recovering ? saved.plan : structuredClone(options.plan);
    check(plan?.kind === kind && plan.field === field && digest(plan) === planDigest &&
      (!portable || plan.operator === operator), 'plan');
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
        if (portable && process.platform !== 'win32') {
          const fd = openSync(allowedRoot, 'r');
          try { fsyncSync(fd); } finally { closeSync(fd); }
        }
      },
    };
    async function verifyOperator() {
      check(await model.verifyOperator() === operator && model.kind === kind, 'operator');
    }
    const {name, mask} = nativeModeResource(field);
    const admin = {
      kind,
      async read() {
        await verifyOperator();
        return model.read();
      },
      ...(portable && {async [serviceRead]() {
        await verifyOperator();
        return model[serviceRead]();
      }}),
      async patch(command) {
        const {etag, enforcementMode} = command.body;
        const restoring = enforcementMode === plan.baseline[field].mode;
        check((restoring || (!recovering && enforcementMode === 'ENFORCED')) &&
          same(command, {name, updateMask:mask, body:{name, etag, enforcementMode}}), 'command');
        if (!restoring) {
          try {
            await verifyOperator();
            options.signal?.throwIfAborted();
          } catch (error) {
            if (!portable) throw error;
            throw new NativeChangeNotSent(field + '-window-interrupted');
          }
        }
        // The last operator check can yield. Re-read the complete intent before dispatch.
        const intent = {kind, runId, planDigest, field, phase:restoring ? 'restoring' : 'starting',
          revision:restoring ? digest(etag) : null};
        check(same(journal.load(), {...intent, checksum:digest(intent)}) &&
          (restoring || digest(etag) === plan.baseline[field].revision), 'revision');
        return model.patch(command);
      },
    };
    const ctx = {plan, planDigest, runId, exclusive, journal, model:admin, sessionKind:kind};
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

export const rehearseFirestore = options => session(options, false, localKind);
export const restoreFirestore = options => session(options, true, localKind);
export const runDevFirestore = (options, recovering) => session(options, recovering, devFirestoreKind);
export const runDevAuth = (options, recovering) => session(options, recovering, devAuthKind);
