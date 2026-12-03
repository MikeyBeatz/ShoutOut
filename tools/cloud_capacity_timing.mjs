// Bounded local scalar observation only. No clock, callback, timer, IO or transport.
import { types } from 'node:util';

const capacity = 1024, genuine = new WeakSet();
const shapes = Object.freeze({
  launch: Object.freeze(['at', 'plannedAtMs', 'actualStartMs', 'running']),
  'yield-start': Object.freeze(['at', 'running']),
  'yield-end': Object.freeze(['at', 'running']),
  'wave-start': Object.freeze(['at', 'elapsedMs', 'dueCount', 'running']),
  tick: Object.freeze(['at', 'dueAt', 'lastApiAt', 'ageMs', 'lastTick']),
  'poll-start': Object.freeze(['at', 'dueAt', 'lastApiAt', 'ageMs', 'counter']),
  'poll-end': Object.freeze(['at', 'dueAt', 'lastApiAt', 'ageMs', 'counter']),
  'supervisor-stop': Object.freeze(['at', 'lastApiAt', 'ageMs']),
});
const nullable = new Set(['dueAt', 'lastApiAt', 'ageMs']);
const reject = () => { throw TypeError('capacity-timing-diagnostic-record'); };

function scalarRecord(kind, fields) {
  if (typeof kind !== 'string' || !Object.hasOwn(shapes, kind) || !fields || typeof fields !== 'object' ||
    Array.isArray(fields) || types.isProxy(fields) || types.isModuleNamespaceObject(fields)) reject();
  const proto = Object.getPrototypeOf(fields);
  if (proto !== Object.prototype && proto !== null) reject();
  const keys = Reflect.ownKeys(fields), expected = shapes[kind];
  if (keys.length !== expected.length || keys.some(key => typeof key !== 'string' || !expected.includes(key))) reject();
  const values = {};
  for (const key of expected) {
    const descriptor = Object.getOwnPropertyDescriptor(fields, key);
    if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) reject();
    const value = descriptor.value;
    if (value === null ? !nullable.has(key) : typeof value !== 'number' || !Number.isFinite(value) || value < 0) reject();
    values[key] = value;
  }
  return values;
}

/** Fixed laboratory ring: the most recent1024 events plus complete aggregate
 * counts/maxima. All supplied fields are required; only dueAt/lastApiAt/ageMs
 * may be null. Sequence numbers are collector-owned. Arbitrary strings,
 * identities, content, accessors and object-valued fields are never retained.
 */
export function createCapacityTimingDiagnostics() {
  const ring = new Array(capacity), counts = Object.fromEntries(Object.keys(shapes).map(kind => [kind, 0]));
  let totalRecords = 0, next = 0, maxTickLagMs = 0, maxPollDispatchLagMs = 0, maxPollAgeMs = 0;
  const capability = Object.freeze({
    record(kind, fields) {
      const values = scalarRecord(kind, fields);
      if (totalRecords >= Number.MAX_SAFE_INTEGER) reject();
      const record = Object.freeze({ seq: ++totalRecords, kind, ...values });
      ring[next] = record; next = (next + 1) % capacity; counts[kind]++;
      if (kind === 'tick' && values.dueAt !== null) maxTickLagMs = Math.max(maxTickLagMs, values.at - values.dueAt);
      if (kind === 'poll-start' && values.dueAt !== null) maxPollDispatchLagMs = Math.max(maxPollDispatchLagMs, values.at - values.dueAt);
      if (Object.hasOwn(values, 'ageMs') && values.ageMs !== null) maxPollAgeMs = Math.max(maxPollAgeMs, values.ageMs);
    },
    snapshot() {
      const length = Math.min(totalRecords, capacity), start = totalRecords >= capacity ? next : 0;
      return { v: 1, kind: 'capacity-local-scalar-timing', capacity, totalRecords,
        droppedRecords: Math.max(0, totalRecords - capacity), counts: { ...counts },
        maxTickLagMs, maxPollDispatchLagMs, maxPollAgeMs,
        records: Array.from({ length }, (_, index) => ({ ...ring[(start + index) % capacity] })) };
    },
  });
  genuine.add(capability);
  return capability;
}

export const isCapacityTimingDiagnostics = value => genuine.has(value);
