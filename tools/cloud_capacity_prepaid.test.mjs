import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityCampaignDefinition, initializeCapacityCampaign, CapacityCampaign,
  capacityCampaignFinancials } from './cloud_capacity_campaign.mjs';
import { createCapacityAdmission } from './cloud_capacity_admission.mjs';
import { createCapacityManifest } from './cloud_capacity_core.mjs';
import { capacityPreparedPlan } from './cloud_capacity_prepared_fixture.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';
import { createCapacityPrepaidDefinition, validateCapacityPrepaidDefinition, capacityPrepaidLifecycleAllocations,
  initializeCapacityPrepaid, openCapacityPrepaid, isCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { createCapacityK6LiveSettlementFixture } from './cloud_capacity_k6_live_settlement_fixture.mjs';

const source = 'a'.repeat(40), cleanup = { phase: 'cleanup', endpoint: 'operator.cleanup', account: null };
const preflight = account => ({ phase: 'preflight', endpoint: 'getFeedPage', account });
const sha = path => createHash('sha256').update(fs.readFileSync(path)).digest('hex');
function fixture(t) {
  const base = resolve(tmpdir()), folder = fs.mkdtempSync(resolve(base, 'shoutout-prepaid-'));
  const old = resolve(folder, 'old'), next = resolve(folder, 'new'); fs.mkdirSync(old); fs.mkdirSync(next);
  const values = { bank: { status: 'stopped', preflightRecovery: { consumed: true }, totals: { costMicros: 16902903 } },
    outcome: { oneRecoveryWindowConsumed: true, originalStopAndReservationsPreserved: true,
      reservations: { costMicros: 16902903 }, cleanup: { complete: true } },
    buildCost: { builds: Object.fromEntries(Array.from({ length: 8 }, (_, n) => [n, { czkUpper: .5 }])) },
    pricing: { setupReserveCzk: 115, grossApprovalCzk: 1000, planningTaxFraction: .21 } };
  const evidence = Object.fromEntries(Object.entries(values).map(([name, value]) => {
    const path = resolve(old, name + '.json'); write(path, value); return [name, { path, sha256: sha(path) }];
  }));
  const campaign = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(next, 'prepaid.json'),
    runId: 'capacity100-prepaid-local', source, evidence });
  const profile = createCapacityK6Profile({ source, runId: campaign.runId, fastFixture: true }, hash);
  const definition = createCapacityPrepaidDefinition(profile, campaign);
  let now = 1796256000000; const handles = [];
  const initialize = () => { const handle = initializeCapacityPrepaid(definition, { now: () => now }); handles.push(handle); return handle; };
  const open = () => { const handle = openCapacityPrepaid(definition, { now: () => now }); handles.push(handle); return handle; };
  const verifyOld = () => { for (const value of Object.values(evidence)) assert.equal(sha(value.path), value.sha256); };
  t.after(() => { for (const handle of handles) handle.close(); verifyOld();
    if (!folder.startsWith(base + sep) || dirname(folder) !== base || !folder.split(sep).at(-1).startsWith('shoutout-prepaid-'))
      throw Error('invalid-test-cleanup'); fs.rmSync(folder, { recursive: true, force: true }); });
  return { folder, old, next, campaign, profile, definition, evidence, initialize, open, verifyOld,
    advance: ms => { now += ms; } };
}
function renameFault(t, f, at, after) {
  const original = fs.renameSync, error = Error('synthetic-prepaid-write-unknown'); let writes = 0;
  fs.renameSync = (from, to) => {
    const own = [f.definition.claimPath, f.definition.ledgerPath].includes(resolve(to));
    if (own && ++writes === at) { if (after) original(from, to); throw error; }
    return original(from, to);
  };
  syncBuiltinESMExports();
  const restore = () => { fs.renameSync = original; syncBuiltinESMExports(); };
  t.after(restore); return { error, restore, writes: () => writes };
}

