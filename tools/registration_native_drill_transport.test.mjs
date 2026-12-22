import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import test from 'node:test';
import {digest, target} from './registration_protection_state.mjs';
import {drillEntry, drillUpload} from './registration_native_objects.mjs';
import {createDrillTransport, openDrillTransport} from './registration_native_drill_transport.mjs';

const email = 'owner@example.invalid', operator = digest(email), runId = 'c'.repeat(32);
const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const storage = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const upload = storage.replace('/storage/', '/upload/storage/') +
  '/o?uploadType=multipart&ifGenerationMatch=0&projection=full&predefinedAcl=private';
const rules = 'https://firebaserules.googleapis.com/v1/projects/' + target.project;
const iam = 'https://cloudresourcemanager.googleapis.com/v3/projects/696035472864:getIamPolicy';
const doc = 'projects/shoutout-dev-46c81/databases/(default)/documents/registrationNativeDrill/handoverV1';
const url = 'https://firestore.googleapis.com/v1/' + doc;
const pilot = url.replace('registrationNativeDrill/handoverV1', 'registrationNativeRecovery/pilotV1');
const exists = url + '?currentDocument.exists=false';
const version = url + '?currentDocument.updateTime=2026-12-22T21%3A00%3A00.123456Z';
const policyUrl = storage + '?ifMetagenerationMatch=9007199254740993';
const enforced = {iamConfiguration:{publicAccessPrevention:'enforced'}};
const failed = {message:'native-drill-request-unconfirmed'};
const noSession = {message:'native-drill-session-unavailable'};
const noOwner = {message:'native-drill-owner-unproven'};

function object(sequence, id = runId) {
  const {checksum} = drillEntry(id, sequence, operator);
  const name = `registrationNativeDrill/v1/${id}/${sequence}-${checksum}.json`;
  const base = storage + '/o/' + encodeURIComponent(name);
  const conditions = 'generation=123&ifGenerationMatch=123&ifMetagenerationMatch=1';
  return {
    metadata:base + '?projection=full', media:base + '?alt=media&' + conditions, remove:base + '?' + conditions,
    upload:drillUpload(id, sequence, operator),
    document:{name:doc, fields:{runId:{stringValue:id}, sequence:{integerValue:String(sequence)},
      checksum:{stringValue:checksum}, generation:{stringValue:'123'}}},
  };
}
const first = object(1), second = object(2);

function fixture() {
  const f = {
    account:{user:{email}, tokens:{refresh_token:'refresh'}}, access:'access', identities:[], calls:[],
    info:{email, email_verified:true, scopes:['https://www.googleapis.com/auth/cloud-platform']},
    policy:{etag:'etag', bindings:[{role:'roles/owner', members:['user:' + email]}]},
    reply:() => ({status:200, data:{ok:true}}),
  };
  class Client {
    constructor(options) { this.options = options; }
    async request(request) {
      const endpoint = this.options.urlPrefix + request.path;
      f.calls.push({options:this.options, request, endpoint});
      const {status, data, chunks, stream, headers, redirected} = endpoint === iam ? {status:200, data:f.policy} :
        f.reply(request);
      const body = stream ?? Readable.from(chunks ?? (data === undefined ? [] : [Buffer.from(JSON.stringify(data))]));
      return {status, response:{headers:new Headers(headers), redirected}, body};
    }
  }
  const login = {
    getGlobalDefaultAccount:() => f.account,
    setActiveAccount(_options, account) { f.active = account; },
    getAccessToken:async () => ({access_token:f.access}),
  };
  f.open = mode => createDrillTransport(mode, {login, Client, tokenInfo:async access => {
    f.identities.push(access);
    return f.info;
  }});
  f.operations = () => f.calls.filter(c => c.endpoint !== iam);
  return f;
}

test('one verified CLI owner, no fallback on refresh or permission drift, no returned credentials', async () => {
  await assert.rejects(openDrillTransport('start'), noSession);
  await assert.rejects(openDrillTransport('check', {}), noSession);
  for (const change of [{account:null}, {access:'refresh'}, {access:''}, {policy:{bindings:[]}},
    {info:{...fixture().info, email:'other'}}, {info:{...fixture().info, email_verified:false}},
    {info:{...fixture().info, scopes:[]}}]) {
    const f = Object.assign(fixture(), change);
    await assert.rejects(f.open('check'), noSession);
    assert.equal(f.operations().length, 0);
    assert.ok(!f.identities.includes('refresh'));
  }
  const f = fixture(), session = await f.open('prepare');
  assert.equal(f.active, f.account);
  assert.deepEqual(Object.keys(session).sort(), ['operator','send','verifyOperator']);
  assert.equal(session.operator, operator);
  assert.equal(await session.verifyOperator(), operator);
  assert.deepEqual(f.identities, ['access']);
  f.access = 'new-access';
  assert.equal(await session.verifyOperator(), operator);
  assert.deepEqual(f.identities, ['access','new-access']);
  f.policy.bindings[0].condition = {};
  await assert.rejects(session.send('POST', upload, first.upload, 'object-create'), failed);
  assert.equal(f.operations().length, 0);
  delete f.policy.bindings[0].condition;
  f.info.email = 'other@example.invalid'; f.access = 'foreign-access';
  await assert.rejects(session.verifyOperator(), noOwner);
  f.account = null;
  await assert.rejects(session.verifyOperator(), noOwner);
  await assert.rejects(session.send('GET', pilot, undefined, 'read'), failed);
  assert.equal(f.operations().length, 0);
});

