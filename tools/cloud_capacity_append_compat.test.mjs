import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, readdirSync, appendFileSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { CapacityBank, createCapacityManifest, capacitySchedule, readCapacityBankAppendEvidence,
  capacityBankAppendBinding } from './cloud_capacity_core.mjs';
import { CapacityCampaign, createCapacityCampaignDefinition, initializeCapacityCampaign,
  readCapacityCampaignAppendEvidence, capacityCampaignAppendBinding } from './cloud_capacity_campaign.mjs';
import { createCapacityAdmission } from './cloud_capacity_admission.mjs';
import { capacityPreparedPlan } from './cloud_capacity_prepared_fixture.mjs';
import { liveCapacityBounds, prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';
import { openCapacityAppendStore } from './cloud_capacity_append_store.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';

const canonical = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
Object.freeze(canonical);
const sha = value => createHash('sha256').update(value).digest('hex');
const format = 'append-v1';

function fixture(t, storageFormat = format) {
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'shoutout-append-compat-'));
  const old = resolve(folder, 'old'), next = resolve(folder, 'new'); mkdirSync(old); mkdirSync(next);
  const legacy = { bank: { status: 'stopped', preflightRecovery: { consumed: true }, totals: { costMicros: 16902903 } },
    outcome: { oneRecoveryWindowConsumed: true, originalStopAndReservationsPreserved: true,
      reservations: { costMicros: 16902903 }, cleanup: { complete: true } },
    buildCost: { builds: Object.fromEntries(Array.from({ length: 8 }, (_, slot) => [slot, { czkUpper: .5 }])) },
    pricing: { setupReserveCzk: 115, grossApprovalCzk: 1000, planningTaxFraction: .21 } };
  const evidence = Object.fromEntries(Object.entries(legacy).map(([name, value]) => {
    const path = resolve(old, name + '.json'); write(path, value); return [name, { path, sha256: sha(readFileSync(path)) }];
  }));
  const source = 'a'.repeat(40), definition = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk',
    ledgerPath: resolve(next, 'campaign.json'), runId: 'append-compat-local', source, evidence });
  initializeCapacityCampaign(definition, { ...(storageFormat ? { storageFormat } : {}) });
  const draft = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: definition.runId, campaignDigest: definition.digest, admissionDigest: '0'.repeat(64) } });
  const admission = createCapacityAdmission(draft, capacityPreparedPlan()), manifest = createCapacityManifest({ ...draft,
    run: { ...draft.run, admissionDigest: admission.digest } });
  const bankFile = resolve(next, 'bank.json'), campaignFile = definition.ledgerPath, otherOwners = [];
  let campaign = null, bank = null, now = 1796256000000;
  const close = () => { bank?.close(); campaign?.close(); };
  const open = () => {
    campaign = null; bank = null;
    campaign = new CapacityCampaign(definition, undefined, { ...(storageFormat ? { storageFormat } : {}) });
    try { bank = new CapacityBank(manifest, bankFile, { campaign, admission, now: () => now,
      ...(storageFormat ? { storageFormat } : {}) }); }
    catch (error) { campaign.close(); throw error; }
    return bank;
  };
  t.after(() => {
    for (const owner of otherOwners) owner.close(); close();
    if (dirname(folder) !== base || !folder.startsWith(base + sep) || !folder.split(sep).at(-1).startsWith('shoutout-append-compat-'))
      throw Error('invalid-test-cleanup');
    rmSync(folder, { recursive: true, force: true });
  });
  const bankEvidence = () => readCapacityBankAppendEvidence(bankFile, manifest);
  const campaignEvidence = () => readCapacityCampaignAppendEvidence(campaignFile, definition);
  const own = owner => { otherOwners.push(owner); return owner; };
  open();
  return { folder, next, definition, manifest, admission, evidence, bankFile, campaignFile, close, open,
    reopen: () => { close(); return open(); }, bankEvidence, campaignEvidence, own,
    get bank() { return bank; }, get campaign() { return campaign; },
    advance: milliseconds => { now += milliseconds; } };
}

