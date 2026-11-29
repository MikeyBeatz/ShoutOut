// Approved local operator only. There is deliberately no live mutation CLI.
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';
import { geographyCacheKey } from '../functions/geography_provider.js';
import { geographyJobId } from '../functions/geography_runtime.js';
const hash = value => createHash('sha256').update(canonical(value)).digest('hex');
const hex = v => typeof v === 'string' && /^[a-f0-9]{40}$/.test(v);
const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const ident = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const stamp = t => [t.seconds, t.nanoseconds];
const fail = why => { throw Error('geography-backfill-' + why); };
export function validateGeographyPlan(plan, { project, sourceCommit, approvedDigest }) {
  const { digest: found, ...body } = plan ?? {};
  if (!hex(sourceCommit) || !digest(found) || found !== approvedDigest || hash(body) !== found ||
      body.schemaVersion !== 1 || body.project !== project || body.sourceCommit !== sourceCommit ||
      !Array.isArray(body.sources) || body.sources.length > 50 || !Number.isInteger(body.scanned) ||
      body.scanned < body.sources.length || body.scanned > 50 || typeof body.final !== 'boolean' ||
      !(body.after === null || ident(body.after)) || !(body.nextAfter === null || ident(body.nextAfter)) ||
      new Set(body.sources.map(s => s.path)).size !== body.sources.length) fail('plan');
  for (const s of body.sources) if (!/^shouts\/[A-Za-z0-9_-]{1,128}$/.test(s.path) || !digest(s.contentHash) ||
      !Array.isArray(s.createTime) || s.createTime.length !== 2 || !s.createTime.every(Number.isSafeInteger) ||
      s.createTime[1] < 0 || s.createTime[1] >= 1e9 || !digest(s.cacheKey)) fail('source');
  return plan;
}
export function createGeographyBackfill(db, runtime, { sourceCommit, clock = () => new Date() } = {}) {
  // No provider, key or live deployment can be enabled by running this module.
  if (db?.projectId !== 'shoutout-rules-test' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') fail('emulator-only');
  if (!hex(sourceCommit) || runtime?.enabled !== true || typeof clock !== 'function') fail('options');
  const planPage = async ({ after = null, limit = 50 } = {}) => {
    if (!(after === null || ident(after)) || !Number.isInteger(limit) || limit < 1 || limit > 50) fail('page');
    let query = db.collection('shouts').orderBy('__name__').select('status', 'expiresAt', 'publicUntil', 'geography', 'location', 'contentHash');
    if (after) query = query.startAfter(after);
    const page = await query.limit(limit).get(), sources = [];
    for (const doc of page.docs) {
      const d = doc.data(), end = d.publicUntil ?? d.expiresAt;
      if (d.status !== 'active' || !end || end.toMillis() <= clock().getTime() || d.geography?.schemaVersion === 1 && d.geography.resolutionStatus !== 'zeroResults') continue;
      if (!digest(d.contentHash)) fail('unproven-source');
      sources.push({ path: doc.ref.path, createTime: stamp(doc.createTime), contentHash: d.contentHash, cacheKey: geographyCacheKey(d.location) });
    }
    const body = { schemaVersion: 1, project: db.projectId, sourceCommit, after,
      nextAfter: page.docs.at(-1)?.id ?? after, final: page.size < limit, scanned: page.size, sources };
    return { ...body, digest: hash(body) };
  };
  const step = async (plan, { approvedDigest, expectedCommit = sourceCommit, maxSteps = 32, workMillis = 10000, workClock = () => Date.now() } = {}) => {
    validateGeographyPlan(plan, { project: db.projectId, sourceCommit: expectedCommit, approvedDigest });
    if (expectedCommit !== sourceCommit || !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 32 ||
        !Number.isFinite(workMillis) || workMillis < 0 || workMillis > 10000) fail('budget-or-source');
    const ref = db.doc(`geographyBackfills/${plan.digest}`);
    let checkpoint = await db.runTransaction(async tx => {
      const saved = await tx.get(ref);
      if (saved.exists) {
        const j = saved.data();
        if (j.planDigest !== plan.digest || j.sourceCommit !== sourceCommit || !Number.isInteger(j.next) || j.next < 0 || j.next > plan.sources.length) fail('checkpoint');
        return j;
      }
      const j = { schemaVersion: 1, planDigest: plan.digest, sourceCommit, next: 0, complete: false };
      tx.create(ref, j); return j;
    });
    const started = workClock(); let steps = 0;
    while (checkpoint.next < plan.sources.length && steps < maxSteps && workClock() - started < workMillis) {
      const n = checkpoint.next, planned = plan.sources[n], snapshot = await db.doc(planned.path).get();
      let state = 'unavailable';
      if (snapshot.exists) {
        if (JSON.stringify(stamp(snapshot.createTime)) !== JSON.stringify(planned.createTime)) fail('incarnation-changed');
        if (geographyCacheKey(snapshot.get('location')) !== planned.cacheKey) fail('location-changed');
        const jobId = geographyJobId(snapshot, planned.cacheKey, planned.contentHash), job = await db.doc(`geographyJobs/${jobId}`).get();
        if (job.get('status') === 'complete') state = 'complete'; // Lost reply/restart.
        else {
          if (snapshot.get('contentHash') !== planned.contentHash) fail('body-changed');
          const enqueued = await runtime.enqueue(snapshot);
          state = enqueued.jobId ? (await runtime.step(enqueued.jobId)).status : enqueued.status;
        }
      }
      if (!['complete', 'unavailable', 'expired'].includes(state)) return { status: state, next: checkpoint.next, steps, pageComplete: false };
      checkpoint = await db.runTransaction(async tx => {
        const saved = await tx.get(ref), j = saved.data();
        if (!j || j.planDigest !== plan.digest || j.sourceCommit !== sourceCommit || j.next < n || j.next > plan.sources.length) fail('checkpoint-changed');
        if (j.next !== n) return j;
        const next = { ...j, next: n + 1, complete: n + 1 === plan.sources.length };
        tx.set(ref, next); return next;
      }); steps++;
    }
    if (!plan.sources.length && !checkpoint.complete) await ref.update({ complete: true });
    return { status: checkpoint.next === plan.sources.length ? 'complete' : 'processing', next: checkpoint.next, steps,
      pageComplete: checkpoint.next === plan.sources.length, scanComplete: plan.final && checkpoint.next === plan.sources.length, nextAfter: plan.nextAfter };
  };
  return Object.freeze({ planPage, step });
}
