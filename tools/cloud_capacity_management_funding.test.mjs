import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { capacityCleanupFunding, capacityManagementBinding, createCapacityManagementPort, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { capacityWorkManagementPort } from './cloud_capacity_supervision.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { writeCapacityCheckpoint as write, readCapacityCheckpoint as read, runnerDigest as hash } from './cloud_capacity_runner.mjs';

const manifestDigest = hash('manifest'), p = 'shoutout-capacity-20261201';
function fixture(workCount = 749, cleanupCount = 200) {
  const requests = Array.from({ length: workCount }, (_, i) => ({ id: 'install/' + i, fingerprint: hash(i), state: 'done' }));
  const bank = { digest: manifestDigest, operations: {} }, escrow = { digest: manifestDigest, slots: 650, next: cleanupCount, results: [] };
  for (let i = 0; i < cleanupCount; i++) {
    const id = 'ready/' + (workCount + i) + '/field', proof = hash({ manifest: manifestDigest, admission: id, at: workCount + i });
    requests.push({ id, fingerprint: hash(id), state: 'done' }); escrow.results.push({ proof, state: 'done' });
    bank.operations['cleanup/' + i] = { endpoint: 'operator.cleanup', fingerprint: hash({ digest: manifestDigest, slot: i }), status: 'done' };
  }
  return { requests, bank, escrow };
}
test('750 work/650 escrow partitions preserve all physical rows, count uncertain work conservatively and cannot recycle a funded slot', () => {
  const f = fixture(), result = capacityCleanupFunding(f.requests, manifestDigest, f.escrow, f.bank);
  assert.equal(result.workRequests, 749); assert.equal(result.cleanupRequests, 200); assert.equal(f.requests.length, 949);
  f.requests[0].state = 'uncertain'; assert.equal(capacityCleanupFunding(f.requests, manifestDigest, f.escrow, f.bank).workRequests, 749);
  const bad = structuredClone(f); bad.bank.operations['cleanup/0'].fingerprint = hash('wrong');
  assert.throws(() => capacityCleanupFunding(bad.requests, manifestDigest, bad.escrow, bad.bank), /reservation-required/);
  const duplicate = structuredClone(f); duplicate.requests.push(duplicate.requests.at(-1));
  assert.throws(() => capacityCleanupFunding(duplicate.requests, manifestDigest, duplicate.escrow, duplicate.bank), /funding-history/);
  assert.throws(() => capacityCleanupFunding(f.requests, hash('foreign'), f.escrow, f.bank), /funding-binding/);
});

test('only an exact escrow proof is cleanup; an administrative label or response alone cannot lower the work counter', () => {
  const f = fixture(2, 1); f.requests[2].id = 'ready/forged/field';
  assert.equal(capacityCleanupFunding(f.requests, manifestDigest, f.escrow, f.bank).cleanupRequests, 0);
  f.requests[2].id = 'teardown/0/database'; f.requests[2].fingerprint = hash('delete');
  f.escrow.results[0].proof = hash({ digest: manifestDigest, id: f.requests[2].id, fingerprint: f.requests[2].fingerprint });
  assert.equal(capacityCleanupFunding(f.requests, manifestDigest, f.escrow, f.bank).cleanupRequests, 1);
});

test('actual port keeps949 old requests and200 funded slots; one pending work request reaches750 and the next is rejected before transport', async t => {
  const f = fixture(), folder = testCapacityFolder(t), file = resolve(folder, 'management.json'), source = 'a'.repeat(40);
  const binding = capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
  write(file, { digest: binding.digest, requests: f.requests, operations: [], policyHashes: {}, authImport: null });
  const escrowFile = resolve(folder, 'cleanup-escrow.json'), bankFile = resolve(folder, 'bank.json'); write(escrowFile, f.escrow); write(bankFile, f.bank);
  let calls = 0;
  const port = createCapacityManagementPort(binding, file, { accessToken: async () => 'MOCK-NOT-EXPORTED',
    network: async () => { calls++; return { status: 200, data: {} }; }, cleanupFinancing: { manifestDigest, escrowFile, bankFile } });
  t.after(() => port.close()); const work = capacityWorkManagementPort(port);
  assert.equal(port.summary().requests, 949); assert.equal(port.summary().workRequests, 749);
  const pending = work.request({ id: 'new-work', api: 'firestore', path: `/v1/projects/${p}/databases` });
  assert.equal(port.summary().workRequests, 750); assert.throws(() => work.request({}), /cleanup-reserve/);
  await pending; assert.equal(calls, 1); assert.equal(read(file).requests.length, 950); assert.equal(port.summary().cleanupRequests, 200);
  assert.equal(read(escrowFile).next, 200); assert.equal(read(bankFile).operations['cleanup/0'].status, 'done');
});

test('funding cannot expand the1400 total-management request bound', async t => {
  const f = fixture(750, 650), folder = testCapacityFolder(t), file = resolve(folder, 'management.json'), source = 'b'.repeat(40);
  const binding = capacityManagementBinding({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
  write(file, { digest: binding.digest, requests: f.requests, operations: [], policyHashes: {}, authImport: null });
  const escrowFile = resolve(folder, 'cleanup-escrow.json'), bankFile = resolve(folder, 'bank.json'); write(escrowFile, f.escrow); write(bankFile, f.bank);
  const port = createCapacityManagementPort(binding, file, { accessToken: async () => { throw Error('credentials-must-not-be-read'); },
    network: async () => { throw Error('network-must-not-be-called'); }, cleanupFinancing: { manifestDigest, escrowFile, bankFile } });
  t.after(() => port.close()); assert.equal(port.summary().requests, 1400);
  await assert.rejects(port.request({ id: 'too-many', api: 'firestore', path: `/v1/projects/${p}/databases` }), /request-budget/);
});
