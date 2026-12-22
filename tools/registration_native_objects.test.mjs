import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {canonical, digest, target} from './registration_protection_state.mjs';
import {createNativeObjects} from './registration_native_objects.mjs';

const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const origin = 'https://storage.googleapis.com';
const root = '/storage/v1/b/' + bucket;
const bucketUrl = origin + root + '?fields=kind,name,projectNumber,iamConfiguration';
const insertUrl = origin + '/upload' + root + '/o?uploadType=multipart&ifGenerationMatch=0&projection=full';
const generation = '9007199254740993'; // Unsafe as a JS number.
const runId = 'a'.repeat(32);
const record = {
  kind:'dev-native-window-v1', project:target.project, runId, stamp:'b'.repeat(32), sequence:1,
  binding:digest('binding'), operator:digest('operator'), baseline:digest('baseline'), mirrored:true,
  start:0, end:1800000, attempted:[], restored:[], unconfirmed:null, pending:null, userSteps:0,
};
const entry = {record, checksum:digest(record)};
const ref = {runId, sequence:1, checksum:entry.checksum};
const pin = {...ref, generation};
const bytes = Buffer.from(canonical(entry));
const name = `registrationNativeRecovery/v1/${runId}/1-${ref.checksum}.json`;
const objectUrl = origin + root + '/o/' + encodeURIComponent(name);
const metadataUrl = objectUrl + '?projection=full&generation=' + generation;
const mediaUrl = objectUrl + `?alt=media&generation=${generation}&ifGenerationMatch=${generation}&ifMetagenerationMatch=1`;
const failedCreate = {message:'native-object-create-unconfirmed'};
const failedRead = {message:'native-object-read-unconfirmed'};

