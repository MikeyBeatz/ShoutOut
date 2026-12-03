import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { CapacityBank, createCapacityManifest, unitNames } from './cloud_capacity_core.mjs';
import { prepareCapacityCleanupEscrow, liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityAdmission } from './cloud_capacity_admission.mjs';
import { createCapacityCampaignDefinition, initializeCapacityCampaign, CapacityCampaign } from './cloud_capacity_campaign.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';

const unusedHash = slot => hash({ unused: true, slot });

function fixture(t) {
  const folder = testCapacityFolder(t), file = resolve(folder, 'bank.json'), escrowFile = resolve(folder, 'cleanup.json');
  const manifest = testCapacityManifest();
  let bank = new CapacityBank(manifest, file, { now: () => 1796256000000 });
  bank.close();
  // Temporary synthetic evidence represents the fixed, already financed650
  // reservations. Constructor validates its full counters before the test.
  const state = read(file), units = manifest.bounds['operator.cleanup'];
  for (let slot = 0; slot < 650; slot++) state.operations['cleanup/' + slot] = {
    endpoint: 'operator.cleanup', fingerprint: hash({ digest: manifest.digest, slot }),
    bucket: 'lifecycle', retryable: false, attempts: 1, status: 'inflight',
  };
  state.totals.attempts = state.totals.lifecycleAttempts = 650;
  for (const name of unitNames) state.totals[name] = units[name] * 650;
  write(file, state);
  const open = () => {
    bank = new CapacityBank(manifest, file, { now: () => 1796256000000 });
    t.after(() => bank.close()); return bank;
  };
  open();
  const escrow = () => {
    const value = prepareCapacityCleanupEscrow(manifest, bank, escrowFile);
    t.after(() => value.close()); return value;
  };
  return { manifest, file, escrowFile, get bank() { return bank; }, open, escrow };
}

function countPersists(bank) {
  const persist = bank.persist.bind(bank); let count = 0;
  bank.persist = () => { count++; return persist(); };
  return () => count;
}

test('unused suffix uses one bank write without refunding charges or changing actual settlements', async t => {
  const f = fixture(t), escrow = f.escrow();
  await escrow.request(hash('actual-delete'), async () => ({ removed: true }));
  // A legacy per-slot finish may have persisted part of this unused suffix
  // before a crash; its exact deterministic hashes remain valid replays.
  f.bank.settle('cleanup/1', 'done', unusedHash(1));
  const totals = structuredClone(f.bank.state.totals), actual = structuredClone(f.bank.state.operations['cleanup/0']);
  const persists = countPersists(f.bank);
  escrow.finish();
  assert.equal(persists(), 1);
  assert.equal(read(f.escrowFile).terminal, true);
  assert.deepEqual(f.bank.state.totals, totals);
  assert.deepEqual(f.bank.state.operations['cleanup/0'], actual);
  for (let slot = 1; slot < 650; slot++) assert.equal(f.bank.state.operations['cleanup/' + slot].resultHash, unusedHash(slot));
  escrow.finish();
  assert.equal(persists(), 1, 'exact terminal replay does not write the bank again');
  assert.equal(escrow.remaining(), 0);
});

test('every row is validated before any bulk mutation or durable write', t => {
  const f = fixture(t), escrow = f.escrow();
  const corruptions = [
    row => { row.endpoint = 'operator.inspect'; },
    row => { row.fingerprint = hash('foreign-slot'); },
    row => { row.attempts = 2; },
    row => { row.retryable = true; },
    row => { row.bucket = 'measure'; },
    row => { row.status = 'rejected'; },
    row => { row.resultHash = hash('unknown-result'); },
    row => { row.status = 'done'; row.resultHash = hash('actual-request-not-unused'); },
  ];
  const original = structuredClone(f.bank.state), bankBytes = readFileSync(f.file), escrowBytes = readFileSync(f.escrowFile);
  const persists = countPersists(f.bank);
  for (const corrupt of corruptions) {
    f.bank.state = structuredClone(original); corrupt(f.bank.state.operations['cleanup/649']);
    const before = structuredClone(f.bank.state);
    assert.throws(() => escrow.finish(), /capacity-(?:unused-cleanup-conflict|corrupt-reservations)/);
    assert.deepEqual(f.bank.state, before);
    assert.deepEqual(readFileSync(f.file), bankBytes);
    assert.deepEqual(readFileSync(f.escrowFile), escrowBytes);
  }
  assert.equal(persists(), 0);
});

