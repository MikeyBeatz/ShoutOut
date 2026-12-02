import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { capacityCohortRecords, installCapacityCohort, createCapacitySeed } from './cloud_capacity_cohort.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { createCapacityManifest } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { capacityManagementBinding, capacityManagementRequest, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', source = 'a'.repeat(40), n = '256947301604';
const binding = () => capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
const manifest = () => createCapacityManifest({ source, sessions: 100, projectNumber: n, appId: `1:${n}:web:` + 'b'.repeat(22), mock: false,
  bounds: liveCapacityBounds(), ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });

test('cohort has exactly100 canonical verified synthetic users,400 profile/legal creates, no passwords or source admin writes', () => {
  const rows = capacityCohortRecords(manifest());
  assert.equal(rows.length, 100); assert.equal(new Set(rows.map(row => row.uid)).size, 100);
  assert.equal(rows.flatMap(row => row.writes).length, 400);
  assert(rows.every(row => row.auth.email === row.uid + '@example.invalid' && row.auth.emailVerified && !('password' in row.auth)));
  assert(rows.flatMap(row => row.writes).every(row => row.currentDocument.exists === false && !row.update.name.includes('/shouts/')));
  assert.throws(() => capacityCohortRecords({ ...manifest(), mock: true }));
});

test('lost Auth import and lost profile commit reconcile by exact inventory without duplicate import or overwrites', async t => {
  const m = manifest(), b = binding(), file = resolve(testCapacityFolder(t), 'cohort.json');
  const docs = new Map(), calls = []; let users = [], lose = 'auth';
  const port = { async request(request) {
    calls.push(request); capacityManagementRequest(b, request.api, request.method, request.path, request.body);
    if (request.path.includes(':batchGet') && request.api === 'auth') return { status: 200, data: { users } };
    if (request.path.includes(':batchCreate')) {
      assert(request.body.users.every(row => Number.isSafeInteger(Number(row.createdAt)) && Number(row.createdAt) > 0));
      users = request.body.users.map(row => ({ ...row }));
      if (lose === 'auth') { lose = 'profiles'; throw Error('lost-auth-import'); }
      return { status: 200, data: {} };
    }
    if (request.path.endsWith('/documents:batchGet')) return { status: 200, data: request.body.documents.map(name =>
      docs.has(name) ? { found: { name, fields: docs.get(name) } } : { missing: name }) };
    if (request.path.endsWith('/documents:commit')) {
      for (const row of request.body.writes) { assert(!docs.has(row.update.name)); docs.set(row.update.name, row.update.fields); }
      if (lose === 'profiles') { lose = null; throw Error('lost-profile-commit'); }
      return { status: 200, data: {} };
    }
    throw Error('unexpected-mock');
  } };
  await assert.rejects(installCapacityCohort(m, b, port, file), /lost-auth/);
  await assert.rejects(installCapacityCohort(m, b, port, file), /lost-profile/);
  const result = await installCapacityCohort(m, b, port, file);
  assert.equal(result.phase, 'ready-for-normal-writer-seed'); assert.equal(result.contentAdminWrites, 0); assert.equal(docs.size, 400);
  assert.equal(calls.filter(row => row.path.includes(':batchCreate')).length, 1);
  assert.equal(calls.filter(row => row.path.endsWith('/documents:commit')).length, 8);
  const createdAt = users[0].createdAt; users[0].createdAt = String(Number(createdAt) + 1);
  await assert.rejects(installCapacityCohort(m, b, port, file), /auth-recreated/);
  users[0].createdAt = createdAt;
  users[0].email = 'foreign@example.invalid';
  await assert.rejects(installCapacityCohort(m, b, port, file), /incarnation-mismatch/);
});

