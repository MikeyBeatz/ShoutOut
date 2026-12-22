import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {digest, target} from './registration_protection_state.mjs';
import {nativePilotKind, validateNativeEntry} from './registration_native_record.mjs';
import {inspectNativeRecovery, openPrivateNativeStore} from './registration_native_recovery.mjs';
import {recoveryFixture} from './registration_native_recovery_fixture.mjs';

const operator = digest('operator'), runId = 'c'.repeat(32);
const cloud = {verifyOperator:async () => operator};
const initial = {kind:nativePilotKind, project:target.project, runId, operator, mirrored:true,
  start:0, end:1800000, attempted:[], restored:[], unconfirmed:null, pending:null, userSteps:0,
  binding:digest('binding'), baseline:digest('baseline')};
const wrap = record => ({record, checksum:digest(record)});
const save = (store, record) => store.save(wrap(store.stampRecord(record)));
const emergency = {...initial, emergency:true, reason:'interrupted'};

function fixture(t) {
  const f = recoveryFixture();
  const root = mkdtempSync(join(tmpdir(), 'native-recovery-'));
  execFileSync('git', ['init','-q'], {cwd:root, windowsHide:true});
  const stores = [];
  t.after(() => {
    for (const store of stores) store.close();
    rmSync(root, {force:true, recursive:true});
  });
  const open = async (options = {}) => {
    const store = await openPrivateNativeStore({send:f.send, cloud, operator, root, runId, restoring:false, ...options});
    stores.push(store);
    return store;
  };
  const recover = options => open({root:undefined, restoring:true,
    expectedChecksum:f.document?.fields.checksum.stringValue, ...options});
  return {f, root, open, recover};
}

test('recovery entry rejects foreign or unbounded values, private fields, getters and inconsistent states', () => {
  const base = {...initial, sequence:1, stamp:'d'.repeat(32)};
  const activation = {attempted:['email'], unconfirmed:'email', pending:{field:'email',value:'AUDIT'}};
  const poll = {end:new Date(1000).toISOString(), tokens:'0', verdicts:'3'};
  const closed = {reason:'operator-stop', closed:true, closedAt:1800001, protectedStateMatched:false};
  for (const change of [{}, activation, closed, {lastPoll:poll}, {...activation, reason:'interrupted',
    emergency:true}, {attempted:['email','auth'], unconfirmed:'auth', reason:'interrupted',
    pending:{field:'email',value:'OFF'}}]) {
    const entry = wrap({...base,...change});
    assert.equal(validateNativeEntry(entry), entry);
  }
  for (const change of [{access_token:'x'}, {kind:'local-native-window-v2'}, {project:'other'}, {mirrored:false},
    {stamp:'x'}, {operator:'user@example.test'}, {sequence:0}, {start:1}, {userSteps:21}, {attempted:['auth']},
    {attempted:new Array(1)}, {attempted:['email','email']}, {restored:['auth']}, {unconfirmed:'auth'},
    {pending:activation.pending}, {...activation,pending:{...activation.pending, value:'ENFORCED'}},
    {...activation,pending:{...activation.pending, token:'x'}}, {...activation, ...closed}, {reason:'other'},
    {lastPoll:{...poll, raw:'data'}}, {lastPoll:{...poll, verdicts:[]}}, {lastPoll:{...poll, end:'yesterday'}},
    {emergency:true}, {observationEnd:2}, {reason:'interrupted',observationEnd:1800001},
    {closedAt:1}, {protectedStateMatched:true}, {...closed,closed:false}]) {
    assert.throws(() => validateNativeEntry(wrap({...base,...change})), /record-invalid/);
  }
  const bad = wrap({...base, attempted:[]});
  Object.setPrototypeOf(bad.record.attempted, {toJSON:() => 'x'});
  assert.throws(() => validateNativeEntry(bad), /record-invalid/);
  Object.defineProperty(bad.record, 'attempted', {get:() => assert.fail()});
  assert.throws(() => validateNativeEntry(bad), /record-invalid/);
  assert.throws(() => validateNativeEntry({...wrap(base), secret:'x'}), /record-invalid/);
  assert.throws(() => validateNativeEntry({...wrap(base), checksum:digest('other')}), /record-invalid/);
});

test('same intent by two recovery writers has distinct stamps and exactly one CAS winner', async t => {
  const {f, open, recover} = fixture(t);
  const primary = await open();
  await save(primary, initial);
  primary.close();
  const a = await recover(), b = await recover();
  const results = await Promise.allSettled([save(a, emergency), save(b, emergency)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length,1);
  assert.equal(f.writes,2);
  assert.equal(f.objects.size,3);
  assert.equal(f.entry().record.sequence,2);
  assert.equal(new Set([...f.objects.values()].map(o => JSON.parse(o.bytes).record.stamp)).size,3);
  const loser = results[0].status === 'rejected' ? a : b;
  assert.throws(loser.load, /recovery-mismatch/);
  await assert.rejects(save(await recover(), {...emergency, attempted:['email']}), /recovery-mismatch/);
});

test('fresh head, same operator, expected checksum and unchanged object version are mandatory', async t => {
  const {f, open, recover} = fixture(t);
  const primary = await open();
  await save(primary, initial);
  const old = primary.load();
  const read = options => inspectNativeRecovery({send:f.send, cloud, ...options});
  assert.deepEqual(await read(), {runId, sequence:1, checksum:old.checksum, closed:false});
  await assert.rejects(read({cloud:{verifyOperator:async () => digest('wrong')}}), /recovery-mismatch/);
  await save(primary, initial);
  primary.close();
  await assert.rejects(recover({expectedChecksum:old.checksum}), /recovery-mismatch/);
  await assert.rejects(recover({runId:'4'.repeat(32)}), /recovery-mismatch/);
  await assert.rejects(read({send:async (...args) => {
    const reply = await f.send(...args);
    if (args[3] === 'object-media') f.document.updateTime = new Date(5000).toISOString();
    return reply;
  }}), /recovery-mismatch/);
  const object = [...f.objects.values()].at(-1);
  object.bytes[0] ^= 1;
  await assert.rejects(recover(), /object-read-unconfirmed/);
  f.objects.clear();
  await assert.rejects(read(), /object-read-unconfirmed/);
  assert.equal(f.writes,2);
});

test('concurrent local saves, changed witness and repeated startup are refused', async t => {
  const {f, root, open} = fixture(t);
  const writer = await open();
  const first = save(writer, initial);
  await assert.rejects(save(writer, initial), /recovery-busy/);
  await first;
  writeFileSync(join(root,'docs','local','registration-guard-window','native-window.json'), '{}');
  assert.throws(writer.load, /recovery-mismatch/);
  writer.close();
  await assert.rejects(open(), /new-native-journal-required/);
  assert.equal(f.writes,1);
});

test('publication does not proceed if ownership changes while Storage is writing', async t => {
  const {f, open} = fixture(t);
  const writer = await open({cloud:{verifyOperator:async () => f.objects.size ? digest('other') : operator}});
  await assert.rejects(save(writer,initial), /recovery-mismatch/);
  assert.equal(f.objects.size,1);
  assert.equal(f.writes,0);
  assert.throws(writer.load, /recovery-mismatch/);
  await assert.rejects(inspectNativeRecovery({send:f.send,cloud}), /recovery-mismatch/);
});
