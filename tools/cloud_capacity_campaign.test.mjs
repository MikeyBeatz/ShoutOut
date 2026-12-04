import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';
import { createCapacityCampaignDefinition, validateCapacityCampaignDefinition, initializeCapacityCampaign,
  CapacityCampaign, capacityCampaignFinancials, capacityCampaignAppendBinding } from './cloud_capacity_campaign.mjs';
import { createCapacityK6LiveSettlementFixture } from './cloud_capacity_k6_live_settlement_fixture.mjs';

const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const source = 'a'.repeat(40), manifestDigest = 'b'.repeat(64), fingerprint = 'c'.repeat(64);
function fixture(t, { costMicros = 1000 } = {}) {
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'shoutout-campaign-'));
  t.after(() => { if (!folder.startsWith(base + sep)) throw Error('invalid-test-cleanup'); rmSync(folder, { recursive: true, force: true }); });
  const old = resolve(folder, 'old'), next = resolve(folder, 'next'); mkdirSync(old); mkdirSync(next);
  const legacy = { bank: { status: 'stopped', preflightRecovery: { consumed: true }, totals: { costMicros: 16902903 } },
    outcome: { oneRecoveryWindowConsumed: true, originalStopAndReservationsPreserved: true,
      reservations: { costMicros: 16902903 }, cleanup: { complete: true } },
    buildCost: { builds: Object.fromEntries(Array.from({ length: 8 }, (_, n) => [n, { czkUpper: .5 }])) },
    pricing: { setupReserveCzk: 115, grossApprovalCzk: 1000, planningTaxFraction: .21 } };
  const evidence = Object.fromEntries(Object.entries(legacy).map(([name, value]) => {
    const path = resolve(old, name + '.json'); write(path, value); return [name, { path, sha256: byteHash(path) }];
  }));
  const definition = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(next, 'campaign.json'),
    runId: 'second-100-local-plan', source, evidence });
  const bankPath = resolve(next, 'bank.json'); write(bankPath, { source, digest: manifestDigest, totals: { costMicros: 0 }, operations: {} });
  const bounds = { getFeedPage: { reads: 2, writes: 0, costMicros }, 'operator.cleanup': { reads: 50, writes: 0, costMicros } };
  const binding = { runId: definition.runId, source, manifestDigest, bankPath, bounds };
  const open = () => { const campaign = new CapacityCampaign(definition); t.after(() => campaign.close()); return campaign; };
  const action = { runId: definition.runId, opId: 'feed/0', attempt: 1, endpoint: 'getFeedPage', fingerprint, units: bounds.getFeedPage };
  const applyBank = (campaign, action, reservation) => {
    const bank = read(bankPath); bank.campaignProofs ??= {};
    if (!bank.campaignProofs[`${action.opId}/${action.attempt}`]) bank.totals.costMicros += action.units.costMicros;
    bank.campaignProofs[`${action.opId}/${action.attempt}`] = reservation.proof;
    bank.operations[action.opId] = { endpoint: action.endpoint, fingerprint: action.fingerprint, attempts: action.attempt };
    write(bankPath, bank); campaign.confirmBankAttempt({ ...action, proof: reservation.proof });
  };
  return { folder, old, next, definition, evidence, bankPath, binding, bounds, action, open,
    applyBank, initialize: () => initializeCapacityCampaign(definition) };
}

test('campaign carries immutable original charges and setup, allocates only330net, and grants no live authority', t => {
  const f = fixture(t); f.initialize(); const campaign = f.open(); campaign.bindRun(f.binding);
  assert.deepEqual(f.definition.financials, capacityCampaignFinancials);
  assert.equal((16902903 + 115000000 + 115000000 + 330000000) * 1.21 / 1e6, 698.05251263);
  assert.equal(campaign.summary().liveAuthorized, false); assert.equal(campaign.summary().actualInvoiceVerified, false);
  assert.equal(campaign.summary().carriedOperationMicros, 16902903);
  assert.throws(() => { f.definition.financials.oldOperationMicros = 0; }, TypeError);
  for (const value of Object.values(f.evidence)) assert.equal(byteHash(value.path), value.sha256);
});

