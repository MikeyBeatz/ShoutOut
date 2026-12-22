import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {inspectDrillBucket, enforceDrillBucket} from './registration_native_bucket.mjs';

const bucket = 'shoutout-dev-46c81.firebasestorage.app';
const base = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const rulesApi = 'https://firebaserules.googleapis.com/v1/';
const release = 'projects/shoutout-dev-46c81/releases/firebase.storage/' + bucket;
const ruleset = 'projects/shoutout-dev-46c81/rulesets/drill-1';
const reads = [
  base + '?fields=kind,name,projectNumber,metageneration,iamConfiguration,cors,retentionPolicy,' +
    'softDeletePolicy,versioning,defaultEventBasedHold,lifecycle',
  base + '/iam?optionsRequestedPolicyVersion=3',
  base + '/defaultObjectAcl?fields=kind,items(entity,role)',
  rulesApi + release, rulesApi + ruleset,
];
const source = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const active = source.replace('return false; // business-logo-gate', 'return true; // business-logo-gate');
const initial = '9007199254740993', next = '9007199254740994';
const ok = body => ({status:200, body:structuredClone(body)});
const failedRead = {message:'native-bucket-inspection-unproven'};
const unconfirmed = {message:'native-bucket-enforcement-unconfirmed'};

function fixture() {
  const f = {
    calls:[], writes:0,
    info:{kind:'storage#bucket', name:bucket, projectNumber:'696035472864', metageneration:initial,
      iamConfiguration:{publicAccessPrevention:'inherited', uniformBucketLevelAccess:{enabled:false}},
      cors:[{origin:['https://shoutout-dev-46c81.web.app'], method:['GET'], maxAgeSeconds:3600}],
      softDeletePolicy:{retentionDurationSeconds:'0'}, defaultEventBasedHold:false, versioning:{enabled:false}},
    policy:{kind:'storage#policy', resourceId:'projects/_/buckets/' + bucket, version:3, etag:'PRIVATE',
      bindings:[{role:'roles/storage.objectViewer', members:['user:b@example.test','user:a@example.test']},
        {role:'roles/storage.legacyBucketOwner', members:['projectOwner:synthetic']}]},
    acl:{kind:'storage#objectAccessControls', items:[{entity:'project-owners-synthetic', role:'OWNER'},
      {entity:'project-viewers-synthetic', role:'READER'}]},
    release:{name:release, rulesetName:ruleset},
    rules:{name:ruleset, source:{files:[{content:active}]}},
  };
  f.send = async (method, url, body, kind) => {
    f.calls.push([method, url, body, kind]);
    if (method === 'GET') {
      if (url === rulesApi + f.release.rulesetName) return ok(f.rules);
      return ok([f.info, f.policy, f.acl, f.release][reads.indexOf(url)]);
    }
    f.writes++;
    f.info.iamConfiguration.publicAccessPrevention = 'enforced';
    f.info.metageneration = next;
    const reply = ok(f.info);
    return f.afterPatch ? f.afterPatch(reply) : reply;
  };
  return f;
}

