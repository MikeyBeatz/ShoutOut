import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical, digest} from './registration_protection_state.mjs';
import {createDrillObjects, createNativeObjects, drillEntry, drillUpload} from './registration_native_objects.mjs';
import {createDrillPins, createNativePins} from './registration_native_pins.mjs';

const runId = 'a'.repeat(32), operator = digest('drill-owner');
const entry = drillEntry(runId, 1, operator);
const ref = {runId, sequence:1, checksum:entry.checksum};
const generation = '9007199254740993', pin = {...ref, generation};
const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const name = `registrationNativeDrill/v1/${runId}/1-${entry.checksum}.json`;
const object = 'https://storage.googleapis.com/storage/v1/b/' + bucket + '/o/' + encodeURIComponent(name);
const document = 'projects/shoutout-dev-46c81/databases/(default)/documents/registrationNativeDrill/handoverV1';
const url = 'https://firestore.googleapis.com/v1/' + document;
const version = '2026-12-22T12:34:56.123456Z';
const receipt = {pin, version};
const bytes = Buffer.from(canonical(entry));
const ok = body => ({status:200, body:structuredClone(body)});
const absent = {status:404, body:{error:{code:404, message:'No such object: ' + bucket + '/' + name}}};
const noDocument = {status:404, body:{error:{code:404, status:'NOT_FOUND', message:`Document "${document}" not found.`}}};

function fixture() {
  const f = {
    calls:[], bytes, prevention:'enforced', absent, noDocument,
    info:{kind:'storage#object', bucket, name, generation, metageneration:'1', acl:[],
      size:String(bytes.length), contentType:'application/json', cacheControl:'private, no-store'},
    doc:{name:document, createTime:version, updateTime:version, fields:{
      runId:{stringValue:runId}, sequence:{integerValue:'1'}, checksum:{stringValue:ref.checksum},
      generation:{stringValue:generation},
    }},
  };
  async function send(method, endpoint, body, kind) {
    f.calls.push({method, endpoint, body, kind});
    if (method === 'DELETE') {
      if (f.onDelete) return f.onDelete(kind);
      if (kind === 'object-delete') { f.info = null; return {status:204, body:null}; }
      if (kind === 'delete') { f.doc = null; return ok({}); }
    }
    if (kind === 'object-bucket') return ok({kind:'storage#bucket', name:bucket, projectNumber:'696035472864',
      iamConfiguration:{publicAccessPrevention:f.prevention, uniformBucketLevelAccess:{enabled:true}}});
    if (kind === 'object-create') return ok(f.info);
    if (kind === 'object-metadata') return f.info ? ok(f.info) : f.absent;
    if (kind === 'object-media') return ok(f.bytes);
    if (kind === 'read') return f.doc ? ok(f.doc) : f.noDocument;
    if (kind === 'write') {
      const updateTime = f.doc ? '2026-12-22T12:34:56.123457Z' : version;
      f.doc = {...body, createTime:version, updateTime};
      return ok(f.doc);
    }
    throw Error('unexpected-transport');
  }
  return Object.assign(f, {send, objects:createDrillObjects(send), pins:createDrillPins(send)});
}

test('only synthetic data can use the drill, which adds no cleanup or discovery to a real pilot', async () => {
  const {objects, pins, calls, send} = fixture();
  assert.deepEqual(Object.keys(createNativeObjects(send)).sort(), ['create', 'read']);
  assert.deepEqual(Object.keys(createNativePins(send)).sort(), ['get', 'publish']);
  for (const create of [createDrillObjects, createDrillPins, createNativeObjects, createNativePins]) {
    assert.throws(() => create(send, {name}));
    assert.throws(() => create());
  }
  assert.deepEqual(entry.record, {kind:'dev-handover-drill-v1', runId, sequence:1, operator});
  assert.equal(entry.checksum, digest(entry.record));
  for (const args of [[runId, 3, operator], [runId, '1', operator], [runId, 1, 'user@example.test'],
    [runId, 1, [operator]], ['../', 1, operator], [runId, 1, operator, name]]) {
    assert.throws(() => drillEntry(...args));
    assert.throws(() => drillUpload(...args));
  }
  for (const record of [{...entry.record, kind:'dev-native-window-v1'}, {...entry.record, pending:null},
    {...entry.record, operator:digest('other')}, {...entry.record, sequence:2}, {...entry.record, extra:undefined}]) {
    await assert.rejects(objects.create(ref, {record, checksum:entry.checksum}), /create-unconfirmed/);
  }
  await assert.rejects(createNativeObjects(send).create(ref, entry), /create-unconfirmed/);
  await assert.rejects(objects.create(ref, {...entry, extra:undefined}));
  await assert.rejects(objects.find({...ref, sequence:3}));
  await assert.rejects(objects.read({...pin, sequence:3}));
  await assert.rejects(objects.remove({...pin, sequence:3}));
  await assert.rejects(pins.publish({...pin, sequence:3}, {pin:{...pin, sequence:2}, version}));
  await assert.rejects(pins.remove({pin:{...pin, sequence:3}, version}));
  await assert.rejects(objects.remove(pin, name));
  await assert.rejects(pins.remove(receipt, document));
  assert.deepEqual(calls, []);
});

