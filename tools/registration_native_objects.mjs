// No credentials, default network client or overwrite. Keep discovery and
// deletion out of the regular reader/writer.
import {canonical, digest, target} from './registration_protection_state.mjs';
import {checkedPin, checkedReference} from './registration_native_pins.mjs';
import {validateNativeEntry} from './registration_native_record.mjs';

const bucket = target.project + '.firebasestorage.app';
const origin = 'https://storage.googleapis.com';
const path = '/storage/v1/b/' + bucket;
const bucketUrl = origin + path + '?fields=kind,name,projectNumber,iamConfiguration';
const insertUrl = origin + '/upload' + path + '/o?uploadType=multipart&ifGenerationMatch=0&projection=full';
const maxBytes = 262144; // Same bound as the local registration journal.
const contentType = 'application/json';
const cacheControl = 'private, no-store';

export function drillEntry(runId, sequence, operator) {
  if (arguments.length !== 3 || typeof runId !== 'string' || !/^[a-f0-9]{32}$/.test(runId) ||
      ![1, 2].includes(sequence) || typeof operator !== 'string' || !/^[a-f0-9]{64}$/.test(operator)) {
    throw Error('native-drill-input');
  }
  const record = {kind: 'dev-handover-drill-v1', runId, sequence, operator};
  return {record, checksum: digest(record)};
}

function address(ref, drill) {
  const {runId, sequence, checksum} = ref;
  if (drill && sequence > 2) throw Error('native-drill-input');
  const prefix = drill ? 'registrationNativeDrill' : 'registrationNativeRecovery';
  const name = `${prefix}/v1/${runId}/${sequence}-${checksum}.json`;
  return {ref, drill, name, url: origin + path + '/o/' + encodeURIComponent(name)};
}

function exact(value, fields) {
  return value && Object.getPrototypeOf(value) === Object.prototype && Reflect.ownKeys(value).length === fields.length &&
    fields.every(key => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field?.enumerable && Object.hasOwn(field, 'value');
    });
}

function boundEntry({ref, drill}, entry) {
  if (drill) {
    if (!exact(entry, ['record', 'checksum']) || !exact(entry.record, ['kind', 'runId', 'sequence', 'operator'])) {
      throw Error('native-drill-input');
    }
    const expected = drillEntry(ref.runId, ref.sequence, entry.record.operator);
    if (entry.record.kind !== expected.record.kind || entry.checksum !== expected.checksum) {
      throw Error('native-drill-input');
    }
  } else validateNativeEntry(entry);
  if (entry.record.runId !== ref.runId || entry.record.sequence !== ref.sequence ||
      entry.checksum !== ref.checksum) throw Error('native-object-mismatch');
  return entry;
}

function multipart(name, data) {
  // Neither one-line canonical JSON part can contain a MIME delimiter line.
  const boundary = 'registrationNativeRecovery-v1';
  const bytes = Buffer.from([
    '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '',
    canonical({name, contentType, cacheControl}),
    '--' + boundary, 'Content-Type: ' + contentType, '', data,
    '--' + boundary + '--', '',
  ].join('\r\n'));
  return {contentType: 'multipart/related; boundary=' + boundary, bytes};
}

// The transport can independently reconstruct the only allowed upload bytes.
export function drillUpload(runId, sequence, operator) {
  if (arguments.length !== 3) throw Error('native-drill-input');
  const entry = drillEntry(runId, sequence, operator);
  const {name} = address({runId, sequence, checksum:entry.checksum}, true);
  return multipart(name, canonical(entry));
}

export function buildNativeUpload(entry) {
  if (arguments.length !== 1) throw Error('native-object-input');
  const {record:{runId, sequence}, checksum} = validateNativeEntry(entry);
  const data = canonical(entry);
  if (Buffer.byteLength(data) > maxBytes) throw Error('native-object-size');
  return multipart(address({runId, sequence, checksum}, false).name, data);
}

function success(response) {
  if (response?.status !== 200 || !Object.hasOwn(response, 'status') || !Object.hasOwn(response, 'body') ||
      Reflect.ownKeys(response).length !== 2) throw Error('native-object-response');
  return response.body;
}

function resource(response, kind) {
  const body = success(response);
  if (body?.kind !== kind || Object.hasOwn(body, 'error') ||
      Object.hasOwn(body, 'nextPageToken')) throw Error('native-object-response');
  return body;
}

export async function checkBucket(send) {
  // "inherited" alone gives no proof of an effective organization policy.
  const result = await send('GET', bucketUrl, undefined, 'object-bucket');
  const info = resource(result, 'storage#bucket');
  const uniform = info.iamConfiguration?.uniformBucketLevelAccess?.enabled;
  if (info.name !== bucket || info.projectNumber !== target.number ||
      info.iamConfiguration?.publicAccessPrevention !== 'enforced' || typeof uniform !== 'boolean') {
    throw Error('native-object-bucket');
  }
  return uniform;
}

