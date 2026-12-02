import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createCapacityManifest, CapacityBank } from './cloud_capacity_core.mjs';
import { liveCapacityBounds, createCapacityLiveAuthorization, validateCapacityLiveAuthorization, prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';
import { capacityManagementBinding, capacityManagementRequest, addCapacityIamBinding, createCapacityManagementPort, capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { runnerDigest as hash, readCapacityCheckpoint, writeCapacityCheckpoint } from './cloud_capacity_runner.mjs';

const source = 'a'.repeat(40), p = 'shoutout-capacity-20261201', n = '256947301604';
const proof = () => ({ dirty: '', commit: source, ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
  jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } });
const manifest = () => createCapacityManifest({ source, sessions: 100, projectNumber: n, appId: `1:${n}:web:` + 'b'.repeat(22), mock: false,
  bounds: liveCapacityBounds(), ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });
const evidence = { pricingDigest: 'a'.repeat(64), inventoryDigest: 'b'.repeat(64), boundsEvidenceDigest: 'c'.repeat(64) };

test('only metadata-only provider Explain may inspect202 records and its250 read reservation precedes transport', () => {
  const binding = capacityManagementBinding(proof()), path = `/v1/projects/${p}/databases/(default)/documents:runQuery`;
  const body = { structuredQuery: { from: [{ collectionId: 'cells' }], limit: 202, select: { fields: [{ fieldPath: '__name__' }] } }, explainOptions: { analyze: true } };
  assert(capacityManagementRequest(binding, 'firestore', 'POST', path, body).endsWith(':runQuery'));
  assert.equal(liveCapacityBounds()['operator.inspect'].reads, 250); assert.equal(liveCapacityBounds()['operator.cleanup'].reads, 50);
  for (const bad of [{ ...body, explainOptions: undefined }, { ...body, structuredQuery: { ...body.structuredQuery, select: undefined } },
    { ...body, structuredQuery: { ...body.structuredQuery, limit: 203 } }]) assert.throws(() => capacityManagementRequest(binding, 'firestore', 'POST', path, bad), /query-limit/);
});

test('live authorization binds exact source/app/number/full CI/financial envelope; prepared manifest stays inert', () => {
  const m = manifest(), a = createCapacityLiveAuthorization(m, evidence);
  assert.equal(validateCapacityLiveAuthorization(a, m).stage, 100); assert.equal(m.executionAllowed, false);
  assert.throws(() => createCapacityLiveAuthorization({ ...m, mock: true }, evidence));
  assert.throws(() => validateCapacityLiveAuthorization({ ...a, budgetCzkGross: 2000 }, m));
  assert.throws(() => createCapacityLiveAuthorization(m, { ...evidence, inventoryDigest: null }));
  const q = proof(); q.ci.jobs[0].steps.pop(); assert.throws(() => capacityManagementBinding(q));
  assert.throws(() => capacityManagementBinding({ ...proof(), dirty: 'M source' }));
});

test('management boundary denies foreign projects, extra endpoints, providers, accounts, TTL and synthetic-identity escape', () => {
  const binding = capacityManagementBinding(proof());
  const checkPath = (api, path, body, method = 'POST') => capacityManagementRequest(binding, api, method, path, body);
  assert.equal(checkPath('project', '/v3/projects/' + n, undefined, 'GET'), `https://cloudresourcemanager.googleapis.com/v3/projects/${n}`);
  for (const foreign of ['shoutout-dev-46c81', 'shoutout-production-a1b34', 'some-other-project']) assert.throws(() => checkPath('firestore', `/v1/projects/${foreign}/databases`, {}));
  assert.throws(() => checkPath('services', `/v1/projects/${n}/services:batchEnable`, { serviceIds: ['maps-backend.googleapis.com'] }));
  assert.throws(() => checkPath('iam', `/v1/projects/${p}/serviceAccounts`, { accountId: 'owner' }));
  assert.throws(() => checkPath('iam', `/v1/projects/${p}/serviceAccounts/capacity-runtime@shoutout-dev-46c81.iam.gserviceaccount.com`, undefined, 'GET'));
  assert.throws(() => checkPath('iam', `/v1/projects/${p}/serviceAccounts`, undefined, 'DELETE'));
  assert.throws(() => checkPath('secrets', `/v1/projects/${p}/secrets?secretId=OTHER_KEY`, {}));
  assert.throws(() => checkPath('functions', `/v2/projects/${p}/locations/europe-west3/functions/cleanupOperationReceipts`, {}));
  assert.throws(() => checkPath('firestore', `/v1/projects/${p}/databases/(default)/collectionGroups/foo/fields/bar?updateMask=ttlConfig`, {}, 'PATCH'));
  assert.throws(() => checkPath('auth', `/v1/projects/${p}/accounts:batchCreate`, { users: [{ localId: 'it_business' }] }));
  assert(checkPath('auth', `/v1/projects/${p}/accounts:batchCreate`, { users: [{ localId: 'cap_0123456789ab_0', email: 'cap_0123456789ab_0@example.invalid', emailVerified: true }] }));
});

test('management persists the single100-user import intent, even on a lost response; cleanup cannot delete another cohort', async t => {
  const file = resolve(testCapacityFolder(t), 'management.json'), binding = capacityManagementBinding(proof()); let calls = 0;
  const port = createCapacityManagementPort(binding, file, { accessToken: async () => 'private-oauth-token',
    network: async () => { calls++; throw Error('lost-import'); } });
  t.after(() => port.close());
  const users = Array.from({ length: 100 }, (_, i) => { const localId = 'cap_0123456789ab_' + i;
    return { localId, email: localId + '@example.invalid', emailVerified: true }; });
  const req = { api: 'auth', method: 'POST', path: `/v1/projects/${p}/accounts:batchCreate`, body: { users } };
  await assert.rejects(port.request({ ...req, id: 'auth/initial' }), /lost-import/);
  await assert.rejects(port.request({ ...req, id: 'auth/replay' }), /single-cohort/);
  await assert.rejects(port.request({ id: 'auth/delete-foreign', api: 'auth', method: 'POST', path: `/v1/projects/${p}/accounts:batchDelete`,
    body: { localIds: ['cap_ffffffffffff_0'] } }), /outside-owned-cohort/);
  assert.equal(calls, 1);
  assert(!readFileSync(file, 'utf8').includes('private-oauth-token'));
});

test('IAM helper grants only approved identity and role at matching resource scope', () => {
  const old = { etag: 'etag', bindings: [{ role: 'roles/owner', members: ['user:owner@example.invalid'] }] };
  const member = `serviceAccount:capacity-runtime@${p}.iam.gserviceaccount.com`;
  const next = addCapacityIamBinding(old, 'roles/datastore.user', member, 'project');
  assert.equal(old.bindings.length, 1); assert.equal(next.bindings.length, 2);
  for (const role of ['roles/editor', 'roles/owner', 'roles/iam.serviceAccountTokenCreator']) assert.throws(() => addCapacityIamBinding(old, role, member, 'project'));
  assert.throws(() => addCapacityIamBinding(old, 'roles/secretmanager.secretAccessor', member, 'signer'));
});

test('management reserves before sending; lost response requires inventory; journal contains hashes not credentials', async t => {
  const file = resolve(testCapacityFolder(t), 'management.json'), binding = capacityManagementBinding(proof()); let calls = 0;
  const port = createCapacityManagementPort(binding, file, { accessToken: async () => 'private-oauth-token',
    network: async (_url, options) => {
      calls++; assert.equal(options.headers.Authorization, 'Bearer private-oauth-token');
      const state = JSON.parse(readFileSync(file, 'utf8')); assert.equal(state.requests.length, calls);
      if (calls === 1) throw Error('lost response');
      return { status: 200, data: { projectId: p, name: 'projects/' + n }, bytes: 42, headers: {} };
    } });
  t.after(() => port.close());
  const request = { id: 'inspect/0', api: 'project', path: '/v3/projects/' + n };
  await assert.rejects(port.request(request), /lost response/);
  await assert.rejects(port.request(request), /inventory-before-retry/); assert.equal(calls, 1);
  await port.request({ ...request, id: 'inspect/1' }); assert.equal(calls, 2);
  const journal = readFileSync(file, 'utf8'); assert(!journal.includes('private-oauth-token')); assert(!journal.includes('Authorization'));
});

test('off source refuses real management mutations before credentials or transport', async t => {
  const file = resolve(testCapacityFolder(t), 'management.json'), binding = capacityManagementBinding(proof()); let credentials = 0;
  const port = createCapacityManagementPort(binding, file, { releasePhase: 'off', accessToken: async () => { credentials++; throw Error('must-not-load-credentials'); } });
  t.after(() => port.close());
  await assert.rejects(port.request({ id: 'install/no-live-write', api: 'services', method: 'POST', path: `/v1/projects/${n}/services:batchEnable`,
    body: { serviceIds: ['firestore.googleapis.com'] } }), /release-off/);
  assert.equal(credentials, 0); assert.equal(port.summary().requests, 0);
});

test('preallocated cleanup can finish after STOP; no refunds, duplicate sends or unproven replay', async t => {
  const folder = testCapacityFolder(t), m = manifest(), bank = new CapacityBank(m, resolve(folder, 'bank.json'));
  const cleanupFile = resolve(folder, 'cleanup.json');
  let escrow = prepareCapacityCleanupEscrow(m, bank, cleanupFile);
  t.after(() => { escrow.close(); bank.close(); });
  assert.equal(bank.state.totals.attempts, 650); bank.stop('manual-stop');
  await escrow.request(hash('delete-owned-page'), async () => ({ deleted: 50 }));
  assert.equal(bank.state.operations['cleanup/0'].status, 'done');
  const originalHash = bank.state.operations['cleanup/0'].resultHash;
  const partial = readCapacityCheckpoint(cleanupFile);
  partial.results[0].state = 'uncertain'; partial.results[0].resultHash = null;
  writeCapacityCheckpoint(cleanupFile, partial); escrow.close();
  escrow = prepareCapacityCleanupEscrow(m, bank, cleanupFile);
  escrow.reconcile(hash('delete-owned-page'), hash('fresh positive inventory after escrow checkpoint crash'));
  assert.equal(escrow.inspect(hash('delete-owned-page')).resultHash, originalHash);
  assert.equal(bank.state.operations['cleanup/0'].resultHash, originalHash);
  await assert.rejects(escrow.request(hash('ambiguous'), async () => { throw Error('lost'); }));
  await assert.rejects(escrow.request(hash('ambiguous'), async () => ({})), /reconcile/);
  await escrow.request(hash('inventory-owned-page'), async () => ({ absent: true }));
  assert.throws(() => escrow.finish(), /reconcile/);
  escrow.reconcile(hash('ambiguous'), hash('inventory proves exact absence')); escrow.finish();
  await assert.rejects(escrow.request(hash('after-finish'), async () => { throw Error('must-not-send'); }), /reconcile/);
  assert.equal(escrow.remaining(), 0);
  assert.equal(bank.state.totals.attempts, 650); assert(Object.values(bank.state.operations).every(row => row.status === 'done'));
  assert.throws(() => bank.reserve({ id: 'new', endpoint: 'getFeedPage', fingerprint: hash('new') }), /not-active/);
});
