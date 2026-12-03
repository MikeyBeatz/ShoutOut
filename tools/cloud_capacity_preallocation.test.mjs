import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, rmdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { CapacityBank, unitNames } from './cloud_capacity_core.mjs';
import { CapacityCampaign } from './cloud_capacity_campaign.mjs';
import { prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';

const slots = 650;
const cleanupRows = state => Object.entries(state.operations).filter(([id]) => id.startsWith('cleanup/'));
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');

function fixture(t) {
  const f = createCapacityPreparedFixture();
  const file = resolve(f.directory, 'bank.json'), escrowFile = resolve(f.directory, 'cleanup-escrow.json');
  const definition = f.campaign.definition;
  let campaign = f.campaign, bank = null, now = 1796256000000;
  const open = () => {
    bank = new CapacityBank(f.manifest, file, { campaign, admission: f.options.admission, now: () => now });
    return bank;
  };
  const reopen = () => {
    bank?.close(); campaign.close();
    campaign = new CapacityCampaign(definition);
    return open();
  };
  t.after(async () => { bank?.close(); campaign.close(); await f.dispose(); });
  const request = slot => ({ id: 'cleanup/' + slot, endpoint: 'operator.cleanup',
    fingerprint: hash({ digest: f.manifest.digest, slot }), bucket: 'lifecycle', retryable: false });
  const prefix = count => { for (let slot = 0; slot < count; slot++) bank.reserve(request(slot)); };
  const disk = () => ({ bank: readFileSync(file), campaign: readFileSync(campaign.file),
    escrow: existsSync(escrowFile) ? readFileSync(escrowFile) : null });
  open();
  return { manifest: f.manifest, admission: f.options.admission, evidence: f.evidence, file, escrowFile, request, prefix, reopen, disk,
    get bank() { return bank; }, get campaign() { return campaign; },
    advance: milliseconds => { now += milliseconds; } };
}

function assertFunded(f) {
  const bank = read(f.file), campaign = read(f.campaign.file), units = f.manifest.bounds['operator.cleanup'];
  assert.equal(cleanupRows(bank).length, slots);
  assert.equal(bank.totals.attempts, slots);
  assert.equal(bank.totals.lifecycleAttempts, slots);
  assert.equal(bank.totals.measureAttempts, 0);
  for (const name of unitNames) assert.equal(bank.totals[name], units[name] * slots, name);
  assert.equal(campaign.chargedCostMicros, bank.totals.costMicros);
  assert.equal(Object.keys(campaign.reservations).length, slots);
  assert.equal(Object.keys(bank.campaignProofs).length, slots);
  assert.equal(Object.keys(bank.admissionState.requests).length, slots);
  for (let slot = 0; slot < slots; slot++) {
    const id = 'cleanup/' + slot, operation = bank.operations[id], row = campaign.reservations[id + '/1'];
    assert.equal(operation.endpoint, 'operator.cleanup'); assert.equal(operation.bucket, 'lifecycle');
    assert.equal(operation.fingerprint, f.request(slot).fingerprint);
    assert.equal(operation.attempts, 1); assert.equal(operation.retryable, false);
    assert.equal(row.bankApplied, true); assert.equal(row.attempt, 1);
    assert.equal(row.proof, bank.campaignProofs[id + '/1']);
    assert.equal(bank.admissionState.requests[hash({ id, attempt: 1 })].id, id);
  }
  for (const value of Object.values(f.evidence)) assert.equal(byteHash(value.path), value.sha256);
  assert.equal(f.campaign.summary().carriedOperationMicros, 16902903);
  assert.equal(f.campaign.summary().carriedSetupMicros, 115000000);
  assert.equal(f.campaign.summary().newSetupMicros, 115000000);
  assert.equal(f.campaign.summary().newOperationCapMicros, 330000000);
  return { bank, campaign };
}

test('fresh650 allocation preserves each WAL/charge/ACK boundary with two bank and two campaign writes', t => {
  const f = fixture(t), initialBankKeys = Object.keys(f.bank.state).sort(), bankPersist = f.bank.persist.bind(f.bank),
    campaignPersist = f.campaign.persist.bind(f.campaign);
  const sequence = [];
  f.bank.persist = () => {
    const operations = cleanupRows(f.bank.state).length;
    sequence.push(operations === 0 ? 'admission-WAL' : 'bank-operations');
    if (!operations) {
      assert.equal(Object.keys(f.bank.state.admissionState.requests).length, slots);
      assert.equal(Object.keys(read(f.campaign.file).reservations).length, 0);
    } else {
      const campaign = read(f.campaign.file);
      assert.equal(Object.keys(campaign.reservations).length, slots);
      assert(Object.values(campaign.reservations).every(row => row.bankApplied === false));
    }
    assert.equal(existsSync(f.escrowFile), false);
    return bankPersist();
  };
  f.campaign.persist = () => {
    const ack = Object.values(f.campaign.state.reservations).every(row => row.bankApplied);
    sequence.push(ack ? 'campaign-ACK' : 'campaign-intent');
    if (ack) assert.equal(cleanupRows(read(f.file)).length, slots);
    else {
      assert.equal(Object.keys(read(f.file).admissionState.requests).length, slots);
      assert.equal(cleanupRows(read(f.file)).length, 0);
    }
    assert.equal(existsSync(f.escrowFile), false);
    return campaignPersist();
  };
  f.bank.preallocateCleanupSlots();
  assert.deepEqual(sequence, ['admission-WAL', 'campaign-intent', 'bank-operations', 'campaign-ACK']);
  assert.deepEqual(Object.keys(f.bank.state).sort(), initialBankKeys, 'bank format gains no fields');
  const before = assertFunded(f), charges = before.campaign.chargedCostMicros;
  sequence.length = 0; f.bank.preallocateCleanupSlots();
  assert.deepEqual(sequence, [], 'exact same-clock replay adds no checkpoint write');
  assert.equal(read(f.campaign.file).chargedCostMicros, charges);
});

test('valid legacy prefix is extended once without changing original rows, proofs or conservative counts', t => {
  const f = fixture(t); f.prefix(3);
  const original = read(f.file), priorRows = read(f.campaign.file).reservations;
  f.bank.preallocateCleanupSlots(); const complete = assertFunded(f);
  for (let slot = 0; slot < 3; slot++) {
    const id = 'cleanup/' + slot;
    assert.deepEqual(complete.bank.operations[id], original.operations[id]);
    assert.equal(complete.bank.campaignProofs[id + '/1'], original.campaignProofs[id + '/1']);
    assert.deepEqual(complete.campaign.reservations[id + '/1'], priorRows[id + '/1']);
  }
  f.reopen(); const before = assertFunded(f);
  f.bank.preallocateCleanupSlots();
  assert.equal(read(f.file).totals.costMicros, before.bank.totals.costMicros);
  assert.equal(read(f.campaign.file).chargedCostMicros, before.campaign.chargedCostMicros);
});

test('gaps and conflicting fixed-slot metadata are refused before any durable mutation', async t => {
  for (const variation of ['gap', 'fingerprint', 'retry', 'bucket', 'attempt', 'rejected']) await t.test(variation, t => {
    const f = fixture(t);
    if (variation === 'gap') f.bank.reserve(f.request(1));
    else if (variation === 'fingerprint') f.bank.reserve({ ...f.request(0), fingerprint: hash('foreign-slot') });
    else if (variation === 'retry') f.bank.reserve({ ...f.request(0), retryable: true });
    else {
      f.prefix(1);
      if (variation === 'bucket') {
        f.bank.state.operations['cleanup/0'].bucket = 'measure';
        f.bank.state.totals.lifecycleAttempts--; f.bank.state.totals.measureAttempts++;
      } else if (variation === 'attempt') f.bank.state.operations['cleanup/0'].attempts = 2;
      else f.bank.settle('cleanup/0', 'rejected');
    }
    const before = f.disk(), inMemory = structuredClone(f.bank.state);
    assert.throws(() => f.bank.preallocateCleanupSlots(), /capacity-/);
    assert.deepEqual(f.disk(), before);
    assert.deepEqual(f.bank.state, inMemory);
  });
});

test('failures before or after each durable allocation boundary reopen the exact snapshot and charge once', async t => {
  for (const boundary of ['admission-WAL', 'campaign-intent', 'bank-operations', 'campaign-ACK']) {
    for (const after of [false, true]) await t.test(boundary + (after ? '-after' : '-before'), t => {
      const f = fixture(t), bankPersist = f.bank.persist.bind(f.bank), campaignPersist = f.campaign.persist.bind(f.campaign);
      let faulted = false;
      const inject = (phase, persist) => {
        if (phase !== boundary || faulted) return persist();
        faulted = true;
        if (after) persist();
        throw Error('injected-preallocation-write-failure');
      };
      f.bank.persist = () => inject(cleanupRows(f.bank.state).length ? 'bank-operations' : 'admission-WAL', bankPersist);
      f.campaign.persist = () => inject(Object.values(f.campaign.state.reservations).every(row => row.bankApplied) ?
        'campaign-ACK' : 'campaign-intent', campaignPersist);
      assert.throws(() => f.bank.preallocateCleanupSlots(), /injected-preallocation-write-failure/);
      assert.equal(faulted, true); assert.equal(f.bank.closed, true);
      const durable = f.disk();
      assert.doesNotThrow(() => f.bank.stop('cleanup-incomplete'));
      assert.deepEqual(f.disk(), durable, 'stage finally cannot write a stale closed snapshot');
      assert.equal(existsSync(f.escrowFile), false);
      const charged = read(f.campaign.file).chargedCostMicros;
      const bankBeforeReopen = read(f.file);
      assert([0, f.manifest.bounds['operator.cleanup'].costMicros * slots].includes(charged));
      f.reopen();
      const reopenedBank = read(f.file), reopenedCampaign = read(f.campaign.file);
      assert.equal(reopenedCampaign.chargedCostMicros, charged, 'reopen neither refunds nor invents a charge');
      assert.deepEqual(reopenedBank.totals, bankBeforeReopen.totals);
      f.bank.preallocateCleanupSlots(); assertFunded(f);
    });
  }
});

test('STOP with an incomplete prefix cannot add admission, bank or campaign reservations', t => {
  const f = fixture(t); f.prefix(3); f.bank.stop('manual-stop');
  const before = f.disk(), totals = structuredClone(f.bank.state.totals);
  assert.throws(() => f.bank.preallocateCleanupSlots(), /capacity-/);
  assert.deepEqual(f.disk(), before); assert.deepEqual(f.bank.state.totals, totals);
  assert.equal(cleanupRows(read(f.file)).length, 3);
  assert.throws(() => prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile), /capacity-/);
  assert.equal(existsSync(f.escrowFile), false);
});

