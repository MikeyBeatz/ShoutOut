// The session supplies authenticated, bounded HTTP. This adapter alone chooses
// the two fixed DEV resources and validates the operation before dispatch.
import {isDeepStrictEqual as same} from 'node:util';
import {canonical, target} from './registration_protection_state.mjs';
import {buildNativeUpload} from './registration_native_objects.mjs';
import {checkedPin, cleanupPin, createNativePins} from './registration_native_pins.mjs';
import {validateNativeEntry} from './registration_native_record.mjs';

const bucket = target.project + '.firebasestorage.app';
const storage = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const bucketUrl = storage + '?fields=kind,name,projectNumber,iamConfiguration';
const uploadUrl = 'https://storage.googleapis.com/upload/storage/v1/b/' + bucket +
  '/o?uploadType=multipart&ifGenerationMatch=0&projection=full';
const documents = 'projects/' + target.project + '/databases/(default)/documents/';
const doc = documents + 'registrationNativeRecovery/pilotV1';
const logical = 'registrationNativeRecovery/v1/';
const drill = 'registrationNativeDrill/recoveryV1';
const api = 'https://firestore.googleapis.com/v1/';
const listFields = '&maxResults=100&fields=kind%2Citems%28name%2Cgeneration%29%2CnextPageToken';

function check(value) {
  if (!value) throw Error('native-recovery-transport-rejected');
}

function nameFor({runId, sequence, checksum}) {
  return logical + runId + '/' + sequence + '-' + checksum + '.json';
}

function pinFor(name, generation, runId) {
  const pattern = /^registrationNativeRecovery\/v1\/([a-f0-9]{32})\/([1-9]\d{0,15})-([a-f0-9]{64})\.json$/;
  const [, id, sequence, checksum] = pattern.exec(name) ?? [];
  check(id && id === runId);
  const pin = checkedPin({runId, sequence:Number(sequence), checksum, generation});
  check(nameFor(pin) === name);
  return pin;
}

function pinBody(name, pin) {
  return {name, fields:{
    runId:{stringValue:pin.runId}, sequence:{integerValue:String(pin.sequence)},
    checksum:{stringValue:pin.checksum}, generation:{stringValue:pin.generation},
  }};
}

// Translate the verified physical resource, never an arbitrary substring from
// an error message. A generic 404 must not be accepted as evidence of absence.
function mapDocument(reply, physical) {
  const {status, body} = reply;
  if (status === 404) {
    const {message} = body.error;
    check(typeof message === 'string' && message.split(/\s+/).some(word =>
      [physical, '"' + physical + '"', "'" + physical + "'"].includes(word)));
    return {status, body:{...body, error:{...body.error, message:message.replace(physical, doc)}}};
  }
  if (status !== 200) return reply;
  check(body.name === physical);
  return {status, body:{...body, name:doc}};
}

function mapObject(reply, physical, name, generation) {
  const {status, body} = reply;
  if (status === 404) {
    const message = 'No such object: ' + bucket + '/' + physical;
    check(body.error.message === message || generation && body.error.message === message + '#' + generation);
    return {status, body:{...body, error:{...body.error, message:body.error.message.replace(physical, name)}}};
  }
  if (status !== 200) return reply;
  check(body.name === physical && body.bucket === bucket);
  return {status, body:{...body, name}};
}

function readEntry(bytes, operator, rehearsal) {
  check(bytes instanceof Uint8Array && bytes.length <= 262144);
  const data = Buffer.from(bytes);
  const entry = validateNativeEntry(JSON.parse(data.toString('utf8')));
  check(data.equals(Buffer.from(canonical(entry))) && entry.record.operator === operator &&
    (entry.record.rehearsal === true) === rehearsal);
  return entry;
}

