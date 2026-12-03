import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { canonicalCapacity } from './cloud_capacity_canonical.mjs';

// Frozen independent oracle: copied verbatim from cloud_capacity_runner.mjs
// before the optimized encoder existed. Never import its replacement here.
const canonical = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
Object.freeze(canonical);

const sha = value => createHash('sha256').update(value, 'utf8').digest('hex');
function equivalent(value, label) {
  const expected = canonical(value), actual = canonicalCapacity(value);
  assert.equal(actual, expected, label);
  if (typeof expected === 'string') {
    assert.deepEqual(Buffer.from(actual, 'utf8'), Buffer.from(expected, 'utf8'), label);
    assert.equal(sha(actual), sha(expected), label);
  }
  return actual;
}
function result(run) {
  try { return { value: run() }; }
  catch (error) { return { error }; }
}
function equivalentFactory(build, label) {
  const sentinel = Error('unchanged-user-error'), originalEvents = [], actualEvents = [];
  const original = result(() => canonical(build(originalEvents, sentinel)));
  const actual = result(() => canonicalCapacity(build(actualEvents, sentinel)));
  assert.deepEqual(actualEvents, originalEvents, label + ': observable evaluation order');
  if (Object.hasOwn(original, 'error')) {
    assert(Object.hasOwn(actual, 'error'), label + ': error must propagate');
    if (original.error === sentinel) assert.equal(actual.error, sentinel, label + ': preserve thrown identity');
    else {
      assert.equal(actual.error?.constructor, original.error?.constructor, label + ': error constructor');
      assert.equal(actual.error?.message, original.error?.message, label + ': error message');
      assert.equal(actual.error?.code, original.error?.code, label + ': error code');
    }
  } else {
    assert.equal(Object.hasOwn(actual, 'error'), false, label);
    assert.equal(actual.value, original.value, label);
    if (typeof original.value === 'string') assert.equal(sha(actual.value), sha(original.value), label);
  }
}

test('frozen original bytes and SHA agree for primitive, unicode and integer-key boundaries', () => {
  assert.equal(Object.isFrozen(canonical), true);
  const values = [null, true, false, 0, -0, 1, -3.25, 1e-7, 1e21, Number.MIN_VALUE,
    Number.MAX_VALUE, Number.MAX_SAFE_INTEGER, NaN, Infinity, -Infinity, undefined,
    '', '\u0000\b\f\n\r\t"\\', 'Český text — 日本語 🌍', '\ud800', '\udfff', '\ud800x\udfff', '\u2028\u2029',
    [], {}, Object.create(null), [null, true, 0, -0, NaN, Infinity, 'é'],
    Object.fromEntries([['z', 1], ['2', 2], ['10', 10], ['01', 1], ['0', 0], ['00', 0],
      ['4294967294', 4], ['4294967295', 5], ['-0', 6], ['1e0', 7], ['a', 8]]),
    Object.fromEntries([['__proto__', { constructor: 'data' }], ['constructor', 2], ['prototype', 3]]),
    { '\ud800': 1, '💛': 2, 'é': 3, z: 4, '10': 10, '2': 2 },
  ];
  for (const [index, value] of values.entries()) equivalent(value, 'primitive-edge-' + index);
  assert.equal(equivalent(Object.fromEntries([['10', 'ten'], ['2', 'two'], ['01', 'one'], ['a', 'letter']])),
    '{"2":"two","10":"ten","01":"one","a":"letter"}');
  assert.equal(equivalent({ z: -0, a: NaN, b: Infinity }), '{"a":null,"b":null,"z":0}');
});

test('sparse and unusual arrays, undefined, function and symbol values retain original omission rules', () => {
  const sparse = new Array(5); sparse[1] = undefined; sparse[3] = 'present'; sparse.extra = 'ignored';
  const hidden = []; Object.defineProperty(hidden, 'not-an-index', { enumerable: true, value: 'ignored' });
  for (const value of [sparse, hidden, [undefined, () => {}, Symbol('x')],
    { a: undefined, b: () => {}, c: Symbol('x'), d: 1 }, () => {}, Symbol('root')]) equivalent(value);
  assert.equal(equivalent(sparse), '[null,null,null,"present",null]');
});