function assertFinancials(f) {
  const bank = f.bankEvidence().state, campaign = f.campaignEvidence().state;
  assert.equal(bank.totals.costMicros, campaign.chargedCostMicros);
  assert.equal(Object.keys(bank.campaignProofs).length, bank.totals.attempts);
  assert.equal(Object.keys(bank.admissionState.requests).length, bank.totals.attempts);
  for (const value of Object.values(f.evidence)) assert.equal(sha(readFileSync(value.path)), value.sha256);
  const summary = f.campaign.summary();
  assert.equal(summary.carriedOperationMicros, 16902903); assert.equal(summary.carriedSetupMicros, 115000000);
  assert.equal(summary.newSetupMicros, 115000000); assert.equal(summary.newOperationCapMicros, 330000000);
  return { bank, campaign };
}

test('default legacyv2 checkpoints keep their old canonical payload and reopen without append artifacts', t => {
  const f = fixture(t, null);
  f.bank.preallocateCleanupSlots();
  const before = { bank: readFileSync(f.bankFile), campaign: readFileSync(f.campaignFile), files: readdirSync(f.next).sort() };
  for (const path of [f.bankFile, f.campaignFile]) {
    const { checksum, ...state } = JSON.parse(readFileSync(path, 'utf8'));
    assert.equal(checksum, sha(canonical(state)));
    assert.equal(readFileSync(path, 'utf8'), JSON.stringify({ ...state, checksum }));
  }
  // Make every pending legacy cleanup slot DONE before reopening, so the
  // original inflight->uncertain recovery transition does not alter bytes.
  f.bank.settleUnusedCleanup(0);
  const bytes = { bank: readFileSync(f.bankFile), campaign: readFileSync(f.campaignFile) };
  f.reopen();
  assert.deepEqual(readFileSync(f.bankFile), bytes.bank);
  assert.deepEqual(readFileSync(f.campaignFile), bytes.campaign);
  assert.deepEqual(readdirSync(f.next).sort(), before.files);
  assert(before.files.every(name => !/append|ndjson/.test(name)));
});

test('fixed legacyv2 shape preserves a frozen original raw-SHA canary', t => {
  const f = fixture(t, null), path = resolve(f.next, 'legacy-canary.json');
  const state = { digest: 'd'.repeat(64), source: 'a'.repeat(40), startedAt: 1, status: 'stopped',
    totals: { attempts: 1, measureAttempts: 0, lifecycleAttempts: 1, reads: 50, indexReadBatches: 1, writes: 0,
      deletes: 50, cpuMillis: 0, gibMillis: 0, egressBytes: 524288, logBytes: 32768, costMicros: 4714 },
    run: { id: 'local-only-canary', campaignDigest: 'b'.repeat(64), admissionDigest: 'c'.repeat(64) },
    campaignProofs: { 'cleanup/0/1': 'e'.repeat(64) }, admissionState: null,
    operations: { 'cleanup/0': { endpoint: 'operator.cleanup', fingerprint: 'f'.repeat(64), bucket: 'lifecycle',
      retryable: false, attempts: 1, status: 'uncertain' } },
    stopReason: 'manual-stop', heartbeatAt: 1, scheduleStartedAt: null, scheduleSamples: {} };
  const payload = JSON.stringify({ ...state, checksum: sha(canonical(state)) });
  assert.equal(sha(payload), '6e556e1b36de3f598ad948346a35b111ef717fdd1b3c23855f21a1d24d214031');
  write(path, state);
  assert.equal(readFileSync(path, 'utf8'), payload);
  assert.equal(sha(readFileSync(path)), '6e556e1b36de3f598ad948346a35b111ef717fdd1b3c23855f21a1d24d214031');
});

test('new append activation excludes old owners and subsequently refuses default legacy writers', t => {
  const f = fixture(t);
  assert.throws(() => new CapacityCampaign(f.definition, undefined, { storageFormat: format, recoverDeadOwner: true }), /owner-active/);
  assert.throws(() => new CapacityBank(f.manifest, f.bankFile, { campaign: f.campaign, admission: f.admission,
    storageFormat: format, recoverDeadOwner: true }), /owner-active/);
  f.bank.preallocateCleanupSlots(); f.close();
  const before = { bank: readFileSync(f.bankFile), campaign: readFileSync(f.campaignFile) };
  assert.throws(() => new CapacityCampaign(f.definition), /append|checkpoint|ledger|format/);
  assert.throws(() => new CapacityBank(f.manifest, f.bankFile, { campaign: f.campaign, admission: f.admission }),
    /append|checkpoint|ledger|format/);
  assert.deepEqual(readFileSync(f.bankFile), before.bank); assert.deepEqual(readFileSync(f.campaignFile), before.campaign);
  f.open(); const actual = assertFinancials(f);
  assert.equal(actual.bank.totals.attempts, 650);
});