test('only a fixed valid suffix is accepted and a closed bank cannot settle even an empty suffix', t => {
  const f = fixture(t), before = readFileSync(f.file);
  for (const next of [-1, 651, 1.5, '0', null, undefined]) assert.throws(() => f.bank.settleUnusedCleanup(next), /invalid-unused-cleanup/);
  assert.deepEqual(readFileSync(f.file), before);
  assert.equal(f.bank.settleUnusedCleanup(650), 0);
  f.bank.close();
  assert.throws(() => f.bank.settleUnusedCleanup(650), /invalid-unused-cleanup/);
  assert.throws(() => f.bank.settleUnusedCleanup(0), /invalid-unused-cleanup/);
});

test('failure before the atomic bank write leaves memory, counters and escrow unchanged', async t => {
  const f = fixture(t); let escrow = f.escrow();
  const before = structuredClone(f.bank.state), bytes = readFileSync(f.file);
  const persist = f.bank.persist.bind(f.bank); let failedWrites = 0;
  f.bank.persist = () => { failedWrites++; throw Error('before-bank-rename'); };
  assert.throws(() => escrow.finish(), /before-bank-rename/);
  assert.deepEqual(f.bank.state, before);
  assert.deepEqual(readFileSync(f.file), bytes);
  assert.equal(read(f.escrowFile).terminal, false);
  assert.equal(escrow.remaining(), 650);
  assert.equal(f.bank.closed, true);
  assert.doesNotThrow(() => f.bank.stop('cleanup-incomplete'));
  assert.equal(failedWrites, 1);
  assert.throws(persist, /bank-closed/);
  assert.deepEqual(readFileSync(f.file), bytes);
  await assert.rejects(escrow.request(hash('uncertain-bank-view'), async () => assert.fail('must not send')), /reconcile/);
  escrow.close(); f.open(); escrow = f.escrow();
  escrow.finish();
  assert.equal(read(f.escrowFile).terminal, true);
});

test('lost bank write acknowledgement resumes exact unused hashes without a new charge', async t => {
  const f = fixture(t); let escrow = f.escrow();
  const totals = structuredClone(f.bank.state.totals), persist = f.bank.persist.bind(f.bank);
  let failedWrites = 0;
  f.bank.persist = () => { failedWrites++; persist(); throw Error('after-bank-rename'); };
  assert.throws(() => escrow.finish(), /after-bank-rename/);
  assert.equal(read(f.escrowFile).terminal, false);
  assert(Object.values(read(f.file).operations).every(row => row.status === 'done'));
  assert.equal(f.bank.closed, true);
  const durable = readFileSync(f.file);
  assert.doesNotThrow(() => f.bank.stop('cleanup-incomplete'));
  assert.equal(failedWrites, 1);
  assert.throws(persist, /bank-closed/);
  assert.deepEqual(readFileSync(f.file), durable, 'stage finally cannot overwrite durable DONE using a stale closed bank');
  await assert.rejects(escrow.request(hash('lost-bank-ack-request'), async () => assert.fail('must not send')), /reconcile/);
  escrow.close(); f.bank.close(); f.open(); escrow = f.escrow();
  const persists = countPersists(f.bank);
  escrow.finish();
  assert.equal(persists(), 0, 'durable bank settlement is replayed rather than charged or rewritten');
  assert.deepEqual(f.bank.state.totals, totals);
  assert.equal(read(f.escrowFile).terminal, true);
  for (let slot = 0; slot < 650; slot++) assert.equal(f.bank.state.operations['cleanup/' + slot].resultHash, unusedHash(slot));
});

