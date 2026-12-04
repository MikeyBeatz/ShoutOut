import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, resolve } from 'node:path';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { isCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { createCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { createCapacityManifest } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';
import { capacityK6LiveApproval, capacityK6LiveContinuationApproval, createCapacityK6LiveDefinition, validateCapacityK6LiveDefinition,
  initializeCapacityK6LivePrepaid, openCapacityK6LivePrepaid, isCapacityK6LivePrepaid,
  createCapacityK6LiveBootstrapAuthorization, createCapacityK6LiveAuthorization, createCapacityK6LiveCleanupAuthorization,
  isCapacityK6LiveAuthorization, validateCapacityK6LiveAuthorization, capacityK6LiveSeed } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveSettlementFixture } from './cloud_capacity_k6_live_settlement_fixture.mjs';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';
import { createCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { createCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { createCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';

const appId = '1:256947301604:web:0123456789abcdef01234567';
const target = { appId, serverEnvelopeDigest: '4'.repeat(64) };
const cleanup = { phase: 'cleanup', endpoint: 'operator.cleanup', account: null };
const feed = account => ({ phase: 'preflight', endpoint: 'getFeedPage', account });
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const evidence = source => ({ projectId: 'shoutout-capacity-20261201', projectNumber: '256947301604',
  ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full',
    url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345' },
  pricingDigest: '1'.repeat(64), inventoryDigest: '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) });
test('approved continuation retains its prior ACK while new source/CI, legacy baseline and one new funded management owner stay bound', async t => {
  const f = await createCapacityK6LiveSettlementFixture(t), folder = resolve(f.directory, 'live-successor'); fs.mkdirSync(folder);
  const source = 'd'.repeat(40), profile = createCapacityK6Profile({ source, runId: 'approved-continuation-live-test' }, hash),
    campaign = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: resolve(folder, 'campaign.json'),
      source, runId: profile.runId, evidence: f.oldEvidence, settlement: f.reference }),
    legacy = { appId, builds: Array.from({ length: 8 }, (_, i) => `projects/256947301604/locations/europe-west3/builds/${String(i).padStart(32, '0')}`),
      evidenceDigest: 'b'.repeat(64) },
    proof = { commit: source, dirty: '', ci: { ...evidence(source).ci, workflowName: 'Flutter checks',
      jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } },
    input = { ...evidence(source), ci: proof.ci, legacyResources: legacy },
    d = createCapacityK6LiveDefinition(profile, campaign, input), oldClaimHash = sha(f.oldClaimPath), receiptHash = sha(f.reference.canonicalPath);
  assert.equal(d.approval, capacityK6LiveContinuationApproval); assert.equal(d.fundingDefinition.campaignDefinition.v, 2);
  assert.equal(d.fundingDefinition.chargedCostMicros, 259785743); assert.equal(d.fundingDefinition.financials.newSetupMicros, 115000000);
  assert.equal(d.fundingDefinition.claimPath, f.reference.canonicalPath + '.continuation-claim');
  assert.equal(validateCapacityK6LiveDefinition(JSON.parse(JSON.stringify(d))).digest, d.digest);
  legacy.builds.pop(); assert.equal(d.evidence.legacyResources.builds.length, 8);
  const h = initializeCapacityK6LivePrepaid(d); t.after(() => h.close());
  const claim = h.claim(), bootstrap = createCapacityK6LiveBootstrapAuthorization(d, h, claim),
    envelope = capacityK6LiveServerEnvelope({ source, appId, runId: d.runId, manifestDigest: d.digest,
      uidPrefix: bootstrap.uidPrefix, uids: bootstrap.uids, openedAt: h.summary().fundedAt }),
    cap = createCapacityK6LiveAuthorization(d, h, claim, { appId, serverEnvelopeDigest: envelope.run.digest }), scope = createCapacityK6LiveScope(cap, h);
  assert.equal(bootstrap.approval, capacityK6LiveContinuationApproval); assert.equal(cap.approval, d.approval);
  assert.deepEqual(scope.legacyResources, d.evidence.legacyResources); assert(Object.isFrozen(scope.legacyResources.builds));
  const mock = await createCapacityK6LiveOwnedMock(request => {
    assert.equal(request.method, 'GET'); assert(!Object.keys(request.headers).some(key => key.toLowerCase() === 'x-goog-user-project'));
    return { status: 200, data: { projectId: cap.project, name: 'projects/' + cap.projectNumber, state: 'DELETE_REQUESTED' } };
  }); t.after(() => mock.close());
  const port = createCapacityK6LiveManagement(cap, h, proof, resolve(folder, 'management.json'), {
    billingAccountHash: hash('owned-test-account'), operatorEmail: 'owned@example.invalid', accessToken: async () => 'owned-token', mock });
  t.after(() => port.close());
  const reply = await port.request({ id: 'continued/project', api: 'project', method: 'GET', path: '/v3/projects/256947301604' });
  assert.equal(reply.status, 200); assert.equal(h.summary().phaseCounts.bootstrap.issued, 1);
  assert.equal(read(resolve(folder, 'management.json')).approval, capacityK6LiveContinuationApproval);
  assert.equal(mock.summary().physicalProviderRequests, 0); assert.equal(sha(f.oldClaimPath), oldClaimHash);
  assert.equal(sha(f.reference.canonicalPath), receiptHash);
  await port.close(); h.stop('owned-continuation-test-end'); h.close();
  assert.throws(() => initializeCapacityK6LivePrepaid(d), /fresh-provenance/);
});
function fixture(t) {
  // All historical proofs are temporary synthetic test files. This helper never
  // opens or initializes a real historical campaign or makes a provider call.
  const f = createCapacityPreparedFixture({ deferCampaign: true }), profile = createCapacityK6Profile({
    source: f.definition.source, runId: f.definition.runId, fastFixture: false }, hash);
  const definition = createCapacityK6LiveDefinition(profile, f.definition, evidence(profile.source)), handles = [];
  let now = 1796256000000;
  const initialize = () => { const h = initializeCapacityK6LivePrepaid(definition, { now: () => now }); handles.push(h); return h; };
  const open = () => { const h = openCapacityK6LivePrepaid(definition, { now: () => now }); handles.push(h); return h; };
  const old = Object.values(f.evidence).map(row => ({ ...row }));
  t.after(async () => { for (const h of handles) h.close(); for (const row of old) assert.equal(sha(row.path), row.sha256); await f.dispose(); });
  const active = () => { const h = initialize(), proof = h.claim(), bootstrap = createCapacityK6LiveBootstrapAuthorization(definition, h, proof),
    cap = createCapacityK6LiveAuthorization(definition, h, proof, target); return { h, proof, bootstrap, cap }; };
  return { ...f, profile, definition, initialize, open, active, advance: ms => { now += ms; } };
}
const reseal = object => { const { digest: _digest, ...value } = object; return { ...value, digest: hash(value) }; };
function renameFault(t, definition, at, after) {
  const original = fs.renameSync, error = Error('synthetic-live-funding-unknown'); let writes = 0;
  fs.renameSync = (from, to) => { if ([definition.claimPath, definition.ledgerPath].includes(resolve(to)) && ++writes === at) {
    if (after) original(from, to); throw error;
  } return original(from, to); };
  syncBuiltinESMExports(); const restore = () => { fs.renameSync = original; syncBuiltinESMExports(); };
  t.after(restore); return { error, restore, writes: () => writes };
}

test('live100 is a separate explicit authority over the unchanged original finite financial model', t => {
  const f = fixture(t), d = f.definition;
  assert.equal(validateCapacityK6LiveDefinition(d), d);
  assert.equal(d.approval, capacityK6LiveApproval); assert.equal(d.liveAuthorized, false); assert.equal(d.executionAllowed, false);
  assert.equal(d.fundingDefinition.localOnly, true); assert.equal(d.fundingDefinition.liveAllowed, false);
  assert.equal(d.fundingDefinition.chargedCostMicros, 259785743);
  assert.equal(d.fundingDefinition.financials.grossMicros, 1000000000); assert.equal(d.fundingDefinition.financials.newOperationCapMicros, 330000000);
  assert.equal(d.fundingDefinition.allocations.reduce((n, row) => n + row.attempts, 0), 6883);
  assert.deepEqual(d.fundingDefinition.totals, { reads: 10541850, writes: 164500, deletes: 32500, indexReadBatches: 12093,
    cpuMillis: 78150000, gibMillis: 39075000, egressBytes: 3608674304, logBytes: 225542144, costMicros: 259785743 });
  const { h, proof, bootstrap, cap } = f.active();
  assert(isCapacityK6LivePrepaid(h)); assert.equal(isCapacityPrepaid(h), false);
  assert.equal(h.summary().localOnly, true); assert.equal(h.summary().liveAllowed, false); assert.equal(h.summary().transportAuthority, false);
  assert.equal(cap.localOnly, false); assert.equal(cap.mock, false); assert.equal(cap.liveAuthorized, true); assert.equal(cap.executionAllowed, true);
  assert.equal(cap.stage, 'workload'); assert.equal(bootstrap.stage, 'bootstrap'); assert.equal(bootstrap.appId, null);
  assert.deepEqual(bootstrap.allowedEndpoints, ['operator.install', 'operator.inspect', 'operator.cleanup']);
  assert.deepEqual(cap.claimProof, proof); assert.equal(cap.fundingDefinitionDigest, h.fundingDefinition.digest);
  assert.equal(cap.definitionDigest, d.digest); assert.equal(cap.appId, appId); assert.equal(cap.serverEnvelopeDigest, target.serverEnvelopeDigest);
  assert.equal(cap.uids.length, 100); assert.equal(new Set(cap.uids).size, 100); assert.equal(cap.seedEntropy.length, 200);
  assert(cap.uids.every((uid, n) => uid === cap.uidPrefix + n));
  assert.equal(cap.operationCeilingMicros, 330000000); assert.equal(cap.budgetCzkGross, 1000);
  assert.equal(cap.permitDevProduction, false); assert.equal(cap.permitHigherStage, false); assert.equal(cap.cloudCapacityVerified, false);
  const legacy = createCapacityManifest({ source: d.source, mock: true });
  assert.throws(() => createCapacityLiveAuthorization(legacy), /capacity-live-proof-required/);
  assert.equal(read(h.fundingDefinition.ledgerPath).reservation.chargedCostMicros, 259785743);
});

test('wrong source, CI, project, accelerated profile and resealed budget edits fail before funding', t => {
  const f = fixture(t);
  for (const change of [e => e.projectId = 'shoutout-dev-46c81', e => e.projectNumber = '1',
    e => e.ci.headSha = 'f'.repeat(40), e => e.ci.conclusion = 'failure', e => e.ci.mode = 'fast',
    e => e.ci.url = 'https://example.invalid/actions/runs/1', e => e.pricingDigest = 'unknown', e => e.extra = true]) {
    const changed = evidence(f.profile.source); change(changed);
    assert.throws(() => createCapacityK6LiveDefinition(f.profile, f.definition.fundingDefinition.campaignDefinition, changed), /capacity-k6-live/);
  }
  const fast = createCapacityK6Profile({ source: f.profile.source, runId: f.profile.runId, fastFixture: true }, hash);
  assert.throws(() => createCapacityK6LiveDefinition(fast, f.definition.fundingDefinition.campaignDefinition, evidence(f.profile.source)), /full-profile/);
  for (const mutate of [v => v.durationMs++, v => v.source = 'b'.repeat(40), v => v.permitHigherStage = true,
    v => v.target.projectId = 'shoutout-production-a1b34', v => v.fundingDefinition.totals.reads--,
    v => v.approval = 'old-420-permit', v => v.bounds.getFeedPage.costMicros--]) {
    const changed = structuredClone(f.definition); mutate(changed);
    assert.throws(() => validateCapacityK6LiveDefinition(reseal(changed)), /capacity/);
  }
  assert.equal(fs.existsSync(f.definition.fundingDefinition.claimPath), false);
  assert.equal(fs.existsSync(f.definition.fundingDefinition.ledgerPath), false);
});

test('bootstrap needs the actual durable claimed ACK; actual app and server envelope may bind only once', t => {
  const f = fixture(t), h = f.initialize(), ledger = read(h.fundingDefinition.ledgerPath), unclaimedProof = {
    definitionDigest: h.fundingDefinition.digest, reservationProof: ledger.reservationProof, ackProof: ledger.ackProof };
  assert.throws(() => createCapacityK6LiveBootstrapAuthorization(f.definition, h, unclaimedProof), /active-owner/);
  const proof = h.claim();
  assert.throws(() => createCapacityK6LiveAuthorization(f.definition, h, proof, target), /bootstrap-required/);
  for (const key of ['definitionDigest', 'reservationProof', 'ackProof'])
    assert.throws(() => createCapacityK6LiveBootstrapAuthorization(f.definition, h, { ...proof, [key]: 'f'.repeat(64) }), /proof-binding|ack-witness/);
  let called = 0; const getter = { ...proof }; Object.defineProperty(getter, 'ackProof', { enumerable: true, get() { called++; return proof.ackProof; } });
  assert.throws(() => createCapacityK6LiveBootstrapAuthorization(f.definition, h, getter), /claim-proof/); assert.equal(called, 0);
  const boot = createCapacityK6LiveBootstrapAuthorization(f.definition, h, proof);
  assert.equal(createCapacityK6LiveBootstrapAuthorization(f.definition, h, proof), boot);
  assert.throws(() => validateCapacityK6LiveAuthorization(boot, h), /genuine-authorization/);
  assert.equal(validateCapacityK6LiveAuthorization(boot, h, { stage: 'bootstrap' }), boot);
  for (const bad of [{ ...target, appId: '1:1:web:' + 'a'.repeat(24) }, { ...target, serverEnvelopeDigest: '' }, { ...target, extra: true }])
    assert.throws(() => createCapacityK6LiveAuthorization(f.definition, h, proof, bad), /target-proof/);
  const cap = createCapacityK6LiveAuthorization(f.definition, h, proof, target);
  assert.equal(createCapacityK6LiveAuthorization(f.definition, h, proof, target), cap);
  assert.throws(() => createCapacityK6LiveAuthorization(f.definition, h, proof, { ...target, appId: appId.replace('0123', 'ffff') }), /rebind-forbidden/);
  assert.throws(() => createCapacityK6LiveAuthorization(f.definition, h, proof, { ...target, serverEnvelopeDigest: '5'.repeat(64) }), /rebind-forbidden/);
});

test('copied capabilities, counterfeit or foreign owners and JSON never authorize a transport', t => {
  const f = fixture(t), { h, cap, bootstrap } = f.active(), second = fixture(t), foreign = second.active();
  for (const fake of [{ ...cap }, JSON.parse(JSON.stringify(cap)), new Proxy(cap, {})]) {
    assert.equal(isCapacityK6LiveAuthorization(fake), false);
    assert.throws(() => validateCapacityK6LiveAuthorization(fake, h), /genuine-authorization/);
  }
  for (const fake of [{ ...h }, new Proxy(h, {}), foreign.h]) {
    assert.equal(isCapacityK6LivePrepaid(fake), fake === foreign.h);
    assert.throws(() => validateCapacityK6LiveAuthorization(cap, fake), /genuine-authorization/);
  }
  assert.throws(() => validateCapacityK6LiveAuthorization(bootstrap, h), /genuine-authorization/);
  assert.throws(() => validateCapacityK6LiveAuthorization(cap, h, { cleanup: true }), /validation-options/);
  assert.throws(() => { cap.uids[0] = 'foreign'; }, TypeError); assert.throws(() => { h.definition.profile.sessions.pop(); }, TypeError);
  assert.throws(() => { cap.claimProof.ackProof = 'f'.repeat(64); }, TypeError);
});

test('live tickets are owner/phase/account bound and atomically single-use before wire, with no request checkpoints', t => {
  const f = fixture(t), { h, cap } = f.active(), before = [sha(h.fundingDefinition.ledgerPath), sha(h.fundingDefinition.claimPath)];
  const t0 = h.take(feed(0));
  for (const route of [feed(1), { ...feed(0), phase: 'measure' }, { ...feed(0), endpoint: 'createShout' }])
    assert.throws(() => h.claimTicket(t0, route), /ticket-ownership/);
  assert.throws(() => h.claimTicket({ ...t0 }, feed(0)), /ticket-ownership/);
  h.claimTicket(t0, feed(0)); assert.throws(() => h.claimTicket(t0, feed(0)), /ticket-ownership/); h.settle(t0, 'uncertain');
  assert.throws(() => h.claimTicket(t0, feed(0)), /ticket-ownership/);
  const t1 = h.take(feed(1)); h.settle(t1, 'done'); assert.throws(() => h.claimTicket(t1, feed(1)), /ticket-ownership/);
  const originalRead = fs.readFileSync; let reads = 0;
  fs.readFileSync = (...args) => { reads++; return originalRead(...args); }; syncBuiltinESMExports();
  try { for (let n = 0; n < 50; n++) validateCapacityK6LiveAuthorization(cap, h); } finally { fs.readFileSync = originalRead; syncBuiltinESMExports(); }
  assert.equal(reads, 0);
  for (const row of f.profile.feedAllocations.filter(row => row.phase !== 'unused-reserve')) {
    const initial = row.phase === 'preflight' && row.account < 2 ? 1 : 0;
    for (let n = initial; n < row.attempts; n++) {
      const ticket = h.take({ phase: row.phase, endpoint: row.endpoint, account: row.account });
      h.claimTicket(ticket, { phase: row.phase, endpoint: row.endpoint, account: row.account }); h.settle(ticket, 'done');
    }
  }
  assert.throws(() => h.take({ phase: 'unused-reserve', endpoint: 'getFeedPage', account: 0 }), /ticket-route/);
  assert.throws(() => h.take(feed(0)), /ticket-exhausted/);
  assert.deepEqual([sha(h.fundingDefinition.ledgerPath), sha(h.fundingDefinition.claimPath)], before);
  assert.equal(h.summary().issuedWorkTickets, 4548); assert.equal(h.summary().chargedCostMicros, 259785743);
});

test('STOP or expiration after ticket creation blocks the physical claim; cleanup has its own narrow authority', async t => {
  for (const type of ['STOP', 'deadline', 'regression']) await t.test(type, t => {
    const f = fixture(t), { h, cap } = f.active(), ticket = h.take(feed(0));
    if (type === 'STOP') fs.writeFileSync(resolve(dirname(h.fundingDefinition.ledgerPath), 'STOP'), 'STOP');
    else if (type === 'deadline') f.advance(1800000);
    else { f.advance(100); validateCapacityK6LiveAuthorization(cap, h); f.advance(-1); }
    assert.throws(() => h.claimTicket(ticket, feed(0)), /stopped|deadline/);
    assert.throws(() => validateCapacityK6LiveAuthorization(cap, h), /active-owner/);
    const cleanupCap = createCapacityK6LiveCleanupAuthorization(f.definition, h);
    assert.deepEqual(cleanupCap.allowedEndpoints, ['operator.cleanup']);
    assert.equal(validateCapacityK6LiveAuthorization(cleanupCap, h, { stage: 'cleanup', cleanup: true }), cleanupCap);
    assert.throws(() => validateCapacityK6LiveAuthorization(cleanupCap, h), /genuine-authorization/);
    const next = h.take(cleanup); h.claimTicket(next, cleanup); h.settle(next, 'done');
    h.finishCleanup('9'.repeat(64));
    assert.throws(() => validateCapacityK6LiveAuthorization(cleanupCap, h, { stage: 'cleanup', cleanup: true }), /cleanup-complete/);
  });
});

test('restart always admits financed cleanup only and never reclaims workload or resets charged amounts', t => {
  const f = fixture(t), { h, cap } = f.active(), ticket = h.take(feed(0)); h.claimTicket(ticket, feed(0)); h.close();
  const reopened = f.open();
  assert.equal(reopened.summary().cleanupOnly, true); assert.equal(reopened.summary().issuedWorkTicketsKnown, false);
  assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
  assert.throws(() => reopened.take(feed(1)), /workload-resume-forbidden/);
  assert.throws(() => validateCapacityK6LiveAuthorization(cap, reopened), /genuine-authorization/);
  const cleanupCap = createCapacityK6LiveCleanupAuthorization(f.definition, reopened), next = reopened.take(cleanup);
  validateCapacityK6LiveAuthorization(cleanupCap, reopened, { stage: 'cleanup', cleanup: true });
  reopened.claimTicket(next, cleanup); reopened.settle(next, 'uncertain'); reopened.close();
  const again = f.open(); assert.equal(again.summary().issuedCleanupTickets, 1); assert.equal(again.take(cleanup).ordinal, 2);
  assert.equal(again.summary().chargedCostMicros, 259785743);
  assert.throws(() => f.initialize(), /runner-owner-active/);
});

test('funded-but-unclaimed restart can only clean and cannot create bootstrap or live authority', t => {
  const f = fixture(t), h = f.initialize(); h.close(); const reopened = f.open();
  const clean = createCapacityK6LiveCleanupAuthorization(f.definition, reopened);
  assert.equal(clean.stage, 'cleanup'); assert.throws(() => reopened.claim(), /workload-resume-forbidden/);
  assert.throws(() => createCapacityK6LiveBootstrapAuthorization(f.definition, reopened, clean.claimProof), /active-owner/);
  assert.throws(() => createCapacityK6LiveAuthorization(f.definition, reopened, clean.claimProof, target), /active-owner/);
});

test('canonical historical claim excludes simultaneous owners and fresh-folder or new-run budget resets', t => {
  const f = fixture(t), h = f.initialize(); assert.throws(() => f.open(), /runner-owner-active/); h.close();
  const folder = resolve(f.directory, 'another'); fs.mkdirSync(folder);
  for (const runId of [f.profile.runId, 'another-live-run']) {
    const campaign = createCapacityCampaignDefinition({ ...f.definition.fundingDefinition.campaignDefinition,
      ledgerPath: resolve(folder, runId + '.json'), runId, evidence: f.evidence });
    const profile = createCapacityK6Profile({ source: f.profile.source, runId }, hash);
    const changed = createCapacityK6LiveDefinition(profile, campaign, evidence(profile.source));
    assert.throws(() => initializeCapacityK6LivePrepaid(changed), /fresh-provenance-required/);
  }
  assert.equal(read(h.fundingDefinition.ledgerPath).reservation.chargedCostMicros, 259785743);
});

test('every funding write uncertainty retains charges and forbids reinitialization before or after rename', async t => {
  for (let at = 1; at <= 4; at++) for (const after of [false, true]) await t.test(at + '/' + after, t => {
    const f = fixture(t), fault = renameFault(t, f.definition.fundingDefinition, at, after);
    assert.throws(() => f.initialize(), error => error === fault.error); fault.restore();
    assert.throws(() => f.initialize(), /fresh-provenance-required/);
    if (fs.existsSync(f.definition.fundingDefinition.ledgerPath)) {
      const h = f.open(); assert.equal(h.summary().chargedCostMicros, 259785743);
      assert.throws(() => h.claim(), /workload-resume-forbidden/); assert.throws(() => h.take(feed(0)), /funded-required|workload-resume-forbidden/);
    }
  });
});

test('cached authority closes on unknown STOP writes and cannot overwrite the durable outcome afterward', async t => {
  for (const after of [false, true]) await t.test(String(after), t => {
    const f = fixture(t), { h, cap } = f.active(), fault = renameFault(t, h.fundingDefinition, 1, after);
    assert.throws(() => h.stop('test-stop-unknown'), error => error === fault.error);
    assert.equal(h.summary().closed, true); const writes = fault.writes(); h.stop('late-stop'); assert.equal(fault.writes(), writes);
    assert.throws(() => validateCapacityK6LiveAuthorization(cap, h), /funded-owner/); fault.restore();
    const reopened = f.open(); assert.equal(reopened.summary().cleanupOnly, true);
    assert.equal(reopened.summary().chargedCostMicros, 259785743);
  });
});

test('settlement ownership errors immediately revoke cached live authority and all outstanding tickets', t => {
  const f = fixture(t), { h, cap } = f.active(), ticket = h.take(feed(0));
  assert.throws(() => h.settle({ ...ticket }, 'done'), /ticket-ownership/); assert.equal(h.summary().closed, true);
  assert.throws(() => validateCapacityK6LiveAuthorization(cap, h), /funded-owner/);
  assert.throws(() => h.claimTicket(ticket, feed(0)), /funded-owner/);
});

test('tampered durable ACK or allocation is rejected before granting bootstrap capability', async t => {
  for (const field of ['ack', 'allocation']) await t.test(field, t => {
    const f = fixture(t), h = f.initialize(), proof = h.claim(), ledger = read(h.fundingDefinition.ledgerPath);
    if (field === 'ack') ledger.ackProof = 'f'.repeat(64); else ledger.reservation.allocationDigest = 'f'.repeat(64);
    write(h.fundingDefinition.ledgerPath, ledger);
    assert.throws(() => createCapacityK6LiveBootstrapAuthorization(f.definition, h, proof), /ack-witness/);
  });
});

test('actual seed IDs are derived from the Auth-issued timed key and isolated live UID, never mock IDs', t => {
  const f = fixture(t), { cap, bootstrap } = f.active();
  const ids = new Set();
  for (let n = 0; n < 200; n++) {
    const seed = capacityK6LiveSeed(cap, n, 1796256000);
    assert.equal(seed.shoutId, createHash('sha256').update(seed.uid + '\n' + seed.idempotencyKey).digest('hex'));
    assert.equal(seed.uid, cap.uids[n % 100]); assert.match(seed.idempotencyKey, /^op1_1796256000_[a-f0-9]{32}$/);
    ids.add(seed.shoutId);
  }
  assert.equal(ids.size, 200);
  for (const [candidate, n, at] of [[bootstrap, 0, 1], [cap, 200, 1], [cap, 0, 0], [{ ...cap }, 0, 1]])
    assert.throws(() => capacityK6LiveSeed(candidate, n, at), /seed-binding/);
});
