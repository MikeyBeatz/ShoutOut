import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { canonicalCapacity } from './cloud_capacity_canonical.mjs';
import { openCapacityAppendStore, readCapacityAppendCheckpoint, readCapacityAppendEvidence,
  beginCapacityAppendProbe, freezeCapacityAppendRows, isCapacityAppendImmutableRow } from './cloud_capacity_append_store.mjs';

const hash = value => createHash('sha256').update(canonicalCapacity(value)).digest('hex');
const bankBinding = () => ({ v: 1, kind: 'bank', source: 'a'.repeat(40), manifestDigest: 'b'.repeat(64),
  runId: 'local-append-store-test', campaignDigest: 'c'.repeat(64) });
const initialBank = () => ({ source: 'a'.repeat(40), digest: 'b'.repeat(64), status: 'running', stopReason: null,
  startedAt: 1000, heartbeatAt: 1000, scheduleStartedAt: null, totals: { attempts: 0, costMicros: 0 },
  operations: {}, campaignProofs: {}, admissionState: { requests: {} }, scheduleSamples: {} });
function fixture(t, { kind = 'bank', state = initialBank(), witness } = {}) {
  const base = resolve(tmpdir()), directory = fs.mkdtempSync(resolve(base, 'shoutout-append-store-'));
  const file = resolve(directory, kind + '.json'), log = file + '.append.ndjson';
  const binding = kind === 'bank' ? bankBinding() : { v: 1, kind, definitionDigest: 'd'.repeat(64),
    source: 'a'.repeat(40), runId: 'local-append-store-test' };
  const options = { kind, binding, initialState: state, ...(witness === undefined ? {} : { initialWitness: witness }) };
  const handles = [], open = overrides => { const result = openCapacityAppendStore(file, { ...options, ...overrides });
    handles.push(result); return result; };
  t.after(() => { for (const handle of handles) handle.close();
    assert(directory.startsWith(base + sep)); fs.rmSync(directory, { recursive: true, force: true }); });
  return { file, log, binding, options, open, initial: structuredClone(state), directory };
}
const disk = f => ({ marker: fs.readFileSync(f.file), log: fs.readFileSync(f.log) });
const unchanged = (f, before) => { assert.deepEqual(fs.readFileSync(f.file), before.marker); assert.deepEqual(fs.readFileSync(f.log), before.log); };
function add(store, id, n) {
  const next = store.read(); next.operations[id] = { endpoint: 'getFeedPage', status: 'inflight', attempts: 1 };
  next.campaignProofs[id + '/1'] = String(n).padStart(64, '0'); next.totals = { attempts: n, costMicros: n * 1000 };
  return { state: next, receipt: store.write(next) };
}
function mutateFs(key, replacement, run) {
  const original = fs[key]; fs[key] = replacement(original); syncBuiltinESMExports();
  try { return run(); } finally { fs[key] = original; syncBuiltinESMExports(); }
}
const sealed = data => Buffer.from(JSON.stringify({ ...data, checksum: hash(data) }));
const unseal = bytes => { const { checksum, ...data } = JSON.parse(bytes.toString()); assert.equal(checksum, hash(data)); return data; };

test('new append genesis uses the old owner lock and an authoritative sealed marker that old schemas cannot accept', t => {
  const f = fixture(t), s = f.open(), marker = unseal(fs.readFileSync(f.file));
  assert.equal(marker.kind, 'capacity-append-marker'); assert.equal(marker.log, 'bank.json.append.ndjson');
  assert.equal(marker.head.seq, 1); assert.equal(marker.head.logBytes, fs.statSync(f.log).size);
  assert.equal(Object.hasOwn(marker, 'status'), false); assert.equal(Object.hasOwn(marker, 'totals'), false);
  assert.throws(() => f.open(), /owner-active/);
  assert.equal(JSON.parse(fs.readFileSync(f.file + '.lock')).pid, process.pid);
  const view = readCapacityAppendCheckpoint(f.file, { kind: 'bank', binding: f.binding });
  assert.deepEqual(view.state, f.initial); assert.deepEqual(view.receipt, s.receipt()); assert.equal(view.summary().records, 1);
  assert.throws(() => readCapacityAppendCheckpoint(f.file, { kind: 'bank', binding: { ...f.binding, runId: 'other' } }), /binding-conflict/);
});