test('crash between durable bank and escrow terminal is restartable and never opens a request slot', async t => {
  const f = fixture(t); let escrow = f.escrow();
  // A directory at the atomic temporary filename causes the terminal write to
  // fail after the bank write, without altering the durable escrow checkpoint.
  const blocked = f.escrowFile + '.tmp'; mkdirSync(blocked);
  const totals = structuredClone(f.bank.state.totals);
  assert.throws(() => escrow.finish(), /EISDIR|EPERM|EACCES/);
  assert.equal(escrow.remaining(), 650);
  assert.equal(read(f.escrowFile).terminal, false);
  assert(Object.values(read(f.file).operations).every(row => row.status === 'done'));
  await assert.rejects(escrow.request(hash('gap-request'), async () => assert.fail('must not send')), /reconcile/);
  rmdirSync(blocked); escrow.close(); f.bank.close();
  f.open(); escrow = f.escrow();
  await assert.rejects(escrow.request(hash('restart-gap-request'), async () => assert.fail('must not send')), /reconcile/);
  escrow.finish();
  assert.deepEqual(f.bank.state.totals, totals);
  assert.equal(escrow.remaining(), 0);
  await assert.rejects(escrow.request(hash('after-finish'), async () => assert.fail('must not send')), /reconcile/);
});

test('STOP and unknown actual requests remain charged and require proof before unused slots finish', async t => {
  const f = fixture(t), escrow = f.escrow(); f.bank.stop('manual-stop');
  const totals = structuredClone(f.bank.state.totals);
  await assert.rejects(escrow.request(hash('lost-real-delete'), async () => { throw Error('lost-response'); }), /lost-response/);
  const before = readFileSync(f.file);
  assert.throws(() => escrow.finish(), /reconcile-required/);
  assert.deepEqual(readFileSync(f.file), before);
  assert.equal(f.bank.state.operations['cleanup/0'].status, 'uncertain');
  escrow.reconcile(hash('lost-real-delete'), hash('exact-inventory'));
  const actualHash = f.bank.state.operations['cleanup/0'].resultHash;
  escrow.finish();
  assert.equal(f.bank.state.status, 'stopped');
  assert.equal(f.bank.state.stopReason, 'manual-stop');
  assert.deepEqual(f.bank.state.totals, totals);
  assert.equal(f.bank.state.operations['cleanup/0'].resultHash, actualHash);
  assert.notEqual(actualHash, unusedHash(0));
  assert.throws(() => f.bank.reserve({ id: 'new', endpoint: 'operator.inspect', fingerprint: hash('new') }), /not-active/);
});

test('concurrent actual request blocks finish; live bank and escrow owners exclude another process', async t => {
  const f = fixture(t), escrow = f.escrow();
  assert.throws(() => new CapacityBank(f.manifest, f.file, { recoverDeadOwner: true }), /owner-active/);
  assert.throws(() => prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile, { recoverDeadOwner: true }), /owner-active/);
  let complete;
  const running = escrow.request(hash('delayed-delete'), () => new Promise(resolve => { complete = resolve; }));
  const before = readFileSync(f.file);
  assert.throws(() => escrow.finish(), /reconcile-required/);
  assert.deepEqual(readFileSync(f.file), before);
  complete({ removed: true }); await running;
  const persists = countPersists(f.bank);
  await Promise.all([Promise.resolve().then(() => escrow.finish()), Promise.resolve().then(() => escrow.finish())]);
  assert.equal(persists(), 1);
  assert.equal(read(f.escrowFile).terminal, true);
});

