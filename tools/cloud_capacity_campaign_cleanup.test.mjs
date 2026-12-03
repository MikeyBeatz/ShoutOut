import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { createCapacityCampaignDefinition, initializeCapacityCampaign, CapacityCampaign } from './cloud_capacity_campaign.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read,
  beginCapacityCheckpointProbe } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40), manifestDigest = 'b'.repeat(64), fingerprint = 'c'.repeat(64);
function fixture(t, { cleanupCost = 1000 } = {}) {
  const folder = testCapacityFolder(t), bankPath = resolve(folder, 'bank.json');
  const legacy = { bank: { status: 'stopped', preflightRecovery: { consumed: true }, totals: { costMicros: 16902903 } },
    outcome: { oneRecoveryWindowConsumed: true, originalStopAndReservationsPreserved: true,
      reservations: { costMicros: 16902903 }, cleanup: { complete: true } },
    buildCost: { builds: Object.fromEntries(Array.from({ length: 8 }, (_, slot) => [slot, { czkUpper: .5 }])) },
    pricing: { setupReserveCzk: 115, grossApprovalCzk: 1000, planningTaxFraction: .21 } };
  const evidence = Object.fromEntries(Object.entries(legacy).map(([name, value]) => {
    const path = resolve(folder, 'old-' + name + '.json'); write(path, value);
    return [name, { path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }];
  }));
  const definition = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(folder, 'campaign.json'),
    runId: 'cleanup-batch-local-test', source, evidence });
  initializeCapacityCampaign(definition);
  write(bankPath, { source, digest: manifestDigest, totals: { costMicros: 0 }, operations: {}, campaignProofs: {} });
  const bounds = { 'operator.cleanup': { reads: 50, writes: 0, deletes: 50, costMicros: cleanupCost },
    getFeedPage: { reads: 2, writes: 0, costMicros: 1000 } };
  const open = () => { const result = new CapacityCampaign(definition); t.after(() => result.close()); return result; };
  const campaign = open(); campaign.bindRun({ runId: definition.runId, source, manifestDigest, bankPath, bounds });
  const action = slot => ({ runId: definition.runId, opId: 'cleanup/' + slot, attempt: 1,
    endpoint: 'operator.cleanup', fingerprint: hash({ digest: manifestDigest, slot }), units: bounds['operator.cleanup'] });
  const applyBank = (plan, length = 650) => {
    const bank = read(bankPath);
    for (const row of plan.reservations.slice(0, length)) {
      bank.operations[row.opId] = { endpoint: row.endpoint, fingerprint: row.fingerprint, bucket: 'lifecycle',
        attempts: 1, retryable: false, status: 'inflight' };
      bank.campaignProofs[row.opId + '/1'] = row.proof;
    }
    bank.totals.costMicros = Object.keys(bank.operations).length * cleanupCost;
    write(bankPath, bank); return bank;
  };
  return { definition, campaign, bankPath, bounds, action, open, applyBank };
}
function writes(campaign) {
  const persist = campaign.persist.bind(campaign); let count = 0;
  campaign.persist = () => { count++; return persist(); }; return () => count;
}

test('all650 cleanup reservations keep original per-slot proofs with one intent and one exact bank ACK write', t => {
  const f = fixture(t), count = writes(f.campaign), before = readFileSync(f.definition.ledgerPath);
  const plan = f.campaign.planCleanupSlots();
  assert.equal(plan.reservations.length, 650); assert.equal(plan.newReservations, 650); assert.equal(plan.addedCostMicros, 650000);
  assert.deepEqual(readFileSync(f.definition.ledgerPath), before); assert.equal(count(), 0);
  for (const [slot, row] of plan.reservations.entries()) {
    const identity = { opId: 'cleanup/' + slot, attempt: 1, endpoint: 'operator.cleanup',
      fingerprint: hash({ digest: manifestDigest, slot }), unitsDigest: hash(f.bounds['operator.cleanup']), costMicros: 1000 };
    assert.deepEqual(row, { ...identity, proof: hash({ definitionDigest: f.definition.digest,
      runId: f.definition.runId, ...identity }) });
  }
  const reserved = f.campaign.reserveCleanupSlots(); assert.deepEqual(reserved, plan); assert.equal(count(), 1);
  assert.equal(f.campaign.summary().chargedCostMicros, 650000);
  f.applyBank(plan);
  const readBank = f.campaign.readBoundBank.bind(f.campaign); let reads = 0;
  f.campaign.readBoundBank = () => { reads++; return readBank(); };
  assert.deepEqual(f.campaign.confirmCleanupSlots(), { confirmed: 650, newlyConfirmed: 650 });
  assert.equal(reads, 1); assert.equal(count(), 2);
  assert(Object.values(read(f.definition.ledgerPath).reservations).every(row => row.bankApplied));
  assert.deepEqual(f.campaign.confirmCleanupSlots(), { confirmed: 650, newlyConfirmed: 0 });
  assert.equal(reads, 2); assert.equal(count(), 2);
  const replay = f.campaign.reserveCleanupSlots(); assert.equal(replay.newReservations, 0); assert.equal(replay.addedCostMicros, 0);
  assert.equal(count(), 2);
});

