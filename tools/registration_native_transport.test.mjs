import assert from 'node:assert/strict';
import test from 'node:test';
import {digest, target} from './registration_protection_state.mjs';
import {transportFixture as fixture} from './registration_native_transport_fixture.mjs';
import {buildNativeUpload, createNativeObjects, createCleanupObjects} from './registration_native_objects.mjs';
import {createNativePins} from './registration_native_pins.mjs';
import {inspectNativeRecovery, openPrivateNativeStore} from './registration_native_recovery.mjs';

const operator = digest('dev-owner'), runId = 'c'.repeat(32);
const cloud = {verifyOperator:async () => operator};
const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const storage = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const bucketUrl = storage + '?fields=kind,name,projectNumber,iamConfiguration';
const uploadUrl = storage.replace('/storage/', '/upload/storage/') +
  '/o?uploadType=multipart&ifGenerationMatch=0&projection=full&predefinedAcl=private';
const base = 'projects/shoutout-dev-46c81/databases/(default)/documents/';
const api = 'https://firestore.googleapis.com/v1/';
const logicalDoc = base + 'registrationNativeRecovery/pilotV1';
const logical = 'registrationNativeRecovery/v1/' + runId + '/';
const drill = 'registrationNativeDrill/recoveryV1';
const failure = {message:'native-recovery-transport-rejected'};
const pending = {attempted:['email'], unconfirmed:'email', pending:{field:'email', value:'AUDIT'}};
const wrap = record => ({record, checksum:digest(record)});

for (const rehearsal of [false, true]) {
  test('only physical resources in ' + (rehearsal ? 'rehearsal' : 'pilot') +
    ' through lost replies, independent inspection, OFF recovery, paging and cleanup', async () => {
    const f = fixture(rehearsal), start = f.open('start');
    f.drop = true;
    await f.append(start, f.entry(1));
    const prior = f.entry(2, pending);
    await f.append(start, prior);
    assert.deepEqual(await f.inspect(), {runId, sequence:2, checksum:prior.checksum, closed:false});
    const store = await openPrivateNativeStore({send:f.open('restore'), cloud, operator, runId, rehearsal,
      restoring:true, expectedChecksum:prior.checksum});
    const emergency = {...prior.record, emergency:true, reason:'interrupted'};
    await store.save(wrap(store.stampRecord(emergency)));
    const returning = {...emergency, unconfirmed:null, pending:{field:'email', value:'OFF'}};
    await store.save(wrap(store.stampRecord(returning)));
    assert.equal(await store.confirm(), true);
    assert.equal(await store.confirmVersion(), true);
    const last = wrap(store.stampRecord({...returning, pending:null, closed:true, restored:['email'],
      closedAt:1500, protectedStateMatched:true}));
    await store.save(last);
    store.close();
    assert.equal((await f.inspect()).closed, true);
    await assert.rejects(f.cleanup(prior.checksum));
    assert.equal(f.files.size, 5);
    assert.deepEqual(await f.cleanup(last.checksum), {clean:true, filesRemoved:5});
    assert.equal(f.files.size, 0);
    assert.equal((await f.cleanup(last.checksum)).filesRemoved, 0);
    assert.equal(f.calls.filter(c => c[0] === 'DELETE').length, 6);
    assert.equal(f.calls.filter(c => c[0] === 'POST').length, 5);
    assert.equal(f.calls.filter(c => c[0] === 'PATCH').length, 6);
    assert.ok(f.calls.some(c => c[1].includes('&pageToken=a%2Bb%2F%3D%3D')));
    for (const [method, url, options] of f.calls) {
      const other = rehearsal ? 'registrationNativeRecovery/' : 'registrationNativeDrill/';
      assert.ok(!decodeURIComponent(url).includes(other));
      if (method === 'PATCH') assert.equal(options.body.name, f.doc);
      if (method === 'POST') assert.ok(!options.body.toString().includes(other));
    }
  });
}

async function prime(send) {
  await send('GET', api + logicalDoc, undefined, 'read');
  await send('GET', bucketUrl, undefined, 'object-bucket');
}

test('invalid sessions, cross-project and cross-mode dispatch fail before an HTTP request', async () => {
  const f = fixture(true);
  for (const extra of [{operator:'owner'}, {runId:undefined}, {runId:runId + '/'}, {rehearsal:undefined},
    {rehearsal:1}, {request:undefined}, {mode:'check'}]) {
    assert.throws(() => f.open('restore', extra), failure);
  }
  for (const mode of ['start','inspect','restore','cleanup']) {
    const send = f.open(mode);
    for (const args of [
      ['GET', api + logicalDoc, undefined,'read',true],
      ['GET', api + logicalDoc, {},'read'],
      ['GET', api + logicalDoc + '?mask.fieldPaths=secret',undefined,'read'],
      ['GET', api + base + drill,undefined,'read'],
      ['GET', api.replace('https://','https://user@') + logicalDoc,undefined,'read'],
      ['GET', bucketUrl.replace(target.project,'another-dev'),undefined,'object-bucket'],
      ['GET', storage + '/o?prefix=' + encodeURIComponent(logical),undefined,'object-list'],
      ['GET', storage + '/o?prefix=' + encodeURIComponent(logical + '../') +
        '&maxResults=100&fields=kind%2Citems%28name%2Cgeneration%29%2CnextPageToken',undefined,'object-list'],
      ['POST', uploadUrl,buildNativeUpload(f.entry(1)),'object-create'],
      ['PATCH', api + logicalDoc + '?currentDocument.exists=false', {},'write'],
      ['PATCH', api + logicalDoc, {},'cleanup-write'],
      ['DELETE', api + logicalDoc,undefined,'delete'],
      ['PUT', api + logicalDoc,undefined,'read'],
    ]) await assert.rejects(send(...args),failure);
  }
  assert.equal(f.calls.length, 0);
});

