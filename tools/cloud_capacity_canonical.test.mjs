import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalCapacity } from './cloud_capacity_canonical.mjs';

const original = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const sha = value => value === undefined ? undefined : createHash('sha256').update(value).digest('hex');
function equal(value) { const expected = original(value), actual = canonicalCapacity(value);
  assert.equal(actual, expected); assert.equal(sha(actual), sha(expected)); }
function observe(factory, serialize) {
  const events = [], value = factory(events);
  try { return { result: serialize(value), events }; }
  catch (error) { return { error: { name: error.name, message: error.message }, events }; }
}

test('plain JSON canonical bytes and SHA match original across numeric keys, escaping and primitive boundaries', () => {
  const numeric = { '10': 'ten', '2': 'two', '01': 'leading', '4294967295': 'not index', '4294967294': 'index',
    '-0': 'negative string', a: 'A', '1e2': 'exponent string' };
  for (const value of [null, true, false, 1, -0, NaN, Infinity, -Infinity, '', 'Příliš 🦊 été \n\t\\\"\ud800\u2028', numeric,
    [1, null, false, 'x'], { z: [{ y: 1, x: 'a' }, numeric], a: { no: 1e-7, yes: 1e21 } }, Object.assign(Object.create(null), numeric)]) equal(value);
  assert.equal(canonicalCapacity(numeric), '{"2":"two","10":"ten","4294967294":"index","-0":"negative string","01":"leading","1e2":"exponent string","4294967295":"not index","a":"A"}');
});

test('primitive leaf caches recheck keys, values, arrays and nested mutation on every call', () => {
  const leaf = { b: 'before', a: 1 }, array = ['before', 1], value = { leaf, array };
  equal(value); equal(value);
  leaf.b = 'after'; array[0] = 'after'; equal(value);
  delete leaf.a; leaf.c = 1; equal(value);
  leaf.b = { nested: ['new'] }; equal(value); leaf.b.nested[0] = 'changed'; equal(value);
  array.push('tail'); equal(value); delete array[0]; equal(value);
  array[0] = undefined; equal(value); array[0] = -0; equal(value); array[0] = 0; equal(value);
  const shared = { same: 'twice' }; equal({ a: shared, b: shared });
});

test('descriptor-only fallback preserves getter/toJSON/proxy side effects exactly once in original order', () => {
  const factories = [events => ({ get z() { events.push('getter:z'); return { toJSON() { events.push('toJSON'); return 'x'; } }; }, a: 1 }),
    events => Object.defineProperty({ a: 1 }, 'toJSON', { get() { events.push('toJSON getter'); return function(key) { events.push('toJSON:' + key); return { b: 2 }; }; } }),
    events => new Proxy({ b: 2, a: 1 }, { get(target, key, receiver) { events.push('get:' + String(key)); return Reflect.get(target, key, receiver); },
      ownKeys(target) { events.push('keys'); return Reflect.ownKeys(target); },
      getOwnPropertyDescriptor(target, key) { events.push('descriptor:' + String(key)); return Reflect.getOwnPropertyDescriptor(target, key); } }),
    events => ({ a: { toJSON() { events.push('first child'); return 1; } }, get z() { events.push('parent getter'); return 2; } }),
    events => { const child = { get value() { events.push('shared getter'); return 1; } }; return { a: child, b: child }; },
    events => { const result = Object.create({ toJSON() { events.push('inherited toJSON'); return { a: 1 }; } }); result.x = 2; return result; }];
  for (const factory of factories) assert.deepEqual(observe(factory, canonicalCapacity), observe(factory, original));
});

test('unsupported values and failures retain original results and error identities without speculative evaluation', () => {
  const factories = [() => undefined, () => Symbol('x'), () => () => 1, () => ({ a: undefined, b: [undefined, , Symbol('x')] }),
    () => new Date('2026-12-03T00:00:00.000Z'), () => new String('wrapped'), () => 1n,
    () => { const cycle = {}; cycle.self = cycle; return cycle; }, () => { const cycle = []; cycle.push(cycle); return cycle; },
    () => { const pair = Proxy.revocable({}, {}); pair.revoke(); return pair.proxy; }];
  for (const factory of factories) assert.deepEqual(observe(factory, canonicalCapacity), observe(factory, original));
  const marker = Error('original marker'), value = { get x() { throw marker; } };
  assert.throws(() => canonicalCapacity(value), error => error === marker);
});

test('prototype toJSON changes between calls are observed through the original serializer', () => {
  const value = { x: 1 }; equal(value);
  let calls = 0;
  Object.defineProperty(Object.prototype, 'toJSON', { configurable: true, get() { calls++; return undefined; } });
  try {
    const expected = original(value), originalCalls = calls; calls = 0;
    assert.equal(canonicalCapacity(value), expected); assert.equal(calls, originalCalls);
  } finally { delete Object.prototype.toJSON; }
  equal(value);
});

