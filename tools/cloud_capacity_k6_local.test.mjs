import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCapacityK6Profile, capacityK6LocalUid, validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { createCapacityK6LocalGate, capacityK6LocalReply, capacityK6LocalPost,
  evaluateCapacityK6Local, runCapacityK6Local } from './cloud_capacity_k6_local.mjs';

async function setup(t, fault) {
  const fixture = createCapacityPreparedFixture({ deferCampaign: true });
  let gate, prepaid;
  t.after(async () => { try { await gate?.close(); } finally { prepaid?.close(); await fixture.dispose(); } });
  const profile = createCapacityK6Profile({ source: 'b'.repeat(40), runId: 'local-gate-test', fastFixture: true }, hash);
  const campaign = createCapacityCampaignDefinition({ ...fixture.definition, source: profile.source,
    runId: profile.runId, evidence: fixture.evidence });
  const definition = createCapacityPrepaidDefinition(profile, campaign);
  prepaid = initializeCapacityPrepaid(definition); prepaid.claim();
  gate = await createCapacityK6LocalGate(profile, prepaid, { fault });
  const send = (account, slot, cold, phase = 'measure', extra = {}) =>
    capacityK6LocalPost(gate.config.gateOrigin, '/getFeedPage', { runId: profile.runId,
      manifestDigest: profile.digest, phase, account, slot, cold, ...extra });
  return { fixture, profile, definition, prepaid, gate, send };
}

test('real HTTP cold/warm packets validate against current packing without financial request writes', async t => {
  const { profile, definition, prepaid, gate, send } = await setup(t);
  const claimBefore = readFileSync(definition.claimPath), ledgerBefore = readFileSync(definition.ledgerPath);
  const preflight = await send(0, -1, true, 'preflight'); assert.equal(preflight.status, 200);
  const first = await send(0, 0, true); assert.equal(first.status, 200);
  const scope = { project: profile.fixture.project, uid: capacityK6LocalUid(profile, 0) };
  const decoded = validateCapacityK6Reply(first.data, { ...scope, cold: true });
  assert.equal(decoded.bodies, 50);
  const second = await send(0, 1, false); assert.equal(second.status, 200);
  assert.equal(validateCapacityK6Reply(second.data, { ...scope, cold: false, cache: decoded.cache }).bodies, 0);
  assert.deepEqual(readFileSync(definition.claimPath), claimBefore);
  assert.deepEqual(readFileSync(definition.ledgerPath), ledgerBefore);
  assert.equal(prepaid.summary().issuedWorkTickets, 3);
  assert.equal(prepaid.summary().chargedCostMicros, 259785743);
  assert.equal(gate.summary().responseBytes > 0, true);
});

test('a foreign manifest, unplanned slot, or extra credential field cannot spend a ticket', async t => {
  const { prepaid, send } = await setup(t);
  for (const extra of [{ manifestDigest: 'c'.repeat(64) }, { slot: 900 }, { authorization: 'not-a-token' }, { account: -1 }])
    assert.equal((await send(0, 0, true, 'measure', extra)).status, 403);
  assert.equal(prepaid.summary().issuedWorkTickets, 0);
});

test('a repeated slot cannot be replayed and first cold/later warm is enforced', async t => {
  const { prepaid, send } = await setup(t);
  assert.equal((await send(0, 0, false)).status, 403);
  assert.equal((await send(0, 0, true)).status, 200);
  assert.equal((await send(0, 0, true)).status, 403);
  assert.equal((await send(0, 1, true)).status, 403);
  assert.equal((await send(0, 1, false)).status, 200);
  assert.equal(prepaid.summary().issuedWorkTickets, 2);
});

test('one account cannot overlap itself while another account remains independent', async t => {
  const { prepaid, gate, send } = await setup(t, { account: 0, delayMs: 100 });
  const first = send(0, 0, true);
  for (let n = 0; gate.summary().active === 0 && n < 100; n++) await new Promise(ok => setTimeout(ok, 2));
  assert.equal(gate.summary().active, 1);
  assert.equal((await send(0, 1, false)).status, 403);
  assert.equal((await send(1, 0, true)).status, 200);
  assert.equal((await first).status, 200);
  assert.equal(prepaid.summary().issuedWorkTickets, 2);
  assert.equal(gate.summary().active, 0);
});

test('STOP rejects new work but its already-funded cleanup remains available', async t => {
  const { profile, definition, prepaid, gate, send } = await setup(t);
  assert.equal((await send(0, 0, true)).status, 200);
  writeFileSync(resolve(dirname(definition.ledgerPath), 'STOP'), 'operator-stop');
  assert.equal((await send(0, 1, false)).status, 403);
  assert.equal(prepaid.summary().issuedWorkTickets, 1);
  const cleanup = await capacityK6LocalPost(gate.config.gateOrigin, '/cleanup', {
    runId: profile.runId, manifestDigest: profile.digest });
  assert.equal(cleanup.status, 200); assert.equal(cleanup.data.remaining, 0);
  assert.equal(gate.summary().cleaned, true);
  assert.equal(prepaid.summary().issuedCleanupTickets, 1);
  assert.equal(prepaid.summary().chargedCostMicros, 259785743);
});

