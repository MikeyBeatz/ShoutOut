import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { createFeedRuntime } from './feed_runtime.js';
import { createShoutOperation } from './create_shout.js';
import { deleteShoutOperation } from './delete_shout.js';
import { prepareAccountDeletionOperation } from './prepare_account_deletion.js';
import { removeReportedPublicContentOperation } from './remove_reported_public_content.js';
import { legalAcceptanceId } from './callable_security.js';
import { legalPolicy, preparedArchiveLegalVersion } from './legal_policy.js';
import { expireDueShouts } from './shout_expiration.js';
import { encodeGeohash } from './geohash.js';
import { operationTestKey } from './test_helpers.js';
import { businessPromoLimitConfiguration, businessPromoStatePath, isBusinessPromo, isBusinessPromoWriter,
  prepareBusinessPromoSlots } from './business_promo_limit.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const app = enabled ? initializeApp({ projectId: 'shoutout-rules-test' }, 'business-promo-limit') : null;
const db = app ? getFirestore(app) : null;
after(async () => { if (app) { await db.terminate(); await deleteApp(app); } });
const limit = error => error.code === 'resource-exhausted' && error.message === 'business-promo-active-limit';
const location = new GeoPoint(50.53, 14.13);
const runtimeOptions = { enabled: true, cardStateEnabled: false, newsRuntimeEnabled: false, contentLifecycleEnabled: false,
  contentCaptureEnabled: false, contentMaintenanceEnabled: false, enforceArchiveDisclosure: false, moderationQueueEnabled: false };

test('default disabled path adds no database access and an enabled raw create requires the genuine bound writer', async () => {
  assert.equal(businessPromoLimitConfiguration.enabled, false);
  const unusable = new Proxy({}, { get() { assert.fail('No database access'); } });
  assert.equal(createFeedRuntime(unusable, null, { enabled: false }).database, unusable);
  assert.throws(() => createFeedRuntime(unusable, null, { enabled: false, businessPromoEnabled: true }), /invalid-business-promo-enabled/);
  for (const indexWriter of [null, { prepare() {}, prepareBatch() {} }]) await assert.rejects(
    createShoutOperation({}, unusable, () => new Date(), { indexWriter, businessPromoEnabled: true }),
    error => error.code === 'failed-precondition' && error.message === 'business-promo-writer-required');
  assert.equal(isBusinessPromo({ businessHighlighted: true, businessSpotlight: true }), true);
  assert.equal(isBusinessPromo({ businessHighlighted: false, businessPromotion: 'highlighted' }), true);
  assert.equal(isBusinessPromo({ businessExtendedDuration: true }), false);
});

