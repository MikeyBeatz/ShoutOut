// Local, explicitly selected append format. No provider, migration or truncation.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, writeSync, readSync,
  fsyncSync, renameSync, unlinkSync, statSync, fstatSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { performance } from 'node:perf_hooks';
import { types } from 'node:util';
import { canonicalCapacity } from './cloud_capacity_canonical.mjs';

const check = (condition, reason) => { if (!condition) throw Error(reason); };
const digest = value => createHash('sha256').update(canonicalCapacity(value)).digest('hex');
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const zero = '0'.repeat(64), owners = new Map();
let activeProbe = null;
const emptyCounters = () => ({ appendAttempts: 0, records: 0, logBytesWritten: 0, sealBytesWritten: 0,
  fsyncs: 0, failures: 0, diffMillis: 0, serializeMillis: 0, ioMillis: 0, readVerifyBytes: 0 });
const observe = (key, amount) => { if (activeProbe) activeProbe.data[key] += amount; };
export function beginCapacityAppendProbe() {
  check(!activeProbe, 'capacity-append-probe-active');
  const probe = { data: { v: 1, kind: 'capacity-local-append-io', ...emptyCounters() } }; activeProbe = probe;
  return Object.freeze({ snapshot: () => structuredClone(probe.data),
    close() { if (activeProbe === probe) activeProbe = null; } });
}
const primitive = value => value === null || typeof value === 'string' || typeof value === 'boolean' ||
  typeof value === 'number' && Number.isFinite(value);
const immutableRows = new WeakMap(), immutableRowShadows = new WeakMap();
function primitiveRow(row, requireFrozen) {
  if (!row || typeof row !== 'object' || Array.isArray(row) || types.isProxy(row) || types.isModuleNamespaceObject(row)) return null;
  const cached = immutableRows.get(row);
  if (cached) return cached;
  if (![Object.prototype, null].includes(Object.getPrototypeOf(row)) || requireFrozen && !Object.isFrozen(row)) return null;
  const keys = Reflect.ownKeys(row), values = [];
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(row, key);
    if (typeof key !== 'string' || !descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value') ||
      !primitive(descriptor.value)) return null;
    values.push(typeof descriptor.value === 'number' && Object.is(descriptor.value, -0) ? 0 : descriptor.value);
  }
  const metadata = { keys, values };
  // A mutable row is never registered: it could change before a later freeze.
  if (Object.isFrozen(row)) immutableRows.set(row, metadata);
  return metadata;
}
export function isCapacityAppendImmutableRow(row) {
  return primitiveRow(row, true) !== null;
}
function dataAt(state, path) {
  let value = state;
  for (const key of path) {
    if (!value || typeof value !== 'object' || types.isProxy(value)) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return undefined;
    value = descriptor.value;
  }
  return value;
}
export function freezeCapacityAppendRows(state, kind) {
  check(['bank', 'campaign'].includes(kind), 'capacity-append-kind-required');
  for (const path of collectionPaths(kind)) {
    const collection = dataAt(state, path);
    if (!collection || typeof collection !== 'object' || Array.isArray(collection) || types.isProxy(collection) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(collection))) continue;
    for (const key of Reflect.ownKeys(collection)) {
      const descriptor = Object.getOwnPropertyDescriptor(collection, key);
      if (typeof key !== 'string' || !descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) continue;
      const row = descriptor.value, metadata = primitiveRow(row, false);
      if (!metadata || immutableRows.has(row)) continue;
      // Only ordinary data properties were read above; freezing cannot invoke
      // user code or leave a nested mutable reference in an eligible row.
      Object.freeze(row); immutableRows.set(row, metadata);
    }
  }
  return state;
}
function entries(value) {
  check(value && typeof value === 'object' && !Array.isArray(value) && !types.isProxy(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), 'capacity-append-plain-json-required');
  const keys = Reflect.ownKeys(value), result = [];
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    check(typeof key === 'string' && descriptor && descriptor.enumerable && Object.hasOwn(descriptor, 'value'),
      'capacity-append-plain-json-required');
    result.push([key, descriptor.value]);
  }
  return result;
}
const put = (object, key, value) => Object.defineProperty(object, key,
  { value, enumerable: true, configurable: true, writable: true });