test('valid already-funded prefix retains all statuses and ACKs; a stale plan cannot choose a new identity', t => {
  const f = fixture(t);
  for (const slot of [0, 1]) f.campaign.reserveAttempt(f.action(slot));
  const plan = f.campaign.planCleanupSlots(); f.applyBank(plan, 2);
  const row = f.campaign.state.reservations['cleanup/0/1'];
  f.campaign.confirmBankAttempt({ ...f.action(0), proof: row.proof });
  f.campaign.settleAttempt({ ...f.action(0), proof: row.proof, status: 'done', resultHash: hash('prior-response') });
  const prior = structuredClone(Object.fromEntries(['cleanup/0/1', 'cleanup/1/1'].map(key => [key, f.campaign.state.reservations[key]])));
  const count = writes(f.campaign); plan.reservations[0].costMicros = 0;
  const added = f.campaign.reserveCleanupSlots();
  assert.equal(added.newReservations, 648); assert.equal(added.addedCostMicros, 648000); assert.equal(count(), 1);
  for (const [key, previous] of Object.entries(prior)) assert.deepEqual(f.campaign.state.reservations[key], previous);
  f.applyBank(added); f.campaign.confirmCleanupSlots();
  assert.equal(f.campaign.state.reservations['cleanup/0/1'].status, 'done');
  assert.equal(f.campaign.state.reservations['cleanup/0/1'].resultHash, hash('prior-response'));
});

test('cleanup gaps, invalid prefix identities, missing funding and excess total cost fail before mutation', t => {
  const gap = fixture(t); gap.campaign.reserveAttempt(gap.action(1));
  const gapBytes = readFileSync(gap.definition.ledgerPath), count = writes(gap.campaign);
  assert.throws(() => gap.campaign.planCleanupSlots(), /cleanup-conflict/);
  assert.throws(() => gap.campaign.reserveCleanupSlots(), /cleanup-conflict/);
  assert.deepEqual(readFileSync(gap.definition.ledgerPath), gapBytes); assert.equal(count(), 0);
  const wrong = fixture(t); wrong.campaign.reserveAttempt({ ...wrong.action(0), fingerprint });
  const wrongBytes = readFileSync(wrong.definition.ledgerPath);
  assert.throws(() => wrong.campaign.reserveCleanupSlots(), /cleanup-conflict/);
  assert.deepEqual(readFileSync(wrong.definition.ledgerPath), wrongBytes);
  const tooMuch = fixture(t, { cleanupCost: 600000 }), bytes = readFileSync(tooMuch.definition.ledgerPath);
  assert.throws(() => tooMuch.campaign.reserveCleanupSlots(), /budget-exhausted/);
  assert.deepEqual(readFileSync(tooMuch.definition.ledgerPath), bytes);
  const missing = fixture(t), missingBytes = readFileSync(missing.definition.ledgerPath);
  assert.throws(() => missing.campaign.confirmCleanupSlots(), /not-funded/);
  assert.deepEqual(readFileSync(missing.definition.ledgerPath), missingBytes);
});

