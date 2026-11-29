// Trusted Admin operator kernel; the CLI supplies the exact release/cloud gates.
// It queues work only. Provider I/O is confined to the deployed Functions.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { canonical } from '../functions/feed_block_index.js';
import { geographyCacheKey, geographyResolverVersion } from '../functions/geography_provider.js';
import { geographyJobId } from '../functions/geography_runtime.js';
import { lifecycleBodyHash, lifecycleArchiveKey } from '../functions/content_lifecycle.js';
import { geographicEvidenceIdentity } from '../functions/geography_archive.js';
const { Timestamp } = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/firestore');
export const geographyTransitionHash = value => createHash('sha256').update(canonical(value)).digest('hex');
const hex = (value, length = 64) => typeof value === 'string' && new RegExp(`^[a-f0-9]{${length}}$`).test(value);
const stamp = value => value instanceof Timestamp ? [value.seconds, value.nanoseconds] : null;
const ident = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const fail = code => { throw Error('geography-transition-' + code); };
const same = (a, b) => canonical(a) === canonical(b);
function target(db) {
  if (db?.projectId !== 'shoutout-dev-46c81' && !(db?.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080')) fail('explicit-dev-required');
}
function signed(value) { const { digest, ...body } = value ?? {}; if (!hex(digest) || digest !== geographyTransitionHash(body)) fail('digest'); return body; }
export function validateGeographyTransition(plan, project = plan?.projectId, approvedDigest = plan?.digest) {
  const p = signed(plan);
  if (p.kind !== 'geography-dev-transition' || p.schemaVersion !== 1 || p.projectId !== project || approvedDigest !== plan.digest ||
      !hex(p.sourceCommit, 40) || !hex(p.compatibilityCommit, 40) || !hex(p.inventoryDigest) || !hex(p.indexDigest) ||
      !Array.isArray(p.parents) || p.parents.length !== 2 || new Set(p.parents.map(v => v.path)).size !== 2 ||
      p.parents.some(v => !['feedIndexControl/current', 'contentLifecycleControl/current'].includes(v.path) || !hex(v.hash))) fail('plan');
  return plan;
}
export async function geographyTransitionParents(db) {
  target(db); const values = [];
  for (const path of ['feedIndexControl/current', 'contentLifecycleControl/current']) {
    const row = await db.doc(path).get(); if (!row.exists || row.get('mode') !== 'active') fail('parent-not-active');
    values.push({ path, hash: geographyTransitionHash(row.data()) });
  }
  return values;
}
async function checkedControl(tx, db, plan, modes) {
  const row = await tx.get(db.doc('geographyControl/current')), c = row.data();
  if (!c || c.schemaVersion !== 1 || c.resolverVersion !== geographyResolverVersion || c.planDigest !== plan.digest ||
      c.sourceCommit !== plan.sourceCommit || c.compatibilityCommit !== plan.compatibilityCommit || !modes.includes(c.mode) ||
      !Number.isSafeInteger(c.revision) || c.revision < 1) fail('control-drift');
  for (const parent of plan.parents) { const p = await tx.get(db.doc(parent.path));
    if (p.get('mode') !== 'active' || geographyTransitionHash(p.data()) !== parent.hash) fail('parent-changed'); }
  return c;
}
export async function installGeographyTransition(db, plan) {
  target(db); validateGeographyTransition(plan, db.projectId);
  return db.runTransaction(async tx => {
    const ref = db.doc('geographyControl/current'), row = await tx.get(ref);
    if (row.exists) { const c = await checkedControl(tx, db, plan, ['paused', 'active']); return { installed: false, mode: c.mode, revision: c.revision }; }
    for (const parent of plan.parents) { const p = await tx.get(db.doc(parent.path));
      if (p.get('mode') !== 'active' || geographyTransitionHash(p.data()) !== parent.hash) fail('parent-changed'); }
    tx.create(ref, { schemaVersion: 1, resolverVersion: geographyResolverVersion, mode: 'paused', revision: 1,
      planDigest: plan.digest, sourceCommit: plan.sourceCommit, compatibilityCommit: plan.compatibilityCommit });
    return { installed: true, mode: 'paused', revision: 1 };
  });
}
export async function planGeographyCatalogue(db, plan, { clock = () => new Date() } = {}) {
  target(db); validateGeographyTransition(plan, db.projectId);
  await db.runTransaction(tx => checkedControl(tx, db, plan, ['paused']));
  const cutoff = clock(); if (!(cutoff instanceof Date) || !Number.isSafeInteger(cutoff.getTime())) fail('clock');
  const pages = []; let after = null;
  // Each source query is capped at 50. The offline catalogue has no application
  // population ceiling. New publications are already captured by paused ingress.
  for (;;) {
    let query = db.collection('shouts').orderBy('__name__').select('status', 'createdAt', 'publicUntil', 'expiresAt', 'contentHash', 'contentArchiveKey', 'geography', 'location').limit(50);
    if (after) query = query.startAfter(after);
    const result = await query.get(), sources = [];
    for (const row of result.docs) {
      const end = row.get('publicUntil') ?? row.get('expiresAt');
      if (row.get('status') !== 'active' || !(end instanceof Timestamp) || end.toMillis() <= cutoff.getTime() ||
          row.get('geography.schemaVersion') === 1 && row.get('geography.resolutionStatus') !== 'zeroResults') continue;
      if (!hex(row.get('contentHash')) || !hex(row.get('contentArchiveKey')) || !stamp(row.get('createdAt'))) fail('unproven-source');
      sources.push({ path: row.ref.path, createTime: stamp(row.createTime), contentHash: row.get('contentHash'),
        contentArchiveKey: row.get('contentArchiveKey'), cacheKey: geographyCacheKey(row.get('location')) });
    }
    const body = { ordinal: pages.length, after, nextAfter: result.docs.at(-1)?.id ?? after, final: result.size < 50, scanned: result.size, sources };
    pages.push({ ...body, digest: geographyTransitionHash(body) }); after = body.nextAfter;
    if (body.final) break;
  }
  const body = { kind: 'geography-source-catalogue', schemaVersion: 1, projectId: db.projectId, planDigest: plan.digest,
    sourceCommit: plan.sourceCommit, plannedAt: cutoff.toISOString(), pages };
  return { ...body, digest: geographyTransitionHash(body) };
}
export function validateGeographyCatalogue(catalogue, plan) {
  const body = signed(catalogue); validateGeographyTransition(plan);
  if (body.kind !== 'geography-source-catalogue' || body.schemaVersion !== 1 || body.projectId !== plan.projectId ||
      body.planDigest !== plan.digest || body.sourceCommit !== plan.sourceCommit || !Array.isArray(body.pages) || !body.pages.length) fail('catalogue');
  let after = null; const seen = new Set();
  for (const [n, page] of body.pages.entries()) {
    signed(page);
    if (page.ordinal !== n || page.after !== after || !(page.after === null || ident(page.after)) || !(page.nextAfter === null || ident(page.nextAfter)) ||
        !Number.isInteger(page.scanned) || page.scanned < 0 || page.scanned > 50 || !Array.isArray(page.sources) || page.sources.length > page.scanned ||
        page.final !== (n === body.pages.length - 1) || page.final !== (page.scanned < 50)) fail('catalogue-page');
    for (const s of page.sources) {
      if (!/^shouts\/[A-Za-z0-9_-]{1,128}$/.test(s.path) || seen.has(s.path) || !hex(s.contentHash) || !hex(s.contentArchiveKey) || !hex(s.cacheKey) ||
          !Array.isArray(s.createTime) || s.createTime.length !== 2 || !s.createTime.every(Number.isSafeInteger) || s.createTime[1] < 0 || s.createTime[1] >= 1e9) fail('catalogue-source');
      seen.add(s.path);
    }
    after = page.nextAfter;
  }
  return catalogue;
}
const headerRef = (db, plan) => db.doc(`geographyBackfills/${plan.digest}`);
const pageRef = (db, plan, ordinal) => db.doc(`geographyBackfills/${plan.digest}_${ordinal}`);
function headerData(row, plan, catalogue) {
  const h = row.data();
  if (!h || h.kind !== 'transition' || h.schemaVersion !== 1 || !['building', 'complete'].includes(h.state) || h.planDigest !== plan.digest || h.catalogueDigest !== catalogue.digest || h.sourceCommit !== plan.sourceCommit ||
      h.pageCount !== catalogue.pages.length || ![h.queuedPages, h.auditedPages].every(n => Number.isSafeInteger(n) && n >= 0 && n <= h.pageCount) || h.auditedPages > h.queuedPages) fail('journal');
  return h;
}
export async function registerGeographyCatalogue(db, plan, catalogue) {
  target(db); validateGeographyCatalogue(catalogue, plan);
  return db.runTransaction(async tx => {
    await checkedControl(tx, db, plan, ['paused']);
    const ref = headerRef(db, plan), row = await tx.get(ref);
    if (row.exists) { headerData(row, plan, catalogue); return { registered: false }; }
    tx.create(ref, { kind: 'transition', schemaVersion: 1, planDigest: plan.digest, catalogueDigest: catalogue.digest,
      sourceCommit: plan.sourceCommit, pageCount: catalogue.pages.length, queuedPages: 0, auditedPages: 0, state: 'building' });
    return { registered: true };
  });
}
function selectedPage(catalogue, ordinal) {
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || !catalogue.pages[ordinal]) fail('page-ordinal'); return catalogue.pages[ordinal];
}
function plannedJobId(db, s) {
  return geographyJobId({ ref: db.doc(s.path), createTime: new Timestamp(...s.createTime) }, s.cacheKey, s.contentHash);
}
function checkedJob(job, s) {
  if (!job.exists) return false;
  const j = job.data();
  if (j.schemaVersion !== 1 || j.resolverVersion !== geographyResolverVersion || j.sourcePath !== s.path ||
      !same(stamp(j.sourceCreateTime), s.createTime) || j.sourceContentHash !== s.contentHash || j.cacheKey !== s.cacheKey ||
      !['pending', 'complete', 'unavailable'].includes(j.status)) fail('job-changed');
  return true;
}
function timeBudget(workMillis, monotonic) {
  if (!Number.isFinite(workMillis) || workMillis < 0 || workMillis > 10000 || typeof monotonic !== 'function') fail('time-budget');
  let previous = monotonic(); const start = previous; if (!Number.isFinite(start)) fail('time-clock');
  return () => { const now = monotonic(); if (!Number.isFinite(now) || now < previous) fail('time-clock'); previous = now; return now - start < workMillis; };
}
export async function queueGeographyPage(db, plan, catalogue, runtime, { ordinal, maxSteps = 32, workMillis = 10000, monotonic = () => performance.now(), clock = () => new Date() } = {}) {
  target(db); validateGeographyCatalogue(catalogue, plan);
  if (!runtime?.enabled || typeof runtime.enqueue !== 'function' || !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 32 || typeof clock !== 'function') fail('queue-options');
  const within = timeBudget(workMillis, monotonic), page = selectedPage(catalogue, ordinal);
  if (!within()) return { attempted: 0, acknowledged: 0, sources: page.sources.length, queued: false, providerCalls: 0 };
  const admission = await db.runTransaction(async tx => {
    const c = await checkedControl(tx, db, plan, ['paused', 'active']); headerData(await tx.get(headerRef(db, plan)), plan, catalogue); return c;
  });
  let attempted = 0, acknowledged = 0;
  const docs = page.sources.length ? await db.getAll(...page.sources.flatMap(s => [db.doc(s.path), db.doc(`geographyJobs/${plannedJobId(db, s)}`)])) : [];
  for (let n = 0; n < page.sources.length; n++) {
    if (!within()) break;
    const s = page.sources[n], source = docs[n * 2], job = docs[n * 2 + 1], end = source.get('publicUntil') ?? source.get('expiresAt');
    if (source.exists && !same(stamp(source.createTime), s.createTime)) fail('source-recreated');
    if (checkedJob(job, s)) { acknowledged++; continue; }
    if (!source.exists || source.get('status') !== 'active' || end?.toMillis() <= clock().getTime()) { acknowledged++; continue; }
    if (source.get('contentHash') !== s.contentHash || source.get('contentArchiveKey') !== s.contentArchiveKey ||
        lifecycleBodyHash(source.data()) !== s.contentHash || geographyCacheKey(source.get('location')) !== s.cacheKey) fail('source-changed');
    if (attempted === maxSteps) break;
    const result = await runtime.enqueue(source, { expectedControl: { planDigest: plan.digest, sourceCommit: plan.sourceCommit, revision: admission.revision } }); attempted++;
    if (!['pending', 'complete', 'unavailable'].includes(result.status)) break;
    acknowledged++;
  }
  if (acknowledged === page.sources.length) await db.runTransaction(async tx => {
    await checkedControl(tx, db, plan, ['paused', 'active']);
    const ref = pageRef(db, plan, ordinal), saved = await tx.get(ref), hRef = headerRef(db, plan), h = headerData(await tx.get(hRef), plan, catalogue);
    if (saved.exists && saved.get('pageDigest') !== page.digest) fail('page-journal');
    if (!saved.get('queued')) { tx.set(ref, { kind: 'page', pageDigest: page.digest, queued: true, auditNext: 0, completed: 0, skipped: 0, audited: false });
      tx.update(hRef, { queuedPages: h.queuedPages + 1 }); }
  });
  return { attempted, acknowledged, sources: page.sources.length, queued: acknowledged === page.sources.length, providerCalls: 0 };
}
export async function changeGeographyMode(db, plan, catalogue, { from, revision, to } = {}) {
  target(db); validateGeographyTransition(plan, db.projectId);
  if (!['paused', 'active'].includes(from) || !['paused', 'active'].includes(to) || from === to || !Number.isSafeInteger(revision) || revision < 1) fail('mode-options');
  return db.runTransaction(async tx => {
    const c = await checkedControl(tx, db, plan, [from, to]);
    if (to === 'active') { validateGeographyCatalogue(catalogue, plan);
      const h = headerData(await tx.get(headerRef(db, plan)), plan, catalogue); if (h.queuedPages !== h.pageCount) fail('sources-not-queued'); }
    if (c.mode === to && c.revision === revision + 1) return { mode: to, revision: revision + 1 };
    if (c.mode !== from || c.revision !== revision) fail('mode-drift');
    tx.update(db.doc('geographyControl/current'), { mode: to, revision: revision + 1 }); return { mode: to, revision: revision + 1 };
  });
}
export async function auditGeographyPage(db, plan, catalogue, { ordinal, maxSteps = 32, workMillis = 10000, monotonic = () => performance.now(), clock = () => new Date() } = {}) {
  target(db); validateGeographyCatalogue(catalogue, plan); const page = selectedPage(catalogue, ordinal);
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 32 || typeof clock !== 'function') fail('audit-budget');
  const within = timeBudget(workMillis, monotonic); let steps = 0;
  while (steps < maxSteps && within()) {
    const result = await db.runTransaction(async tx => {
      await checkedControl(tx, db, plan, ['active', 'paused']);
      const pRef = pageRef(db, plan, ordinal), saved = await tx.get(pRef), p = saved.data(), hRef = headerRef(db, plan), h = headerData(await tx.get(hRef), plan, catalogue);
      if (!p || !p.queued || p.pageDigest !== page.digest || !Number.isInteger(p.auditNext) || p.auditNext < 0 || p.auditNext > page.sources.length) fail('audit-journal');
      if (p.audited) return { state: 'complete' };
      if (p.auditNext === page.sources.length) { tx.update(pRef, { audited: true }); tx.update(hRef, { auditedPages: h.auditedPages + 1 }); return { state: 'complete' }; }
      const s = page.sources[p.auditNext], source = await tx.get(db.doc(s.path)), end = source.get('publicUntil') ?? source.get('expiresAt');
      if (source.exists && !same(stamp(source.createTime), s.createTime)) fail('audit-source-recreated');
      let outcome = 'skipped';
      if (source.exists && source.get('status') === 'active' && end instanceof Timestamp && end.toMillis() > clock().getTime()) {
        const author = source.get('authorId'); if (!ident(author)) fail('audit-author');
        const [profile, request] = await tx.getAll(db.doc(`publicProfiles/${author}`), db.doc(`accountDeletionRequests/${author}`));
        if (profile.get('accountStatus') !== 'deleted' && !request.exists) {
          if (source.get('contentHash') === s.contentHash) return { state: 'pending' };
          if (lifecycleBodyHash(source.data()) !== source.get('contentHash') || lifecycleArchiveKey(db.projectId, s.path, source.data()) !== source.get('contentArchiveKey')) fail('audit-body');
          const report = { shoutId: source.id, authorId: author }, cache = new Map();
          const original = await geographicEvidenceIdentity(tx, db, { ...report, contentArchiveKey: s.contentArchiveKey, shoutArchiveKey: s.contentArchiveKey }, cache);
          const current = await geographicEvidenceIdentity(tx, db, { ...report, contentArchiveKey: source.get('contentArchiveKey'), shoutArchiveKey: source.get('contentArchiveKey') }, cache);
          if (!original || original !== current || source.get('geography.provider') !== 'geoapify' || source.get('geography.resolutionStatus') !== 'resolved') fail('audit-geographic-proof');
          outcome = 'completed';
        }
      }
      tx.update(pRef, { auditNext: p.auditNext + 1, [outcome]: p[outcome] + 1 }); return { state: 'processing' };
    });
    steps++; if (result.state !== 'processing') return { ...result, steps };
  }
  return { state: 'processing', steps };
}
export async function finishGeographyTransition(db, plan, catalogue) {
  target(db); validateGeographyCatalogue(catalogue, plan);
  return db.runTransaction(async tx => { await checkedControl(tx, db, plan, ['active', 'paused']);
    const ref = headerRef(db, plan), h = headerData(await tx.get(ref), plan, catalogue);
    if (h.queuedPages !== h.pageCount || h.auditedPages !== h.pageCount) fail('audit-incomplete');
    if (h.state !== 'complete') tx.update(ref, { state: 'complete' }); return { state: 'complete', pageCount: h.pageCount };
  });
}
