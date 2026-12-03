import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { beginCapacityCheckpointProbe, beginCapacityCanonicalComparison, runnerDigest, writeCapacityCheckpoint as write,
  readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

function folder(t) {
  const base = resolve(tmpdir()), directory = mkdtempSync(resolve(base, 'shoutout-checkpoint-probe-'));
  t.after(() => { assert(directory.startsWith(base + sep)); rmSync(directory, { recursive: true, force: true }); });
  return directory;
}
function probe(t) { const result = beginCapacityCheckpointProbe(); t.after(() => result.close()); return result; }
function caught(run) { try { run(); } catch (error) { return error; } assert.fail('Expected original failure'); }

test('canonical comparison scopes preserve checkpoint bytes, mutations and exclusive ownership', t => {
  const directory = folder(t), file = resolve(directory, 'bank.json');
  const value = { '10': 10, '2': 2, z: 'Příliš 🦊', a: { x: 1 } };
  assert.throws(() => beginCapacityCanonicalComparison('other'), /capacity-canonical-comparison-mode/);
  const first = beginCapacityCanonicalComparison('legacy'); t.after(() => first.close());
  assert.throws(() => beginCapacityCanonicalComparison('candidate'), /capacity-canonical-comparison-active/);
  write(file, value); const old = readFileSync(file), checksum = runnerDigest(value);
  first.close(); first.close();
  const second = beginCapacityCanonicalComparison('candidate'); t.after(() => second.close());
  first.close();
  assert.throws(() => beginCapacityCanonicalComparison('legacy'), /capacity-canonical-comparison-active/);
  write(file, value); assert.deepEqual(readFileSync(file), old); assert.equal(runnerDigest(value), checksum);
  value.a.x = 2; write(file, value); assert.notEqual(runnerDigest(value), checksum); assert.deepEqual(read(file), value);
  second.close(); assert.deepEqual(read(file), value);
});

test('checkpoint observation preserves exact bytes and checksum and aggregates actual UTF8 payload size', t => {
  const directory = folder(t), plain = resolve(directory, 'plain.json'), measured = resolve(directory, 'bank.json');
  const value = { v: 2, text: 'Příliš žluťoučký 🦊', nested: { z: 7, a: ['été', null, 2] } };
  write(plain, value); const expected = readFileSync(plain);
  const p = probe(t); write(measured, value);
  assert.deepEqual(readFileSync(measured), expected);
  assert.equal(runnerDigest(value), JSON.parse(expected.toString()).checksum);
  assert.deepEqual(read(measured), value);
  const actual = p.snapshot();
  assert.equal(actual.digestCalls, 3); assert(actual.digestMillis >= actual.checksumMillis);
  assert.equal(actual.checkpointAttempts, 1); assert.equal(actual.checkpointWrites, 1);
  assert.equal(actual.checkpointBytes, expected.byteLength); assert.equal(actual.checkpointFailures, 0);
  assert.equal(actual.renameRetries, 0);
  assert.deepEqual(Object.keys(actual.classes), ['bank']);
  for (const key of ['checkpointAttempts', 'checkpointWrites', 'checkpointBytes', 'checkpointFailures', 'checksumMillis',
    'payloadSerializeMillis', 'ioMillis', 'renameRetries']) assert.equal(actual.classes.bank[key], actual[key]);
  assert(actual.checksumMillis >= 0 && actual.payloadSerializeMillis >= 0 && actual.ioMillis >= 0);
});

test('only redacted known file classes survive snapshots and snapshots cannot change the probe', t => {
  const directory = folder(t), p = probe(t);
  for (const name of ['workflow.json.viewer-37.json', 'campaign.json', 'bank.json.campaign-claim',
    'secret-person@example.invalid.json']) write(resolve(directory, name), { privateValue: 'must-never-be-exported' });
  const snapshot = p.snapshot(), encoded = JSON.stringify(snapshot);
  assert.deepEqual(Object.keys(snapshot.classes).sort(), ['campaign', 'campaign-claim', 'other', 'workflow-viewer']);
  assert(!encoded.includes(directory)); assert(!encoded.includes('viewer-37')); assert(!encoded.includes('example.invalid'));
  assert(!encoded.includes('must-never-be-exported'));
  snapshot.classes.campaign.checkpointWrites = 999; snapshot.checkpointWrites = 999;
  assert.equal(p.snapshot().checkpointWrites, 4); assert.equal(p.snapshot().classes.campaign.checkpointWrites, 1);
});

test('probe ownership refuses nesting and closed observers cannot stop or observe a new probe', t => {
  const directory = folder(t), first = probe(t);
  assert.throws(() => beginCapacityCheckpointProbe(), /capacity-checkpoint-probe-active/);
  write(resolve(directory, 'bank.json'), { step: 1 }); first.close(); first.close();
  const closed = first.snapshot(); write(resolve(directory, 'bank.json'), { step: 2 });
  assert.deepEqual(first.snapshot(), closed);
  const second = probe(t); first.close(); write(resolve(directory, 'bank.json'), { step: 3 });
  assert.equal(second.snapshot().checkpointWrites, 1); assert.deepEqual(first.snapshot(), closed);
});

test('IO failures retain the original filesystem error and record one failed attempt without committed bytes', t => {
  const directory = folder(t), missing = resolve(directory, 'does-not-exist', 'bank.json'), value = { step: 1 };
  const original = caught(() => write(missing, value));
  const p = probe(t), observed = caught(() => write(missing, value));
  assert.equal(observed.code, original.code); assert.equal(observed.syscall, original.syscall);
  assert.equal(observed.message, original.message);
  const snapshot = p.snapshot();
  assert.equal(snapshot.digestCalls, 1); assert.equal(snapshot.checkpointAttempts, 1);
  assert.equal(snapshot.checkpointFailures, 1); assert.equal(snapshot.checkpointWrites, 0);
  assert.equal(snapshot.checkpointBytes, 0); assert.equal(snapshot.classes.bank.checkpointFailures, 1);
});

test('checksum and payload serialization errors remain original failures, without IO or duplicate failure counts', t => {
  const directory = folder(t), cyclic = {}; cyclic.self = cyclic;
  const original = caught(() => write(resolve(directory, 'bank.json'), cyclic)), p = probe(t);
  const observed = caught(() => write(resolve(directory, 'bank.json'), cyclic));
  assert.equal(observed.constructor, original.constructor); assert.equal(observed.message, original.message);
  const marker = Error('original-payload-serialize-failure'); let serializations = 0;
  const value = { child: { toJSON() { if (++serializations === 2) throw marker; return 'one canonical serialization'; } } };
  assert.equal(caught(() => write(resolve(directory, 'campaign.json'), value)), marker);
  const snapshot = p.snapshot();
  assert.equal(serializations, 2); assert.equal(snapshot.digestCalls, 2);
  assert.equal(snapshot.checkpointAttempts, 2); assert.equal(snapshot.checkpointFailures, 2);
  assert.equal(snapshot.checkpointWrites, 0); assert.equal(snapshot.ioMillis, 0);
  assert.equal(snapshot.checkpointBytes, 0);
});

test('rename failures preserve the existing bounded retry policy and original filesystem rejection', t => {
  const directory = folder(t), target = resolve(directory, 'bank.json'); mkdirSync(target);
  const original = caught(() => write(target, { step: 1 }));
  const p = probe(t), observed = caught(() => write(target, { step: 1 }));
  assert.equal(observed.code, original.code); assert.equal(observed.syscall, original.syscall);
  assert.equal(observed.message, original.message);
  const snapshot = p.snapshot(), retryable = ['EPERM', 'EACCES', 'EBUSY'].includes(original.code);
  assert.equal(snapshot.renameRetries, retryable ? 10 : 0);
  assert.equal(snapshot.checkpointAttempts, 1); assert.equal(snapshot.checkpointFailures, 1);
  assert.equal(snapshot.checkpointWrites, 0); assert.equal(snapshot.checkpointBytes, 0);
});
