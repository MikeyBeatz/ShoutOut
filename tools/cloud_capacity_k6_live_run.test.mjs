import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, rmdirSync, symlinkSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capacityK6LiveOriginalPath, capacityK6LivePrivateConfig, parseCapacityK6LiveCommand,
  capacityK6LiveBinaryPath, capacityK6LiveCloseComponents, capacityK6LiveExecutionProof,
  capacityK6LivePriorPath, capacityK6LivePrefundingRequest, validateCapacityK6LivePrefunding,
  inspectCapacityK6LivePrefunding, validateCapacityK6LivePlannedInventory, runCapacityK6LivePreflightChecks,
  runCapacityK6Live, loadCapacityK6LiveCatalogs } from './cloud_capacity_k6_live_run.mjs';
import { verifyCapacityK6LiveViewerProof } from './cloud_capacity_k6_live_run.mjs';
import { capacityRestValue } from './cloud_capacity_installation.mjs';
import { testCapacityCatalogs } from './cloud_capacity_test_helpers.mjs';
import { capacityPriceProof } from './cloud_capacity_pricing.mjs';
import { capacityBuildPriceProof } from './cloud_capacity_build_cost.mjs';
import { readCapacityCheckpoint, writeCapacityCheckpoint, runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { capacityRequiredChecks, capacityManagementBinding } from './cloud_capacity_management.mjs';
import { createCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), build = resolve(root, 'build');
function release(source) {
  return { commit: source, dirty: '', ci: { headSha: source, status: 'completed', conclusion: 'success',
    workflowName: 'Flutter checks', jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } };
}
test('later cleanup executor retains original funding/source/CI and can never resume workload', () => {
  const original = release('a'.repeat(40)), later = release('b'.repeat(40)), url = 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123';
  const definition = { source: original.commit, digest: 'c'.repeat(64), evidence: { ci: { headSha: original.commit, url },
    ciEvidenceDigest: hash({ ...original.ci, mode: 'full', url }) } };
  const before = JSON.stringify({ definition, original, later });
  const same = capacityK6LiveExecutionProof(definition, original, original);
  assert.equal(same.execution.changedCleanupExecutor, false); assert.equal(same.policyProof, original);
  for (const options of [{}, { compatible: true }, { cleanupOnly: true }, { cleanupOnly: false, compatible: true }])
    assert.throws(() => capacityK6LiveExecutionProof(definition, original, later, options), /exact-approved-source/);
  const cleanup = capacityK6LiveExecutionProof(definition, original, later, { cleanupOnly: true, compatible: true });
  assert.equal(cleanup.execution.source, later.commit); assert.equal(cleanup.execution.fundingSource, original.commit);
  assert.equal(cleanup.execution.changedCleanupExecutor, true); assert.equal(cleanup.execution.noNewWorkAuthorized, true);
  assert.equal(cleanup.policyProof, original); assert.equal(cleanup.execution.fundingCIUrl, url);
  assert.equal(JSON.stringify({ definition, original, later }), before);
});
test('cleanup executor still requires both exact successful CI proofs and original normalized CI evidence digest', () => {
  const original = release('a'.repeat(40)), later = release('b'.repeat(40)), url = 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123';
  const definition = { source: original.commit, digest: 'c'.repeat(64), evidence: { ci: { headSha: original.commit, url },
    ciEvidenceDigest: hash({ ...original.ci, mode: 'full', url }) } }, options = { cleanupOnly: true, compatible: true };
  for (const mutate of [proof => { proof.dirty = 'M source'; }, proof => { proof.ci.headSha = 'c'.repeat(40); },
    proof => { proof.ci.conclusion = 'failure'; }, proof => { proof.ci.jobs = []; }]) {
    const changed = structuredClone(later); mutate(changed);
    assert.throws(() => capacityK6LiveExecutionProof(definition, original, changed, options), /exact-full-ci-required/);
  }
  const altered = structuredClone(original); altered.ci.extra = 'not the original bound proof';
  assert.throws(() => capacityK6LiveExecutionProof(definition, altered, later, options), /original-release-proof/);
  assert.throws(() => capacityK6LiveExecutionProof({ ...definition, source: later.commit }, original, later, options), /original-release-proof/);
});
function fixture(t) {
  mkdirSync(build, { recursive: true }); const workspace = mkdtempSync(resolve(build, 'live-original-path-'));
  const child = relative(build, workspace); assert(child && child !== '..' && !child.startsWith('..' + sep));
  const approved = resolve(workspace, 'build/reviews/cloud-capacity-preparation/build/capacity-live-93388a1');
  mkdirSync(approved, { recursive: true });
  t.after(() => { assert(resolve(workspace).startsWith(build + sep)); rmSync(workspace, { recursive: true, force: true }); });
  return { workspace, approved };
}
test('only the exact canonical first-run directory is eligible for the approved settlement CLI', t => {
  const f = fixture(t), prior = resolve(f.workspace, 'build/live100-cloud-01'); mkdirSync(prior, { recursive: true });
  assert.equal(capacityK6LivePriorPath(prior, { workspaceRoot: f.workspace }), prior);
  for (const candidate of [f.workspace, f.approved, resolve(f.workspace, 'build/live100-cloud-02'), 'https://example.invalid/prior', '//server/share'])
    assert.throws(() => capacityK6LivePriorPath(candidate, { workspaceRoot: f.workspace }), /prior-path/);
  const other = resolve(f.workspace, 'other-prior'); mkdirSync(other); rmdirSync(prior);
  symlinkSync(other, prior, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => capacityK6LivePriorPath(prior, { workspaceRoot: f.workspace }), /prior-path/);
});

const projectId = 'shoutout-capacity-20261201', projectNumber = '256947301604', billingAccount = 'billingAccounts/AAAAAA-BBBBBB-CCCCCC';
const deletedProject = () => ({ name: 'projects/' + projectNumber, projectId, state: 'DELETE_REQUESTED',
  deleteTime: '2026-12-02T19:29:34.807930Z', createTime: '2026-12-01T10:00:00Z', updateTime: '2026-12-02T19:29:34.807930Z' });
test('planned inventory raw logical proof rejects even an otherwise harmless resealed metadata or freshness change before ACK', () => {
  const inventory = { checkedAt: 12345, response: { status: 200, data: deletedProject() }, metadataReads: 2, mutations: 0 },
    definition = { evidence: { inventoryDigest: hash(inventory) } };
  assert.equal(validateCapacityK6LivePlannedInventory(definition, inventory), inventory);
  for (const change of [i => { i.checkedAt++; }, i => { i.response.data.displayName = 'changed'; }, i => { i.metadataReads = 1; }]) {
    const changed = structuredClone(inventory); change(changed);
    assert.throws(() => validateCapacityK6LivePlannedInventory(definition, changed), /plan-inventory-changed/);
  }
});
test('preflight issues each100 account exactly once with at most4 outstanding and drains its failing group without retry', async () => {
  const seen = []; let active = 0, maximum = 0;
  await runCapacityK6LivePreflightChecks(async account => {
    seen.push(account); active++; maximum = Math.max(maximum, active);
    await new Promise(resolve => setImmediate(resolve)); active--;
  });
  assert.deepEqual(seen, Array.from({ length: 100 }, (_, i) => i)); assert.equal(active, 0); assert.equal(maximum, 4);
  seen.length = 0;
  const failure = Error('owned-check-failed');
  await assert.rejects(runCapacityK6LivePreflightChecks(async account => {
    seen.push(account); active++; await new Promise(resolve => setImmediate(resolve)); active--;
    if (account === 5) throw failure;
  }), error => error === failure);
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 5, 6, 7]); assert.equal(active, 0);
});
test('pre-ACK inventory physically uses the same quota-independent project/billing headers and cannot call another service', async t => {
  const binding = capacityManagementBinding(release('a'.repeat(40))), priorProject = deletedProject(), seen = [];
  const mock = await createCapacityK6LiveOwnedMock(input => {
    assert.equal(input.method, 'GET'); assert.equal(input.body, undefined);
    assert(Object.keys(input.headers).every(key => key.toLowerCase() !== 'x-goog-user-project'));
    assert.equal(input.headers.Authorization, 'Bearer owned-metadata-token'); seen.push(input.target);
    return { status: 200, data: input.target.includes('cloudresourcemanager') ? priorProject :
      { projectId, billingEnabled: false, billingAccountName: '' } };
  }); t.after(() => mock.close());
  const result = await inspectCapacityK6LivePrefunding(binding, billingAccount, 'owned-metadata-token', { priorProject, ownedMock: mock });
  assert.equal(result.metadataReads, 2); assert.equal(result.mutations, 0); assert.equal(result.ownedMock, true);
  assert.equal(result.response.status, 200); assert.equal(result.billingResponse.status, 200);
  assert.deepEqual(seen, ['https://cloudresourcemanager.googleapis.com/v3/projects/' + projectNumber,
    'https://cloudbilling.googleapis.com/v1/projects/' + projectId + '/billingInfo']);
  assert(!JSON.stringify(result).includes('owned-metadata-token')); assert.equal(mock.summary().physicalProviderRequests, 0);
  for (const kind of ['functions', 'restore', 'firestore']) assert.throws(() =>
    capacityK6LivePrefundingRequest(binding, kind, 'owned-metadata-token', hash(billingAccount)), /prefunding-request/);
  assert.throws(() => capacityK6LivePrefundingRequest(binding, 'project', 'bad\ntoken', hash(billingAccount)), /prefunding-request/);
  await assert.rejects(inspectCapacityK6LivePrefunding(binding, billingAccount, 'owned-metadata-token', { ownedMock: {} }), /owned-mock/);
  assert.equal(mock.summary().requests, 2);
});
test('continuation pre-ACK metadata rejects changed project incarnation, restored state or billing while legacy checks remain compatible', () => {
  const priorProject = deletedProject(), project = { status: 200, data: priorProject },
    billing = { status: 200, data: { projectId, billingEnabled: false, billingAccountName: '' } };
  assert.deepEqual(validateCapacityK6LivePrefunding(project, billing, billingAccount, { priorProject }),
    { projectState: 'DELETE_REQUESTED', billingEnabled: false });
  for (const mutate of [v => { v.data.state = 'ACTIVE'; }, v => { v.data.projectId = 'foreign'; },
    v => { v.data.deleteTime = '2026-12-03T19:29:34.807930Z'; }, v => { v.data.updateTime = '2026-12-03T19:29:34.807930Z'; },
    v => { v.data.createTime = '2026-12-03T19:29:34.807930Z'; }, v => { v.status = 403; }]) {
    const changed = structuredClone(project); mutate(changed);
    assert.throws(() => validateCapacityK6LivePrefunding(changed, billing, billingAccount, { priorProject }), /inventory|project-changed/);
  }
  for (const changed of [{ status: 403, data: billing.data }, { status: 200, data: { billingEnabled: true, billingAccountName: billingAccount } },
    { status: 200, data: { billingEnabled: false, billingAccountName: billingAccount } }, { status: 200, data: {} }])
    assert.throws(() => validateCapacityK6LivePrefunding(project, changed, billingAccount, { priorProject }), /billing|project-changed/);
  assert.equal(validateCapacityK6LivePrefunding({ status: 200, data: { ...priorProject, state: 'ACTIVE' } },
    { status: 200, data: { billingEnabled: true, billingAccountName: billingAccount } }, billingAccount).billingEnabled, true);
});
test('old evidence is readable only at exact approved original directory, including outside current worktreebuild', t => {
  const f = fixture(t);
  assert.equal(capacityK6LiveOriginalPath(f.approved, { workspaceRoot: f.workspace }), f.approved);
  for (const candidate of [f.workspace, resolve(f.approved, '..'), resolve(f.approved, 'child'), resolve(build, 'other'),
    'https://example.invalid/evidence', '//server/share/evidence'])
    assert.throws(() => capacityK6LiveOriginalPath(candidate, { workspaceRoot: f.workspace }), /original-path/);
});
test('approved original lexical path cannot conceal a junction to another directory', t => {
  const f = fixture(t), other = resolve(f.workspace, 'other-evidence'); mkdirSync(other);
  rmdirSync(f.approved); symlinkSync(other, f.approved, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => capacityK6LiveOriginalPath(f.approved, { workspaceRoot: f.workspace }), /original-path/);
});
test('SDK private config selects exact four fields and leaves operator callback exclusively in Node upstream', () => {
  const installation = { private: { appId: '1:256947301604:web:' + 'b'.repeat(22), debugToken: '12345678-1234-1234-1234-123456789abc',
    config: { projectId: 'shoutout-capacity-20261201', appId: '1:256947301604:web:' + 'b'.repeat(22), apiKey: 'A'.repeat(39),
      authDomain: 'example.invalid', storageBucket: 'example.invalid', messagingSenderId: '256947301604' } } };
  const config = capacityK6LivePrivateConfig(installation);
  assert.deepEqual(Object.keys(config).sort(), ['apiKey', 'appId', 'debugToken', 'projectId']);
  assert.equal(config.debugToken, installation.private.debugToken); assert.equal(config.operatorAccessToken, undefined);
  assert.equal(installation.private.config.authDomain, 'example.invalid');
  for (const mutate of [v => { v.private.config.projectId = 'shoutout-dev-46c81'; }, v => { v.private.config.appId = 'foreign'; },
    v => { v.private.config.apiKey = 'short'; }, v => { v.private.debugToken = 'invalid'; }]) {
    const changed = structuredClone(installation); mutate(changed); assert.throws(() => capacityK6LivePrivateConfig(changed), /private-config/);
  }
});
function catalogFixture(t) {
  const f = fixture(t), input = testCapacityCatalogs(), catalogs = structuredClone(input.catalogs), directory = resolve(f.approved, 'catalogs');
  catalogs['8B5D-EF7D-EB12'] = { checkedAt: new Date(input.now).toISOString(), status: 200,
    service: { name: 'services/8B5D-EF7D-EB12', serviceId: '8B5D-EF7D-EB12' }, data: { skus: ['cpu', 'ram'].map(dimension => ({
      skuId: dimension, description: `E2 ${dimension} utilization per minute in europe-west3`, serviceRegions: ['europe-west3'],
      pricingInfo: [{ pricingExpression: { usageUnit: 'min', tieredRates: [{ unitPrice: { currencyCode: 'CZK', units: '0',
        nanos: dimension === 'cpu' ? 42034054 : 9194949 } }] } }],
    })) } };
  catalogs['29E7-DA93-CA13'] = { checkedAt: new Date(input.now).toISOString(), status: 200,
    service: { name: 'services/29E7-DA93-CA13', serviceId: '29E7-DA93-CA13' }, data: { skus: [] } };
  mkdirSync(directory);
  for (const [service, value] of Object.entries(catalogs)) writeFileSync(resolve(directory, `capacity-skus-${service}-CZK.json`), JSON.stringify(value, null, 2));
  return { ...f, directory, catalogs, now: input.now };
}
test('plain public API catalog captures need no checkpoint checksum and retain identical request/build price proofs', t => {
  const f = catalogFixture(t), paths = Object.keys(f.catalogs).map(service => resolve(f.directory, `capacity-skus-${service}-CZK.json`));
  const before = paths.map(path => readFileSync(path, 'utf8'));
  // Unrelated state/config files and wrong currency names are not catalog inputs.
  writeFileSync(resolve(f.directory, 'operator-settings.json'), 'not public JSON');
  writeFileSync(resolve(f.directory, 'capacity-skus-EE2C-7FAC-5E08-USD.json'), 'not a CZK capture');
  const loaded = loadCapacityK6LiveCatalogs(f.approved);
  assert.equal(Object.keys(loaded).length, 8); assert.deepEqual(loaded, f.catalogs);
  assert.deepEqual(capacityPriceProof(loaded, f.now), capacityPriceProof(f.catalogs, f.now));
  assert.deepEqual(capacityBuildPriceProof(loaded['8B5D-EF7D-EB12'], f.now), capacityBuildPriceProof(f.catalogs['8B5D-EF7D-EB12'], f.now));
  assert.deepEqual(paths.map(path => readFileSync(path, 'utf8')), before);
  assert(before.every(text => !Object.hasOwn(JSON.parse(text), 'checksum')));
});
test('public catalog parsing rejects corrupt/mislabelled/sealed-shaped captures without weakening financial checkpoint reads', t => {
  const f = catalogFixture(t), path = resolve(f.directory, 'capacity-skus-EE2C-7FAC-5E08-CZK.json'), catalog = f.catalogs['EE2C-7FAC-5E08'];
  for (const value of ['{broken', 'null', JSON.stringify({ ...catalog, service: { serviceId: '152E-C115-5142' } }),
    JSON.stringify({ ...catalog, status: 500 }), JSON.stringify({ ...catalog, data: {} })]) {
    writeFileSync(path, value); assert.throws(() => loadCapacityK6LiveCatalogs(f.approved));
  }
  writeCapacityCheckpoint(path, catalog);
  assert.throws(() => loadCapacityK6LiveCatalogs(f.approved), /public-catalog-shape/);
  const state = resolve(f.approved, 'definition.json'); writeFileSync(state, JSON.stringify({ v: 1, kind: 'state' }));
  assert.throws(() => readCapacityCheckpoint(state), /corrupt-checkpoint/);
});
test('CLI rejects ambiguous targets, duplicate arguments and missing explicit approval before path or cloud access', () => {
  const common = ['--project', 'shoutout-capacity-20261201', '--project-number', '256947301604', '--ci-run', '12345'];
  for (const argv of [['unknown', ...common], ['run', ...common], ['plan', ...common, '--project', 'shoutout-dev-46c81'],
    ['plan', ...common, '--project', 'shoutout-capacity-20261201'], ['plan', ...common, '--other', 'x'],
    ['plan', '--project', 'shoutout-dev-46c81', '--project-number', '256947301604', '--ci-run', '12345']])
    assert.throws(() => parseCapacityK6LiveCommand(argv));
});
test('native binary and already-aborted signal are rejected before release lookup, financial claim or output creation', async t => {
  const f = fixture(t), runDirectory = resolve(f.workspace, 'must-remain-absent');
  for (const k6Path of [null, 'https://example.invalid/k6.exe', '//server/share/k6.exe', resolve(f.workspace, 'missing.exe')])
    await assert.rejects(runCapacityK6Live({ directory: runDirectory, original: f.approved, ciRun: 'invalid', k6Path }), /capacity-live100-k6-/);
  const fake = resolve(f.workspace, 'fake-k6.exe'); writeFileSync(fake, 'not-the-approved-binary');
  assert.throws(() => capacityK6LiveBinaryPath(fake), /pinned-binary/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(runCapacityK6Live({ directory: runDirectory, original: f.approved, ciRun: 'invalid', k6Path: fake, signal: controller.signal }), /already-stopped/);
  assert.equal(existsSync(runDirectory), false);
});
test('failed component closure drains remaining owners and preserves a safe failure record for subsequent cleanup', async () => {
  const calls = [];
  const failures = await capacityK6LiveCloseComponents({
    supervisor: { async close() { calls.push('supervisor'); throw Error('owned-checkpoint-uncertain'); } },
    bridge: { async close() { calls.push('bridge'); throw Error('unsafe credential details'); } },
    upstream: { close() { calls.push('upstream'); } }, management: { async close() { calls.push('management'); } },
  });
  calls.push('cleanup-can-continue');
  assert.deepEqual(calls, ['supervisor', 'bridge', 'upstream', 'management', 'cleanup-can-continue']);
  assert.deepEqual(failures, [{ component: 'supervisor', reason: 'owned-checkpoint-uncertain' }, { component: 'bridge', reason: 'capacity-live100-failed' }]);
});
test('final server proof independently accounts every100 preflight,200 seed and4448 native slots regardless response order', () => {
  const cap = { runId: 'live100-proof', definitionDigest: 'a'.repeat(64), serverEnvelopeDigest: 'b'.repeat(64),
    uids: Array.from({ length: 100 }, (_, i) => 'cap_0123456789ab_' + i),
    profile: { sessions: Array.from({ length: 100 }, (_, i) => ({ slotCount: Math.ceil((720000 - (600 + 1200 * i)) / 15000) })) } };
  const docs = cap.uids.map((uid, index) => ({ found: {
    name: `projects/shoutout-capacity-20261201/databases/(default)/documents/capacityRuns/${cap.runId}/viewers/${uid}`,
    fields: capacityRestValue({ v: 1, uid, runDigest: cap.serverEnvelopeDigest, preflight: true,
      measuredSlots: Array.from({ length: cap.profile.sessions[index].slotCount }, (_, slot) => slot), seedSlots: [0, 1] }).mapValue.fields,
  } }));
  const responses = [{ status: 200, data: docs.slice(0, 50).reverse() }, { status: 200, data: docs.slice(50).reverse() }];
  const proof = verifyCapacityK6LiveViewerProof(cap, responses);
  assert.equal(proof.verified, true); assert.equal(proof.viewers, 100); assert.equal(proof.preflightRequests, 100);
  assert.equal(proof.measuredRequests, 4448); assert.equal(proof.seedCalls, 200); assert.match(proof.proofDigest, /^[a-f0-9]{64}$/);
  assert(!JSON.stringify(proof).includes('cap_0123456789ab_'));
  for (const mutate of [rows => { rows[0].status = 500; }, rows => { rows[0].data.pop(); },
    rows => { rows[0].data[0] = rows[0].data[1]; }, rows => { rows[0].data[0].found.name += '-foreign'; },
    rows => { rows[0].data[0].found.fields.preflight.booleanValue = false; },
    rows => { rows[0].data[0].found.fields.seedSlots.arrayValue.values.pop(); },
    rows => { rows[0].data[0].found.fields.measuredSlots.arrayValue.values.pop(); },
    rows => { rows[0].data[0].found.fields.runDigest.stringValue = 'c'.repeat(64); },
    rows => { rows[0].data[0].found.fields.extra = { stringValue: 'unapproved' }; }]) {
    const changed = structuredClone(responses); mutate(changed);
    assert.throws(() => verifyCapacityK6LiveViewerProof(cap, changed), /viewer-proof/);
  }
});