function cloneJson(value, stack = new Set()) {
  if (primitive(value)) return typeof value === 'number' && Object.is(value, -0) ? 0 : value;
  check(value && typeof value === 'object' && !types.isProxy(value) && !stack.has(value), 'capacity-append-plain-json-required');
  stack.add(value);
  try {
    if (Array.isArray(value)) {
      check(Object.getPrototypeOf(value) === Array.prototype && Reflect.ownKeys(value).length === value.length + 1,
        'capacity-append-plain-json-required');
      const result = [];
      for (let i = 0; i < value.length; i++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
        check(descriptor && descriptor.enumerable && Object.hasOwn(descriptor, 'value'), 'capacity-append-plain-json-required');
        put(result, String(i), cloneJson(descriptor.value, stack));
      }
      return result;
    }
    const result = {};
    for (const [key, child] of entries(value)) put(result, key, cloneJson(child, stack));
    return result;
  } finally { stack.delete(value); }
}
function sameJson(left, right) {
  if (primitive(right)) return left === right;
  if (!left || typeof left !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(right);
  return Object.keys(left).length === keys.length && keys.every(key => Object.hasOwn(left, key) && sameJson(left[key], right[key]));
}
const collectionPaths = kind => kind === 'bank' ?
  [['operations'], ['campaignProofs'], ['scheduleSamples'], ['admissionState', 'requests']] : [['reservations']];
const prefix = (left, right) => left.length <= right.length && left.every((part, i) => part === right[i]);
const equalPath = (a, b) => a.length === b.length && prefix(a, b);
const rowPath = (kind, path) => collectionPaths(kind).some(parent => path.length === parent.length + 1 && prefix(parent, path));
function diffState(previous, incoming, kind) {
  const changes = [], stack = new Set();
  function visit(before, value, path, existed) {
    if (primitive(value)) {
      if (!existed || before !== value) changes.push({ op: 'set', path, value: cloneJson(value) });
      return;
    }
    check(value && typeof value === 'object' && !types.isProxy(value) && !stack.has(value), 'capacity-append-plain-json-required');
    if (rowPath(kind, path)) {
      const immutable = primitiveRow(value, true);
      if (immutable) {
        if (existed && immutableRowShadows.get(value) === before) return;
        const equal = existed && before && typeof before === 'object' && !Array.isArray(before) &&
          Object.keys(before).length === immutable.keys.length && immutable.keys.every((key, index) =>
            Object.hasOwn(before, key) && before[key] === immutable.values[index]);
        if (equal) { immutableRowShadows.set(value, before); return; }
        const captured = {};
        for (let i = 0; i < immutable.keys.length; i++) put(captured, immutable.keys[i], immutable.values[i]);
        changes.push({ op: 'set', path, value: captured }); immutableRowShadows.set(value, captured); return;
      }
    }
    if (Array.isArray(value) || !before || typeof before !== 'object' || Array.isArray(before)) {
      const captured = cloneJson(value);
      if (!existed || !sameJson(before, captured)) changes.push({ op: 'set', path, value: captured });
      return;
    }
    const properties = entries(value);
    if (rowPath(kind, path)) {
      if (properties.every(([, child]) => primitive(child))) {
        if (!existed || Object.keys(before).length !== properties.length ||
          properties.some(([key, child]) => !Object.hasOwn(before, key) || before[key] !== child)) {
          const captured = {}; for (const [key, child] of properties) put(captured, key, cloneJson(child));
          changes.push({ op: 'set', path, value: captured });
        }
      } else {
        const captured = cloneJson(value);
        if (!existed || !sameJson(before, captured)) changes.push({ op: 'set', path, value: captured });
      }
      return;
    }
    stack.add(value);
    try {
      const present = new Set(properties.map(([key]) => key));
      for (const key of Object.keys(before)) if (!present.has(key)) changes.push({ op: 'delete', path: [...path, key] });
      for (const [key, child] of properties) {
        const owned = Object.hasOwn(before, key);
        visit(owned ? before[key] : undefined, child, [...path, key], owned);
      }
    } finally { stack.delete(value); }
  }
  entries(incoming); visit(previous, incoming, [], true); return changes;
}
function valueAt(state, path) {
  let value = state;
  for (const key of path) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined;
    value = value[key];
  }
  return value;
}
function validateChanges(changes) {
  check(Array.isArray(changes), 'capacity-append-patch-invalid');
  const seen = new Set();
  for (const change of changes) {
    check(change && ['set', 'delete'].includes(change.op) && Array.isArray(change.path) && change.path.length > 0 &&
      change.path.every(part => typeof part === 'string') &&
      Object.keys(change).sort().join() === (change.op === 'set' ? 'op,path,value' : 'op,path'), 'capacity-append-patch-invalid');
    const key = JSON.stringify(change.path);
    check(!seen.has(key), 'capacity-append-patch-overlap');
    for (let i = 1; i < change.path.length; i++) check(!seen.has(JSON.stringify(change.path.slice(0, i))), 'capacity-append-patch-overlap');
    seen.add(key);
    if (change.op === 'set') cloneJson(change.value);
  }
  // A later ancestor must not overwrite an earlier child either.
  for (const change of changes) for (let i = 1; i < change.path.length; i++)
    check(!seen.has(JSON.stringify(change.path.slice(0, i))), 'capacity-append-patch-overlap');
}
function validateTransitions(state, changes, kind) {
  const after = path => {
    const ancestor = changes.find(change => prefix(change.path, path));
    return ancestor ? ancestor.op === 'delete' ? undefined : valueAt(ancestor.value, path.slice(ancestor.path.length)) : valueAt(state, path);
  };
  for (const collection of collectionPaths(kind)) {
    const previous = valueAt(state, collection);
    for (const change of changes) if (prefix(collection, change.path) && change.path.length > collection.length) {
      check(change.path.length === collection.length + 1, 'capacity-append-row-patch-invalid');
      check(change.op !== 'delete', 'capacity-append-financial-row-delete');
    }
    if (changes.some(change => prefix(change.path, collection))) {
      const next = after(collection);
      if (previous !== undefined) {
        entries(next);
        check(Object.keys(previous).every(key => Object.hasOwn(next, key)), 'capacity-append-financial-row-delete');
      } else if (next !== undefined) entries(next);
    }
  }
  if (kind === 'bank' && state.totals !== undefined) for (const [key, value] of entries(state.totals))
    if (typeof value === 'number') check(typeof after(['totals', key]) === 'number' && after(['totals', key]) >= value,
      'capacity-append-counter-decreased');
  if (kind === 'campaign' && typeof state.chargedCostMicros === 'number')
    check(typeof after(['chargedCostMicros']) === 'number' && after(['chargedCostMicros']) >= state.chargedCostMicros,
      'capacity-append-counter-decreased');
  if (Object.hasOwn(state, 'startedAt')) check(after(['startedAt']) === state.startedAt, 'capacity-append-clock-reset');
  if (state.scheduleStartedAt !== undefined && state.scheduleStartedAt !== null)
    check(after(['scheduleStartedAt']) === state.scheduleStartedAt, 'capacity-append-clock-reset');
  if (['stopped', 'complete'].includes(state.status)) {
    check(after(['status']) === state.status, 'capacity-append-terminal-state-reset');
    if (state.status === 'stopped') check(after(['stopReason']) === state.stopReason, 'capacity-append-terminal-state-reset');
  }
}
function applyChanges(state, changes) {
  for (const change of changes) {
    const parent = valueAt(state, change.path.slice(0, -1)), key = change.path.at(-1);
    check(parent && typeof parent === 'object' && !Array.isArray(parent), 'capacity-append-patch-parent');
    if (change.op === 'set') put(parent, key, change.value);
    else { check(Object.hasOwn(parent, key), 'capacity-append-patch-delete'); delete parent[key]; }
  }
}
function buildModel(state, kind, bindingDigest) {
  const receipts = new Map(), histories = new Map(), witnesses = [];
  function history(seq, before, changes) {
    for (const collection of collectionPaths(kind)) {
      const affected = new Set();
      if (!changes) for (const key of Object.keys(valueAt(state, collection) ?? {})) affected.add(key);
      else for (const change of changes) {
        if (prefix(collection, change.path) && change.path.length > collection.length) affected.add(change.path[collection.length]);
        else if (prefix(change.path, collection)) for (const value of [valueAt(before, collection), valueAt(state, collection)])
          for (const key of Object.keys(value ?? {})) affected.add(key);
      }
      for (const key of affected) {
        const path = [...collection, key], encoded = JSON.stringify(path), versions = histories.get(encoded) ?? [];
        versions.push({ seq, value: valueAt(state, path) }); histories.set(encoded, versions);
      }
    }
  }
  return {
    get state() { return state; },
    accept(record) {
      if (record.type === 'init') { entries(record.payload.state); state = cloneJson(record.payload.state); history(record.seq); }
      else {
        validateChanges(record.payload.changes);
        validateTransitions(state, record.payload.changes, kind);
        // Only ancestor replacements need the prior collection map. Rows are
        // replaced as complete objects, so historical row references never mutate.
        const prior = {};
        for (const collection of collectionPaths(kind)) if (record.payload.changes.some(change => prefix(change.path, collection)))
          put(prior, JSON.stringify(collection), valueAt(state, collection));
        const before = { get: collection => prior[JSON.stringify(collection)] };
        applyChanges(state, record.payload.changes);
        for (const collection of collectionPaths(kind)) {
          const affected = new Set();
          for (const change of record.payload.changes) {
            if (prefix(collection, change.path) && change.path.length > collection.length) affected.add(change.path[collection.length]);
            else if (prefix(change.path, collection)) for (const value of [before.get(collection), valueAt(state, collection)])
              for (const key of Object.keys(value ?? {})) affected.add(key);
          }
          for (const key of affected) {
            const path = [...collection, key], encoded = JSON.stringify(path), versions = histories.get(encoded) ?? [];
            versions.push({ seq: record.seq, value: valueAt(state, path) }); histories.set(encoded, versions);
          }
        }
      }
      receipts.set(record.seq, record.checksum);
      if (record.witness !== null) witnesses.push({ seq: record.seq, checksum: record.checksum, witness: record.witness });
    },
    at(receipt, path) {
      check(receipt && Object.keys(receipt).sort().join() === 'bindingDigest,checksum,seq' &&
        receipt.bindingDigest === bindingDigest && receipts.get(receipt.seq) === receipt.checksum,
      'capacity-append-receipt-invalid');
      check(Array.isArray(path) && rowPath(kind, path) && path.every(part => typeof part === 'string'), 'capacity-append-history-path');
      const versions = histories.get(JSON.stringify(path));
      if (!versions) return undefined;
      let left = 0, right = versions.length - 1, answer = -1;
      while (left <= right) { const mid = (left + right) >>> 1;
        if (versions[mid].seq <= receipt.seq) { answer = mid; left = mid + 1; } else right = mid - 1; }
      return answer < 0 || versions[answer].value === undefined ? undefined : cloneJson(versions[answer].value);
    },
    witnesses: () => cloneJson(witnesses),
  };
}
function acquire(file, recoverDeadOwner) {
  const token = randomUUID();
  try { const fd = openSync(file, 'wx');
    try { writeFileSync(fd, JSON.stringify({ pid: process.pid, token })); } finally { closeSync(fd); }
  } catch (error) {
    if (error.code !== 'EEXIST' || !recoverDeadOwner) throw Error('runner-owner-active');
    let fd;
    try { fd = openSync(file + '.recovery', 'wx'); } catch { throw Error('runner-recovery-active'); }
    try {
      const owner = JSON.parse(readFileSync(file, 'utf8')); check(Number.isInteger(owner.pid) && owner.pid > 0, 'invalid-runner-owner');
      let dead = false; try { process.kill(owner.pid, 0); } catch (failure) { dead = failure.code === 'ESRCH'; }
      check(dead, 'runner-owner-active'); unlinkSync(file); return acquire(file, false);
    } finally { closeSync(fd); unlinkSync(file + '.recovery'); }
  }
  return () => { if (existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).token === token) unlinkSync(file); };
}
const signature = stat => ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].map(key => String(stat[key])).join('/');
const fileSignature = file => signature(statSync(file, { bigint: true }));
const fdSignature = fd => signature(fstatSync(fd, { bigint: true }));
function readBytes(file) { const data = readFileSync(file); observe('readVerifyBytes', data.length); return data; }
function encodeMarker(marker) { return Buffer.from(JSON.stringify({ ...marker, checksum: digest(marker) })); }
function readMarker(file, kind, bindingDigest) {
  const bytes = readBytes(file); let marker;
  try { marker = JSON.parse(bytes.toString('utf8')); } catch { throw Error('capacity-append-marker-invalid'); }
  check(marker && typeof marker === 'object' && !Array.isArray(marker), 'capacity-append-marker-invalid');
  const { checksum, ...data } = marker;
  check(hex(checksum) && checksum === digest(data) && data.v === 1 && data.kind === 'capacity-append-marker' &&
    data.storeKind === kind && data.bindingDigest === bindingDigest && data.bindingDigest === digest(data.binding) &&
    data.log === basename(file) + '.append.ndjson' && hex(data.initialDigest) &&
    ['prepared', 'active'].includes(data.phase), 'capacity-append-marker-or-legacy-refused');
  if (data.phase === 'active') check(data.head && integer(data.head.seq) && data.head.seq >= 1 &&
    hex(data.head.checksum) && integer(data.head.logBytes), 'capacity-append-head-invalid');
  return { marker: data, bytes };
}
function writeAll(fd, data, counters, counter) {
  let offset = 0;
  while (offset < data.length) { const n = writeSync(fd, data, offset, data.length - offset);
    check(Number.isInteger(n) && n > 0, 'capacity-append-short-write'); offset += n;
    if (counter) { counters[counter] += n; observe(counter, n); }
  }
}
function sync(fd, counters) { fsyncSync(fd); counters.fsyncs++; observe('fsyncs', 1); }
function timedIO(counters, run) {
  const start = performance.now();
  try { return run(); }
  finally { const elapsed = performance.now() - start; counters.ioMillis += elapsed; observe('ioMillis', elapsed); }
}
function publishMarker(file, marker, counters) {
  const bytes = encodeMarker(marker), temporary = file + '.append.tmp';
  timedIO(counters, () => {
    const fd = openSync(temporary, 'w');
    try { writeAll(fd, bytes, counters, 'sealBytesWritten'); sync(fd, counters); }
    finally { closeSync(fd); }
    for (let attempt = 0; ; attempt++) {
      try { renameSync(temporary, file); break; }
      catch (error) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 10) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); }
    }
    const sealed = openSync(file, 'r+'); try { sync(sealed, counters); } finally { closeSync(sealed); }
  });
  return bytes;
}
function frame(kind, bindingDigest, seq, previous, type, payload, witness) {
  const data = { v: 1, kind, bindingDigest, seq, previous, type, payload, witness };
  return { ...data, checksum: digest(data) };
}
function replay(logBytes, marker, kind, bindingDigest) {
  check(logBytes.length > 0 && logBytes.at(-1) === 10, 'capacity-append-partial-tail');
  check(Buffer.from(logBytes.toString('utf8'), 'utf8').equals(logBytes), 'capacity-append-utf8-invalid');
  const lines = logBytes.toString('utf8').split('\n'); lines.pop();
  const model = buildModel(null, kind, bindingDigest); let previous = zero, seq = 0, lastStart = 0, offset = 0;
  for (const line of lines) {
    check(line.length > 0, 'capacity-append-empty-record'); let record;
    try { record = JSON.parse(line); } catch { throw Error('capacity-append-record-invalid'); }
    const { checksum, ...data } = record;
    check(Object.keys(data).sort().join() === 'bindingDigest,kind,payload,previous,seq,type,v,witness' &&
      hex(checksum) && checksum === digest(data) && data.v === 1 && data.kind === kind && data.bindingDigest === bindingDigest &&
      data.seq === seq + 1 && data.previous === previous && data.type === (seq === 0 ? 'init' : 'patch'),
    'capacity-append-chain-invalid');
    cloneJson(data.witness);
    if (!seq) check(Object.keys(data.payload).sort().join() === 'binding,state' &&
      digest(data.payload.binding) === bindingDigest && digest(data.payload.state) === marker.initialDigest,
    'capacity-append-genesis-invalid');
    else check(data.payload && Object.keys(data.payload).join() === 'changes', 'capacity-append-patch-invalid');
    model.accept(record); seq = data.seq; previous = checksum;
    lastStart = offset; offset += Buffer.byteLength(line) + 1;
  }
  const receipt = { seq, checksum: previous, bindingDigest };
  check(marker.phase !== 'active' || marker.head.seq === seq && marker.head.checksum === previous &&
    marker.head.logBytes === logBytes.length, 'capacity-append-head-mismatch');
  check(marker.phase !== 'prepared' || seq === 1, 'capacity-append-unsealed-tail');
  return { model, receipt, lastStart, tail: logBytes.subarray(lastStart), logBytes: logBytes.length };
}
function optionsFor(file, options) {
  check(typeof file === 'string' && file && !/^[a-z][a-z0-9+.-]*:\/\//i.test(file) && !/^[/\\]{2}/.test(file),
    'capacity-append-local-file-required');
  check(options && ['bank', 'campaign'].includes(options.kind), 'capacity-append-kind-required');
  const binding = cloneJson(options.binding); entries(binding);
  check(Object.keys(binding).length > 0, 'capacity-append-binding-required');
  return { file: resolve(file), kind: options.kind, binding, bindingDigest: digest(binding) };
}

