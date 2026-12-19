import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRegistrationGuardDevArguments, registrationGuardDevMain, registrationGuardDevFailureReason, assertRegistrationGuardWorkerBaseline} from './registration_guard_dev.mjs';
import {registrationCliReason} from './registration_guard_cli.mjs';
const setup = '--setup=' + 'a'.repeat(64);
const attemptId = 'c'.repeat(32), attempt = '--attempt=' + attemptId;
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
test('one compact attempt has an explicit fixed selector and cannot mix with earlier recovery modes', () => {
  for (const command of ['dependencies', 'begin', 'step', 'watch', 'handover', 'client-ready']) {
    assert.equal(parseRegistrationGuardDevArguments([command, setup, attempt]).options.attempt, attemptId);
    for (const selector of ['--followup', '--log-recovery', attempt]) {
      assert.throws(() => parseRegistrationGuardDevArguments([command, setup, attempt, selector]), /arguments/);
    }
  }
  const preparation = ['prepare-attempt', setup, '--source=' + 'b'.repeat(40), '--ci=123', attempt];
  for (const parent of ['setup.json', 'followup.json', 'log-recovery.json', 'attempt-' + 'd'.repeat(32) + '.json']) {
    const parsed = parseRegistrationGuardDevArguments([...preparation, '--parent=' + parent]);
    assert.equal(parsed.command, 'prepare-attempt');assert.equal(parsed.options.parent, parent);
  }
  for (const extra of ['--apply', '--client-ready', '--exclusive-admin', '--followup', '--log-recovery']) {
    assert.throws(() => parseRegistrationGuardDevArguments([...preparation, '--parent=log-recovery.json', extra]), /arguments/);
  }
  for (const command of ['setup', 'plan-setup', 'complete-setup-readonly', 'prepare-followup', 'prepare-log-recovery']) {
    assert.throws(() => parseRegistrationGuardDevArguments([command, setup, attempt]), /arguments/);
  }
});
test('attempt and parent names reject traversal, arbitrary paths, malformed IDs and missing bindings', () => {
  for (const id of ['', '../' + attemptId, '..\\' + attemptId, attemptId + '.json', 'C:\\private', attemptId.toUpperCase(), 'c'.repeat(31), 'c'.repeat(33)]) {
    assert.throws(() => parseRegistrationGuardDevArguments(['begin', setup, '--attempt=' + id]), /arguments/);
  }
  const preparation = ['prepare-attempt', setup, '--source=' + 'b'.repeat(40), '--ci=123', attempt];
  for (const parent of ['', '../log-recovery.json', '..\\log-recovery.json', '/log-recovery.json', 'C:\\log-recovery.json',
    'folder/log-recovery.json', 'folder\\log-recovery.json', 'attempt-' + 'd'.repeat(31) + '.json', 'foreign.json']) {
    assert.throws(() => parseRegistrationGuardDevArguments([...preparation, '--parent=' + parent]), /arguments/);
  }
  for (const args of [preparation, preparation.filter(arg => arg !== attempt).concat('--parent=log-recovery.json'),
    preparation.filter(arg => !arg.startsWith('--source=')).concat('--parent=log-recovery.json'),
    preparation.filter(arg => !arg.startsWith('--ci=')).concat('--parent=log-recovery.json')]) {
    assert.throws(() => parseRegistrationGuardDevArguments(args), /arguments/);
  }
});
test('client confirmation requires both explicit acknowledgements and a selected new attempt before any I/O', async () => {
  assert.equal(parseRegistrationGuardDevArguments(['client-ready', setup, attempt, '--client-ready', '--exclusive-admin']).command, 'client-ready');
  for (const flags of [[], ['--client-ready'], ['--exclusive-admin']]) {
    await assert.rejects(registrationGuardDevMain(['client-ready', setup, attempt, ...flags]), /client-and-exclusive-administration-required/);
  }
  await assert.rejects(registrationGuardDevMain(['client-ready', setup, '--client-ready', '--exclusive-admin']), /client-and-exclusive-administration-required/);
  for (const flag of ['--client-ready=false', '--exclusive-admin=false', '--apply', '--followup', '--log-recovery']) {
    assert.throws(() => parseRegistrationGuardDevArguments(['client-ready', setup, attempt, flag]), /arguments/);
  }
});
test('new preparation can parse without client readiness but never begins without exclusive administration', async () => {
  const parsed = parseRegistrationGuardDevArguments(['begin', setup, attempt, '--exclusive-admin']);
  assert.equal(parsed.options['exclusive-admin'], true);assert.equal(parsed.options['client-ready'], undefined);
  for (const flags of [[], ['--client-ready']]) {
    await assert.rejects(registrationGuardDevMain(['begin', setup, attempt, ...flags]), /client-and-exclusive-administration-required/);
  }
  for (const selector of [[], ['--followup'], ['--log-recovery']]) {
    for (const flags of [[], ['--client-ready'], ['--exclusive-admin']]) {
      await assert.rejects(registrationGuardDevMain(['begin', setup, ...selector, ...flags]), /client-and-exclusive-administration-required/);
    }
  }
});
test('only safe bounded log/adoption diagnostics leave the controller; provider payloads stay hidden', () => {
  for (const status of [400, 429]) {
    const message = 'registration-workers-maintenance-log-http-' + status;
    assert.equal(registrationGuardDevFailureReason(Error(message)), message);
    assert.equal(registrationCliReason(Error(message)), message);
  }
  assert.equal(registrationGuardDevFailureReason(Error('registration-deployment-worker-previous-guard')), 'registration-deployment-worker-previous-guard');
  assert.equal(registrationGuardDevFailureReason(Error('registration-cloud-endpoint-environment')), 'registration-cloud-endpoint-environment');
  for (const message of ['registration-cloud-endpoint-environment Bearer private', 'registration-cloud-endpoint-environment https://example.test/?token=private']) {
    assert.equal(registrationGuardDevFailureReason(Error(message)), 'registration-dev-unconfirmed');
  }
  assert.equal(registrationGuardDevFailureReason(Error('secret or raw provider text')), 'registration-dev-unconfirmed');
});
