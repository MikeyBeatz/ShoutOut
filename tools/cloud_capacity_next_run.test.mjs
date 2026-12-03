import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { createCapacityManifest, validateCapacityManifest, CapacityBank, digestCapacity, capacitySchedule } from './cloud_capacity_core.mjs';
import { createCapacityLiveAuthorization, liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityAdmission } from './cloud_capacity_admission.mjs';
import { createCapacityCampaignDefinition, initializeCapacityCampaign, CapacityCampaign } from './cloud_capacity_campaign.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40), fingerprint = 'c'.repeat(64);
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const plan = () => ({ work: { bootstrap: { install: 400, inspect: 0 }, preparation: { install: 0, inspect: 40 },
  seededReadiness: { install: 0, inspect: 40 }, recovery: { install: 0, inspect: 10 } },
  identity: { sign: 100, signin: 100, lookup: 100, refresh: 100, appcheck: 32 },
  retry: { seed: 10, measured: Object.fromEntries(capacityEndpoints.map(endpoint => [endpoint, endpoint === 'getFeedPage' ? 40 : 0])) },
  time: { preparationMs: 60000, seedWorkMs: 240000, seededReadinessMs: 60000, retryMs: 60000, cleanupMs: 180000 } });

function fixture(t) {
  const base = resolve(tmpdir()), folder = mkdtempSync(resolve(base, 'shoutout-next-run-'));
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
    runId: 'capacity100-20261203-local', source, evidence });
  initializeCapacityCampaign(definition);
  const campaign = new CapacityCampaign(definition); t.after(() => campaign.close());
  const initial = createCapacityManifest({ source, sessions: 100, mock: true, bounds: liveCapacityBounds(),
    run: { id: definition.runId, campaignDigest: definition.digest, admissionDigest: '0'.repeat(64) } });
  const admission = createCapacityAdmission(initial, plan());
  const manifest = createCapacityManifest({ ...initial, run: { ...initial.run, admissionDigest: admission.digest } });
  const file = resolve(next, 'bank.json'); let now = 1796256000000;
  const open = (m = manifest, options = {}) => {
    const bank = new CapacityBank(m, file, { campaign, admission, now: () => now, ...options });
    t.after(() => bank.close()); return bank;
  };
  const request = (id = 'management/prior/0', endpoint = 'operator.install', bucket = 'lifecycle') => ({ id, endpoint, bucket, fingerprint, retryable: true });
  return { folder, next, definition, evidence, campaign, admission, manifest, file, open, request,
    advance: ms => { now += ms; } };
}

test('legacy v1 manifest bytes/digest stay identical to the pre-v2 baseline; localv2 has no live authorization', () => {
  const args = { source, sessions: 100, mock: true, bounds: liveCapacityBounds() };
  const legacy = createCapacityManifest(args);
  // Verified against the committed pre-v2 implementation before this test was added.
  assert.equal(legacy.digest, '6e792b4789b48534ebf3d10ea35674a7cb273e8e133af7013020b8d07bae83b7');
  assert.equal(legacy.v, 1); assert.equal(Object.hasOwn(legacy, 'run'), false); assert.equal(legacy.limits.costMicros, 420000000);
  assert.equal(validateCapacityManifest(legacy), legacy);
  const local = createCapacityManifest({ ...args, run: { id: 'local-second-run', campaignDigest: 'b'.repeat(64), admissionDigest: 'd'.repeat(64) } });
  assert.equal(local.v, 2); assert.equal(local.limits.costMicros, 330000000); assert.equal(local.liveAuthorized, false);
  assert.throws(() => createCapacityLiveAuthorization(local, { pricingDigest: 'e'.repeat(64), inventoryDigest: 'f'.repeat(64), boundsEvidenceDigest: '1'.repeat(64) }), /live-proof-required/);
  assert.throws(() => createCapacityManifest({ ...args, mock: false, run: local.run }), /v2-local-run-required/);
});

test('v2 missing or conflicting campaign/admission fails without creating a bank or charging anything', t => {
  const f = fixture(t);
  for (const options of [{ campaign: null }, { admission: null }, { campaign: { definition: { digest: 'f'.repeat(64) } } }]) {
    assert.throws(() => f.open(f.manifest, options), /campaign-and-admission-required/);
    assert.equal(existsSync(f.file), false);
  }
  const changed = createCapacityManifest({ ...f.manifest, run: { ...f.manifest.run, admissionDigest: 'f'.repeat(64) } });
  assert.throws(() => f.open(changed), /admission-manifest-binding/); assert.equal(existsSync(f.file), false);
  assert.equal(f.campaign.summary().chargedCostMicros, 0);
});

test('a different source cannot bind to the same campaign even with a freshly valid admission', t => {
  const f = fixture(t);
  const draft = createCapacityManifest({ ...f.manifest, source: 'd'.repeat(40), run: { ...f.manifest.run, admissionDigest: '0'.repeat(64) } });
  const report = createCapacityAdmission(draft, plan()), changed = createCapacityManifest({ ...draft, run: { ...draft.run, admissionDigest: report.digest } });
  assert.throws(() => f.open(changed, { admission: report }), /campaign-and-admission-required/);
  assert.equal(existsSync(f.file), false);
  assert.equal(f.campaign.summary().chargedCostMicros, 0);
  for (const value of Object.values(f.evidence)) assert.equal(byteHash(value.path), value.sha256);
});

