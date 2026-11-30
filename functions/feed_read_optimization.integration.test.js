import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Firestore } from 'firebase-admin/firestore';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { capacityFixture } from './capacity_current_lab.js';
import { getFeedDeltaOperation, getCompatibleFeedPageOperation } from './feed_delta.js';
import { feedCursorCodec } from './feed_cursor.js';
import { feedRuntimeBlockCache, feedRuntimeConfiguration } from './feed_runtime.js';
import { unpackFeedReply, packedFeedFormat } from './feed_wire.js';
import { localCapacityHttp } from '../tools/capacity_http.mjs';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
const report = { version: 1, kind: 'local-feed-read-optimization-not-cloud-capacity',
  sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree', readCases: [], httpCases: [], movementCases: [],
  fixtures: { readSources: [50, 200, 2000], readAuthors: 50, generations: 3, httpSources: 200, httpAuthors: 50,
    movementPreviouslyLoadedPages: 2, movementRetainedCards: 100, movementMissingBodies: 50 },
  scope: 'Actual Standard emulator SDK operations. Loopback HTTP/1.1 with identity, gzip6 or Brotli4 responses; plain JSON request bodies. Includes HTTP headers, excludes TLS/platform Auth/AppCheck/Rules and other app traffic. Not a cloud latency, compression or billing claim.' };
after(async () => {
  if (raw) await raw.terminate();
  if (enabled && process.env.FEED_OPTIMIZATION_REPORT) {
    mkdirSync(dirname(process.env.FEED_OPTIMIZATION_REPORT), { recursive: true });
    writeFileSync(process.env.FEED_OPTIMIZATION_REPORT, JSON.stringify(report, null, 2) + '\n');
  }
});
const expired = error => error.code === 'failed-precondition' && error.details?.reason === 'feed-session-expired';
function reader(f, { optimize = false, compact = false, database = f.meter.db, observeMetrics = () => {}, workNodes = 32 } = {}) {
  const host = { enabled: true, key: f.key, clock: f.clock, readOrdering: { maxBlockReads: 256 },
    newsEnabled: true, newsRuntimeEnabled: true, recenterEnabled: true, consolidateAuthorChecks: optimize,
    compactResponsesEnabled: true, observeMetrics, workNodes };
  const call = data => getFeedDeltaOperation(f.request(f.viewer, { format: 'delta-v1', ...data,
    ...(compact ? { wireFormat: packedFeedFormat } : {}) }), database, host);
  const page = async data => {
    let input = { cold: false, context: f.filters, ...data };
    for (let n = 0; n < 32; n++) {
      const result = unpackFeedReply(await call(input));
      if (result.state !== 'preparing') return result;
      input = { cursor: result.next, cold: input.cold };
    }
    throw Error('optimization-preparing-budget');
  };
  return { call, page, host };
}
const cards = page => page.bodyPage.rows.map(({ id, bodyVersion, selectionVersion, frozenContentHash, read, distanceKm, state }) =>
  ({ id, bodyVersion, selectionVersion, frozenContentHash, read, distanceKm, state }));
const measure = async (f, into, details, run) => {
  f.meter.reset(); const value = await run();
  into.push({ ...details, ...f.meter.snapshot(), returnedBodies: value?.bodyPage?.bodies?.length ?? 0 }); return value;
};

test('optimization flags are off and hostile client input cannot enable a trusted finisher', async () => {
  assert.equal(feedRuntimeConfiguration.consolidateAuthorChecks, false);
  assert.equal(feedRuntimeConfiguration.compactResponsesEnabled, false);
  const db = new Proxy({}, { get() { throw Error('unexpected-database-access'); } });
  const request = { data: { wireFormat: 'unsupported' } };
  await assert.rejects(getFeedDeltaOperation(request, db), error => error.code === 'invalid-argument');
});

test('50/200/2000 sources keep cold/warm/page bodies and B3 order while removing repeated author reads', { skip: !enabled }, async t => {
  for (const sources of [50, 200, 2000]) await t.test(String(sources), async t => {
    const f = await capacityFixture(raw, t, { count: sources, authors: 50, actors: 50 });
    let reference;
    for (const optimize of [false, true]) {
      const r = reader(f, { optimize }); feedRuntimeBlockCache.clear();
      const cold = await measure(f, report.readCases, { sources, optimize, label: 'cold' }, () => r.page({ cold: true }));
      const warm = await measure(f, report.readCases, { sources, optimize, label: 'warm' }, () => r.page({ cold: false }));
      assert.equal(cold.bodyPage.bodies.length, 50); assert.equal(warm.bodyPage.bodies.length, 0);
      assert.deepEqual(cards(warm).map(row => [row.id, row.read]), cards(cold).map(row => [row.id, row.read]));
      if (reference) assert.deepEqual(cards(warm), reference); else reference = cards(warm);
      if (sources > 50) {
        const next = await measure(f, report.readCases, { sources, optimize, label: 'next' }, () => r.page({ context: undefined, cursor: cold.next, cold: true }));
        assert.equal(next.bodyPage.bodies.length, 50); assert(!next.bodyPage.rows.some(row => cold.bodyPage.rows.some(first => first.id === row.id)));
      }
      const refill = unpackFeedReply(await r.call({ mode: 'complete', token: warm.bodyPage.token, missing: [warm.bodyPage.rows[0].id] }));
      assert.equal(refill.bodyPage.bodies.length, 1);
    }
    for (const label of ['cold', 'warm', ...(sources > 50 ? ['next'] : [])]) {
      const before = report.readCases.find(row => row.sources === sources && !row.optimize && row.label === label);
      const after = report.readCases.find(row => row.sources === sources && row.optimize && row.label === label);
      assert.equal(before.readUnits - after.readUnits, 100); assert.equal(after.committedWrites, 0);
    }
    assert.equal((await raw.doc('feedIndexControl/current').get()).get('writeGenerationIds').length, 3);
  });
});