test('a fully funded existing group can reconcile ACK after STOP without reopening work or charging again', async t => {
  const f = fixture(t), persist = f.campaign.persist.bind(f.campaign);
  f.campaign.persist = () => {
    if (Object.values(f.campaign.state.reservations).every(row => row.bankApplied)) throw Error('lost-ACK-before-write');
    return persist();
  };
  assert.throws(() => f.bank.preallocateCleanupSlots(), /lost-ACK-before-write/);
  assert.equal(cleanupRows(read(f.file)).length, slots);
  f.reopen(); f.bank.stop('manual-stop');
  const totals = structuredClone(f.bank.state.totals), charged = read(f.campaign.file).chargedCostMicros;
  f.bank.preallocateCleanupSlots(); assertFunded(f);
  assert.equal(f.bank.state.status, 'stopped'); assert.equal(f.campaign.state.status, 'stopped');
  assert.deepEqual(f.bank.state.totals, totals); assert.equal(read(f.campaign.file).chargedCostMicros, charged);
  const escrow = prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile); t.after(() => escrow.close());
  let requests = 0;
  await escrow.request(hash('funded-cleanup-after-stop'), async () => { requests++; return { absent: true }; });
  escrow.finish(); assert.equal(requests, 1); assert.equal(escrow.remaining(), 0);
  assert.deepEqual(f.bank.state.totals, totals);
  assert.throws(() => f.bank.reserve({ id: 'new-work', endpoint: 'operator.inspect', fingerprint: hash('new') }), /not-active/);
});

