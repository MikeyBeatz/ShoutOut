import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { capacityViewerId } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { teardownCapacityAuth } from './cloud_capacity_teardown_auth.mjs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';

function fixture(t) {
  const m = testCapacityManifest({ sessions: 100 }), folder = testCapacityFolder(t), born = Date.now();
  let users = Array.from({ length: 100 }, (_, i) => { const uid = capacityViewerId(m, i); return { localId: uid, email: uid + '@example.invalid', emailVerified: true, createdAt: String(born) }; });
  const incarnations = users.map(u => ({ uid: u.localId, createdAt: u.createdAt })), calls = [], rows = new Map(); let lose = false;
  const cohort = { digest: m.digest, authIncarnations: incarnations, authProof: hash(incarnations), initialAuthEmpty: true, importAttempted: true, importAttemptedAt: born };
  const port = { request: async r => { calls.push(r); if (r.method === 'POST') { users = []; if (lose) { lose = false; throw Error('lost-delete'); } return { status: 200, data: {} }; }
    return { status: 200, data: { users } }; } };
  const escrow = { async request(proof, run) { rows.set(proof, { state: 'uncertain' }); const value = await run(); rows.get(proof).state = 'done'; return value; },
    inspect: key => rows.get(key), reconcile(key) { rows.get(key).state = 'done'; } };
  const open = () => createCapacityTeardownSession(m, port, escrow, resolve(folder, 'transport'));
  return { m, cohort, calls, file: resolve(folder, 'auth'), open, replace: value => { users = value; }, users: () => users, lose: () => { lose = true; } };
}
test('only exact cohort births are removed, and fresh empty inventory proves completion without a second batch', async t => {
  const f = fixture(t), result = await teardownCapacityAuth(f.m, f.cohort, f.open(), f.file);
  assert.equal(result.complete, true); assert.equal(result.originalCohort, 100); assert.equal(f.users().length, 0);
  await teardownCapacityAuth(f.m, f.cohort, f.open(), f.file); assert.equal(f.calls.filter(r => r.method === 'POST').length, 1);
});
test('a replaced birth or foreign account stops before deletion', async t => {
  const f = fixture(t); f.users()[0].createdAt = String(Number(f.users()[0].createdAt) + 1);
  await assert.rejects(teardownCapacityAuth(f.m, f.cohort, f.open(), f.file), /recreated/);
  assert.equal(f.calls.filter(r => r.method === 'POST').length, 0);
  const g = fixture(t); g.users()[0].email = 'foreign@example.invalid';
  await assert.rejects(teardownCapacityAuth(g.m, g.cohort, g.open(), g.file), /foreign-account/);
});
test('lost Auth deletion is resolved by observed absence; lost import requires original empty observation and timestamp', async t => {
  const f = fixture(t); f.lose();
  await assert.rejects(teardownCapacityAuth(f.m, f.cohort, f.open(), f.file), /lost-delete/);
  assert.equal((await teardownCapacityAuth(f.m, f.cohort, f.open(), f.file)).complete, true);
  assert.equal(f.calls.filter(r => r.method === 'POST').length, 1);
  const g = fixture(t); delete g.cohort.authIncarnations; delete g.cohort.authProof;
  assert.equal((await teardownCapacityAuth(g.m, g.cohort, g.open(), g.file)).complete, true);
  const h = fixture(t); delete h.cohort.authIncarnations; delete h.cohort.initialAuthEmpty;
  await assert.rejects(teardownCapacityAuth(h.m, h.cohort, h.open(), h.file), /import-proof/);
});