test('append actions expose matching cold projections and full bank/ACK history after restart', t => {
  const f = fixture(t); f.bank.preallocateCleanupSlots();
  const first = f.bankEvidence().receipt;
  f.bank.startSchedule(1796256000000); f.advance(1); f.bank.heartbeat();
  const id = 'management/prior/0', request = { id, endpoint: 'operator.install', fingerprint: hash(id), bucket: 'lifecycle', retryable: false };
  f.bank.reserve(request);
  const reserved = f.bankEvidence();
  assert(reserved.receipt.seq > first.seq);
  assert.equal(reserved.receipt.bindingDigest, hash(capacityBankAppendBinding(f.manifest)));
  assert.equal(reserved.at(reserved.receipt, ['operations', id]).status, 'inflight');
  assert.equal(reserved.at(first, ['operations', id]), undefined);
  f.bank.settle(id, 'done', hash({ synthetic: true }));
  const settled = f.bankEvidence();
  assert.equal(settled.state.operations[id].status, 'done');
  assert.equal(settled.at(reserved.receipt, ['operations', id]).status, 'inflight', 'an ACK prefix cannot drift to later mutable state');
  const before = assertFinancials(f), cost = before.bank.totals.costMicros;
  assert.equal(before.bank.operations[id].status, 'done');
  f.reopen(); const after = assertFinancials(f);
  assert.deepEqual(after.bank.totals, before.bank.totals); assert.equal(after.campaign.chargedCostMicros, cost);
  assert.equal(after.bank.startedAt, before.bank.startedAt);
  assert.equal(after.bank.operations[id].resultHash, before.bank.operations[id].resultHash);
  assert.doesNotThrow(() => f.campaign.verifyAppliedBank());
});

test('unknown financial append acknowledgement preserves its charged orphan and original STOP across restart', t => {
  const f = fixture(t), store = f.campaign.appendStore, failure = Error('lost-campaign-append-ack');
  let once = false;
  f.campaign.appendStore = { ...store, write(...args) {
    const receipt = store.write(...args);
    if (!once) { once = true; throw failure; }
    return receipt;
  } };
  const request = { id: 'management/prior/0', endpoint: 'operator.install', fingerprint: hash('fixed-append-attempt'), bucket: 'lifecycle', retryable: false };
  assert.throws(() => f.bank.reserve(request), error => error === failure);
  const charged = f.campaignEvidence().state.chargedCostMicros;
  assert.equal(charged, f.manifest.bounds['operator.install'].costMicros);
  assert.equal(f.campaign.closed, true);
  const orphan = structuredClone(f.campaignEvidence().state.reservations[request.id + '/1']);
  assert.equal(orphan.bankApplied, false);
  f.reopen();
  assert.equal(f.bank.state.status, 'stopped'); assert.equal(f.campaign.state.status, 'stopped');
  assert.throws(() => f.bank.reserve(request), /not-active|stopped/);
  const bank = f.bankEvidence().state, campaign = f.campaignEvidence().state;
  assert.equal(bank.totals.attempts, 0); assert.equal(campaign.chargedCostMicros, charged);
  assert.equal(Object.keys(bank.admissionState.requests).length, 1, 'the durable admission allowance is not refunded');
  assert.equal(Object.keys(campaign.reservations).length, 1);
  assert.deepEqual(campaign.reservations[request.id + '/1'], orphan);
});