test('omitting continuation keeps the original v1 definition fields, values and digest byte contract', t => {
  const f = fixture(t), d = f.definition;
  const expected = { v: 1, kind: 'capacity-local-campaign', campaignId: d.campaignId, ledgerPath: d.ledgerPath,
    claimPath: f.evidence.bank.path + '.campaign-claim', runId: d.runId, source: d.source, localOnly: true,
    liveAuthorized: false, financials: capacityCampaignFinancials, oldEvidence: f.evidence };
  assert.equal(JSON.stringify(d), JSON.stringify({ ...expected, digest: hash(expected) }));
  assert.equal(Object.hasOwn(d, 'settlement'), false); assert.equal(Object.hasOwn(d, 'prepaidOnly'), false);
  assert.equal(createCapacityCampaignDefinition({ ...d, evidence: f.evidence, settlement: undefined }).digest, d.digest);
  assert.throws(() => createCapacityCampaignDefinition({ ...d, evidence: f.evidence, settlement: null }), /settlement-reference/);
});

test('definition or old evidence mismatch cannot recompute or release historical charges', t => {
  const f = fixture(t);
  const forged = structuredClone(f.definition); forged.financials.oldOperationMicros = 0;
  const { digest: ignored, ...data } = forged; forged.digest = hash(data);
  assert.throws(() => validateCapacityCampaignDefinition(forged), /definition-changed/);
  const old = read(f.evidence.bank.path); old.totals.costMicros = 1; write(f.evidence.bank.path, old);
  assert.throws(() => f.initialize(), /old-evidence-hash/);
  assert.equal(existsSync(f.definition.claimPath), false);
});

test('open never initializes a missing ledger and a new path or run directory cannot reset the original campaign', t => {
  const f = fixture(t);
  assert.throws(() => f.open(), /provenance-missing/);
  f.initialize();
  const alternate = resolve(f.next, 'different-ledger.json');
  assert.throws(() => new CapacityCampaign(f.definition, alternate), /canonical-ledger-required/);
  const nextDefinition = createCapacityCampaignDefinition({ ...f.definition, ledgerPath: alternate, evidence: f.evidence });
  assert.throws(() => initializeCapacityCampaign(nextDefinition), /provenance-conflict/);
  const elsewhere = resolve(f.folder, 'third-run'); mkdirSync(elsewhere);
  const thirdDefinition = createCapacityCampaignDefinition({ ...f.definition,
    ledgerPath: resolve(elsewhere, 'campaign.json'), runId: 'third-run', evidence: f.evidence });
  assert.throws(() => initializeCapacityCampaign(thirdDefinition), /provenance-conflict/);
  rmSync(f.definition.ledgerPath);
  assert.throws(() => f.initialize(), /ledger-missing/);
  assert.throws(() => f.open(), /ledger-missing/);
});

test('one use binding survives restart and refuses another source, manifest or bank path', t => {
  const f = fixture(t); f.initialize(); let campaign = f.open();
  const proof = campaign.bindRun(f.binding); campaign.close(); campaign = f.open();
  assert.equal(campaign.bindRun(f.binding), proof);
  assert.throws(() => campaign.bindRun({ ...f.binding, source: 'd'.repeat(40) }), /run-binding/);
  assert.throws(() => campaign.bindRun({ ...f.binding, runId: 'different-run' }), /run-binding/);
  assert.throws(() => campaign.bindRun({ ...f.binding, manifestDigest: 'e'.repeat(64) }), /bank-binding/);
  const otherBank = resolve(f.next, 'other-bank.json'); write(otherBank, read(f.bankPath));
  assert.throws(() => campaign.bindRun({ ...f.binding, bankPath: otherBank }), /already-bound/);
  rmSync(f.bankPath);
  assert.throws(() => campaign.bindRun(f.binding), /bank-missing/);
});

test('write-ahead reservation survives a lost bank write and returns the same proof without charging twice', t => {
  const f = fixture(t); f.initialize(); let campaign = f.open(); campaign.bindRun(f.binding);
  const original = campaign.reserveAttempt(f.action);
  // Crash boundary: the campaign has charged, but the bank is still pristine.
  assert.equal(read(f.bankPath).totals.costMicros, 0); campaign.close(); campaign = f.open(); campaign.bindRun(f.binding);
  const recovered = campaign.reserveAttempt(f.action);
  assert.equal(recovered.proof, original.proof); assert.equal(recovered.alreadyReserved, true);
  assert.equal(campaign.summary().chargedCostMicros, 1000); assert.equal(campaign.summary().reservations, 1);
  assert.throws(() => campaign.reserveAttempt({ ...f.action, fingerprint: 'd'.repeat(64) }), /attempt-conflict/);
  f.applyBank(campaign, f.action, recovered);
  campaign.settleAttempt({ ...f.action, proof: original.proof, status: 'uncertain' });
  assert.equal(campaign.summary().chargedCostMicros, 1000);
  campaign.reserveAttempt({ ...f.action, attempt: 2 });
  assert.equal(campaign.summary().chargedCostMicros, 2000);
});