test('escrow and its first request are unavailable until all650 durable financial ACKs exist', async t => {
  const f = fixture(t), persist = f.campaign.persist.bind(f.campaign);
  let observedACK = false;
  f.campaign.persist = () => {
    if (Object.values(f.campaign.state.reservations).every(row => row.bankApplied)) {
      observedACK = true; assert.equal(existsSync(f.escrowFile), false);
    }
    return persist();
  };
  const escrow = prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile); t.after(() => escrow.close());
  assert.equal(observedACK, true); assertFunded(f);
  assert.equal(read(f.escrowFile).next, 0);
  let requests = 0;
  await escrow.request(hash('first-cleanup-request'), async () => {
    assert(Object.values(read(f.campaign.file).reservations).every(row => row.bankApplied));
    assert.equal(read(f.escrowFile).next, 1); requests++; return { absent: true };
  });
  assert.equal(requests, 1);
});

test('live bank and escrow locks exclude a concurrent allocator without altering financing', t => {
  const f = fixture(t);
  assert.throws(() => new CapacityBank(f.manifest, f.file, { campaign: f.campaign, admission: f.admission,
    recoverDeadOwner: true }), /owner-active/);
  const escrow = prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile); t.after(() => escrow.close());
  const before = f.disk();
  assert.throws(() => prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile, { recoverDeadOwner: true }), /owner-active/);
  assert.deepEqual(f.disk(), before);
});