test('drill writes exactly its own upload and two consecutively versioned receipts', async () => {
  const f = fixture();
  f.doc = null;
  assert.equal(await f.objects.create(ref, entry), generation);
  const upload = f.calls.find(c => c.kind === 'object-create').body;
  assert.deepEqual(upload, drillUpload(runId, 1, operator));
  const parts = upload.bytes.toString().split('\r\n');
  assert.equal(JSON.parse(parts[3]).name, name);
  assert.equal(parts[7], canonical(entry));
  assert.deepEqual(await f.objects.read(pin), entry);
  const saved = await f.pins.publish(pin, null);
  assert.deepEqual(saved, receipt);
  const second = {...pin, sequence:2, checksum:drillEntry(runId, 2, operator).checksum};
  assert.deepEqual((await f.pins.publish(second, saved)).pin, second);
  assert.deepEqual(f.calls.filter(c => c.kind === 'write').map(c => [c.endpoint, c.body.name]), [
    [url + '?currentDocument.exists=false', document],
    [url + '?currentDocument.updateTime=' + encodeURIComponent(version), document],
  ]);
  await assert.rejects(f.pins.remove(saved), /pin-conflict/);
  assert.ok(f.calls.every(c => c.method !== 'DELETE' && !c.endpoint.includes('registrationNativeRecovery')));
});

test('discovery after lost upload reads only the known name, verifies bytes and returns the exact generation', async () => {
  const f = fixture();
  assert.deepEqual(await f.objects.find(ref), pin);
  assert.deepEqual(f.calls.slice(1).map(c => c.endpoint), [object + '?projection=full',
    object + `?alt=media&generation=${generation}&ifGenerationMatch=${generation}&ifMetagenerationMatch=1`]);
  f.info = null;
  assert.equal(await f.objects.find(ref), null);
  f.absent = {status:404, body:{error:{...absent.body.error, errors:[{domain:'global', reason:'notFound'}]}}};
  assert.equal(await f.objects.find(ref), null);
  for (const response of [{status:403, body:absent.body}, {status:404, body:{}}, noDocument,
    {...absent, extra:true}, {status:404, body:{error:{...absent.body.error, errors:[{reason:'forbidden'}]}}},
    {status:404, body:{error:{code:404, message:absent.body.error.message + '-other'}}}]) {
    f.absent = response;
    await assert.rejects(f.objects.find(ref), /find-unconfirmed/);
    await assert.rejects(f.objects.remove(pin), /delete-unconfirmed/);
  }
  assert.ok(f.calls.every(c => c.method === 'GET'));
});

test('cleanup requires the original private object, bytes, generation, entire receipt and microsecond version', async () => {
  for (const change of [f => { f.prevention = 'inherited'; }, f => { f.info.metageneration = '2'; },
    f => { f.info.acl = [{entity:'allUsers'}]; }, f => { f.info.name = name.replace('Drill', 'Recovery'); },
    f => { f.bytes = Buffer.from(canonical(drillEntry(runId, 1, digest('stranger')))); }]) {
    const f = fixture();
    change(f);
    await assert.rejects(f.objects.find(ref), /find-unconfirmed/);
    await assert.rejects(f.objects.remove(pin), /delete-unconfirmed/);
    assert.ok(f.calls.every(c => c.method === 'GET'));
  }
  const f = fixture();
  await assert.rejects(f.objects.remove({...pin, generation:'1'}), /delete-unconfirmed/);
  await assert.rejects(f.pins.remove({...receipt, version:'2026-12-22T12:34:56.123455Z'}), /pin-conflict/);
  await assert.rejects(f.pins.remove({pin:{...pin, generation:'1'}, version}), /pin-conflict/);
  f.doc.fields.sequence.integerValue = '3';
  f.doc.updateTime = '2026-12-22T12:34:56.123458Z';
  await assert.rejects(f.pins.get(), /read-unproven/);
  assert.ok(f.calls.every(c => c.method === 'GET'));
});

test('conditional deletes require fresh 404s by name and generation, including after a lost reply', async () => {
  for (const lost of [false, true]) {
    const f = fixture();
    if (lost) f.onDelete = kind => {
      if (kind === 'delete') f.doc = null;
      if (kind === 'object-delete') f.info = null;
      throw Error('PRIVATE');
    };
    await f.pins.remove(receipt);
    await f.objects.remove(pin);
    assert.deepEqual(f.calls.filter(c => c.method === 'DELETE'), [
      {method:'DELETE', endpoint:url + '?currentDocument.updateTime=' + encodeURIComponent(version),
        body:undefined, kind:'delete'},
      {method:'DELETE', endpoint:object +
        `?generation=${generation}&ifGenerationMatch=${generation}&ifMetagenerationMatch=1`,
        body:undefined, kind:'object-delete'},
    ]);
    assert.deepEqual(f.calls.map(c => c.kind), ['read', 'delete', 'read', 'object-bucket', 'object-metadata',
      'object-media', 'object-delete', 'object-metadata', 'object-metadata']);
    assert.deepEqual(f.calls.slice(-2).map(c => c.endpoint),
      [object + '?projection=full&generation=' + generation, object + '?projection=full']);
    await f.pins.remove(receipt);
    await f.objects.remove(pin);
    assert.equal(f.calls.filter(c => c.method === 'DELETE').length, 2);
  }
});

test('no retry or success on failed deletes, retained data or an unproven absence after cleanup', async () => {
  for (const change of [f => { f.onDelete = () => ({status:412}); },
    f => { f.onDelete = () => { throw Error('PRIVATE'); }; }, f => { f.onDelete = () => ok({}); },
    f => { f.absent = f.noDocument = {status:404, body:{}}; }]) {
    const f = fixture();
    change(f);
    await assert.rejects(f.pins.remove(receipt), /native-pin-(conflict|read-unproven|delete-unconfirmed)/);
    await assert.rejects(f.objects.remove(pin), /native-object-delete-unconfirmed/);
    assert.equal(f.calls.filter(c => c.method === 'DELETE').length, 2);
  }
});