test('lost response and STOP retain allocations; financed cleanup can settle but no new attempt starts', t => {
  const f = fixture(t); f.initialize(); const campaign = f.open(); campaign.bindRun(f.binding);
  const cleanup = { ...f.action, opId: 'cleanup/0', endpoint: 'operator.cleanup', units: f.bounds['operator.cleanup'] };
  const reserved = campaign.reserveAttempt(cleanup); f.applyBank(campaign, cleanup, reserved); campaign.stop('local-stop');
  assert.throws(() => campaign.reserveAttempt(f.action), /campaign-stopped/);
  assert.throws(() => campaign.reserveAttempt(cleanup), /campaign-stopped/);
  campaign.settleAttempt({ ...cleanup, proof: reserved.proof, status: 'uncertain' });
  campaign.settleAttempt({ ...cleanup, proof: reserved.proof, status: 'done', resultHash: 'd'.repeat(64) });
  assert.throws(() => campaign.settleAttempt({ ...cleanup, proof: reserved.proof, status: 'uncertain' }), /settlement-conflict/);
  assert.equal(campaign.summary().chargedCostMicros, 1000);
  campaign.close(); const reopened = f.open();
  assert.equal(reopened.summary().status, 'stopped'); assert.equal(reopened.summary().chargedCostMicros, 1000);
  assert.throws(() => reopened.reserveAttempt({ ...f.action, attempt: 2 }), /campaign-stopped/);
});

test('request price is bound to the immutable run bounds and a full330net reservation leaves no second allocation', t => {
  const f = fixture(t, { costMicros: 330000000 }); f.initialize(); const campaign = f.open(); campaign.bindRun(f.binding);
  assert.throws(() => campaign.reserveAttempt({ ...f.action, units: { ...f.action.units, costMicros: 1 } }), /attempt-binding/);
  assert.throws(() => campaign.reserveAttempt({ ...f.action, units: null }), /attempt-binding/);
  campaign.reserveAttempt(f.action);
  assert.throws(() => campaign.reserveAttempt({ ...f.action, opId: 'feed/1' }), /budget-exhausted/);
  assert.equal(campaign.summary().chargedCostMicros, 330000000); assert.equal(campaign.summary().reservations, 1);
});

test('ledger exclusive ownership prevents a simultaneous process allocating a second copy', t => {
  const f = fixture(t); f.initialize(); const campaign = f.open(); campaign.bindRun(f.binding);
  assert.throws(() => f.open(), /owner-active/);
  const script = `import {CapacityCampaign} from ${JSON.stringify(new URL('./cloud_capacity_campaign.mjs', import.meta.url).href)};
    const definition=JSON.parse(process.argv[1]);
    try {const c=new CapacityCampaign(definition);c.close();process.exitCode=2;}
    catch(error){if(!/owner-active/.test(error.message))throw error;process.stdout.write('owner-active');}`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(f.definition)], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr); assert.equal(result.stdout, 'owner-active');
  assert.equal(campaign.summary().chargedCostMicros, 0);
});

test('bank acknowledgement requires the persisted proof and detects missing or recreated bank on restart', t => {
  const f = fixture(t); f.initialize(); let campaign = f.open(); campaign.bindRun(f.binding);
  const reserved = campaign.reserveAttempt(f.action), pristine = read(f.bankPath);
  assert.throws(() => campaign.confirmBankAttempt({ ...f.action, proof: reserved.proof }), /applied-bank-regressed/);
  f.applyBank(campaign, f.action, reserved); campaign.close();
  rmSync(f.bankPath);
  assert.throws(() => f.open(), /bank-missing/);
  write(f.bankPath, pristine);
  assert.throws(() => f.open(), /applied-bank-regressed/);
  assert.equal(read(f.definition.ledgerPath).chargedCostMicros, 1000);
});

test('a process crash keeps the write-ahead charge and its dead-owner recovery cannot mint another reservation', t => {
  const f = fixture(t); f.initialize();
  const script = `import {CapacityCampaign} from ${JSON.stringify(new URL('./cloud_capacity_campaign.mjs', import.meta.url).href)};
    const [definition,binding,action]=JSON.parse(process.argv[1]);
    const campaign=new CapacityCampaign(definition);campaign.bindRun(binding);campaign.reserveAttempt(action);
    process.exit(0);`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script,
    JSON.stringify([f.definition, f.binding, f.action])], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.throws(() => f.open(), /owner-active/);
  const recovered = new CapacityCampaign(f.definition, f.definition.ledgerPath, { recoverDeadOwner: true });
  t.after(() => recovered.close());
  const row = recovered.reserveAttempt(f.action);
  assert.equal(row.alreadyReserved, true); assert.equal(recovered.summary().chargedCostMicros, 1000);
  assert.equal(recovered.summary().reservations, 1);
});