async function fixture(t) {
  const uid = randomUUID(), refs = [db.doc('feedIndexControl/current')], users = [uid], ids = new Set();
  const f = { uid, users, refs, ids, now: Date.now(), clock: () => new Date(f.now), advance: (ms = 1100) => { f.now += ms; } };
  await refs[0].set({ schemaVersion: 1, revision: 1, mode: 'off', readGenerationId: null, writeGenerationIds: [] });
  async function user(id, business = false) {
    if (!users.includes(id)) users.push(id);
    await db.doc(`users/${id}`).set({ nickname: 'Promo test', avatarId: 'fox', avatarBackgroundStart: 1,
      avatarBackgroundEnd: 2, avatarGradientDirection: 'horizontal' });
    await db.doc(`users/${id}/legal/${legalAcceptanceId}`).set({});
    if (business) {
      await db.doc(`accountRoles/${id}`).set({ role: 'business', level: 2 });
      await db.doc(`businessProfiles/${id}`).set({ status: 'active' });
      for (const idBranch of ['one', 'two']) await db.doc(`businessProfiles/${id}/locations/${idBranch}`).set({
        displayName: 'Promo branch', active: true, deleted: false, geocodingStatus: 'verified', location });
    }
  }
  await user(uid, true);
  f.runtime = (active = true) => createFeedRuntime(db, { getUser: async () => ({}) }, {
    ...runtimeOptions, clock: f.clock, businessPromoEnabled: active });
  f.rt = f.runtime();
  f.user = user;
  f.request = (data, id = uid) => ({ auth: { uid: id, token: { email_verified: true, email: 'promo@example.invalid' } },
    app: { appId: 'owned-emulator' }, data });
  f.publish = async (label, fields = {}, rt = f.rt) => {
    const data = { expectedUserId: uid, idempotencyKey: operationTestKey(label, f.clock()), title: 'Promo fixture', text: 'Synthetic emulator content',
      categories: ['Dotaz'], durationMinutes: 60, businessLocationId: 'one', ...fields };
    const id = createHash('sha256').update(uid + '\n' + data.idempotencyKey).digest('hex'); ids.add(id);
    const request = f.request(data), run = () => createShoutOperation(request, rt.database, f.clock, {
      indexWriter: rt.indexWriter, businessPromoEnabled: isBusinessPromoWriter(rt.indexWriter) });
    return { ...(await run()), request, run };
  };
  f.source = async (fields = {}, authorId = uid) => {
    const id = randomUUID(); ids.add(id);
    const data = { authorId, authorNickname: 'Legacy fixture', title: 'Old promo', text: 'Only emulator',
      location, geohash: encodeGeohash(location.latitude, location.longitude), categories: ['Dotaz'],
      createdAt: Timestamp.fromMillis(f.now - 1000), expiresAt: Timestamp.fromMillis(f.now + 3600000),
      status: 'active', likesCount: 0, dislikesCount: 0, commentsCount: 0, savesCount: 0, ...fields };
    await db.doc('shouts/' + id).set(data); return { id, data };
  };
  f.change = (id, fields, rt = f.rt) => rt.database.runTransaction(async tx => {
    const ref = db.doc('shouts/' + id), snapshot = await tx.get(ref), before = snapshot.data(),
      next = fields === null ? null : { ...before, ...fields }, plan = await rt.indexWriter.prepare(tx, id, before, next);
    plan.apply(); if (next === null) tx.delete(ref); else tx.update(ref, fields); return plan;
  });
  f.registry = () => db.doc(businessPromoStatePath(uid)).get();
  t.after(async () => {
    for (const id of ids) await db.recursiveDelete(db.doc('shouts/' + id));
    for (const id of ids) {
      await db.recursiveDelete(db.doc('contentLifecycleThreads/' + id));
      for (const collection of ['contentLifecycleArchive', 'contentLifecycleJobs'])
        for (const doc of (await db.collection(collection).where('threadId', '==', id).get()).docs) await db.recursiveDelete(doc.ref);
    }
    for (const id of users) {
      for (const collection of ['users', 'publicProfiles', 'businessProfiles', 'accountRoles', 'rateLimits', 'bans', 'accountDeletionRequests'])
        await db.recursiveDelete(db.doc(collection + '/' + id));
      for (const doc of (await db.collection('serverOperations').where('userId', '==', id).get()).docs) await doc.ref.delete();
    }
    for (const ref of refs) await db.recursiveDelete(ref);
  });
  return f;
}

test('two firm-wide promo slots cover both branches/types, a combined Shout uses one, and retry does not acquire again', { skip: !enabled }, async t => {
  const f = await fixture(t), first = await f.publish('combined', { businessHighlighted: true, businessSpotlight: true });
  const initial = await f.registry(); assert.equal(initial.get('slots').length, 1);
  await first.run(); assert((await f.registry()).updateTime.isEqual(initial.updateTime));
  f.advance(); await f.publish('spotlight', { businessSpotlight: true, businessLocationId: 'two' });
  assert.equal((await f.registry()).get('slots').length, 2);
  f.advance(); await assert.rejects(f.publish('third', { businessHighlighted: true }), limit);
  f.advance(); await f.publish('extended-only', { durationMinutes: 2880, businessExtendedDuration: true });
  assert.equal((await f.registry()).get('slots').length, 2);
});

