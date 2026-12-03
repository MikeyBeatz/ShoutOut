import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CapacityBank, capacitySchedule } from './cloud_capacity_core.mjs';
import { CapacityCampaign } from './cloud_capacity_campaign.mjs';
import { createCapacityAdmissionFence } from './cloud_capacity_admission.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { isCapacityAppendImmutableRow } from './cloud_capacity_append_store.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const format = 'append-v1';
function fixture(t, storageFormat = format) {
  const f = createCapacityPreparedFixture({ ...(storageFormat ? { storageFormat } : {}) });
  const bankFile = resolve(f.directory, 'bank.json');
  let campaign = f.campaign, bank;
  const open = () => bank = new CapacityBank(f.manifest, bankFile, { campaign, admission: f.options.admission,
    now: () => 1796256000000, ...(storageFormat ? { storageFormat } : {}) });
  const reopen = () => {
    bank.close(); campaign.close();
    campaign = new CapacityCampaign(f.definition, undefined, { ...(storageFormat ? { storageFormat } : {}) });
    return open();
  };
  t.after(async () => { bank?.close(); campaign.close(); await f.dispose(); });
  open();
  return { manifest: f.manifest, admission: f.options.admission, definition: f.definition, bankFile, reopen,
    get bank() { return bank; }, get campaign() { return campaign; } };
}
const lifecycle = id => ({ id, endpoint: 'operator.install', fingerprint: hash(id), bucket: 'lifecycle', retryable: false });
function immutable(row) {
  assert.equal(Object.isFrozen(row), true);
  assert.equal(isCapacityAppendImmutableRow(row), true);
}

test('append public rows freeze after commit and ACK, settlement and STOP replace rather than mutate old rows', t => {
  const f = fixture(t), id = 'management/prior/0', request = lifecycle(id);
  const confirm = f.campaign.confirmBankAttempt.bind(f.campaign); let intent;
  f.campaign.confirmBankAttempt = args => {
    intent = f.campaign.state.reservations[id + '/1']; immutable(intent);
    assert.equal(intent.bankApplied, false);
    const result = confirm(args), confirmed = f.campaign.state.reservations[id + '/1'];
    immutable(confirmed); assert.notEqual(confirmed, intent);
    assert.equal(intent.bankApplied, false); assert.equal(confirmed.bankApplied, true);
    return result;
  };
  f.bank.reserve(request);
  f.campaign.confirmBankAttempt = confirm;
  const inflight = f.bank.state.operations[id], acknowledged = f.campaign.state.reservations[id + '/1'];
  immutable(inflight); immutable(acknowledged);
  assert.throws(() => { inflight.status = 'done'; }, TypeError);
  assert.throws(() => { acknowledged.bankApplied = false; }, TypeError);
  assert.throws(() => { delete inflight.fingerprint; }, TypeError);
  const acceptedHash = hash('accepted-lifecycle');
  f.bank.settle(id, 'done', acceptedHash);
  const settled = f.bank.state.operations[id]; immutable(settled);
  assert.notEqual(settled, inflight); assert.equal(inflight.status, 'inflight'); assert.equal(settled.status, 'done');
  f.campaign.settleAttempt({ runId: f.manifest.run.id, opId: id, attempt: 1, proof: acknowledged.proof,
    status: 'done', resultHash: acceptedHash });
  const financialDone = f.campaign.state.reservations[id + '/1']; immutable(financialDone);
  assert.notEqual(financialDone, acknowledged); assert.equal(acknowledged.status, 'reserved'); assert.equal(financialDone.status, 'done');
  const pendingId = 'management/prior/1'; f.bank.reserve(lifecycle(pendingId));
  const pending = f.bank.state.operations[pendingId], financial = f.campaign.state.reservations[pendingId + '/1'];
  immutable(pending); immutable(financial);
  f.bank.stop('manual-stop');
  immutable(f.bank.state.operations[pendingId]);
  assert.notEqual(f.bank.state.operations[pendingId], pending); assert.equal(pending.status, 'inflight');
  assert.equal(f.bank.state.operations[pendingId].status, 'uncertain');
  assert.equal(f.campaign.state.reservations[pendingId + '/1'], financial, 'unmodified committed financial row remains safely shared');
});