test('unknown transport remains paid; safe retry and STOP preserve original limits and funded650 cleanup', async t => {
  const f = fixture(t); f.bank.preallocateCleanupSlots();
  for (const phase of ['seed', 'seededReadiness', 'measuring']) f.bank.fence.enter(phase);
  const action = capacitySchedule(f.manifest).find(row => row.endpoint === 'getFeedPage');
  const request = { id: action.id, endpoint: action.endpoint, fingerprint: hash('same-physical-action'), bucket: 'measure', retryable: true };
  f.bank.reserve(request); f.bank.settle(action.id, 'uncertain');
  const firstCost = assertFinancials(f).bank.totals.costMicros;
  f.reopen(); assert.equal(f.bank.state.operations[action.id].status, 'uncertain');
  assert.equal(f.bank.reserve(request).attempt, 2);
  f.bank.settle(action.id, 'done', hash('second-wire-confirmation')); f.bank.stop('manual-stop');
  const stopped = assertFinancials(f);
  assert.equal(stopped.bank.totals.costMicros, firstCost + f.manifest.bounds[action.endpoint].costMicros);
  assert.equal(stopped.bank.status, 'stopped'); assert.equal(stopped.campaign.status, 'stopped');
  const escrow = f.own(prepareCapacityCleanupEscrow(f.manifest, f.bank, resolve(f.next, 'cleanup-escrow.json')));
  let cleanupCalls = 0;
  await escrow.request(hash('funded-cleanup'), async () => { cleanupCalls++; return { absent: true }; }); escrow.finish();
  assert.equal(cleanupCalls, 1); assert.equal(escrow.remaining(), 0);
  assert.deepEqual(assertFinancials(f).bank.totals, stopped.bank.totals);
  f.reopen();
  assert.throws(() => f.bank.reserve({ ...request, id: 'new-after-stop' }), /not-active|stopped/);
  assert.equal(f.bank.manifest.limits.oversightMs, 30000); assert.equal(f.bank.manifest.limits.durationMs, 1800000);
  assert.equal(f.bank.manifest.limits.costMicros, 330000000);
});

test('cold campaign rejects uncovered, foreign or genuinely earlier bank-prefix ACK metadata', async t => {
  for (const variation of ['missing-witness', 'foreign-bank', 'earlier-prefix']) await t.test(variation, t => {
    const f = fixture(t), id = 'management/prior/0'; let early;
    const reserve = f.campaign.reserveAttempt.bind(f.campaign);
    f.campaign.reserveAttempt = (...args) => { early = f.bankEvidence().receipt; return reserve(...args); };
    f.campaign.confirmBankAttempt = () => { throw Error('stop-before-ACK-fixture'); };
    assert.throws(() => f.bank.reserve({ id, endpoint: 'operator.install', fingerprint: hash(id), bucket: 'lifecycle', retryable: false }),
      /stop-before-ACK-fixture/);
    assert.equal(f.bankEvidence().at(early, ['operations', id]), undefined);
    f.close();
    const store = f.own(openCapacityAppendStore(f.campaignFile, { kind: 'campaign', binding: capacityCampaignAppendBinding(f.definition) }));
    const state = structuredClone(store.read()); state.reservations[id + '/1'].bankApplied = true;
    let witness;
    if (variation === 'earlier-prefix') witness = { bank: early, keys: [id + '/1'] };
    else if (variation === 'foreign-bank') {
      const foreign = fixture(t); witness = { bank: foreign.bankEvidence().receipt, keys: [id + '/1'] }; foreign.close();
      assert.notEqual(witness.bank.bindingDigest, early.bindingDigest);
    }
    store.write(state, witness ? { witness } : {}); store.close();
    assert.throws(() => new CapacityCampaign(f.definition, undefined, { storageFormat: format }), /append|ACK|ack|bank|witness|prefix|proof|binding/);
  });
});

test('partial tails, exact-frame truncation and middle damage never become a valid shorter free history', async t => {
  for (const variation of ['extra-partial-tail', 'truncated-byte', 'exact-frame-truncation', 'middle-byte']) await t.test(variation, t => {
    const f = fixture(t); f.bank.preallocateCleanupSlots(); f.bank.stop('manual-stop'); f.close();
    const log = f.bankFile + '.append.ndjson', bytes = readFileSync(log), marker = readFileSync(f.bankFile);
    assert(log.startsWith(f.folder + sep));
    if (variation === 'extra-partial-tail') appendFileSync(log, '{"unknown');
    else if (variation === 'truncated-byte') truncateSync(log, bytes.length - 1);
    else if (variation === 'exact-frame-truncation') {
      const boundary = bytes.lastIndexOf(10, bytes.length - 2); assert(boundary > 0);
      truncateSync(log, boundary + 1);
    } else {
      const changed = Buffer.from(bytes); changed[Math.floor(changed.length / 2)] ^= 1; writeFileSync(log, changed);
    }
    const damaged = readFileSync(log), campaign = readFileSync(f.campaignFile);
    assert.throws(() => f.bankEvidence(), /append|corrupt|checksum|tail|seal|history|length|head/);
    assert.throws(() => f.open(), /append|corrupt|checksum|tail|seal|history|length|head/);
    assert.deepEqual(readFileSync(log), damaged, 'reopen must not truncate, repair or overwrite the unknown tail');
    assert.deepEqual(readFileSync(f.bankFile), marker); assert.deepEqual(readFileSync(f.campaignFile), campaign);
  });
});
