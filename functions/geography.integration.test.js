import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Firestore, Timestamp, GeoPoint } from 'firebase-admin/firestore';
import { createFeedRuntime } from './feed_runtime.js';
import { finishShoutGeography } from './shout_geography_update.js';
import { createGeographyRuntime } from './geography_runtime.js';
import { normalizeGeoapifyGeography, geographyCacheKey } from './geography_provider.js';
import { getLifecycleReportEvidenceOperation, resolveLifecycleReportGroup } from './content_lifecycle_evidence.js';
import { getModerationCasePageOperation } from './moderation_queue_reader.js';
import { moderationReportTarget } from './moderation_queue.js';
import { startModerationCaseDecisionOperation as start, stepModerationCaseDecisionOperation as stepDecision } from './moderation_case_decision.js';
import { operationTestKey } from './test_helpers.js';
import { currentLegalPolicy } from './legal_policy.js';
import { createGeographyBackfill } from '../tools/geography_backfill.mjs';
import { encodeGeohash } from './geohash.js';
import { runScheduledRetention } from './receipt_cleanup_handler.js';
import { collectGeographyInventory } from '../tools/geography_dev_inventory.mjs';
import { geographyQueueRuntime } from '../tools/geography_dev.mjs';
import { geographyTransitionHash, geographyTransitionParents, installGeographyTransition, planGeographyCatalogue, registerGeographyCatalogue,
  queueGeographyPage, changeGeographyMode, auditGeographyPage, finishGeographyTransition } from '../tools/geography_transition_core.mjs';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const sha = v => createHash('sha256').update(v).digest('hex');
