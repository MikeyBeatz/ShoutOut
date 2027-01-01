import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import test from 'node:test';
import {nativePilotKind} from './registration_native_record.mjs';
import {openPrivateNativeStore} from './registration_native_recovery.mjs';
import {recoveryFixture} from './registration_native_recovery_fixture.mjs';
import {archiveClosedNativeStore, openNativeStore} from './registration_native_store.mjs';
import {digest, target} from './registration_protection_state.mjs';

const runId = 'c'.repeat(32), operator = digest('test-owner');
const initial = {kind:nativePilotKind, project:target.project, runId, operator, mirrored:true,
  start:0, end:1800000, attempted:[], restored:[], unconfirmed:null, pending:null, userSteps:0,
  binding:digest('binding'), baseline:digest('baseline')};
const stopped = {...initial, attempted:['email'], restored:['email'], reason:'observation-failed',
  closed:true, closedAt:37000, protectedStateMatched:false};
const witness = record => ({witness:{record, checksum:digest(record)}});

function fixture(t) {
  const tmp = fs.realpathSync(tmpdir());
  const root = fs.mkdtempSync(join(tmp, 'native-archive-'));
  t.after(() => {
    assert.equal(dirname(fs.realpathSync(root)), tmp);
    assert.ok(basename(root).startsWith('native-archive-'));
    fs.rmSync(root, {recursive:true, force:true});
  });
  for (const part of ['objects','refs']) fs.mkdirSync(join(root, '.git', part), {recursive:true});
  fs.writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const dir = join(root, 'docs', 'local', 'registration-guard-window');
  fs.mkdirSync(dir, {recursive:true});
  const file = join(dir, 'native-window.json'), archive = join(dir, 'native-window-' + runId + '.json');
  const record = {...stopped, sequence:8, stamp:'d'.repeat(32)};
  const proof = {runId, checksum:digest(record)};
  return {root, dir, file, archive, record, proof, rotate:() => archiveClosedNativeStore(root, proof)};
}

test('a pinned closed witness survives the rotation unchanged and frees the next private pilot', async t => {
  const {root, file, archive} = fixture(t);
  const open = id => openPrivateNativeStore({root, runId:id, operator, restoring:false,
    send:recoveryFixture().send, cloud:{verifyOperator:async () => operator}});
  const pilot = await open(runId);
  const entry = witness(pilot.stampRecord(stopped)).witness;
  const proof = {runId, checksum:entry.checksum};
  const rotate = () => archiveClosedNativeStore(root, proof);
  try {
    await pilot.save(entry);
    assert.throws(rotate, /already-locked/);
    pilot.assertOwned();
  } finally { pilot.close(); }
  const bytes = fs.readFileSync(file);
  const nextId = 'e'.repeat(32);
  await assert.rejects(open(nextId), /new-native-journal-required/);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(rotate(), {archived:true});
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(fs.readFileSync(archive), bytes);
    assert.equal(JSON.parse(bytes).witness.record.protectedStateMatched, false);
  }
  const next = await open(nextId);
  try { await next.save(witness(next.stampRecord({...initial, runId:nextId})).witness); }
  finally { next.close(); }
  const newer = fs.readFileSync(file);
  assert.throws(rotate);
  assert.deepEqual(fs.readFileSync(file), newer);
  assert.deepEqual(fs.readFileSync(archive), bytes);
});

test('a complete, closed, non-rehearsal witness and both exact pins are required', t => {
  const {root, dir, file, record, proof, rotate} = fixture(t);
  assert.throws(rotate);
  const valid = witness(record);
  fs.writeFileSync(file, JSON.stringify(valid));
  for (const change of [{runId:'../wrong'}, {runId:'e'.repeat(32)}, {checksum:digest('other')},
    {checksum:undefined}, {runId:[runId]}, {rehearsal:true}]) {
    assert.throws(() => archiveClosedNativeStore(root, {...proof, ...change}));
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), valid);
  }
  for (const value of [valid.witness, {...valid, other:true}, null, {witness:{...valid.witness, record:initial}},
    witness({...initial, stamp:record.stamp, sequence:1}), witness({...record, rehearsal:true}),
    witness({...record, project:'other'}), witness({...record, restored:[]}), witness({...record, extra:true})]) {
    const text = JSON.stringify(value);
    fs.writeFileSync(file, text);
    assert.throws(() => archiveClosedNativeStore(root, {runId, checksum:value?.witness?.checksum ?? proof.checksum}));
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
  for (const text of ['{', ' '.repeat(262144) + JSON.stringify(valid),
    '{"witness":null,' + JSON.stringify(valid).slice(1)]) {
    fs.writeFileSync(file, text);
    assert.throws(rotate);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
  assert.deepEqual(fs.readdirSync(dir), ['native-window.json']);
});

