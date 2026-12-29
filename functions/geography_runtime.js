import { isDeepStrictEqual } from 'node:util';
// Inactive, durable geography queue. All provider I/O is outside transactions.
import { randomUUID, createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Timestamp, FieldPath, FieldValue } from 'firebase-admin/firestore';
import { assertFeedRuntimeTarget } from './feed_index_paths.js';
import { geographyConfiguration, geographyCompatibilityEnabled } from './geography_configuration.js';
import { geographyCacheKey, geographyCoordinates, geographyForPublication, geographyResolverVersion, monthlyGeocodingLimit, geocodingPeriod } from './geography_provider.js';
import { encodeGeohash } from './geohash.js';
import { finishShoutGeography } from './shout_geography_update.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export const geographyJobId = (snapshot, cacheKey, contentHash = snapshot.get('contentHash')) => hash([snapshot.ref.path, snapshot.createTime.seconds, snapshot.createTime.nanoseconds, cacheKey, contentHash]);
const ident = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const fail = why => { throw new Error('geography-' + why); };
const stamp = d => { if (!(d instanceof Date) || !Number.isSafeInteger(d.getTime())) fail('clock'); return Timestamp.fromDate(d); };
function controlValue(doc) {
  const c = doc.data();
  if (!c || c.schemaVersion !== 1 || c.resolverVersion !== geographyResolverVersion ||
      !Number.isSafeInteger(c.revision) || c.revision < 1 || !['off', 'active', 'paused'].includes(c.mode)) fail('control');
  return c;
}
function validateResult(result, location) {
  if (!result || result.schemaVersion !== 1 || result.provider !== 'geoapify' || result.resolverVersion !== geographyResolverVersion ||
      result.geohash !== encodeGeohash(location.latitude, location.longitude) || !['zeroResults', 'resolved'].includes(result.resolutionStatus) ||
      result.resolutionStatus === 'resolved' && !/^[A-Z]{2}$/.test(result.countryCode ?? '') ||
      result.subdivisionCode != null && !(new RegExp(`^${result.countryCode}-[A-Z0-9-]{1,8}$`)).test(result.subdivisionCode) ||
      Object.keys(result).some(k => !['schemaVersion', 'provider', 'resolverVersion', 'geohash', 'resolutionStatus', 'attribution',
        'countryCode', 'subdivisionCode', 'providerSubdivisionName', 'localityName', 'providerPlaceId', 'resolvedAt'].includes(k)) ||
      result.attribution?.provider !== 'Geoapify' || result.attribution?.source !== 'OpenStreetMap') fail('cache-result');
  if (Object.getPrototypeOf(result) !== Object.prototype ||
      ['providerSubdivisionName', 'localityName'].some(k => result[k] != null && (typeof result[k] !== 'string' || result[k].length > 200)) ||
      result.providerPlaceId != null && (typeof result.providerPlaceId !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(result.providerPlaceId)) ||
      result.resolvedAt !== undefined && !(result.resolvedAt instanceof Timestamp) ||
      Object.keys(result.attribution).sort().join(',') !== 'provider,source,sourceUrl,url' ||
      result.attribution.url !== 'https://www.geoapify.com/' || result.attribution.sourceUrl !== 'https://www.openstreetmap.org/copyright') fail('cache-result');
  return result;
}
export function createGeographyRuntime(db, { enabled = geographyConfiguration.enabled, resolve, clock = () => new Date(),
  cacheMillis = 86400000, retryMillis = 60000, leaseMillis = 120000, quotaLimit = monthlyGeocodingLimit,
  dailyLimit = Math.min(100, quotaLimit), minuteLimit = Math.min(10, dailyLimit) } = {}) {
  if (typeof enabled !== 'boolean') fail('enabled');
  const off = async () => ({ status: 'off', providerCalls: 0 });
  if (!enabled) return Object.freeze({ enabled: false, enqueue: off, step: off, run: off, cleanup: off, maintenance: off });
  assertFeedRuntimeTarget(db);
  if (!geographyCompatibilityEnabled(db) || typeof resolve !== 'function' || typeof clock !== 'function' ||
      ![cacheMillis, retryMillis, leaseMillis].every(n => Number.isSafeInteger(n) && n > 0) ||
      leaseMillis < retryMillis || !Number.isInteger(quotaLimit) || quotaLimit < 1 || quotaLimit > monthlyGeocodingLimit ||
      !Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > quotaLimit || !Number.isInteger(minuteLimit) || minuteLimit < 1 || minuteLimit > dailyLimit) fail('runtime-options');
  const control = db.doc('geographyControl/current');
  const sourceAvailable = async (tx, snapshot, now, observed = {}) => {
    if (!snapshot.exists || !/^shouts\/[A-Za-z0-9_-]{1,128}$/.test(snapshot.ref.path)) return false;
    const d = snapshot.data(), end = d.publicUntil ?? d.expiresAt;
    if (d.status !== 'active' || d.contentPurged || !(end instanceof Timestamp) || end.toMillis() <= now.toMillis() || !ident(d.authorId)) return false;
    if (!id(d.contentHash) || !id(d.contentArchiveKey) || !(d.createdAt instanceof Timestamp)) fail('unproven-source');
    const location = geographyCoordinates(d.location);
    if (encodeGeohash(location.latitude, location.longitude) !== d.geohash) fail('source-geohash');
    let { profile, request } = observed;
    if (profile?.ref.path !== `publicProfiles/${d.authorId}` || request?.ref.path !== `accountDeletionRequests/${d.authorId}`) {
      [profile, request] = await tx.getAll(db.doc(`publicProfiles/${d.authorId}`), db.doc(`accountDeletionRequests/${d.authorId}`));
    }
    return profile.get('accountStatus') !== 'deleted' && !request.exists;
  };
  const enqueue = async (original, { expectedControl = null } = {}) => {
    if (original?.ref?.firestore?.projectId !== db.projectId || !(original.createTime instanceof Timestamp)) fail('source-project');
    if (expectedControl !== null && (!id(expectedControl.planDigest) || !/^[a-f0-9]{40}$/.test(expectedControl.sourceCommit ?? '') ||
        !Number.isSafeInteger(expectedControl.revision) || expectedControl.revision < 1)) fail('enqueue-control');
    return db.runTransaction(async tx => {
    const now = stamp(clock()), c = controlValue(await tx.get(control));
    if (expectedControl && (c.planDigest !== expectedControl.planDigest || c.sourceCommit !== expectedControl.sourceCommit || c.revision !== expectedControl.revision)) fail('enqueue-control-changed');
    // Pause stops provider/source changes, while retaining new durable ingress
    // so publications cannot fall into the deployment or recovery scan gap.
    if (c.mode === 'off') return { status: c.mode, providerCalls: 0 };
    const source = await tx.get(original.ref);
    if (!source.exists || !source.createTime.isEqual(original.createTime) || !await sourceAvailable(tx, source, now)) return { status: 'unavailable', providerCalls: 0 };
    const data = source.data();
    if (data.geography?.schemaVersion === 1 && data.geography.resolutionStatus !== 'zeroResults') return { status: 'complete', providerCalls: 0 };
    if (data.contentHash !== original.get('contentHash')) return { status: 'changed', providerCalls: 0 };
    const location = geographyCoordinates(data.location), cacheKey = geographyCacheKey(location);
    const jobId = geographyJobId(source, cacheKey);
    const ref = db.doc(`geographyJobs/${jobId}`), existing = await tx.get(ref);
    if (!existing.exists) tx.create(ref, { schemaVersion: 1, resolverVersion: geographyResolverVersion, sourcePath: source.ref.path,
      sourceCreateTime: source.createTime, sourceContentHash: data.contentHash, cacheKey, location, status: 'pending', createdAt: now,
      nextAttemptAt: now, expiresAt: data.publicUntil ?? data.expiresAt });
    return { status: existing.get('status') ?? 'pending', jobId, providerCalls: 0 };
    });
  };
  const stepWork = async (jobId, onProviderAttempt = () => {}) => {
    if (!id(jobId)) fail('job-id');
    const jobRef = db.doc(`geographyJobs/${jobId}`), owner = randomUUID();
    const reservation = await db.runTransaction(async tx => {
      const now = stamp(clock()), c = controlValue(await tx.get(control)), job = await tx.get(jobRef);
      if (c.mode !== 'active') return { status: c.mode };
      if (!job.exists) return { status: 'missing' };
      const j = job.data();
      if (j.schemaVersion !== 1 || j.resolverVersion !== geographyResolverVersion || !id(j.cacheKey) ||
          !/^shouts\/[A-Za-z0-9_-]{1,128}$/.test(j.sourcePath) || !(j.sourceCreateTime instanceof Timestamp) ||
          !(j.expiresAt instanceof Timestamp) || !id(j.sourceContentHash) || geographyCacheKey(j.location) !== j.cacheKey ||
          hash([j.sourcePath, j.sourceCreateTime.seconds, j.sourceCreateTime.nanoseconds, j.cacheKey, j.sourceContentHash]) !== jobId) fail('job');
      if (['complete', 'unavailable'].includes(j.status)) return { status: j.status };
      if (j.expiresAt.toMillis() <= now.toMillis()) { tx.delete(jobRef); return { status: 'expired' }; }
      if (j.nextAttemptAt.toMillis() > now.toMillis()) return { status: 'waiting' };
      const source = await tx.get(db.doc(j.sourcePath));
      if (!source.exists || !source.createTime.isEqual(j.sourceCreateTime) || source.get('contentHash') !== j.sourceContentHash || geographyCacheKey(source.get('location')) !== j.cacheKey ||
          !await sourceAvailable(tx, source, now)) { tx.update(jobRef, { status: 'unavailable', nextAttemptAt: FieldValue.delete() }); return { status: 'unavailable' }; }
      const cacheRef = db.doc(`geographyCache/${j.cacheKey}`), cached = await tx.get(cacheRef), data = cached.data();
      if (data?.status === 'ready' && data.expiresAt instanceof Timestamp && data.expiresAt.toMillis() > now.toMillis()) {
        return { status: 'cached', result: validateResult(data.result, j.location), job: j, source, revision: c.revision, cacheRef };
      }
      if (data?.leaseUntil instanceof Timestamp && data.leaseUntil.toMillis() > now.toMillis()) return { status: 'busy' };
      const period = geocodingPeriod(now.toDate()), usageRef = db.doc(`geographyUsage/${period}`), usage = await tx.get(usageRef), used = usage.get('count') ?? 0;
      if (!Number.isSafeInteger(used) || used < 0) fail('usage');
      const date = now.toDate(), day = date.toISOString().slice(0, 10), minute = date.toISOString().slice(0, 16);
      const dayCount = usage.get('day') === day ? usage.get('dayCount') : 0, minuteCount = usage.get('minute') === minute ? usage.get('minuteCount') : 0;
      if (![dayCount, minuteCount].every(n => Number.isSafeInteger(n) && n >= 0)) fail('usage');
      const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
      const next = used >= quotaLimit ? end : dayCount >= dailyLimit ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1)) :
        minuteCount >= minuteLimit ? new Date(Math.floor(now.toMillis() / 60000) * 60000 + 60000) : null;
      if (next) { tx.update(jobRef, { nextAttemptAt: Timestamp.fromDate(next) }); return { status: 'quota' }; }
      tx.set(usageRef, { count: used + 1, day, dayCount: dayCount + 1, minute, minuteCount: minuteCount + 1, expiresAt: Timestamp.fromDate(end) });
      tx.set(cacheRef, { schemaVersion: 1, status: 'leased', owner, leaseUntil: Timestamp.fromMillis(now.toMillis() + leaseMillis),
        expiresAt: Timestamp.fromMillis(now.toMillis() + leaseMillis) });
      return { status: 'reserved', job: j, source, revision: c.revision, cacheRef };
    });
    if (!['reserved', 'cached'].includes(reservation.status)) return { status: reservation.status, providerCalls: 0 };
    let result = reservation.result, providerCalls = 0;
    if (reservation.status === 'reserved') {
      providerCalls = 1;
      onProviderAttempt();
      try { result = validateResult(await resolve(reservation.job.location), reservation.job.location); }
      catch {
        await db.runTransaction(async tx => {
          const [cache, job] = await tx.getAll(reservation.cacheRef, jobRef);
          if (cache.get('owner') !== owner) return;
          tx.delete(reservation.cacheRef);
          if (job.exists && !['complete', 'unavailable'].includes(job.get('status'))) tx.update(jobRef, { status: 'pending', nextAttemptAt: Timestamp.fromMillis(stamp(clock()).toMillis() + retryMillis) });
        });
        return { status: 'retry', providerCalls };
      }
      const saved = await db.runTransaction(async tx => {
        const now = stamp(clock()), c = controlValue(await tx.get(control)), cache = await tx.get(reservation.cacheRef);
        if (c.mode !== 'active' || c.revision !== reservation.revision || cache.get('owner') !== owner ||
            !(cache.get('leaseUntil') instanceof Timestamp) || cache.get('leaseUntil').toMillis() <= now.toMillis()) return false;
        result = { ...result, resolvedAt: now };
        tx.set(reservation.cacheRef, { schemaVersion: 1, status: 'ready', result,
          expiresAt: Timestamp.fromMillis(now.toMillis() + (result.resolutionStatus === 'zeroResults' ? retryMillis : cacheMillis)) }); return true;
      });
      if (!saved) return { status: 'lease-lost', providerCalls };
    }
    const guard = async (tx, observedSource = null, observedAccount = {}) => {
      const now = stamp(clock()), c = controlValue(await tx.get(control)), job = await tx.get(jobRef), cached = await tx.get(reservation.cacheRef);
      if (c.mode !== 'active' || c.revision !== reservation.revision || !job.exists ||
          !job.get('sourceCreateTime').isEqual(reservation.job.sourceCreateTime) || cached.get('status') !== 'ready' ||
          !(cached.get('expiresAt') instanceof Timestamp) || cached.get('expiresAt').toMillis() <= now.toMillis() ||
          !isDeepStrictEqual(cached.get('result'), result)) fail('commit-fence');
      const source = observedSource ?? await tx.get(db.doc(reservation.job.sourcePath));
      if (source.get('contentHash') !== reservation.job.sourceContentHash) fail('source-changed');
      if (!await sourceAvailable(tx, source, now, observedAccount)) fail('source-unavailable');
      return () => tx.update(jobRef, { status: 'complete', completedAt: now, nextAttemptAt: FieldValue.delete() });
    };
    if (result.resolutionStatus === 'zeroResults') {
      await db.runTransaction(async tx => { const commit = await guard(tx); void commit;
        tx.update(jobRef, { status: 'pending', nextAttemptAt: Timestamp.fromMillis(stamp(clock()).toMillis() + retryMillis) }); });
      return { status: 'zeroResults', providerCalls };
    }
    const applied = await finishShoutGeography(db, reservation.source, geographyForPublication(result), { clock, guard });
    if (!applied) await db.runTransaction(async tx => {
      const job = await tx.get(jobRef);
      if (job.exists && job.get('status') !== 'complete') tx.update(jobRef, { status: 'unavailable', nextAttemptAt: FieldValue.delete() });
    });
    return { status: applied ? 'complete' : 'unavailable', providerCalls, cacheHit: reservation.status === 'cached' };
  };
  const step = jobId => stepWork(jobId);
  const budget = (workMillis, workClock) => {
    if (!Number.isFinite(workMillis) || workMillis < 0 || workMillis > 10000 || typeof workClock !== 'function') fail('runner-budget');
    const started = workClock(); let previous = started;
    if (!Number.isFinite(started)) fail('runner-clock');
    return () => { const now = workClock();
      if (!Number.isFinite(now) || now < previous) fail('runner-clock');
      previous = now; return Math.max(0, workMillis - (now - started)); };
  };
  const runWork = async ({ maxSteps = 32, workMillis = 10000, workClock = () => performance.now() } = {}, admitted = false) => {
    if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 32) fail('runner-budget');
    const remaining = budget(workMillis, workClock), summary = { status: 'checked', steps: 0, providerCalls: 0, failed: 0, needsReview: false, needsContinuation: false };
    if (!remaining()) return { ...summary, status: 'deferred-budget', needsContinuation: true };
    if (!admitted) { const c = controlValue(await control.get()); if (c.mode !== 'active') return { ...summary, status: c.mode }; }
    if (!remaining()) return { ...summary, status: 'deferred-budget', needsContinuation: true };
    const page = await db.collection('geographyJobs').where('nextAttemptAt', '<=', stamp(clock())).orderBy('nextAttemptAt').orderBy(FieldPath.documentId()).limit(maxSteps).get();
    summary.needsContinuation = page.size === maxSteps;
    for (const doc of page.docs) { if (!remaining()) { summary.needsContinuation = true; break; }
      summary.steps++;
      let result;
      try { result = await stepWork(doc.id, () => summary.providerCalls++); } catch { summary.failed++; summary.needsReview = true; summary.needsContinuation = true; continue; }
      if (['paused', 'off'].includes(result.status)) { summary.status = result.status; break; }
      if (result.status === 'quota') summary.status = 'quota';
      if (!['complete', 'unavailable', 'expired', 'missing'].includes(result.status)) summary.needsContinuation = true; }
    return summary;
  };
  const cleanupWork = async ({ limit = 50, workMillis = 10000, workClock = () => performance.now() } = {}, admitted = false) => {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) fail('cleanup-budget');
    const remaining = budget(workMillis, workClock);
    if (!remaining()) return { status: 'deferred-budget', examined: 0, deleted: 0, needsContinuation: true };
    if (!admitted) { const c = controlValue(await control.get()); if (c.mode !== 'active') return { status: c.mode, examined: 0, deleted: 0 }; }
    let examined = 0, deleted = 0;
    for (const collection of ['geographyCache', 'geographyJobs', 'geographyUsage']) {
      if (examined === limit || !remaining()) return { status: 'checked', examined, deleted, needsContinuation: true };
      const page = await db.collection(collection).where('expiresAt', '<=', stamp(clock())).orderBy('expiresAt').limit(limit - examined).get();
      for (const row of page.docs) { if (!remaining()) return { status: 'checked', examined, deleted, needsContinuation: true };
        examined++;
        deleted += Number(await db.runTransaction(async tx => {
          const now = stamp(clock()), mode = controlValue(await tx.get(control)), current = await tx.get(row.ref);
          if (mode.mode !== 'active' || !current.exists || !(current.get('expiresAt') instanceof Timestamp) || current.get('expiresAt').toMillis() > now.toMillis() ||
              current.get('leaseUntil')?.toMillis() > now.toMillis()) return false;
          tx.delete(row.ref); return true;
        })); }
    }
    return { status: 'checked', examined, deleted, needsContinuation: examined === limit };
  };
  const maintenance = async ({ workMillis = 10000, workClock = () => performance.now() } = {}) => {
    const remaining = budget(workMillis, workClock);
    if (!remaining()) return { status: 'deferred-budget', steps: 0, providerCalls: 0, examined: 0, deleted: 0, needsContinuation: true };
    const c = controlValue(await control.get());
    if (c.mode !== 'active') return { status: c.mode, steps: 0, providerCalls: 0, examined: 0, deleted: 0 };
    // Reserve ordinary progress for both kinds of work. A continuously busy
    // provider queue must not starve expired technical documents indefinitely.
    const cleanup = await cleanupWork({ workMillis: Math.min(remaining(), workMillis / 2), workClock }, true);
    const run = await runWork({ workMillis: remaining(), workClock }, true);
    return { ...run, examined: cleanup.examined, deleted: cleanup.deleted,
      needsContinuation: run.needsContinuation || cleanup.needsContinuation === true };
  };
  return Object.freeze({ enabled: true, enqueue, step, run: options => runWork(options), cleanup: options => cleanupWork(options), maintenance });
}