const auth = { async getUser() { throw Object.assign(Error('absent'), { code: 'auth/user-not-found' }); } };
function measuredDatabase(raw, meter) {
  return new Proxy(raw, { get(target, key) {
    if (key !== 'runTransaction') return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
    return fn => target.runTransaction(async tx => {
      meter.transactions++;
      const measured = new Proxy(tx, { get(t, k) {
        if (['get', 'getAll'].includes(k)) return async (...args) => {
          const r = await t[k](...args); meter.readCalls++;
          meter.readDocuments += Array.isArray(r) ? r.length : r.docs ? Math.max(1, r.docs.length) : 1; return r;
        };
        if (['create', 'set', 'update', 'delete'].includes(k)) return (...args) => { meter.writes++; t[k](...args); return measured; };
        return typeof t[k] === 'function' ? t[k].bind(t) : t[k];
      } }); return fn(measured);
    });
  } });
}
async function fixture(t, { compatibility = true, quotaLimit = 9500, resolve = null } = {}) {
  const raw = new Firestore({ projectId: 'shoutout-rules-test' }), nonce = randomUUID(), author = 'author-' + nonce, admin = 'admin-' + nonce;
  let now = new Date(); const clock = () => new Date(now), meter = {}, reset = () => Object.assign(meter, { transactions: 0, readCalls: 0, readDocuments: 0, writes: 0 }); reset();
  const db = measuredDatabase(raw, meter), generation = raw.doc('feedIndexGenerations/geo-' + nonce), roots = [];
  await raw.doc('feedIndexControl/current').set({ schemaVersion: 2, revision: 1, mode: 'active', readGenerationId: generation.id,
    writeGenerationIds: [generation.id], cardWriteGenerationIds: [generation.id], cardReadGenerationId: generation.id });
  await generation.set({ schemaVersion: 1, v: 2, cardProjection: 1, readIdentity: 1, accountRetention: true, erasureRevision: 0, prunedThrough: -1, cardReady: true });
  await raw.doc('contentLifecycleControl/current').set({ schemaVersion: 1, mode: 'active', revision: 1 });
  await raw.doc('moderationQueueControl/current').set({ schemaVersion: 1, mode: 'active', revision: 1, incarnation: sha(nonce) });
  await raw.doc('geographyControl/current').set({ schemaVersion: 1, mode: 'active', revision: 1, resolverVersion: 'geoapify-v1' });
  await raw.doc('users/' + admin).set({ nickname: 'Synthetic admin' });
  await raw.doc('accountRoles/' + admin).set({ level: 5 });
  await raw.doc(`users/${admin}/legal/${currentLegalPolicy().acceptanceDocument}`).set({ acceptedAt: Timestamp.fromDate(now) });
  const feed = createFeedRuntime(db, auth, { clock, cardStateEnabled: true, newsRuntimeEnabled: false, contentLifecycleEnabled: true,
    contentCaptureEnabled: true, contentMaintenanceEnabled: false, moderationQueueEnabled: true, geographyCompatibilityEnabled: compatibility });
  let calls = 0;
  const resolver = resolve ?? (async point => { calls++; return normalizeGeoapifyGeography({ results: [{ country_code: 'cz', state_code: 'CZ-42', city: 'Synthetic town' }] }, point); });
  const makeRuntime = (r = resolver) => createGeographyRuntime(feed.database, { enabled: true, resolve: r, clock, quotaLimit });
  const runtime = compatibility ? makeRuntime() : null;
  const add = async (n = roots.length) => {
    const ref = raw.doc('shouts/geo-' + nonce + '-' + n), location = new GeoPoint(50.53, 14.13);
    const source = { authorId: author, authorNickname: 'Synthetic author', title: 'Synthetic geography', text: 'Original body', categories: ['Dotaz'],
      location, geohash: encodeGeohash(location.latitude, location.longitude), status: 'active', createdAt: Timestamp.fromDate(now),
      expiresAt: Timestamp.fromMillis(now.getTime() + 86400000), likesCount: 0, dislikesCount: 0, savesCount: 0, commentsCount: 0 };
    await feed.database.runTransaction(async tx => { const p = await feed.indexWriter.prepare(tx, ref.id, null, source); p.apply(); tx.create(ref, source); });
    roots.push(ref); return ref;
  };
  const report = async (root, n) => {
    const reporterId = 'viewer-' + nonce + '-' + n, ref = raw.doc(`reports/${reporterId}_${root.id}`);
    const data = { reporterId, shoutId: root.id, reason: 'Synthetic geography report', status: 'open', createdAt: Timestamp.fromDate(now) };
    await feed.database.runTransaction(tx => tx.create(ref, data)); return ref;
  };
  t.after(async () => {
    for (const ref of roots) await raw.recursiveDelete(ref);
    await raw.recursiveDelete(generation);
    for (const collection of ['geographyJobs', 'geographyCache', 'geographyUsage', 'geographyBackfills', 'reports', 'commentReports', 'privateReplyReports', 'moderationCases',
      'moderationCaseDecisions', 'serverOperations', 'contentLifecycleArchive', 'contentLifecycleThreads']) {
      for (const doc of (await raw.collection(collection).get()).docs) await raw.recursiveDelete(doc.ref);
    }
    for (const path of ['geographyControl/current', 'feedIndexControl/current', 'contentLifecycleControl/current', 'moderationQueueControl/current',
      `users/${admin}`, `accountRoles/${admin}`, `publicProfiles/${author}`, `accountDeletionRequests/${author}`]) await raw.recursiveDelete(raw.doc(path));
    await raw.terminate();
  });
  return { raw, feed, runtime, makeRuntime, add, report, author, admin, meter, reset, clock, setNow: d => { now = new Date(d); }, calls: () => calls };
}
async function finishDecision(f, identity, job) {
  for (let n = 0; n < 5; n++) {
    const outcome = await stepDecision({ ...identity, data: { expectedUserId: f.admin, jobId: job.jobId } },
      f.feed.database, f.clock, { indexWriter: f.feed.indexWriter });
    if (outcome.status === 'complete') return;
    assert.equal(outcome.status, 'processing');
  }
  assert.fail('moderation decision did not finish');
}
test('geography-only archive revisions preserve old evidence and allow the full case decision without expanding region', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), a = await f.report(root, 1), before = await root.get(), old = await a.get();
  const q = await f.runtime.enqueue(before); assert.equal((await f.runtime.step(q.jobId)).status, 'complete');
  const b = await f.report(root, 2), reports = [await a.get(), await b.get()], source = await root.get();
  assert.equal((await a.get()).get('contentArchiveKey'), old.get('contentArchiveKey')); assert.equal((await a.get()).get('moderationGeography'), null);
  assert.notEqual(source.get('contentArchiveKey'), before.get('contentArchiveKey'));
  const selected = await f.feed.database.runTransaction(tx => resolveLifecycleReportGroup(tx, f.feed.database, { docs: reports }, {
    reportIds: reports.map(r => r.id).sort(), targetType: 'shout', targetId: root.id, shoutId: root.id, decision: 'resolve' }, source, Timestamp.fromDate(f.clock())));
  assert.equal(selected.geography, null);
  const caseId = moderationReportTarget(a.path, (await a.get()).data()).caseId, c = (await f.raw.doc('moderationCases/' + caseId).get()).data();
  assert.equal(c.pendingCount, 2); assert.equal(c.geography, null); assert(c.geographyIdentity);
  const identity = { auth: { uid: f.admin, token: { email_verified: true, email: 'fixture@example.test' } }, app: { appId: 'fixture' } };
  await f.raw.doc('accountRoles/' + f.admin).set({ level: 3, moderationScope: { countries: ['CZ'] } });
  await assert.rejects(start({ ...identity, data: { expectedUserId: f.admin, caseId, expectedIncarnation: c.incarnation,
    expectedRevision: c.revision, idempotencyKey: operationTestKey('geo-denied', f.clock()), decision: 'resolve', note: '' } }, f.feed.database, f.clock), e => e.code === 'permission-denied');
  await f.raw.doc('accountRoles/' + f.admin).set({ level: 5 });
  const job = await start({ ...identity, data: { expectedUserId: f.admin, caseId, expectedIncarnation: c.incarnation,
    expectedRevision: c.revision, idempotencyKey: operationTestKey('geo-decision', f.clock()), decision: 'resolve', note: '' } }, f.feed.database, f.clock);
  await finishDecision(f, identity, job);
  assert.equal((await a.get()).get('status'), 'resolved'); assert.equal((await b.get()).get('status'), 'resolved');
});
test('only explicit Czech ISO evidence enables the region filter, archive and decision', { skip: !enabled }, async t => {
  const f = await fixture(t);
  const identity = { auth: { uid: f.admin, token: { email_verified: true, email: 'fixture@example.test' } }, app: { appId: 'fixture' } };
  const scope = subdivision => f.raw.doc('accountRoles/' + f.admin).set({ level: 3, moderationScope: { subdivisions: [subdivision] } });
  const page = async (kind, value) => (await getModerationCasePageOperation({ ...identity, data: {
    expectedUserId: f.admin, category: 'all', order: 'newest', area: { kind, value },
  } }, f.feed.database, f.clock)).items;
  const read = ref => getLifecycleReportEvidenceOperation({ ...identity, data: {
    expectedUserId: f.admin, reportId: ref.id, targetType: 'shout',
  } }, f.feed.database, f.clock);
  const decide = item => start({ ...identity, data: { expectedUserId: f.admin, caseId: item.caseId, expectedIncarnation: item.incarnation,
    expectedRevision: item.revision, idempotencyKey: operationTestKey('region', f.clock()), decision: 'resolve', note: '' } }, f.feed.database, f.clock);
  const denied = e => e.code === 'permission-denied';
  const provider = { country_code: 'cz', state: 'Ústecký kraj', state_code: 'UL' };
  const enrich = async extra => {
    const ref = await f.add();
    const runtime = f.makeRuntime(point => normalizeGeoapifyGeography({ results: [{ ...provider, ...extra }] }, point));
    const queued = await runtime.enqueue(await ref.get());
    const result = await runtime.step(queued.jobId);
    assert.equal(result.status, 'complete');
    return { ref, result };
  };
  const country = await enrich({});
  const old = await f.report(country.ref, 1);
  const before = await old.get();
  assert.deepEqual(before.get('moderationGeography'), { schemaVersion: 1, countryCode: 'CZ' });
  const warm = await enrich({ iso3166_2: 'CZ-42' });
  assert.equal(warm.result.providerCalls, 0);
  assert.equal((await warm.ref.get()).get('geography.subdivisionCode'), null);
  await scope('CZ-42');
  const countryItems = await page('country', 'CZ');
  assert.equal(countryItems.length, 1);
  assert.deepEqual(await page('subdivision', 'CZ-42'), []);
  await assert.rejects(read(old), denied);
  await assert.rejects(decide(countryItems[0]), denied);

  // Only a new lookup may supply a previously unknown code.
  f.setNow(new Date(f.clock().getTime() + 86400001));
  const fresh = await enrich({ iso3166_2: 'CZ-42' });
  assert.equal(fresh.result.providerCalls, 1);
  const report = await f.report(fresh.ref, 2);
  const region = { schemaVersion: 1, countryCode: 'CZ', subdivisionCode: 'CZ-42' };
  assert.deepEqual((await report.get()).get('moderationGeography'), region);
  assert((await old.get()).updateTime.isEqual(before.updateTime));
  await scope('CZ-41');
  assert.deepEqual(await page('subdivision', 'CZ-41'), []);
  // Queue metadata is global. Reading the body and deciding have separate checks.
  const items = await page('subdivision', 'CZ-42');
  assert.equal(items.length, 1);
  assert.equal(items[0].shoutId, fresh.ref.id);
  assert.deepEqual(items[0].geography, region);
  await assert.rejects(read(report), denied);
  await assert.rejects(decide(items[0]), denied);
  await scope('CZ-42');
  assert.equal((await read(report)).targetData.text, 'Original body');
  const job = await decide(items[0]);
  await finishDecision(f, identity, job);
  assert.equal((await report.get()).get('status'), 'resolved');
  assert.equal((await old.get()).get('status'), 'open');
});
test('a legacy cached Czech district cannot become a region on a new Shout', { skip: !enabled }, async t => {
  const f = await fixture(t), ref = await f.add(), source = await ref.get(), point = source.get('location');
  const cache = f.raw.doc('geographyCache/' + geographyCacheKey(point));
  const result = normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, point);
  await cache.create({ schemaVersion: 1, status: 'ready',
    result: { ...result, subdivisionCode: 'CZ-423', resolvedAt: Timestamp.fromDate(f.clock()) },
    expiresAt: Timestamp.fromMillis(f.clock().getTime() + 60000) });
  const before = await cache.get();
  const queued = await f.runtime.enqueue(source);
  const applied = await f.runtime.step(queued.jobId);
  assert.equal(applied.status, 'complete');
  assert.equal(applied.cacheHit, true);
  assert.equal(f.calls(), 0);
  assert((await cache.get()).updateTime.isEqual(before.updateTime));
  assert.equal((await ref.get()).get('geography.subdivisionCode'), null);
  const report = await f.report(ref, 1);
  assert.deepEqual((await report.get()).get('moderationGeography'), { schemaVersion: 1, countryCode: 'CZ' });
});
test('same coordinates share one provider request, restart repeats no writes and records complete transaction costs', { skip: !enabled }, async t => {
  const f = await fixture(t), a = await f.add(), b = await f.add();
  f.reset(); const qa = await f.runtime.enqueue(await a.get()), first = await f.runtime.step(qa.jobId), cold = { ...f.meter };
  f.reset(); const qb = await f.runtime.enqueue(await b.get()), second = await f.makeRuntime().step(qb.jobId), warm = { ...f.meter };
  assert.equal(first.providerCalls, 1); assert.equal(second.providerCalls, 0); assert.equal(second.cacheHit, true); assert.equal(f.calls(), 1); assert(warm.writes < cold.writes);
  assert.equal((await b.get()).get('geography.subdivisionCode'), 'CZ-42');
  f.reset(); assert.equal((await f.makeRuntime().step(qa.jobId)).status, 'complete'); assert.equal(f.meter.writes, 0);
  mkdirSync(new URL('../build/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../build/geography-local-measurements.json', import.meta.url), JSON.stringify({ scope: 'SDK transaction attempts in enqueue/step, excludes inspection/index-entry billing', cold, warm, providerCalls: 1 }, null, 2));
});
test('concurrent cache misses single-flight and a lost lease cannot publish a stale result', { skip: !enabled }, async t => {
  let release, started; const gate = new Promise(r => { started = r; }), waiting = new Promise(r => { release = r; });
  const f = await fixture(t), a = await f.add(), b = await f.add();
  const delayed = f.makeRuntime(async point => { started(); await waiting; return normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, point); });
  const qa = await delayed.enqueue(await a.get()), qb = await f.runtime.enqueue(await b.get()), pending = delayed.step(qa.jobId); await gate;
  assert.equal((await f.runtime.step(qb.jobId)).status, 'busy');
  f.setNow(new Date(f.clock().getTime() + 120001)); assert.equal((await f.runtime.step(qb.jobId)).status, 'complete');
  release(); assert.equal((await pending).status, 'lease-lost'); assert.equal((await a.get()).get('geography'), undefined);
  assert.equal((await f.runtime.step(qa.jobId)).status, 'complete');
});
test('zero result, transport failure and cold restart remain recoverable without changing immutable bodies early', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), before = await root.get(), queued = await f.runtime.enqueue(before);
  const zero = f.makeRuntime(point => normalizeGeoapifyGeography({ results: [] }, point)); assert.equal((await zero.step(queued.jobId)).status, 'zeroResults');
  assert.equal((await root.get()).get('contentArchiveKey'), before.get('contentArchiveKey'));
  f.setNow(new Date(f.clock().getTime() + 60001));
  const broken = f.makeRuntime(async () => { throw Error('private credential must not persist'); }); assert.equal((await broken.step(queued.jobId)).status, 'retry');
  f.setNow(new Date(f.clock().getTime() + 60001)); assert.equal((await f.makeRuntime().step(queued.jobId)).status, 'complete');
  assert(!JSON.stringify((await f.raw.doc('geographyJobs/' + queued.jobId).get()).data()).includes('private credential'));
});
test('pause, quota, source deletion and expiry prevent provider work and preserve the source', { skip: !enabled }, async t => {
  const f = await fixture(t, { quotaLimit: 1 }), a = await f.add(), q = await f.runtime.enqueue(await a.get());
  await f.raw.doc('geographyControl/current').update({ mode: 'paused', revision: 2 }); assert.equal((await f.runtime.step(q.jobId)).status, 'paused'); assert.equal(f.calls(), 0);
  await f.raw.doc('geographyControl/current').update({ mode: 'active', revision: 3 }); assert.equal((await f.runtime.step(q.jobId)).status, 'complete');
  const b = await f.add(), qb = await f.runtime.enqueue(await b.get()); await f.raw.doc('geographyCache/' + geographyCacheKey((await b.get()).get('location'))).delete();
  assert.equal((await f.runtime.step(qb.jobId)).status, 'quota'); assert.equal(f.calls(), 1);
  const pendingRoot = await f.add(), qp = await f.runtime.enqueue(await pendingRoot.get());
  await f.raw.doc('accountDeletionRequests/' + f.author).set({ userId: f.author, status: 'pending' });
  assert.equal((await f.runtime.step(qp.jobId)).status, 'unavailable'); assert.equal((await b.get()).get('geography'), undefined);
  await f.raw.doc('accountDeletionRequests/' + f.author).delete(); const c = await f.add(), qc = await f.runtime.enqueue(await c.get());
  f.setNow(new Date(f.clock().getTime() + 86400001)); assert.equal((await f.runtime.step(qc.jobId)).status, 'expired');
  const clean = await f.runtime.cleanup({ limit: 50 }); assert(clean.deleted >= 2); assert(clean.examined <= 50);
});
test('a geographic comparison cannot authorize changed text or a replaced source incarnation', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), report = await f.report(root, 1), original = await root.get();
  assert.equal(await finishShoutGeography(f.feed.database, original, normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, original.get('location')), { clock: f.clock }), true);
  await f.feed.database.runTransaction(async tx => { const snap = await tx.get(root), before = snap.data(), after = { ...before, text: 'Changed text' };
    const plan = await f.feed.indexWriter.prepare(tx, root.id, before, after); plan.apply(); tx.update(root, { text: after.text }); });
  const r = await report.get(), input = { targetType: 'shout', targetId: root.id, shoutId: root.id, reportIds: [r.id], decision: 'resolve' };
  await assert.rejects(f.feed.database.runTransaction(async tx => resolveLifecycleReportGroup(tx, f.feed.database, { docs: [r] }, input, await tx.get(root), Timestamp.fromDate(f.clock()))), /live report target changed/);
  await root.delete(); await root.create(original.data());
  await assert.rejects(f.feed.database.runTransaction(async tx => resolveLifecycleReportGroup(tx, f.feed.database, { docs: [r] }, input, await tx.get(root), Timestamp.fromDate(f.clock()))), /live report target changed/);
});
test('backfill pages are bounded, pinned and resume after a lost checkpoint reply with warm-cache reuse', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.add(); await f.add(); await f.add();
  const sourceCommit = 'a'.repeat(40), operator = createGeographyBackfill(f.feed.database, f.runtime, { sourceCommit, clock: f.clock });
  const plan = await operator.planPage({ limit: 2 }); assert.equal(plan.sources.length, 2); assert.equal(plan.final, false);
  await assert.rejects(operator.step(plan, { approvedDigest: 'b'.repeat(64) }), /plan/);
  const first = await operator.step(plan, { approvedDigest: plan.digest, maxSteps: 1 }); assert.equal(first.next, 1); assert.equal(first.pageComplete, false);
  const resumed = await createGeographyBackfill(f.feed.database, f.makeRuntime(), { sourceCommit, clock: f.clock }).step(plan, { approvedDigest: plan.digest });
  assert.equal(resumed.pageComplete, true); assert.equal(f.calls(), 1);
  const last = await operator.planPage({ after: plan.nextAfter, limit: 2 }); assert.equal(last.sources.length, 1);
  assert.equal((await operator.step(last, { approvedDigest: last.digest })).scanComplete, true);
  assert.equal((await operator.step(plan, { approvedDigest: plan.digest })).pageComplete, true); assert.equal(f.calls(), 1);
});
test('inactive runtime has zero database or provider access and forbids activation without archive compatibility', { skip: !enabled }, async t => {
  const untouched = new Proxy({}, { get() { throw Error('access'); } });
  assert.equal((await createGeographyRuntime(untouched).run()).status, 'off');
  const f = await fixture(t, { compatibility: false }); assert.throws(() => createGeographyRuntime(f.feed.database, { enabled: true, resolve() {} }), /runtime-options/);
});