test('a nested invalid repository or directory alias cannot rotate the parent witness', t => {
  const {root, file, archive, record, proof} = fixture(t);
  const text = JSON.stringify(witness(record));
  fs.writeFileSync(file, text);
  const nested = join(root, 'nested'), alias = join(root, 'alias');
  fs.mkdirSync(join(nested, '.git'), {recursive:true});
  fs.symlinkSync(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const path of [nested, alias]) {
    assert.throws(() => archiveClosedNativeStore(path, proof), /repository-required/);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.equal(fs.existsSync(archive), false);
  }
});

test('an archive alone proves a completed retry only for the same closed receipt', t => {
  const {root, dir, file, archive, record, proof, rotate} = fixture(t);
  const success = witness({...record, protectedStateMatched:true});
  fs.writeFileSync(file, JSON.stringify(success));
  const rehearsal = join(dir, 'native-rehearsal.json');
  fs.writeFileSync(rehearsal, 'unrelated');
  const pin = {...proof, checksum:success.witness.checksum};
  assert.deepEqual(archiveClosedNativeStore(root, pin), {archived:true});
  assert.throws(rotate);
  assert.deepEqual(JSON.parse(fs.readFileSync(archive)), success);
  assert.equal(fs.readFileSync(rehearsal, 'utf8'), 'unrelated');
  assert.equal(fs.existsSync(file), false);
});

test('a separate destination, unrelated hard link or redirected path cannot retire the primary', t => {
  const {root, file, archive, record, rotate} = fixture(t);
  const text = JSON.stringify(witness(record));
  fs.writeFileSync(file, text);
  for (const contents of ['other', text]) {
    fs.writeFileSync(archive, contents);
    assert.throws(rotate);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.equal(fs.readFileSync(archive, 'utf8'), contents);
    fs.unlinkSync(archive);
  }
  const other = join(root, 'other');
  fs.linkSync(file, other);
  assert.throws(rotate);
  assert.equal(fs.existsSync(archive), false);
  fs.unlinkSync(other);
  fs.symlinkSync(root, archive, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(rotate);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  assert.equal(fs.lstatSync(archive).isSymbolicLink(), true);
});

test('rotation refuses either existing lock and never recovers a dead or foreign owner', t => {
  const {dir, file, record, rotate} = fixture(t);
  const text = JSON.stringify(witness(record));
  fs.writeFileSync(file, text);
  for (const lock of [file + '.lock', join(dir, 'native-open.json.lock')]) {
    const owner = JSON.stringify({nonce:'7'.repeat(32), pid:2147483647});
    fs.writeFileSync(lock, owner);
    assert.throws(rotate, /already-locked/);
    assert.equal(fs.readFileSync(lock, 'utf8'), owner);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    fs.unlinkSync(lock);
  }
});

test('rotation holds both locks, stops on ownership loss and resumes only its exact link pair', t => {
  const {root, dir, file, archive, record, rotate} = fixture(t);
  const text = JSON.stringify(witness(record));
  fs.writeFileSync(file, text);
  const link = fs.linkSync;
  const foreign = JSON.stringify({nonce:'9'.repeat(32), pid:4321});
  for (const lock of [file + '.lock', join(dir, 'native-open.json.lock')]) {
    const hook = t.mock.method(fs, 'linkSync', (from, to) => {
      assert.throws(() => openNativeStore(root, {rehearsal:true}), /already-locked/);
      link(from, to);
      fs.writeFileSync(lock, foreign);
    });
    assert.throws(rotate);
    hook.mock.restore();
    assert.equal(fs.readFileSync(lock, 'utf8'), foreign);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.equal(fs.readFileSync(archive, 'utf8'), text);
    fs.unlinkSync(lock);
    if (lock === file + '.lock') fs.unlinkSync(archive);
  }
  assert.deepEqual(rotate(), {archived:true});
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readFileSync(archive, 'utf8'), text);
});