function nextRecord(record, previous, mode) {
  const restoring = mode === 'restore';
  check((record.emergency === true) === restoring);
  if (!previous) {
    check(!restoring && record.sequence === 1 && !record.attempted.length && !record.reason);
    return;
  }
  check(!previous.closed && previous.stamp !== record.stamp && record.sequence === previous.sequence + 1 &&
    ['runId','operator','binding','baseline','start','end'].every(k => record[k] === previous[k]));
  if (restoring) {
    check(same(record.attempted, previous.attempted) &&
      previous.restored.every(k => record.restored.includes(k)) &&
      (!record.pending || record.pending.value === 'OFF' || same(record.pending, previous.pending)));
  }
}

export function createRecoveryTransport({operator, runId, mode, rehearsal, request:dispatch, review}) {
  check(arguments.length === 1 && ['start','inspect','restore','cleanup'].includes(mode) &&
    typeof rehearsal === 'boolean' && typeof dispatch === 'function' &&
    typeof operator === 'string' && /^[a-f0-9]{64}$/.test(operator) &&
    (mode === 'inspect' && runId === undefined || typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId)));
  const cleanup = mode === 'cleanup';
  if (review !== undefined) check(cleanup && !rehearsal && review.runId === runId &&
    review.operator === operator && typeof review.verify === 'function');
  const writer = mode === 'start' || mode === 'restore';
  const physicalDoc = rehearsal ? documents + drill : doc;
  const physicalPrefix = rehearsal ? drill + '/' : logical;
  const toPhysical = name => physicalPrefix + name.slice(logical.length);
  const sent = new Set(), listed = new Map(), verified = new Map();
  let head, uniform, upload, submitted, metadata, busy = false;
  let page, completeList = false;
  let absentGeneration, absentName;
  let submittedChange = false;
  function request(method, url, options) {
    if (method !== 'GET') submittedChange = true;
    return dispatch(method, url, options);
  }

  function once(key) {
    check(!sent.has(key));
    sent.add(key);
  }

  async function readHead() {
    head = undefined;
    const result = mapDocument(await request('GET', api + physicalDoc, {}), physicalDoc);
    // Reuse the exact document schema, timestamp and absence checks.
    const current = await createNativePins(async () => result).get();
    if (current) {
      runId ??= current.pin.runId;
      check(current.pin.runId === runId);
    }
    head = current;
    return result;
  }

  function verifiedEntry(pin) {
    const item = verified.get(nameFor(pin));
    check(item && same(item.pin, pin));
    return item.entry;
  }

  function verifiedClosure(pin) {
    const entry = verifiedEntry(pin);
    check(entry.record.closed === true && (review ? review.final(pin) && review.accepts(entry) :
      entry.record.protectedStateMatched === true));
    return entry.record;
  }

  async function create(url, value) {
    check(writer && head !== undefined && typeof uniform === 'boolean' &&
      url === uploadUrl + (uniform ? '' : '&predefinedAcl=private'));
    check(Buffer.isBuffer(value?.bytes) && value.bytes.length <= 262144 + 1024);
    const entry = readEntry(Buffer.from(value.bytes.toString('utf8').split('\r\n', 8)[7]), operator, rehearsal);
    const {record, checksum} = entry;
    check(record.runId === runId);
    if (mode === 'start' && head) check(same(submitted, head.pin));
    nextRecord(record, head && verifiedEntry(head.pin).record, mode);
    const expected = buildNativeUpload(entry);
    check(same(value, expected));
    const name = nameFor({runId, sequence:record.sequence, checksum}), physical = toPhysical(name);
    // Construct the physical body from the trusted canonical bytes. The data
    // part and its checksum are identical in both address spaces.
    const bytes = Buffer.from(expected.bytes.toString('utf8').replace('"name":"' + name + '"',
      '"name":"' + physical + '"'));
    check(JSON.parse(bytes.toString('utf8').split('\r\n')[3]).name === physical);
    once('upload-' + record.sequence);
    upload = {name, prior:head};
    const reply = mapObject(await request('POST', url, {body:bytes, contentType:expected.contentType}), physical, name);
    if (reply.status === 200) upload.generation = checkedPin({runId, sequence:record.sequence, checksum,
      generation:reply.body.generation}).generation;
    return reply;
  }

  async function publish(url, value, kind) {
    const condition = head ? 'updateTime=' + encodeURIComponent(head.version) : 'exists=false';
    check(url === api + doc + '?currentDocument.' + condition);
    let pin;
    if (cleanup) {
      check(kind === 'cleanup-write' && head && completeList && listed.size === 1 &&
        same(listed.get(nameFor(head.pin)), head.pin));
      verifiedClosure(head.pin);
      pin = cleanupPin(operator, head.pin);
    } else {
      check(writer && kind === 'write' && upload && same(head, upload.prior));
      pin = pinFor(upload.name, upload.generation, runId);
      verifiedEntry(pin);
    }
    check(same(value, pinBody(doc, pin)));
    once(kind + '-' + pin.sequence);
    submitted = pin;
    return mapDocument(await request('PATCH', api + physicalDoc + '?currentDocument.' + condition,
      {body:pinBody(physicalDoc, pin)}), physicalDoc);
  }

  async function list(url) {
    check(cleanup && head !== undefined);
    const base = prefix => storage + '/o?prefix=' + encodeURIComponent(prefix + runId + '/') + listFields;
    const first = url === base(logical);
    const extra = first ? '' : '&pageToken=' + encodeURIComponent(page);
    check(first || page && url === base(logical) + extra);
    if (first) listed.clear();
    page = undefined;
    completeList = false;
    const result = await request('GET', base(physicalPrefix) + extra, {});
    if (result.status !== 200) return result;
    const body = {...result.body};
    check(body.kind === 'storage#objects' && Object.keys(body).every(k =>
      ['items','kind','nextPageToken'].includes(k)));
    if (Object.hasOwn(body, 'items')) {
      check(Array.isArray(body.items) && body.items.length <= 100);
      body.items = body.items.map(item => {
        check(typeof item.name === 'string' && item.name.startsWith(physicalPrefix) &&
          same(item, {name:item.name, generation:item.generation}));
        const name = logical + item.name.slice(physicalPrefix.length);
        check(!listed.has(name));
        const pin = pinFor(name, item.generation, runId);
        if (review) check(review.includes(pin));
        listed.set(name, pin);
        return {...item, name};
      });
    }
    if (Object.hasOwn(body, 'nextPageToken')) {
      const token = body.nextPageToken;
      check(typeof token === 'string' && /^[A-Za-z0-9_+/-]{1,4096}={0,2}$/.test(token));
      page = token;
    }
    completeList = !page;
    return {status:200, body};
  }

  function isLast(pin) {
    return cleanup && head && same(cleanupPin(operator, pin), head.pin);
  }

  // Reads are confined to the current receipt, a just-submitted upload, or
  // the exact generations enumerated for cleanup. The last cleanup object may
  // already be missing after a crash. Its receipt still binds the old pin.
  function allowed(name, generation) {
    if (head && nameFor(head.pin) === name) return head.pin;
    if (writer && upload?.name === name) return null;
    check(cleanup && head);
    const pin = listed.get(name) ?? pinFor(name, generation ?? head.pin.generation, runId);
    check(listed.has(name) || isLast(pin));
    return pin;
  }

  async function object(method, url, kind) {
    const base = storage + '/o/';
    const [encoded, query] = url.slice(base.length).split('?');
    const name = decodeURIComponent(encoded);
    check(encoded === encodeURIComponent(name) && url === base + encoded + '?' + query);
    const physical = toPhysical(name);
    const endpoint = base + encodeURIComponent(physical) + '?' + query;
    if (method === 'GET' && kind === 'object-metadata') {
      metadata = undefined;
      const prefix = 'projection=full&generation=';
      const generation = query.startsWith(prefix) ? query.slice(prefix.length) : undefined;
      const pin = allowed(name, generation);
      const expected = pin?.generation ?? upload.generation;
      check(query === 'projection=full' ? cleanup || !expected : generation && generation === expected);
      const result = mapObject(await request(method, endpoint, {}), physical, name, generation);
      if (result.status === 200) {
        const actual = pinFor(name, result.body.generation, runId);
        check(!expected || expected === actual.generation);
        if (!pin) upload.generation = actual.generation;
        metadata = actual;
        if (isLast(actual)) absentGeneration = absentName = undefined;
      } else if (result.status === 404 && pin && isLast(pin) && result.body.error.code === 404) {
        if (generation) absentGeneration = pin;
        else absentName = pin;
      }
      return result;
    }
    const original = allowed(name);
    const pin = original ?? pinFor(name, upload.generation, runId);
    const conditions = 'generation=' + pin.generation + '&ifGenerationMatch=' + pin.generation +
      '&ifMetagenerationMatch=1';
    if (method === 'GET') {
      check(kind === 'object-media' && query === 'alt=media&' + conditions && same(pin, metadata));
      const result = await request(method, endpoint, {media:true});
      if (result.status === 200) {
        const entry = readEntry(result.body, operator, rehearsal);
        check(entry.record.runId === runId && entry.record.sequence === pin.sequence && entry.checksum === pin.checksum);
        verified.set(name, {pin, entry});
      }
      return result;
    }
    check(cleanup && method === 'DELETE' && kind === 'object-delete' && query === conditions &&
      head && same(listed.get(name), pin) && completeList);
    const record = verifiedEntry(pin).record;
    // The pinned final object survives until the cleanup marker commits.
    if (isLast(pin)) {
      check(listed.size === 1);
      verifiedClosure(pin);
    } else {
      const last = verifiedClosure(head.pin);
      check(!same(head.pin, pin) && record.protectedStateMatched !== false &&
        record.sequence <= last.sequence && ['binding','baseline','start','end'].every(k => record[k] === last[k]));
    }
    once('delete-' + name);
    return request(method, endpoint, {});
  }

  async function removeDocument(url) {
    check(cleanup && head && completeList && !listed.size && absentGeneration && same(absentGeneration, absentName) &&
      isLast(absentGeneration));
    if (review) check(review.final(absentGeneration));
    const condition = '?currentDocument.updateTime=' + encodeURIComponent(head.version);
    check(url === api + doc + condition);
    once('delete-document');
    return request('DELETE', api + physicalDoc + condition, {});
  }

  async function route(method, url, body, kind) {
    check(typeof url === 'string');
    if (method === 'POST' && kind === 'object-create') return create(url, body);
    if (method === 'PATCH') return publish(url, body, kind);
    check((method === 'GET' || method === 'DELETE') && body === undefined);
    if (url.startsWith(storage + '/o/')) return object(method, url, kind);
    if (method === 'DELETE') {
      check(kind === 'delete');
      return removeDocument(url);
    }
    if (kind === 'object-list') return list(url);
    if (kind === 'read') {
      check(url === api + doc);
      return readHead();
    }
    check(kind === 'object-bucket' && url === bucketUrl);
    uniform = undefined;
    const result = await request('GET', bucketUrl, {});
    const info = result.body;
    check(result.status === 200 && info.kind === 'storage#bucket' && info.name === bucket &&
      info.projectNumber === target.number && info.iamConfiguration.publicAccessPrevention === 'enforced');
    uniform = info.iamConfiguration.uniformBucketLevelAccess.enabled;
    check(typeof uniform === 'boolean');
    return result;
  }

  return async function send(method, url, body, kind) {
    check(!busy && arguments.length === 4);
    busy = true;
    submittedChange = false;
    try {
      if (review && method !== 'GET') check(await review.verify() === true);
      return await route(method, url, body, kind);
    } catch {
      const error = Error('native-recovery-transport-rejected');
      if (cleanup && method !== 'GET' && !submittedChange) error.status = 409;
      throw error;
    }
    finally { busy = false; }
  };
}