test('temporary sorted objects never invoke inherited setters or fail on inherited read-only properties', () => {
  let setters = 0;
  const value = { endpoint: 'getFeedPage', readonly_field: 2, ['__proto__']: 'own data' };
  Object.defineProperty(Object.prototype, 'endpoint', { configurable: true, set() { setters++; } });
  Object.defineProperty(Object.prototype, 'readonly_field', { configurable: true, value: 'inherited', writable: false });
  try { equal(value); assert.equal(setters, 0); }
  finally { delete Object.prototype.endpoint; delete Object.prototype.readonly_field; }
});

test('internal key-plan accounting never reads or assigns inherited chars data/getter/setter properties', () => {
  for (const kind of ['readonly', 'getter', 'setter']) {
    const events = [], value = { ['uncached_chars_plan_' + kind]: 1 };
    const descriptor = kind === 'readonly' ? { value: 'inherited', writable: false } : kind === 'getter' ?
      { get() { events.push('getter'); return 0; } } : { set() { events.push('setter'); } };
    let expected, actual, failure;
    Object.defineProperty(Object.prototype, 'chars', { configurable: true, ...descriptor });
    try { expected = original(value); actual = canonicalCapacity(value); }
    catch (error) { failure = error; }
    finally { delete Object.prototype.chars; }
    assert.equal(failure, undefined); assert.equal(actual, expected); assert.deepEqual(events, []);
  }
});

test('an inherited array index triggers the original serializer without speculative getter reads', () => {
  const value = [1, 2]; let calls = 0, expected, actual, originalCalls, candidateCalls;
  Object.defineProperty(Array.prototype, '0', { configurable: true, get() { calls++; return 7; }, set() { calls++; } });
  try {
    expected = original(value); originalCalls = calls; calls = 0;
    actual = canonicalCapacity(value); candidateCalls = calls;
  } finally { delete Array.prototype[0]; }
  assert.equal(actual, expected); assert.equal(candidateCalls, originalCalls);
});

test('changed Array join and cache methods fall back before observing additional intrinsic dependencies', () => {
  const value = { outer: { leaf: 1 } }; equal(value); equal(value);
  for (const key of ['join', 'slice', 'push', 'every']) {
    const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, key), marker = Error('changed ' + key);
    let expected, actual, failure;
    Object.defineProperty(Array.prototype, key, { ...descriptor, value() { throw marker; } });
    try { expected = original(value); actual = canonicalCapacity(value); }
    catch (error) { failure = error; }
    finally { Object.defineProperty(Array.prototype, key, descriptor); }
    assert.equal(failure, undefined); assert.equal(actual, expected);
  }
  const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'find'); let getterReads = 0, expected, actual, failure;
  Object.defineProperty(Array.prototype, 'find', { configurable: true, get() { getterReads++; throw Error('unnecessary find getter'); } });
  try { expected = original(value); actual = canonicalCapacity(value); }
  catch (error) { failure = error; }
  finally { Object.defineProperty(Array.prototype, 'find', descriptor); }
  assert.equal(failure, undefined); assert.equal(actual, expected); assert.equal(getterReads, 0);
});

test('modified original Array map behavior and its thrown object are preserved by fallback', () => {
  const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'map'), marker = Error('original map sentinel');
  let originalError, candidateError;
  Object.defineProperty(Array.prototype, 'map', { ...descriptor, value() { throw marker; } });
  try {
    try { original({ nested: { leaf: 1 } }); } catch (error) { originalError = error; }
    try { canonicalCapacity({ nested: { leaf: 1 } }); } catch (error) { candidateError = error; }
  } finally { Object.defineProperty(Array.prototype, 'map', descriptor); }
  assert.equal(originalError, marker); assert.equal(candidateError, marker);
});

test('deterministic generated snapshots remain byte-compatible while fresh objects exercise bounded shape reuse', () => {
  let state = 1931;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const make = depth => {
    if (!depth || random() < .35) return [null, true, false, random() * 1e12, 'é🦊' + Math.floor(random() * 1e6)][Math.floor(random() * 5)];
    if (random() < .35) return Array.from({ length: Math.floor(random() * 6) }, () => make(depth - 1));
    return Object.fromEntries(Array.from({ length: Math.floor(random() * 7) }, (_, n) => [n % 2 ? 'field' + n : String(Math.floor(random() * 100)), make(depth - 1)]));
  };
  for (let i = 0; i < 250; i++) equal(make(5));
  const rows = Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['operation/' + i, { endpoint: 'getFeedPage',
    fingerprint: String(i).padStart(64, '0'), bucket: 'measure', retryable: true, attempts: 1, status: 'done', resultHash: 'f'.repeat(64) }]));
  const snapshot = { operations: rows, totals: { attempts: 200, costMicros: 12345 }, status: 'running' };
  equal(snapshot); equal(snapshot); rows['operation/100'].attempts = 2; equal(snapshot);
  equal(structuredClone(snapshot));
});