test('prepared initialization can finish only its pristine initial ledger; corrupt checkpoints fail closed', t => {
  const f = fixture(t); f.initialize();
  write(f.definition.claimPath, { v: 1, definitionDigest: f.definition.digest, ledgerPath: f.definition.ledgerPath, phase: 'prepared' });
  f.initialize(); assert.equal(read(f.definition.claimPath).phase, 'initialized');
  const state = read(f.definition.ledgerPath); state.chargedCostMicros = 5; write(f.definition.ledgerPath, state);
  assert.throws(() => f.open(), /reservations-corrupt/);
  writeFileSync(f.definition.ledgerPath, '{"checksum":"not-valid"}');
  assert.throws(() => f.open(), /corrupt-checkpoint/);
});

const continuation = (f, suffix = 'one', extra = {}) => {
  const folder = resolve(f.directory, 'successor-' + suffix); mkdirSync(folder, { recursive: true });
  return createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(folder, 'campaign.json'),
    runId: 'capacity100-continuation-' + suffix, source: 'd'.repeat(40), evidence: f.oldEvidence, settlement: f.reference, ...extra });
};

test('only a canonical verified zero-mutation settlement creates a prepaid-only v2 and one fixed successor claim', async t => {
  const f = await createCapacityK6LiveSettlementFixture(t), originalClaim = f.oldEvidence.bank.path + '.campaign-claim',
    before = byteHash(originalClaim), receiptBefore = byteHash(f.reference.canonicalPath), d = continuation(f);
  assert.equal(d.v, 2); assert.equal(d.prepaidOnly, true); assert.equal(d.liveAuthorized, false);
  assert.deepEqual(d.financials, capacityCampaignFinancials); assert.deepEqual(d.settlement, f.reference);
  assert.equal(d.claimPath, f.reference.canonicalPath + '.continuation-claim');
  assert.equal(d.claimPath, continuation(f, 'other').claimPath); assert.notEqual(d.claimPath, originalClaim);
  assert.equal(validateCapacityCampaignDefinition(JSON.parse(JSON.stringify(d))).digest, d.digest);
  assert.throws(() => initializeCapacityCampaign(d), /continuation-prepaid-only/);
  assert.throws(() => new CapacityCampaign(d), /continuation-prepaid-only/);
  assert.throws(() => capacityCampaignAppendBinding(d), /continuation-prepaid-only/);
  assert.equal(existsSync(d.claimPath), false); assert.equal(existsSync(d.ledgerPath), false);
  assert.equal(byteHash(originalClaim), before); assert.equal(byteHash(f.reference.canonicalPath), receiptBefore);
});

test('continuation cannot raise financial caps, adopt foreign evidence, relocate its receipt, or drop its prepaid-only binding', async t => {
  const f = await createCapacityK6LiveSettlementFixture(t), other = await createCapacityK6LiveSettlementFixture(t), d = continuation(f);
  for (const change of [value => value.financials.newOperationCapMicros++, value => value.financials.grossMicros++,
    value => value.financials.oldOperationMicros = 0, value => value.financials.newSetupMicros = 0,
    value => value.prepaidOnly = false, value => value.v = 1,
    value => value.claimPath = resolve(f.directory, 'different-claim')]) {
    const changed = structuredClone(d); change(changed); const { digest: ignored, ...body } = changed; changed.digest = hash(body);
    assert.throws(() => validateCapacityCampaignDefinition(changed), /definition-changed/);
  }
  assert.throws(() => continuation(f, 'foreign', { evidence: other.oldEvidence }), /settlement-provenance/);
  assert.throws(() => continuation(f, 'bad-digest', { settlement: { ...f.reference, digest: 'f'.repeat(64) } }), /settlement/);
  const copy = resolve(f.directory, 'copied-receipt.json'); writeFileSync(copy, readFileSync(f.reference.canonicalPath));
  assert.throws(() => continuation(f, 'copied', { settlement: { canonicalPath: copy, digest: f.reference.digest } }), /settlement/);
  assert.equal(existsSync(d.claimPath), false);
});