test('unactivated compatibility keeps the current archive/case checks strict', { skip: !enabled }, async t => {
  const f = await fixture(t, { compatibility: false }), root = await f.add(), report = await f.report(root, 1), original = await root.get();
  await finishShoutGeography(f.feed.database, original, normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, original.get('location')), { clock: f.clock });
  await assert.rejects(f.report(root, 2), /evidence-conflict/);
  const r = await report.get();
  await assert.rejects(f.feed.database.runTransaction(async tx => resolveLifecycleReportGroup(tx, f.feed.database, { docs: [r] }, {
    targetType: 'shout', targetId: root.id, shoutId: root.id, reportIds: [r.id], decision: 'resolve' }, await tx.get(root), Timestamp.fromDate(f.clock()))), /live report target changed/);
});


test('comment and private evidence keep their exact bodies across parent geography, including a mixed comment group', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), comments = root.collection('comments').doc('leaf'), privateReply = root.collection('privateReplies').doc('leaf');
  const viewer = 'reader-' + root.id;
  await f.feed.database.runTransaction(tx => {
    tx.create(comments, { authorId: f.author, text: 'Unchanged comment', createdAt: Timestamp.fromDate(f.clock()), likesCount: 0, dislikesCount: 0 });
    tx.create(privateReply, { authorId: f.author, recipientId: viewer, participants: [f.author, viewer], text: 'Unchanged private body', createdAt: Timestamp.fromDate(f.clock()) });
  });
  const makeReport = async (type, who) => {
    const ref = f.raw.doc(`${type === 'comment' ? 'commentReports' : 'privateReplyReports'}/${who}_${root.id}_leaf`);
    await f.feed.database.runTransaction(tx => tx.create(ref, { reporterId: who, shoutId: root.id, status: 'open', reason: 'Synthetic leaf geography',
      createdAt: Timestamp.fromDate(f.clock()), ...(type === 'comment' ? { commentId: 'leaf' } : { privateReplyId: 'leaf' }) })); return ref;
  };
  const first = await makeReport('comment', viewer), priv = await makeReport('privateReply', viewer);
  const q = await f.runtime.enqueue(await root.get()); assert.equal((await f.runtime.step(q.jobId)).status, 'complete');
  const second = await makeReport('comment', 'other-' + root.id);
  for (const [type, refs, source] of [['comment', [first, second], comments], ['privateReply', [priv], privateReply]]) {
    const reports = await Promise.all(refs.map(r => r.get()));
    const value = await f.feed.database.runTransaction(async tx => resolveLifecycleReportGroup(tx, f.feed.database, { docs: reports }, {
      targetType: type, targetId: 'leaf', shoutId: root.id, reportIds: reports.map(r => r.id).sort(), decision: 'resolve' }, await tx.get(source), Timestamp.fromDate(f.clock())));
    assert.equal(value.content.text, type === 'comment' ? 'Unchanged comment' : 'Unchanged private body');
  }
});
test('an already-started removal survives geography publication and its effect still applies once', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), report = await f.report(root, 1);
  const caseId = moderationReportTarget(report.path, (await report.get()).data()).caseId, c = (await f.raw.doc('moderationCases/' + caseId).get()).data();
  const identity = { auth: { uid: f.admin, token: { email_verified: true, email: 'fixture@example.test' } }, app: { appId: 'fixture' } };
  const job = await start({ ...identity, data: { expectedUserId: f.admin, caseId, expectedIncarnation: c.incarnation, expectedRevision: c.revision,
    idempotencyKey: operationTestKey('geo-running', f.clock()), decision: 'remove', note: '' } }, f.feed.database, f.clock);
  const q = await f.runtime.enqueue(await root.get()); assert.equal((await f.runtime.step(q.jobId)).status, 'complete');
  let done; for (let n = 0; n < 5; n++) { done = await stepDecision({ ...identity, data: { expectedUserId: f.admin, jobId: job.jobId } }, f.feed.database, f.clock, { indexWriter: f.feed.indexWriter }); if (done.status === 'complete') break; }
  assert.equal(done.status, 'complete'); assert.equal((await root.get()).get('status'), 'deleted');
  assert.equal((await stepDecision({ ...identity, data: { expectedUserId: f.admin, jobId: job.jobId } }, f.feed.database, f.clock)).status, 'complete');
});