test('read-only inventory permits only the exact DEV release, ruleset, bucket and receipt routes', async () => {
  const f = fixture(), {send} = await f.open('check');
  for (const endpoint of [storage + '?fields=kind,name,projectNumber,metageneration,iamConfiguration,cors,' +
    'retentionPolicy,softDeletePolicy,versioning,defaultEventBasedHold,lifecycle',
    storage + '/iam?optionsRequestedPolicyVersion=3', storage + '/defaultObjectAcl?fields=kind,items(entity,role)',
    rules + '/releases/firebase.storage/' + bucket, rules + '/rulesets/abc-2']) {
    assert.deepEqual(await send('GET', endpoint, undefined, 'policy-read'), {status:200, body:{ok:true}});
  }
  await send('GET', storage + '?fields=kind,name,projectNumber,iamConfiguration', undefined, 'object-bucket');
  await send('GET', pilot, undefined, 'read');
  await send('GET', url, undefined, 'read');
  for (const {request, options, endpoint} of f.calls) {
    assert.deepEqual(options, {auth:false, urlPrefix:new URL(endpoint).origin});
    assert.equal(request.method, endpoint === iam ? 'POST' : 'GET');
    assert.equal(request.headers.Authorization, 'Bearer access');
    assert.equal(request.path.includes('access'), false);
    assert.equal(request.responseType, 'stream');
    assert.deepEqual(request.skipLog, {body:true,resBody:true,queryParams:true});
    assert.equal(request.resolveOnHTTPError, true);
    assert.equal(request.ignoreQuotaProject, true);
    assert.equal(request.timeout, 15000);
    assert.equal(request.redirect, 'error');
    assert.equal(request.retries, 0);
  }
  const before = f.calls.length;
  for (const args of [['GET', rules + '/rulesets/../bad', undefined, 'policy-read'],
    ['GET', storage + '/o', undefined, 'object-bucket'], ['GET', url, {}, 'read'],
    ['GET', pilot + '?mask.fieldPaths=secret', undefined, 'read'],
    ['GET', url.replace(target.project,'other'), undefined, 'read'],
    ['GET', url.replace('https://','https://user@'), undefined, 'read'],
    ['POST', iam, {options:{requestedPolicyVersion:3}}, 'read']]) {
    await assert.rejects(send(...args), failed);
  }
  assert.equal(f.calls.length, before);
});

test('no crossing modes, writing pilotV1 or permitting extra operation flags', async () => {
  for (const mode of ['check','enforce','prepare','cleanup']) {
    const f = fixture(), {send} = await f.open(mode);
    await send('GET', pilot, undefined, 'read');
    for (const [only, ...request] of [
      ['enforce','PATCH', policyUrl, enforced, 'policy-enforce'],
      ['prepare','POST', upload, first.upload, 'object-create'],
      ['prepare','PATCH', exists, first.document, 'write'],
      ['cleanup','DELETE', first.remove, undefined, 'object-delete'],
      ['cleanup','DELETE', version, undefined, 'delete'],
      ['none','PATCH', exists.replace(url, pilot), first.document, 'write'],
      ['none','DELETE', version.replace(url, pilot), undefined, 'delete'],
      ['none','GET', url, undefined, 'read', true],
    ]) if (only !== mode) await assert.rejects(send(...request), failed);
    assert.equal(f.operations().length, 1);
  }
});

test('enforcement allows a single compare-and-set of public access prevention and no other settings', async () => {
  const f = fixture(), {send} = await f.open('enforce');
  const patch = (endpoint, body) => send('PATCH', endpoint, body, 'policy-enforce');
  for (const endpoint of [storage, storage + '?ifMetagenerationMatch=0', policyUrl + '&x=1',
    storage + '?ifMetagenerationMatch=9223372036854775808',
    policyUrl.replace(bucket,'foreign'), policyUrl + '#fragment']) {
    await assert.rejects(patch(endpoint, enforced), failed);
  }
  for (const body of [{...enforced, acl:[]}, {iamConfiguration:{publicAccessPrevention:'inherited'}},
    {iamConfiguration:{...enforced.iamConfiguration, uniformBucketLevelAccess:{enabled:true}}}]) {
    await assert.rejects(patch(policyUrl, body), failed);
  }
  const value = structuredClone(enforced), result = patch(policyUrl, value);
  value.iamConfiguration.publicAccessPrevention = 'inherited';
  await result;
  await assert.rejects(patch(policyUrl, enforced), failed);
  assert.equal(f.operations().length, 1);
  assert.deepEqual(f.operations()[0].request.body, enforced);
  assert.equal(f.operations()[0].request.queryParams.get('ifMetagenerationMatch'), '9007199254740993');
  assert.deepEqual(f.calls.map(c => c.endpoint), [iam, iam, storage]);
});

