import test from 'node:test';
import assert from 'node:assert/strict';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, createCapacityK6LiveBootstrapAuthorization,
  createCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { capacityManagementBinding, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { planCapacityCloudInstallation, executeCapacityCloudInstallation, capacityRestValue } from './cloud_capacity_installation.mjs';
import { capacityCurrentIndexProfile } from './cloud_capacity_indexes.mjs';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';
import { capacityK6LiveTimeGate, capacityK6LiveIndexProposal, capacityK6LiveAdmissionWrites } from './cloud_capacity_k6_live_setup.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', source = 'a'.repeat(40), appId = `1:${n}:web:` + 'b'.repeat(22);
const proof = () => ({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full',
  workflowName: 'Flutter checks', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345', jobs: [{ conclusion: 'success',
    steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
async function funded(t) {
  const f = createCapacityPreparedFixture({ deferCampaign: true }), release = proof(), profile = createCapacityK6Profile({ source, runId: f.definition.runId, fastFixture: false }, hash);
  const definition = createCapacityK6LiveDefinition(profile, f.definition, { projectId: p, projectNumber: n, ci: release.ci,
    pricingDigest: '1'.repeat(64), inventoryDigest: '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) });
  const prepaid = initializeCapacityK6LivePrepaid(definition), bootstrap = createCapacityK6LiveBootstrapAuthorization(definition, prepaid, prepaid.claim());
  const envelope = capacityK6LiveServerEnvelope({ source, appId, runId: definition.runId, manifestDigest: definition.digest,
    uidPrefix: bootstrap.uidPrefix, uids: bootstrap.uids, openedAt: prepaid.summary().fundedAt });
  const cap = createCapacityK6LiveAuthorization(definition, prepaid, bootstrap.claimProof, { appId, serverEnvelopeDigest: envelope.run.digest });
  t.after(async () => { prepaid.close(); await f.dispose(); }); return { cap, prepaid, envelope };
}

test('time admission retains original30min funding boundary, rejects equal/insufficient remainder and STOP', () => {
  const fundedAt = 1800000000000, state = { fundedAt, deadlineAt: fundedAt + 1800000, status: 'claimed', cleanupOnly: false, closed: false };
  const prepaid = { summary: () => ({ ...state }) };
  const value = capacityK6LiveTimeGate(prepaid, 1140000, fundedAt + 600000);
  assert.equal(value.remainingMs, 1200000); assert.equal(value.fundedAt, fundedAt);
  for (const now of [fundedAt - 1, fundedAt + 660000, fundedAt + 1800000])
    assert.throws(() => capacityK6LiveTimeGate(prepaid, 1140000, now), /original-window/);
  for (const change of [{ cleanupOnly: true }, { closed: true }, { status: 'stopped' }, { deadlineAt: state.deadlineAt + 1 }])
    assert.throws(() => capacityK6LiveTimeGate({ summary: () => ({ ...state, ...change }) }, 0, fundedAt), /original-window/);
});

test('fresh index supplement retains17/26 baseline, adds exactly6/26 and verifies inherited no-TTL metadata', () => {
  const base = planCapacityCloudInstallation(capacityManagementBinding(proof())), profile = capacityCurrentIndexProfile(base);
  const extra = profile.indexes.fieldOverrides.filter(row => !base.indexes.fieldOverrides.some(old => old.collectionGroup === row.collectionGroup && old.fieldPath === row.fieldPath));
  const before = extra.map(row => ({ name: `projects/${p}/databases/(default)/collectionGroups/${row.collectionGroup}/fields/${row.fieldPath}`,
    indexConfig: { usesAncestorConfig: true, indexes: [] } }));
  const database = { name: `projects/${p}/databases/(default)`, uid: 'new-owned-db', databaseEdition: 'STANDARD',
    locationId: 'europe-west3', createTime: '2026-12-04T00:00:00Z' };
  const proposal = capacityK6LiveIndexProposal(base, database, before);
  assert.equal(base.indexes.indexes.length, 17); assert.equal(base.indexes.fieldOverrides.length, 26);
  assert.equal(proposal.creates.length, 6); assert.equal(proposal.patches.length, 26); assert.equal(proposal.ttlChanges, false);
  assert.equal(proposal.newCompositeCount, 23); assert.equal(proposal.newFieldOverrideCount, 52);
  for (const mutate of [rows => { rows.pop(); }, rows => { rows[0].ttlConfig = { state: 'ACTIVE' }; },
    rows => { rows[0].indexConfig.usesAncestorConfig = false; }, rows => { rows[0].indexConfig.indexes = [{ state: 'CREATING' }]; }]) {
    const rows = structuredClone(before); mutate(rows); assert.throws(() => capacityK6LiveIndexProposal(base, database, rows));
  }
  assert.throws(() => capacityK6LiveIndexProposal(base, { ...database, locationId: 'europe-west1' }, before));
});

test('admission creates one immutable LIVE-definition run and CAS-links originalcontrol, never adopts another active run', async t => {
  const f = await funded(t), control = { name: `projects/${p}/databases/(default)/documents/capacityControl/current`,
    fields: capacityRestValue({ v: 1, source, mode: 'active', revision: 1 }).mapValue.fields, updateTime: '2026-12-04T00:00:00Z' };
  const result = capacityK6LiveAdmissionWrites(f.cap, f.prepaid, control);
  assert.equal(result.envelope.run.manifestDigest, f.prepaid.definition.digest);
  assert.equal(result.envelope.run.digest, f.cap.serverEnvelopeDigest);
  assert.deepEqual(result.writes[0].currentDocument, { exists: false }); assert.equal(result.writes[1].currentDocument.updateTime, control.updateTime);
  assert.equal(result.writes[1].update.fields.revision.integerValue, '2');
  for (const revision of ['', '-1', '1.5', String(Number.MAX_SAFE_INTEGER)]) {
    const bad = structuredClone(control); bad.fields.revision.integerValue = revision;
    assert.throws(() => capacityK6LiveAdmissionWrites(f.cap, f.prepaid, bad), /admission-control/);
  }
  const active = structuredClone(control); active.fields.protocol = { stringValue: 'live100-v1' };
  assert.throws(() => capacityK6LiveAdmissionWrites(f.cap, f.prepaid, active), /admission-control/);
});

test('awaited services-ready oversight hook blocks paid database phases when priming rejects', async () => {
  const binding = capacityManagementBinding(proof()), plan = planCapacityCloudInstallation(binding), calls = [];
  let release, enter; const gate = new Promise(ok => { release = ok; }), entered = new Promise(ok => { enter = ok; });
  const failure = Error('owned-oversight-prime-failed');
  const work = executeCapacityCloudInstallation(plan, binding, { request: async request => {
    calls.push(request);
    if (request.api === 'project') return { status: 200, data: { projectId: p, name: 'projects/' + n, state: 'ACTIVE' } };
    if (request.api === 'services') return { status: 200, data: { name: 'operations/owned-services', done: true } };
    throw Error('must-not-create-database');
  } }, { save: () => {}, load: () => null, operatorEmail: 'operator@example.invalid', afterPhase: async phase => {
    if (phase === 'services') { enter(); await gate; throw failure; }
  } });
  const rejected = assert.rejects(work, error => error === failure);
  await entered; assert.equal(calls.length, 2); release(); await rejected;
  assert(calls.every(request => request.api !== 'firestore'));
});