test('a source body changed during provider I/O is never silently adopted from an older job', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), before = await root.get();
  let release, started; const gate = new Promise(r => { started = r; }), waiting = new Promise(r => { release = r; });
  const runtime = f.makeRuntime(async point => { started(); await waiting; return normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, point); });
  const q = await runtime.enqueue(before), active = runtime.step(q.jobId); await gate;
  await f.feed.database.runTransaction(async tx => { const snap = await tx.get(root), a = snap.data(), b = { ...a, text: 'New body during I/O' };
    const p = await f.feed.indexWriter.prepare(tx, root.id, a, b); p.apply(); tx.update(root, { text: b.text }); });
  release(); await assert.rejects(active, /source-changed/);
  assert.equal((await root.get()).get('geography'), undefined); assert.equal((await runtime.step(q.jobId)).status, 'unavailable');
});


test('distributed day/minute provider limits reserve atomically and defer rather than spend again', { skip: !enabled }, async t => {
  const f = await fixture(t), a = await f.add(), b = await f.add();
  const runtime = createGeographyRuntime(f.feed.database, { enabled: true, resolve: async point => normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, point),
    clock: f.clock, quotaLimit: 10, dailyLimit: 2, minuteLimit: 1 });
  const qa = await runtime.enqueue(await a.get()); assert.equal((await runtime.step(qa.jobId)).status, 'complete');
  await f.raw.doc('geographyCache/' + geographyCacheKey((await a.get()).get('location'))).delete();
  const qb = await runtime.enqueue(await b.get()); assert.equal((await runtime.step(qb.jobId)).status, 'quota');
  f.setNow(new Date(f.clock().getTime() + 60001)); assert.equal((await runtime.step(qb.jobId)).status, 'complete');
  const c = await f.add(), qc = await runtime.enqueue(await c.get());
  await f.raw.doc('geographyCache/' + geographyCacheKey((await c.get()).get('location'))).delete();
  assert.equal((await runtime.step(qc.jobId)).status, 'quota');
  const usage = await f.raw.collection('geographyUsage').get(); assert.equal(usage.docs[0].get('count'), 2);
  assert.equal((await f.raw.doc('geographyJobs/' + qc.jobId).get()).get('nextAttemptAt').toDate().getUTCHours(), 0);
});

