// One private DEV receipt per purpose. Keep cleanup out of the regular
// reader/writer. The injected transport has no credentials or network fallback.
import {digest, target} from './registration_protection_state.mjs';

const documents = `projects/${target.project}/databases/(default)/documents/`;
const referenceKeys = ['runId', 'sequence', 'checksum'];
const keys = [...referenceKeys, 'generation'];

function exact(value, fields) {
  return value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Reflect.ownKeys(value).length === fields.length &&
    fields.every(key => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field?.enumerable && Object.hasOwn(field, 'value');
    });
}

// Storage addresses the immutable object by this reference before upload.
// Its exact generation becomes part of the Firestore receipt afterwards.
export function checkedReference(value) {
  if (arguments.length !== 1 || !exact(value, referenceKeys)) throw Error('native-pin-invalid');
  const {runId, sequence, checksum} = value;
  if (typeof runId !== 'string' || !/^[a-f0-9]{32}$/.test(runId) ||
      !Number.isSafeInteger(sequence) || sequence < 1 ||
      typeof checksum !== 'string' || !/^[a-f0-9]{64}$/.test(checksum)) throw Error('native-pin-invalid');
  return {runId, sequence, checksum};
}

export function checkedPin(value) {
  if (arguments.length !== 1 || !exact(value, keys)) throw Error('native-pin-invalid');
  const {runId, sequence, checksum, generation} = value;
  if (typeof generation !== 'string' || !/^[1-9]\d{0,18}$/.test(generation) ||
      BigInt(generation) > 9223372036854775807n) throw Error('native-pin-invalid');
  return {...checkedReference({runId, sequence, checksum}), generation};
}

// Keep microseconds for comparisons and the original timestamp for the CAS.
function timeKey(value) {
  const match = typeof value === 'string' &&
    /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{3}|\d{6}(?:000)?))?Z$/.exec(value);
  if (!match || value.startsWith('0000') || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 19) !== match[1]) throw Error('native-pin-invalid');
  return match[1] + (match[2] ?? '').padEnd(9, '0');
}

function document(name, pin) {
  return {name, fields: {
    runId: {stringValue: pin.runId}, sequence: {integerValue: String(pin.sequence)},
    checksum: {stringValue: pin.checksum}, generation: {stringValue: pin.generation},
  }};
}

function decode(body, name, validate) {
  if (!exact(body, ['name', 'fields', 'createTime', 'updateTime']) || body.name !== name ||
      !exact(body.fields, keys) ||
      !keys.every(key => exact(body.fields[key], [key === 'sequence' ? 'integerValue' : 'stringValue']))) {
    throw Error('native-pin-invalid');
  }
  const {runId, sequence, checksum, generation} = body.fields;
  if (typeof sequence.integerValue !== 'string') throw Error('native-pin-invalid');
  const pin = validate({runId: runId.stringValue, sequence: Number(sequence.integerValue),
    checksum: checksum.stringValue, generation: generation.stringValue});
  const created = timeKey(body.createTime), updated = timeKey(body.updateTime);
  if (String(pin.sequence) !== sequence.integerValue || updated < created ||
      (pin.sequence === 1) !== (updated === created)) throw Error('native-pin-invalid');
  return {pin, version: body.updateTime, created};
}

function missing(body, name) {
  // An absent database or a generic 404 cannot prove that this slot is empty.
  return exact(body, ['error']) && exact(body.error, ['code', 'status', 'message']) &&
    body.error.code === 404 && body.error.status === 'NOT_FOUND' && typeof body.error.message === 'string' &&
    body.error.message.split(/\s+/).some(word => [name, `"${name}"`, `'${name}'`].includes(word));
}

function same(a, b) {
  return keys.every(key => a[key] === b[key]);
}

