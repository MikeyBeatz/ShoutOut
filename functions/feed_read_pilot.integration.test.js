import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore } from 'firebase-admin/firestore';
import { capacityFixture } from './capacity_current_lab.js';
import { planReadPilot, validateReadPilot, adoptReadPilot, inspectReadPilot } from './feed_read_pilot.js';
import { observeArchiveIdentity } from './archive_identity.js';
import { createShoutOperation } from './create_shout.js';
import { deleteShoutOperation } from './delete_shout.js';
import { operationTestKey } from './test_helpers.js';
const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const db = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (db) await db.terminate(); });

async function fixture(t) {
  const f = await capacityFixture(db, t, { count: 2, actors: 1 });
  const actors = f.actors.map((uid, i) => ({ uid, nickname: i ? 'TestBusiness' : 'Bright_Otter_182' }));
  for (const actor of actors) await db.doc(`users/${actor.uid}`).update({ nickname: actor.nickname });
  const plan = await planReadPilot(db, actors, `mvp-readopt-lab-${f.now.toString(36)}`, () => f.now);
  const publish = async (label, suffix = '') => {
    const slot = plan.slots.find(s => s.label === label), uid = slot.authorId;
    const request = f.request(uid, { title: slot.title, text: slot.text, categories: ['Dotaz'], durationMinutes: 1440,
      location: f.point, idempotencyKey: operationTestKey(`read-pilot-${label}${suffix}`, f.clock()) });
    const observed = await observeArchiveIdentity(request, f.identity, f.auth), runtime = f.runtime({ userId: uid, accountKey: observed.accountKey });
    return createShoutOperation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter });
  };
  const remove = async (label, binding) => {
    const uid = plan.slots.find(s => s.label === label).authorId, request = f.request(uid, {
      shoutId: binding.id, idempotencyKey: operationTestKey(`read-delete-${label}`, f.clock()) });
    const runtime = f.runtime(); return deleteShoutOperation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter, authorOnly: true });
  };
  return { f, plan, publish, remove };
}
test('two actual operation publications can be adopted/replayed; own deletion preserves histories/archive/receipts', { skip: !enabled }, async t => {
  const { f, plan, publish, remove } = await fixture(t), bindings = {};
  for (const label of ['A', 'B']) {
    const created = await publish(label); bindings[label] = await adoptReadPilot(db, plan, label, bindings);
    assert.equal(created.shoutId, bindings[label].id);
    assert.deepEqual(await adoptReadPilot(db, plan, label, bindings), bindings[label]);
  }
  f.meter.reset(); const status = await inspectReadPilot(f.meter.db, plan, bindings);
  assert.equal(status.fixtureCount, 2); assert.equal(f.meter.snapshot().attemptedWrites, 0);
  await assert.rejects(inspectReadPilot(db, plan, bindings, { deleted: true }));
  for (const label of ['A', 'B']) await remove(label, bindings[label]);
  const result = await inspectReadPilot(db, plan, bindings, { deleted: true });
  assert.equal(result.fixtureCount, 2); assert.equal(result.cloudWrites, 0); assert.equal(result.retentionPreserved, true);
  assert(result.sources.every(row => row.archived && row.status === 'deleted'));
});
test('plan identity, originals, duplicate publications and replaced source incarnations stop adoption', { skip: !enabled }, async t => {
  const { f, plan, publish } = await fixture(t);
  assert.throws(() => validateReadPilot(db, { ...plan, projectId: 'shoutout-production-a1b34' }));
  const created = await publish('A'), binding = await adoptReadPilot(db, plan, 'A');
  const source = db.doc(`shouts/${created.shoutId}`), before = (await source.get()).data();
  await source.delete(); await source.set(before);
  await assert.rejects(inspectReadPilot(db, plan, { A: binding }), /incarnation/);
  await db.doc(`shouts/${f.rows[0].id}`).update({ likesCount: 1 });
  await assert.rejects(adoptReadPilot(db, plan, 'A'), /original-drift/);
});
test('unplanned extra publication cannot silently become an approved two-slot pilot', { skip: !enabled }, async t => {
  const { f, plan, publish } = await fixture(t);
  await publish('A'); await publish('B'); f.now += 121000; await publish('B', '-extra');
  await assert.rejects(adoptReadPilot(db, plan, 'B'), /extra-publications/);
});
