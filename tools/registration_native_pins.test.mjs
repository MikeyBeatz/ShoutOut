import test from 'node:test';
import assert from 'node:assert/strict';
import {checkedPin, checkedReference, createNativePins} from './registration_native_pins.mjs';

const name = 'projects/shoutout-dev-46c81/databases/(default)/documents/registrationNativeRecovery/pilotV1';
const url = 'https://firestore.googleapis.com/v1/' + name;
const first = {runId: 'a'.repeat(32), sequence: 1, checksum: 'b'.repeat(64), generation: '9007199254740993'};
const next = {...first, sequence: 2, checksum: 'c'.repeat(64), generation: '2'};
const t1 = '2026-12-22T13:14:15.123456Z', t2 = '2026-12-22T13:14:15.123457Z';
const previous = {pin: first, version: t1};
const missing = {status: 404, body: {error: {code: 404, status: 'NOT_FOUND', message: `Document "${name}" not found.`}}};
const ok = body => ({status: 200, body: structuredClone(body)});
const row = (pin, updateTime) => ({name, createTime: t1, updateTime, fields: {
  runId: {stringValue: pin.runId}, checksum: {stringValue: pin.checksum},
  sequence: {integerValue: String(pin.sequence)}, generation: {stringValue: pin.generation},
}});

// Each read takes a snapshot before yielding. Concurrent publishers therefore
// see the same old version, but only one can satisfy the mutation condition.
function firestore(initial = null) {
  const f = {calls: [], current: initial, writes: 0};
  f.send = async (method, endpoint, body, kind) => {
    f.calls.push({method, endpoint, body, kind});
    if (method === 'GET') return f.current ? ok(f.current) : structuredClone(missing);
    if (method !== 'PATCH') throw Error('unexpected-method');
    f.writes++;
    const condition = f.current ? 'updateTime=' + encodeURIComponent(f.current.updateTime) : 'exists=false';
    if (endpoint !== url + '?currentDocument.' + condition) {
      return {status: 409, body: {error: {status: 'ABORTED'}}};
    }
    f.current = {...structuredClone(body), createTime: t1, updateTime: f.current ? t2 : t1};
    return ok(f.current);
  };
  return f;
}

test('only GET and preconditioned PATCH on the private DEV document, verified after each write', async () => {
  const f = firestore(), pins = createNativePins(f.send);
  assert.deepEqual(Object.keys(pins).sort(), ['get', 'publish']);
  assert.equal(await pins.get(), null);
  const saved = await pins.publish(first, null);
  assert.deepEqual(saved, previous);
  assert.deepEqual(await pins.publish(next, saved), {pin: next, version: t2});
  assert.deepEqual(await createNativePins(f.send).get(), {pin: next, version: t2});
  const read = {method: 'GET', endpoint: url, body: undefined, kind: 'read'};
  const write = (condition, pin) => ({method: 'PATCH', endpoint: url + '?currentDocument.' + condition,
    body: {name, fields: row(pin).fields}, kind: 'write'});
  assert.deepEqual(f.calls, [read, read, write('exists=false', first), read, read,
    write('updateTime=' + encodeURIComponent(t1), next), read, read]);
});

test('immutable object references and generation-bound pins have distinct exact fields', () => {
  const {generation, ...reference} = first;
  assert.deepEqual(checkedReference(reference), reference);
  assert.notEqual(checkedReference(reference), reference);
  assert.deepEqual(checkedPin(first), first);
  assert.notEqual(checkedPin(first), first);
  assert.equal(checkedPin(first).generation, generation);
  assert.throws(() => checkedPin(reference), /native-pin-invalid/);
  assert.throws(() => checkedPin(first, {}), /native-pin-invalid/);
  assert.throws(() => checkedReference(first), /native-pin-invalid/);
  assert.throws(() => checkedReference(reference, {}), /native-pin-invalid/);
  assert.throws(() => checkedReference({...reference, sequence: '1'}), /native-pin-invalid/);
});

test('unknown options, extra fields, invalid types and noncanonical values never reach the transport', async () => {
  const f = firestore(), pins = createNativePins(f.send);
  assert.throws(() => createNativePins(), /native-pin-transport/);
  assert.throws(() => createNativePins(f.send, {name}), /native-pin-transport/);
  await assert.rejects(pins.get(name), /native-pin-invalid/);
  await assert.rejects(pins.publish(first), /native-pin-invalid/);
  await assert.rejects(pins.publish(first, null, url), /native-pin-invalid/);
  const bad = [null, [], {}, Object.assign(Object.create({extra: true}), first),
    {...first, secret: 'PRIVATE'}, {...first, [Symbol()]: 'extra'},
    Object.defineProperty({...first}, 'runId', {enumerable: false}),
    {...first, get generation() { throw Error('PRIVATE'); }}];
  for (const [key, values] of Object.entries({
    runId: ['A'.repeat(32), 'a'.repeat(31), [first.runId]],
    checksum: ['c'.repeat(63), 'F'.repeat(64), [first.checksum]],
    sequence: [0, -1, 1.5, '1', NaN, 2 ** 53],
    generation: ['0', '01', '1e2', '9223372036854775808', 1, ['1']],
  })) for (const value of values) bad.push({...first, [key]: value});
  for (const pin of bad) {
    await assert.rejects(pins.publish(pin, null), /native-pin-invalid/);
    await assert.rejects(pins.publish(next, {pin, version: t1}), /native-pin-invalid/);
  }
  for (const expected of [undefined, false, {}, {...previous, other: true}, {pin: first}]) {
    await assert.rejects(pins.publish(next, expected), /native-pin-invalid/);
  }
  assert.equal(f.calls.length, 0);
});