test('all650 bank rows and proofs are verified before any ACK and each changed bank field is refused', t => {
  const f = fixture(t), plan = f.campaign.reserveCleanupSlots(), bank = f.applyBank(plan);
  const original = readFileSync(f.definition.ledgerPath), count = writes(f.campaign);
  const mutations = [value => { delete value.operations['cleanup/649']; },
    value => { value.operations['cleanup/649'].attempts = 2; },
    value => { value.operations['cleanup/649'].bucket = 'measure'; },
    value => { value.operations['cleanup/649'].retryable = true; },
    value => { value.operations['cleanup/649'].fingerprint = fingerprint; },
    value => { value.campaignProofs['cleanup/649/1'] = 'f'.repeat(64); },
    value => { value.digest = 'f'.repeat(64); }];
  for (const mutate of mutations) {
    const changed = structuredClone(bank); mutate(changed); write(f.bankPath, changed);
    assert.throws(() => f.campaign.confirmCleanupSlots(), /bank-(?:regressed|conflict|binding)/);
    assert.deepEqual(readFileSync(f.definition.ledgerPath), original); assert.equal(count(), 0);
  }
  write(f.bankPath, bank); assert.equal(f.campaign.confirmCleanupSlots().newlyConfirmed, 650); assert.equal(count(), 1);
});

test('only canonical cleanup0 through649 attempt1 can be carried into the fixed group', t => {
  for (const change of [{ opId: 'cleanup/650' }, { opId: 'cleanup/00' }, { opId: 'cleanup/0/extra' }, { attempt: 2 }]) {
    const f = fixture(t); f.campaign.reserveAttempt({ ...f.action(0), ...change });
    const bytes = readFileSync(f.definition.ledgerPath), count = writes(f.campaign);
    assert.throws(() => f.campaign.planCleanupSlots(), /cleanup-conflict/);
    assert.throws(() => f.campaign.reserveCleanupSlots(), /cleanup-conflict/);
    assert.deepEqual(readFileSync(f.definition.ledgerPath), bytes); assert.equal(count(), 0);
  }
});

test('STOP forbids any missing reservation but permits exact funded replay and ACK reconciliation', t => {
  const missing = fixture(t); missing.campaign.stop('operator-stop');
  const missingBytes = readFileSync(missing.definition.ledgerPath);
  assert.throws(() => missing.campaign.reserveCleanupSlots(), /campaign-stopped/);
  assert.deepEqual(readFileSync(missing.definition.ledgerPath), missingBytes);
  const funded = fixture(t), plan = funded.campaign.reserveCleanupSlots(); funded.campaign.stop('operator-stop');
  const charged = funded.campaign.summary().chargedCostMicros; funded.applyBank(plan);
  assert.equal(funded.campaign.reserveCleanupSlots().newReservations, 0);
  assert.equal(funded.campaign.confirmCleanupSlots().newlyConfirmed, 650);
  assert.equal(funded.campaign.summary().chargedCostMicros, charged); assert.equal(funded.campaign.summary().status, 'stopped');
});

test('intent writes with unknown before/after-rename outcome close the owner and recover only identical funding', t => {
  for (const afterRename of [false, true]) {
    const f = fixture(t), previous = structuredClone(f.campaign.state), persist = f.campaign.persist.bind(f.campaign);
    const failure = Error('unknown-intent-write');
    f.campaign.persist = () => { if (afterRename) persist(); throw failure; };
    assert.throws(() => f.campaign.reserveCleanupSlots(), error => error === failure);
    assert.equal(f.campaign.closed, true); assert.deepEqual(f.campaign.state, previous);
    assert.throws(() => f.campaign.reserveCleanupSlots(), /campaign-closed/);
    const reopened = f.open(), count = writes(reopened), before = reopened.summary().chargedCostMicros;
    assert.equal(before, afterRename ? 650000 : 0);
    const recovered = reopened.reserveCleanupSlots();
    assert.equal(recovered.newReservations, afterRename ? 0 : 650);
    assert.equal(reopened.summary().chargedCostMicros, 650000); assert.equal(count(), afterRename ? 0 : 1);
  }
});

test('unknown ACK write closes memory while durable replay never loses funding or creates a new charge', t => {
  for (const afterRename of [false, true]) {
    const f = fixture(t), plan = f.campaign.reserveCleanupSlots(); f.applyBank(plan);
    const previous = structuredClone(f.campaign.state), persist = f.campaign.persist.bind(f.campaign), failure = Error('unknown-ack-write');
    f.campaign.persist = () => { if (afterRename) persist(); throw failure; };
    assert.throws(() => f.campaign.confirmCleanupSlots(), error => error === failure);
    assert.equal(f.campaign.closed, true); assert.deepEqual(f.campaign.state, previous);
    const reopened = f.open(), count = writes(reopened);
    assert.equal(reopened.confirmCleanupSlots().newlyConfirmed, afterRename ? 0 : 650);
    assert.equal(count(), afterRename ? 0 : 1); assert.equal(reopened.summary().chargedCostMicros, 650000);
  }
});