test('one-shot finance retains the exact historical model and unchanged 1883 lifecycle groups', t => {
  const f = fixture(t), d = f.definition;
  assert.deepEqual(d.financials, capacityCampaignFinancials); assert.equal(d.localOnly, true); assert.equal(d.liveAllowed, false);
  const draft = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: f.campaign.runId, campaignDigest: f.campaign.digest, admissionDigest: '0'.repeat(64) } });
  const original = createCapacityAdmission(draft, capacityPreparedPlan()).groups.filter(row => row.bucket === 'lifecycle')
    .map(row => ({ phase: row.phase === 'cleanup-preallocated' ? 'cleanup' : row.phase, endpoint: row.endpoint, account: null, attempts: row.attempts }));
  assert.deepEqual(capacityPrepaidLifecycleAllocations(), original);
  assert.equal(original.reduce((sum, row) => sum + row.attempts, 0), 1883);
  assert.equal(d.allocations.reduce((sum, row) => sum + row.attempts, 0), 6883);
  assert.equal(d.totals.reads, 10541850); assert(d.chargedCostMicros <= 330000000);
  assert((16902903 + 115000000 + 115000000 + d.chargedCostMicros) * 1.21 <= 700000000);
  assert.throws(() => { d.financials.oldOperationMicros = 0; }, TypeError);
  const handle = f.initialize(), summary = handle.summary();
  assert.equal(isCapacityPrepaid(handle), true); assert.equal(isCapacityPrepaid({ ...handle }), false);
  assert.equal(isCapacityPrepaid(new Proxy(handle, {})), false); assert.equal(isCapacityPrepaid(null), false);
  assert.equal(summary.acknowledged, true); assert.equal(summary.fundedFeedTickets, 5000);
  assert.equal(summary.unusedFeedReserveTickets, 452); assert.equal(summary.actualWireRequests, null);
  assert.equal(summary.transportRequestsInferredFromTickets, false);
  const ledger = read(d.ledgerPath), claim = read(d.claimPath);
  assert.equal(ledger.ackProof, claim.ackProof); assert.equal(ledger.reservation.chargedCostMicros, d.chargedCostMicros);
  f.verifyOld();
});

test('inflated, rephased, repriced or foreign finite plans fail before creating financial files', t => {
  const f = fixture(t), allocations = f.definition.allocations.map(({ units: _units, ...row }) => row);
  for (const mutate of [rows => rows.find(row => row.endpoint === 'auth.sign').attempts++,
    rows => rows.find(row => row.phase === 'seededReadiness').phase = 'other',
    rows => rows.find(row => row.phase === 'cleanup').attempts--,
    rows => rows.find(row => row.phase === 'measure').attempts++,
    rows => rows.push({ phase: 'identity', endpoint: 'auth.sign', account: 1, attempts: 1 })]) {
    const changed = structuredClone(allocations); mutate(changed);
    assert.throws(() => createCapacityPrepaidDefinition(f.profile, f.campaign, { allocations: changed }), /capacity-prepaid/);
  }
  const modified = structuredClone(f.definition); modified.allocations[0].units.costMicros--;
  const { digest: _digest, ...body } = modified; modified.digest = hash(body);
  assert.throws(() => validateCapacityPrepaidDefinition(modified), /definition-changed/);
  const foreign = createCapacityK6Profile({ source: 'b'.repeat(40), runId: f.campaign.runId }, hash);
  assert.throws(() => createCapacityPrepaidDefinition(foreign, f.campaign), /profile-binding/);
  assert.equal(fs.existsSync(f.definition.claimPath), false); assert.equal(fs.existsSync(f.definition.ledgerPath), false);
});

