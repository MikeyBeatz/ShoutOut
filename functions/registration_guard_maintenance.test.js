import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRegistrationGuardMaintenance, registrationGuardMaintenanceConfiguration} from './registration_guard_maintenance.js';
import {registrationDevPolicy} from './registration_guard_profile.js';
import {runAccountMaintenanceTick} from './shout_expiration.js';

const configuration = () => ({enabled: true, policy: registrationDevPolicy({scopeId: 'dev-' + 'a'.repeat(32), keyFingerprint: 'b'.repeat(64)}),
  proof: {planDigest: 'c'.repeat(64), artifactDigest: 'd'.repeat(64), sourceCommit: 'e'.repeat(40)}});
test('default scheduled registration maintenance is disabled with no database access or timer', () => {
  const db = new Proxy({}, {get() {assert.fail('disabled integration touched database');}});
  assert.equal(registrationGuardMaintenanceConfiguration.enabled, false);assert.equal(createRegistrationGuardMaintenance(db), null);
  assert.throws(() => createRegistrationGuardMaintenance(db, {enabled: 'true'}), /enabled/);
});
test('candidate maintenance is project/proof bound, alternates queues and takes only its allocated slice', async () => {
  const calls = [], db = {projectId: 'shoutout-dev-46c81'};let now = 1000;
  const run = createRegistrationGuardMaintenance(db, configuration(), {clock: () => new Date(now), maintenance: async args => {
    calls.push(args);return {scanned: 2, removed: 1};
  }});
  assert.deepEqual(await run({maxWork: 16}), {registrationScanned: 2, registrationRemoved: 1, registrationCollection: 'receipts'});
  now += 60000;await run({maxWork: 16});assert.deepEqual(calls.map(c => c.collection), ['receipts', 'ips']);
  assert(calls.every(c => c.limit === 16 && c.enabled));
  for (const maxWork of [0, 51, 1.5, undefined]) await assert.rejects(run({maxWork}), /budget-clock/);
  assert.equal(calls.length, 2);
  assert.throws(() => createRegistrationGuardMaintenance({projectId: 'foreign'}, configuration()), /binding/);
  const bad = configuration();bad.proof.planDigest = 'invalid';assert.throws(() => createRegistrationGuardMaintenance(db, bad), /binding/);
});
test('guard allocation rejects invalid combined budgets before any source access', async () => {
  const db = new Proxy({}, {get() {assert.fail('invalid allocation touched database');}});
  for (const pageSize of [undefined, 0, 1, 2, 51, 2.5]) await assert.rejects(runAccountMaintenanceTick(db, null,
    {pageSize, maxJobs: 1, registrationMaintenance: async () => ({})}), /invalid-registration-maintenance/);
});
test('failed source work does not starve either archive or registration cleanup and retains the original error', async () => {
  const calls = [], db = new Proxy({}, {get() {throw Error('source-failed');}});
  await assert.rejects(runAccountMaintenanceTick(db, null, {pageSize: 50, maxJobs: 1,
    leaseMillis: 120000, retryDelayMillis: 60000, authWaitMillis: 86400000, clock: () => new Date(),
    contentMaintenance: async ({maxWork}) => {calls.push(['content', maxWork]);return {};},
    registrationMaintenance: async ({maxWork}) => {calls.push(['registration', maxWork]);return {};}}), /source-failed/);
  assert.deepEqual(calls, [['content', 17], ['registration', 16]]);
});
