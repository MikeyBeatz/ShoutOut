// The journal never obtains credentials or chooses the physical namespace.
// Its bound transport and the record must agree on rehearsal vs. pilot.
import {randomBytes} from 'node:crypto';
import {digest} from './registration_protection_state.mjs';
import {createNativeObjects} from './registration_native_objects.mjs';
import {createNativePins} from './registration_native_pins.mjs';
import {validateNativeEntry} from './registration_native_record.mjs';
import {openNativeStore} from './registration_native_store.mjs';

function check(value) {
  if (!value) throw Error('native-recovery-mismatch');
}
function services(send) {
  return {objects:createNativeObjects(send), pins:createNativePins(send)};
}

// Bracket the object read with two fresh reads of the independently versioned
// document. Never discover a journal by listing objects or trusting a local copy.
async function latest({pins, objects}, operator, expected) {
  const head = await pins.get();
  check(head && (!expected || digest(head) === digest(expected)));
  const entry = await objects.read(head.pin);
  check(entry.record.operator === operator && digest(await pins.get()) === digest(head));
  return {entry, head};
}

export async function inspectNativeRecovery({send, cloud, rehearsal = false}) {
  const operator = await cloud.verifyOperator();
  const {entry} = await latest(services(send), operator);
  const {runId, sequence, closed} = entry.record;
  check((entry.record.rehearsal === true) === rehearsal && await cloud.verifyOperator() === operator);
  return {runId, sequence, checksum:entry.checksum, closed:closed === true};
}

function sameWindow(a, b) {
  return ['runId','operator','binding','baseline','start','end'].every(k => a[k] === b[k]);
}

export async function openPrivateNativeStore({send, cloud, operator, root, runId, restoring, expectedChecksum, rehearsal = false}) {
  const api = services(send);
  check(typeof restoring === 'boolean' && typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId));
  check(typeof rehearsal === 'boolean' && await cloud.verifyOperator() === operator);
  let primary, witness = null, current = null, closed = false, busy = false, lost = false;
  if (restoring) {
    current = await latest(api, operator);
    check(current.entry.record.runId === runId && current.entry.checksum === expectedChecksum &&
      (current.entry.record.rehearsal === true) === rehearsal);
  } else {
    check(expectedChecksum === undefined);
    primary = openNativeStore(root, {rehearsal});
    try {
      if (primary.load() !== null || await api.pins.get() !== null) throw Error('new-native-journal-required');
    } catch (error) {
      primary.close();
      throw error;
    }
  }

  function assertOwned() {
    check(!closed && !lost);
    if (primary) check(digest(primary.load()) === digest(witness));
  }
  function nextSequence() { return (current?.head.pin.sequence ?? 0) + 1; }
  // An uncertain publication may have advanced the remote pointer. Stop the
  // writer permanently rather than acting on its cached previous version.
  async function exclusive(operation, {readOnly = false} = {}) {
    assertOwned();
    if (busy) throw Error('native-recovery-busy');
    busy = true;
    try {
      await operation();
      assertOwned();
    } catch (error) {
      // A failed read before dispatch cannot have published a new pointer.
      // Only a new CAS on the same version can retract the unsent intent.
      if (!readOnly) lost = true;
      throw error;
    } finally { busy = false; }
  }

  return Object.freeze({
    mirrored:!restoring, assertOwned,
    close() {
      if (closed) return;
      closed = true;
      primary?.close();
    },
    load() { assertOwned(); return current ? structuredClone(current.entry) : null; },
    stampRecord(record) {
      assertOwned();
      // Same content from concurrent writers must never reconcile as our ACK.
      return {...record, sequence:nextSequence(), stamp:randomBytes(16).toString('hex')};
    },
    async save(value) {
      const entry = structuredClone(validateNativeEntry(value));
      const {record, checksum} = entry;
      await exclusive(async () => {
        const previous = current?.entry.record;
        check((record.rehearsal === true) === rehearsal &&
          record.runId === runId && record.operator === operator && record.sequence === nextSequence() &&
          (record.emergency === true) === restoring && !previous?.closed &&
          (!previous || (sameWindow(record, previous) && previous.stamp !== record.stamp)));
        if (restoring) {
          check(record.attempted.join() === previous.attempted.join() &&
            previous.restored.every(k => record.restored.includes(k)) &&
            (record.pending === null || record.pending.value === 'OFF' ||
              digest(record.pending) === digest(previous.pending)));
        }
        check(await cloud.verifyOperator() === operator);
        assertOwned();
        if (primary) {
          witness = {witness:entry};
          await primary.save(witness);
          assertOwned();
        }
        const ref = {runId, sequence:record.sequence, checksum};
        const generation = await api.objects.create(ref, entry);
        check(await cloud.verifyOperator() === operator);
        assertOwned();
        // A crash before this CAS leaves an unreferenced object only. A crash
        // afterwards leaves the complete durable intent for OFF-only recovery.
        const head = await api.pins.publish({...ref, generation}, current?.head ?? null);
        current = await latest(api, operator, head);
        check(current.entry.checksum === checksum);
      });
    },
    async confirm() {
      await exclusive(async () => {
        check(current && !current.entry.record.closed && current.entry.record.pending);
        await latest(api, operator, current.head);
      }, {readOnly:true});
      return true;
    },
    async confirmVersion() {
      await exclusive(async () => {
        check(current && digest(await api.pins.get()) === digest(current.head));
      }, {readOnly:true});
      return true;
    },
  });
}
