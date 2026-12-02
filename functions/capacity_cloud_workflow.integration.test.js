import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { log } from 'node:console';
import { createHmac } from 'node:crypto';
import { feedCursorCodec } from './feed_cursor.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { Firestore } from 'firebase-admin/firestore';
import { capacityFixture } from './capacity_current_lab.js';
import { getFeedDeltaOperation } from './feed_delta.js';
import { createReadSyncRuntime } from './read_sync_runtime.js';
import { createArchiveIdentityRuntime, observeArchiveIdentity } from './archive_identity.js';
import { createShoutOperation } from './create_shout.js';
import { createCommentOperation } from './create_comment.js';
import { createContentReportOperation } from './create_content_report.js';
import { toggleShoutReactionOperation } from './toggle_shout_reaction.js';
import { toggleShoutSaveOperation } from './toggle_shout_save.js';
import { createCapacityWorkGuard, installCapacityRpcMeter } from './capacity_work_guard.js';
import { createCapacityWorkflow } from '../tools/cloud_capacity_workflow.mjs';
import { capacitySchedule, capacityViewerId } from '../tools/cloud_capacity_core.mjs';
import { testCapacityManifest } from '../tools/cloud_capacity_test_helpers.mjs';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const raw = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (raw) await raw.terminate(); });

test('real workflow/core composition:200 sources/100 authors, pages,32 reads, movement and mutations', { skip: !enabled }, async t => {
  const f = await capacityFixture(raw, t, { count: 200, actors: 100, authors: 100, hashedIds: true });
  // The actual isolated installer intentionally has no provider control/job.
  // Do not let the general-purpose lab's extra control hide that difference.
  await raw.doc('geographyControl/current').delete();
  await f.put([['capacityWorkload/current', { v: 1, published: 200, comments: 0, reports: 0 }]]);
  const sdk = new Firestore({ projectId: 'shoutout-rules-test' }); installCapacityRpcMeter(sdk); t.after(() => sdk.terminate());
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'capacity-workflow-'));
  t.after(() => { if (!folder.startsWith(base + sep)) throw Error('unsafe-test-cleanup'); rmSync(folder, { recursive: true, force: true }); });
  const manifest = testCapacityManifest({ sessions: 100 }), uid = capacityViewerId(manifest, 0), metrics = [];
  let workflow;
  async function invoke(action) {
    f.now += 1100;
    const work = createCapacityWorkGuard(sdk, action.endpoint, { allowEmulator: true, datasetLimits: true });
    // Owned test bridge maps the private cohort identity to the emulator actor;
    // actual server proofs remain opaque and are verified by the real cores.
    const request = f.request(f.viewer, { ...action.data, expectedUserId: f.viewer });
    let reply;
    try { reply = await work.run(async () => {
      if (action.endpoint === 'getFeedPage') return getFeedDeltaOperation(request, work.db, { key: f.key, enabled: true, clock: f.clock,
        readOrdering: { maxBlockReads: 256 }, newsEnabled: true, newsRuntimeEnabled: true, recenterEnabled: true,
        consolidateAuthorChecks: true, compactResponsesEnabled: true });
      if (action.endpoint === 'getReadStatePage' || action.endpoint === 'syncReadBatch') return createReadSyncRuntime(work.db, { key: f.key, clock: f.clock })[action.endpoint === 'syncReadBatch' ? 'upload' : 'download'](request);
      const identity = createArchiveIdentityRuntime(work.db, { enabled: true, key: f.key, clock: f.clock }); let author = null;
      if (['createShout', 'createComment'].includes(action.endpoint)) {
        const proof = await observeArchiveIdentity(request, identity, f.auth); author = { userId: f.viewer, accountKey: proof.accountKey };
      }
      const runtime = f.runtime(author, work.db, identity);
      return ({ createShout: createShoutOperation, createComment: createCommentOperation, createContentReport: createContentReportOperation,
        toggleShoutReaction: toggleShoutReactionOperation, toggleShoutSave: toggleShoutSaveOperation })[action.endpoint](request, runtime.database, f.clock, { indexWriter: runtime.indexWriter });
    }); } catch (error) {
      if (request.data.mode === 'movement-state') {
        const codec = purpose => feedCursorCodec({ key: createHmac('sha256', f.key).update(`shoutout-b4-${purpose}-v1`).digest() });
        const scope = { uid: f.viewer, project: raw.projectId, now: f.now };
        const source = codec('body').decode(request.data.token, scope).context, target = codec('movement').decode(request.data.movementToken, scope).context;
        log('CAPACITY_WORKFLOW_DIAGNOSTIC ' + JSON.stringify({
          sourceStarted: source.startedAt, targetStarted: target.startedAt, sourceExpires: source.expiresAt, targetExpires: target.expiresAt,
          readTimeEqual: JSON.stringify(source.snapshot.readTime) === JSON.stringify(target.snapshot.readTime),
          comparison: ['radiusKm', 'order', 'category', 'now', 'readPolicy', 'readRevision'].map(key => ({ key, source: source.snapshot.context[key], target: target.snapshot.context[key] })),
        }));
      }
      throw error;
    } finally { for (const path of work.paths) f.meter.paths.add(path); }
    metrics.push({ endpoint: action.endpoint, ...work.metrics() });
    if (reply.bodyPage) reply = { ...reply, bodyPage: { ...reply.bodyPage, project: manifest.projectId, uid } };
    return { result: await workflow.onResult(action, reply) };
  }
  workflow = createCapacityWorkflow(manifest, resolve(folder, 'workflow.json'), { fixtures: f.rows, invoke,
    identity: { get: async () => ({ serverIssuedSeconds: Math.floor(f.now / 1000) }) }, clock: () => f.now,
    wait: async millis => { f.now += millis; } });
  const events = capacitySchedule(manifest).filter(row => row.viewer === 0);
  for (const event of events) await invoke({ ...event, viewer: uid, data: await workflow.payload(event) });
  assert.equal(workflow.summary().completed, events.length); assert.equal(workflow.summary().additionalFollowups, 1);
  assert.equal((await raw.doc(`users/${f.viewer}/readState/current`).get()).get('revision'), 1);
  assert.equal((await raw.doc('capacityWorkload/current').get()).get('published'), 201);
  log('CAPACITY_REAL_WORKFLOW ' + JSON.stringify({ ...workflow.summary(), requests: metrics.length,
    reservedReads: metrics.reduce((n, row) => n + row.wireReadUnits, 0), writes: metrics.reduce((n, row) => n + row.wireWrites, 0),
    excludes: 'No cloud identity, billing, latency or capacity claim; owned emulator identity mapping.' }));
});