test('4548 permitted feed attempts use RAM only, enforce account/phase limits and never spend unused headroom', t => {
  const f = fixture(t), handle = f.initialize(); assert.throws(() => handle.take(preflight(0)), /workload-resume-forbidden/);
  handle.claim(); const bankBytes = sha(f.definition.ledgerPath), claimBytes = sha(f.definition.claimPath);
  for (const row of f.profile.feedAllocations.filter(row => row.phase !== 'unused-reserve')) {
    for (let n = 0; n < row.attempts; n++) handle.settle(handle.take({ phase: row.phase, endpoint: row.endpoint, account: row.account }), 'done');
    assert.throws(() => handle.take({ phase: row.phase, endpoint: row.endpoint, account: row.account }), /ticket-exhausted/);
  }
  assert.throws(() => handle.take({ phase: 'unused-reserve', endpoint: 'getFeedPage', account: 0 }), /ticket-route/);
  assert.throws(() => handle.take({ ...preflight(0), account: 100 }), /ticket-route/);
  assert.equal(sha(f.definition.ledgerPath), bankBytes); assert.equal(sha(f.definition.claimPath), claimBytes);
  const summary = handle.finish(); assert.equal(summary.issuedWorkTickets, 4548); assert.equal(summary.unresolvedWorkTickets, 0);
  assert.equal(summary.phaseCounts.measure.issued, 4448); assert.equal(summary.phaseCounts.preflight.issued, 100);
  assert.equal(summary.phaseCounts['unused-reserve'].issued, 0); assert.equal(summary.chargedCostMicros, f.definition.chargedCostMicros);
  handle.close(); const reopened = f.open();
  assert.equal(reopened.summary().issuedWorkTickets, 4548); assert.equal(reopened.summary().phaseCounts.measure.issued, 4448);
  assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
});

test('reopen never reclaims work, including funded-but-unclaimed; unknown work and cleanup stay charged', t => {
  const f = fixture(t); let handle = f.initialize(); handle.close(); handle = f.open();
  assert.equal(handle.summary().cleanupOnly, true); assert.throws(() => handle.claim(), /workload-resume-forbidden/);
  assert.throws(() => handle.take(preflight(0)), /workload-resume-forbidden/);
  const first = handle.take(cleanup); assert.equal(first.ordinal, 1); handle.close(); handle = f.open();
  assert.equal(handle.summary().issuedCleanupTickets, 1); assert.equal(handle.summary().unresolvedCleanupTickets, 1);
  const second = handle.take(cleanup); assert.equal(second.ordinal, 2); handle.settle(second, 'done');
  assert.equal(handle.summary().chargedCostMicros, f.definition.chargedCostMicros);
  handle.finishCleanup('c'.repeat(64)); assert.equal(handle.summary().status, 'cleaned');
  assert.throws(() => handle.take(cleanup), /cleanup-complete/);
});

test('a claimed crash loses only measurements, never funds or the single use capability', t => {
  const f = fixture(t); let handle = f.initialize(); handle.claim(); handle.take(preflight(0)); handle.close(); handle = f.open();
  assert.equal(handle.summary().claimed, true); assert.equal(handle.summary().issuedWorkTicketsKnown, false);
  assert.equal(handle.summary().issuedWorkTickets, null); assert.equal(handle.summary().actualWireRequests, null);
  assert.throws(() => handle.claim(), /workload-resume-forbidden/);
  assert.throws(() => handle.take(preflight(1)), /workload-resume-forbidden/);
  assert.equal(handle.take(cleanup).ordinal, 1); assert.equal(handle.summary().chargedCostMicros, f.definition.chargedCostMicros);
});

test('canonical shared provenance excludes another owner, new directory, run and the old campaign writer', t => {
  const f = fixture(t), handle = f.initialize();
  assert.throws(() => f.open(), /runner-owner-active/);
  const path = resolve(f.next, 'definition.json'); fs.writeFileSync(path, JSON.stringify(f.definition));
  const script = `import{readFileSync}from'node:fs';import{openCapacityPrepaid}from${JSON.stringify(new URL('./cloud_capacity_prepaid.mjs', import.meta.url).href)};
    try{const h=openCapacityPrepaid(JSON.parse(readFileSync(process.argv[1])));h.close();process.exitCode=2;}
    catch(e){if(!/runner-owner-active/.test(e.message))throw e;process.stdout.write('owner-active');}`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, path], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, 'owner-active'); handle.close();
  const elsewhere = resolve(f.folder, 'other'); fs.mkdirSync(elsewhere);
  for (const runId of [f.profile.runId, 'another-local-run']) {
    const campaign = createCapacityCampaignDefinition({ ...f.campaign, ledgerPath: resolve(elsewhere, runId + '.json'), runId, evidence: f.evidence });
    const profile = createCapacityK6Profile({ source, runId }, hash), definition = createCapacityPrepaidDefinition(profile, campaign);
    assert.throws(() => initializeCapacityPrepaid(definition), /fresh-provenance-required/);
  }
  assert.throws(() => initializeCapacityCampaign(f.campaign), /provenance-conflict/);
  assert.throws(() => new CapacityCampaign(f.campaign), /provenance-conflict/);
  assert.equal(read(f.definition.ledgerPath).reservation.chargedCostMicros, f.definition.chargedCostMicros);
});