test('one-shot uploads must match the complete body and may only publish their own verified generation', async () => {
  const f = fixture(), send = f.open('start');
  await prime(send);
  const entry = f.entry(1), payload = buildNativeUpload(entry);
  const bad = payload.bytes.toString().replace('private, no-store', 'public, max-age=60');
  const before = f.calls.length;
  for (const item of [{...payload, sharing:true}, {...payload, bytes:Buffer.from(bad)},
    {...payload,contentType:'application/json'}, buildNativeUpload(f.entry(1,{operator:digest('other')})),
    buildNativeUpload(f.entry(1,{rehearsal:true})), buildNativeUpload(f.entry(1,{runId:'a'.repeat(32)})),
    buildNativeUpload(f.entry(2)), buildNativeUpload(f.entry(1,{...pending}))]) {
    await assert.rejects(send('POST',uploadUrl,item,'object-create'), failure);
  }
  for (const url of [uploadUrl.replace('private','publicRead'),uploadUrl.replace('Match=0','Match=1'),
    uploadUrl + '&name=other']) {
    await assert.rejects(send('POST',url,payload,'object-create'), failure);
  }
  assert.equal(f.calls.length,before);
  const ref = {runId,sequence:1,checksum:entry.checksum};
  const generation = await createNativeObjects(send).create(ref,entry);
  const pin = {...ref, generation};
  await assert.rejects(send('POST',uploadUrl,payload,'object-create'), failure);
  const patch = api + logicalDoc + '?currentDocument.exists=false';
  const doc = {name:logicalDoc, fields:{runId:{stringValue:runId}, generation:{stringValue:generation},
    sequence:{integerValue:'1'}, checksum:{stringValue:ref.checksum}}};
  for (const body of [{...doc, name:base + drill}, {...doc, fields:{...doc.fields, email:{stringValue:'x'}}},
    {...doc, fields:{...doc.fields, generation:{stringValue:'102'}}}]) {
    await assert.rejects(send('PATCH', patch, body, 'write'), failure);
  }
  await assert.rejects(send('PATCH', patch.replace('false','true'), doc, 'write'), failure);
  assert.equal(f.calls.filter(c => c[0] !== 'GET').length,1);
  await createNativePins(send).publish(pin,null);
  await assert.rejects(send('PATCH',patch,doc,'write'), failure);
  assert.equal(f.calls.filter(c => c[0] !== 'GET').length,2);
});

test('restore only carries forward a pre-existing non-OFF pending intent and never expands its authority', async () => {
  const f = fixture(), start = f.open('start');
  await f.append(start, f.entry(1));
  const head = await f.append(start, f.entry(2, pending));
  const send = f.open('restore');
  await prime(send);
  await createNativeObjects(send).read(head.pin);
  const before = f.calls.length;
  const emergency = {reason:'interrupted', emergency:true};
  for (const changes of [pending, {...emergency, attempted:['email','auth']},
    {...emergency, ...pending, baseline:digest('changed')},
    {...emergency, ...pending, binding:digest('changed')},
    {...emergency, ...pending, unconfirmed:'auth', pending:{field:'auth', value:'UNENFORCED'},
      attempted:['email','auth']}]) {
    const payload = buildNativeUpload(f.entry(3, changes));
    await assert.rejects(send('POST', uploadUrl, payload, 'object-create'), failure);
  }
  assert.equal(f.calls.length, before);
  await f.append(send, f.entry(3,{...emergency, attempted:['email']}));
  const forged = buildNativeUpload(f.entry(4,{...emergency, ...pending}));
  await assert.rejects(send('POST',uploadUrl,forged,'object-create'),failure);
  assert.equal(f.calls.filter(c => c[0] === 'POST').length,3);
});

