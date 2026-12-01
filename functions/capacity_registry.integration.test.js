import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { log } from 'node:console';
import { Firestore } from 'firebase-admin/firestore';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { capacityFixture } from './capacity_current_lab.js';
import { operationTestKey } from './test_helpers.js';
import { currentLegalPolicy, preparedArchiveLegalVersion } from './legal_policy.js';
import { observeArchiveIdentity } from './archive_identity.js';
import { createShoutOperation } from './create_shout.js';
import { createCommentOperation } from './create_comment.js';
import { createContentReportOperation } from './create_content_report.js';
import { createCapacityWriteRegistry } from '../tools/cloud_capacity_registry.mjs';
import { capacityViewerId } from '../tools/cloud_capacity_core.mjs';
import { testCapacityManifest } from '../tools/cloud_capacity_test_helpers.mjs';

const enabled = process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
const db = enabled ? new Firestore({ projectId: 'shoutout-rules-test' }) : null;
after(async () => { if (db) await db.terminate(); });
test('ownership intent matches real source/comment/report IDs and archives, including a lost reply and unchanged retry', { skip: !enabled }, async t => {
  const f = await capacityFixture(db, t, { count: 1, actors: 2 });
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'capacity-registry-'));
  t.after(() => { if (!folder.startsWith(base + sep)) throw Error('unsafe-test-cleanup'); rmSync(folder, { recursive: true, force: true }); });
  const m = testCapacityManifest({ sessions: 100 }), file = resolve(folder, 'registry.json');
  const uids = [0, 1].map(i => capacityViewerId(m, i)); f.actors.push(...uids);
  await f.put(uids.flatMap(uid => [[`users/${uid}`, { nickname: 'Synthetic registry', avatarId: 'fox', avatarBackgroundStart: 'teal',
    avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' }], [`publicProfiles/${uid}`, { nickname: 'Synthetic registry', accountStatus: 'active' }],
    [`users/${uid}/legal/${currentLegalPolicy().acceptanceDocument}`, {}], [`users/${uid}/legal/acceptance_${preparedArchiveLegalVersion.replaceAll('-', '_')}`, {}]]));
  let registry = createCapacityWriteRegistry(m, file);
  const key = name => operationTestKey('registry-' + folder.split(sep).at(-1) + '-' + name, f.clock());
  const publication = { id: 'seed/0/0', endpoint: 'createShout', viewer: uids[0], data: { expectedUserId: uids[0], title: 'Synthetic registry source',
    text: 'Synthetic registry content.', categories: ['Dotaz'], durationMinutes: 1440, location: f.point, idempotencyKey: key('publish') } };
  async function invoke(action, operation) {
    registry.record(action); const request = f.request(action.viewer, action.data);
    const observed = await observeArchiveIdentity(request, f.identity, f.auth);
    const runtime = f.runtime({ userId: action.viewer, accountKey: observed.accountKey });
    return operation(request, runtime.database, f.clock, { indexWriter: runtime.indexWriter });
  }
  const first = await invoke(publication, createShoutOperation);
  registry = createCapacityWriteRegistry(m, file); // Simulate process loss before receiving the result.
  assert.deepEqual(await invoke(publication, createShoutOperation), first);
  f.now += 1100;
  await invoke({ id: 'comment/0', endpoint: 'createComment', viewer: uids[1], data: { expectedUserId: uids[1], shoutId: first.shoutId,
    text: 'Synthetic registry comment.', idempotencyKey: key('comment') } }, createCommentOperation);
  await invoke({ id: 'report/0', endpoint: 'createContentReport', viewer: uids[1], data: { expectedUserId: uids[1], shoutId: first.shoutId,
    targetType: 'shout', reason: 'Synthetic registry report.', idempotencyKey: key('report') } }, createContentReportOperation);
  for (const path of registry.snapshot().paths) assert((await db.doc(path).get()).exists, path);
  const root = await db.doc('shouts/' + first.shoutId).get(), archive = await db.doc('contentLifecycleArchive/' + root.get('contentArchiveKey')).get();
  assert.equal(archive.get('sourcePath'), 'shouts/' + first.shoutId);
  assert.equal(registry.summary().publications, 1); assert.equal(registry.summary().comments, 1); assert.equal(registry.summary().reports, 1);
  assert(!readFileSync(file, 'utf8').includes('Synthetic registry content.'));
  assert.throws(() => registry.record({ ...publication, data: { ...publication.data, text: 'changed' } }), /request-changed/);
  log('CAPACITY_OWNED_ROOT_SCHEMA ' + JSON.stringify({ roots: [...new Set([...f.meter.paths].map(path => path.split('/')[0]))].sort(),
    nested: [...new Set([...f.meter.paths].filter(path => path.split('/').length > 2).map(path => path.split('/')[0] + '/*/' + path.split('/')[2]))].sort() }));
});