test('only the fixed DEV inventory, one conditional PAP change and full readback are sent', async () => {
  const f = fixture();
  const plan = await inspectDrillBucket(f.send);
  assert.match(plan.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(plan, {mode:'inherited', metageneration:initial, digest:plan.digest});
  const get = reads.map(url => ['GET', url, undefined, 'policy-read']);
  assert.deepEqual(f.calls, get);
  f.calls.length = 0;
  const after = await enforceDrillBucket(f.send, plan);
  assert.deepEqual(after, {mode:'enforced', metageneration:next, digest:plan.digest});
  assert.deepEqual(f.calls, [...get, ['PATCH', base + '?ifMetagenerationMatch=' + initial,
    {iamConfiguration:{publicAccessPrevention:'enforced'}}, 'policy-enforce'], ...get]);
  assert.deepEqual(await enforceDrillBucket(f.send, after), after);
  await assert.rejects(enforceDrillBucket(f.send, plan), /native-bucket-drift/);
  assert.equal(f.writes, 1);
});

test('line endings, access order, timestamps and IAM etag do not change the digest', async () => {
  const f = fixture();
  delete f.info.softDeletePolicy;
  const before = await inspectDrillBucket(f.send);
  f.rules.source.files[0].content = active.replaceAll('\n', '\r\n');
  f.policy.bindings[0].members.reverse();
  f.policy.bindings.reverse();
  f.acl.items.reverse();
  f.policy.etag = 'changed';
  f.info.updated = '2026-12-22T13:00:00Z';
  assert.deepEqual(await inspectDrillBucket(f.send), before);
  assert.equal((await enforceDrillBucket(f.send, before)).mode, 'enforced');
});

test('invalid inputs never reach the injected transport and stale approvals cannot write', async () => {
  const f = fixture(), plan = await inspectDrillBucket(f.send);
  f.calls.length = 0;
  await assert.rejects(inspectDrillBucket(f.send, 'other'), /native-bucket-invalid/);
  await assert.rejects(enforceDrillBucket(f.send, plan, 'other'), /native-bucket-invalid/);
  for (const bad of [null, {}, {...plan, unknown:true}, {...plan, mode:'off'}, {...plan, digest:'bad'},
    {...plan, get digest() { throw Error('PRIVATE'); }}, {...plan, [Symbol()]:true},
    ...[1, '0', '01', '-1', '9223372036854775808', '1&other=1'].map(metageneration => ({...plan, metageneration}))]) {
    await assert.rejects(enforceDrillBucket(f.send, bad), /native-bucket-invalid/);
  }
  assert.equal(f.calls.length, 0);
  for (const change of [{metageneration:next}, {digest:'0'.repeat(64)}, {mode:'enforced'}]) {
    await assert.rejects(enforceDrillBucket(f.send, {...plan, ...change}), /native-bucket-drift/);
  }
  assert.equal(f.writes, 0);
});

test('foreign, incomplete, public or retention-enabled inventory fails before a write', async () => {
  const plan = await inspectDrillBucket(fixture().send);
  for (const change of [
    ...[{name:'other'}, {projectNumber:'1'}, {metageneration:'01'}, {kind:'storage#object'},
      {cors:null}, {defaultEventBasedHold:true}, {retentionPolicy:{}}, {softDeletePolicy:{}},
      {softDeletePolicy:{retentionDurationSeconds:'1'}}, {versioning:{enabled:true}}]
      .map(value => f => Object.assign(f.info, value)),
    f => { f.info.iamConfiguration.uniformBucketLevelAccess.enabled = true; },
    f => { f.info.iamConfiguration.publicAccessPrevention = null; },
    f => { delete f.policy.bindings; }, f => { delete f.acl.items; },
    f => { f.policy.bindings[0].condition = {}; }, f => { f.policy.resourceId = 'other'; },
    f => { f.acl.nextPageToken = 'PRIVATE'; },
    ...['allUsers','allAuthenticatedUsers'].flatMap(member => [
      f => f.policy.bindings[0].members.push(member), f => { f.acl.items[1].entity = member; },
    ]),
    f => { f.release.name = 'other'; }, f => { f.release.rulesetName = ruleset + '/../other'; },
    f => { f.release.rulesetName = 'projects/other/rulesets/other'; }, f => { f.rules.name = 'other'; },
    f => { f.rules.source.files[0].content = source; }, f => f.rules.source.files.push({content:active}),
  ]) {
    const f = fixture();
    change(f);
    await assert.rejects(enforceDrillBucket(f.send, plan), failedRead);
    assert.equal(f.writes, 0);
    assert(f.calls.every(([method, url]) => method === 'GET' && reads.includes(url)));
  }
});

test('all provider failures stay redacted and partial responses are rejected', async () => {
  for (const reply of [null, {status:403, body:'PRIVATE'}, {...ok({}), other:true}, ok({error:'PRIVATE'}),
    new Error('PRIVATE')]) {
    await assert.rejects(inspectDrillBucket(async () => {
      if (reply instanceof Error) throw reply;
      return reply;
    }), failedRead);
  }
});

test('a lost PATCH response is resolved by fresh inventory only, without retry or rollback', async () => {
  for (const fault of [() => { throw Error('PRIVATE'); }, () => ({status:503}), () => ({status:408})]) {
    const f = fixture(), plan = await inspectDrillBucket(f.send);
    f.afterPatch = fault;
    const result = await enforceDrillBucket(f.send, plan);
    assert.equal(result.mode, 'enforced');
    assert.equal(f.writes, 1);
    assert.deepEqual(f.calls.slice(-5).map(c => c[1]), reads);
  }
});

test('failed preconditions, inconsistent ACKs and post-change drift never certify success', async () => {
  for (const fault of [
    () => ({status:412}), () => { throw Object.assign(Error('PRIVATE'), {status:412}); },
    (_, reply) => { reply.body.name = 'other'; return reply; },
    (_, reply) => { reply.body.cors[0].method = ['POST']; return reply; },
    (f, reply) => { f.policy.bindings[0].members.pop(); return reply; },
    (f, reply) => { f.acl.items.pop(); return reply; },
    (f, reply) => { f.info.cors[0].origin.push('https://other.invalid'); return reply; },
    (f, reply) => { f.info.lifecycle = {rule:[]}; return reply; },
    (f, reply) => { f.info.softDeletePolicy.retentionDurationSeconds = 604800; return reply; },
    (f, reply) => { f.release.rulesetName = f.rules.name = ruleset + '-other'; return reply; },
    f => { f.info.metageneration = '9007199254740995'; throw Error('PRIVATE'); },
    f => { f.info.iamConfiguration.publicAccessPrevention = 'inherited'; throw Error('PRIVATE'); },
  ]) {
    const f = fixture(), plan = await inspectDrillBucket(f.send);
    f.afterPatch = reply => fault(f, reply);
    await assert.rejects(enforceDrillBucket(f.send, plan), unconfirmed);
    assert.equal(f.writes, 1);
  }
});