test('retry and cold reopen preserve prior frozen rows while current append rows use copy-on-write', t => {
  const f = fixture(t);
  for (const phase of ['seed', 'seededReadiness', 'measuring']) f.bank.fence.enter(phase);
  const action = capacitySchedule(f.manifest).find(row => row.endpoint === 'getFeedPage');
  const request = { id: action.id, endpoint: action.endpoint, fingerprint: hash('fixed-retry'), retryable: true };
  f.bank.reserve(request);
  const firstInflight = f.bank.state.operations[action.id]; immutable(firstInflight);
  f.bank.settle(action.id, 'uncertain');
  const firstUnknown = f.bank.state.operations[action.id], firstFinancial = f.campaign.state.reservations[action.id + '/1'];
  immutable(firstUnknown); immutable(firstFinancial);
  assert.notEqual(firstUnknown, firstInflight); assert.equal(firstInflight.status, 'inflight');
  assert.equal(f.bank.reserve(request).attempt, 2);
  const retryInflight = f.bank.state.operations[action.id]; immutable(retryInflight);
  assert.notEqual(retryInflight, firstUnknown); assert.equal(firstUnknown.attempts, 1);
  assert.equal(retryInflight.attempts, 2); assert.equal(firstUnknown.status, 'uncertain');
  assert.equal(f.campaign.state.reservations[action.id + '/1'], firstFinancial);
  const cost = f.bank.state.totals.costMicros;
  f.reopen();
  const recovered = f.bank.state.operations[action.id]; immutable(recovered);
  assert.equal(recovered.status, 'uncertain'); assert.equal(recovered.attempts, 2);
  assert.equal(retryInflight.status, 'inflight', 'reopen cannot mutate an object retained from the former owner');
  assert.equal(f.bank.state.totals.costMicros, cost); assert.equal(f.campaign.state.chargedCostMicros, cost);
});

test('append COW keeps the exact legacy row JSON shape and values without adding storage metadata', t => {
  const append = fixture(t), legacy = fixture(t, null), id = 'management/prior/0';
  for (const f of [append, legacy]) { f.bank.reserve(lifecycle(id)); f.bank.settle(id, 'done', hash('same-result')); }
  assert.equal(JSON.stringify(append.bank.state.operations[id]), JSON.stringify(legacy.bank.state.operations[id]));
  immutable(append.bank.state.operations[id]); assert.equal(Object.isFrozen(legacy.bank.state.operations[id]), false);
  const actual = append.campaign.state.reservations[id + '/1'], reference = legacy.campaign.state.reservations[id + '/1'];
  immutable(actual); assert.equal(Object.isFrozen(reference), false);
  const { proof, bankApplied: _ack, status: _status, resultHash: _result, ...identity } = actual;
  assert.equal(proof, hash({ definitionDigest: append.definition.digest, runId: append.definition.runId, ...identity }));
  // Separate temporary definitions have different path-bound proof identities;
  // normalize only that expected proof value, retaining exact legacy key order.
  assert.equal(JSON.stringify({ ...actual, proof: reference.proof }), JSON.stringify(reference));
});

test('immutable admission save shares only verified rows while headers, maps, elapsed and public snapshots stay isolated', t => {
  const f = fixture(t), saved = [];
  const fence = createCapacityAdmissionFence(f.admission, f.manifest, { startedAt: 1796256000000,
    now: () => 1796256000000, immutableRows: true, save: value => saved.push(value) });
  fence.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' });
  const first = saved.at(-1), key = hash({ id: 'identity/0', attempt: 1 }), row = first.requests[key]; immutable(row);
  assert.throws(() => { row.endpoint = 'auth.lookup'; }, TypeError);
  first.requests[key] = { changedOutside: true }; first.elapsed.preparation = 77; first.phase = 'cleanup';
  fence.reserve({ id: 'identity/1', endpoint: 'auth.sign', bucket: 'lifecycle' });
  const second = saved.at(-1);
  assert.notEqual(second, first); assert.notEqual(second.requests, first.requests); assert.notEqual(second.elapsed, first.elapsed);
  assert.equal(second.requests[key], row); assert.equal(second.phase, 'preparation'); assert.equal(second.elapsed.preparation, 0);
  const publicView = fence.snapshot();
  assert.notEqual(publicView.requests[key], row);
  publicView.requests[key].endpoint = 'auth.lookup'; publicView.elapsed.preparation = 99;
  assert.equal(fence.snapshot().requests[key].endpoint, 'auth.sign'); assert.equal(fence.snapshot().elapsed.preparation, 0);
});