test('an absent document is distinct from other 404s, provider errors or lost access', async () => {
  for (const response of [null, {}, {status: 404, body: {}}, {...missing, status: 403}, {...missing, error: 'PRIVATE'},
    ...[{status: 'PERMISSION_DENIED'}, {code: '404'}, {message: 'Database (default) not found.'},
      {message: name + '-other'}, {other: true}].map(change =>
      ({status: 404, body: {error: {...missing.body.error, ...change}}}))]) {
    const calls = [];
    const pins = createNativePins(async method => { calls.push(method); return response; });
    await assert.rejects(pins.get(), /native-pin-read-unproven/);
    await assert.rejects(pins.publish(first, null), /native-pin-read-unproven/);
    assert.deepEqual(calls, ['GET', 'GET']);
  }
  await assert.rejects(createNativePins(() => { throw Error('PRIVATE'); }).get(),
    error => error.message === 'native-pin-read-unproven');
});

test('Firestore document, value types, names, complete timestamps and fields are checked strictly', async () => {
  const doc = row(first, t1);
  const badFields = [{...doc.fields, extra: {stringValue: 'PRIVATE'}}, {...doc.fields, runId: null},
    {...doc.fields, runId: {stringValue: first.runId, nullValue: null}},
    {...doc.fields, checksum: {stringValue: first.checksum.toUpperCase()}},
    {...doc.fields, generation: {integerValue: '1'}}, {...doc.fields, generation: {stringValue: '0'}},
    ...[1, '01', '1.0', '1e0', '2', '9007199254740993'].map(integerValue => ({...doc.fields, sequence: {integerValue}}))];
  for (const change of [{name: name.replace('dev-46c81', 'production-a1b34')}, {name: name + '/other'},
    {error: null}, {other: true}, {fields: {}}, {updateTime: t2}, {createTime: t2}, {createTime: undefined},
    ...badFields.map(fields => ({fields}))]) {
    const pins = createNativePins(() => ok({...doc, ...change}));
    await assert.rejects(pins.get(), /native-pin-read-unproven/);
  }
});

test('CAS uses a real UTC microsecond-aligned timestamp without rounding', async () => {
  const base = '2026-12-22T13:14:15';
  for (const version of [null, [t1], t1 + '&other=1', base + 'Z ', base + '.12Z', base + '.123456789Z',
    base + '+00:00', '2026-02-29T00:00:00Z', '2026-12-22T24:00:00Z', '0000-01-01T00:00:00Z']) {
    const f = firestore({...row(first, version), createTime: version}), pins = createNativePins(f.send);
    await assert.rejects(pins.get(), /native-pin-read-unproven/);
    await assert.rejects(pins.publish(next, {pin: first, version}), /native-pin-invalid/);
    assert.equal(f.calls.length, 1);
  }
  for (const suffix of ['Z', '.123Z', '.123456Z', '.123456000Z']) {
    const version = base + suffix;
    const f = firestore({...row(first, version), createTime: version});
    assert.deepEqual(await createNativePins(f.send).get(), {pin: first, version});
  }
});

test('no replacing any run, skipping, replay, stale version or forged expected receipt', async () => {
  const f = firestore(row(first, t1)), pins = createNativePins(f.send);
  const other = 'd'.repeat(32);
  for (const [pin, expected] of [[first, null], [next, null], [first, previous], [{...next, sequence: 3}, previous],
    [{...next, checksum: first.checksum}, previous], [{...next, runId: other}, previous],
    [{...next, runId: other}, {pin: {...first, runId: other}, version: t1}],
    [next, {...previous, version: t2}], [next, {pin: {...first, generation: '1'}, version: t1}],
    [{...next, sequence: 3}, {pin: {...first, sequence: 2}, version: t1}]]) {
    await assert.rejects(pins.publish(pin, expected), /native-pin-conflict/);
  }
  f.current = null;
  await assert.rejects(pins.publish(next, previous), /native-pin-conflict/);
  assert.equal(f.writes, 0);
});

