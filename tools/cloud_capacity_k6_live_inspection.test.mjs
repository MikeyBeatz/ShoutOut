import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { setupCapacityK6LiveTest } from './cloud_capacity_k6_live_test_helpers.mjs';
import { createCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';
import { createCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { capacityMetricRequest, capacityMetricTypes } from './cloud_capacity_supervision.mjs';
import { createCapacityK6LiveInspectionPort } from './cloud_capacity_k6_live_setup.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', root = `projects/${p}/databases/(default)/documents`;
const query = () => ({ structuredQuery: { select: { fields: [{ fieldPath: '__name__' }, { fieldPath: 'source' }] },
  from: [{ allDescendants: true }], orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: 50 } });
const read = id => ({ id, api: 'firestore', method: 'POST', path: '/v1/' + root + ':runQuery', body: query() });
async function setup(t, handler = () => ({ status: 200, data: [] })) {
  const f = await setupCapacityK6LiveTest(t, { source: 'a'.repeat(40) }), source = f.cap.source,
    ci = { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', workflowName: 'Flutter checks',
      url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345', jobs: [{ conclusion: 'success',
        steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] },
    mock = await createCapacityK6LiveOwnedMock(handler), management = createCapacityK6LiveManagement(f.cap, f.prepaid,
      { dirty: '', commit: source, ci }, resolve(f.fixture.directory, 'inspection-management.json'), {
        billingAccountHash: hash('billingAccounts/ABCDEF-123456-ABCDEF'), operatorEmail: 'operator@example.invalid', mock,
        accessToken: async () => 'private-test-token' });
  t.after(async () => { await management.close(); await mock.close(); });
  return { ...f, mock, management, port: createCapacityK6LiveInspectionPort(f.cap, f.prepaid, management) };
}

test('bounded inspection consumes only remaining original40preparation slots then exact bootstrap fallback, once per socket', async t => {
  const f = await setup(t), charged = f.prepaid.summary().chargedCostMicros;
  f.management.setPhase('preparation', f.cap);
  for (let i = 0; i < 2; i++) await f.management.request({ id: 'existing-storage/' + i, api: 'project', method: 'GET', path: '/v3/projects/' + n });
  for (let i = 0; i < 41; i++) { const request = read('seeded-metadata/' + i); assert.equal((await f.port.request(request)).status, 200); }
  const summary = f.prepaid.summary(), history = f.management.history();
  assert.equal(summary.phaseCounts.preparation.issued, 40); assert.equal(summary.phaseCounts.bootstrap.issued, 3);
  assert.equal(summary.issuedWorkTickets, 43); assert.equal(f.mock.summary().requests, 43); assert.equal(f.port.summary().requests, 43);
  assert(history.slice(0, 40).every(row => row.phase === 'preparation' && row.endpoint === 'operator.inspect'));
  assert(history.slice(40).every(row => row.phase === 'bootstrap' && row.endpoint === 'operator.install'));
  assert.equal(summary.phaseCounts['unused-reserve'].issued, 0); assert.equal(summary.phaseCounts.seededReadiness.issued, 0);
  assert.equal(summary.chargedCostMicros, charged); assert.equal(summary.fundedFeedTickets, 5000); assert.equal(summary.fundedTickets, 6883);
});

test('inspection allows only the exact existing metadata paths and no mutation, Explain, wide query or private content', async t => {
  const f = await setup(t);
  for (const request of [{ id: 'no/write', api: 'firestore', method: 'POST', path: '/v1/' + root + ':commit', body: { writes: [] } },
    { id: 'no/patch', api: 'firestore', method: 'PATCH', path: '/v1/' + root + '/capacityControl/current', body: {} },
    { id: 'no/foreign', api: 'project', method: 'GET', path: '/v3/projects/123' },
    { id: 'no/body', api: 'project', method: 'GET', path: '/v3/projects/' + n, body: {} },
    { ...read('no/explain'), body: { ...query(), explainOptions: { analyze: true } } },
    { ...read('no/51'), body: { structuredQuery: { ...query().structuredQuery, limit: 51 } } },
    { ...read('no/text'), body: { structuredQuery: { ...query().structuredQuery, select: { fields: [{ fieldPath: 'text' }] } } } },
    { ...read('no/unbounded'), body: { structuredQuery: { ...query().structuredQuery, limit: undefined } } },
    { id: 'no/list51', api: 'firestore', method: 'POST', path: '/v1/' + root + ':listCollectionIds', body: { pageSize: 51 } },
    { ...read('no/cursor'), body: { structuredQuery: { ...query().structuredQuery, startAt: { values: [{ referenceValue:
      'projects/foreign/databases/(default)/documents/x/y' }], before: false } } } }])
    await assert.rejects(f.port.request(request), /inspection/);
  assert.equal(f.mock.summary().requests, 0); assert.equal(f.prepaid.summary().issuedWorkTickets, 0);
  for (const request of [
    { id: 'yes/project', api: 'project', path: '/v3/projects/' + n },
    { id: 'yes/databases', api: 'firestore', path: `/v1/projects/${p}/databases` },
    { id: 'yes/database', api: 'firestore', path: `/v1/projects/${p}/databases/(default)` },
    { id: 'yes/functions', api: 'functions', path: `/v2/projects/${p}/locations/-/functions?pageSize=50` },
    { id: 'yes/collections', api: 'firestore', method: 'POST', path: '/v1/' + root + ':listCollectionIds', body: { pageSize: 50 } },
    { ...read('yes/cursor'), body: { structuredQuery: { ...query().structuredQuery, startAt: { values: [{ referenceValue:
      root + '/users/' + f.cap.uids[0] }], before: false } } } }]) assert.equal((await f.port.request(request)).status, 200);
  assert.equal(f.mock.summary().requests, 6); assert.equal(f.prepaid.summary().phaseCounts.preparation.issued, 6);
});

test('genuine original owner is mandatory and STOP or a failed send never becomes fallback/retry', async t => {
  const f = await setup(t, () => ({ status: 500, data: {} }));
  assert.throws(() => createCapacityK6LiveInspectionPort({ ...f.cap }, f.prepaid, f.management), /genuine-authorization/);
  assert.throws(() => createCapacityK6LiveInspectionPort(f.cap, { ...f.prepaid }, f.management), /genuine-authorization/);
  assert.throws(() => createCapacityK6LiveInspectionPort(f.cap, f.prepaid, { ...f.management }), /genuine-owner/);
  await assert.rejects(f.port.request(read('failed-once')), /uncertain/);
  await assert.rejects(f.port.request(read('must-not-fallback')), /active-owner/);
  assert.equal(f.mock.summary().requests, 1); assert.equal(f.prepaid.summary().phaseCounts.preparation.issued, 1);
  assert.equal(f.prepaid.summary().phaseCounts.bootstrap.issued, 0);
});

test('inspection serializes its own phase selection while the independently routed metrics socket remains financed', async t => {
  let release, entered; const pending = new Promise(ok => { release = ok; }), began = new Promise(ok => { entered = ok; });
  const f = await setup(t, async r => { if (new URL(r.target).pathname.endsWith(':runQuery')) { entered(); await pending; }
    return { status: 200, data: [] }; });
  const work = f.port.request(read('pending-read')); await began;
  await assert.rejects(f.port.request(read('parallel-read')), /inspection-serial/);
  try { await f.management.request({ id: 'parallel-monitor', api: 'monitoring', method: 'GET',
    path: capacityMetricRequest(capacityMetricTypes[0], Date.now() - 60000, Date.now()) }); } finally { release(); }
  await work;
  assert.equal(f.mock.summary().requests, 2); assert.equal(f.prepaid.summary().phaseCounts.preparation.issued, 1);
  assert.equal(f.prepaid.summary().phaseCounts['monitoring-shared'].issued, 1);
  assert.equal(f.management.history().find(row => row.id === 'parallel-monitor').phase, 'monitoring-shared');
});

test('caller mutation after dispatch cannot widen the already validated metadata body during token await', async t => {
  let actual;
  const f = await setup(t, r => { actual = r.body; return { status: 200, data: [] }; }), request = read('immutable-request');
  const pending = f.port.request(request); request.body.structuredQuery.limit = 51;
  request.body.structuredQuery.select.fields[0].fieldPath = 'text'; request.body.explainOptions = { analyze: true };
  await pending;
  assert.equal(actual.structuredQuery.limit, 50); assert.equal(actual.structuredQuery.select.fields[0].fieldPath, '__name__');
  assert.equal(actual.explainOptions, undefined); assert.equal(f.prepaid.summary().phaseCounts.preparation.issued, 1);
});
