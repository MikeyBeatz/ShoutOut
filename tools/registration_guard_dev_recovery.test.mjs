import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRegistrationGuardDevArguments, registrationGuardDevMain, registrationGuardDevFailureReason, assertRegistrationGuardWorkerBaseline} from './registration_guard_dev.mjs';
import {registrationCliReason} from './registration_guard_cli.mjs';
const setup = '--setup=' + 'a'.repeat(64);
test('a fresh worker send rejects a changed selected revision/environment or IAM after its begin snapshot', () => {
  const names = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'];
  const before = {functions: names.map(name => ({name, metadataDigest: 'a'.repeat(64)})), workers: names.map(name => ({name, iamDigest: 'b'.repeat(64)}))};
  const same = structuredClone(before);assertRegistrationGuardWorkerBaseline(before, same);
  for (const name of names) {
    const changed = structuredClone(before);changed.functions.find(row => row.name === name).metadataDigest = 'c'.repeat(64);
    assert.throws(() => assertRegistrationGuardWorkerBaseline(before, changed), /worker-baseline-drift/);
    const changedIam = structuredClone(before);changedIam.workers.find(row => row.name === name).iamDigest = 'c'.repeat(64);
    assert.throws(() => assertRegistrationGuardWorkerBaseline(before, changedIam), /worker-baseline-drift/);
  }
  same.functions[0] = {...same.functions[0], metadataDigest: 'd'.repeat(64), equivalentMetadataDigests: ['a'.repeat(64)]};
  assertRegistrationGuardWorkerBaseline(before, same);
});
test('only explicit mutually exclusive recovery selects the fixed new record and cannot rerun resource setup', () => {
  for (const command of ['dependencies', 'begin', 'step', 'watch', 'handover']) {
    assert.equal(parseRegistrationGuardDevArguments([command, setup, '--log-recovery']).options['log-recovery'], true);
    assert.throws(() => parseRegistrationGuardDevArguments([command, setup, '--log-recovery', '--followup']), /arguments/);
  }
  assert.equal(parseRegistrationGuardDevArguments(['prepare-log-recovery', setup, '--source=' + 'b'.repeat(40), '--ci=123']).command, 'prepare-log-recovery');
  for (const args of [['setup', setup, '--log-recovery'], ['plan-setup', '--log-recovery'], ['complete-setup-readonly', setup, '--log-recovery'],
    ['begin', setup, '--log-recovery=false'], ['begin', setup, '--attempt=foreign'], ['prepare-log-recovery', setup, '--source=' + 'b'.repeat(40), '--ci=123', '--apply']]) {
    assert.throws(() => parseRegistrationGuardDevArguments(args), /arguments/);
  }
});
test('recovery cannot open its window without fresh client/exclusive readiness or mutate without explicit apply', async () => {
  for (const flags of [[], ['--client-ready'], ['--exclusive-admin']]) {
    await assert.rejects(registrationGuardDevMain(['begin', setup, '--log-recovery', ...flags]), /client-and-exclusive-administration-required/);
  }
  await assert.rejects(registrationGuardDevMain(['step', setup, '--log-recovery', '--step=install']), /window-disabled/);
});
test('only safe bounded log/adoption diagnostics leave the controller; provider payloads stay hidden', () => {
  for (const status of [400, 429]) {
    const message = 'registration-workers-maintenance-log-http-' + status;
    assert.equal(registrationGuardDevFailureReason(Error(message)), message);
    assert.equal(registrationCliReason(Error(message)), message);
  }
  assert.equal(registrationGuardDevFailureReason(Error('registration-deployment-worker-previous-guard')), 'registration-deployment-worker-previous-guard');
  assert.equal(registrationGuardDevFailureReason(Error('secret or raw provider text')), 'registration-dev-unconfirmed');
});
