// Two real-client publications only. This tool never seeds or deletes content.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonical } from './feed_block_index.js';
import { validateLifecycleArchive } from './content_lifecycle.js';
import { requireEligibleActor } from './callable_security.js';
const names = ['Bright_Otter_182', 'TestBusiness'], day = 86400000;
const hash = value => createHash('sha256').update(canonical(value)).digest('hex');
const stamp = t => [t.seconds, t.nanoseconds];
const same = (a, b) => canonical(a) === canonical(b);
const request = uid => ({ auth: { uid, token: { email: 'fixture@example.test', email_verified: true } }, app: { appId: 'internal-read-pilot' } });
function target(db) {
  assert(db.projectId === 'shoutout-dev-46c81' || db.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080', 'read-pilot-explicit-target');
}
export function validateReadPilot(db, plan) {
  target(db); const { digest, ...body } = plan ?? {};
  assert.equal(digest, hash(body), 'read-pilot-digest'); assert.equal(plan.projectId, db.projectId);
  assert.equal(plan.v, 1); assert(/^mvp-readopt-[a-z0-9-]{8,45}$/.test(plan.runId));
  assert(Number.isSafeInteger(plan.plannedAt) && plan.plannedAt > 0);
  assert.deepEqual(plan.actors.map(a => a.nickname), names); assert.equal(new Set(plan.actors.map(a => a.uid)).size, 2);
  assert(plan.actors.every(a => /^[A-Za-z0-9_-]{1,128}$/.test(a.uid)));
  assert.deepEqual(plan.slots, names.map((_, i) => ({ label: i ? 'B' : 'A', authorId: plan.actors[i].uid,
    title: `MVP readopt ${i ? 'B' : 'A'} ${plan.runId.slice(-8)}`, text: 'Synthetic DEV read optimization pilot. Remove after verification.', duration: day })));
  assert(plan.originals.length <= 50 && plan.requests.length <= 50);
  return plan;
}
export async function assertReadPilotBaseline(db, plan) {
  validateReadPilot(db, plan);
  return db.runTransaction(async tx => {
    const [control, marker] = await tx.getAll(db.doc('feedIndexControl/current'), db.doc(`feedIndexGenerations/${plan.generation}`));
    assert(same(control.data(), plan.control) && same(stamp(marker.createTime), plan.incarnation), 'read-pilot-generation-drift');
    const originals = [...plan.originals.map(r => ['shouts', r]), ...plan.requests.map(r => ['accountDeletionRequests', r])];
    const docs = originals.length ? await tx.getAll(...originals.map(([collection, row]) => db.doc(`${collection}/${row.id}`)), { fieldMask: [] }) : [];
    assert(docs.every((doc, i) => doc.exists && same(stamp(doc.updateTime), originals[i][1].updateTime)), 'read-pilot-original-drift');
    for (const actor of plan.actors) {
      const current = await requireEligibleActor({ request: request(actor.uid), db, reader: tx, requireContentPermission: true });
      assert.equal(current.profile.nickname, actor.nickname);
    }
    return { originals: plan.originals.length, requests: plan.requests.length, cloudWrites: 0 };
  }, { readOnly: true });
}
export async function planReadPilot(db, actors, runId, clock = () => Date.now()) {
  target(db); assert.deepEqual(actors.map(a => a.nickname), names);
  const body = await db.runTransaction(async tx => {
    const control = (await tx.get(db.doc('feedIndexControl/current'))).data();
    assert(control?.mode === 'active' && control.cardReadGenerationId === 'feed-v3' || db.projectId === 'shoutout-rules-test' && control?.mode === 'active');
    const generation = control.cardReadGenerationId, marker = await tx.get(db.doc(`feedIndexGenerations/${generation}`));
    assert(marker.get('v') === 2 && marker.get('cardReady') === true && marker.get('accountRetention') === true);
    const sources = await tx.get(db.collection('shouts').select().limit(51)), requests = await tx.get(db.collection('accountDeletionRequests').select().limit(51));
    assert(sources.size <= 50 && requests.size <= 50, 'read-pilot-inventory-budget');
    return { v: 1, projectId: db.projectId, plannedAt: clock(), runId, control, generation, incarnation: stamp(marker.createTime),
      actors: actors.map(({ uid, nickname }) => ({ uid, nickname })),
      originals: sources.docs.map(d => ({ id: d.id, updateTime: stamp(d.updateTime) })), requests: requests.docs.map(d => ({ id: d.id, updateTime: stamp(d.updateTime) })),
      slots: actors.map((a, i) => ({ label: i ? 'B' : 'A', authorId: a.uid, title: `MVP readopt ${i ? 'B' : 'A'} ${runId.slice(-8)}`,
        text: 'Synthetic DEV read optimization pilot. Remove after verification.', duration: day })) };
  }, { readOnly: true });
  const result = { ...body, digest: hash(body) }; await assertReadPilotBaseline(db, result); return result;
}
async function ownedSource(db, plan, label, binding, { deleted = false } = {}) {
  const slot = plan.slots.find(s => s.label === label); assert(slot, 'read-pilot-slot');
  assert(binding && !plan.originals.some(r => r.id === binding.id), 'read-pilot-fixture-only');
  const doc = await db.doc(`shouts/${binding.id}`).get(), row = doc.data();
  assert(doc.exists && same(stamp(doc.createTime), binding.createTime), 'read-pilot-source-incarnation');
  assert(row.authorId === slot.authorId && row.title === slot.title && row.text === slot.text &&
    row.createdAt.toMillis() >= plan.plannedAt && row.expiresAt.toMillis() - row.createdAt.toMillis() === day, 'read-pilot-source-ownership');
  assert.equal(row.status, deleted ? 'deleted' : 'active', 'read-pilot-source-status');
  const archive = await db.doc(`contentLifecycleArchive/${row.contentArchiveKey}`).get();
  assert(archive.exists, 'read-pilot-archive-required'); validateLifecycleArchive(db, archive.id, archive.data());
  assert.equal(archive.get('sourcePath'), doc.ref.path);
  return { id: doc.id, authorId: row.authorId, status: row.status, archived: true,
    publicUntil: row.publicUntil.toMillis(), historyUntil: row.historyUntil.toMillis() };
}
export async function adoptReadPilot(db, plan, label, bindings = {}) {
  await assertReadPilotBaseline(db, plan); const slot = plan.slots.find(s => s.label === label); assert(slot, 'read-pilot-slot');
  const docs = await db.collection('shouts').select('authorId', 'title').limit(plan.originals.length + 3).get();
  assert(docs.size <= plan.originals.length + 2, 'read-pilot-extra-publications');
  const matches = docs.docs.filter(d => d.get('authorId') === slot.authorId && d.get('title') === slot.title);
  assert.equal(matches.length, 1, 'read-pilot-one-real-publication-required');
  const doc = matches[0], binding = { id: doc.id, createTime: stamp(doc.createTime) };
  if (bindings[label]) assert(same(binding, bindings[label]), 'read-pilot-binding-conflict');
  await ownedSource(db, plan, label, binding); return binding;
}
export async function inspectReadPilot(db, plan, bindings, { deleted = false } = {}) {
  const baseline = await assertReadPilotBaseline(db, plan);
  assert(Object.keys(bindings).every(key => ['A', 'B'].includes(key)), 'read-pilot-binding-label');
  const sources = []; for (const [label, binding] of Object.entries(bindings)) sources.push(await ownedSource(db, plan, label, binding, { deleted }));
  if (deleted) {
    assert.equal(sources.length, 2, 'read-pilot-two-fixtures-required');
    for (const row of sources) {
      assert.equal(row.historyUntil - row.publicUntil, 7 * day);
      const receipts = await db.collection('serverOperations').where('shoutId', '==', row.id).limit(51).get();
      assert(receipts.size <= 50 && receipts.docs.some(d => d.get('action') === 'deleteShout' && d.get('userId') === row.authorId && d.get('result.deleted') === true), 'read-pilot-own-deletion-receipt');
    }
  }
  return { ...baseline, sources, fixtureCount: sources.length, authMutations: 0, retentionPreserved: true };
}
