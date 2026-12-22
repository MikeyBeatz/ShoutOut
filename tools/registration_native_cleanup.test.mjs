import assert from 'node:assert/strict';
import test from 'node:test';
import {digest, target} from './registration_protection_state.mjs';
import {buildNativeUpload, createCleanupObjects, createNativeObjects} from './registration_native_objects.mjs';
import {cleanupPin, createCleanupPins, createNativePins} from './registration_native_pins.mjs';
import {cleanupNativeRecovery} from './registration_native_cleanup.mjs';
import {recoveryFixture} from './registration_native_recovery_fixture.mjs';

const operator = digest('owner'), runId = 'c'.repeat(32);
const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const list = 'https://storage.googleapis.com/storage/v1/b/' + bucket + '/o?prefix=' +
  'registrationNativeRecovery%2Fv1%2F' + runId + '%2F&maxResults=100&fields=kind%2Citems%28name%2Cgeneration%29%2CnextPageToken';
const initial = {kind:'dev-native-window-v1', project:target.project, runId, operator, mirrored:true,
  start:0, end:1800000, attempted:[], restored:[], unconfirmed:null, pending:null, userSteps:0,
  binding:digest('binding'), baseline:digest('baseline')};
const closed = {closed:true, reason:'operator-stop', closedAt:1800001, protectedStateMatched:true};
const ok = body => ({status:200, body:structuredClone(body)});
const failed = {message:'native-cleanup-unconfirmed'};

// Extend the operator fixture with the exact prefix-only list and
// preconditioned deletes that the normal writer cannot perform.
async function fixture({last = closed, orphan = {}, older = {}, count = 2} = {}) {
  const f = recoveryFixture();
  const writer = createNativeObjects(f.send), pins = createNativePins(f.send);
  let head = null, serial = 0;
  async function add(sequence, values, publish = false) {
    const record = {...initial, sequence, stamp:String(++serial).padStart(32,'0'), ...values};
    const checksum = digest(record), ref = {runId:record.runId, sequence:record.sequence, checksum};
    const generation = await writer.create(ref, {record, checksum});
    const pin = {...ref, generation};
    if (publish) head = await pins.publish(pin, head);
    return pin;
  }
  await add(1, older, true);
  if (orphan) await add(2, orphan);
  for (let n = 2; n < count; ++n) await add(n, {}, true);
  const final = await add(count, last, true);
  const activity = [], writes = [], reads = [];
  const state = {operator, email:'OFF', auth:'OFF', firestore:'OFF', size:100, ownerChecks:0};
  const cloud = {verifyOperator:async () => { state.ownerChecks++; return state.operator; }};
  const modes = {read:async k => { reads.push(k); return state[k]; }};
  const dispatch = async (method, url, body, kind) => {
    activity.push(kind);
    if (method !== 'GET') writes.push(kind);
    if (kind === 'object-list') {
      const offset = Number(new URL(url).searchParams.get('pageToken') ?? 0);
      assert.equal(url, list + (offset ? '&pageToken=' + offset : ''));
      const items = [...f.objects.values()].map(({metadata:{name, generation}}) => ({name, generation}))
        .filter(row => row.name.startsWith('registrationNativeRecovery/v1/' + runId + '/'));
      const page = {kind:'storage#objects'};
      if (items.length) page.items = items.slice(offset, offset + state.size);
      if (offset + state.size < items.length) page.nextPageToken = String(offset + state.size);
      return ok(page);
    }
    if (kind === 'cleanup-write') {
      assert.equal(method,'PATCH');
      assert.equal(body.fields.checksum.stringValue, cleanupPin(operator, final).checksum);
      return f.send(method, url, body, 'write');
    }
    if (kind === 'delete') {
      assert.equal(method, 'DELETE');
      if (!f.document || url !== 'https://firestore.googleapis.com/v1/' + f.document.name +
          '?currentDocument.updateTime=' + encodeURIComponent(f.document.updateTime)) return {status:409};
      f.document = null;
      return ok({});
    }
    if (kind === 'object-metadata' || kind === 'object-delete') {
      const u = new URL(url), name = decodeURIComponent(u.pathname.split('/o/')[1]);
      const info = f.objects.get(name)?.metadata;
      if (!info) return {status:404, body:{error:{code:404, message:'No such object: ' + bucket + '/' + name}}};
      if (kind === 'object-delete') {
        assert.equal(method, 'DELETE');
        if (u.search !== '?generation=' + info.generation + '&ifGenerationMatch=' + info.generation +
            '&ifMetagenerationMatch=' + info.metageneration) return {status:412};
        f.objects.delete(name);
        return {status:204, body:{}};
      }
    }
    return f.send(method, url, body, kind);
  };
  const clean = overrides => cleanupNativeRecovery({send:dispatch, cloud, modes, runId, checksum:final.checksum, ...overrides});
  return {f, activity, reads, writes, state, dispatch, add, clean, final};
}

