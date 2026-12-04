// Server-only, bounded ownership of the two active promo Shouts of a company.
// Activation and the three bootstrap query indexes are a separate rollout.
import { Filter, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { businessPromoDeploymentProfile } from './business_promo_deployment.js';

export const businessPromoLimitConfiguration = businessPromoDeploymentProfile();
const writers = new WeakSet(), transactionContexts = new WeakMap();
const check = (ok, code) => { if (!ok) throw new Error(code); };
const identifier = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('/');
export const businessPromoStatePath = uid => { check(identifier(uid), 'invalid-business-promo-author'); return `businessProfiles/${uid}/serverState/promo`; };
export function bindBusinessPromoWriter(writer) {
  check(writer && typeof writer.prepare === 'function' && typeof writer.prepareBatch === 'function', 'invalid-business-promo-writer');
  writers.add(writer); return writer;
}
export const isBusinessPromoWriter = writer => writers.has(writer);
export const isBusinessPromo = data => data?.businessHighlighted === true || data?.businessSpotlight === true ||
  data?.businessPromotion === 'highlighted' || data?.businessPromotion === 'spotlight';
const until = data => data?.expiresAt instanceof Timestamp ? Math.min(data.expiresAt.toMillis(),
  data.publicUntil instanceof Timestamp ? data.publicUntil.toMillis() : Infinity) : null;
const signature = data => !isBusinessPromo(data) ? null : JSON.stringify([data.authorId, data.status, until(data)]);
const active = (data, now) => isBusinessPromo(data) && data.status === 'active' && until(data) !== null && until(data) > now;
const comparable = slots => JSON.stringify(slots.map(row => [row.shoutId, row.expiresAt.toMillis()]).sort((a, b) => a[0].localeCompare(b[0])));

export function businessPromoBootstrapQueries(db, uid, now) {
  return [['businessHighlighted', 'highlighted'], ['businessSpotlight', 'spotlight']].map(([field, legacy]) =>
    db.collection('shouts').where('authorId', '==', uid).where('status', '==', 'active')
      .where(Filter.or(Filter.where(field, '==', true), Filter.where('businessPromotion', '==', legacy)))
      .where('expiresAt', '>', now).orderBy('expiresAt', 'asc').limit(3));
}

export async function prepareBusinessPromoSlots(tx, db, changes, { clock = () => new Date() } = {}) {
  check(Array.isArray(changes) && changes.length <= 50 && typeof clock === 'function', 'invalid-business-promo-plan');
  const grouped = new Map();
  for (const change of changes) {
    if (signature(change.before) === signature(change.after)) continue;
    check(identifier(change.id), 'invalid-business-promo-shout');
    for (const data of [change.before, change.after]) if (isBusinessPromo(data)) {
      check(identifier(data.authorId), 'invalid-business-promo-author');
      if (!grouped.has(data.authorId)) grouped.set(data.authorId, new Map());
      grouped.get(data.authorId).set(change.id, change);
    }
  }
  let reads = 0, bootstrapQueries = 0, bootstrapDocuments = 0, applied = false;
  const edits = [];
  if (grouped.size) {
    let context = transactionContexts.get(tx);
    if (!context) {
      const date = clock(); check(date instanceof Date && Number.isSafeInteger(date.getTime()) && date.getTime() >= 0, 'invalid-business-promo-clock');
      context = { now: Timestamp.fromDate(date), touched: new Set() }; transactionContexts.set(tx, context);
    }
    const now = context.now, nowMs = now.toMillis(), touched = context.touched;
    for (const [uid, byId] of grouped) {
      // Callers combine same-author changes with prepareBatch. Separate plans
      // could otherwise overwrite each other's registry snapshots in one tx.
      check(!touched.has(uid), 'duplicate-business-promo-author-plan'); touched.add(uid);
      const ref = db.doc(businessPromoStatePath(uid)), snapshot = await tx.get(ref); reads++;
      const acquisition = [...byId.values()].some(change => change.after?.authorId === uid && active(change.after, nowMs) &&
        (change.before?.authorId !== uid || !active(change.before, nowMs)));
      let slots = new Map(), complete = true, original = [];
      if (snapshot.exists) {
        const data = snapshot.data();
        check(data?.v === 1 && data.authorId === uid && Array.isArray(data.slots) && data.slots.length <= 2 &&
          new Set(data.slots.map(row => row.shoutId)).size === data.slots.length && data.slots.every(row =>
            identifier(row.shoutId) && row.expiresAt instanceof Timestamp), 'invalid-business-promo-state');
        original = data.slots; slots = new Map(original.filter(row => row.expiresAt.toMillis() > nowMs).map(row => [row.shoutId, row]));
      }
      if (acquisition) {
        // Always recheck acquisition against sources, even with an existing
        // fence: an off-period must never make an old registry authoritative.
        slots = new Map();
        for (const query of businessPromoBootstrapQueries(db, uid, now)) {
          const page = await tx.get(query); bootstrapQueries++; bootstrapDocuments += page.size; reads += Math.max(1, page.size);
          // A full bounded page is only a lower bound. Never persist its
          // post-release remainder as a supposedly complete two-slot state.
          if (page.size === 3) complete = false;
          for (const doc of page.docs) if (active(doc.data(), nowMs)) {
            check(doc.data().authorId === uid, 'invalid-business-promo-bootstrap-author');
            slots.set(doc.id, { shoutId: doc.id, expiresAt: Timestamp.fromMillis(until(doc.data())) });
          }
        }
      } else if (!snapshot.exists) continue; // release never manufactures a truncated legacy registry
      for (const [id, change] of byId) {
        slots.delete(id);
        if (change.after?.authorId === uid && active(change.after, nowMs)) {
          slots.set(id, { shoutId: id, expiresAt: Timestamp.fromMillis(until(change.after)) });
        } else if (change.after?.authorId === uid && isBusinessPromo(change.after) && change.after.status === 'active')
          check(until(change.after) !== null, 'invalid-business-promo-expiry');
      }
      if (acquisition && (!complete || slots.size > 2)) throw new HttpsError('resource-exhausted', 'business-promo-active-limit');
      if (!complete || slots.size > 2) continue; // release is allowed; next acquisition rechecks the full bounded frontier
      const next = [...slots.values()].sort((a, b) => a.shoutId.localeCompare(b.shoutId));
      if (snapshot.exists && next.length === 0) edits.push({ ref, remove: true });
      else if (next.length && (acquisition || !snapshot.exists || comparable(original) !== comparable(next)))
        edits.push({ ref, data: { v: 1, authorId: uid, slots: next, updatedAt: now } });
    }
  }
  return { reads, bootstrapQueries, bootstrapDocuments, writes: edits.length, apply() {
    check(!applied, 'business-promo-plan-already-applied'); applied = true;
    for (const edit of edits) { if (edit.remove) tx.delete(edit.ref); else tx.set(edit.ref, edit.data); }
  } };
}
