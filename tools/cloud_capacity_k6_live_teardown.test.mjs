import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, openCapacityK6LivePrepaid,
  createCapacityK6LiveCleanupAuthorization, createCapacityK6LiveBootstrapAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { createCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';
import { createCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { capacityMetricTypes, capacityMetricRequest } from './cloud_capacity_supervision.mjs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';
import { capacityRestValue } from './cloud_capacity_installation.mjs';
import { inventoryCapacityCleanupData } from './cloud_capacity_cleanup_data.mjs';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';
import { runnerDigest as hash, readCapacityCheckpoint as read, writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';
import { createCapacityK6LiveCleanupEscrow, runCapacityK6LiveTeardown } from './cloud_capacity_k6_live_teardown.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', account = 'billingAccounts/ABCDEF-123456-ABCDEF',
  base = `projects/${p}/databases/(default)`, root = base + '/documents';
async function setup(t, handler, { inventory = null, bootstrap = false } = {}) {
  const f = createCapacityPreparedFixture({ deferCampaign: true }), source = f.definition.source,
    ci = { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', workflowName: 'Flutter checks',
      url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345', jobs: [{ conclusion: 'success',
        steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] },
    profile = createCapacityK6Profile({ source, runId: f.definition.runId }, hash),
    definition = createCapacityK6LiveDefinition(profile, f.definition, { projectId: p, projectNumber: n, ci,
      pricingDigest: '1'.repeat(64), inventoryDigest: inventory ? hash(inventory) : '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) }),
    mock = await createCapacityK6LiveOwnedMock(handler), handles = [], ports = [], escrows = [],
    managementFile = resolve(f.directory, 'live-management.json'), proof = { commit: source, dirty: '', ci };
  function owner(reopen = false) {
    const prepaid = (reopen ? openCapacityK6LivePrepaid : initializeCapacityK6LivePrepaid)(definition); handles.push(prepaid);
    const cap = bootstrap && !reopen ? createCapacityK6LiveBootstrapAuthorization(definition, prepaid, prepaid.claim()) :
      createCapacityK6LiveCleanupAuthorization(definition, prepaid),
      port = createCapacityK6LiveManagement(cap, prepaid, proof, managementFile, { billingAccountHash: hash(account),
        operatorEmail: 'operator@example.invalid', mock, accessToken: async () => 'private-token-must-not-be-in-proof-journal' });
    ports.push(port); return { prepaid, cap, port };
  }
  const state = owner();
  if (inventory) write(resolve(f.directory, 'inventory.json'), inventory);
  const escrow = current => { const e = createCapacityK6LiveCleanupEscrow(current.cap, current.prepaid, current.port); escrows.push(e); return e; };
  t.after(async () => { for (const e of escrows) await e.close(); for (const port of ports) await port.close();
    for (const h of handles) h.close(); await mock.close(); await f.dispose(); });
  return { ...f, ...state, definition, mock, managementFile, owner, escrow,
    escrowFile: resolve(f.directory, 'cleanup-escrow.json') };
}
const projectRequest = id => ({ id, api: 'project', method: 'GET', path: '/v3/projects/' + n });

test('proof-only escrow reuses the actual management ticket and never doubles financial cleanup charges', async t => {
  const f = await setup(t, () => ({ status: 200, data: { projectId: p, name: 'projects/' + n, state: 'ACTIVE' } })), e = f.escrow(f);
  const proof = hash('owned-proof');
  assert.equal((await e.request(proof, () => f.port.request(projectRequest('cleanup/test')))).status, 200);
  assert.equal(f.prepaid.summary().issuedCleanupTickets, 1); assert.equal(f.port.summary().cleanupRequests, 1);
  assert.equal(e.summary().requests, 1); assert.equal(e.summary().financialReservationsByEscrow, 0);
  assert.equal(e.inspect(proof).state, 'done'); e.finish(); assert.equal(e.remaining(), 0);
  assert.throws(() => e.request(hash('other'), () => f.port.request(projectRequest('cleanup/no'))), /proof-or-budget/);
  const serialized = fs.readFileSync(f.escrowFile, 'utf8'); assert(!serialized.includes('private-token'));
  assert(!serialized.includes('Authorization')); assert(!serialized.includes('projectId'));
});

test('fake ports, wrong canonical directory, duplicate owner and fake callbacks fail without manufacturing paid requests', async t => {
  const f = await setup(t, () => ({ status: 200, data: {} })), e = f.escrow(f);
  assert.throws(() => createCapacityK6LiveCleanupEscrow(f.cap, f.prepaid, { ...f.port }), /genuine-owner/);
  assert.throws(() => createCapacityK6LiveCleanupEscrow(f.cap, f.prepaid, f.port, f.escrowFile + '.other'), /canonical-journal/);
  assert.throws(() => f.escrow(f), /runner-owner-active/);
  await assert.rejects(e.request(hash('no-socket'), async () => ({ status: 200, data: {} })), /single-financed-request/);
  assert.equal(e.summary().uncertain, 1); assert.equal(f.prepaid.summary().issuedCleanupTickets, 0);
  assert.throws(() => e.finish(), /reconcile-required/);
  e.reconcile(hash('no-socket'), hash('fresh-no-side-effects-inventory')); e.finish();
});

test('unknown deletion restarts through the original session, proves fresh absence, and never sends DELETE twice', async t => {
  let absent = false;
  const f = await setup(t, r => {
    if (r.method === 'DELETE') { absent = true; return { disconnect: true }; }
    return { status: 200, data: { projectId: p, name: 'projects/' + n, state: absent ? 'DELETE_REQUESTED' : 'ACTIVE' } };
  });
  let current = f, e = f.escrow(current), session = createCapacityTeardownSession(createCapacityK6LiveScope(current.cap, current.prepaid),
    current.port, e, resolve(f.directory, 'unknown-session.json'), { wait: async () => {} });
  const options = { verify: data => assert.equal(data.projectId, p),
    gone: reply => reply.status === 200 && reply.data.state === 'DELETE_REQUESTED', polls: 1 };
  await assert.rejects(session.erase('project', 'project', '/v3/projects/' + n, options));
  assert.equal(e.summary().uncertain, 1); assert.equal(current.prepaid.summary().issuedCleanupTickets, 2);
  await e.close(); await current.port.close(); current.prepaid.close();
  current = f.owner(true); e = f.escrow(current);
  session = createCapacityTeardownSession(createCapacityK6LiveScope(current.cap, current.prepaid), current.port, e,
    resolve(f.directory, 'unknown-session.json'), { wait: async () => {} });
  assert.equal((await session.erase('project', 'project', '/v3/projects/' + n, options)).originalResponseUnknown, true);
  assert.equal(e.summary().uncertain, 0); assert.equal(current.prepaid.summary().issuedCleanupTickets, 3);
  assert.equal(current.port.history().filter(row => row.method === 'DELETE').length, 1);
  assert.equal(current.prepaid.summary().chargedCostMicros, 259785743); e.finish();
});

test('journal uncertainty before/after rename closes the writer and never calls or repeats an unfunded callback', async t => {
  for (const after of [false, true]) await t.test(String(after), async t => {
    const f = await setup(t, () => ({ status: 200, data: {} })), e = f.escrow(f), original = fs.renameSync,
      error = Error('synthetic-cleanup-proof-write-unknown'); let writes = 0;
    fs.renameSync = (from, to) => { if (resolve(to) === f.escrowFile && ++writes === 1) {
      if (after) original(from, to); throw error;
    } return original(from, to); }; syncBuiltinESMExports();
    const restore = () => { fs.renameSync = original; syncBuiltinESMExports(); }; t.after(restore);
    assert.throws(() => e.request(hash('unknown-intent'), () => f.port.request(projectRequest('must-not-send'))), x => x === error);
    const count = writes; assert.throws(() => e.finish(), /reconcile-required/); assert.equal(writes, count); restore();
    assert.equal(f.mock.summary().requests, 0); assert.equal(f.prepaid.summary().issuedCleanupTickets, 0);
    assert.throws(() => e.request(hash('another'), () => {}), /proof-or-budget/);
  });
});

test('proof-result write loss after the management receipt keeps the one charged attempt and survives reopen', async t => {
  const f = await setup(t, () => ({ status: 200, data: { observed: true } })), e = f.escrow(f), original = fs.renameSync;
  let writes = 0;
  fs.renameSync = (from, to) => { if (resolve(to) === f.escrowFile && ++writes === 2) throw Error('synthetic-result-unknown'); return original(from, to); };
  syncBuiltinESMExports(); const restore = () => { fs.renameSync = original; syncBuiltinESMExports(); }; t.after(restore);
  await assert.rejects(e.request(hash('receipt-gap'), () => f.port.request(projectRequest('cleanup/gap'))), /result-unknown/); restore();
  assert.equal(f.prepaid.summary().issuedCleanupTickets, 1); assert.equal(f.port.summary().cleanupRequests, 1); await e.close();
  const reopened = f.escrow(f); assert.equal(reopened.inspect(hash('receipt-gap')).state, 'uncertain');
  reopened.reconcile(hash('receipt-gap'), hash('fresh-inventory')); reopened.finish();
  assert.equal(f.prepaid.summary().issuedCleanupTickets, 1); assert.equal(f.prepaid.summary().chargedCostMicros, 259785743);
});

test('the650-proof boundary survives reopen without resetting or reallocating any financial slot', async t => {
  const f = await setup(t, () => ({ status: 200, data: {} })), initial = f.escrow(f); await initial.close();
  const state = read(f.escrowFile);
  // Synthetic already-completed proof history avoids650 real local HTTP calls;
  // the actual financial ledger is never edited or credited by this fixture.
  state.results = Array.from({ length: 649 }, (_, index) => ({ proof: hash('old-proof-' + index), state: 'done', resultHash: hash(index) }));
  state.next = 649; write(f.escrowFile, state);
  const e = f.escrow(f); assert.equal(e.remaining(), 1);
  await e.request(hash('last-proof'), () => f.port.request(projectRequest('cleanup/last')));
  assert.equal(e.remaining(), 0); assert.equal(f.prepaid.summary().issuedCleanupTickets, 1);
  assert.throws(() => e.request(hash('651'), () => f.port.request(projectRequest('cleanup/overflow'))), /proof-or-budget/);
  assert.equal(f.mock.summary().requests, 1); assert.equal(f.prepaid.summary().chargedCostMicros, 259785743); e.finish();
  await e.close(); assert.equal(f.escrow(f).summary().terminal, true);
});

test('corrupt proof histories are rejected under the owner lock before a callback or cleanup ticket', async t => {
  const f = await setup(t, () => ({ status: 200, data: {} })), initial = f.escrow(f); await initial.close();
  const original = read(f.escrowFile);
  for (const mutate of [s => s.next = 1, s => s.definitionDigest = 'f'.repeat(64),
    s => { s.next = 1; s.results = [{ proof: 'not-a-proof', state: 'done', resultHash: hash('result') }]; },
    s => { s.next = 2; s.results = [0, 1].map(() => ({ proof: hash('duplicate'), state: 'done', resultHash: hash('result') })); }]) {
    const changed = structuredClone(original); mutate(changed); write(f.escrowFile, changed);
    assert.throws(() => f.escrow(f), /journal-binding/);
  }
  assert.equal(f.mock.summary().requests, 0); assert.equal(f.prepaid.summary().issuedCleanupTickets, 0);
});

test('escrow close drains an existing request and blocks concurrent or reentrant requests before another wire', async t => {
  let entered, finish;
  const waiting = new Promise(ok => { entered = ok; }), released = new Promise(ok => { finish = ok; });
  const f = await setup(t, async () => { entered(); await released; return { status: 200, data: {} }; }), e = f.escrow(f);
  const work = e.request(hash('pending'), () => f.port.request(projectRequest('cleanup/pending'))); await waiting;
  assert.throws(() => e.request(hash('parallel'), () => f.port.request(projectRequest('cleanup/parallel'))), /proof-or-budget/);
  assert.throws(() => e.reconcile(hash('pending'), hash('too-soon')), /reconcile-required/);
  const closing = e.close(); finish(); await work; await closing;
  assert.equal(e.inspect(hash('pending')).state, 'done'); assert.equal(f.mock.summary().requests, 1);
  assert.throws(() => e.request(hash('closed'), () => {}), /proof-or-budget/);
});

function emptyResourcesHandler({ foreignDatabase = false, foreignAccount = false } = {}) {
  let state = 'ACTIVE', billing = true;
  return r => {
    const u = new URL(r.target), path = u.pathname;
    if (u.hostname === 'cloudresourcemanager.googleapis.com') {
      if (r.method === 'DELETE') state = 'DELETE_REQUESTED';
      return { status: 200, data: { projectId: p, name: 'projects/' + n, state } };
    }
    if (u.hostname === 'cloudbilling.googleapis.com') { if (r.method === 'PUT') billing = false;
      return { status: 200, data: { billingAccountName: billing ? account : '', billingEnabled: billing } }; }
    if (u.hostname === 'firestore.googleapis.com' && path.endsWith('/databases')) return { status: 200, data: { databases:
      foreignDatabase ? [{ name: base, uid: 'not-original' }] : [] } };
    if (u.hostname === 'identitytoolkit.googleapis.com') return { status: 200, data: { users: foreignAccount ? [{ localId: 'foreign-user' }] : [] } };
    if (u.hostname === 'cloudfunctions.googleapis.com') return { status: 200, data: { functions: [] } };
    if (u.hostname === 'firebase.googleapis.com') return { status: 200, data: { apps: [] } };
    if (u.hostname === 'cloudbuild.googleapis.com') return { status: 200, data: { builds: [] } };
    if (u.hostname === 'storage.googleapis.com') return { status: 200, data: { items: [] } };
    if (u.hostname === 'artifactregistry.googleapis.com') return { status: 200, data: { repositories: [] } };
    if (['secretmanager.googleapis.com', 'iam.googleapis.com'].includes(u.hostname)) return { status: 404, data: {} };
    throw Error('unexpected-owned-mock-request');
  };
}

const deletedInventory = () => ({ checkedAt: Date.now(), response: { status: 200, data: {
  projectId: p, name: 'projects/' + n, state: 'DELETE_REQUESTED', createTime: '2026-12-01T10:00:00Z',
  updateTime: '2026-12-02T10:00:00Z', deleteTime: '2026-12-02T10:00:00Z',
} }, metadataReads: 1, mutations: 0 });
const noMutationOptions = (f, cap = f.cap) => ({ directory: f.directory, installation: { source: cap.source, private: {} },
  management: f.port, billingAccountName: account });

test('never-restored bootstrap closes only its zero-mutation run through two funded GETs without inventing current data/Auth absence', async t => {
  const inventory = deletedInventory(); let forbidden = 2;
  const f = await setup(t, r => {
    assert.equal(r.method, 'GET');
    if (r.target.includes('cloudresourcemanager')) return forbidden-- > 0 ? { status: 403, data: {} } :
      { status: 200, data: { ...inventory.response.data } };
    assert(r.target.endsWith('/billingInfo')); return { status: 200, data: { billingEnabled: false } };
  }, { inventory, bootstrap: true });
  await f.port.request(projectRequest('old/bootstrap'));
  const cap = createCapacityK6LiveCleanupAuthorization(f.definition, f.prepaid); f.port.setPhase('cleanup', cap);
  await f.port.request(projectRequest('old/cleanup'));
  const before = f.prepaid.summary(), originalOutcome = { failure: 'capacity-live100-setup-http-403' };
  write(resolve(f.directory, 'outcome.json'), originalOutcome);
  const result = await runCapacityK6LiveTeardown(cap, f.prepaid, noMutationOptions(f, cap));
  assert.equal(result.complete, true); assert.equal(result.noMutationBootstrap, true); assert.equal(result.ownedRunCreatedZero, true);
  assert.equal(result.currentDatabaseAbsenceVerified, false); assert.equal(result.currentAuthAbsenceVerified, false);
  assert.equal(result.physicalProjectDeletionComplete, false); assert.equal(Object.hasOwn(result, 'dataGoneProof'), false);
  assert.equal(Object.hasOwn(result, 'databaseAbsent'), false); assert.equal(result.finance.status, 'cleaned');
  assert.equal(result.finance.chargedCostMicros, before.chargedCostMicros);
  assert.equal(result.finance.fundedAt, before.fundedAt); assert.equal(result.finance.issuedWorkTickets, 1);
  assert.equal(result.finance.issuedCleanupTickets, before.issuedCleanupTickets + 2);
  assert.deepEqual(read(resolve(f.directory, 'outcome.json')), originalOutcome);
  assert.equal(f.mock.summary().requests, 4); assert.equal(f.mock.summary().physicalProviderRequests, 0);
  assert.deepEqual(f.port.history().slice(-2).map(row => row.api), ['project', 'billing']);
  assert.equal(read(resolve(f.directory, 'teardown-no-mutation-bootstrap.json')).definitionDigest, f.definition.digest);
});

test('zero-mutation recovery accepts missing optional fresh timestamps but rejects changed deletion or observed incarnation metadata', async t => {
  for (const change of [data => { delete data.updateTime; delete data.createTime; },
    data => data.deleteTime = '2026-12-03T10:00:00Z', data => data.createTime = '2026-12-03T10:00:00Z',
    data => data.updateTime = '2026-12-03T10:00:00Z', data => data.state = 'ACTIVE', data => data.projectId = 'foreign'])
    await t.test(String(change), async t => {
      const inventory = deletedInventory(), fresh = { ...inventory.response.data }; change(fresh);
      const f = await setup(t, r => r.target.includes('cloudresourcemanager') ? { status: 200, data: fresh } :
        { status: 200, data: { billingEnabled: false } }, { inventory });
      const accepted = fresh.state === 'DELETE_REQUESTED' && fresh.projectId === p && fresh.deleteTime === inventory.response.data.deleteTime &&
        [undefined, inventory.response.data.createTime].includes(fresh.createTime) && [undefined, inventory.response.data.updateTime].includes(fresh.updateTime);
      if (accepted) assert.equal((await runCapacityK6LiveTeardown(f.cap, f.prepaid, noMutationOptions(f))).complete, true);
      else { await assert.rejects(runCapacityK6LiveTeardown(f.cap, f.prepaid, noMutationOptions(f)), /no-mutation-project-changed/);
        assert.equal(f.prepaid.summary().status, 'stopped'); assert.equal(f.mock.summary().requests, 1); }
    });
});

test('bootstrap cleanup rejects changed inventory, uncertain mutations and unpaired funded work before a fresh wire', async t => {
  for (const fault of ['inventory', 'uncertain-mutation', 'identity', 'bootstrap-gap']) await t.test(fault, async t => {
    const inventory = deletedInventory(), empty = emptyResourcesHandler(), f = await setup(t,
      r => fault === 'uncertain-mutation' && r.method === 'POST' ? { disconnect: true } : empty(r),
      { inventory, bootstrap: fault !== 'inventory' });
    if (fault === 'inventory') { const changed = structuredClone(inventory); changed.response.data.deleteTime = '2026-12-03T10:00:00Z';
      write(resolve(f.directory, 'inventory.json'), changed); }
    else {
      if (fault === 'uncertain-mutation') await assert.rejects(f.port.request({ id: 'old/restore', api: 'project', method: 'POST', path: '/v3/projects/' + n + ':undelete', body: {} }));
      else { const ticket = f.prepaid.take({ phase: fault === 'identity' ? 'identity' : 'bootstrap', endpoint: fault === 'identity' ? 'auth.sign' : 'operator.install', account: null });
        f.prepaid.settle(ticket, 'uncertain'); }
    }
    const cap = f.cap.stage === 'cleanup' ? f.cap : createCapacityK6LiveCleanupAuthorization(f.definition, f.prepaid);
    if (f.cap !== cap) f.port.setPhase('cleanup', cap);
    const before = f.mock.summary().requests;
    await assert.rejects(runCapacityK6LiveTeardown(cap, f.prepaid, noMutationOptions(f, cap)), /no-mutation-original-inventory|no-mutation-history-required/);
    assert.equal(f.mock.summary().requests, before); assert.equal(f.prepaid.summary().status, 'stopped');
  });
});

test('restored originally-deleted project with active billing and a failure before database creation takes the normal owned cleanup path', async t => {
  for (const { foreignDatabase, serviceStatus } of [{ foreignDatabase: false, serviceStatus: 200 },
    { foreignDatabase: false, serviceStatus: 403 }, { foreignDatabase: true, serviceStatus: 403 }])
    await t.test('foreignDatabase=' + foreignDatabase + '/serviceStatus=' + serviceStatus, async t => {
    const inventory = deletedInventory(), empty = emptyResourcesHandler({ foreignDatabase });
    let projectState = 'DELETE_REQUESTED', billingEnabled = false;
    const f = await setup(t, r => {
      const url = new URL(r.target);
      if (url.hostname === 'cloudresourcemanager.googleapis.com') {
        if (r.method === 'POST' && url.pathname.endsWith(':undelete')) { projectState = 'ACTIVE'; return { status: 200, data: {} }; }
        if (r.method === 'DELETE') projectState = 'DELETE_REQUESTED';
        return { status: 200, data: { projectId: p, name: 'projects/' + n, state: projectState } };
      }
      if (url.hostname === 'cloudbilling.googleapis.com') {
        if (r.method === 'PUT') billingEnabled = Boolean(r.body.billingAccountName);
        return { status: 200, data: { projectId: p, billingEnabled, billingAccountName: billingEnabled ? account : '' } };
      }
      if (url.hostname === 'serviceusage.googleapis.com') return { status: serviceStatus, data: {} };
      if (url.hostname === 'monitoring.googleapis.com') return { status: 200, data: { timeSeries: [] } };
      return empty(r);
    }, { inventory, bootstrap: true });
    await f.port.request(projectRequest('bootstrap/project'));
    await f.port.request({ id: 'bootstrap/restore', api: 'project', method: 'POST', path: '/v3/projects/' + n + ':undelete', body: {} });
    await f.port.request({ id: 'bootstrap/billing', api: 'billing', method: 'PUT', path: '/v1/projects/' + p + '/billingInfo', body: { billingAccountName: account } });
    assert.equal((await f.port.request({ id: 'bootstrap/services', api: 'services', method: 'POST', path: '/v1/projects/' + n + '/services:batchEnable', body: { serviceIds: ['firestore.googleapis.com'] } })).status, serviceStatus);
    // The real bootstrap starts funded Monitoring after enabling services and
    // before acquiring a database UID. Its paid reads also belong to history.
    if (serviceStatus === 200) await f.port.request({ id: 'bootstrap/monitoring', api: 'monitoring', method: 'GET',
      path: capacityMetricRequest(capacityMetricTypes[0], Date.now() - 300000, Date.now()) });
    const cap = createCapacityK6LiveCleanupAuthorization(f.definition, f.prepaid); f.port.setPhase('cleanup', cap);
    const before = f.prepaid.summary(), options = { ...noMutationOptions(f, cap), installation: {
      source: cap.source, preparedAt: Date.now() - 1000, private: {} } };
    assert.equal(projectState, 'ACTIVE'); assert.equal(billingEnabled, true);
    if (foreignDatabase) {
      await assert.rejects(runCapacityK6LiveTeardown(cap, f.prepaid, options, { wait: async () => {} }), /unknown-present-database/);
      assert.equal(billingEnabled, true); assert.equal(projectState, 'ACTIVE');
      assert(f.port.history().filter(row => row.phase === 'cleanup').every(row => row.method === 'GET'));
    } else {
      const result = await runCapacityK6LiveTeardown(cap, f.prepaid, options, { wait: async () => {} });
      assert.equal(result.complete, true); assert.equal(Object.hasOwn(result, 'noMutationBootstrap'), false);
      assert.equal(result.data.partialBootstrap, true); assert.equal(result.data.databaseAbsent, true);
      assert.equal(result.data.identitiesAbsent, true); assert.equal(result.resources.billingDisabledVerified, true);
      assert.equal(result.resources.projectState, 'DELETE_REQUESTED'); assert.equal(billingEnabled, false);
      assert.equal(result.finance.status, 'cleaned'); assert.equal(result.finance.chargedCostMicros, before.chargedCostMicros);
      assert.equal(result.finance.fundedAt, before.fundedAt);
      const cleanupMutations = f.port.history().filter(row => row.phase === 'cleanup' && row.method !== 'GET');
      assert.deepEqual(cleanupMutations.map(({ api, method, path }) => ({ api, method, path })), [
        { api: 'billing', method: 'PUT', path: '/v1/projects/' + p + '/billingInfo' },
        { api: 'project', method: 'DELETE', path: '/v3/projects/' + n },
      ]);
      assert.equal(read(resolve(f.directory, 'teardown.json')).complete, true);
    }
    assert.equal(fs.existsSync(resolve(f.directory, 'teardown-no-mutation-bootstrap.json')), false);
    assert.equal(f.mock.summary().physicalProviderRequests, 0);
  });
});

test('zero-mutation cleanup never disables billing or finishes its financial cleanup while billing is enabled or unproven', async t => {
  for (const data of [{ billingEnabled: true, billingAccountName: account }, {}, { billingEnabled: false, billingAccountName: account }])
    await t.test(JSON.stringify(data), async t => {
      const inventory = deletedInventory(), f = await setup(t, r => ({ status: 200, data:
        r.target.includes('cloudresourcemanager') ? { ...inventory.response.data } : data }), { inventory });
      await assert.rejects(runCapacityK6LiveTeardown(f.cap, f.prepaid, noMutationOptions(f)), /no-mutation-billing-enabled/);
      assert.equal(f.mock.summary().requests, 2); assert(f.port.history().every(row => row.method === 'GET'));
      assert.equal(f.prepaid.summary().status, 'stopped');
      assert.equal(read(f.escrowFile).terminal, false);
    });
});

test('zero-mutation cleanup restarts an unknown GET with a fresh observation and retains its charged uncertainty', async t => {
  const inventory = deletedInventory(); let disconnect = true;
  const f = await setup(t, r => {
    if (r.target.includes('cloudresourcemanager')) {
      if (disconnect) { disconnect = false; return { disconnect: true }; }
      return { status: 200, data: { ...inventory.response.data } };
    }
    return { status: 200, data: { billingEnabled: false, billingAccountName: '' } };
  }, { inventory });
  await assert.rejects(runCapacityK6LiveTeardown(f.cap, f.prepaid, noMutationOptions(f)));
  const originalFinance = f.prepaid.summary();
  assert.equal(originalFinance.issuedCleanupTickets, 1); assert.equal(originalFinance.unresolvedCleanupTickets, 1);
  await f.port.close(); f.prepaid.close();
  const current = f.owner(true), result = await runCapacityK6LiveTeardown(current.cap, current.prepaid, {
    ...noMutationOptions(f, current.cap), management: current.port });
  assert.equal(result.complete, true); assert.equal(result.cleanupProofs.uncertain, 0);
  assert.equal(result.finance.unresolvedCleanupTickets, 1); assert.equal(result.finance.issuedCleanupTickets, 3);
  assert.equal(result.finance.chargedCostMicros, originalFinance.chargedCostMicros);
  assert.equal(result.finance.fundedAt, originalFinance.fundedAt);
  assert.equal(current.port.history()[0].state, 'uncertain');
  assert.equal(read(resolve(f.directory, 'teardown-transport.json')).requests[0].state, 'resolved');
  assert(f.mock.summary().requests === 3 && current.port.history().every(row => row.method === 'GET'));
});

test('partial bootstrap proves actual database/Auth absence and reuses the original resource teardown before shutdown', async t => {
  const f = await setup(t, emptyResourcesHandler()), result = await runCapacityK6LiveTeardown(f.cap, f.prepaid, {
    directory: f.directory, installation: { source: f.cap.source, preparedAt: Date.now() - 1000, private: {} },
    management: f.port, billingAccountName: account }, { wait: async () => {} });
  assert.equal(result.complete, true); assert.equal(result.data.partialBootstrap, true); assert.equal(result.data.databaseAbsent, true);
  assert.equal(result.resources.projectState, 'DELETE_REQUESTED'); assert.equal(result.resources.physicalProjectDeletionComplete, false);
  assert.equal(result.cleanupOwnsExtraFinancialReservations, false); assert.equal(result.cleanupProofs.financialReservationsByEscrow, 0);
  assert.equal(result.finance.status, 'cleaned'); assert.equal(f.prepaid.summary().issuedCleanupTickets, f.mock.summary().requests);
  assert(f.prepaid.summary().issuedCleanupTickets < 650); assert.equal(read(resolve(f.directory, 'teardown.json')).complete, true);
  assert.equal(f.mock.summary().physicalProviderRequests, 0);
});

test('partial bootstrap never adopts an unknown present database or foreign Auth user just because journals are missing', async t => {
  for (const fault of [{ foreignDatabase: true }, { foreignAccount: true }]) await t.test(Object.keys(fault)[0], async t => {
    const f = await setup(t, emptyResourcesHandler(fault));
    await assert.rejects(runCapacityK6LiveTeardown(f.cap, f.prepaid, { directory: f.directory,
      installation: { source: f.cap.source, preparedAt: Date.now() - 1000, private: {} }, management: f.port,
      billingAccountName: account }, { wait: async () => {} }), /unknown-present-database|foreign-account/);
    assert.equal(f.port.history().filter(row => row.method === 'DELETE' || row.method === 'PUT').length, 0);
    assert.equal(read(resolve(f.directory, 'teardown.json')).dataGoneProof, null);
  });
});

test('stored server envelope is reconstructed from immutable funding time before any cleanup transport', async t => {
  const f = await setup(t, emptyResourcesHandler()), appId = '1:256947301604:web:0123456789abcdef01234567',
    envelope = capacityK6LiveServerEnvelope({ source: f.cap.source, appId, runId: f.cap.runId, manifestDigest: f.cap.definitionDigest,
      uidPrefix: f.cap.uidPrefix, uids: f.cap.uids, openedAt: f.prepaid.summary().fundedAt });
  envelope.run.openedAt++; envelope.run.deadlineAt++;
  write(resolve(f.directory, 'server-envelope.json'), envelope);
  await assert.rejects(runCapacityK6LiveTeardown(f.cap, f.prepaid, { directory: f.directory,
    installation: { source: f.cap.source, private: { appId } }, management: f.port, billingAccountName: account }), /immutable-envelope/);
  assert.equal(f.mock.summary().requests, 0);
});

test('synthetic guaranteed-minimum200-source hierarchy documents why full metadata audit needs more than40 requests', async t => {
  const f = await setup(t, emptyResourcesHandler()), appId = '1:256947301604:web:0123456789abcdef01234567',
    envelope = capacityK6LiveServerEnvelope({ source: f.cap.source, appId, runId: f.cap.runId, manifestDigest: f.cap.definitionDigest,
      uidPrefix: f.cap.uidPrefix, uids: f.cap.uids, openedAt: f.prepaid.summary().fundedAt }),
    scope = createCapacityK6LiveScope(f.cap, f.prepaid, { appId, serverEnvelopeDigest: envelope.run.digest }),
    db = { name: base, uid: 'original-uid', createTime: '2026-12-01T10:00:00Z', etag: 'etag',
      locationId: 'europe-west3', databaseEdition: 'STANDARD', type: 'FIRESTORE_NATIVE' },
    docs = [], paths = [], document = (path, fields = {}) => ({ name: root + '/' + path,
      fields: capacityRestValue(fields).mapValue.fields, createTime: '2026-12-01T10:01:00Z' });
  for (const uid of scope.uids) {
    for (const path of ['users/' + uid, 'publicProfiles/' + uid]) docs.push(document(path, {
      capacityManifest: scope.digest, capacitySource: scope.source, syntheticFixture: true }));
    for (const version of ['old', 'new']) docs.push(document('users/' + uid + '/legal/' + version));
  }
  for (let index = 0; index < 200; index++) {
    const id = createHash('sha256').update('synthetic-source-' + index).digest('hex'), uid = scope.uids[index % 100]; paths.push('shouts/' + id);
    docs.push(document('shouts/' + id, { authorId: uid }), document('contentLifecycleThreads/' + id),
      document('contentLifecycleArchive/' + id, { sourcePath: 'shouts/' + id, subjectUserIds: [uid] }),
      document('serverOperations/' + id), document('feedIndexGenerations/feed-v3/publicStates/' + id, { authorId: uid }));
    for (const generation of ['feed-v1', 'feed-v2', 'feed-v3']) {
      docs.push(document('feedIndexGenerations/' + generation + '/nodes/node-' + index));
      if (index) docs.push(document('feedIndexGenerations/' + generation + '/retiredRoots/root-' + index));
    }
  }
  docs.push(document('capacityControl/current', { ...envelope.control, mode: 'paused', revision: 1 }),
    document('capacityWorkload/current', { source: scope.source, published: 200, comments: 0, reports: 0 }),
    document('capacityRuns/' + scope.runId, envelope.run));
  docs.sort((a, b) => a.name < b.name ? -1 : 1); let requests = 0, queries = 0;
  const result = await inventoryCapacityCleanupData(scope, { digest: scope.digest, users: [...scope.uids], paths }, db,
    async (_label, _method, path, body) => {
      requests++;
      if (path === '/v1/' + base) return { status: 200, data: db };
      if (path.endsWith(':listCollectionIds')) return { status: 200, data: { collectionIds: [...new Set(docs.map(row => row.name.slice(root.length + 1).split('/')[0]))] } };
      const q = body.structuredQuery; queries++; assert.equal(q.limit, 50); assert(q.from[0].allDescendants);
      const after = q.startAt?.values[0].referenceValue;
      return { status: 200, data: docs.filter(row => !after || row.name > after).slice(0, 50).map(document => ({ document })) };
    });
  assert.equal(docs.length, 2600); assert.equal(result.documents, 2600); assert.equal(queries, 53); assert.equal(requests, 55);
  // Full readiness adds project/database-list/function-list: >=58 calls even
  // before additional index nodes, rate limits, identities, initial controls or
  // index inspection. This is a conservative synthetic count, not live billing.
  assert(requests + 3 > 40); assert(requests + 3 < 400);
});