test('ordinary clients have no cleanup capability and the transport can reconstruct only canonical uploads',async () => {
  const {f, final, dispatch} = await fixture();
  assert.deepEqual(Object.keys(createNativeObjects(dispatch)).sort(), ['create','read']);
  assert.deepEqual(Object.keys(createNativePins(dispatch)).sort(), ['get','publish']);
  assert.equal(createCleanupObjects(dispatch, runId).create, undefined);
  assert.equal(createCleanupPins(dispatch).publish, undefined);
  const entry = f.entry(), upload = buildNativeUpload(entry);
  const lines = upload.bytes.toString().split('\r\n');
  assert.equal(upload.contentType,'multipart/related; boundary=registrationNativeRecovery-v1');
  assert.equal(JSON.parse(lines[3]).name,'registrationNativeRecovery/v1/' + runId + '/2-' + final.checksum + '.json');
  assert.equal(lines[7], [...f.objects.values()].at(-1).bytes.toString());
  assert.throws(() => buildNativeUpload({...entry, password:'must not upload'}));
  assert.throws(() => buildNativeUpload({...entry, checksum:'a'.repeat(64)}));
  assert.throws(() => buildNativeUpload(entry, 'extra'));
  await assert.rejects(createCleanupObjects(dispatch, runId).remove({...final,runId:'d'.repeat(32)}));
});

test('cleanup verifies all pages, removes same-run orphans and retires the receipt last',async () => {
  const {f, clean, reads, state, writes, add} = await fixture();
  state.size = 1;
  const unrelated = await add(1, {runId:'9'.repeat(32)});
  assert.deepEqual(await clean(),{clean:true,filesRemoved:3});
  assert.equal(f.document,null);
  assert.deepEqual(writes,['object-delete','object-delete','cleanup-write','object-delete','delete']);
  assert.deepEqual([...f.objects.values()].map(v => v.metadata.generation),[unrelated.generation]);
  assert.deepEqual(reads.slice(-3),['email','auth','firestore']);
  assert.deepEqual(await clean(),{clean:true,filesRemoved:0});
  assert.equal(writes.length,5);
});

test('unproven closure, wrong owner, wrong version or foreign contents never trigger a delete',async () => {
  for (const options of [{last:{}}, {last:{...closed,protectedStateMatched:false}},
    {last:{...closed,operator:digest('other')}}, {older:{binding:digest('other')}},
    {last:{...closed,rehearsal:true}}, {orphan:{rehearsal:true}}, {orphan:{...closed,protectedStateMatched:false}},
    {orphan:{baseline:digest('other')}}, {orphan:{operator:digest('other')}},
    {orphan:{start:10,end:1800010}}, {orphan:{sequence:3}}]) {
    const {clean,writes} = await fixture(options);
    await assert.rejects(clean(), failed);
    assert.deepEqual(writes,[]);
  }
  for (const changes of [{checksum:'0'.repeat(64)}, {runId:'9'.repeat(32)}, {runId:'../'}, {checksum:undefined},
    {rehearsal:true}, {rehearsal:'false'}]) {
    const {clean,writes} = await fixture();
    await assert.rejects(clean(changes),failed);
    assert.deepEqual(writes,[]);
  }
  for (const key of ['email','auth','firestore']) {
    const {clean,state,writes} = await fixture();
    state[key] = 'UNENFORCED';
    await assert.rejects(clean(),failed);
    assert.deepEqual(writes,[]);
  }
});

test('corruption, missing receipt, re-upload or extra permissions abort before the first deletion',async () => {
  for (const change of [
    ({f}) => { f.document = null; },
    ({f}) => { f.objects.delete([...f.objects.keys()].at(-1)); },
    ({f}) => { [...f.objects.values()].at(-1).metadata.generation = '123'; },
    ({f}) => { [...f.objects.values()][1].metadata.acl.push({role:'READER'}); },
    ({f}) => { [...f.objects.values()][1].bytes[0] ^= 1; },
  ]) {
    const q = await fixture();
    change(q);
    await assert.rejects(q.clean(),failed);
    assert.deepEqual(q.writes,[]);
  }
});

test('rejects invalid pages, a different prefix, duplicate entries and cyclic page tokens',async () => {
  for (const change of [
    page => { page.nextPageToken = 'loop'; }, page => { page.nextPageToken = 'x&extra'; },
    page => { page.items[0].name = 'businessLogos/object'; }, page => { page.items[0].generation = '0'; },
    page => { page.items.push(page.items[0]); }, page => { page.items[0].secret = 'x'; },
    page => { page.prefixes = []; }, page => { page.kind = 'other'; }, page => { page.items = null; },
  ]) {
    const {clean, dispatch, writes} = await fixture();
    const send = async (...args) => {
      if (args[3] === 'object-list' && args[1].endsWith('pageToken=loop')) {
        return ok({kind:'storage#objects',nextPageToken:'loop'});
      }
      const reply = await dispatch(...args);
      if (args[3] === 'object-list') change(reply.body);
      return reply;
    };
    await assert.rejects(clean({send}), failed);
    assert.deepEqual(writes,[]);
  }
});