test('a patch persists only changed rows, preserves the input semantics, and indexed historical values are immutable clones', t => {
  const state = initialBank();
  for (let n = 0; n < 200; n++) state.operations['old/' + n] = { text: 'unchanged-' + n, fingerprint: String(n).padStart(64, '0') };
  const f = fixture(t, { state }), s = f.open(), r1 = s.receipt(), before = fs.statSync(f.log).size;
  const next = s.read(); next.operations['new'] = { status: 'inflight', nested: { value: 1 } };
  next.campaignProofs['new/1'] = 'e'.repeat(64); next.totals = { attempts: 1, costMicros: 1000 };
  const r2 = s.write(next, { witness: { bank: r1, keys: ['new/1'] } });
  assert.equal(s.at(r1, ['operations', 'new']), undefined);
  assert.deepEqual(s.at(r2, ['operations', 'new']), { status: 'inflight', nested: { value: 1 } });
  const appended = fs.readFileSync(f.log).subarray(before).toString();
  assert(!appended.includes('unchanged-199')); assert(fs.statSync(f.log).size - before < before / 4);
  next.operations.new.nested.value = 2; next.operations.new.status = 'done'; next.totals.costMicros = 2000;
  const r3 = s.write(next); next.operations.new.nested.value = 999;
  const old = s.at(r2, ['operations', 'new']); old.nested.value = 777;
  assert.equal(s.at(r2, ['operations', 'new']).nested.value, 1);
  assert.equal(s.at(r3, ['operations', 'new']).nested.value, 2);
  assert.equal(s.read().operations.new.nested.value, 2);
  assert.throws(() => s.at({ ...r2, checksum: '0'.repeat(64) }, ['operations', 'new']), /receipt-invalid/);
  assert.throws(() => s.at(r2, ['totals']), /history-path/);
  s.close(); const cold = readCapacityAppendCheckpoint(f.file, { kind: 'bank', binding: f.binding });
  assert.equal(cold.at(r2, ['operations', 'new']).nested.value, 1);
  assert.equal(cold.at(r3, ['operations', 'new']).nested.value, 2);
  assert.equal(cold.summary().records, 3); assert.equal(cold.summary().unknownWrite, false);
  assert.equal(cold.summary().closed, true); assert.equal(cold.summary().readonly, true);
});

test('genesis and patch witnesses retain exact receipt-bound history while equal writes remain no-ops', t => {
  const witness = { bank: { seq: 1, checksum: 'a'.repeat(64), bindingDigest: 'b'.repeat(64) }, keys: ['first/1'] };
  const f = fixture(t, { kind: 'campaign', state: { status: 'open', chargedCostMicros: 0, reservations: {} }, witness });
  const s = f.open(), next = s.read(); witness.keys[0] = 'caller-mutation';
  next.reservations['first/1'] = { proof: 'a'.repeat(64), bankApplied: false }; next.chargedCostMicros = 1000;
  s.write(next, { witness: { keys: ['second/1'] } }); const before = disk(f), r2 = s.receipt();
  assert.deepEqual(s.write(next), r2); unchanged(f, before);
  assert.equal(s.witnesses()[0].witness.keys[0], 'first/1'); assert.equal(s.witnesses().length, 2);
  const r3 = s.write(next, { witness: { keys: ['attestation-only'] } }); assert.equal(r3.seq, r2.seq + 1);
  const exposed = s.witnesses(); exposed[0].witness.keys[0] = 'changed';
  assert.equal(s.witnesses()[0].witness.keys[0], 'first/1');
  s.close(); const cold = readCapacityAppendCheckpoint(f.file, { kind: 'campaign', binding: f.binding });
  assert.equal(cold.witnesses().length, 3); assert.equal(cold.at(r2, ['reservations', 'first/1']).bankApplied, false);
});

