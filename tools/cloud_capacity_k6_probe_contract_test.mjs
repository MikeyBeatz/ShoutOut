import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createHash } from 'node:crypto';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid, openCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { capacityViewerId } from './cloud_capacity_core.mjs';
import { createCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';
import { createCapacityK6ProbeContract, isCapacityK6ProbeContract, validateCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';

const sha = path => createHash('sha256').update(fs.readFileSync(path)).digest('hex');
function fixture(t) {
  const f = createCapacityPreparedFixture({ deferCampaign: true }), profile = createCapacityK6Profile({
    source: f.definition.source, runId: f.definition.runId, fastFixture: true }, hash);
  const definition = createCapacityPrepaidDefinition(profile, f.definition), handles = [];
  const prepaid = initializeCapacityPrepaid(definition); handles.push(prepaid);
  t.after(async () => { for (const handle of handles) handle.close(); await f.dispose(); });
  return { ...f, profile, definition, prepaid, reopen() { const handle = openCapacityPrepaid(definition); handles.push(handle); return handle; },
    claim: () => prepaid.claim() };
}
const reseal = value => { const { digest: _digest, ...data } = value; return { ...data, digest: hash(data) }; };

test('genuine local contract binds one durable prepaid claim to100 mock identities and200 deterministic fixtures', t => {
  const f = fixture(t), proof = f.claim(), before = [sha(f.definition.ledgerPath), sha(f.definition.claimPath)];
  const value = createCapacityK6ProbeContract(f.profile, f.prepaid, proof);
  assert.equal(isCapacityK6ProbeContract(value), true); assert.equal(Object.isFrozen(value), true);
  assert.equal(value.prepaidDefinitionDigest, f.definition.digest); assert.equal(value.allocationDigest, f.definition.allocationDigest);
  assert.deepEqual(value.claimProof, proof); assert.deepEqual(value.profile, f.profile);
  assert.equal(value.project, 'shoutout-capacity-20261201');
  assert.equal(value.appId, '1:256947301604:web:0123456789abcdef01234567');
  assert.equal(value.identityManifest.mock, true); assert.equal(value.identityManifest.v, 1);
  assert.equal(value.identityManifest.executionAllowed, false); assert.equal(value.identityManifest.liveAuthorized, false);
  assert.equal(value.identityManifest.limits.reads, 5000000); // Identity manifest does not authorize the new financial envelope.
  assert.equal(value.localOnly, true); assert.equal(value.mock, true); assert.equal(value.liveAuthorized, false);
  assert.equal(value.executionAllowed, false); assert.equal(value.cloudCapacityVerified, false);
  assert.equal(value.uids.length, 100); assert.equal(new Set(value.uids).size, 100);
  for (let index = 0; index < 100; index++) assert.equal(value.uids[index], capacityViewerId(value.identityManifest, index));
  assert.equal(value.fixtureIds.length, 200); assert.equal(new Set(value.fixtureIds).size, 200);
  assert(value.fixtureIds.every(id => /^[a-f0-9]{64}$/.test(id)));
  assert.throws(() => createCapacityLiveAuthorization(value.identityManifest), /capacity-live-proof-required/);
  const second = createCapacityK6ProbeContract(f.profile, f.prepaid, proof);
  assert.equal(second.digest, value.digest); assert.deepEqual(second.fixtureIds, value.fixtureIds);
  assert.deepEqual([sha(f.definition.ledgerPath), sha(f.definition.claimPath)], before);
});

test('changed proofs, foreign profile/source and counterfeit prepaid handles grant no contract or writes', t => {
  const f = fixture(t), proof = f.claim(), before = [sha(f.definition.ledgerPath), sha(f.definition.claimPath)];
  for (const field of ['definitionDigest', 'reservationProof', 'ackProof'])
    assert.throws(() => createCapacityK6ProbeContract(f.profile, f.prepaid, { ...proof, [field]: 'f'.repeat(64) }), /capacity-k6-probe/);
  for (const bad of [null, { ...proof, extra: 'x' }, new Proxy(proof, {})])
    assert.throws(() => createCapacityK6ProbeContract(f.profile, f.prepaid, bad), /claim-proof/);
  let getterCalls = 0; const getter = { ...proof };
  Object.defineProperty(getter, 'ackProof', { enumerable: true, get() { getterCalls++; return proof.ackProof; } });
  assert.throws(() => createCapacityK6ProbeContract(f.profile, f.prepaid, getter), /claim-proof/); assert.equal(getterCalls, 0);
  for (const bad of [{ ...f.prepaid }, new Proxy(f.prepaid, {})])
    assert.throws(() => createCapacityK6ProbeContract(f.profile, bad, proof), /genuine-prepaid-required/);
  for (const changed of [{ source: 'b'.repeat(40) }, { runId: 'other-local-run' }]) {
    const profile = createCapacityK6Profile({ source: f.profile.source, runId: f.profile.runId, fastFixture: true, ...changed }, hash);
    assert.throws(() => createCapacityK6ProbeContract(profile, f.prepaid, proof), /active-funding-required/);
  }
  assert.deepEqual([sha(f.definition.ledgerPath), sha(f.definition.claimPath)], before);
});

test('serialization validates only data; copies, JSON and proxies cannot become transport capabilities', t => {
  const f = fixture(t), value = createCapacityK6ProbeContract(f.profile, f.prepaid, f.claim());
  const copy = JSON.parse(JSON.stringify(value)), checked = validateCapacityK6ProbeContract(copy);
  assert.deepEqual(checked, value); assert.equal(Object.isFrozen(checked), true); assert.equal(isCapacityK6ProbeContract(checked), false);
  assert.equal(validateCapacityK6ProbeContract(value, f.prepaid), value);
  for (const fake of [copy, checked, { ...value }, new Proxy(value, {})]) {
    assert.equal(isCapacityK6ProbeContract(fake), false);
    assert.throws(() => validateCapacityK6ProbeContract(fake, f.prepaid), /owner-binding-required/);
  }
  for (const mutate of [v => v.project = 'shoutout-dev-46c81', v => v.appId = '1:256947301604:web:' + 'f'.repeat(24),
    v => v.uids[0] = 'foreign-user', v => v.fixtureIds.pop(), v => v.identityManifest.mock = false,
    v => v.localOnly = false, v => v.source = 'b'.repeat(40), v => v.extra = true]) {
    const changed = structuredClone(value); mutate(changed);
    assert.throws(() => validateCapacityK6ProbeContract(reseal(changed)), /descriptor-changed/);
  }
});

test('frozen profile, proof and identity snapshots cannot mutate or inherit later caller changes', t => {
  const f = fixture(t), value = createCapacityK6ProbeContract(f.profile, f.prepaid, f.claim()), digest = value.digest;
  for (const mutate of [() => value.profile.sessions[0].slotCount++, () => value.claimProof.ackProof = 'f'.repeat(64),
    () => value.identityManifest.bounds.getFeedPage.reads = 0, () => value.uids.push('x'), () => value.fixtureIds[0] = 'x'])
    assert.throws(mutate, TypeError);
  f.profile.fixture.project = 'shoutout-dev-46c81'; f.profile.sessions[0].slotCount++;
  assert.equal(validateCapacityK6ProbeContract(value, f.prepaid).digest, digest);
  assert.equal(value.profile.fixture.project, 'shoutout-capacity-local');
});

test('funded-but-unclaimed and reopened cleanup-only owners cannot create or reactivate a protocol contract', t => {
  const f = fixture(t), ledger = read(f.definition.ledgerPath);
  const unclaimedProof = { definitionDigest: f.definition.digest, reservationProof: ledger.reservationProof, ackProof: ledger.ackProof };
  assert.throws(() => createCapacityK6ProbeContract(f.profile, f.prepaid, unclaimedProof), /active-funding-required/);
  const proof = f.claim(), value = createCapacityK6ProbeContract(f.profile, f.prepaid, proof);
  f.prepaid.close();
  assert.throws(() => validateCapacityK6ProbeContract(value, f.prepaid), /active-funding-required/);
  const reopened = f.reopen();
  assert.throws(() => createCapacityK6ProbeContract(f.profile, reopened, proof), /active-funding-required/);
  assert.throws(() => validateCapacityK6ProbeContract(value, reopened), /owner-binding-required/);
  assert.equal(reopened.summary().chargedCostMicros, f.definition.chargedCostMicros);
});

test('durable forged ACK or allocation data fails once before a genuine capability is published', t => {
  const f = fixture(t), proof = f.claim(), saved = read(f.definition.ledgerPath);
  write(f.definition.ledgerPath, { ...saved, ackProof: 'f'.repeat(64) });
  assert.throws(() => createCapacityK6ProbeContract(f.profile, f.prepaid, proof), /ack-witness/);
  const reservation = { ...saved.reservation, allocationDigest: 'f'.repeat(64) };
  write(f.definition.ledgerPath, { ...saved, reservation, reservationProof: hash(reservation) });
  assert.throws(() => createCapacityK6ProbeContract(f.profile, f.prepaid, proof), /funding-witness/);
  write(f.definition.ledgerPath, saved);
  assert.equal(isCapacityK6ProbeContract(createCapacityK6ProbeContract(f.profile, f.prepaid, proof)), true);
});

test('repeated Node validation is RAM-only and fresh owner STOP still rejects later transport', t => {
  const f = fixture(t), value = createCapacityK6ProbeContract(f.profile, f.prepaid, f.claim());
  const original = fs.readFileSync; let reads = 0;
  fs.readFileSync = (...args) => { reads++; return original(...args); }; syncBuiltinESMExports();
  try { for (let index = 0; index < 50; index++) assert.equal(validateCapacityK6ProbeContract(value, f.prepaid), value); }
  finally { fs.readFileSync = original; syncBuiltinESMExports(); }
  assert.equal(reads, 0);
  f.prepaid.stop('test-stop');
  assert.throws(() => validateCapacityK6ProbeContract(value, f.prepaid), /active-funding-required/);
  assert.equal(f.prepaid.summary().chargedCostMicros, f.definition.chargedCostMicros);
});
