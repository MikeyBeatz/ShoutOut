import assert from 'node:assert/strict';
import {digest, target} from './registration_protection_state.mjs';
import {cleanupNativeRecovery} from './registration_native_cleanup.mjs';
import {createNativeObjects} from './registration_native_objects.mjs';
import {createNativePins} from './registration_native_pins.mjs';
import {nativePilotKind} from './registration_native_record.mjs';
import {inspectNativeRecovery} from './registration_native_recovery.mjs';
import {createRecoveryTransport} from './registration_native_transport.mjs';

const operator = digest('dev-owner');
const cloud = {verifyOperator:async () => operator}, modes = {read:async () => 'OFF'};
const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const storage = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const bucketUrl = storage + '?fields=kind,name,projectNumber,iamConfiguration';
const uploadUrl = storage.replace('/storage/', '/upload/storage/') +
  '/o?uploadType=multipart&ifGenerationMatch=0&projection=full&predefinedAcl=private';
const base = 'projects/shoutout-dev-46c81/databases/(default)/documents/';
const api = 'https://firestore.googleapis.com/v1/';
const logicalDoc = base + 'registrationNativeRecovery/pilotV1';
const drill = 'registrationNativeDrill/recoveryV1';
const wrap = record => ({record, checksum:digest(record)});

export function transportFixture(rehearsal = false, runId = 'c'.repeat(32)) {
  const logical = 'registrationNativeRecovery/v1/' + runId + '/';
  const initial = {kind:nativePilotKind, runId, project:target.project, operator, mirrored:true,
    start:1, end:1800001, binding:digest('binding'), baseline:digest('baseline'),
    userSteps:0, attempted:[], restored:[], unconfirmed:null, pending:null};
  const doc = rehearsal ? base + drill : logicalDoc;
  const prefix = rehearsal ? drill + '/' + runId + '/' : logical;
  const files = new Map(), calls = [];
  let generation = 100, version = 0, current;
  const f = {files, calls, prefix, doc, drop:false, request};
  const ok = body => ({status:200, body:structuredClone(body)});
  const missing = message => ({status:404, body:{error:{code:404, status:'NOT_FOUND', message}}});
  function handle(method, url, {body, contentType, media}) {
    if (method === 'GET' && url === bucketUrl) {
      return ok({name:bucket, kind:'storage#bucket', projectNumber:target.number, iamConfiguration:{
        publicAccessPrevention:'enforced', uniformBucketLevelAccess:{enabled:false}}});
    }
    if (method === 'POST' && url === uploadUrl) {
      const parts = body.toString().split('\r\n'), meta = JSON.parse(parts[3]), bytes = Buffer.from(parts[7]);
      assert.equal(contentType, 'multipart/related; boundary=registrationNativeRecovery-v1');
      assert.ok(meta.name.startsWith(prefix));
      assert.ok(!files.has(meta.name));
      const metadata = {...meta, kind:'storage#object', bucket, generation:String(++generation), metageneration:'1',
        size:String(bytes.length), acl:[{role:'OWNER', entity:'user-100'}], owner:{entity:'user-100'}};
      files.set(meta.name, {metadata, bytes});
      return ok(metadata);
    }
    if (method === 'GET' && url.startsWith(storage + '/o?prefix=')) {
      const query = new URL(url).searchParams;
      assert.equal(query.get('prefix'), prefix);
      assert.equal(query.get('fields'), 'kind,items(name,generation),nextPageToken');
      const items = [...files].map(([name, o]) => ({name, generation:o.metadata.generation}));
      const token = query.get('pageToken');
      if (items.length > 1 && !token) {
        return ok({kind:'storage#objects', items:items.slice(0, 1), nextPageToken:'a+b/=='});
      }
      return ok({kind:'storage#objects', items:token ? items.slice(1) : items});
    }
    if (url.startsWith(storage + '/o/')) {
      const query = new URL(url).searchParams, name = decodeURIComponent(new URL(url).pathname.split('/o/')[1]);
      assert.ok(name.startsWith(prefix));
      const o = files.get(name), g = query.get('generation');
      if (!o) return missing('No such object: ' + bucket + '/' + name + (g ? '#' + g : ''));
      if (media || method === 'DELETE') {
        assert.equal(g, o.metadata.generation);
        assert.equal(query.get('ifGenerationMatch'), g);
        assert.equal(query.get('ifMetagenerationMatch'), '1');
      }
      if (method === 'DELETE') {
        files.delete(name);
        return {status:204, body:{}};
      }
      if (method === 'GET') return ok(media ? o.bytes : o.metadata);
    }
    const other = rehearsal ? logicalDoc : base + drill;
    if (method === 'GET' && url === api + other) {
      return missing('Document "' + other + '" not found.');
    }
    if (method === 'GET' && url === api + doc) return current ? ok(current) : missing('Document "' + doc + '" not found.');
    const condition = current ? 'updateTime=' + encodeURIComponent(current.updateTime) : 'exists=false';
    if (url === api + doc + '?currentDocument.' + condition) {
      if (method === 'PATCH') {
        assert.equal(body.name, doc);
        const updateTime = new Date(++version).toISOString();
        current = {...structuredClone(body), updateTime, createTime:current?.createTime ?? updateTime};
        return ok(current);
      }
      if (method === 'DELETE' && current) {
        current = undefined;
        return {status:204, body:{}};
      }
    }
    throw Error('unexpected-physical-request');
  }
  async function request(method, url, options) {
    calls.push([method, url, options]);
    const reply = handle(method, url, options);
    if (method !== 'GET' && f.drop) throw Error('lost-ack-private-body');
    return reply;
  }
  f.entry = (sequence, changes = {}) => wrap({...initial, sequence, stamp:String(sequence).padStart(32, 'f'),
    ...(rehearsal ? {rehearsal:true} : {}), ...changes});
  f.open = (mode, extra) => createRecoveryTransport({operator, runId, mode, rehearsal, request, ...extra});
  f.inspect = () => inspectNativeRecovery({send:f.open('inspect', {runId:undefined}), cloud, rehearsal});
  f.cleanup = (checksum, extra) => cleanupNativeRecovery({send:f.open('cleanup', extra), cloud, modes, runId,
    checksum, rehearsal});
  f.append = async (send, entry) => {
    const pins = createNativePins(send), objects = createNativeObjects(send);
    const head = await pins.get();
    const ref = {runId, sequence:entry.record.sequence, checksum:entry.checksum};
    const gen = await objects.create(ref, entry);
    const after = await pins.publish({...ref, generation:gen}, head);
    assert.deepEqual(await objects.read(after.pin), entry);
    return after;
  };
  return f;
}