test('a lost response remains charged and cannot be called a completed workload', async t => {
  const { prepaid, gate, send } = await setup(t, { account: 0, disconnect: true });
  await assert.rejects(send(0, 0, true));
  assert.equal(prepaid.summary().unresolvedWorkTickets, 1);
  assert.equal(prepaid.summary().issuedWorkTickets, 1);
  assert.equal(gate.summary().workloadRequests, 0);
  assert.equal(evaluateCapacityK6Local(gate.config.profile, null, gate.summary()).accepted, false);
});

test('gate pins its own immutable profile and never permits a remote target', async t => {
  const { profile, gate, send } = await setup(t);
  profile.sessions[0].slotCount = 999;
  assert.notEqual(gate.config.profile.sessions[0].slotCount, 999);
  assert.throws(() => { gate.config.gateOrigin = 'https://example.invalid'; }, TypeError);
  assert.throws(() => capacityK6LocalPost('https://example.invalid', '/getFeedPage', {}), /loopback-only/);
  assert.equal((await send(0, 999, true)).status, 403);
});

test('a copied capability or genuine funding from another profile cannot open the target', async t => {
  const { profile, prepaid } = await setup(t);
  await assert.rejects(createCapacityK6LocalGate(profile, { ...prepaid }), /funded-profile/);
  const other = createCapacityK6Profile({ source: profile.source, runId: 'other-run', fastFixture: true }, hash);
  await assert.rejects(createCapacityK6LocalGate(other, prepaid), /funded-profile/);
  await assert.rejects(createCapacityK6LocalGate(profile, prepaid, { fault: { account: 0, delayMs: 15001 } }), /bounded-fault/);
});

test('a well-shaped response cannot conceal a wrong account or unsupported preparing state', () => {
  const p = createCapacityK6Profile({ source: 'b'.repeat(40), runId: 'shape-test' }, hash);
  const sources = Array.from({ length: 200 }, (_, index) => hash({ index }));
  const reply = capacityK6LocalReply(p, 'test-local-user', true, sources);
  assert.throws(() => validateCapacityK6Reply(reply, { project: p.fixture.project, uid: 'other', cold: true }), /not-ready/);
  reply.result.state = 'preparing';
  assert.throws(() => validateCapacityK6Reply(reply, { project: p.fixture.project, uid: 'test-local-user', cold: true }), /not-ready/);
});

function goodEvidence(profile) {
  return { engine: { source: profile.source, runId: profile.runId, profileDigest: profile.digest,
    manifestDigest: profile.digest, timingMode: profile.timingMode, localOnly: true, cloudCapacityVerified: false,
    metrics: { dropped_iterations: { values: { count: 0 } }, capacity_k6_missed_slots: { values: { count: 0 } },
    capacity_k6_dispatch_lag_ms: { values: { max: 1 } }, http_reqs: { values: { count: 4448 } },
    capacity_k6_attempts: { values: { count: 4448 } }, capacity_k6_completed: { values: { count: 4448 } },
    http_req_failed: { values: { rate: 0 } }, capacity_k6_contract_errors: { values: { count: 0 } } } },
  gate: { workloadRequests: 4448, missingSlots: 0, preflightRequests: 100, coldResponses: 100,
    warmResponses: 4348, active: 0, peakConcurrent: 100, rejectedRequests: 0 } };
}

test('acceptance requires every offered request and reports lateness separately from latency', () => {
  const profile = createCapacityK6Profile({ source: 'b'.repeat(40), runId: 'evaluation-test' }, hash);
  const { engine, gate } = goodEvidence(profile);
  assert.equal(evaluateCapacityK6Local(profile, engine, gate).accepted, true);
  engine.metrics.capacity_k6_dispatch_lag_ms.values.max = 251;
  assert.deepEqual(evaluateCapacityK6Local(profile, engine, gate).failures, ['generator-dispatch-lag']);
  engine.metrics.capacity_k6_dispatch_lag_ms.values.max = 1;
  engine.metrics.dropped_iterations.values.count = 1;
  assert.equal(evaluateCapacityK6Local(profile, engine, gate).accepted, false);
  engine.metrics.dropped_iterations.values.count = 0; gate.workloadRequests--;
  assert.equal(evaluateCapacityK6Local(profile, engine, gate).accepted, false);
});

test('a report with missing engine metrics or mismatched transport counts cannot pass', () => {
  const profile = createCapacityK6Profile({ source: 'b'.repeat(40), runId: 'missing-test' }, hash);
  const { engine, gate } = goodEvidence(profile);
  assert.equal(evaluateCapacityK6Local(profile, {}, gate).accepted, false);
  engine.metrics.http_reqs.values.count++;
  assert.equal(evaluateCapacityK6Local(profile, engine, gate).accepted, false);
  engine.metrics.http_reqs.values.count--;
  engine.profileDigest = 'f'.repeat(64);
  assert.equal(evaluateCapacityK6Local(profile, engine, gate).accepted, false);
});

test('the runner rejects an unverified binary before any fixture or server is created', async () => {
  await assert.rejects(runCapacityK6Local({ k6Path: fileURLToPath(import.meta.url),
    outputDirectory: resolve('build', 'must-not-be-created-by-invalid-binary') }), /binary-proof/);
});
