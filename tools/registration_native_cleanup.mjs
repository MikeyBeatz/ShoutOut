// Only a closed, reconciled, owner-bound DEV window may be retired. Cleanup
// never advances the audit and cannot write registration settings.
import {digest} from './registration_protection_state.mjs';
import {createCleanupObjects} from './registration_native_objects.mjs';
import {cleanupPin, createCleanupPins} from './registration_native_pins.mjs';

function requireProof(value) {
  if (!value) throw Error('native-cleanup-unconfirmed');
}

function sameWindow(a, b) {
  return ['runId','operator','binding','baseline','start','end','rehearsal'].every(k => a[k] === b[k]);
}

export async function cleanupNativeRecovery({send, cloud, modes, runId, checksum, rehearsal = false, review, preview = false}) {
  requireProof(typeof send === 'function' && typeof rehearsal === 'boolean' && typeof preview === 'boolean' &&
    typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId) &&
    typeof checksum === 'string' && /^[a-f0-9]{64}$/.test(checksum));
  try {
    const operator = await cloud.verifyOperator();
    if (review !== undefined) {
      requireProof(!rehearsal && review.runId === runId && review.checksum === checksum &&
        review.operator === operator && await review.verify() === true);
    }
    requireProof(typeof operator === 'string' && /^[a-f0-9]{64}$/.test(operator));
    const pins = createCleanupPins(guarded), objects = createCleanupObjects(guarded, runId);
    let head = await pins.get(), filesRemoved = 0;

    async function unchanged() {
      for (const field of ['email','auth','firestore']) requireProof(await modes.read(field) === 'OFF');
      requireProof(await cloud.verifyOperator() === operator && digest(await pins.get()) === digest(head));
    }

    // Transport failures after dispatch are reconciled by reading. A failed
    // authorization before dispatch must never reconcile as our own write.
    async function guarded(method, url, body, kind) {
      if (method !== 'GET') {
        requireProof(!preview);
        try { await unchanged(); }
        catch { throw Object.assign(Error('native-cleanup-drift'), {status:409}); }
      }
      return send(method, url, body, kind);
    }

    await unchanged();
    requireProof(!head || head.pin.runId === runId);
    const candidates = await objects.list();
    if (!head) {
      // Even if a previous DELETE response was lost, an absent document
      // cannot authorize deletion of an orphan or any other object.
      requireProof(candidates.length === 0);
      await unchanged();
      if (preview) return {files:0, stage:'empty'};
      return {clean:true, filesRemoved};
    }

    const retiring = head.pin.checksum !== checksum;
    const original = retiring ? {...head.pin, sequence:head.pin.sequence - 1, checksum} : head.pin;
    const marker = cleanupPin(operator, original);
    if (retiring) requireProof(digest(head.pin) === digest(marker));
    if (review) requireProof(review.final(original) && candidates.every(pin => review.includes(pin)));
    const final = candidates.find(pin => digest(pin) === digest(original));
    if (retiring) requireProof(candidates.length === (final ? 1 : 0));
    else requireProof(final);

    if (final) {
      const entry = await objects.read(original);
      const {record} = entry;
      requireProof(record.closed === true && (review ? review.accepts(entry) : record.protectedStateMatched === true) &&
        record.operator === operator && (record.rehearsal === true) === rehearsal);
      // A losing CAS may have left another object for the same sequence.
      // Validate every candidate and all pages before deleting anything.
      const older = candidates.filter(pin => pin !== final);
      for (const pin of older) {
        requireProof(pin.sequence <= original.sequence);
        const candidate = (await objects.read(pin)).record;
        requireProof(sameWindow(candidate, record) && candidate.protectedStateMatched !== false);
      }
      await unchanged();
      if (preview) return {files:candidates.length, stage:retiring ? 'marker' : 'receipts'};
      for (const pin of older) {
        requireProof(await objects.remove(pin));
        filesRemoved++;
      }
      if (!retiring) {
        // The last object is the evidence until this CAS. After it, the
        // marker binds the same operator, original pin and final checksum
        // even if interrupted between the last two DELETEs.
        requireProof(digest(await objects.list()) === digest([original]));
        requireProof(digest((await objects.read(original)).record) === checksum);
        head = await pins.mark(operator, head);
        requireProof(digest(head.pin) === digest(marker));
      }
      requireProof(await objects.remove(original));
      filesRemoved++;
    } else {
      // Crash or lost response after deleting the last generation. Do not
      // send a second DELETE based on the absence of a listing entry.
      await objects.confirmAbsent(original);
      if (preview) return {files:0, stage:'marker'};
    }
    requireProof((await objects.list()).length === 0);
    await pins.remove(operator, original, head);
    head = null;
    requireProof((await objects.list()).length === 0);
    await unchanged();
    return {clean:true, filesRemoved};
  } catch {
    throw Error('native-cleanup-unconfirmed');
  }
}