test('concurrent last-slot attempts commit at most one source and no partial receipt/rate/slot from rejection', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.publish('first', { businessHighlighted: true }); f.advance();
  const results = await Promise.allSettled(['last-a', 'last-b'].map(label => f.publish(label, { businessSpotlight: true })));
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal((await f.registry()).get('slots').length, 2);
  assert.equal((await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).get('count'), 2);
  assert.equal((await db.collection('shouts').where('authorId', '==', f.uid).get()).size, 2);
});

test('own delete, expiry boundary, publicUntil, and account preparation release through the shared writer and delete empty state', { skip: !enabled }, async t => {
  const f = await fixture(t), first = await f.publish('own', { businessHighlighted: true });
  const request = f.request({ expectedUserId: f.uid, shoutId: first.shoutId, idempotencyKey: operationTestKey('delete', f.clock()) });
  await deleteShoutOperation(request, f.rt.database, f.clock, { indexWriter: f.rt.indexWriter, authorOnly: true });
  assert.equal((await f.registry()).exists, false);
  f.advance(); const second = await f.publish('expire', { businessSpotlight: true });
  f.now += 3600000; await expireDueShouts(f.rt.database, { maxCandidates: 50, clock: f.clock, indexWriter: f.rt.indexWriter });
  assert.equal((await db.doc('shouts/' + second.shoutId).get()).get('status'), 'expired'); assert.equal((await f.registry()).exists, false);
  f.advance(); const third = await f.publish('history-end', { businessHighlighted: true });
  await f.change(third.shoutId, { publicUntil: Timestamp.fromMillis(f.now) }); assert.equal((await f.registry()).exists, false);
  f.advance(); await f.publish('account', { businessSpotlight: true });
  const prepared = await prepareAccountDeletionOperation(f.request({ expectedUserId: f.uid,
    idempotencyKey: operationTestKey('account', f.clock()) }), f.rt.database, f.clock, { indexWriter: f.rt.indexWriter });
  assert(prepared.hidden > 0); assert.equal((await f.registry()).exists, false);
});

test('moderation releases atomically while source deletion and all reports/audit remain in the original transaction', { skip: !enabled }, async t => {
  const f = await fixture(t), target = await f.publish('reported', { businessHighlighted: true }), moderator = randomUUID();
  await f.user(moderator); await db.doc('accountRoles/' + moderator).set({ level: 5 });
  const reporter = randomUUID(), report = db.doc(`reports/${reporter}_${target.shoutId}`); f.refs.push(report);
  await report.set({ reporterId: reporter, authorId: f.uid, shoutId: target.shoutId, status: 'open', createdAt: Timestamp.fromMillis(f.now), reason: 'Synthetic' });
  await removeReportedPublicContentOperation(f.request({ expectedUserId: moderator,
    idempotencyKey: operationTestKey('remove', f.clock()), targetType: 'shout', shoutId: target.shoutId,
    reportIds: [report.id], decision: 'remove' }, moderator), f.rt.database, f.clock, { indexWriter: f.rt.indexWriter });
  assert.equal((await f.registry()).exists, false); assert.equal((await report.get()).get('status'), 'resolved');
  assert.equal((await db.doc('shouts/' + target.shoutId).get()).get('status'), 'deleted');
});

test('the actual writer arbitrates a last-slot race independently of the publication cooldown', { skip: !enabled }, async t => {
  const f = await fixture(t), first = await f.publish('first', { businessHighlighted: true }),
    data = (await db.doc('shouts/' + first.shoutId).get()).data();
  const results = await Promise.allSettled([randomUUID(), randomUUID()].map(id => {
    f.ids.add(id); return f.rt.database.runTransaction(async tx => {
      const ref = db.doc('shouts/' + id); await tx.get(ref);
      const plan = await f.rt.indexWriter.prepare(tx, id, null, { ...data, businessSpotlight: true });
      plan.apply(); tx.create(ref, { ...data, businessSpotlight: true });
    });
  }));
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
  assert(limit(results.find(row => row.status === 'rejected').reason));
  assert.equal((await f.registry()).get('slots').length, 2);
  assert.equal((await db.doc(`rateLimits/${f.uid}/actions/shout`).get()).get('count'), 1);
});