function fixture(uniform = true) {
  const calls = [];
  const owner = {entity:'user-operator@example.invalid'};
  const access = uniform ? {acl:[]} : {owner, acl:[{...owner, role:'OWNER'}]};
  const metadata = {kind:'storage#object', bucket, name, generation, metageneration:'1', size:String(bytes.length),
    contentType:'application/json', cacheControl:'private, no-store', ...access};
  const replies = {
    'object-bucket': {status:200, body:{kind:'storage#bucket', name:bucket, projectNumber:target.number,
      iamConfiguration:{publicAccessPrevention:'enforced', uniformBucketLevelAccess:{enabled:uniform}}}},
    'object-create': {status:200, body:structuredClone(metadata)},
    'object-metadata': {status:200, body:metadata},
    'object-media': {status:200, body:new Uint8Array(bytes)},
  };
  const objects = createNativeObjects(async (method, url, body, kind) => {
    calls.push({method, url, body, kind});
    const reply = replies[kind];
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return {objects, calls, replies};
}

test('create writes canonical journal once to the configured DEV bucket and verifies the returned generation', async () => {
  const dev = JSON.parse(readFileSync(new URL('../config/dev.json', import.meta.url), 'utf8'));
  assert.equal(dev.firebase.storageBucket, bucket);
  assert.equal(dev.firebase.projectId, target.project);
  assert.equal(dev.firebase.messagingSenderId, target.number);
  const {objects, calls} = fixture();
  const copy = structuredClone(entry), key = {...ref};
  const creating = objects.create(key, copy);
  copy.record.extra = 'secret'; key.runId = '../';
  assert.equal(await creating, generation);
  assert.deepEqual(calls.map(c => [c.method, c.url, c.kind]), [
    ['GET', bucketUrl, 'object-bucket'], ['POST', insertUrl, 'object-create'],
    ['GET', metadataUrl, 'object-metadata'], ['GET', mediaUrl, 'object-media'],
  ]);
  assert.ok(calls.every(c => c.method === 'POST' || c.body === undefined));
  const {contentType, bytes:body} = calls[1].body;
  assert.match(contentType, /^multipart\/related; boundary=[\w-]+$/);
  const separator = '--' + contentType.split('boundary=')[1];
  assert.ok(Buffer.isBuffer(body));
  assert.deepEqual(body.toString().split('\r\n'), [separator, 'Content-Type: application/json; charset=UTF-8', '',
    canonical({name, cacheControl:'private, no-store', contentType:'application/json'}),
    separator, 'Content-Type: application/json', '', canonical(entry), separator + '--', '']);
});

test('read uses only the supplied generation and checks bucket privacy anew', async () => {
  const {objects, calls, replies} = fixture();
  const key = {...pin};
  const reading = objects.read(key);
  key.generation = '2';
  assert.deepEqual(await reading, entry);
  assert.deepEqual(calls.map(c => c.url), [bucketUrl, metadataUrl, mediaUrl]);
  assert.ok(calls.every(c => c.method === 'GET' && c.body === undefined));
  replies['object-bucket'].body.iamConfiguration.publicAccessPrevention = 'inherited';
  await assert.rejects(objects.read(pin), failedRead);
  assert.equal(calls.length, 4);
});

test('fine-grained ACLs require explicit private insert and a single owner on every access', async () => {
  const {objects, calls, replies} = fixture(false);
  assert.equal(await objects.create(ref, entry), generation);
  assert.equal(calls[1].url, insertUrl + '&predefinedAcl=private');
  assert.deepEqual(await objects.read(pin), entry);
  const meta = replies['object-metadata'].body;
  for (const acl of [undefined, [], [{entity:'allUsers', role:'OWNER'}], [{...meta.owner, role:'READER'}],
    [{...meta.owner, role:'OWNER'}, {entity:'allAuthenticatedUsers', role:'READER'}]]) {
    meta.acl = acl;
    await assert.rejects(objects.read(pin), failedRead);
  }
});

test('invalid references, extra fields or unapproved journal contents never reach the transport', async () => {
  assert.throws(() => createNativeObjects(), /native-object-transport-required/);
  const {objects, calls} = fixture();
  for (const change of [{runId:'../'}, {runId:[runId]}, {runId:runId.toUpperCase()}, {sequence:0},
    {sequence:'1'}, {sequence:1.5}, {sequence:2 ** 53}, {checksum:ref.checksum + '&x=1'},
    {checksum:[ref.checksum]}, {bucket:'other'}, {url:'https://example.invalid'}]) {
    await assert.rejects(objects.create({...ref, ...change}, entry), failedCreate);
    await assert.rejects(objects.read({...pin, ...change}), failedRead);
  }
  for (const value of [undefined, 1, '01', '-1', '0', '1&alt=media', '9223372036854775808', ['1']]) {
    await assert.rejects(objects.read({...pin, generation:value}), failedRead);
  }
  await assert.rejects(objects.read(ref), failedRead);
  for (const key of [pin, {...ref, runId:'b'.repeat(32)}, {...ref, sequence:2}, {...ref, checksum:digest('other')}]) {
    await assert.rejects(objects.create(key, entry), failedCreate);
  }
  for (const data of [{...record, token:'secret'}, {...record, project:'other'}, {...record, kind:'local-native-window-v2'}]) {
    const checksum = digest(data);
    await assert.rejects(objects.create({...ref, checksum}, {record:data, checksum}), failedCreate);
  }
  const hidden = Object.defineProperty({...entry}, 'token', {value:'secret'});
  await assert.rejects(objects.create(ref, hidden), failedCreate);
  await assert.rejects(objects.create(ref, entry, 'other-bucket'), failedCreate);
  await assert.rejects(objects.read(pin, 'other-bucket'), failedRead);
  await assert.rejects(objects.create(ref, {...entry, record:{...record, stamp:'c'.repeat(32)}}), failedCreate);
  assert.equal(calls.length, 0);
});

test('unproven bucket identity or public access prevention blocks all object calls', async () => {
  for (const patch of [{name:'other'}, {kind:'storage#object'}, {projectNumber:'123'}, {error:{}},
    {iamConfiguration:null}, {iamConfiguration:{publicAccessPrevention:'enforced'}},
    {iamConfiguration:{publicAccessPrevention:'inherited', uniformBucketLevelAccess:{enabled:true}}}]) {
    const {objects, calls, replies} = fixture();
    Object.assign(replies['object-bucket'].body, patch);
    await assert.rejects(objects.create(ref, entry), failedCreate);
    await assert.rejects(objects.read(pin), failedRead);
    assert.deepEqual(calls.map(c => c.url), [bucketUrl, bucketUrl]);
  }
});

test('a lost ACK or create-only collision is reconciled by GET only for exactly matching bytes', async () => {
  for (const failure of [Error('timeout with secret'), {status:408}, {status:412}, {status:503}]) {
    const {objects, calls, replies} = fixture();
    replies['object-create'] = failure;
    assert.equal(await objects.create(ref, entry), generation);
    assert.deepEqual(calls.map(c => c.url), [bucketUrl, insertUrl, objectUrl + '?projection=full', mediaUrl]);
    calls.length = 0;
    const other = {...record, stamp:'c'.repeat(32)};
    replies['object-media'].body = Buffer.from(canonical({record:other, checksum:digest(other)}));
    await assert.rejects(objects.create(ref, entry), failedCreate);
    assert.deepEqual(calls.map(c => c.method), ['GET', 'POST', 'GET', 'GET']);
    replies['object-metadata'] = {status:404};
    await assert.rejects(objects.create(ref, entry), failedCreate);
    assert.equal(calls.at(-1).kind, 'object-metadata');
  }
});

test('rejections and contradictory ACKs never fall back to another generation', async () => {
  const metadata = fixture().replies['object-create'].body;
  for (const reply of [undefined, {status:403, body:{error:'secret'}}, {status:302}, {status:200, body:null},
    Object.assign(Error('forbidden'), {code:403}), {status:200, body:metadata, redirected:true},
    {status:200, body:{...metadata, generation:'1&token=secret'}}, {status:200, body:{...metadata, name:'other'}}]) {
    const {objects, calls, replies} = fixture();
    replies['object-create'] = reply;
    await assert.rejects(objects.create(ref, entry), failedCreate);
    assert.deepEqual(calls.map(c => c.method), ['GET', 'POST']);
  }
  const {objects, calls, replies} = fixture();
  replies['object-metadata'].body.generation = '1';
  await assert.rejects(objects.create(ref, entry), failedCreate);
  assert.equal(calls.at(-1).url, metadataUrl);
});

test('rejects altered, noncurrent, public or token-bearing metadata before downloading any bytes', async () => {
  for (const patch of [{name:'other'}, {bucket:'other'}, {kind:'other'}, {error:null}, {generation:'2'},
    {generation:1}, {generation:'1&alt=media'}, {metageneration:'2'}, {cacheControl:'public'},
    {contentType:'text/html'}, {metadata:{firebaseStorageDownloadTokens:'secret'}}, {metadata:{custom:'x'}},
    {acl:[{entity:'allUsers', role:'READER'}]}, {contentEncoding:'gzip'}, {size:'262145'}, {size:bytes.length},
    {timeDeleted:'timestamp'}, {softDeleteTime:'timestamp'}]) {
    const {objects, calls, replies} = fixture();
    Object.assign(replies['object-metadata'].body, patch);
    await assert.rejects(objects.read(pin), failedRead);
    assert.equal(calls.at(-1).kind, 'object-metadata');
  }
});

test('rejects noncanonical, malformed, tampered, truncated and wrong-sequence content', async () => {
  const {objects, replies} = fixture();
  for (const data of [JSON.stringify(entry), canonical(entry) + '\n', '{"secret":', 'null',
    canonical({...entry, record:{...record, userSteps:1}}), canonical(entry).replace('{', '{"checksum":"old",')]) {
    replies['object-media'].body = Buffer.from(data);
    replies['object-metadata'].body.size = String(Buffer.byteLength(data));
    await assert.rejects(objects.read(pin), failedRead);
  }
  replies['object-media'].body = bytes;
  replies['object-metadata'].body.size = String(bytes.length + 1);
  await assert.rejects(objects.read(pin), failedRead);
  replies['object-metadata'].body.size = String(bytes.length);
  replies['object-metadata'].body.name = name.replace('/1-', '/2-');
  await assert.rejects(objects.read({...pin, sequence:2}), failedRead);
});

test('transport errors, redirects and partial responses fail closed without diagnostics or retries', async () => {
  for (const kind of ['object-bucket', 'object-metadata', 'object-media']) {
    for (const reply of [Error('credentials in timeout'), {status:302}, {status:206, body:bytes},
      {status:412}, {status:200, body:'secret'}]) {
      const {objects, calls, replies} = fixture();
      replies[kind] = reply;
      await assert.rejects(objects.read(pin), failedRead);
      assert.equal(calls.at(-1).kind, kind);
      assert.equal(calls.filter(c => c.kind === kind).length, 1);
    }
  }
});