test('seed uses200 serial normal callable publications,120s gap, stable retry and no new publication on restart', async t => {
  const m = manifest(), file = resolve(testCapacityFolder(t), 'seed.json');
  let now = Date.now(), seed, active = 0, peak = 0, calls = 0, lose = true;
  const observed = new Map(), times = new Map();
  const options = { identity: { get: async () => ({ serverIssuedSeconds: Math.floor(now / 1000) }) },
    clock: () => now, wait: async millis => { assert(millis >= 120000); now += millis; },
    invoke: async action => {
      calls++; active++; peak = Math.max(peak, active);
      try {
        const prior = observed.get(action.id); if (prior) assert.equal(hash(prior), hash(action.data));
        observed.set(action.id, action.data); times.set(action.id, now);
        await new Promise(ok => setTimeout(ok, 1));
        if (action.id === 'seed/0/0' && lose) { lose = false; throw Error('lost-source-response'); }
        return { result: await seed.onResult(action, { shoutId: hash(action.id) }) };
      } finally { active--; }
    } };
  seed = createCapacitySeed(m, file, options);
  await assert.rejects(seed.run(), /lost-source/); assert.equal(active, 0); assert.equal(calls, 1);
  seed = createCapacitySeed(m, file, options);
  const rows = await seed.run(); assert.equal(rows.length, 200); assert.equal(new Set(rows.map(row => row.id)).size, 200);
  assert.equal(peak, 1); assert.equal(calls, 201);
  for (let i = 0; i < 100; i++) assert(times.get('seed/1/' + i) - times.get('seed/0/' + i) >= 120000);
  assert.equal(seed.summary().adminContentWrites, 0);
  seed = createCapacitySeed(m, file, options); await seed.run(); assert.equal(calls, 201);
});

test('STOP during seed identity preparation sends no publication and preserves the original payload for restart', async t => {
  const m = manifest(), file = resolve(testCapacityFolder(t), 'seed-stop.json'), stop = new AbortController();
  let seed, calls = 0, tokenReads = 0, now = Date.now(); const seen = new Map();
  const options = { clock: () => now, wait: async millis => { now += millis; },
    identity: { get: async () => { tokenReads++; if (!calls && tokenReads === 1) stop.abort(); return { serverIssuedSeconds: 1796000000 }; } },
    invoke: async action => { calls++; seen.set(action.id, action.data); return seed.onResult(action, { shoutId: hash(action.id) }); } };
  seed = createCapacitySeed(m, file, options);
  await assert.rejects(seed.run(stop.signal), /seed-stopped/); assert.equal(calls, 0);
  // A new run is only a local restart test, not a bypass of the live bank STOP.
  seed = createCapacitySeed(m, file, options); await seed.run();
  assert.equal(calls, 200); assert.equal(tokenReads, 200);
  assert.equal(seen.get('seed/0/0').idempotencyKey.split('_')[1], '1796000000');
});

test('STOP after a confirmed seed publication does not start the next one', async t => {
  const m = manifest(), file = resolve(testCapacityFolder(t), 'seed-stop-after.json'), stop = new AbortController(); let seed, calls = 0;
  seed = createCapacitySeed(m, file, { identity: { get: async () => ({ serverIssuedSeconds: 1796000000 }) },
    invoke: async action => { calls++; const result = await seed.onResult(action, { shoutId: hash(action.id) }); stop.abort(); return result; } });
  await assert.rejects(seed.run(stop.signal), /seed-stopped/);
  assert.equal(calls, 1); assert.equal(seed.summary().publications, 1);
});

test('management closes only synthetic Auth client signup/deletion; foreign configuration and UID aliases are rejected', () => {
  const b = binding(), path = `/v2/projects/${p}/config?updateMask=client.permissions`;
  assert(capacityManagementRequest(b, 'auth', 'PATCH', path, { client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } }));
  for (const body of [{ client: { permissions: { disabledUserSignup: false, disabledUserDeletion: true } } }, { signIn: { anonymous: { enabled: true } } }]) {
    assert.throws(() => capacityManagementRequest(b, 'auth', 'PATCH', path, body));
  }
  for (const suffix of ['00', '01', '100', '-1']) {
    const uid = 'cap_0123456789ab_' + suffix;
    assert.throws(() => capacityManagementRequest(b, 'auth', 'POST', `/v1/projects/${p}/accounts:batchCreate`, {
      users: [{ localId: uid, email: uid + '@example.invalid', emailVerified: true }] }));
  }
});