test('minute maintenance shares one deadline across recovery and cleanup; a cold restart resumes without duplicate provider calls', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), second = await f.add(); let elapsed = 0;
  await f.runtime.enqueue(await root.get());
  await f.runtime.enqueue(await second.get());
  await f.raw.doc('geographyCache/expired').set({ expiresAt: Timestamp.fromMillis(f.clock().getTime() - 1) });
  let attempts = 0;
  const run = () => runScheduledRetention(f.raw, { geographyEnabled: true, logoEnabled: false, moderationQueueEnabled: false,
    monotonic: () => elapsed, runRetention: async () => ({ state: 'checked' }),
    runGeography: (_, options) => f.makeRuntime(async point => { attempts++; elapsed = 10000;
      return normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, point); }).maintenance({ workMillis: options.workMillis, workClock: options.monotonic }) });
  const first = await run(); assert.equal(first.geography.steps, 1); assert.equal(first.geography.providerCalls, 1);
  assert.equal(first.geography.examined, 1); assert.equal(first.geography.needsContinuation, true);
  assert(!(await f.raw.doc('geographyCache/expired').get()).exists);
  elapsed = 0; const resumed = await run(); assert.equal(resumed.geography.steps, 1); assert.equal(resumed.geography.deleted, 0);
  assert.equal(attempts, 1); assert.equal(resumed.geography.providerCalls, 0);
});