test('real bank routes bootstrap, monitoring, identity, seed and measurement reservations through the phase fence', t => {
  const f = fixture(t), bank = f.open();
  for (const request of [f.request(), f.request('metrics/0', 'operator.inspect'), f.request('identity/0', 'auth.sign'),
    { ...f.request('cleanup/0', 'operator.cleanup'), retryable: false }]) {
    assert.equal(bank.reserve(request).attempt, 1); bank.settle(request.id, 'done', hash(request.id));
  }
  bank.fence.enter('seed'); const seed = f.request('seed/0/0', 'createShout'); bank.reserve(seed); bank.settle(seed.id, 'done', hash(seed.id));
  bank.fence.enter('seededReadiness'); bank.fence.enter('measuring');
  const measured = f.request(capacitySchedule(f.manifest).find(row => row.endpoint === 'getFeedPage').id, 'getFeedPage', 'measure');
  bank.reserve(measured); bank.settle(measured.id, 'done', hash(measured.id));
  assert.equal(bank.state.totals.attempts, 6);
  assert.equal(f.campaign.summary().reservations, 6);
  assert.equal(f.campaign.summary().chargedCostMicros, bank.state.totals.costMicros);
  assert.equal(Object.keys(bank.state.campaignProofs).length, 6);
});

test('misrouted seed, cleanup or measured work stops the real bank before its next wire reservation', t => {
  for (const [id, endpoint, bucket, reason] of [['seed/0/0', 'createShout', 'lifecycle', /request-unplanned/],
    ['cleanup/0', 'createShout', 'lifecycle', /request-phase/], ['0:0', 'getFeedPage', 'measure', /request-phase/]]) {
    const f = fixture(t), bank = f.open();
    assert.throws(() => bank.reserve(f.request(id, endpoint, bucket)), reason);
    assert.equal(bank.state.status, 'stopped'); assert.equal(bank.state.totals.attempts, 0);
    assert.equal(f.campaign.summary().chargedCostMicros, 0);
  }
});

test('confirmed replay after restart charges once; uncertain transport retains its charge and a new wire attempt reserves again', t => {
  const f = fixture(t); let bank = f.open(); const request = f.request();
  const first = bank.reserve(request); assert.equal(first.attempt, 1);
  const proof = bank.state.campaignProofs[request.id + '/1']; const charged = bank.state.totals.costMicros;
  bank.settle(request.id, 'done', hash('reply')); bank.close(); bank = f.open();
  assert.deepEqual(bank.reserve(request), { done: true, resultHash: hash('reply') });
  assert.equal(bank.state.totals.costMicros, charged); assert.equal(f.campaign.summary().chargedCostMicros, charged);
  assert.equal(bank.state.campaignProofs[request.id + '/1'], proof);
  const second = f.request('management/prior/1'); bank.reserve(second); bank.settle(second.id, 'uncertain');
  bank.close(); bank = f.open(); assert.equal(bank.state.operations[second.id].status, 'uncertain');
  assert.equal(bank.reserve(second).attempt, 2);
  assert.equal(bank.state.totals.attempts, 3); assert.equal(f.campaign.summary().reservations, 3);
  assert.equal(f.campaign.summary().chargedCostMicros, bank.state.totals.costMicros);
});

test('a failed bank persist after campaign charging recovers the identical attempt without a second financial or fence charge', t => {
  const f = fixture(t); let bank = f.open(); const request = f.request();
  const persist = bank.persist.bind(bank);
  bank.persist = () => { if (bank.state.operations[request.id]) throw Error('synthetic-bank-write-failed'); return persist(); };
  assert.throws(() => bank.reserve(request), /synthetic-bank-write-failed/);
  const amount = f.campaign.summary().chargedCostMicros;
  assert(amount > 0); assert.equal(Object.keys(read(f.file).operations).length, 0);
  assert.equal(Object.keys(read(f.file).admissionState.requests).length, 1);
  bank.close(); bank = f.open();
  assert.equal(bank.reserve(request).attempt, 1);
  assert.equal(f.campaign.summary().chargedCostMicros, amount);
  assert.equal(bank.state.totals.attempts, 1); assert.equal(Object.keys(bank.state.admissionState.requests).length, 1);
  assert.equal(f.campaign.state.reservations[request.id + '/1'].bankApplied, true);
});

test('an acknowledged campaign row cannot disappear from a reset bank and a bound missing bank is not auto-created', t => {
  const f = fixture(t), bank = f.open(); bank.reserve(f.request()); bank.close();
  const state = read(f.file); state.operations = {}; state.campaignProofs = {};
  state.totals = Object.fromEntries(Object.keys(state.totals).map(key => [key, 0])); write(f.file, state);
  assert.throws(() => f.open(), /applied-bank-regressed/);
  rmSync(f.file); assert.throws(() => f.open(), /campaign-bank-missing/); assert.equal(existsSync(f.file), false);
});

test('v2 STOP survives restart without another window and cannot consume the old preflight recovery approval', t => {
  const f = fixture(t); let bank = f.open(); const cleanup = { ...f.request('cleanup/0', 'operator.cleanup'), retryable: false };
  bank.reserve(cleanup); bank.stop('local-next-run-stop'); bank.close(); bank = f.open();
  assert.equal(bank.state.status, 'stopped'); assert.equal(bank.state.windowStartedAt, undefined);
  assert.equal(bank.state.run.id, f.manifest.run.id);
  assert.throws(() => bank.reserve(f.request()), /run-not-active/);
  assert.throws(() => bank.resumeApprovedPreflight(digestCapacity({ kind: 'capacity-precohort-recovery',
    approval: 'call_d5f17b5d7e9d48d29ca0eff1152f4489', manifestDigest: f.manifest.digest,
    bankStateDigest: hash(bank.state) })), /preflight-recovery|legacy/);
  bank.settle(cleanup.id, 'done', hash('already-financed-cleanup'));
  assert.equal(f.campaign.summary().chargedCostMicros, f.manifest.bounds['operator.cleanup'].costMicros);
  assert.equal(bank.state.status, 'stopped'); assert.equal(bank.state.windowStartedAt, undefined);
});