function rejected(result) {
  const {status, code, body} = result ?? {};
  return [status, code, body?.error?.status, body?.error?.code].some(value =>
    Number.isInteger(value) && value >= 400 && value < 500 && value !== 408 ||
    ['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(value));
}

export function createNativePins(send) {
  if (arguments.length !== 1 || typeof send !== 'function') throw Error('native-pin-transport');
  return pins(send, false);
}

export function createDrillPins(send) {
  if (arguments.length !== 1 || typeof send !== 'function') throw Error('native-pin-transport');
  return pins(send, true);
}

// A terminal receipt retains the original generation and uses the next
// sequence. Reconstruct it with the independently supplied final checksum
// and operator, including if the last object has already been removed.
export function cleanupPin(operator, value) {
  if (arguments.length !== 2 || typeof operator !== 'string' || !/^[a-f0-9]{64}$/.test(operator)) {
    throw Error('native-pin-invalid');
  }
  const pin = checkedPin(value);
  return checkedPin({...pin, sequence:pin.sequence + 1, checksum:digest(['native-cleanup-v1', operator, pin])});
}

export function createCleanupPins(send) {
  if (arguments.length !== 1 || typeof send !== 'function') throw Error('native-pin-transport');
  return pins(send, false, true);
}

function pins(send, drill, cleanup = false) {
  const name = documents + (drill ? 'registrationNativeDrill/handoverV1' : 'registrationNativeRecovery/pilotV1');
  const url = 'https://firestore.googleapis.com/v1/' + name;
  let busy = false;

  function validate(value) {
    const pin = checkedPin(value);
    if (drill && pin.sequence > 2) throw Error('native-pin-invalid');
    return pin;
  }

  async function read() {
    try {
      const response = await send('GET', url, undefined, 'read');
      if (exact(response, ['status', 'body'])) {
        if (response.status === 404 && missing(response.body, name)) return null;
        if (response.status === 200) return decode(response.body, name, validate);
      }
    } catch { /* Never relay a raw service response or transport error. */ }
    throw Error('native-pin-read-unproven');
  }

  async function get() {
    if (arguments.length) throw Error('native-pin-invalid');
    const row = await read();
    return row && {pin: row.pin, version: row.version};
  }

  async function publish(value, expected) {
    if (arguments.length !== 2 || expected !== null && !exact(expected, ['pin', 'version'])) {
      throw Error('native-pin-invalid');
    }
    const pin = validate(value), prior = expected && validate(expected.pin);
    const version = expected?.version;
    if (prior) timeKey(version);
    if (pin.sequence !== (prior?.sequence ?? 0) + 1 ||
        prior && (pin.runId !== prior.runId || pin.checksum === prior.checksum)) throw Error('native-pin-conflict');
    if (busy) throw Error('native-pin-busy');
    busy = true;
    try {
      // Check the previous *contents* too. A caller could supply a real
      // updateTime paired with another run's ID or an invented sequence.
      const before = await read();
      if (before?.version !== version || before && !same(before.pin, prior)) throw Error('native-pin-conflict');
      const condition = before ? 'updateTime=' + encodeURIComponent(version) : 'exists=false';
      let reply;
      try {
        reply = await send('PATCH', url + '?currentDocument.' + condition, document(name, pin),
          cleanup ? 'cleanup-write' : 'write');
      } catch (error) {
        if (rejected(error)) throw Error('native-pin-conflict');
        // Lost response. Resolve only by reading, never retry a PATCH.
      }
      // A loser of the CAS cannot claim a winner's matching receipt. For
      // ambiguous delivery the journal checksum binds a unique writer commit.
      if (rejected(reply)) throw Error('native-pin-conflict');
      const after = await read();
      if (!after || !same(after.pin, pin) || before && (before.created !== after.created ||
          timeKey(after.version) <= timeKey(version))) throw Error('native-pin-write-unconfirmed');
      if (reply !== undefined && (!exact(reply, ['status', 'body']) || !Number.isInteger(reply.status) ||
          reply.status !== 200 && reply.status !== 408 && (reply.status < 500 || reply.status > 599))) {
        throw Error('native-pin-write-unconfirmed');
      }
      if (reply?.status === 200) {
        const ack = decode(reply.body, name, validate);
        if (!same(ack.pin, pin) || ack.version !== after.version || ack.created !== after.created) {
          throw Error('native-pin-write-unconfirmed');
        }
      }
      return {pin: after.pin, version: after.version};
    } finally { busy = false; }
  }

  async function remove(expected) {
    if (arguments.length !== 1 || !exact(expected, ['pin', 'version'])) throw Error('native-pin-invalid');
    const pin = validate(expected.pin), version = expected.version;
    timeKey(version);
    if (busy) throw Error('native-pin-busy');
    busy = true;
    try {
      const before = await read();
      if (!before) return; // Cleanup may already have completed before a restart.
      if (before.version !== version || !same(before.pin, pin)) throw Error('native-pin-conflict');
      let reply;
      try {
        reply = await send('DELETE', url + '?currentDocument.updateTime=' + encodeURIComponent(version),
          undefined, 'delete');
      } catch (error) {
        if (rejected(error)) throw Error('native-pin-conflict');
      }
      if (rejected(reply)) throw Error('native-pin-conflict');
      if (await read() !== null) throw Error('native-pin-delete-unconfirmed');
    } finally { busy = false; }
  }

  if (cleanup) {
    return Object.freeze({
      get,
      mark(operator, prior) {
        return publish(cleanupPin(operator, prior.pin), prior);
      },
      remove(operator, original, marker) {
        if (!same(cleanupPin(operator, original), checkedPin(marker.pin))) throw Error('native-pin-invalid');
        return remove(marker);
      },
    });
  }
  return Object.freeze(drill ? {get, publish, remove} : {get, publish});
}