test('all four funding write boundaries fail closed before/after rename and retain original evidence', async t => {
  for (let at = 1; at <= 4; at++) for (const after of [false, true]) await t.test(at + '/' + after, t => {
    const f = fixture(t), fault = renameFault(t, f, at, after);
    assert.throws(() => f.initialize(), error => error === fault.error); fault.restore();
    assert.throws(() => f.initialize(), /fresh-provenance-required/);
    if (fs.existsSync(f.definition.ledgerPath)) {
      const handle = f.open(); assert.throws(() => handle.claim(), /workload-resume-forbidden/);
      assert.equal(handle.summary().chargedCostMicros, f.definition.chargedCostMicros);
      assert.throws(() => handle.take(preflight(0)), /fully-funded-required|workload-resume-forbidden/);
    } else assert.throws(() => f.open(), /existing-ledger-required/);
    f.verifyOld();
  });
});

test('claim write loss before/after either durable boundary never permits workload replay', async t => {
  for (let at = 1; at <= 2; at++) for (const after of [false, true]) await t.test(at + '/' + after, t => {
    const f = fixture(t), handle = f.initialize(), fault = renameFault(t, f, at, after);
    assert.throws(() => handle.claim(), error => error === fault.error); assert.equal(handle.summary().closed, true);
    const writes = fault.writes(); handle.stop('after-unknown'); assert.equal(fault.writes(), writes); fault.restore();
    const reopened = f.open(); assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
    assert.throws(() => reopened.take(preflight(0)), /workload-resume-forbidden/);
    assert.equal(reopened.take(cleanup).ordinal, 1); assert.equal(reopened.summary().chargedCostMicros, f.definition.chargedCostMicros);
  });
});

test('unknown cleanup issuance consumes its durable ordinal without refund or a repeated transport capability', t => {
  const f = fixture(t), handle = f.initialize(); handle.claim(); handle.stop('test-stop');
  const fault = renameFault(t, f, 1, true);
  assert.throws(() => handle.take(cleanup), error => error === fault.error); fault.restore();
  const reopened = f.open(); assert.equal(reopened.summary().issuedCleanupTickets, 1);
  assert.equal(reopened.take(cleanup).ordinal, 2); assert.equal(reopened.summary().chargedCostMicros, f.definition.chargedCostMicros);
});

test('STOP and the original30minute deadline survive restart; financed cleanup remains available', async t => {
  for (const type of ['file', 'deadline', 'regression']) await t.test(type, t => {
    const f = fixture(t), handle = f.initialize(); handle.claim(); const ticket = handle.take(preflight(0)); handle.settle(ticket, 'uncertain');
    if (type === 'file') fs.writeFileSync(resolve(f.next, 'STOP'), 'STOP');
    else f.advance(type === 'deadline' ? 1800000 : -1);
    assert.throws(() => handle.take(preflight(1)), /stopped|deadline|clock-regressed/);
    handle.close(); const reopened = f.open(); assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
    assert.equal(reopened.take(cleanup).ordinal, 1); assert.equal(reopened.summary().chargedCostMicros, f.definition.chargedCostMicros);
  });
});

test('bad ACK witnesses and changed source never become a funded or claimed capability', t => {
  const f = fixture(t), handle = f.initialize(); handle.close();
  const original = read(f.definition.claimPath); write(f.definition.claimPath, { ...original, ackProof: 'f'.repeat(64) });
  assert.throws(() => f.open(), /ack-conflict/); write(f.definition.claimPath, original);
  const altered = structuredClone(f.definition); altered.source = 'b'.repeat(40);
  const { digest: _digest, ...body } = altered; altered.digest = hash(body);
  assert.throws(() => openCapacityPrepaid(altered), /definition-changed/);
  assert.equal(f.open().summary().chargedCostMicros, f.definition.chargedCostMicros);
});