test('financial rows/counters, terminal state and original clocks cannot be removed or reset before any append', t => {
  const f = fixture(t), s = f.open(); add(s, 'one', 1);
  const mutations = [state => { delete state.operations.one; }, state => { delete state.operations; },
    state => { delete state.campaignProofs['one/1']; }, state => { state.totals.costMicros = 0; },
    state => { state.totals.attempts = 0; }, state => { delete state.totals; }, state => { state.startedAt++; }];
  for (const mutate of mutations) {
    const before = disk(f), next = s.read(); mutate(next);
    assert.throws(() => s.write(next), /capacity-append-/); unchanged(f, before); assert.equal(s.summary().unknownWrite, false);
  }
  const scheduled = s.read(); scheduled.scheduleStartedAt = 1500; s.write(scheduled);
  const reset = s.read(); reset.scheduleStartedAt = 1501; assert.throws(() => s.write(reset), /clock-reset/);
  const stopped = s.read(); stopped.status = 'stopped'; stopped.stopReason = 'manual-stop'; s.write(stopped);
  const before = disk(f), revived = s.read(); revived.status = 'running';
  assert.throws(() => s.write(revived), /terminal-state-reset/); unchanged(f, before);
});

test('strict plain JSON rejects accessors, proxies, cycles, sparse arrays and unsupported primitives without running them', t => {
  const f = fixture(t), s = f.open(), before = disk(f); let accesses = 0;
  for (const make of [
    () => Object.defineProperty(s.read(), 'extra', { enumerable: true, get() { accesses++; return 1; } }),
    () => new Proxy(s.read(), { ownKeys() { accesses++; throw Error('must not inspect proxy'); } }),
    () => ({ ...s.read(), extra: 1n }), () => ({ ...s.read(), extra: undefined }),
    () => ({ ...s.read(), extra: new Array(2) }), () => ({ ...s.read(), extra: new Date() }),
    () => { const state = s.read(); state.extra = state; return state; },
  ]) {
    assert.throws(() => s.write(make()), /plain-json-required/); unchanged(f, before);
  }
  assert.equal(accesses, 0); assert.equal(s.summary().closed, false);
  const special = s.read(); Object.defineProperty(special, '__proto__', { value: { safe: 1 }, enumerable: true });
  s.write(special); assert.equal(Object.hasOwn(s.read(), '__proto__'), true); assert.equal({}.safe, undefined);
});

test('partial, exact-frame truncated, unsealed, missing and corrupt logs fail closed without repair or truncation', t => {
  for (const corruption of ['partial', 'exact', 'unsealed', 'middle', 'missing']) {
    const f = fixture(t), s = f.open(); add(s, 'one', 1); add(s, 'two', 2); s.close();
    const data = fs.readFileSync(f.log);
    if (corruption === 'partial') fs.truncateSync(f.log, data.length - 3);
    else if (corruption === 'exact') fs.truncateSync(f.log, data.lastIndexOf(10, data.length - 2) + 1);
    else if (corruption === 'middle') { const changed = Buffer.from(data); changed[changed.indexOf('inflight')] = 88; fs.writeFileSync(f.log, changed); }
    else if (corruption === 'missing') fs.unlinkSync(f.log);
    else {
      const marker = unseal(fs.readFileSync(f.file));
      const record = { v: 1, kind: 'bank', bindingDigest: marker.bindingDigest, seq: marker.head.seq + 1,
        previous: marker.head.checksum, type: 'patch', payload: { changes: [{ op: 'set', path: ['totals', 'costMicros'], value: 9999 }] }, witness: null };
      fs.appendFileSync(f.log, JSON.stringify({ ...record, checksum: hash(record) }) + '\n');
    }
    const markerBytes = fs.readFileSync(f.file), damaged = fs.existsSync(f.log) ? fs.readFileSync(f.log) : null;
    assert.throws(() => f.open(), /capacity-append-/);
    assert.throws(() => readCapacityAppendCheckpoint(f.file, { kind: 'bank', binding: f.binding }), /capacity-append-|ENOENT/);
    assert.deepEqual(fs.readFileSync(f.file), markerBytes);
    if (damaged) assert.deepEqual(fs.readFileSync(f.log), damaged); else assert.equal(fs.existsSync(f.log), false);
  }
});