test('deterministic varied plain trees agree with original bytes and SHA', () => {
  let seed = 0x784e9b23;
  const next = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const leaves = [null, false, true, 0, -0, 3.14, 1e30, -1e-8, 'Čau 🌟', '\ud800', '\n\\"', NaN];
  const keys = ['z', 'a', '2', '10', '01', '4294967295', '__proto__', 'č', '💙', '\udfff'];
  const tree = depth => {
    if (!depth || next() % 4 === 0) return leaves[next() % leaves.length];
    const count = next() % 5;
    if (next() % 2) return Array.from({ length: count }, () => tree(depth - 1));
    return Object.fromEntries(Array.from({ length: count }, () => [keys[next() % keys.length], tree(depth - 1)]));
  };
  for (let index = 0; index < 600; index++) equivalent(tree(5), 'plain-tree-' + index);
});

test('synthetic bank and campaign snapshots retain full payloads and checksum identities', () => {
  const operations = {}, proofs = {}, reservations = {}, requests = {};
  for (let slot = 0; slot < 650; slot++) {
    const id = 'cleanup/' + slot, fingerprint = sha('synthetic-fingerprint-' + slot), proof = sha('synthetic-proof-' + slot);
    operations[id] = { endpoint: 'operator.cleanup', fingerprint, bucket: 'lifecycle', retryable: false, attempts: 1,
      status: slot % 3 ? 'uncertain' : 'done', ...(slot % 3 ? {} : { resultHash: sha('synthetic-result-' + slot) }) };
    proofs[id + '/1'] = proof;
    reservations[id + '/1'] = { opId: id, attempt: 1, endpoint: 'operator.cleanup', fingerprint,
      unitsDigest: sha('synthetic-units'), costMicros: 4714, proof, bankApplied: true, status: 'reserved', resultHash: null };
    requests[sha(id)] = { id, endpoint: 'operator.cleanup', bucket: 'lifecycle', attempt: 1,
      phase: 'preparation', group: 'cleanup-preallocated|lifecycle|operator.cleanup' };
  }
  const bank = { digest: 'a'.repeat(64), source: 'b'.repeat(40), startedAt: 1796256000000, status: 'stopped',
    totals: { attempts: 650, measureAttempts: 0, lifecycleAttempts: 650, costMicros: 3064100 },
    campaignProofs: proofs, admissionState: { v: 1, phase: 'cleanup', checkedAt: 1796256030000, requests },
    operations, stopReason: 'synthetic-only', heartbeatAt: 1796256000000, scheduleStartedAt: null, scheduleSamples: {} };
  const campaign = { v: 1, definitionDigest: 'c'.repeat(64), ledgerPath: 'synthetic-local-only', status: 'stopped',
    chargedCostMicros: 3064100, reservations, stopReason: 'synthetic-only' };
  for (const value of [bank, campaign, { ...bank, checksum: sha(canonical(bank)) }, { ...campaign, checksum: sha(canonical(campaign)) }])
    equivalent(value);
  bank.operations['cleanup/649'].status = 'done'; bank.operations['cleanup/649'].resultHash = sha('new-synthetic-result');
  campaign.reservations['cleanup/649/1'].bankApplied = false;
  equivalent(bank); equivalent(campaign);
});

test('shared references and nested/key/array mutations never reuse a stale encoding', () => {
  const shared = { z: 1, a: ['start'] }, value = { second: shared, first: shared, other: [shared, shared] };
  const original = equivalent(value);
  shared.z = 2; shared.a.push('Čau'); assert.notEqual(equivalent(value), original);
  delete shared.z; shared['10'] = 10; shared['2'] = 2; equivalent(value);
  shared.a[0] = { z: 'end', a: 0 }; equivalent(value);
  shared.a.length = 5; equivalent(value); shared.a[3] = null; equivalent(value);
  for (let index = 0; index < 100; index++) {
    shared.a = [index, { sameShape: index % 2 ? '\udfff' : '🌟', nested: -index }];
    equivalent(value, 'shared-mutation-' + index);
  }
});