test('RAM settlement misuse closes the owner; another instance cannot settle a foreign ticket', t => {
  const f = fixture(t), handle = f.initialize(); handle.claim(); const ticket = handle.take(preflight(0));
  assert.throws(() => handle.settle({ ...ticket }, 'done'), /ticket-ownership/);
  assert.equal(handle.summary().closed, true); const reopened = f.open();
  assert.equal(reopened.summary().chargedCostMicros, f.definition.chargedCostMicros);
  assert.throws(() => reopened.settle(ticket, 'done'), /ticket-ownership/); assert.equal(reopened.summary().closed, true);
});

test('fsync uncertainty before capability publication never permits a new run or refunds the envelope', async t => {
  for (const at of [1, 4]) await t.test('flush-' + at, t => {
    const f = fixture(t), original = fs.fsyncSync, error = Error('synthetic-prepaid-fsync-unknown'); let flushes = 0;
    fs.fsyncSync = fd => { original(fd); if (++flushes === at) throw error; }; syncBuiltinESMExports();
    const restore = () => { fs.fsyncSync = original; syncBuiltinESMExports(); }; t.after(restore);
    assert.throws(() => f.initialize(), actual => actual === error); restore();
    assert.throws(() => f.initialize(), /fresh-provenance-required/);
    if (fs.existsSync(f.definition.ledgerPath)) {
      const handle = f.open(); assert.throws(() => handle.claim(), /workload-resume-forbidden/);
      assert.equal(handle.summary().chargedCostMicros, f.definition.chargedCostMicros);
    } else assert.throws(() => f.open(), /existing-ledger-required/);
  });
});

test('durable cleanup consumption cannot exceed650 across restart and never changes paid totals', t => {
  const f = fixture(t), handle = f.initialize(); handle.claim(); handle.stop('local-stop'); handle.close();
  const saved = read(f.definition.ledgerPath), key = JSON.stringify(['cleanup', 'operator.cleanup', null]);
  write(f.definition.ledgerPath, { ...saved, cleanupIssued: { [key]: 649 } });
  const reopened = f.open(), last = reopened.take(cleanup); assert.equal(last.ordinal, 650); reopened.settle(last, 'done');
  assert.throws(() => reopened.take(cleanup), /ticket-exhausted/);
  assert.equal(reopened.summary().issuedCleanupTickets, 650); assert.equal(reopened.summary().unresolvedCleanupTickets, 649);
  assert.equal(reopened.summary().chargedCostMicros, f.definition.chargedCostMicros);
});

async function continuationFixture(t) {
  const prior = await createCapacityK6LiveSettlementFixture(t), folder = prior.directory, next = resolve(folder, 'next');
  fs.mkdirSync(next);
  const campaign = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(next, 'prepaid.json'),
    runId: 'capacity100-prepaid-continuation', source, evidence: prior.oldEvidence, settlement: prior.reference }),
    profile = createCapacityK6Profile({ source, runId: campaign.runId, fastFixture: true }, hash),
    definition = createCapacityPrepaidDefinition(profile, campaign), handles = [],
    preserved = [...Object.values(prior.oldEvidence).map(item => item.path),
      prior.oldEvidence.bank.path + '.campaign-claim', prior.reference.canonicalPath].map(path => ({ path, sha256: sha(path) }));
  const verifyOld = () => { for (const item of preserved) assert.equal(sha(item.path), item.sha256); };
  const acquire = initialize => { const handle = (initialize ? initializeCapacityPrepaid : openCapacityPrepaid)(definition);
    handles.push(handle); return handle; };
  const close = () => { for (const handle of handles) handle.close(); };
  t.after(close);
  return { ...prior, folder, next, campaign, profile, definition, verifyOld, close,
    initialize: () => acquire(true), open: () => acquire(false) };
}