test('live metadata and tail guards detect same-size middle edits even if mtime is restored, and close the owner', t => {
  const f = fixture(t), s = f.open(); add(s, 'one', 1); add(s, 'two', 2);
  const stat = fs.statSync(f.log), bytes = fs.readFileSync(f.log), changed = Buffer.from(bytes);
  changed[changed.indexOf('inflight')] = 88; fs.writeFileSync(f.log, changed); fs.utimesSync(f.log, stat.atime, stat.mtime);
  assert.throws(() => s.read(), /disk-changed/);
  assert.equal(s.summary().closed, true); assert.equal(s.summary().unknownWrite, true);
  const after = disk(f); assert.throws(() => s.write(f.initial), /store-closed/); unchanged(f, after);
});

test('unknown partial log write and fsync-before-seal keep their bytes and cannot reopen as a smaller allocation', t => {
  for (const fault of ['partial-write', 'after-log-fsync']) {
    const f = fixture(t), s = f.open(), before = disk(f), next = s.read(); next.totals = { attempts: 1, costMicros: 1000 };
    const marker = Error('original unknown ' + fault); let armed = true;
    if (fault === 'partial-write') mutateFs('writeSync', original => (...args) => {
      if (armed) { armed = false; original(args[0], args[1], args[2], 13); throw marker; } return original(...args);
    }, () => assert.throws(() => s.write(next), error => error === marker));
    else mutateFs('fsyncSync', original => fd => {
      original(fd); if (armed) { armed = false; throw marker; }
    }, () => assert.throws(() => s.write(next), error => error === marker));
    assert.equal(s.summary().closed, true); assert.equal(s.summary().unknownWrite, true);
    assert(fs.statSync(f.log).size > before.log.length); assert.deepEqual(fs.readFileSync(f.file), before.marker);
    const after = disk(f); assert.throws(() => f.open(), /capacity-append-/); unchanged(f, after);
  }
});

test('lost acknowledgement after head rename or its fsync reopens the newly charged state without refunding it', t => {
  for (const fault of ['after-rename', 'after-seal-fsync']) {
    const f = fixture(t), s = f.open(), next = s.read(); next.totals = { attempts: 1, costMicros: 1000 };
    const marker = Error('original unknown ' + fault);
    if (fault === 'after-rename') mutateFs('renameSync', original => (...args) => { original(...args); throw marker; },
      () => assert.throws(() => s.write(next), error => error === marker));
    else { let syncs = 0; mutateFs('fsyncSync', original => fd => { original(fd); if (++syncs === 3) throw marker; },
      () => assert.throws(() => s.write(next), error => error === marker)); }
    assert.equal(s.summary().closed, true); assert.equal(s.summary().unknownWrite, true);
    const reopened = f.open(); assert.equal(reopened.read().totals.costMicros, 1000);
    assert.equal(reopened.receipt().seq, 2); assert.equal(reopened.summary().records, 2);
    assert.equal(reopened.summary().appendedRecordsThisSession, 0);
  }
});

test('prepared genesis can finish only its exact original state and legacy snapshots never migrate implicitly', t => {
  const f = fixture(t), s = f.open(); s.close();
  const active = unseal(fs.readFileSync(f.file)), prepared = { ...active, phase: 'prepared', head: null };
  fs.writeFileSync(f.file, sealed(prepared)); const recovered = f.open();
  assert.deepEqual(recovered.read(), f.initial); assert.equal(recovered.receipt().seq, 1); recovered.close();
  fs.writeFileSync(f.file, sealed(prepared)); fs.unlinkSync(f.log);
  const before = fs.readFileSync(f.file);
  assert.throws(() => f.open({ initialState: { ...f.initial, startedAt: 9999 } }), /initial-state-conflict/);
  assert.deepEqual(fs.readFileSync(f.file), before); assert.equal(fs.existsSync(f.log), false);
  const completed = f.open(); assert.deepEqual(completed.read(), f.initial); completed.close();
  const legacy = fixture(t); fs.writeFileSync(legacy.file, sealed(legacy.initial)); const bytes = fs.readFileSync(legacy.file);
  assert.throws(() => legacy.open(), /marker-or-legacy-refused/);
  assert.deepEqual(fs.readFileSync(legacy.file), bytes); assert.equal(fs.existsSync(legacy.log), false);
});