test('final transaction fences selected authors/caller/R5/generations; preparing keeps buffered-author checks', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 200, authors: 120, actors: 120 });
  const reference = await reader(f).page();
  const codec = feedCursorCodec({ key: createHmac('sha256', f.key).update('shoutout-b4-cursor-v1').digest() });
  const position = codec.decode(reference.next, { uid: f.viewer, project: raw.projectId, now: f.now }).position;
  // Today's ready cursor carries only a rank boundary. Preparing cursors below
  // are the separate path that actually carries buffered, off-page metadata.
  assert(position.after); assert.equal(position.pending, undefined); assert.equal(position.candidates, undefined);
  for (const kind of ['selected-author', 'caller', 'block', 'retention', 'generation', 'deadline']) await t.test(kind, async () => {
    let mutation = null, hit = false;
    const selectedAuthor = f.rows.find(row => row.id === reference.bodyPage.rows[0].id).authorId;
    const beforeControl = (await raw.doc('feedIndexControl/current').get()).data(), oldNow = f.now;
    const marker = raw.doc(`feedIndexGenerations/${f.generation}`), oldMarker = (await marker.get()).data();
    const paths = [];
    const database = new Proxy(f.meter.db, { get(db, key) {
      if (key === 'runTransaction') return async (...args) => { if (mutation) await mutation; return db.runTransaction(...args); };
      return typeof db[key] === 'function' ? db[key].bind(db) : db[key];
    } });
    const r = reader(f, { optimize: true, database, observeMetrics: value => {
      if (value.phase !== 'delta-selection' || hit) return; hit = true;
      if (kind === 'deadline') { f.now += 3600000; return; }
      if (kind === 'retention') {
        const path = `${marker.path}/cellRetention/${f.rows[0].geohash.slice(0, 4)}`; paths.push(path);
        const batch = raw.batch(); batch.update(marker, { erasureRevision: oldMarker.erasureRevision + 1 });
        batch.set(raw.doc(path), { v: 1, version: 1, phase: 'erasing', owner: 'e'.repeat(64) }); mutation = batch.commit(); return;
      }
      if (kind === 'generation') { mutation = raw.doc('feedIndexControl/current').update({ mode: 'paused', readGenerationId: null, cardReadGenerationId: null }); return; }
      const uid = kind === 'caller' ? f.viewer : selectedAuthor;
      const path = kind === 'block' ? `users/${f.viewer}/blocked/${selectedAuthor}` : `accountDeletionRequests/${uid}`;
      paths.push(path); mutation = raw.doc(path).set({ accountStatus: 'pending' });
    } });
    try { await assert.rejects(r.page(), kind === 'caller' ? error => error.code === 'failed-precondition' : expired); assert(hit); }
    finally { if (mutation) await mutation; f.now = oldNow; await marker.set(oldMarker); await raw.doc('feedIndexControl/current').set(beforeControl);
      for (const path of paths) await raw.doc(path).delete(); }
  });
  // A tiny work envelope returns preparing, with its original author gate.
  const r = reader(f, { optimize: true, workNodes: 1 });
  let preparing, buffered, input = { context: { ...f.filters, order: 'popular' }, cold: false };
  for (let n = 0; n < 32; n++) {
    preparing = unpackFeedReply(await r.call(input));
    assert.equal(preparing.state, 'preparing');
    const position = codec.decode(preparing.next, { uid: f.viewer, project: raw.projectId, now: f.now }).position;
    buffered = [...position.pending ?? [], ...position.candidates ?? []][0];
    if (buffered) break;
    input = { cursor: preparing.next, cold: false };
  }
  assert(buffered, 'Must actually exercise a preparing cursor containing metadata');
  const author = f.rows.find(row => row.id === buffered.id).authorId;
  await f.put([[`accountDeletionRequests/${author}`, { accountStatus: 'pending' }]]);
  await assert.rejects(r.call({ cursor: preparing.next, cold: false }), expired);
});