test('one transaction clock covers firms and full card/capture/source/quota rollback shares the existing450 ceiling', { skip: !enabled }, async t => {
  const f = await fixture(t), other = randomUUID(); await f.user(other, true);
  const one = await f.source({ businessHighlighted: true }), two = await f.source({ businessSpotlight: true }, other);
  let clocks = 0, attempts = 0;
  await db.runTransaction(async tx => {
    attempts++;
    const plan = await prepareBusinessPromoSlots(tx, db, [{ id: one.id, before: null, after: one.data },
      { id: two.id, before: null, after: two.data }], { clock: () => { clocks++; return f.clock(); } });
    assert.equal(plan.writes, 2); plan.apply();
  });
  assert.equal(clocks, attempts);
  // Remove these initial fixtures before the combined capture path, retaining
  // the separate author's registry until normal account subtree cleanup.
  await f.change(one.id, null); await f.change(two.id, null);
  const lifecycleControl = db.doc('contentLifecycleControl/current'); f.refs.push(lifecycleControl);
  await lifecycleControl.set({ schemaVersion: 1, mode: 'active', revision: 1 });
  await f.refs[0].set({ schemaVersion: 2, revision: 2, mode: 'off', readGenerationId: null,
    writeGenerationIds: [], cardWriteGenerationIds: [], cardReadGenerationId: null });
  const rt = createFeedRuntime(db, { getUser: async () => ({}) }, { ...runtimeOptions, clock: f.clock,
    cardStateEnabled: true, contentCaptureEnabled: true, contentLifecycleEnabled: true,
    enforceArchiveDisclosure: true, disclosurePolicy: legalPolicy({ archiveDisclosureEnabled: true, version: preparedArchiveLegalVersion }),
    businessPromoEnabled: true });
  const first = await f.publish('captured', { businessHighlighted: true }, rt), source = await db.doc('shouts/' + first.shoutId).get(),
    archive = db.doc('contentLifecycleArchive/' + source.get('contentArchiveKey'));
  assert.equal(source.get('cardRevision'), 1); assert.equal((await archive.get()).get('content.title'), 'Promo fixture');
  const initialRegistry = await f.registry(), rolledBackId = randomUUID(); f.ids.add(rolledBackId);
  const fields = ['authorId', 'authorNickname', 'title', 'text', 'location', 'geohash', 'categories', 'createdAt', 'expiresAt',
    'status', 'likesCount', 'dislikesCount', 'commentsCount', 'savesCount', 'avatarId', 'avatarBackgroundStart',
    'avatarBackgroundEnd', 'avatarGradientDirection', 'businessHighlighted', 'businessLocationId', 'businessAuthorFormat'];
  const data = Object.fromEntries(fields.map(key => [key, source.get(key)]).filter(([, value]) => value !== undefined)),
    scratch = db.doc('promoBudgetProbe/' + f.uid); f.refs.push(scratch);
  await assert.rejects(rt.database.runTransaction(async tx => {
    const ref = db.doc('shouts/' + rolledBackId); await tx.get(ref);
    const plan = await rt.indexWriter.prepare(tx, ref.id, null, data);
    plan.apply(); tx.create(ref, data);
    // Exactly450 explicit writes. Deferred archive/header writes must then
    // exceed the SAME existing lifecycle budget and roll all layers back.
    for (let i = 0; i < 448; i++) tx.set(scratch.collection('rows').doc(String(i)), { i });
  }), /feed-transaction-write-budget-exceeded/);
  assert.equal((await db.doc('shouts/' + rolledBackId).get()).exists, false);
  assert.equal((await db.doc('contentLifecycleThreads/' + rolledBackId).get()).exists, false);
  assert.equal((await db.collection('contentLifecycleArchive').where('threadId', '==', rolledBackId).get()).size, 0);
  assert.equal((await scratch.collection('rows').limit(1).get()).size, 0);
  assert((await f.registry()).updateTime.isEqual(initialRegistry.updateTime));
});