test('runner caps 32 jobs, continues past a malformed job without deleting it, and does not rescan terminal jobs', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), q = await f.runtime.enqueue(await root.get());
  const template = (await f.raw.doc('geographyJobs/' + q.jobId).get()).data(); await f.raw.doc('geographyJobs/' + q.jobId).delete();
  const batch = f.raw.batch();
  for (let n = 0; n < 33; n++) {
    const j = { ...template, sourcePath: 'shouts/expired-' + n, expiresAt: Timestamp.fromMillis(f.clock().getTime() - 1) };
    const key = sha(JSON.stringify([j.sourcePath, j.sourceCreateTime.seconds, j.sourceCreateTime.nanoseconds, j.cacheKey, j.sourceContentHash]));
    batch.create(f.raw.doc('geographyJobs/' + key), j);
  }
  await batch.commit();
  const first = await f.runtime.run(); assert.equal(first.steps, 32); assert.equal(first.providerCalls, 0); assert(first.needsContinuation);
  assert.equal((await f.raw.collection('geographyJobs').get()).size, 1);
  const bad = f.raw.doc('geographyJobs/' + '0'.repeat(64)); await bad.set({ nextAttemptAt: Timestamp.fromMillis(0) });
  const recovered = await f.makeRuntime().run(); assert.equal(recovered.steps, 2); assert.equal(recovered.failed, 1); assert(recovered.needsReview);
  assert((await bad.get()).exists); await bad.delete();
  const next = await f.runtime.enqueue(await root.get()); await root.delete();
  assert.equal((await f.runtime.run()).steps, 1);
  assert.equal((await f.raw.doc('geographyJobs/' + next.jobId).get()).get('nextAttemptAt'), undefined);
  assert.equal((await f.makeRuntime().run()).steps, 0);
});

test('cleanup keeps its 50-document ceiling and zero/backwards time never starts work', { skip: !enabled }, async t => {
  const f = await fixture(t), batch = f.raw.batch();
  for (let n = 0; n < 55; n++) batch.create(f.raw.doc('geographyCache/old-' + n), { expiresAt: Timestamp.fromMillis(0) });
  await batch.commit();
  const none = await f.runtime.maintenance({ workMillis: 0 }); assert.equal(none.status, 'deferred-budget');
  assert.equal(none.examined, 0); assert.equal((await f.raw.collection('geographyCache').get()).size, 55);
  let tick = 0; const partial = await f.runtime.cleanup({ workMillis: 5, workClock: () => tick++ });
  assert(partial.examined > 0 && partial.examined < 50); assert(partial.needsContinuation);
  const bounded = await f.makeRuntime().cleanup(); assert.equal(bounded.examined, 50); assert(bounded.needsContinuation);
  assert.equal((await f.makeRuntime().cleanup()).deleted, 55 - partial.deleted - 50);
  let clock = 2; await assert.rejects(f.runtime.maintenance({ workClock: () => clock-- }), /geography-runner-clock/);
});

