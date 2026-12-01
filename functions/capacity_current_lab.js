// Isolated emulator fixture/bootstrap. Never imported by a deployed host.
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { Timestamp, GeoPoint } from 'firebase-admin/firestore';
import { capacityMeter, measureActions, jsonBytes } from '../tools/capacity_metrics.mjs';
import { createFeedRuntime, feedRuntimeBlockCache } from './feed_runtime.js';
import { createArchiveIdentityRuntime, observeArchiveIdentity } from './archive_identity.js';
import { lifecycleArchiveRecord, lifecycleArchiveKey, lifecycleBodyHash, lifecycleTimes } from './content_lifecycle.js';
import { legalPolicy, preparedArchiveLegalVersion, currentLegalPolicy } from './legal_policy.js';
import { metadataOf, treeBuilder } from './feed_block_index.js';
import { cellGrid } from './feed_block_index_store.js';
import { publicCardState } from './feed_card_state.js';
import { encodeGeohash } from './geohash.js';
import { prepareNewsControlChange } from './feed_news_signals.js';
import { getFeedDeltaOperation } from './feed_delta.js';
import { createShoutOperation } from './create_shout.js';
import { operationTestKey } from './test_helpers.js';
import { createReadSyncRuntime } from './read_sync_runtime.js';

export async function capacityFixture(raw, t, { count = 50, generations = 3, actors = 16, authors = 1, hashedIds = false, firstExpiresInMillis = 86400000 } = {}) {
  if (raw.projectId !== 'shoutout-rules-test' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw Error('capacity-emulator-only');
  const nonce = randomUUID().slice(0, 8), meter = capacityMeter(raw), paths = meter.paths, key = randomBytes(32);
  const ids = Array.from({ length: generations }, (_, i) => `cap-${nonce}-${i}`), generation = ids.at(-1);
  const point = { latitude: 50.6603327, longitude: 14.0381357 };
  const f = { raw, meter, key, point, generation, generations: ids, rows: [], actors: [], now: Date.now() + 5000,
    clock: () => new Date(f.now), providerCalls: 0, authCalls: 0 };
  f.birth = f.now - 60000;
  const keep = path => { paths.add(path); return raw.doc(path); };
  const put = async rows => {
    for (let i = 0; i < rows.length; i += 400) {
      const batch = raw.batch(); for (const [path, data] of rows.slice(i, i + 400)) batch.set(keep(path), data);
      await batch.commit();
    }
  };
  f.put = put;
  t.after(async () => {
    // Known synthetic paths only, including failed attempts; no recursive live capability.
    const refs = [...paths];
    for (let i = 0; i < refs.length; i += 400) { const b = raw.batch(); refs.slice(i, i + 400).forEach(p => b.delete(raw.doc(p))); await b.commit(); }
    feedRuntimeBlockCache.clear();
  });
  const disclosurePolicy = legalPolicy({ archiveDisclosureEnabled: true, version: preparedArchiveLegalVersion });
  f.auth = { async getUser(uid) {
    f.authCalls++;
    if (!f.actors.includes(uid)) throw Error('unregistered-synthetic-identity');
    return { uid, email: `${uid}@example.test`, emailVerified: true, metadata: { creationTime: new Date(f.birth).toISOString() } };
  } };
  f.request = (uid, data = {}) => ({ auth: { uid, token: { email: `${uid}@example.test`, email_verified: true,
    auth_time: Math.floor(f.now / 1000) } }, app: { appId: 'capacity-emulator' }, data: { expectedUserId: uid, ...data } });
  const profiles = [];
  for (let i = 0; i < actors + 1; i++) {
    const uid = `cap_${nonce}_${i}`; f.actors.push(uid);
    profiles.push([`users/${uid}`, { nickname: 'Synthetic capacity', avatarId: 'fox', avatarBackgroundStart: 'teal',
      avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' }], [`publicProfiles/${uid}`, { nickname: 'Synthetic capacity', accountStatus: 'active' }],
    [`users/${uid}/legal/${currentLegalPolicy().acceptanceDocument}`, {}],
    [`users/${uid}/legal/${disclosurePolicy.acceptanceDocument}`, {}]);
  }
  await put(profiles); f.now = Math.max(f.now, Date.now() + 5000);
  f.viewer = f.actors.at(-1); f.author = f.actors[0];
  f.identity = createArchiveIdentityRuntime(meter.db, { enabled: true, key, clock: f.clock });
  for (const uid of f.actors) await observeArchiveIdentity(f.request(uid), f.identity, f.auth);
  f.runtime = (expectedAuthor = null, database = meter.db, identityRuntime = f.identity) => createFeedRuntime(database, f.auth, { clock: f.clock, cardStateEnabled: true,
    compatibleGenerations: true, newsRuntimeEnabled: true, contentLifecycleEnabled: true, contentCaptureEnabled: true,
    contentMaintenanceEnabled: true, moderationQueueEnabled: true, geographyCompatibilityEnabled: true,
    enforceArchiveDisclosure: true, disclosurePolicy, identityRuntime: { ...identityRuntime, ...(expectedAuthor ? { expectedAuthor } : {}) } });
  const writes = [
    ['feedIndexControl/current', { schemaVersion: 2, mode: 'active', revision: 1, readGenerationId: generation,
      writeGenerationIds: ids, cardWriteGenerationIds: [generation], cardReadGenerationId: generation }],
    ['contentLifecycleControl/current', { schemaVersion: 1, revision: 1, mode: 'active' }],
    ['moderationQueueControl/current', { schemaVersion: 1, revision: 1, mode: 'active', incarnation: createHash('sha256').update(nonce).digest('hex') }],
    ['maintenanceState/readSyncControl', { v: 1, revision: 1, mode: 'active' }],
    ['maintenanceState/retentionControl', { v: 1, revision: 1, mode: 'active' }],
    ['geographyControl/current', { schemaVersion: 1, revision: 1, mode: 'active', resolverVersion: 'geoapify-v1' }],
  ];
  for (let i = 0; i < count; i++) {
    const id = hashedIds ? createHash('sha256').update(nonce + '-' + i).digest('hex') : `cap-${nonce}-${String(i).padStart(4, '0')}`;
    const location = new GeoPoint(point.latitude + i / 100000, point.longitude);
    const body = { authorId: f.actors[i % authors], authorNickname: 'Synthetic capacity', title: `Capacity ${i}`, text: 'Synthetic body. '.repeat(32),
      status: 'active', createdAt: Timestamp.fromMillis(f.now), expiresAt: Timestamp.fromMillis(f.now + (i === 0 ? firstExpiresInMillis : 86400000)), location,
      geohash: encodeGeohash(location.latitude, location.longitude), categories: ['Dotaz'], likesCount: 0, dislikesCount: 0, commentsCount: 0, savesCount: 0 };
    const times = lifecycleTimes(body.expiresAt), thread = { schemaVersion: 1, shoutId: id, sourceCreatedAt: body.createdAt,
      plannedExpiresAt: body.expiresAt, archivedAt: body.createdAt, ...times, geography: null, sourceDrainedAt: null,
      maintenanceState: 'pending', maintenancePhase: 'source', nextMaintenanceAt: times.historyUntil };
    const archiveKey = lifecycleArchiveKey(raw.projectId, `shouts/${id}`, body), row = { ...body, cardRevision: 1,
      contentArchiveKey: archiveKey, contentHash: lifecycleBodyHash(body), publicUntil: times.publicUntil, historyUntil: times.historyUntil };
    f.rows.push({ id, ...row });
    writes.push([`shouts/${id}`, row], [`contentLifecycleThreads/${id}`, thread],
      [`contentLifecycleArchive/${archiveKey}`, lifecycleArchiveRecord(`shouts/${id}`, body, thread)]);
  }
  for (const [i, gen] of ids.entries()) {
    const card = gen === generation, identity = i > 0 || generations === 1;
    const builder = treeBuilder({ cardProjection: card });
    for (const cell of new Set(f.rows.map(r => r.geohash.slice(0, 4)))) {
      const rows = f.rows.filter(r => r.geohash.startsWith(cell)).map(r => metadataOf(identity ? r : { ...r, contentHash: undefined }, { contentIdentity: identity, cardProjection: card }));
      const root = builder.build(rows, cell);
      writes.push([`feedIndexGenerations/${gen}/cells/${cell}`, { v: 1, hash: root.hash, minExpiry: root.minExpiry, revision: 1, ...cellGrid(cell) }]);
    }
    for (const [hash, node] of builder.writes) writes.push([`feedIndexGenerations/${gen}/nodes/${hash}`, node]);
    writes.push([`feedIndexGenerations/${gen}`, { schemaVersion: 1, v: card ? 2 : 1, accountRetention: true,
      erasureRevision: 0, prunedThrough: -1, ...(identity ? { readIdentity: 1 } : {}), ...(card ? { cardProjection: 1, cardReady: true } : {}) }]);
    if (card) for (const row of f.rows) writes.push([`feedIndexGenerations/${gen}/publicStates/${row.id}`, publicCardState(row.id, row, 1)]);
  }
  await put(writes);
  const marker = await raw.doc(`feedIndexGenerations/${generation}`).get();
  await meter.db.runTransaction(async tx => (await prepareNewsControlChange(tx, meter.db, { v: 1, mode: 'active', revision: 1,
    generation, incarnation: [marker.createTime.seconds, marker.createTime.nanoseconds] })).apply());
  f.filters = { point, radiusKm: 50, order: 'nearest', category: null, readPolicy: 'confirmed-v1' };
  f.last = null; f.transfer = { requests: 0, requestJsonBytes: 0, responseJsonBytes: 0 };
  f.invoke = async (request, run) => {
    f.transfer.requests++; f.transfer.requestJsonBytes += jsonBytes({ data: request.data });
    try { const result = await run(); f.transfer.responseJsonBytes += jsonBytes({ result }); return result; }
    catch (error) { f.transfer.responseJsonBytes += jsonBytes({ error: { code: error.code, details: error.details } }); throw error; }
  };
  f.step = async (data, uid = f.viewer) => {
    const request = f.request(uid, { format: 'delta-v1', ...data });
    // The actual getFeedPage host reads raw Firestore; only writers use the
    // lifecycle/queue composition. Do not invent extra reader wrappers.
    return f.invoke(request, () => getFeedDeltaOperation(request, meter.db, { enabled: true, key, clock: f.clock,
      readOrdering: { maxBlockReads: 256 }, newsEnabled: true, newsRuntimeEnabled: true, recenterEnabled: true }));
  };
  f.read = async (direction, data, uid = f.viewer) => {
    const request = f.request(uid, data);
    return f.invoke(request, () => createReadSyncRuntime(meter.db, { key, clock: f.clock })[direction](request));
  };
  f.page = async (cold, context = f.filters, cursor = null) => {
    for (let n = 0; n < 32; n++) { const result = await f.step(cursor ? { cursor, cold } : { context, cold });
      if (result.state === 'ready') { f.last = result; return result; } cursor = result.next; }
    throw Error('capacity-page-budget');
  };
  f.measure = async (label, runs) => {
    f.transfer = { requests: 0, requestJsonBytes: 0, responseJsonBytes: 0 }; f.authCalls = 0;
    const measured = await measureActions(meter, label, runs);
    const { results, ...metrics } = measured;
    return { metrics: { ...metrics, returnedBodies: results.filter(r => r.status === 'fulfilled')
      .reduce((n, r) => n + (r.value?.bodyPage?.bodies?.length ?? 0), 0),
    transport: { ...f.transfer }, syntheticAuthLookups: f.authCalls }, results };
  };
  f.publish = async (uid, suffix, location = point) => {
    const request = f.request(uid, { title: `Synthetic capacity ${suffix}`, text: 'Synthetic publication', categories: ['Dotaz'],
      durationMinutes: 120, location, idempotencyKey: operationTestKey(`capacity-${nonce}-${suffix}`, f.clock()) });
    return f.invoke(request, async () => {
      const observed = await observeArchiveIdentity(request, f.identity, f.auth);
      const runtime = f.runtime({ userId: uid, accountKey: observed.accountKey });
      return createShoutOperation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter });
    });
  };
  const currentIdentity = await raw.doc(`archiveIdentityCurrent/${f.author}`).get();
  const profileSample = await raw.getAll(raw.doc(`users/${f.author}`), raw.doc(`publicProfiles/${f.author}`),
    raw.doc(`users/${f.author}/legal/${currentLegalPolicy().acceptanceDocument}`),
    raw.doc(`archiveIdentityAccounts/${currentIdentity.get('accountKey')}`), currentIdentity.ref);
  const first = f.rows[0], archive = await raw.doc(`contentLifecycleArchive/${first.contentArchiveKey}`).get();
  f.storage = { profileSampleDocuments: profileSample.length, profileSampleJsonBytes: profileSample.reduce((n, d) => n + jsonBytes(d.data()), 0),
    profileSampleExcludes: 'contact bindings, indexes, per-user activity and transport/storage encoding',
    sourceSampleJsonBytes: jsonBytes((await raw.doc(`shouts/${first.id}`).get()).data()), archiveSampleJsonBytes: jsonBytes(archive.data()),
    threadSampleJsonBytes: jsonBytes((await raw.doc(`contentLifecycleThreads/${first.id}`).get()).data()),
    fixtureBootstrapDocuments: writes.length, distinctSourceAuthors: authors };
  meter.reset(); feedRuntimeBlockCache.clear(); return f;
}