test('append probe is exclusive, isolated, path-free and counts actual acknowledged log/seal IO including genesis', t => {
  const f = fixture(t), p = beginCapacityAppendProbe(); t.after(() => p.close());
  assert.throws(() => beginCapacityAppendProbe(), /probe-active/);
  const s = f.open(); add(s, 'one', 1); const measured = p.snapshot();
  assert.equal(measured.appendAttempts, 2); assert.equal(measured.records, 2); assert.equal(measured.failures, 0);
  assert.equal(measured.logBytesWritten, fs.statSync(f.log).size);
  assert(measured.sealBytesWritten > fs.statSync(f.file).size); assert.equal(measured.fsyncs, 8);
  assert(measured.ioMillis >= 0 && measured.diffMillis >= 0 && measured.readVerifyBytes > 0);
  assert(!JSON.stringify(measured).includes(f.directory));
  measured.records = 999; assert.equal(p.snapshot().records, 2); p.close();
  const second = beginCapacityAppendProbe(); try {
    p.close(); add(s, 'two', 2); assert.equal(second.snapshot().records, 1); assert.equal(p.snapshot().records, 2);
  } finally { second.close(); }
});

test('a dead owner requires explicit recovery and the authoritative chain remains unchanged', t => {
  const f = fixture(t);
  const script = "import {openCapacityAppendStore} from " + JSON.stringify(new URL('./cloud_capacity_append_store.mjs', import.meta.url).href) +
    ";openCapacityAppendStore(process.argv[1],JSON.parse(process.argv[2]));";
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, f.file, JSON.stringify(f.options)], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr); const before = disk(f);
  assert.throws(() => f.open(), /owner-active/);
  const recovered = f.open({ recoverDeadOwner: true }); assert.deepEqual(recovered.read(), f.initial); unchanged(f, before);
});

test('evidence-only active and cold views expose isolated receipt/history without an eager logical state', t => {
  const f = fixture(t), s = f.open(), { receipt: r2 } = add(s, 'one', 1);
  const checkpoint = readCapacityAppendCheckpoint(f.file, { kind: 'bank', binding: f.binding });
  const active = readCapacityAppendEvidence(f.file, { kind: 'bank', binding: f.binding });
  assert.equal(Object.hasOwn(active, 'state'), false);
  assert.deepEqual(Object.keys(active).sort(), ['at', 'receipt', 'summary', 'witnesses']);
  assert.deepEqual(active.receipt, checkpoint.receipt);
  const row = active.at(r2, ['operations', 'one']); row.status = 'caller-mutation';
  active.receipt.seq = 999;
  const next = readCapacityAppendEvidence(f.file, { kind: 'bank', binding: f.binding });
  assert.deepEqual(next.receipt, r2); assert.equal(next.at(r2, ['operations', 'one']).status, 'inflight');
  add(s, 'two', 2);
  assert.equal(Object.hasOwn(checkpoint.state.operations, 'two'), false, 'full checkpoint remains a coherent earlier snapshot');
  assert.equal(next.at(r2, ['operations', 'two']), undefined);
  assert.equal(next.at(r2, ['operations', 'one']).status, 'inflight');
  s.close();
  const cold = readCapacityAppendEvidence(f.file, { kind: 'bank', binding: f.binding });
  assert.equal(Object.hasOwn(cold, 'state'), false); assert.equal(cold.summary().readonly, true);
  assert.equal(cold.summary().unknownWrite, false); assert.equal(cold.at(r2, ['operations', 'one']).status, 'inflight');
  assert.equal(cold.receipt.seq, 3);
});