test('rechecks ownership, three OFF modes and exact receipt immediately before a DELETE',async () => {
  for (const change of [
    q => { q.state.operator = digest('other'); }, q => { q.state.auth = 'ENFORCED'; },
    q => { q.f.document.updateTime = new Date(5000).toISOString(); },
  ]) {
    const q = await fixture();
    let media = 0;
    const send = async (...args) => {
      const reply = await q.dispatch(...args);
      if (args[3] === 'object-media' && ++media === 4) change(q);
      return reply;
    };
    await assert.rejects(q.clean({send}), failed);
    assert.deepEqual(q.writes,[]);
  }
});

test('recovers after a crash at each boundary, including the last object and the final pointer', async () => {
  for (let crash = 1; crash <= 5; crash++) {
    const q = await fixture();
    const send = async (...args) => {
      if (q.writes.length === crash) throw Error('disconnected');
      return q.dispatch(...args);
    };
    await assert.rejects(q.clean({send}),failed);
    assert.equal(q.writes.length,crash);
    const remaining = q.f.objects.size;
    assert.deepEqual(await q.clean(),{clean:true,filesRemoved:remaining});
    assert.deepEqual(q.writes,['object-delete','object-delete','cleanup-write','object-delete','delete']);
    assert.equal(q.f.document,null);
    assert.equal(q.f.objects.size,0);
  }
});

test('a cleanup marker cannot be resumed with a different owner or checksum or a changed last object', async () => {
  const q = await fixture();
  await assert.rejects(q.clean({send:(...args) => {
    if (q.writes.length === 3) throw Error('disconnected');
    return q.dispatch(...args);
  }}),failed);
  q.state.operator = digest('other');
  await assert.rejects(q.clean(), failed);
  q.state.operator = operator;
  await assert.rejects(q.clean({checksum:'0'.repeat(64)}),failed);
  await assert.rejects(q.clean({checksum:q.f.document.fields.checksum.stringValue}),failed);
  [...q.f.objects.values()][0].metadata.generation = '11';
  await assert.rejects(q.clean(),failed);
  assert.equal(q.writes.length,3);
});

test('lost mutation responses are reconciled by reads without retries', async () => {
  const q = await fixture();
  const send = async (...args) => {
    const response = await q.dispatch(...args);
    if (args[0] !== 'GET') throw Error('private response must not be forwarded');
    return response;
  };
  assert.deepEqual(await q.clean({send}),{clean:true,filesRemoved:3});
  assert.deepEqual(q.writes,['object-delete','object-delete','cleanup-write','object-delete','delete']);
});

test('late orphan or rejected CAS keeps the terminal evidence and prevents deleting the last object',async () => {
  for (const late of [false,true]) {
    const q = await fixture();
    const send = async (...args) => {
      if (args[3] === 'cleanup-write') return {status:409};
      const result = await q.dispatch(...args);
      if (late && args[3] === 'object-delete' && q.writes.length === 2) await q.add(2,{});
      return result;
    };
    await assert.rejects(q.clean({send}),failed);
    assert.equal(q.f.document.fields.checksum.stringValue,q.final.checksum);
    assert.equal(q.f.objects.size,late ? 2 : 1);
    assert.deepEqual(q.writes,['object-delete','object-delete']);
  }
});

test('a concurrent cleaner losing a generation or receipt cannot continue removing data',async () => {
  const q = await fixture();
  // Both workers have confirmed the first generation, but only one can delete it.
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  let entered;
  const blocked = new Promise(resolve => { entered = resolve; });
  const send = async (...args) => {
    if (args[3] === 'object-delete') {
      entered();
      await wait;
      return {status:412};
    }
    return q.dispatch(...args);
  };
  const loser = q.clean({send});
  await blocked;
  assert.deepEqual(await q.clean(),{clean:true,filesRemoved:3});
  release();
  await assert.rejects(loser,failed);
  assert.deepEqual(q.writes,['object-delete','object-delete','cleanup-write','object-delete','delete']);
});

test('restart after removing the last generation needs specific 404 by generation and name',async () => {
  for (const versioned of [true,false]) {
    const q = await fixture();
    await assert.rejects(q.clean({send:(...args) => {
      if (q.writes.length === 4) throw Error('disconnected');
      return q.dispatch(...args);
    }}),failed);
    await assert.rejects(q.clean({send:async (...args) => {
      if (args[3] === 'object-metadata' && new URL(args[1]).searchParams.has('generation') === versioned) {
        return {status:404,body:{error:{code:404,message:'missing bucket'}}};
      }
      return q.dispatch(...args);
    }}),failed);
    assert.equal(q.writes.length,4);
    assert.deepEqual(await q.clean(),{clean:true,filesRemoved:0});
  }
});

test('complete 45-version window uses one terminal CAS, 45 object deletes and one receipt delete',async () => {
  const {clean, activity, reads, state} = await fixture({orphan:null,count:45});
  assert.deepEqual(await clean(),{clean:true,filesRemoved:45});
  const counts = {};
  for (const kind of activity) counts[kind] = (counts[kind] ?? 0) + 1;
  assert.deepEqual(counts,{'object-delete':45, 'cleanup-write':1, delete:1, 'object-list':4,
    'object-bucket':95, 'object-metadata':181, 'object-media':91, read:55});
  assert.equal(reads.length,150);
  assert.equal(state.ownerChecks,51);
});
