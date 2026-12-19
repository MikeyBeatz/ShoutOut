import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRegistrationGuardReadWait, waitRegistrationGuardWorkers, assertRegistrationGuardWorkerReadiness,
  assertRegistrationGuardClientReadiness} from './registration_guard_preparation.mjs';
import {observeRegistrationGuardMaintenance} from './registration_guard_workers.mjs';
import {registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
const revision = 'resumeaccountdeletionjobsdev-00035-test';
const plan = {digest: 'a'.repeat(64), createdAt: 1000};
test('a client may remain unconfirmed during preparation but must acknowledge before activation within the same window', () => {
  const window = {plan: {createdAt: 1000, expiresAt: 1801000}, clientReadyAt: null}, original = JSON.stringify(window);
  assert.equal(assertRegistrationGuardClientReadiness(window, 1000, false), true);
  assert.throws(() => assertRegistrationGuardClientReadiness(window, 1000), /client-not-ready/);
  assert.equal(JSON.stringify(window), original);
  const ready = {...window, clientReadyAt: 2000};
  assert.equal(assertRegistrationGuardClientReadiness(ready, 2000), true);
  assert.equal(assertRegistrationGuardClientReadiness(ready, 1800999), true);
  assert.equal(ready.plan.expiresAt, window.plan.expiresAt, 'acknowledgement never renews the technical window');
  for (const now of [999, 1801000, NaN, 2000.5]) {
    assert.throws(() => assertRegistrationGuardClientReadiness(ready, now), /client-not-ready/);
    assert.throws(() => assertRegistrationGuardClientReadiness(window, now, false), /client-not-ready/);
  }
  for (const clientReadyAt of [undefined, 999, 2001, NaN, 2000.5, '2000']) {
    assert.throws(() => assertRegistrationGuardClientReadiness({...window, clientReadyAt}, 2000), /client-not-ready/);
  }
  assert.throws(() => assertRegistrationGuardClientReadiness({plan: window.plan}, 2000, false), /client-not-ready/);
});
function fixture() {
  let now = 1000, checks = 0;const delays = [], events = [];
  const wait = createRegistrationGuardReadWait({expiresAt: 1801000, clock: () => now, check: async () => {checks++;},
    pause: async delay => {delays.push(delay);now += delay;}, observe: async event => events.push(event)});
  const body = {planDigest: plan.digest, ready: true, workers: [{name: 'resumeAccountDeletionJobsDev', revision}], drain: {validated: true}};
  const proof = {...body, digest: digest(body)};
  const maintenance = response => observeRegistrationGuardMaintenance({plan, revision, send: async () => response});
  const good = {status: 200, body: {entries: [{timestamp: new Date(2000).toISOString(), resource: {labels: {service_name: 'resumeaccountdeletionjobsdev', revision_name: revision}},
    jsonPayload: {message: 'account-deletion-job-recovery', registrationWorkBudget: 16, registrationScanned: 0, registrationRemoved: 0}}]}};
  return {wait, delays, events, proof, maintenance, good, advance: ms => now += ms, checks: () => checks, now: () => now};
}
test('waiting for maintenance does not repeat the successful full source/IAM proof', async () => {
  const f = fixture();let inspections = 0, reads = 0;
  const row = await waitRegistrationGuardWorkers({plan, wait: f.wait, inspect: async () => {inspections++;return f.proof;},
    maintenance: () => f.maintenance(++reads < 4 ? {status: 200, body: {}} : f.good)});
  assert.equal(inspections, 1);assert.equal(reads, 4);assert.deepEqual(f.delays, [20000, 20000, 20000]);
  assertRegistrationGuardWorkerReadiness(row, plan, f.proof);
});
test('only real read failures allow two bounded retries with 30/60s and safe diagnostics', async () => {
  const f = fixture();let reads = 0;
  const result = await f.wait.read(() => f.maintenance(++reads <= 2 ? {status: reads === 1 ? 429 : 503, body: {}} : f.good));
  assert(result.observed);assert.equal(reads, 3);assert.deepEqual(f.delays, [30000, 60000]);
  assert.deepEqual(f.events.map(row => [row.status, row.attempt, row.operation]), [[429, 1, 'maintenance-log'], [503, 2, 'maintenance-log']]);
  await assert.rejects(f.wait.read(() => f.maintenance({status: 429, body: {}})), /http-429/);
  assert.equal(f.delays.length, 2, 'retry budget is shared, not reset by each successful operation');
});
test('Retry-After is respected without extending the original deadline', async () => {
  const f = fixture();let reads = 0;
  await f.wait.read(() => f.maintenance(++reads === 1 ? {status: 429, retryAfterMs: 45000, body: {}} : f.good));
  assert.deepEqual(f.delays, [45000]);
  f.advance(1750000);
  await assert.rejects(f.wait.read(() => f.maintenance({status: 503, body: {}})), /read-wait-exceeds-window/);
  assert.deepEqual(f.delays, [45000]);
});
test('mutation failures, bad selectors, forbidden reads, malformed payload and forged retry errors stop immediately', async () => {
  for (const operation of [() => {throw Error('registration-deployment-unconfirmed');},
    () => {throw Object.assign(Error('registration-workers-maintenance-log-http-429'), {registrationReadFailure: {status: 429}});},
    () => fixture().maintenance({status: 400, body: {}}), () => fixture().maintenance({status: 403, body: {}}),
    () => fixture().maintenance({status: 200, body: {entries: 'bad'}})]) {
    const f = fixture();await assert.rejects(f.wait.read(operation));assert.deepEqual(f.delays, []);
  }
});
test('STOP or source drift during a wait blocks the next read, without any mutation callback', async () => {
  let now = 1000, stopped = false, calls = 0;
  const f = fixture(), wait = createRegistrationGuardReadWait({expiresAt: 100000, clock: () => now,
    check: async () => {if (stopped) throw Error('registration-window-ownership-or-clock');}, pause: async ms => {now += ms;stopped = true;}});
  await assert.rejects(wait.read(() => {calls++;return f.maintenance({status: 429, body: {}});}), /ownership-or-clock/);
  assert.equal(calls, 1);
});
test('only pending drain conditions can repeat full proof; source or IAM mismatch never does', async () => {
  const f = fixture();let calls = 0;
  await waitRegistrationGuardWorkers({plan, wait: f.wait, inspect: async () => {if (++calls === 1) throw Error('b4-drain-traffic-not-settled');return f.proof;}, maintenance: () => f.maintenance(f.good)});
  assert.equal(calls, 2);assert.deepEqual(f.delays, [20000]);
  for (const reason of ['registration-workers-source-bytes', 'registration-workers-worker-invoker-drift', 'b4-drain-function-mismatch']) {
    const g = fixture();await assert.rejects(waitRegistrationGuardWorkers({plan, wait: g.wait, inspect: async () => {throw Error(reason);}, maintenance: async () => assert.fail()}));
    assert.deepEqual(g.delays, []);
  }
});
test('saved maintenance is tied to the exact freshly proved workers; changed revision/source/plan cannot reuse it', async () => {
  const f = fixture(), row = await waitRegistrationGuardWorkers({plan, wait: f.wait, inspect: async () => f.proof, maintenance: () => f.maintenance(f.good)});
  for (const alter of [x => x.workers[0].revision += '-changed', x => x.workers[0].sourceDigest = 'b'.repeat(64), x => x.planDigest = 'c'.repeat(64)]) {
    const changed = structuredClone(f.proof);alter(changed);delete changed.digest;changed.digest = digest(changed);
    assert.throws(() => assertRegistrationGuardWorkerReadiness(row, plan, changed), /readiness-drift/);
  }
  const changed = structuredClone(row);changed.maintenance.removed = 1;delete changed.digest;changed.digest = digest(changed);
  assert.throws(() => assertRegistrationGuardWorkerReadiness(changed, plan, f.proof), /readiness-drift/);
});