test('only two canonical private objects and corresponding conditional pins for one operator and run', async () => {
  const f = fixture(), {send} = await f.open('prepare');
  const post = (body, endpoint = upload) => send('POST', endpoint, body, 'object-create');
  const publish = (endpoint, body) => send('PATCH', endpoint, body, 'write');
  for (const endpoint of [upload.replace('ifGenerationMatch=0','ifGenerationMatch=1'),
    upload.replace('&predefinedAcl=private',''), upload.replace('private','publicRead'), upload + '&name=x']) {
    await assert.rejects(post(first.upload, endpoint), failed);
  }
  for (const body of [drillUpload(runId,1,digest('other')), {...first.upload,contentType:'text/plain'},
    {...first.upload,bytes:Buffer.concat([first.upload.bytes,Buffer.from('x')])},
    {...first.upload,bytes:Buffer.from(first.upload.bytes.toString().replace('Drill','Recovery'))}]) {
    await assert.rejects(post(body), failed);
  }
  for (const [endpoint, body] of [[exists, second.document], [version, first.document],
    [version + '&x=1', second.document], [exists,{...first.document, name:'wrong'}],
    [exists,{...first.document,fields:{...first.document.fields,extra:{stringValue:'secret'}}}]]) {
    await assert.rejects(publish(endpoint, body), failed);
  }
  await post(first.upload);
  await publish(exists, first.document);
  await assert.rejects(post(object(2,'d'.repeat(32)).upload), failed);
  await post(second.upload);
  await publish(version, second.document);
  await assert.rejects(post(first.upload), failed);
  assert.deepEqual(f.operations().map(c => c.request.method), ['POST','PATCH','POST','PATCH']);
  assert.deepEqual(f.operations()[0].request.body, first.upload.bytes);
  assert.equal(f.operations()[0].request.headers['Content-Type'], first.upload.contentType);
  assert.equal(f.operations()[1].request.headers['Content-Type'], 'application/json');
});

test('cleanup requires the exact digest, generation pair, original metadata version and document timestamp', async () => {
  const f = fixture(), {send} = await f.open('cleanup');
  const drop = endpoint => send('DELETE', endpoint, undefined, 'object-delete');
  for (const endpoint of [first.remove.replace('Drill','Recovery'), first.remove.replace('Match=123','Match=2'),
    first.remove.replace('MetagenerationMatch=1','MetagenerationMatch=2'), first.remove.replace('%2F','/'),
    first.remove.replaceAll('=123', '=9223372036854775808'),
    first.remove.replace('1-', '3-'), first.remove + '?more', first.remove + '&alt=media']) {
    await assert.rejects(drop(endpoint), failed);
  }
  for (const endpoint of [url, exists, version + '&x=1', version.replace('12-22','02-31')]) {
    await assert.rejects(send('DELETE', endpoint, undefined, 'delete'), failed);
  }
  f.reply = () => ({status:204});
  assert.deepEqual(await drop(first.remove), {status:204, body:{}});
  await assert.rejects(drop(first.remove), failed);
  await drop(second.remove);
  await send('DELETE', version, undefined, 'delete');
  assert.equal(f.operations().length, 3);
});

test('bounded media preserves exact bytes and 404s, rejects redirects, oversized replies and partial streams', async () => {
  const f = fixture(), {send} = await f.open('check');
  const get = () => send('GET', first.media, undefined, 'object-media');
  await send('GET', first.metadata, undefined, 'object-metadata');
  await send('GET', first.metadata + '&generation=123', undefined, 'object-metadata');
  f.reply = () => ({status:200, chunks:[Buffer.from([1,0]), Buffer.from([255])]});
  assert.deepEqual(await get(), {status:200, body:Buffer.from([1,0,255])});
  f.reply = () => ({status:404, data:{error:{code:404}}});
  assert.deepEqual(await get(), {status:404, body:{error:{code:404}}});
  for (const reply of [{status:302}, {status:200,redirected:true},
    {status:200,headers:{'content-length':'262145'}}, {status:200,chunks:[Buffer.alloc(262144),Buffer.alloc(1)]},
    {status:200,chunks:(async function*() { yield Buffer.from([1]); throw Error('private data'); })()}]) {
    f.reply = () => reply;
    await assert.rejects(get(), failed);
  }
  f.reply = () => { throw Error('access refresh private data'); };
  await assert.rejects(get(), failed);
});

test('a stalled response after valid headers is cancelled within the original timeout without retry', async t => {
  const f = fixture(), {send} = await f.open('check');
  const stream = new Readable({read() {}});
  f.reply = () => ({status:200, stream});
  const timer = globalThis.setTimeout;
  const intervals = [];
  t.mock.method(globalThis, 'setTimeout', (handler, ms) => {
    intervals.push(ms);
    return timer(handler, 1);
  });
  await assert.rejects(send('GET', first.media, undefined, 'object-media'), failed);
  assert.equal(stream.destroyed, true);
  assert.equal(intervals.length, 1);
  assert.ok(intervals[0] > 0 && intervals[0] <= 15000);
  assert.equal(f.operations().length, 1);
});