test('evidence-only views retain live disk guards and full cold prefix validation after financial-tail mutation', t => {
  for (const live of [true, false]) {
    const f = fixture(t), s = f.open(); add(s, 'one', 1); const { receipt } = add(s, 'two', 2);
    if (!live) s.close();
    const view = readCapacityAppendEvidence(f.file, { kind: 'bank', binding: f.binding }), bytes = fs.readFileSync(f.log);
    fs.truncateSync(f.log, bytes.lastIndexOf(10, bytes.length - 2) + 1);
    const after = disk(f);
    assert.throws(() => view.at(receipt, ['operations', 'two']), /disk-changed/);
    assert.throws(() => readCapacityAppendEvidence(f.file, { kind: 'bank', binding: f.binding }), /capacity-append-/);
    unchanged(f, after);
    if (live) { assert.equal(s.summary().closed, true); assert.equal(s.summary().unknownWrite, true); }
  }
});

test('only verified frozen primitive own-data rows qualify and a mutable change before freezing is never stale', t => {
  const f = fixture(t), s = f.open(), state = s.read(), row = { value: 1 };
  state.operations.one = row; const r2 = s.write(state);
  assert.equal(isCapacityAppendImmutableRow(row), false);
  row.value = 2; Object.freeze(row);
  assert.equal(isCapacityAppendImmutableRow(row), true);
  const r3 = s.write(state);
  assert.equal(s.at(r2, ['operations', 'one']).value, 1); assert.equal(s.at(r3, ['operations', 'one']).value, 2);
  let reads = 0;
  const nested = Object.freeze({ value: [1] }), accessor = Object.freeze(Object.defineProperty({}, 'value',
    { enumerable: true, get() { reads++; return 1; } }));
  const proxy = new Proxy(Object.freeze({ value: 1 }), { getOwnPropertyDescriptor() { reads++; throw Error('proxy inspected'); } });
  const symbolRow = Object.freeze({ value: 1, [Symbol('hidden')]: 2 });
  for (const unsupported of [nested, accessor, proxy, symbolRow, Object.freeze([1]), new Date()])
    assert.equal(isCapacityAppendImmutableRow(unsupported), false);
  const candidate = { operations: { plain: { value: 1 }, nested, accessor, proxy }, campaignProofs: { p: 'primitive' },
    scheduleSamples: { sample: { id: 's', elapsedMs: 1 } }, admissionState: { requests: { request: { id: 'r', attempt: 1 } } } };
  assert.equal(freezeCapacityAppendRows(candidate, 'bank'), candidate);
  assert.equal(isCapacityAppendImmutableRow(candidate.operations.plain), true);
  assert.equal(isCapacityAppendImmutableRow(candidate.scheduleSamples.sample), true);
  assert.equal(isCapacityAppendImmutableRow(candidate.admissionState.requests.request), true); assert.equal(reads, 0);
  const next = s.read(); next.operations.nested = nested;
  const nestedBefore = s.write(next); nested.value[0] = 9; const nestedAfter = s.write(next);
  assert.equal(s.at(nestedBefore, ['operations', 'nested']).value[0], 1);
  assert.equal(s.at(nestedAfter, ['operations', 'nested']).value[0], 9);
});

test('frozen copy-on-write and mutable rows produce byte-identical logs while unchanged frozen rows skip field descriptors', t => {
  const mutable = fixture(t), frozen = fixture(t), m = mutable.open(), f = frozen.open();
  const left = m.read(), right = f.read();
  for (let n = 0; n < 100; n++) {
    left.operations['row/' + n] = { id: n, value: 'same-' + n, status: 'inflight' };
    right.operations['row/' + n] = { id: n, value: 'same-' + n, status: 'inflight' };
  }
  m.write(left); f.write(right); freezeCapacityAppendRows(right, 'bank');
  m.write(left); f.write(right); // Establish the exact verified private shadow links.
  const descriptor = Object.getOwnPropertyDescriptor;
  function count(run) {
    let calls = 0;
    Object.getOwnPropertyDescriptor = (...args) => { calls++; return descriptor(...args); };
    try { run(); return calls; } finally { Object.getOwnPropertyDescriptor = descriptor; }
  }
  const mutableFields = count(() => m.write(left)), frozenFields = count(() => f.write(right));
  assert(frozenFields < mutableFields, 'immutable proof skips repeated row-field inspection, not map-key inspection');
  left.operations['row/50'].status = 'done';
  right.operations['row/50'] = { ...right.operations['row/50'], status: 'done' };
  left.heartbeatAt = right.heartbeatAt = 1200;
  m.write(left); f.write(right); freezeCapacityAppendRows(right, 'bank');
  assert.deepEqual(fs.readFileSync(mutable.log), fs.readFileSync(frozen.log));
  assert.deepEqual(fs.readFileSync(mutable.file), fs.readFileSync(frozen.file));
});