test('nonplain and custom evaluation fallback preserves bytes, errors and exact side effects', async t => {
  const cases = [
    ['sorted-getters', events => Object.defineProperties({}, {
      z: { enumerable: true, get() { events.push('get:z'); return 3; } },
      a: { enumerable: true, get() { events.push('get:a'); return 1; } },
    })],
    ['throwing-getter', (events, error) => Object.defineProperties({}, {
      z: { enumerable: true, get() { events.push('unexpected-z'); return 1; } },
      a: { enumerable: true, get() { events.push('throw-a'); throw error; } },
    })],
    ['toJSON-getter', events => Object.defineProperty({}, 'toJSON', { get() {
      events.push('get:toJSON'); return function(key) { events.push('call:toJSON:' + key); return { z: 3, a: 'converted' }; };
    } })],
    ['throwing-toJSON', (events, error) => ({ toJSON() { events.push('throw:toJSON'); throw error; } })],
    ['nested-toJSON-key', events => ({ z: { toJSON(key) { events.push('key:' + key); return [2, 1]; } } })],
    ['getters-before-child-toJSON', events => {
      let converted = false;
      return Object.defineProperties({}, {
        a: { enumerable: true, value: { toJSON() { converted = true; events.push('convert-a'); return 1; } } },
        b: { enumerable: true, get() { events.push('get-b:' + converted); return 2; } },
      });
    }],
    ['shared-getter', events => {
      let count = 0; const shared = Object.defineProperty({}, 'value', { enumerable: true, get() { events.push('shared:' + ++count); return count; } });
      return { z: shared, a: shared };
    }],
    ['array-getter', events => Object.defineProperty([1, 2], '0', { get() { events.push('array:0'); return 7; } })],
    ['inherited-toJSON', events => Object.assign(Object.create({ toJSON(key) { events.push('inherited:' + key); return { a: this.value }; } }), { value: 3 })],
    ['nonenumerable-getter-ignored', events => Object.defineProperty({ a: 1 }, 'hidden', { get() { events.push('must-not-read'); return 4; } })],
    ['function-toJSON', events => { const fn = () => {}; fn.toJSON = () => { events.push('function-toJSON'); return 3; }; return fn; }],
    ['date', () => new Date('2026-12-03T00:00:00.000Z')],
    ['invalid-date', () => new Date(NaN)],
    ['boxed-number', () => Object(7)],
    ['boxed-string', () => Object('Čau')],
    ['boxed-boolean', () => Object(false)],
    ['boxed-symbol', () => Object(Symbol('x'))],
    ['boxed-bigint', () => Object(1n)],
    ['map-set-regexp', () => ({ a: new Map([['z', 1]]), b: new Set([1, 2]), c: /test/gi })],
    ['typed-arrays-buffer', () => ({ a: new Uint8Array([0, 255]), b: Buffer.from([1, 2, 3]) })],
    ['custom-class', () => new (class Sample { constructor() { this.z = 2; this.a = 1; } })()],
    ['bigint', () => ({ a: 1n })],
    ['array-cycle', () => { const a = []; a.push(a); return a; }],
    ['object-cycle', () => { const a = {}; a.self = a; return a; }],
    ['proxy-observations', events => new Proxy({ z: 2, a: 1 }, {
      get(target, key, receiver) { events.push('get:' + String(key)); return Reflect.get(target, key, receiver); },
      ownKeys(target) { events.push('keys'); return Reflect.ownKeys(target); },
      getOwnPropertyDescriptor(target, key) { events.push('descriptor:' + String(key)); return Reflect.getOwnPropertyDescriptor(target, key); },
      getPrototypeOf(target) { events.push('prototype'); return Reflect.getPrototypeOf(target); },
    })],
    ['revoked-proxy', () => { const p = Proxy.revocable({}, {}); p.revoke(); return p.proxy; }],
  ];
  for (const [name, build] of cases) await t.test(name, () => equivalentFactory(build, name));
});