function privateAccess({owner, acl}, uniform) {
  if (!Array.isArray(acl)) return false;
  if (uniform) return owner === undefined && acl.length === 0;
  return acl.length === 1 && acl[0]?.role === 'OWNER' && typeof owner?.entity === 'string' &&
    /^user-\S+$/.test(owner.entity) && acl[0].entity === owner.entity;
}

function metadata(response, {ref, name}, uniform, expectedSize) {
  const info = resource(response, 'storage#object');
  const {generation} = checkedPin({...ref, generation:info.generation});
  if (info.bucket !== bucket || info.name !== name ||
      (ref.generation !== undefined && ref.generation !== generation) ||
      info.metageneration !== '1' || info.cacheControl !== cacheControl || info.contentType !== contentType ||
      typeof info.size !== 'string' || !/^[1-9]\d{0,5}$/.test(info.size) || Number(info.size) > maxBytes ||
      (expectedSize !== undefined && String(expectedSize) !== info.size) || !privateAccess(info, uniform) ||
      (info.metadata !== undefined && canonical(info.metadata) !== '{}') ||
      ['firebaseStorageDownloadTokens', 'contentEncoding', 'contentDisposition', 'contentLanguage', 'contexts',
        'componentCount', 'timeDeleted', 'softDeleteTime', 'hardDeleteTime'].some(k => Object.hasOwn(info, k))) {
    throw Error('native-object-metadata');
  }
  return {generation, size:Number(info.size)};
}

function missing(response, name, generation) {
  const error = response?.body?.error;
  const message = 'No such object: ' + bucket + '/' + name;
  return exact(response, ['status', 'body']) && response.status === 404 && exact(response.body, ['error']) &&
    error?.code === 404 && (error.status === undefined || error.status === 'NOT_FOUND') &&
    (error.errors === undefined || Array.isArray(error.errors) && error.errors.length > 0 &&
      error.errors.every(item => item?.reason === 'notFound')) &&
    (error.message === message || generation !== undefined && error.message === message + '#' + generation);
}

function lookup(send, {url}, generation) {
  const version = generation === undefined ? '' : '&generation=' + generation;
  return send('GET', url + '?projection=full' + version, undefined, 'object-metadata');
}

// Even when discovering a generation by name, pin the media GET to both
// versions and check the complete canonical bytes before returning anything.
async function download(send, item, uniform, {expected, discover = false} = {}) {
  const {ref, url, name} = item;
  const response = await lookup(send, item, discover ? undefined : ref.generation);
  if (discover && missing(response, name)) return null;
  const {generation, size} = metadata(response, item, uniform, expected?.byteLength);
  const media = url + '?alt=media&generation=' + generation + '&ifGenerationMatch=' + generation +
    '&ifMetagenerationMatch=1';
  const body = success(await send('GET', media, undefined, 'object-media'));
  if (!(body instanceof Uint8Array) || body.byteLength !== size) throw Error('native-object-media');
  const bytes = Buffer.from(body);
  const entry = boundEntry(item, JSON.parse(bytes.toString('utf8')));
  if (!bytes.equals(Buffer.from(canonical(entry))) || (expected && !bytes.equals(expected))) {
    throw Error('native-object-content');
  }
  return {entry, generation};
}

async function insert(send, uniform, item, data, size) {
  const url = insertUrl + (uniform ? '' : '&predefinedAcl=private');
  const body = multipart(item.name, data);
  const uncertain = [408, 412, 500, 502, 503, 504];
  let response;
  try { response = await send('POST', url, body, 'object-create'); }
  catch (error) {
    const status = error?.status ?? error?.code;
    if (Number.isInteger(status) && !uncertain.includes(status)) throw Error('native-object-rejected');
    return item;
  }
  if (uncertain.includes(response.status)) return item;
  const {generation} = metadata(response, item, uniform, size);
  return {...item, ref:{...item.ref, generation}};
}

// send(method, url, body, kind) owns request deadlines and returns {status, body}.
// JSON metadata, raw Uint8Array media. A POST carries {contentType, bytes}.
export function createNativeObjects(send) {
  if (arguments.length !== 1 || typeof send !== 'function') throw Error('native-object-transport-required');
  return objects(send, false);
}

export function createDrillObjects(send) {
  if (arguments.length !== 1 || typeof send !== 'function') throw Error('native-object-transport-required');
  return objects(send, true);
}