test('legacy alias OR semantics, stale off-on state and truncated legacy releases cannot overbook', { skip: !enabled }, async t => {
  const f = await fixture(t); await f.publish('tracked', { businessHighlighted: true }); const tracked = await f.registry(), off = f.runtime(false);
  f.advance(); await f.publish('off-highlight', { businessHighlighted: true }, off);
  f.advance(); await f.publish('off-spotlight', { businessSpotlight: true }, off);
  assert((await f.registry()).updateTime.isEqual(tracked.updateTime));
  const old = await f.source({ businessHighlighted: false, businessPromotion: 'highlighted' });
  await f.source({ businessSpotlight: false, businessPromotion: 'spotlight' });
  f.advance(); await assert.rejects(f.publish('on-again', { businessSpotlight: true }), limit);
  // Four unregistered highlighted sources fill a three-row bounded query.
  await db.doc(businessPromoStatePath(f.uid)).delete();
  await f.source({ businessHighlighted: true }); await f.source({ businessHighlighted: true });
  await f.change(old.id, { status: 'deleted' }); assert.equal((await f.registry()).exists, false);
  f.advance(); await assert.rejects(f.publish('still-overfull', { businessHighlighted: true }), limit);
  assert.equal((await f.registry()).exists, false);
});

test('off-delete/on-restore always writes the acquisition fence even when stale slot identity and expiry are unchanged', { skip: !enabled }, async t => {
  const f = await fixture(t), first = await f.publish('tracked', { businessHighlighted: true }), original = await f.registry();
  f.advance(); await f.change(first.shoutId, { status: 'deleted' }, f.runtime(false));
  assert((await f.registry()).updateTime.isEqual(original.updateTime));
  f.advance(); const plan = await f.change(first.shoutId, { status: 'active' });
  assert.equal(plan.promoWrites, 1);
  const restored = await f.registry();
  assert.deepEqual(restored.get('slots'), original.get('slots'));
  assert.equal(restored.updateTime.isEqual(original.updateTime), false);
  assert.equal((await db.doc('shouts/' + first.shoutId).get()).get('status'), 'active');
});

test('net batch capacity is order independent; source erase and rollback keep quota atomic and counted in450', { skip: !enabled }, async t => {
  const f = await fixture(t), first = await f.publish('first', { businessHighlighted: true }); f.advance();
  const second = await f.publish('second', { businessSpotlight: true });
  const id = randomUUID(); f.ids.add(id); const afterData = { ...(await db.doc('shouts/' + first.shoutId).get()).data(), createdAt: Timestamp.fromMillis(f.now) };
  await f.rt.database.runTransaction(async tx => {
    const before = (await tx.get(db.doc('shouts/' + first.shoutId))).data();
    const plan = await f.rt.indexWriter.prepareBatch(tx, [{ id, before: null, after: afterData },
      { id: first.shoutId, before, after: null }]);
    assert.equal(plan.promoWrites, 1); assert.equal(plan.totalWrites, 3); plan.apply();
    tx.create(db.doc('shouts/' + id), afterData); tx.delete(db.doc('shouts/' + first.shoutId));
  });
  const registry = await f.registry(); assert.equal(registry.get('slots').length, 2);
  await assert.rejects(f.rt.database.runTransaction(async tx => {
    const ref = db.doc('shouts/' + second.shoutId), before = (await tx.get(ref)).data(), plan = await f.rt.indexWriter.prepare(tx, ref.id, before,
      { ...before, status: 'deleted' }, { additionalWrites: 449 }); plan.apply(); tx.update(ref, { status: 'deleted' });
  }), /budget-exceeded/);
  assert((await f.registry()).updateTime.isEqual(registry.updateTime));
  await f.change(id, null); await f.change(second.shoutId, null); assert.equal((await f.registry()).exists, false);
});