test('inspection requires an exact head and pinned metadata before reading either physical object', async () => {
  const f = fixture(true), start = f.open('start');
  const first = await f.append(start,f.entry(1));
  const second = await f.append(start,f.entry(2));
  const send = f.open('inspect',{runId:undefined});
  const address = ({sequence,checksum}) => storage + '/o/' + encodeURIComponent(logical + sequence + '-' +
    checksum + '.json');
  const metadata = pin => address(pin) + '?projection=full&generation=' + pin.generation;
  const media = pin => address(pin) + '?alt=media&generation=' + pin.generation + '&ifGenerationMatch=' +
    pin.generation + '&ifMetagenerationMatch=1';
  await assert.rejects(send('GET',metadata(second.pin),undefined,'object-metadata'),failure);
  await prime(send);
  const before = f.calls.length;
  for (const u of [metadata(first.pin),metadata(second.pin) + '&alt=media',
    metadata(second.pin).replace('%2F','%2f'),metadata({...second.pin,generation:'555'}),metadata(second.pin) + '#',
    metadata(second.pin).replace(runId,'d'.repeat(32)),address(second.pin) + '?projection=full']) {
    await assert.rejects(send('GET',u,undefined,'object-metadata'),failure);
  }
  await assert.rejects(send('GET',media(second.pin),undefined,'object-media'),failure);
  assert.equal(f.calls.length,before);
  await send('GET',metadata(second.pin),undefined,'object-metadata');
  await assert.rejects(send('GET',media(second.pin).replace('MetagenerationMatch=1','MetagenerationMatch=2'),
    undefined,'object-media'),failure);
  await assert.rejects(send('DELETE',media(second.pin).replace('alt=media&',''),undefined,'object-delete'),failure);
  assert.equal((await send('GET',media(second.pin),undefined,'object-media')).status,200);
  assert.equal(f.calls.length,before+2);
  await assert.rejects(createNativePins(f.open('inspect',{runId:'d'.repeat(32)})).get());
  await assert.rejects(inspectNativeRecovery({send:f.open('inspect',{operator:digest('other')}),cloud,rehearsal:true}));
  const tampered = f.open('inspect',{request:async (...args) => {
    const reply = await f.request(...args);
    reply.body.name = logicalDoc;
    return reply;
  }});
  await assert.rejects(tampered('GET',api+logicalDoc,undefined,'read'),failure);
});

test('cleanup restarts after the last generation disappeared but before receipt deletion', async () => {
  const f = fixture(true), start = f.open('start');
  await f.append(start,f.entry(1));
  const last = f.entry(2,{closed:true,closedAt:2000,reason:'operator-stop',protectedStateMatched:true});
  await f.append(start,last);
  let interrupted = false;
  await assert.rejects(f.cleanup(last.checksum, {request:async (...args) => {
    if (interrupted) throw Error('unavailable');
    const reply = await f.request(...args);
    if (args[0] === 'DELETE' && !f.files.size) interrupted = true;
    return reply;
  }}));
  assert.equal(interrupted,true);
  assert.equal(f.calls.filter(([method]) => method === 'DELETE').length,2);
  assert.deepEqual(await f.cleanup(last.checksum),{clean:true,filesRemoved:0});
  assert.equal(f.calls.filter(([method]) => method === 'DELETE').length,3);
});

test('cleanup rejects foreign physical names and unissued page tokens, with no deletion or retry', async () => {
  const f = fixture(true), start = f.open('start');
  await f.append(start,f.entry(1));
  const send = f.open('cleanup',{request:async (...args) => {
    const r = await f.request(...args);
    if (r.body.kind === 'storage#objects') r.body.items[0].name = logical + '1-' + f.entry(1).checksum + '.json';
    return r;
  }});
  await prime(send);
  await assert.rejects(createCleanupObjects(send,runId).list());
  const before = f.calls.length;
  const listUrl = storage + '/o?prefix=' + encodeURIComponent(logical) +
    '&maxResults=100&fields=kind%2Citems%28name%2Cgeneration%29%2CnextPageToken&pageToken=other';
  await assert.rejects(send('GET',listUrl,undefined,'object-list'), failure);
  assert.equal(f.calls.length,before);
  assert.equal(f.calls.filter(([method]) => method === 'DELETE').length,0);
});

test('a failed refresh cannot leave an older empty slot or bucket check usable for writing', async () => {
  for (const url of [api + logicalDoc, bucketUrl]) {
    const f = fixture();
    let failed = false;
    const send = f.open('start',{request:async (...args) => {
      if (failed) throw Error('unavailable');
      return f.request(...args);
    }});
    await prime(send);
    failed = true;
    await assert.rejects(send('GET',url,undefined,url === bucketUrl ? 'object-bucket' : 'read'),failure);
    failed = false;
    await assert.rejects(send('POST',uploadUrl,buildNativeUpload(f.entry(1)),'object-create'), failure);
    assert.equal(f.files.size,0);
  }
});

test('no simultaneous dispatch and no raw provider errors', async () => {
  const f = fixture(), send = f.open('inspect',{request:async () => { throw Error('secret data'); }});
  const first = send('GET',api+logicalDoc,undefined,'read');
  await Promise.all([assert.rejects(send('GET',bucketUrl,undefined,'object-bucket'),failure),
    assert.rejects(first,failure)]);
});