// Listing is a source of candidates for cleanup only, never a way to
// discover a recovery record. Require one exact name and generation per
// result and gather all pages before allowing the first deletion.
async function listRun(send, runId) {
  const prefix = 'registrationNativeRecovery/v1/' + runId + '/';
  const base = origin + path + '/o?prefix=' + encodeURIComponent(prefix) +
    '&maxResults=100&fields=kind%2Citems%28name%2Cgeneration%29%2CnextPageToken';
  const names = new Set(), pages = new Set(), result = [];
  let token;
  try {
    await checkBucket(send);
    do {
      const url = token ? base + '&pageToken=' + encodeURIComponent(token) : base;
      const body = success(await send('GET', url, undefined, 'object-list'));
      const fields = ['kind'];
      if (Object.hasOwn(body, 'items')) fields.push('items');
      if (Object.hasOwn(body, 'nextPageToken')) fields.push('nextPageToken');
      const items = Object.hasOwn(body, 'items') ? body.items : [];
      if (!exact(body, fields) || body.kind !== 'storage#objects' || !Array.isArray(items) ||
          items.length > 100) throw Error('native-object-page');
      for (const item of items) {
        if (!exact(item, ['name','generation']) || typeof item.name !== 'string' ||
            !item.name.startsWith(prefix) || names.has(item.name)) throw Error('native-object-list');
        const [, number, checksum] = /^([1-9]\d{0,15})-([a-f0-9]{64})\.json$/.exec(item.name.slice(prefix.length)) ?? [];
        const pin = checkedPin({runId, sequence:Number(number), checksum, generation:item.generation});
        if (item.name !== address(pin, false).name) throw Error('native-object-name');
        names.add(item.name);
        result.push(pin);
      }
      if (!Object.hasOwn(body, 'nextPageToken')) break;
      token = body.nextPageToken;
      if (typeof token !== 'string' || !/^[A-Za-z0-9_+\/-]{1,4096}={0,2}$/.test(token) ||
          pages.has(token)) throw Error('native-object-page-token');
      pages.add(token);
    } while (true);
    return result;
  } catch { throw Error('native-object-list-unconfirmed'); }
}

export function createCleanupObjects(send, runId) {
  if (arguments.length !== 2 || typeof send !== 'function' ||
      typeof runId !== 'string' || !/^[a-f0-9]{32}$/.test(runId)) throw Error('native-object-input');
  return objects(send, false, runId);
}

function objects(send, drill, cleanupRun) {
  function pinned(input) {
    const pin = checkedPin(input);
    if (cleanupRun && cleanupRun !== pin.runId) throw Error('native-object-input');
    return address(pin, drill);
  }
  const api = {
    async create(input, entry) {
      try {
        if (arguments.length !== 2) throw Error('native-object-input');
        const item = address(checkedReference(input), drill);
        const data = canonical(boundEntry(item, entry));
        const expected = Buffer.from(data);
        if (expected.byteLength > maxBytes) throw Error('native-object-size');
        const uniform = await checkBucket(send);
        const stored = await insert(send, uniform, item, data, expected.byteLength);
        return (await download(send, stored, uniform, {expected})).generation;
      } catch {
        // Never relay storage diagnostics, malformed JSON, ACL identities or tokens.
        throw Error('native-object-create-unconfirmed');
      }
    },
    async read(input) {
      try {
        if (arguments.length !== 1) throw Error('native-object-input');
        const item = pinned(input);
        const uniform = await checkBucket(send);
        return (await download(send, item, uniform)).entry;
      } catch {
        throw Error('native-object-read-unconfirmed');
      }
    },
  };
  if (!drill && !cleanupRun) return Object.freeze(api);

  async function find(input) {
    try {
      if (arguments.length !== 1) throw Error('native-object-input');
      const item = address(checkedReference(input), true);
      const found = await download(send, item, await checkBucket(send), {discover:true});
      return found && {...item.ref, generation:found.generation};
    } catch { throw Error('native-object-find-unconfirmed'); }
  }

  async function confirmAbsent(input) {
    try {
      const item = pinned(input);
      const {generation} = item.ref;
      if (!missing(await lookup(send, item, generation), item.name, generation) ||
          !missing(await lookup(send, item), item.name)) throw Error('native-object-present');
    } catch { throw Error('native-object-absence-unconfirmed'); }
  }

  async function remove(input) {
    try {
      if (arguments.length !== 1) throw Error('native-object-input');
      const item = pinned(input);
      const {generation} = item.ref;
      // Check the current name against the caller's exact pin before deletion.
      // A newer generation, changed ACL, or different contents must stop cleanup.
      const found = await download(send, item, await checkBucket(send), {discover:true});
      if (found) {
        const url = item.url + '?generation=' + generation + '&ifGenerationMatch=' + generation +
          '&ifMetagenerationMatch=1';
        let response;
        try { response = await send('DELETE', url, undefined, 'object-delete'); }
        catch (error) { response = error; } // Resolve ambiguous delivery only by reading.
        const status = response?.status ?? response?.code;
        if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 408) {
          throw Error('native-object-conflict');
        }
      }
      await confirmAbsent(item.ref);
      if (cleanupRun) return Boolean(found);
    } catch { throw Error('native-object-delete-unconfirmed'); }
  }

  if (cleanupRun) return Object.freeze({read:api.read, list:() => listRun(send, cleanupRun), remove, confirmAbsent});
  return Object.freeze({...api, find, remove});
}