test('reusing a frozen row under another key cannot hide replacement or deletion at an unchanged map size', t => {
  const f = fixture(t), s = f.open(), state = s.read();
  state.operations.a = { value: 1 }; state.operations.b = { value: 2 }; const before = s.write(state);
  freezeCapacityAppendRows(state, 'bank'); s.write(state);
  state.operations.a = state.operations.b; const replaced = s.write(state);
  assert.equal(s.at(before, ['operations', 'a']).value, 1); assert.equal(s.at(replaced, ['operations', 'a']).value, 2);
  const bytes = disk(f); delete state.operations.a; state.operations.c = Object.freeze({ value: 3 });
  assert.throws(() => s.write(state), /financial-row-delete/); unchanged(f, bytes);
});

test('frozen row shadow caches cannot conceal an unknown write and are rechecked against a fresh replayed baseline', t => {
  const f = fixture(t), s = f.open(), state = s.read();
  state.operations.one = { value: 1 }; s.write(state); freezeCapacityAppendRows(state, 'bank'); s.write(state);
  state.operations.one = Object.freeze({ value: 2 }); const marker = Error('unknown frozen row HEAD');
  mutateFs('renameSync', original => (...args) => { original(...args); throw marker; },
    () => assert.throws(() => s.write(state), error => error === marker));
  assert.equal(s.summary().closed, true); const reopened = f.open(), tip = reopened.receipt();
  assert.equal(reopened.read().operations.one.value, 2); assert.deepEqual(reopened.write(state), tip);
  state.operations.one = Object.freeze({ value: 3 }); const changed = reopened.write(state);
  assert.equal(reopened.at(tip, ['operations', 'one']).value, 2);
  assert.equal(reopened.at(changed, ['operations', 'one']).value, 3);
});

test('replay rejects forged checksummed nested-row and overlapping patches before historical shadows can mutate', t => {
  const cases = [
    [{ op: 'set', path: ['operations', 'one', 'nested', 'value'], value: 9 }],
    [{ op: 'set', path: ['heartbeatAt'], value: 1200 }, { op: 'set', path: ['heartbeatAt'], value: 1300 }],
    [{ op: 'set', path: ['totals', 'costMicros'], value: 1 }, { op: 'set', path: ['totals'], value: { attempts: 0, costMicros: 1 } }],
  ];
  for (const changes of cases) {
    const f = fixture(t), s = f.open(), state = s.read(); state.operations.one = { nested: { value: 1 } }; s.write(state); s.close();
    const marker = unseal(fs.readFileSync(f.file));
    const record = { v: 1, kind: 'bank', bindingDigest: marker.bindingDigest, seq: marker.head.seq + 1,
      previous: marker.head.checksum, type: 'patch', payload: { changes }, witness: null };
    const checksum = hash(record), bytes = Buffer.from(JSON.stringify({ ...record, checksum }) + '\n');
    fs.appendFileSync(f.log, bytes);
    fs.writeFileSync(f.file, sealed({ ...marker, head: { seq: record.seq, checksum, logBytes: marker.head.logBytes + bytes.length } }));
    const before = disk(f);
    assert.throws(() => f.open(), /row-patch-invalid|patch-overlap/); unchanged(f, before);
  }
});