export function openCapacityAppendStore(file, options = {}) {
  const setup = optionsFor(file, options); file = setup.file;
  check(!owners.has(file), 'runner-owner-active'); mkdirSync(dirname(file), { recursive: true });
  const release = acquire(file + '.lock', options.recoverDeadOwner === true), logFile = file + '.append.ndjson';
  const counters = emptyCounters(); let fd, closed = false, unknownWrite = false, marker, markerBytes, model, receipt, tail, lastStart, logLength;
  let initializing = false, wroteGenesis = false;
  let expectedLog, expectedMarker;
  const close = () => { if (!closed) { closed = true; owners.delete(file);
    try { if (fd !== undefined) { closeSync(fd); fd = undefined; } } finally { release(); } } };
  const abort = error => { unknownWrite = true; try { close(); } catch { /* Keep original IO failure. */ } throw error; };
  try {
    if (!existsSync(file)) {
      check(!existsSync(logFile), 'capacity-append-orphan-log');
      check(options.initialState !== undefined, 'capacity-append-initial-state-required');
      const initialState = cloneJson(options.initialState); entries(initialState);
      initializing = true; counters.appendAttempts++; observe('appendAttempts', 1);
      marker = { v: 1, kind: 'capacity-append-marker', storeKind: setup.kind, binding: setup.binding,
        bindingDigest: setup.bindingDigest, initialDigest: digest(initialState), log: basename(logFile), phase: 'prepared', head: null };
      markerBytes = publishMarker(file, marker, counters);
    } else ({ marker, bytes: markerBytes } = readMarker(file, setup.kind, setup.bindingDigest));
    if (marker.phase === 'prepared' && !existsSync(logFile)) {
      if (!initializing) { initializing = true; counters.appendAttempts++; observe('appendAttempts', 1); }
      check(options.initialState !== undefined, 'capacity-append-initial-state-required');
      const initialState = cloneJson(options.initialState); entries(initialState);
      check(digest(initialState) === marker.initialDigest, 'capacity-append-initial-state-conflict');
      const initialWitness = options.initialWitness === undefined ? null : cloneJson(options.initialWitness);
      const initial = frame(setup.kind, setup.bindingDigest, 1, zero, 'init', { binding: setup.binding, state: initialState }, initialWitness);
      const bytes = Buffer.from(JSON.stringify(initial) + '\n');
      timedIO(counters, () => { fd = openSync(logFile, 'wx+'); writeAll(fd, bytes, counters, 'logBytesWritten');
        sync(fd, counters); closeSync(fd); fd = undefined; }); wroteGenesis = true;
    }
    check(existsSync(logFile), 'capacity-append-log-missing');
    const data = readBytes(logFile), loaded = replay(data, marker, setup.kind, setup.bindingDigest);
    ({ model, receipt, tail, lastStart } = loaded); logLength = data.length;
    if (marker.phase === 'prepared') {
      marker = { ...marker, phase: 'active', head: { seq: receipt.seq, checksum: receipt.checksum, logBytes: logLength } };
      markerBytes = publishMarker(file, marker, counters);
    }
    if (wroteGenesis) { counters.records++; observe('records', 1); }
    fd = openSync(logFile, 'a+'); expectedLog = fdSignature(fd); expectedMarker = fileSignature(file);
  } catch (error) { if (initializing) { counters.failures++; observe('failures', 1); }
    try { close(); } catch { /* Original initialization failure wins. */ } throw error; }
  const guard = (verifyTail = true) => {
    check(!closed, 'capacity-append-store-closed');
    try {
      check(fileSignature(logFile) === expectedLog && fdSignature(fd) === expectedLog &&
        fileSignature(file) === expectedMarker && readBytes(file).equals(markerBytes), 'capacity-append-disk-changed');
      if (verifyTail) { const current = Buffer.alloc(tail.length); let offset = 0;
        while (offset < current.length) { const n = readSync(fd, current, offset, current.length - offset, lastStart + offset);
          check(n > 0, 'capacity-append-tail-missing'); offset += n; }
        counters.readVerifyBytes += current.length; observe('readVerifyBytes', current.length);
        check(current.equals(tail), 'capacity-append-disk-changed');
      }
    } catch (error) { abort(error); }
  };
  const store = {
    read() { guard(); return cloneJson(model.state); },
    receipt() { guard(); return { ...receipt }; },
    at(prior, path) { guard(false); return model.at(prior, path); },
    witnesses() { guard(false); return model.witnesses(); },
    summary() { return { ...counters, v: 1, kind: setup.kind, bindingDigest: setup.bindingDigest, seq: receipt.seq,
      checksum: receipt.checksum, logBytes: logLength, records: receipt.seq, patches: receipt.seq - 1,
      appendedRecordsThisSession: counters.records, closed, unknownWrite }; },
    write(state, writeOptions = {}) {
      guard(); const diffAt = performance.now(), changes = diffState(model.state, state, setup.kind);
      const elapsed = performance.now() - diffAt; counters.diffMillis += elapsed; observe('diffMillis', elapsed);
      const witness = writeOptions.witness === undefined ? null : cloneJson(writeOptions.witness);
      if (!changes.length && witness === null) return { ...receipt };
      validateChanges(changes); validateTransitions(model.state, changes, setup.kind);
      const serializeAt = performance.now(), record = frame(setup.kind, setup.bindingDigest, receipt.seq + 1,
        receipt.checksum, 'patch', { changes }, witness);
      const bytes = Buffer.from(JSON.stringify(record) + '\n'), serialized = performance.now() - serializeAt;
      counters.serializeMillis += serialized; observe('serializeMillis', serialized); guard();
      counters.appendAttempts++; observe('appendAttempts', 1);
      try {
        check(integer(logLength + bytes.length), 'capacity-append-size-unsafe');
        timedIO(counters, () => { writeAll(fd, bytes, counters, 'logBytesWritten'); sync(fd, counters); });
        const nextMarker = { ...marker, head: { seq: record.seq, checksum: record.checksum, logBytes: logLength + bytes.length } };
        const nextBytes = publishMarker(file, nextMarker, counters);
        model.accept(record); lastStart = logLength; logLength += bytes.length; tail = bytes;
        receipt = { seq: record.seq, checksum: record.checksum, bindingDigest: setup.bindingDigest };
        marker = nextMarker; markerBytes = nextBytes; expectedLog = fdSignature(fd); expectedMarker = fileSignature(file);
        counters.records++; observe('records', 1); return { ...receipt };
      } catch (error) { counters.failures++; observe('failures', 1); abort(error); }
    },
    close,
  };
  owners.set(file, store); return store;
}

