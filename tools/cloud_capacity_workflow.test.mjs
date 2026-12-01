import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createCapacityWorkflow } from './cloud_capacity_workflow.mjs';
import { testCapacityManifest, testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { capacitySchedule, capacityViewerId } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

function fixture(t) {
  const manifest = testCapacityManifest({ sessions: 100 }), file = resolve(testCapacityFolder(t), 'workflow.json');
  const fixtures = Array.from({ length: 200 }, (_, i) => ({ id: hash('fixture-' + i) }));
  const rows = fixtures.map(({ id }, i) => ({ id, bodyVersion: hash('body-' + i), selectionVersion: hash('selection-' + i),
    frozenContentHash: hash('content-' + i), read: false, distanceKm: i / 1000, state: { expiresAt: 1800000000000 } }));
  let now = 1796000000000, workflow, epoch = 0, uploaded = false, firstPreparing = false, loseChild = false;
  const pages = new Map(), calls = [];
  const identity = { get: async () => ({ serverIssuedSeconds: Math.floor(now / 1000) }) };
  const bodyPage = (uid, offset, currentEpoch, bodies = []) => {
    const token = `body-${uid}-${currentEpoch}-${offset}`;
    const page = { project: manifest.projectId, uid, token, movementToken: 'movement-' + currentEpoch,
      rows: rows.slice(offset, offset + 50), bodies };
    pages.set(token, page); return page;
  };
  async function invoke(action) {
    calls.push(structuredClone(action)); now += 20; const d = action.data; let reply;
    if (action.endpoint === 'getReadStatePage') reply = { version: 1, revision: uploaded ? 1 : 0, items: [], next: null };
    else if (action.endpoint === 'syncReadBatch') { uploaded = true; reply = { version: 1, items: d.items.map(row => ({ shoutId: row.shoutId, status: 'accepted' })) }; }
    else if (action.endpoint !== 'getFeedPage') reply = { confirmed: true };
    else if (d.mode === 'presentation') reply = { version: 2, state: 'ready', next: null, bodyPage: bodyPage(action.viewer, 0, 0) }; // cleared below
    else if (d.mode === 'movement-state') reply = { version: 1, state: 'movement-state', baseline: 'moved', rows: d.ids.map(id => ({ id, distanceKm: .1 })) };
    else if (d.mode === 'complete') {
      const page = pages.get(d.token); assert(page);
      reply = { version: 2, bodyPage: { ...page, bodies: d.missing.map(id => ({ id, bodyVersion: rows.find(row => row.id === id).bodyVersion, body: { title: 'DO-NOT-PERSIST-BODY', text: 'DO-NOT-PERSIST-BODY' } })) } };
    } else {
      if (!d.cursor && d.mode !== 'recenter') epoch++;
      let offset = d.cursor ? Number(d.cursor.split(':')[1]) : 0;
      if (firstPreparing && !d.cursor && !d.mode) { firstPreparing = false; reply = { version: 2, state: 'preparing', next: 'cursor:0' }; }
      else {
        const bodies = d.cold ? rows.slice(offset, offset + 50).map(row => ({ id: row.id, bodyVersion: row.bodyVersion, body: { title: 'DO-NOT-PERSIST-BODY' } })) : [];
        reply = { version: 2, state: 'ready', baseline: d.mode === 'recenter' ? 'moved' : 'baseline-' + epoch,
          next: offset + 50 < rows.length ? 'cursor:' + (offset + 50) : null, bodyPage: bodyPage(action.viewer, offset, epoch, bodies) };
      }
    }
    if (d.mode === 'presentation') { reply.bodyPage.rows = []; reply.bodyPage.bodies = []; }
    const result = await workflow.onResult(action, reply);
    if (loseChild && action.id.includes('/continuation/')) { loseChild = false; throw Error('lost-after-child-journal'); }
    return { result };
  }
  const options = { identity, fixtures, invoke, clock: () => now, wait: async ms => { now += ms; } };
  workflow = createCapacityWorkflow(manifest, file, options);
  return { manifest, file, rows, calls, fixtures, options, workflow, invoke,
    reopen() { workflow = createCapacityWorkflow(manifest, file, options); this.workflow = workflow; return workflow; },
    prepareOnce() { firstPreparing = true; },
    loseChildOnce() { loseChild = true; },
  };
}

test('one actual API sequence builds four pages,32 uploads, warm refresh and four movement calls without persisting bodies', async t => {
  const f = fixture(t), events = capacitySchedule(f.manifest).filter(row => row.viewer === 0);
  f.prepareOnce();
  for (const event of events) {
    const data = await f.workflow.payload(event);
    await f.invoke({ ...event, data, viewer: capacityViewerId(f.manifest, event.viewer) });
  }
  assert.equal(f.workflow.summary().completed, events.length); assert.equal(f.workflow.summary().additionalFollowups, 2);
  assert.deepEqual(f.calls.filter(row => row.phase === 'movement').map(row => row.data.mode), ['recenter', 'complete', 'movement-state', 'movement-state']);
  assert.equal(f.calls.find(row => row.endpoint === 'syncReadBatch').data.items.length, 32);
  const journal = readFileSync(f.file, 'utf8') + readFileSync(f.file + '.viewer-0.json', 'utf8');
  for (const text of ['DO-NOT-PERSIST-BODY', 'Synthetic capacity comment.', 'Synthetic measured publication', 'Synthetic capacity report.']) assert(!journal.includes(text));
});

test('one viewer checkpoint never rewrites another viewer or accepts a mismatched offer', async t => {
  const f = fixture(t), events = capacitySchedule(f.manifest);
  const first = events.find(row => row.viewer === 0 && row.phase === 'startup-root');
  await f.invoke({ ...first, viewer: capacityViewerId(f.manifest, 0), data: await f.workflow.payload(first) });
  const before = readFileSync(f.file + '.viewer-0.json', 'utf8');
  const second = events.find(row => row.viewer === 1 && row.phase === 'startup-root');
  await f.invoke({ ...second, viewer: capacityViewerId(f.manifest, 1), data: await f.workflow.payload(second) });
  assert.equal(readFileSync(f.file + '.viewer-0.json', 'utf8'), before);
  await assert.rejects(f.workflow.payload({ ...first, viewer: 1 }), /event-required/);
  assert.equal(f.reopen().summary().viewers, 2);
});

test('restart after a durable child reply reuses its original snapshot and does not send the child again', async t => {
  const f = fixture(t), event = capacitySchedule(f.manifest).find(row => row.viewer === 0 && row.phase === 'start');
  f.prepareOnce(); f.loseChildOnce();
  const action = { ...event, viewer: capacityViewerId(f.manifest, 0), data: await f.workflow.payload(event) };
  await assert.rejects(f.invoke(action), /lost-after-child-journal/);
  assert.equal(f.calls.filter(row => row.id.includes('/continuation/')).length, 1);
  f.reopen(); const result = await f.invoke(action);
  assert.equal(result.result.state, 'ready'); assert.equal(result.result.bodyPage.rows.length, 50);
  assert.equal(f.calls.filter(row => row.id.includes('/continuation/')).length, 1);
  assert.equal(f.workflow.summary().completed, 1);
});

test('reopened workflow preserves timed mutation identity/payload and completed state; foreign body scope is rejected', async t => {
  const f = fixture(t), event = capacitySchedule(f.manifest).find(row => row.viewer === 0 && row.phase === 'publication');
  const first = await f.workflow.payload(event); f.reopen(); const second = await f.workflow.payload(event);
  assert.deepEqual(second, first); assert.match(first.idempotencyKey, /^op1_[0-9]+_[a-f0-9]{32}$/);
  const start = capacitySchedule(f.manifest).find(row => row.viewer === 0 && row.phase === 'start');
  const data = await f.workflow.payload(start);
  await assert.rejects(f.workflow.onResult({ ...start, data, viewer: capacityViewerId(f.manifest, 0) }, {
    version: 2, state: 'ready', bodyPage: { project: 'shoutout-dev-46c81', uid: 'other', rows: [], bodies: [] } }), /scope-mismatch/);
});
