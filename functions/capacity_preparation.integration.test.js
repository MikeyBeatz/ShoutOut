import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Firestore } from 'firebase-admin/firestore';
import { capacityFixture } from './capacity_current_lab.js';
import { observeArchiveIdentity } from './archive_identity.js';
import { createShoutOperation } from './create_shout.js';
import { createCommentOperation } from './create_comment.js';
import { createContentReportOperation } from './create_content_report.js';
import { toggleShoutReactionOperation } from './toggle_shout_reaction.js';
import { toggleShoutSaveOperation } from './toggle_shout_save.js';
import { operationTestKey } from './test_helpers.js';
import { readContentHash } from './read_sync_blocks.js';
import { testCapacityManifest, testCapacityAdapter } from '../tools/cloud_capacity_test_helpers.mjs';
import { createCapacityEmulatorStore, createCapacityOperator, planCapacityInstallation } from '../tools/cloud_capacity_operator.mjs';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const db = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (db) await db.terminate(); });

test('prepared operator uses real Firestore transactions for restart, concurrent steps, inventory and cleanup', { skip: !enabled }, async () => {
  const manifest = testCapacityManifest({ sessions: 100 }), plan = planCapacityInstallation(manifest), store = await createCapacityEmulatorStore(manifest);
  try {
    const first = createCapacityOperator(plan, manifest, { store: store.capability });
    await first.step('install');
    const next = createCapacityOperator(plan, manifest, { store: store.capability });
    await Promise.all([first.step('install'), next.step('install')]);
    assert.equal((await next.inventory()).complete, true);
    await next.step('cleanup'); await Promise.all([first.step('cleanup'), next.step('cleanup')]);
    assert.equal((await next.inventory()).present, 0);
    await assert.rejects(first.step('install'), /terminal/);
  } finally { await store.close(); }
});

test('all8 callable contracts traverse owned HTTP into current emulator stack with3 generations and archive', { skip: !enabled }, async t => {
  const f = await capacityFixture(db, t, { count: 2, actors: 2 }), observedEndpoints = new Set();
  const manifest = testCapacityManifest({}, { reads: 50000, writes: 2250, cpuMillis: 15000, gibMillis: 7500 });
  const actors = [f.viewer, f.author];
  const handler = async (endpoint, data, viewer) => {
    observedEndpoints.add(endpoint); const uid = actors[viewer.endsWith('_0') ? 0 : 1]; f.now += 1100;
    if (endpoint === 'getFeedPage') return f.step(data, uid);
    if (endpoint === 'getReadStatePage') return f.read('download', data, uid);
    if (endpoint === 'syncReadBatch') return f.read('upload', data, uid);
    const request = f.request(uid, data);
    let runtime;
    if (['createShout', 'createComment'].includes(endpoint)) {
      const observed = await observeArchiveIdentity(request, f.identity, f.auth);
      runtime = f.runtime({ userId: uid, accountKey: observed.accountKey });
    } else runtime = f.runtime();
    const operation = { createShout: createShoutOperation, createComment: createCommentOperation,
      toggleShoutReaction: toggleShoutReactionOperation, toggleShoutSave: toggleShoutSaveOperation, createContentReport: createContentReportOperation }[endpoint];
    return operation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter });
  };
  const client = await testCapacityAdapter(t, { manifest, handler, fault: (endpoint, _, attempt) => endpoint === 'createShout' && attempt === 1 ? 'after' : null });
  const row = f.rows[0], keys = new Map(), key = name => {
    if (!keys.has(name)) keys.set(name, operationTestKey('capacity-prep-' + row.id + '-' + name, f.clock())); return keys.get(name);
  };
  const invoke = (endpoint, data) => client.adapter.invoke({ id: endpoint, endpoint, data, viewer: client.viewer(0) });
  f.meter.reset();
  const page = await invoke('getFeedPage', { context: f.filters, cold: true }); assert.equal(page.result.state, 'ready');
  await invoke('syncReadBatch', { items: [{ shoutId: row.id, contentHash: readContentHash(row.title, row.text), expiresAt: row.expiresAt.toMillis() }] });
  assert.equal((await invoke('getReadStatePage', { knownRevision: 0 })).result.items.length, 1);
  await invoke('toggleShoutReaction', { shoutId: row.id, button: 'like', idempotencyKey: key('reaction') });
  await invoke('toggleShoutSave', { shoutId: row.id, idempotencyKey: key('save') });
  await invoke('createComment', { shoutId: row.id, text: 'Synthetic capacity preparation', idempotencyKey: key('comment') });
  await invoke('createContentReport', { targetType: 'shout', shoutId: row.id, reason: 'Synthetic capacity preparation report', idempotencyKey: key('report') });
  const publication = await invoke('createShout', { title: 'Synthetic prep', text: 'Local only.', categories: ['Dotaz'], durationMinutes: 1440,
    location: f.point, idempotencyKey: key('publish') });
  const saved = await db.doc('shouts/' + publication.result.shoutId).get(); assert.ok(saved.exists); assert.ok(saved.get('contentArchiveKey'));
  assert.equal(observedEndpoints.size, 8);
  const metrics = f.meter.snapshot();
  assert.ok(metrics.readUnits <= client.bank.state.totals.reads); assert.ok(metrics.attemptedWrites <= client.bank.state.totals.writes);
  assert.equal(client.bank.state.operations.createShout.attempts, 2);
  const second = await invoke('createShout', { title: 'Synthetic prep', text: 'Local only.', categories: ['Dotaz'], durationMinutes: 1440,
    location: f.point, idempotencyKey: key('publish') });
  assert.equal(second.replayed, true);
});