test('packed/legacy clients, f1/f2 proofs, pause and opaque cursor continuations remain compatible', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 55 }), old = reader(f), modern = reader(f, { compact: true, optimize: true });
  const first = await old.page({ cold: true });
  const shared = [];
  await measure(f, shared, { optimize: false }, () => old.page());
  await measure(f, shared, { optimize: true }, () => modern.page());
  assert.equal(shared[0].readUnits - shared[1].readUnits, 2, 'One shared author saves two document reads, not100');
  const packed = await modern.page({ cold: false }); assert.deepEqual(cards(first).map(r => r.id), cards(packed).map(r => r.id));
  assert(first.bodyPage.token.startsWith('f1.')); assert(packed.bodyPage.token.startsWith('f2.'));
  for (const token of [first.bodyPage.token, packed.bodyPage.token]) {
    for (const compactResponsesEnabled of [false, true]) {
      const reply = await getFeedDeltaOperation(f.request(f.viewer, { format: 'delta-v1', wireFormat: packedFeedFormat,
        mode: 'complete', token, missing: [first.bodyPage.rows[0].id] }), f.meter.db, { ...modern.host, compactResponsesEnabled });
      assert.equal(reply.wireFormat, compactResponsesEnabled ? packedFeedFormat : undefined);
      assert.equal(unpackFeedReply(reply).bodyPage.bodies.length, 1);
    }
  }
  const next = await modern.page({ context: undefined, cursor: first.next, cold: true });
  assert.equal(next.bodyPage.rows.length, 5);
  const legacyRequest = f.request(f.viewer, { context: { ...f.filters, readPolicy: undefined } });
  const legacy = await getCompatibleFeedPageOperation(legacyRequest, f.meter.db, modern.host);
  assert.equal(legacy.version, 1); assert.equal(legacy.items.length, 50); assert.equal(legacy.wireFormat, undefined);
  const path = `accountDeletionRequests/${f.rows[0].authorId}`; await f.put([[path, {}]]);
  await assert.rejects(modern.call({ mode: 'complete', token: packed.bodyPage.token, missing: [] }), expired);
});

test('actual loopback HTTP transfer including compression and ALL retained-page movement follow-ups', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 200, authors: 50, actors: 50 });
  let optimized = false;
  const http = await localCapacityHttp(data => getFeedDeltaOperation(f.request(f.viewer, data), f.meter.db, {
    ...reader(f).host, consolidateAuthorChecks: optimized, compactResponsesEnabled: optimized }));
  t.after(() => http.close());
  for (const optimize of [false, true]) {
    optimized = optimize;
    for (const encoding of ['identity', 'gzip', 'br']) {
      const request = data => ({ format: 'delta-v1', expectedUserId: f.viewer, ...data, ...(optimize ? { wireFormat: packedFeedFormat } : {}) });
      const call = async (label, data, into = report.httpCases) => {
        f.meter.reset(); const value = await http.call(request(data), encoding);
        into.push({ optimize, label, ...value.transfer, ...f.meter.snapshot(), returnedBodies: value.result.bodyPage?.bodies.length ?? 0 });
        return unpackFeedReply(value.result);
      };
      const first = await call('cold', { context: f.filters, cold: true });
      const second = await call('next', { cursor: first.next, cold: true });
      const warm = await call('warm', { context: f.filters, cold: false });
      const completed = await call('oneBody', { mode: 'complete', token: warm.bodyPage.token, missing: [warm.bodyPage.rows[0].id] });
      assert.equal(completed.bodyPage.bodies.length, 1);
      const moved = await call('recenter', { mode: 'recenter', token: first.bodyPage.movementToken,
        point: { latitude: f.point.latitude + .004, longitude: f.point.longitude }, cold: false }, report.movementCases);
      assert.equal(moved.state, 'ready');
      const cached = new Set([...first.bodyPage.rows, ...second.bodyPage.rows].map(row => row.id));
      const missing = moved.bodyPage.rows.filter(row => !cached.has(row.id)).map(row => row.id);
      assert(missing.length > 0, 'Movement must measure actual missing-body hydration');
      const refill = await call('movementRefill', { mode: 'complete', token: moved.bodyPage.token, missing }, report.movementCases);
      assert.equal(refill.bodyPage.bodies.length, missing.length);
      for (const [i, page] of [first, second].entries()) {
        const retained = await call(`retainedPage${i + 1}`, { mode: 'movement-state', token: page.bodyPage.token,
          movementToken: moved.bodyPage.movementToken, ids: page.bodyPage.rows.map(row => row.id) }, report.movementCases);
        assert.equal(retained.rows.length, 50);
      }
    }
  }
  assert.equal(report.httpCases.length, 24); assert.equal(report.movementCases.length, 24);
  for (const label of ['cold', 'warm', 'oneBody']) for (const encoding of ['identity', 'gzip', 'br']) {
    const cases = report.httpCases.filter(row => row.label === label && row.encoding === encoding);
    assert(cases[1].responseBodyBytes < cases[0].responseBodyBytes);
    assert(cases.every(row => row.responseHttpBytes > row.responseBodyBytes && row.requestHttpBytes > row.requestBodyBytes));
  }
});