test('real v2 campaign proofs, ACKs and financial charges survive bulk settlement after STOP', t => {
  const folder = testCapacityFolder(t), source = 'a'.repeat(40);
  const legacy = { bank: { status: 'stopped', preflightRecovery: { consumed: true }, totals: { costMicros: 16902903 } },
    outcome: { oneRecoveryWindowConsumed: true, originalStopAndReservationsPreserved: true,
      reservations: { costMicros: 16902903 }, cleanup: { complete: true } },
    buildCost: { builds: Object.fromEntries(Array.from({ length: 8 }, (_, slot) => [slot, { czkUpper: .5 }])) },
    pricing: { setupReserveCzk: 115, grossApprovalCzk: 1000, planningTaxFraction: .21 } };
  const evidence = Object.fromEntries(Object.entries(legacy).map(([name, value]) => {
    const path = resolve(folder, 'synthetic-old-' + name + '.json'); write(path, value);
    return [name, { path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }];
  }));
  const definition = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(folder, 'campaign.json'),
    runId: 'unused-cleanup-local-test', source, evidence });
  initializeCapacityCampaign(definition);
  const campaign = new CapacityCampaign(definition); t.after(() => campaign.close());
  const draft = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: definition.runId, campaignDigest: definition.digest, admissionDigest: '0'.repeat(64) } });
  const admission = createCapacityAdmission(draft, {
    work: { bootstrap: { install: 400, inspect: 0 }, preparation: { install: 0, inspect: 40 },
      seededReadiness: { install: 0, inspect: 40 }, recovery: { install: 0, inspect: 10 } },
    identity: { sign: 100, signin: 100, lookup: 100, refresh: 100, appcheck: 32 },
    retry: { seed: 10, measured: Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, endpoint === 'getFeedPage' ? 40 : 0])) },
    time: { preparationMs: 60000, seedWorkMs: 240000, seededReadinessMs: 60000, retryMs: 60000, cleanupMs: 180000 },
  });
  const manifest = createCapacityManifest({ ...draft, run: { ...draft.run, admissionDigest: admission.digest } });
  const bank = new CapacityBank(manifest, resolve(folder, 'v2-bank.json'), { campaign, admission, now: () => 1796256000000 });
  t.after(() => bank.close());
  const actionWrites = countPersists(bank), id = 'management/prior/0';
  // The actual beforeAttempt check and reserve check still validate at the
  // fixed clock, but no longer rewrite an unchanged durable fence snapshot.
  bank.check();
  assert.equal(actionWrites(), 0);
  bank.reserve({ id, endpoint: 'operator.install', fingerprint: hash(id), bucket: 'lifecycle', retryable: false });
  assert.equal(actionWrites(), 2, 'fence WAL and charged bank each persist before any wire work');
  const pending = read(bank.file), charged = read(definition.ledgerPath).reservations[id + '/1'];
  assert.equal(pending.operations[id].status, 'inflight');
  assert.equal(charged.bankApplied, true);
  assert.equal(pending.campaignProofs[id + '/1'], charged.proof);
  assert.equal(pending.admissionState.requests[hash({ id, attempt: 1 })].id, id);
  bank.settle(id, 'done', hash({ syntheticResponse: true }));
  assert.equal(actionWrites(), 3, 'real persisted bank files retain all three required action boundaries');
  // The narrow bank API needs only the supplied already-financed suffix; the
  // escrow is responsible for allocating the full650 before any real work.
  for (const slot of [648, 649]) bank.reserve({ id: 'cleanup/' + slot, endpoint: 'operator.cleanup',
    fingerprint: hash({ digest: manifest.digest, slot }), bucket: 'lifecycle', retryable: false });
  bank.stop('manual-stop');
  const totals = structuredClone(bank.state.totals), proofs = structuredClone(bank.state.campaignProofs);
  const campaignBytes = readFileSync(definition.ledgerPath), admissionState = structuredClone(bank.state.admissionState);
  const persists = countPersists(bank);
  assert.equal(bank.settleUnusedCleanup(648), 2);
  assert.equal(persists(), 1);
  assert.deepEqual(bank.state.totals, totals);
  assert.deepEqual(bank.state.campaignProofs, proofs);
  assert.deepEqual(bank.state.admissionState, admissionState);
  assert.deepEqual(readFileSync(definition.ledgerPath), campaignBytes);
  assert.equal(bank.state.status, 'stopped');
  assert.doesNotThrow(() => campaign.verifyAppliedBank());
});