function readAppendView(file, options, includeState) {
  const setup = optionsFor(file, options), active = owners.get(setup.file);
  if (active) {
    check(active.summary().kind === setup.kind && active.summary().bindingDigest === setup.bindingDigest,
      'capacity-append-binding-conflict');
    return { ...(includeState ? { state: active.read() } : {}), receipt: active.receipt(), at: (receipt, path) => active.at(receipt, path),
      witnesses: () => active.witnesses(), summary: () => active.summary() };
  }
  const markerSignature = fileSignature(setup.file), { marker, bytes } = readMarker(setup.file, setup.kind, setup.bindingDigest);
  check(marker.phase === 'active', 'capacity-append-initialization-incomplete');
  const logFile = setup.file + '.append.ndjson', logSignature = fileSignature(logFile), data = readBytes(logFile);
  const loaded = replay(data, marker, setup.kind, setup.bindingDigest);
  const guard = () => check(fileSignature(setup.file) === markerSignature && fileSignature(logFile) === logSignature &&
    readBytes(setup.file).equals(bytes), 'capacity-append-disk-changed');
  guard();
  return { ...(includeState ? { state: cloneJson(loaded.model.state) } : {}), receipt: { ...loaded.receipt },
    at(receipt, path) { guard(); return loaded.model.at(receipt, path); },
    witnesses() { guard(); return loaded.model.witnesses(); },
    summary: () => ({ v: 1, kind: setup.kind, bindingDigest: setup.bindingDigest, seq: loaded.receipt.seq,
      checksum: loaded.receipt.checksum, logBytes: data.length, records: loaded.receipt.seq, patches: loaded.receipt.seq - 1,
      readonly: true, closed: true, unknownWrite: false }),
  };
}

export function readCapacityAppendCheckpoint(file, options = {}) {
  return readAppendView(file, options, true);
}

// ACK consumers need a verified prefix and indexed historical rows, not a
// cloned copy of every current row. The same head/tail/metadata guards and
// full cold replay apply; this view deliberately has no state property.
export function readCapacityAppendEvidence(file, options = {}) {
  return readAppendView(file, options, false);
}