test('idle/paused maintenance has bounded reads and no writes; failed publication still counts the attempted provider call', { skip: !enabled }, async t => {
  const f = await fixture(t), reads = { documents: 0, queries: 0 };
  const wrap = value => new Proxy(value, { get(target, key) {
    if (key === 'get') return async (...args) => { if (typeof target.path === 'string' && target.path.includes('/')) reads.documents++; else reads.queries++;
      return target.get(...args); };
    if (['doc', 'collection', 'where', 'orderBy', 'limit'].includes(key)) return (...args) => wrap(target[key](...args));
    return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
  } });
  const runtime = createGeographyRuntime(wrap(f.feed.database), { enabled: true, resolve: async () => assert.fail('idle provider'), clock: f.clock });
  f.reset(); const idle = await runtime.maintenance(); assert.equal(idle.steps, 0); assert.equal(idle.providerCalls, 0);
  assert.deepEqual(reads, { documents: 1, queries: 4 }); assert.equal(f.meter.writes, 0);
  await f.raw.doc('geographyControl/current').update({ mode: 'paused' }); reads.documents = reads.queries = 0;
  assert.equal((await runtime.maintenance()).status, 'paused'); assert.deepEqual(reads, { documents: 1, queries: 0 });
  await f.raw.doc('geographyControl/current').update({ mode: 'active' }); const root = await f.add(); await f.runtime.enqueue(await root.get());
  const changed = f.makeRuntime(async point => { await root.update({ contentHash: 'f'.repeat(64) });
    return normalizeGeoapifyGeography({ results: [{ country_code: 'cz' }] }, point); });
  const result = await changed.run(); assert.equal(result.providerCalls, 1); assert.equal(result.failed, 1); assert(result.needsReview);
  assert.equal((await root.get()).get('geography'), undefined);
  mkdirSync(new URL('../build/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../build/geography-maintenance-measurements.json', import.meta.url), JSON.stringify({ idle: { reads: 5, writes: 0 }, paused: { reads: 1, writes: 0 },
    scope: 'SDK document reads plus minimum one read per empty query; excludes index-entry billing, parent maintenance and cold instance startup' }, null, 2));
});

test('read-only DEV inventory excludes text, contacts, raw coordinates and malformed field payloads', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), before = await root.get(); f.reset();
  const plan = await collectGeographyInventory(f.raw, { sourceCommit: 'a'.repeat(40), clock: f.clock });
  assert.equal(plan.counts.needsGeography, 1); assert.equal(plan.counts.needsReview, 0);
  assert.equal(plan.cloudWrites, 0); assert.equal(plan.providerCalls, 0); assert.equal(f.meter.writes, 0);
  assert((await root.get()).updateTime.isEqual(before.updateTime));
  const continued = await collectGeographyInventory(f.raw, { sourceCommit: 'a'.repeat(40), after: root.id, clock: f.clock });
  assert.equal(continued.complete, true); assert.equal(continued.counts.scanned, 0); assert.equal(continued.after, root.id);
  const serialized = JSON.stringify(plan);
  for (const secret of ['Original body', 'Synthetic geography', f.author, 'latitude', 'longitude']) assert(!serialized.includes(secret));
  await root.update({ contentHash: 'not-a-hash-private-payload' });
  const invalid = await collectGeographyInventory(f.raw, { sourceCommit: 'a'.repeat(40), clock: f.clock });
  assert.equal(invalid.counts.needsReview, 1); assert(!JSON.stringify(invalid).includes('not-a-hash-private-payload'));
});

async function transition(f) {
  await f.raw.doc('geographyControl/current').delete();
  const body = { kind: 'geography-dev-transition', schemaVersion: 1, projectId: f.raw.projectId,
    sourceCommit: 'a'.repeat(40), compatibilityCommit: 'b'.repeat(40), inventoryDigest: 'c'.repeat(64), indexDigest: 'd'.repeat(64),
    parents: await geographyTransitionParents(f.raw) };
  const plan = { ...body, digest: geographyTransitionHash(body) };
  assert.equal((await installGeographyTransition(f.raw, plan)).mode, 'paused');
  const catalogue = await planGeographyCatalogue(f.raw, plan, { clock: f.clock });
  await registerGeographyCatalogue(f.raw, plan, catalogue); return { plan, catalogue };
}

