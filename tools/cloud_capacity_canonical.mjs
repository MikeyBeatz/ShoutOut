// Byte-compatible local canonical JSON. Unsupported JavaScript values use the
// original oracle once; the fast path never evaluates user accessors/toJSON.
import { types } from 'node:util';

const legacy = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const arrayIntrinsicKeys = ['every', 'find', 'map', 'sort', 'slice', 'reduce', 'shift', 'splice', 'indexOf', 'push',
  'some', 'join', 'constructor', Symbol.iterator];
const arrayIntrinsics = [];
for (let i = 0; i < arrayIntrinsicKeys.length; i++) {
  const key = arrayIntrinsicKeys[i], descriptor = Object.getOwnPropertyDescriptor(Array.prototype, key);
  arrayIntrinsics[i] = { key, value: descriptor.value, writable: descriptor.writable,
    enumerable: descriptor.enumerable, configurable: descriptor.configurable };
}
function originalArrayIntrinsics() {
  // No Array methods here: even a newly installed method getter must stay
  // unobserved until the original serializer itself needs that property.
  for (let i = 0; i < arrayIntrinsics.length; i++) {
    const expected = arrayIntrinsics[i], actual = Object.getOwnPropertyDescriptor(Array.prototype, expected.key);
    if (!actual || !Object.hasOwn(actual, 'value') || actual.value !== expected.value ||
      actual.writable !== expected.writable || actual.enumerable !== expected.enumerable ||
      actual.configurable !== expected.configurable) return false;
  }
  return true;
}
const unsupported = Symbol('canonical-fallback');
const maxPlans = 64, maxPlanChars = 4 * 1024 * 1024;
const maxLeaves = 16384, maxLeafChars = 8 * 1024 * 1024;
const plansByLength = new Map(), planQueue = [];
let planChars = 0, leaves = new WeakMap(), leafCount = 0, leafChars = 0;
let seenLeaves = new WeakSet(), seenLeafCount = 0;
const same = (left, right) => left.length === right.length && left.every((value, i) => Object.is(value, right[i]));
const primitive = value => value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
const index = key => {
  const number = Number(key);
  return Number.isInteger(number) && number >= 0 && number < 4294967295 && String(number) === key;
};