test('proof reuse eliminates repeated row hashes but every reopen fully validates the persisted identities again', t => {
  const f = fixture(t); f.campaign.reserveCleanupSlots();
  const p = beginCapacityCheckpointProbe(); t.after(() => p.close());
  f.campaign.validate(); const first = p.snapshot().digestCalls;
  f.campaign.validate(); assert.equal(p.snapshot().digestCalls - first, first);
  assert(first < 20, 'fresh per-endpoint bounds/run checks remain; unchanged650 proof hashes are reused');
  f.campaign.close(); const before = p.snapshot().digestCalls, reopened = f.open();
  assert(p.snapshot().digestCalls - before >= 650, 'new owner has no proof cache from the old process');
  assert.equal(reopened.summary().reservations, 650);
});

test('in-place mutations cannot bypass cached proof, fresh bounds, totals, status or extra-field validation', t => {
  const f = fixture(t); f.campaign.reserveCleanupSlots();
  const row = f.campaign.state.reservations['cleanup/0/1'], original = structuredClone(row), cost = f.campaign.state.chargedCostMicros;
  const mutations = [() => { row.opId = 'foreign'; }, () => { row.attempt = 2; }, () => { row.endpoint = 'getFeedPage'; },
    () => { row.fingerprint = fingerprint; }, () => { row.unitsDigest = fingerprint; }, () => { row.costMicros++; },
    () => { row.proof = fingerprint; }, () => { row.bankApplied = 'true'; }, () => { row.status = 'unrecognized'; },
    () => { row.status = 'done'; row.resultHash = 'not-a-digest'; }, () => { row.unsignedExtra = 'must-be-checked'; },
    () => { f.campaign.state.run.bounds['operator.cleanup'].reads++; }, () => { f.campaign.state.chargedCostMicros++; }];
  for (const mutate of mutations) {
    mutate(); assert.throws(() => f.campaign.validate(), /campaign-/);
    for (const key of Object.keys(row)) if (!Object.hasOwn(original, key)) delete row[key];
    Object.assign(row, original); f.campaign.state.chargedCostMicros = cost;
    f.campaign.state.run.bounds['operator.cleanup'].reads = 50;
    assert.doesNotThrow(() => f.campaign.validate());
  }
  // Extra signed identity fields retain their legacy canonical contract, but
  // they cannot use the generated-row primitive cache.
  row.extra = { value: 1 };
  const { proof: _proof, status: _status, resultHash: _resultHash, bankApplied: _bankApplied, ...identity } = row;
  row.proof = hash({ definitionDigest: f.definition.digest, runId: f.definition.runId, ...identity });
  assert.doesNotThrow(() => f.campaign.validate());
  row.extra.value = 2; assert.throws(() => f.campaign.validate(), /reservation-proof/);
});

test('nonprimitive legacy identity fields retain full hashing and nested mutations cannot reuse a primitive proof cache', t => {
  for (const field of ['fingerprint', 'opId']) {
    const f = fixture(t); f.campaign.reserveCleanupSlots();
    const row = f.campaign.state.reservations['cleanup/0/1'];
    // The historical regex/key checks coerce these values. Preserve that
    // contract through the original canonical hash, without caching an object
    // reference as if it were an immutable primitive input.
    row[field] = field === 'fingerprint' ? [row.fingerprint] : new String(row.opId);
    const { proof: _proof, status: _status, resultHash: _resultHash, bankApplied: _bankApplied, ...identity } = row;
    row.proof = hash({ definitionDigest: f.definition.digest, runId: f.definition.runId, ...identity });
    assert.doesNotThrow(() => f.campaign.validate());
    assert.doesNotThrow(() => f.campaign.validate());
    if (field === 'fingerprint') row.fingerprint[0] = 'd'.repeat(64);
    else row.opId.extraIdentity = 'nested mutation';
    assert.throws(() => f.campaign.validate(), /reservation-proof/);
  }
});
