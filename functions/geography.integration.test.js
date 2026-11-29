import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Firestore, Timestamp, GeoPoint } from 'firebase-admin/firestore';
import { createFeedRuntime } from './feed_runtime.js';
import { finishShoutGeography } from './shout_geography_update.js';
import { createGeographyRuntime } from './geography_runtime.js';
import { normalizeGeoapifyGeography, geographyCacheKey } from './geography_provider.js';
import { resolveLifecycleReportGroup } from './content_lifecycle_evidence.js';
import { moderationReportTarget } from './moderation_queue.js';
import { startModerationCaseDecisionOperation as start, stepModerationCaseDecisionOperation as stepDecision } from './moderation_case_decision.js';
import { operationTestKey } from './test_helpers.js';
import { currentLegalPolicy } from './legal_policy.js';
import { createGeographyBackfill } from '../tools/geography_backfill.mjs';
import { encodeGeohash } from './geohash.js';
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
  let outcome; for (let n = 0; n < 5; n++) { outcome = await stepDecision({ ...identity, data: { expectedUserId: f.admin, jobId: job.jobId } }, f.feed.database, f.clock, { indexWriter: f.feed.indexWriter }); if (outcome.status === 'complete') break; }
  assert.equal(outcome.status, 'complete'); assert.equal((await a.get()).get('status'), 'resolved'); assert.equal((await b.get()).get('status'), 'resolved');
});
test('same coordinates share one provider request, restart repeats no writes and records complete transaction costs', { skip: !enabled }, async t => {
  const f = await fixture(t), a = await f.add(), b = await f.add();
  f.reset(); const qa = await f.runtime.enqueue(await a.get()), first = await f.runtime.step(qa.jobId), cold = { ...f.meter };
  f.reset(); const qb = await f.runtime.enqueue(await b.get()), second = await f.makeRuntime().step(qb.jobId), warm = { ...f.meter };
  assert.equal(first.providerCalls, 1); assert.equal(second.providerCalls, 0); assert.equal(second.cacheHit, true); assert.equal(f.calls(), 1); assert(warm.writes < cold.writes);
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