test('protected migration queues during pause, captures publications after the catalogue, and audits the actual geographic proof', { skip: !enabled }, async t => {
  const f = await fixture(t), first = await f.add(), before = await first.get(), { plan, catalogue } = await transition(f);
  await assert.rejects(changeGeographyMode(f.raw, plan, catalogue, { from: 'paused', revision: 1, to: 'active' }), /not-queued/);
  const late = await f.add(), lateQueue = await f.runtime.enqueue(await late.get());
  assert.equal((await f.runtime.step(lateQueue.jobId)).status, 'paused'); assert.equal(f.calls(), 0);
  assert.equal((await first.get()).get('contentHash'), before.get('contentHash'));
  assert.equal((await queueGeographyPage(f.raw, plan, catalogue, f.runtime, { ordinal: 0, clock: f.clock })).queued, true);
  assert.equal((await installGeographyTransition(f.raw, plan)).installed, false);
  await changeGeographyMode(f.raw, plan, catalogue, { from: 'paused', revision: 1, to: 'active' });
  assert.equal((await f.makeRuntime().run()).steps, 2); assert.equal(f.calls(), 1);
  await assert.rejects(finishGeographyTransition(f.raw, plan, catalogue), /audit-incomplete/);
  assert.equal((await auditGeographyPage(f.raw, plan, catalogue, { ordinal: 0, clock: f.clock })).state, 'complete');
  assert.equal((await finishGeographyTransition(f.raw, plan, catalogue)).state, 'complete');
  assert.equal((await finishGeographyTransition(f.raw, plan, catalogue)).state, 'complete');
  const root = (await f.raw.doc(`geographyBackfills/${plan.digest}`).get()).data(); assert.equal(root.queuedPages, 1); assert.equal(root.auditedPages, 1);
  assert((await first.get()).get('expiresAt').isEqual(before.get('expiresAt')));
});

test('migration lost enqueue response resumes deterministically and a changed parent or source cannot create work', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), { plan, catalogue } = await transition(f);
  const lost = { enabled: true, async enqueue(...args) { await f.runtime.enqueue(...args); throw Error('lost response'); } };
  await assert.rejects(queueGeographyPage(f.raw, plan, catalogue, lost, { ordinal: 0, clock: f.clock }), /lost response/);
  assert.equal((await f.raw.collection('geographyJobs').get()).size, 1);
  assert.equal((await queueGeographyPage(f.raw, plan, catalogue, f.makeRuntime(), { ordinal: 0, clock: f.clock })).queued, true);
  assert.equal((await f.raw.collection('geographyJobs').get()).size, 1); assert.equal(f.calls(), 0);
  await f.raw.doc('feedIndexControl/current').update({ revision: 2 });
  await assert.rejects(queueGeographyPage(f.raw, plan, catalogue, f.runtime, { ordinal: 0 }), /parent-changed/);
  await f.raw.doc('feedIndexControl/current').update({ revision: 1 });
  await root.delete(); await root.set({ title: 'Different source' });
  await assert.rejects(queueGeographyPage(f.raw, plan, catalogue, f.runtime, { ordinal: 0 }), /source-recreated/);
});

test('migration recovers over the 32-step boundary and a cold audit resumes without double-counting pages', { skip: !enabled }, async t => {
  const f = await fixture(t);
  for (let n = 0; n < 33; n++) await f.add();
  const { plan, catalogue } = await transition(f), options = { ordinal: 0, clock: f.clock, monotonic: () => 0 };
  const first = await queueGeographyPage(f.raw, plan, catalogue, f.runtime, { ...options, maxSteps: 1 });
  assert.equal(first.attempted, 1); assert.equal(first.queued, false);
  const next = await queueGeographyPage(f.raw, plan, catalogue, f.makeRuntime(), options);
  assert.equal(next.attempted, 32); assert.equal(next.queued, true);
  await queueGeographyPage(f.raw, plan, catalogue, f.runtime, options);
  assert.equal((await f.raw.doc(`geographyBackfills/${plan.digest}`).get()).get('queuedPages'), 1);
  await changeGeographyMode(f.raw, plan, catalogue, { from: 'paused', revision: 1, to: 'active' });
  assert.equal((await f.runtime.run({ workClock: () => 0 })).steps, 32);
  assert.equal((await f.makeRuntime().run({ workClock: () => 0 })).steps, 1); assert.equal(f.calls(), 1);
  assert.equal((await auditGeographyPage(f.raw, plan, catalogue, { ...options, maxSteps: 1 })).state, 'processing');
  assert.equal((await auditGeographyPage(f.raw, plan, catalogue, options)).state, 'processing');
  assert.equal((await auditGeographyPage(f.raw, plan, catalogue, options)).state, 'complete');
  assert.equal((await finishGeographyTransition(f.raw, plan, catalogue)).state, 'complete');
});

test('migration enqueue pins the exact control source and revision inside its transaction', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.add(); const { plan, catalogue } = await transition(f);
  const changed = { enabled: true, async enqueue(snapshot, options) {
    await f.raw.doc('geographyControl/current').update({ revision: 2 }); return f.runtime.enqueue(snapshot, options);
  } };
  await assert.rejects(queueGeographyPage(f.raw, plan, catalogue, changed, { ordinal: 0, clock: f.clock }), /enqueue-control-changed/);
  assert.equal((await f.raw.collection('geographyJobs').get()).size, 0);
  assert.equal((await queueGeographyPage(f.raw, plan, catalogue, f.runtime, { ordinal: 0, clock: f.clock })).queued, true);
  await changeGeographyMode(f.raw, plan, catalogue, { from: 'paused', revision: 2, to: 'active' });
  assert.equal((await f.makeRuntime().run()).providerCalls, 1);
});

test('DEV queue admission adapter constructs with a forbidden Auth capability and only enqueues private work', { skip: !enabled }, async t => {
  const f = await fixture(t), root = await f.add(), before = await root.get();
  const { plan, catalogue } = await transition(f), runtime = geographyQueueRuntime(f.raw, { clock: f.clock });
  assert.equal(runtime.enabled, true);
  const result = await queueGeographyPage(f.raw, plan, catalogue, runtime, { ordinal: 0, clock: f.clock });
  assert.equal(result.queued, true); assert.equal(result.providerCalls, 0); assert.equal(f.calls(), 0);
  assert.equal((await f.raw.collection('geographyJobs').get()).size, 1);
  assert((await root.get()).updateTime.isEqual(before.updateTime));
});