test('one continuation reuses the unchanged financial model and has exactly one canonical sealed successor across two new runs', async t => {
  const f = await continuationFixture(t);
  try {
    assert.equal(f.campaign.v, 2); assert.deepEqual(f.definition.financials, capacityCampaignFinancials);
    assert.equal(f.definition.chargedCostMicros, 259785743); assert.equal(f.definition.durationMs, 1800000);
    assert.equal(f.definition.claimPath, f.reference.canonicalPath + '.continuation-claim');
    const handle = f.initialize(), first = handle.summary(); assert.equal(first.acknowledged, true);
    const elsewhere = resolve(f.folder, 'other-new-run'); fs.mkdirSync(elsewhere);
    const otherCampaign = createCapacityCampaignDefinition({ ...f.campaign, ledgerPath: resolve(elsewhere, 'prepaid.json'),
      runId: 'other-new-run', evidence: f.oldEvidence }),
      otherProfile = createCapacityK6Profile({ source, runId: otherCampaign.runId }, hash),
      otherDefinition = createCapacityPrepaidDefinition(otherProfile, otherCampaign);
    assert.equal(otherDefinition.claimPath, f.definition.claimPath);
    assert.throws(() => initializeCapacityPrepaid(otherDefinition), /runner-owner-active/);
    handle.claim(); const work = handle.take(preflight(0)); handle.settle(work, 'done'); handle.stop('continuation-test-stop'); handle.close();
    assert.throws(() => initializeCapacityPrepaid(otherDefinition), /fresh-provenance-required/);
    assert.throws(() => f.initialize(), /fresh-provenance-required/);
    const reopened = f.open(); assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
    assert.throws(() => reopened.take(preflight(1)), /workload-resume-forbidden/);
    assert.equal(reopened.summary().fundedAt, first.fundedAt); assert.equal(reopened.summary().chargedCostMicros, first.chargedCostMicros);
    const cleanupTicket = reopened.take(cleanup); assert.equal(cleanupTicket.ordinal, 1); reopened.settle(cleanupTicket, 'done');
    reopened.finishCleanup('e'.repeat(64)); assert.equal(reopened.summary().status, 'cleaned');
    assert.throws(() => reopened.take(cleanup), /cleanup-complete/);
    f.verifyOld();
  } finally { f.close(); }
});

test('continuation prepared/reservation/ACK crashes cannot initialize another run or resume workload, before or after each durable rename', async t => {
  for (let at = 1; at <= 4; at++) for (const after of [false, true]) await t.test(at + '/' + after, async t => {
    const f = await continuationFixture(t), fault = renameFault(t, f, at, after);
    try {
      assert.throws(() => f.initialize(), error => error === fault.error); fault.restore();
      assert.throws(() => f.initialize(), /fresh-provenance-required/);
      if (fs.existsSync(f.definition.ledgerPath)) {
        const handle = f.open(); assert.throws(() => handle.claim(), /workload-resume-forbidden/);
        assert.throws(() => handle.take(preflight(0)), /fully-funded-required|workload-resume-forbidden/);
        assert.equal(handle.summary().chargedCostMicros, f.definition.chargedCostMicros);
      } else assert.throws(() => f.open(), /existing-ledger-required/);
      f.verifyOld();
    } finally { fault.restore(); f.close(); }
  });
});

test('continuation claim crashes preserve the successor ACK while reopen remains cleanup-only with no new allocation', async t => {
  for (let at = 1; at <= 2; at++) for (const after of [false, true]) await t.test(at + '/' + after, async t => {
    const f = await continuationFixture(t), handle = f.initialize(), before = handle.summary(), fault = renameFault(t, f, at, after);
    try {
      assert.throws(() => handle.claim(), error => error === fault.error); fault.restore();
      assert.equal(handle.summary().closed, true); const reopened = f.open();
      assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
      assert.throws(() => reopened.take(preflight(0)), /workload-resume-forbidden/);
      assert.equal(reopened.summary().chargedCostMicros, before.chargedCostMicros);
      assert.equal(reopened.summary().fundedAt, before.fundedAt);
      assert.equal(reopened.take(cleanup).ordinal, 1); f.verifyOld();
    } finally { fault.restore(); f.close(); }
  });
});