test('legacy admission defaults and nested restored rows retain deep-copy fallback isolation', t => {
  const f = fixture(t), saved = [];
  const legacy = createCapacityAdmissionFence(f.admission, f.manifest, { startedAt: 1796256000000,
    now: () => 1796256000000, save: value => saved.push(value) });
  legacy.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle' });
  const key = hash({ id: 'identity/0', attempt: 1 }), first = saved.at(-1).requests[key];
  assert.equal(Object.isFrozen(first), false); first.endpoint = 'auth.lookup';
  assert.equal(legacy.snapshot().requests[key].endpoint, 'auth.sign');
  const restored = legacy.snapshot(); restored.requests[key].extra = { nested: 7 };
  const copies = []; let time = 1796256000000;
  const fence = createCapacityAdmissionFence(f.admission, f.manifest, { startedAt: time, now: () => time,
    state: restored, immutableRows: true, save: value => copies.push(value) });
  fence.check(); const nested = copies.at(-1).requests[key];
  assert.equal(isCapacityAppendImmutableRow(nested), false);
  nested.extra.nested = 99;
  assert.equal(fence.snapshot().requests[key].extra.nested, 7);
  time++; fence.check();
  assert.notEqual(copies.at(-1).requests[key], nested);
  assert.equal(copies.at(-1).requests[key].extra.nested, 7);
});

test('fresh mutable bounds, totals and limits are still validated in append and legacy modes', async t => {
  for (const storageFormat of [format, null]) for (const mutation of ['bounds', 'totals', 'limits'])
    await t.test((storageFormat ?? 'legacy') + '-' + mutation, t => {
      const f = fixture(t, storageFormat), id = 'management/prior/0';
      f.bank.reserve(lifecycle(id)); f.bank.settle(id, 'done', hash('confirmed'));
      const bankBytes = readFileSync(f.bankFile), campaignBytes = readFileSync(f.definition.ledgerPath);
      if (mutation === 'bounds') f.bank.manifest.bounds['operator.install'].reads++;
      else if (mutation === 'totals') f.bank.state.totals.costMicros++;
      else f.bank.manifest.limits.costMicros = f.bank.state.totals.costMicros - 1;
      assert.throws(() => f.bank.persist(), /capacity-/);
      assert.deepEqual(readFileSync(f.bankFile), bankBytes); assert.deepEqual(readFileSync(f.definition.ledgerPath), campaignBytes);
    });
});

test('lost append settlement acknowledgement closes its owner and never restores charged funds or changes retained frozen rows', t => {
  const f = fixture(t), id = 'management/prior/0'; f.bank.reserve(lifecycle(id));
  const prior = f.bank.state.operations[id], cost = f.bank.state.totals.costMicros, store = f.bank.appendStore,
    failure = Error('lost-settlement-append-ack'), accepted = hash('accepted-before-lost-local-ack');
  immutable(prior);
  let once = false;
  f.bank.appendStore = { ...store, write(...args) {
    const receipt = store.write(...args);
    if (!once) { once = true; throw failure; }
    return receipt;
  } };
  assert.throws(() => f.bank.settle(id, 'done', accepted), error => error === failure);
  assert.equal(f.bank.closed, true); assert.equal(prior.status, 'inflight');
  f.reopen();
  const row = f.bank.state.operations[id]; immutable(row);
  assert.equal(row.status, 'done'); assert.equal(row.resultHash, accepted);
  assert.equal(f.bank.state.totals.costMicros, cost); assert.equal(f.campaign.state.chargedCostMicros, cost);
  assert.deepEqual(f.bank.reserve(lifecycle(id)), { done: true, resultHash: accepted });
  assert.equal(f.bank.state.totals.costMicros, cost);
});