test('independent readers racing on identical create and update each have exactly one winner', async () => {
  const f = firestore(), a = createNativePins(f.send), b = createNativePins(f.send);
  for (const [pin, expected] of [[first, null], [next, previous]]) {
    const results = await Promise.allSettled([a.publish(pin, expected), b.publish(pin, expected)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(results.find(r => r.status === 'rejected').reason.message, 'native-pin-conflict');
    assert.deepEqual((await b.get()).pin, pin);
  }
  assert.equal(f.writes, 4);
});

test('same adapter refuses concurrent publishes and takes snapshots before asynchronous checks', async () => {
  const f = firestore(row(first, t1)), pins = createNativePins(f.send);
  const pin = {...next}, expected = structuredClone(previous);
  const pending = pins.publish(pin, expected);
  pin.runId = expected.pin.runId = 'd'.repeat(32);
  expected.version = t2;
  await assert.rejects(pins.publish(next, previous), /native-pin-busy/);
  assert.deepEqual(await pending, {pin: next, version: t2});
  assert.equal(f.writes, 1);
});

test('a lost response is resolved by one fresh read of the exact committed pin without retry', async () => {
  for (const response of [null, {status: 503, body: {error: {status: 'UNAVAILABLE'}}}, {status: 408, body: {}}]) {
    const f = firestore(row(first, t1));
    const pins = createNativePins(async (...args) => {
      const actual = await f.send(...args);
      if (args[0] !== 'PATCH') return actual;
      if (!response) throw Error('PRIVATE');
      return response;
    });
    assert.deepEqual(await pins.publish(next, previous), {pin: next, version: t2});
    assert.deepEqual(f.calls.map(c => c.method), ['GET', 'PATCH', 'GET']);
  }
});

test('an explicit precondition failure or denial never transfers ownership of a matching receipt', async () => {
  for (const [status, code] of [[400, 'FAILED_PRECONDITION'], [409, 'ALREADY_EXISTS'], [412, 'ABORTED'],
    [403, 'PERMISSION_DENIED'], [503, 'ABORTED'], [null, 'FAILED_PRECONDITION']]) {
    const f = firestore();
    const pins = createNativePins(async (...args) => {
      const actual = await f.send(...args);
      if (args[0] === 'PATCH' && status === null) throw Object.assign(Error('PRIVATE'), {code});
      return args[0] === 'PATCH' ? {status, body: {error: {status: code}}} : actual;
    });
    await assert.rejects(pins.publish(first, null), /native-pin-conflict/);
    assert.deepEqual(await pins.get(), previous);
    assert.equal(f.writes, 1);
  }
});

test('unrecognized write status, envelope or nonadvancing updateTime cannot authorize a writer', async () => {
  const third = {...next, checksum: 'd'.repeat(64), sequence: 3};
  for (const change of [{status: 302}, {status: '200'}, {status: 601}, {other: true}, null]) {
    const f = firestore(row(next, t2));
    const pins = createNativePins(async (...args) => {
      const actual = await f.send(...args);
      if (args[0] !== 'PATCH' || !change) return actual;
      f.current.updateTime = '2026-12-22T13:14:15.123458Z';
      return {...ok(f.current), ...change};
    });
    await assert.rejects(pins.publish(third, {pin: next, version: t2}), /native-pin-write-unconfirmed/);
    assert.equal(f.writes, 1);
  }
});

test('lost writes, superseded receipts, recreated documents and unverifiable readback cannot authorize', async () => {
  for (const current of [null, row(first, t1), row({...next, checksum: 'f'.repeat(64)}, t2),
    {...row(next, t2), createTime: '2026-12-22T13:14:15Z'}, {error: 'PRIVATE'}]) {
    const f = firestore(row(first, t1));
    const pins = createNativePins(async (...args) => {
      const actual = await f.send(...args);
      if (args[0] !== 'PATCH') return actual;
      f.current = current;
      throw Error('PRIVATE');
    });
    await assert.rejects(pins.publish(next, previous), /native-pin-(write-unconfirmed|read-unproven)/);
    assert.deepEqual(f.calls.map(c => c.method), ['GET', 'PATCH', 'GET']);
  }
});

test('an inconsistent HTTP 200 acknowledgement or conflicting readback is rejected', async () => {
  for (const wrong of [row(first, t1), {...row(next, t2), error: 'PRIVATE'}, {...row(next, t2), name: 'other'},
    row(next, '2026-12-22T13:14:15.123458Z')]) {
    for (const mismatch of ['PATCH', 'GET']) {
      const f = firestore(row(first, t1));
      const pins = createNativePins(async (...args) => {
        const actual = await f.send(...args);
        return f.writes && args[0] === mismatch ? ok(wrong) : actual;
      });
      await assert.rejects(pins.publish(next, previous), /native-pin-(invalid|write-unconfirmed|read-unproven)/);
      assert.equal(f.writes, 1);
    }
  }
});