function planFor(keys) {
  const bucket = plansByLength.get(keys.length);
  const found = bucket?.find(plan => same(plan.keys, keys));
  if (found) return found;
  // Object.fromEntries followed by JSON.stringify enumerates array-index
  // properties numerically first, despite the preceding lexical key sort.
  const ordered = keys.map((key, position) => ({ key, position, index: index(key) }));
  ordered.sort((a, b) => a.index && b.index ? Number(a.key) - Number(b.key) : a.index ? -1 : b.index ? 1 :
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const plan = { keys: keys.slice(), positions: ordered.map(row => row.position),
    labels: ordered.map(row => JSON.stringify(row.key) + ':'), chars: 0 };
  plan.chars = plan.keys.reduce((n, key) => n + key.length, 0) + plan.labels.reduce((n, key) => n + key.length, 0);
  if (plan.chars <= maxPlanChars) {
    while (planQueue.length >= maxPlans || planChars + plan.chars > maxPlanChars) {
      const old = planQueue.shift(), previous = plansByLength.get(old.keys.length);
      previous.splice(previous.indexOf(old), 1); if (!previous.length) plansByLength.delete(old.keys.length);
      planChars -= old.chars;
    }
    const target = plansByLength.get(keys.length) ?? []; target.push(plan); plansByLength.set(keys.length, target);
    planQueue.push(plan); planChars += plan.chars;
  }
  return plan;
}
function cacheLeaf(value, keys, values, encoded) {
  // Freshly parsed/cloned rows commonly occur only once. Avoid retaining a
  // fragment until the same object has actually appeared again.
  if (!seenLeaves.has(value)) {
    if (seenLeafCount >= 32768) { seenLeaves = new WeakSet(); seenLeafCount = 0; }
    seenLeaves.add(value); seenLeafCount++; return;
  }
  const previous = leaves.get(value);
  const chars = encoded.length + keys.reduce((n, key) => n + key.length, 0) +
    values.reduce((n, item) => n + (typeof item === 'string' ? item.length : 0), 0);
  if (chars > maxLeafChars) return;
  if (leafCount >= maxLeaves || leafChars - (previous?.chars ?? 0) + chars > maxLeafChars) {
    leaves = new WeakMap(); leafCount = 0; leafChars = 0;
  } else if (previous) { leafCount--; leafChars -= previous.chars; }
  leaves.set(value, { keys: keys.slice(), values: values.slice(), encoded, chars }); leafCount++; leafChars += chars;
}
function encode(value, context, depth) {
  if (primitive(value)) return JSON.stringify(value);
  if (!value || typeof value !== 'object' || depth > 128 || --context.remaining < 0 || types.isProxy(value) ||
    types.isModuleNamespaceObject(value) || context.stack.has(value)) return unsupported;
  let array, keys, length;
  try {
    array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return unsupported;
    if (Object.getOwnPropertyDescriptor(value, 'toJSON')) return unsupported;
    keys = array ? null : Object.keys(value);
    length = array ? Object.getOwnPropertyDescriptor(value, 'length').value : keys.length;
  } catch { return unsupported; }
  if (length > 100000) return unsupported;
  const cacheKeys = array ? [] : keys, cached = leaves.get(value);
  const values = new Array(length); let allPrimitive = true;
  let unchanged = cached && same(cached.keys, cacheKeys) && cached.values.length === length;
  for (let i = 0; i < length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, array ? i : keys[i]);
    // Sparse arrays can read inherited values/getters. Let the original
    // serializer perform that observable work in its original order instead.
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return unsupported;
    const child = values[i] = descriptor.value;
    if (!primitive(child)) allPrimitive = false;
    if (unchanged && !Object.is(child, cached.values[i])) unchanged = false;
  }
  if (allPrimitive && unchanged) return cached.encoded;
  const plan = array ? null : planFor(keys);
  if (allPrimitive) {
    let encoded;
    if (array) encoded = JSON.stringify(values);
    else {
      const sorted = {};
      let inherited = context.primitivePlans.get(plan);
      if (inherited === undefined) {
        inherited = plan.keys.some(key => context.inheritedKeys.has(key)); context.primitivePlans.set(plan, inherited);
      }
      for (let i = 0; i < plan.positions.length; i++) {
        const position = plan.positions[i];
        const key = keys[position];
        if (inherited && context.inheritedKeys.has(key)) Object.defineProperty(sorted, key, { value: values[position], enumerable: true });
        else sorted[key] = values[position];
      }
      encoded = JSON.stringify(sorted);
    }
    cacheLeaf(value, cacheKeys, values, encoded); return encoded;
  }
  const parts = new Array(length);
  context.stack.add(value);
  try {
    for (let i = 0; i < length; i++) {
      const child = encode(values[array ? i : plan.positions[i]], context, depth + 1);
      if (child === unsupported) return unsupported;
      parts[i] = array ? child : plan.labels[i] + child;
    }
  } finally { context.stack.delete(value); }
  const encoded = array ? '[' + parts.join(',') + ']' : '{' + parts.join(',') + '}';
  return encoded;
}

/** Same result (including undefined) and fallback side effects as the old
 * canonical serializer. Caches retain bounded primitive fragments/key plans,
 * never trust mutable object/array identity as an encoding proof.
 */
export function canonicalCapacity(value) {
  if (!originalArrayIntrinsics()) return legacy(value);
  // Recheck prototypes on every call; never invoke a newly installed getter.
  if (Object.getOwnPropertyDescriptor(Object.prototype, 'toJSON') ||
    Object.getOwnPropertyDescriptor(Array.prototype, 'toJSON') || Object.getPrototypeOf(Array.prototype) !== Object.prototype)
    return legacy(value);
  const inheritedKeys = Object.getOwnPropertyNames(Object.prototype);
  // Dense temporary arrays must not encounter an inherited index setter or
  // a nonwritable index while the fast path builds captured data values.
  if (inheritedKeys.some(index) || Object.getOwnPropertyNames(Array.prototype).some(index)) return legacy(value);
  const result = encode(value, { stack: new Set(), remaining: 100000, inheritedKeys: new Set(inheritedKeys),
    primitivePlans: new WeakMap() }, 0);
  return result === unsupported ? legacy(value) : result;
}