test('escrow checkpoint failure exposes no request capability and retains all650 funded slots for restart', t => {
  const f = fixture(t), blocked = f.escrowFile + '.tmp'; mkdirSync(blocked);
  assert.throws(() => prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile), /EISDIR|EPERM|EACCES/);
  assert.equal(existsSync(f.escrowFile), false); assertFunded(f);
  const totals = read(f.file).totals, charges = read(f.campaign.file).chargedCostMicros;
  rmdirSync(blocked); f.reopen();
  const escrow = prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile); t.after(() => escrow.close());
  assert.equal(escrow.remaining(), slots);
  assert.deepEqual(read(f.file).totals, totals);
  assert.equal(read(f.campaign.file).chargedCostMicros, charges);
});

test('a crash after ready escrow persistence resumes without another reservation or uncertain-wire replay', async t => {
  const f = fixture(t); f.bank.preallocateCleanupSlots();
  // Persist the existing-format ready checkpoint, then drop every owner as
  // though the process died before returning its first request capability.
  write(f.escrowFile, { digest: f.manifest.digest, slots, next: 0, results: [], terminal: false });
  const before = assertFunded(f); f.reopen();
  const escrow = prepareCapacityCleanupEscrow(f.manifest, f.bank, f.escrowFile); t.after(() => escrow.close());
  assert.deepEqual(read(f.file).totals, before.bank.totals);
  assert.equal(read(f.campaign.file).chargedCostMicros, before.campaign.chargedCostMicros);
  let requests = 0;
  await assert.rejects(escrow.request(hash('lost-cleanup-response'), async () => { requests++; throw Error('lost-response'); }), /lost-response/);
  await assert.rejects(escrow.request(hash('lost-cleanup-response'), async () => { requests++; }), /reconcile/);
  assert.equal(requests, 1);
  assert.deepEqual(read(f.file).totals, before.bank.totals);
  assert.equal(read(f.campaign.file).chargedCostMicros, before.campaign.chargedCostMicros);
});

test('preallocation keeps the original30s oversight and30minute work deadlines', async t => {
  for (const [milliseconds, reason] of [[30000, 'oversight-lost'], [1800000, 'time-budget']]) await t.test(reason, t => {
    const f = fixture(t); f.prefix(1); f.advance(milliseconds);
    const before = structuredClone(f.bank.state.totals);
    assert.throws(() => f.bank.preallocateCleanupSlots(), /capacity-/);
    assert.equal(f.bank.state.status, 'stopped'); assert.equal(f.bank.state.stopReason, reason);
    assert.deepEqual(f.bank.state.totals, before); assert.equal(cleanupRows(read(f.file)).length, 1);
  });
});

test('changed cleanup units after construction are rejected before admission, price or bank writes', async t => {
  for (const field of ['costMicros', 'deletes', 'reads']) await t.test(field, t => {
    const f = fixture(t), before = f.disk(), originalBank = structuredClone(f.bank.state),
      originalAdmission = f.bank.fence.snapshot(), originalCampaign = structuredClone(f.campaign.state);
    let writes = 0;
    const bankPersist = f.bank.persist.bind(f.bank), campaignPersist = f.campaign.persist.bind(f.campaign);
    f.bank.persist = () => { writes++; return bankPersist(); };
    f.campaign.persist = () => { writes++; return campaignPersist(); };
    f.bank.manifest.bounds['operator.cleanup'][field]++;
    assert.throws(() => f.bank.preallocateCleanupSlots(), /capacity-/);
    assert.equal(writes, 0);
    assert.deepEqual(f.disk(), before);
    assert.deepEqual(f.bank.state, originalBank);
    assert.deepEqual(f.bank.fence.snapshot(), originalAdmission);
    assert.deepEqual(f.campaign.state, originalCampaign);
    assert.equal(f.bank.state.totals.costMicros, 0);
    assert.equal(f.campaign.state.chargedCostMicros, 0);
  });
});
