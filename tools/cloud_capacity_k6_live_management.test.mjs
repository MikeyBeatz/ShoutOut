import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import fs, { readFileSync, existsSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, createCapacityK6LiveBootstrapAuthorization,
  createCapacityK6LiveCleanupAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveOwnedMock } from './cloud_capacity_k6_live_transport.mjs';
import { createCapacityK6LiveManagement, validateCapacityK6LiveManagement,
  capacityK6LiveManagementQuotaOptions } from './cloud_capacity_k6_live_management.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', account = 'billingAccounts/ABCDEF-123456-ABCDEF';
async function setup(t, handler, accessToken = async () => 'private-operator-token') {
  const f = createCapacityPreparedFixture({ deferCampaign: true }), source = f.definition.source;
  const ci = { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', workflowName: 'Flutter checks',
    url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/12345', jobs: [{ conclusion: 'success',
      steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] };
  const profile = createCapacityK6Profile({ source, runId: f.definition.runId, fastFixture: false }, hash),
    definition = createCapacityK6LiveDefinition(profile, f.definition, { projectId: p, projectNumber: n, ci,
      pricingDigest: '1'.repeat(64), inventoryDigest: '2'.repeat(64), boundsEvidenceDigest: '3'.repeat(64) }),
    prepaid = initializeCapacityK6LivePrepaid(definition), cap = createCapacityK6LiveBootstrapAuthorization(definition, prepaid, prepaid.claim()),
    mock = await createCapacityK6LiveOwnedMock(handler), file = resolve(f.directory, 'live-management.json'),
    proof = { commit: source, dirty: '', ci }, port = createCapacityK6LiveManagement(cap, prepaid, proof, file,
      { billingAccountHash: hash(account), operatorEmail: 'operator@example.invalid', mock, accessToken });
  t.after(async () => { await port.close(); await mock.close(); prepaid.close(); await f.dispose(); });
  return { f, prepaid, definition, cap, mock, file, port, proof };
}

test('deleted-project quota exception copies headers without changing options or choosing another quota consumer', () => {
  const rm = 'https://cloudresourcemanager.googleapis.com', billing = `https://cloudbilling.googleapis.com/v1/projects/${p}/billingInfo`,
    operation = 'operations/restore-original', operations = Object.freeze(['project:' + operation]);
  const cases = [
    [rm + `/v3/projects/${n}`, 'GET', undefined],
    [rm + `/v3/projects/${n}:undelete`, 'POST', Object.freeze({})],
    [rm + '/v3/' + operation, 'GET', undefined],
    [billing, 'GET', undefined],
    [billing, 'PUT', Object.freeze({ billingAccountName: '' })],
  ];
  for (const [target, method, body] of cases) {
    const headers = Object.freeze({ Authorization: 'Bearer private-test-token', 'x-goog-user-project': p,
      'X-Goog-User-Project': p, 'content-type': 'application/json' }),
      options = Object.freeze({ method, body, headers }), before = structuredClone(options),
      changed = capacityK6LiveManagementQuotaOptions(target, options, operations);
    assert.deepEqual(options, before); assert.notEqual(changed, options); assert.notEqual(changed.headers, headers);
    assert.deepEqual(changed.headers, { Authorization: 'Bearer private-test-token', 'content-type': 'application/json' });
  }
  const unchanged = Object.freeze({ method: 'GET', headers: Object.freeze({ 'x-goog-user-project': p }) });
  for (const target of [rm + '/v3/projects/123', rm + '/v3/operations/unobserved', rm + '/v3/' + operation + '?extra=true',
    `https://firestore.googleapis.com/v1/projects/${p}/databases`,
    `https://cloudbilling.googleapis.com/v1/projects/foreign/billingInfo`])
    assert.equal(capacityK6LiveManagementQuotaOptions(target, unchanged, operations), unchanged);
  assert.equal(capacityK6LiveManagementQuotaOptions(rm + `/v3/projects/${n}`,
    { ...unchanged, method: 'DELETE' }, operations).headers, unchanged.headers);
});

test('actual funded restore and cleanup metadata sockets omit target-project quota headers, including observed restore operations', async t => {
  const seen = []; let s;
  s = await setup(t, value => {
    const counts = s.prepaid.summary().phaseCounts, phase = seen.length < 3 ? 'bootstrap' : 'cleanup',
      issued = seen.filter(row => row.phase === phase).length + 1;
    assert.equal(counts[phase].issued, issued);
    assert.equal(s.prepaid.summary().unresolvedWorkTickets, phase === 'bootstrap' ? 1 : 0);
    assert.equal(s.prepaid.summary().unresolvedCleanupTickets, phase === 'cleanup' ? 1 : 0);
    assert.equal(value.headers.Authorization, 'Bearer private-operator-token');
    assert.equal(Object.keys(value.headers).some(key => key.toLowerCase() === 'x-goog-user-project'), false);
    seen.push({ phase, target: value.target });
    return { status: 200, data: value.target.endsWith(':undelete') ? { name: 'operations/restore-original', done: false } : { done: true } };
  });
  assert.equal((await s.port.request({ id: 'quota/project', api: 'project', path: `/v3/projects/${n}` })).status, 200);
  assert.equal((await s.port.request({ id: 'quota/restore', api: 'project', method: 'POST', path: `/v3/projects/${n}:undelete`, body: {} })).status, 200);
  assert.equal((await s.port.request({ id: 'quota/restore-operation', api: 'project', path: '/v3/operations/restore-original' })).status, 200);
  const cleanup = createCapacityK6LiveCleanupAuthorization(s.definition, s.prepaid); s.port.setPhase('cleanup', cleanup);
  assert.equal((await s.port.request({ id: 'quota/cleanup-project', api: 'project', path: `/v3/projects/${n}` })).status, 200);
  assert.equal((await s.port.request({ id: 'quota/cleanup-billing', api: 'billing', path: `/v1/projects/${p}/billingInfo` })).status, 200);
  assert.equal((await s.port.request({ id: 'quota/cleanup-disable', api: 'billing', method: 'PUT', path: `/v1/projects/${p}/billingInfo`,
    body: { billingAccountName: '' } })).status, 200);
  assert.equal(seen.length, 6); assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 3);
  assert.equal(s.prepaid.summary().phaseCounts.cleanup.issued, 3); assert.equal(s.mock.summary().requests, 6);
});

test('quota exception leaves Firestore and IAM headers unchanged and never admits foreign or unobserved project calls', async t => {
  const seen = [];
  const s = await setup(t, value => { seen.push(value); assert.equal(value.headers['x-goog-user-project'], p);
    return { status: 200, data: value.target.endsWith(':getIamPolicy') ? { etag: 'etag', bindings: [] } : {} }; });
  assert.equal((await s.port.request({ id: 'quota/firestore', api: 'firestore', path: `/v1/projects/${p}/databases` })).status, 200);
  assert.equal((await s.port.request({ id: 'quota/iam', api: 'project', method: 'POST', path: `/v1/projects/${p}:getIamPolicy`, body: {} })).status, 200);
  const issued = s.prepaid.summary().phaseCounts.bootstrap.issued;
  for (const request of [{ id: 'quota/foreign', api: 'project', path: '/v3/projects/123' },
    { id: 'quota/unknown-operation', api: 'project', path: '/v3/operations/unobserved' }])
    await assert.rejects(s.port.request(request), /approved|refused/);
  assert.equal(seen.length, 2); assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, issued);
});

test('bootstrap verification pages enforce the funded fifty-read ceiling; Explain uses inspection allocation', async t => {
  let sent = 0;
  const s = await setup(t, () => { sent++; return { status: 200, data: [] }; });
  const request = { id: 'page/50', api: 'firestore', method: 'POST',
    path: `/v1/projects/${p}/databases/(default)/documents:runQuery`,
    body: { structuredQuery: { from: [{ allDescendants: true }], limit: 50 } } };
  for (const body of [{ structuredQuery: { limit: 51 } }, { structuredQuery: { limit: 50 }, explainOptions: { analyze: true } }])
    await assert.rejects(s.port.request({ ...request, body }), /fifty-read-ceiling/);
  assert.equal(sent, 0); assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 0);
  assert.equal((await s.port.request(request)).status, 200); assert.equal(sent, 1);
});
test('approved restore and original billing attachment spend funded tickets before owned wire, never persist operator token', async t => {
  let observed = 0;
  const s = await setup(t, value => { observed++; assert.equal(value.headers.Authorization, 'Bearer private-operator-token');
    return { status: 200, data: { accepted: true } }; });
  const restore = { id: 'restore/1', api: 'project', method: 'POST', path: `/v3/projects/${n}:undelete`, body: {} };
  assert.equal((await s.port.request(restore)).status, 200); assert.equal((await s.port.request(restore)).status, 200);
  assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 1); assert.equal(observed, 1);
  assert.equal((await s.port.request({ id: 'billing/1', api: 'billing', method: 'PUT', path: `/v1/projects/${p}/billingInfo`,
    body: { billingAccountName: account } })).status, 200);
  assert.equal(s.mock.summary().physicalProviderRequests, 0); assert.equal(observed, 2);
  assert(!readFileSync(s.file, 'utf8').includes('private-operator-token'));
});
test('foreign project, wrong billing account, extra restore data and fake authorization fail before transport', async t => {
  const s = await setup(t, () => { throw Error('must-not-send'); });
  for (const request of [{ id: 'bad/1', api: 'project', method: 'POST', path: '/v3/projects/123:undelete', body: {} },
    { id: 'bad/2', api: 'project', method: 'POST', path: `/v3/projects/${n}:undelete`, body: { extra: true } },
    { id: 'bad/3', api: 'billing', method: 'PUT', path: `/v1/projects/${p}/billingInfo`, body: { billingAccountName: 'billingAccounts/AAAAAA-BBBBBB-CCCCCC' } }])
    await assert.rejects(s.port.request(request));
  assert.equal(s.mock.summary().requests, 0); assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 0);
  assert.throws(() => createCapacityK6LiveManagement(structuredClone(s.cap), s.prepaid, s.proof, s.file + '.fake',
    { billingAccountHash: hash(account), mock: s.mock }), /genuine-authorization/);
});
test('lost control-plane response permanently charges one attempt and restart cannot silently replay it', async t => {
  const s = await setup(t, () => ({ disconnect: true }));
  const request = { id: 'restore/lost', api: 'project', method: 'POST', path: `/v3/projects/${n}:undelete`, body: {} };
  await assert.rejects(s.port.request(request)); await assert.rejects(s.port.request(request));
  assert.equal(s.mock.summary().requests, 1); assert.equal(s.prepaid.summary().unresolvedWorkTickets, 1);
  const cleanup = createCapacityK6LiveCleanupAuthorization(s.definition, s.prepaid); s.port.setPhase('cleanup', cleanup);
  assert.throws(() => s.port.setPhase('bootstrap', s.cap), /phase-transition/);
});
test('STOP during operator-token await prevents the socket even after a ticket was issued', async t => {
  let unblock, entered;
  const waiting = new Promise(ok => { entered = ok; }), token = new Promise(ok => { unblock = ok; });
  const s = await setup(t, () => ({ status: 200, data: {} }), () => { entered(); return token; });
  const work = s.port.request({ id: 'pending/1', api: 'project', method: 'GET', path: `/v3/projects/${n}` });
  const rejected = assert.rejects(work); await waiting; s.prepaid.stop('test-manual-stop'); unblock('private-operator-token'); await rejected;
  assert.equal(s.mock.summary().requests, 0); assert.equal(s.prepaid.summary().unresolvedWorkTickets, 1);
});

const policyPath = `/v1/projects/${p}:getIamPolicy`;
const runtime = `serviceAccount:capacity-runtime@${p}.iam.gserviceaccount.com`;
test('internal common port enforces observed IAM etag and exact approved role/member changes', async t => {
  const original = { etag: 'etag1', bindings: [{ role: 'roles/viewer', members: ['user:existing@example.invalid'] }] };
  const s = await setup(t, value => ({ status: 200, data: value.target.endsWith(':getIamPolicy') ? original : {} }));
  await s.port.request({ id: 'iam/read', api: 'project', method: 'POST', path: policyPath, body: {} });
  const policy = { ...original, bindings: [...original.bindings, { role: 'roles/datastore.user', members: [runtime] }] };
  await s.port.request({ id: 'iam/add', api: 'project', method: 'POST', path: policyPath.replace(':getIamPolicy', ':setIamPolicy'), body: { policy } });
  assert.equal(s.mock.summary().requests, 2);
  assert(existsSync(s.file + '.policy.json')); assert(!readFileSync(s.file + '.policy.json', 'utf8').includes('private-operator-token'));
  const unauthorized = { ...policy, bindings: [...policy.bindings, { role: 'roles/owner', members: ['user:attacker@example.invalid'] }] };
  await assert.rejects(s.port.request({ id: 'iam/bad', api: 'project', method: 'POST', path: policyPath.replace(':getIamPolicy', ':setIamPolicy'),
    body: { policy: unauthorized } }), /iam/);
  assert.equal(s.mock.summary().requests, 2); assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 2);
});

test('cleanup authority cannot restore, attach billing, create resources, add IAM or rewrite active control', async t => {
  const s = await setup(t, value => ({ status: 200, data: value.target.endsWith('/capacityControl/current')
    ? { fields: { revision: { integerValue: '1' } }, updateTime: '2026-12-04T00:00:00Z' } : {} }));
  const cleanup = createCapacityK6LiveCleanupAuthorization(s.definition, s.prepaid); s.port.setPhase('cleanup', cleanup);
  assert.equal(validateCapacityK6LiveManagement(s.port, cleanup, s.prepaid), s.port);
  assert.throws(() => validateCapacityK6LiveManagement({ ...s.port }, cleanup, s.prepaid), /genuine-owner/);
  assert.throws(() => validateCapacityK6LiveManagement(s.port, s.cap, s.prepaid), /genuine-owner/);
  const base = `/v1/projects/${p}/databases/(default)/documents`;
  for (const request of [
    { id: 'no/restore', api: 'project', method: 'POST', path: `/v3/projects/${n}:undelete`, body: {} },
    { id: 'no/billing', api: 'billing', method: 'PUT', path: `/v1/projects/${p}/billingInfo`, body: { billingAccountName: account } },
    { id: 'no/service', api: 'services', method: 'POST', path: `/v1/projects/${n}/services:batchEnable`, body: { serviceIds: ['firestore.googleapis.com'] } },
    { id: 'no/control', api: 'firestore', method: 'POST', path: base + ':commit', body: { writes: [{ update: { name: base + '/capacityControl/current',
      fields: { mode: { stringValue: 'active' } } } }] } },
    { id: 'no/iam', api: 'project', method: 'POST', path: policyPath.replace(':getIamPolicy', ':setIamPolicy'),
      body: { policy: { etag: 'unobserved', bindings: [{ role: 'roles/datastore.user', members: [runtime] }] } } },
  ]) await assert.rejects(s.port.request(request), /cleanup/);
  assert.equal(s.mock.summary().requests, 0); assert.equal(s.prepaid.summary().phaseCounts.cleanup.issued, 0);
  await s.port.request({ id: 'cleanup/read-control', api: 'firestore', path: base + '/capacityControl/current' });
  const document = `projects/${p}/databases/(default)/documents/capacityControl/current`;
  for (const [revision, updateTime] of [['1', '2026-12-04T00:00:00Z'], ['3', '2026-12-04T00:00:00Z'], ['2', 'foreign']]) {
    await assert.rejects(s.port.request({ id: 'cleanup/bad-' + revision + updateTime.replace(/[^0-9]/g, ''), api: 'firestore', method: 'POST',
      path: base + ':commit', body: { writes: [{ update: { name: document, fields: { mode: { stringValue: 'paused' }, revision: { integerValue: revision } } },
        updateMask: { fieldPaths: ['mode', 'revision'] }, currentDocument: { updateTime } }] } }), /pause-cas-only/);
  }
  await s.port.request({ id: 'cleanup/pause', api: 'firestore', method: 'POST', path: base + ':commit', body: { writes: [{
    update: { name: document, fields: { mode: { stringValue: 'paused' }, revision: { integerValue: '2' } } },
    updateMask: { fieldPaths: ['mode', 'revision'] }, currentDocument: { updateTime: '2026-12-04T00:00:00Z' } }] } });
  await s.port.request({ id: 'cleanup/disable', api: 'billing', method: 'PUT', path: `/v1/projects/${p}/billingInfo`, body: { billingAccountName: '' } });
  assert.equal(s.mock.summary().requests, 3); assert.equal(s.prepaid.summary().phaseCounts.cleanup.issued, 3);
});

test('partial bootstrap cleanup can cancel only an actually observed owned build, never another build', async t => {
  const build = `projects/${p}/locations/europe-west3/builds/` + 'abcdef0123456789'.repeat(2);
  const fn = `projects/${p}/locations/europe-west3/functions/getFeedPage`;
  const s = await setup(t, value => ({ status: 200, data: value.target.endsWith('/getFeedPage')
    ? { name: fn, serviceConfig: { environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: 'a'.repeat(40) } }, buildConfig: { build } } : {} }));
  await s.port.request({ id: 'bootstrap/function', api: 'functions', path: '/v2/' + fn });
  assert.deepEqual(s.port.resources().builds, [build]);
  const cleanup = createCapacityK6LiveCleanupAuthorization(s.definition, s.prepaid); s.port.setPhase('cleanup', cleanup);
  await assert.rejects(s.port.request({ id: 'cleanup/bad-build', api: 'builds', method: 'POST', path: '/v1/' + build + '0:cancel', body: {} }), /cleanup/);
  await s.port.request({ id: 'cleanup/cancel', api: 'builds', method: 'POST', path: '/v1/' + build + ':cancel', body: {} });
  assert.equal(s.mock.summary().requests, 2); assert.equal(s.prepaid.summary().phaseCounts.cleanup.issued, 1);
});

test('cleanup IAM permits only observed allowed removal while preserving unrelated bindings', async t => {
  const original = { etag: 'etag1', bindings: [{ role: 'roles/viewer', members: ['user:existing@example.invalid'] },
    { role: 'roles/datastore.user', members: [runtime] }] };
  const s = await setup(t, value => ({ status: 200, data: value.target.endsWith(':getIamPolicy') ? original : {} }));
  const cleanup = createCapacityK6LiveCleanupAuthorization(s.definition, s.prepaid); s.port.setPhase('cleanup', cleanup);
  await s.port.request({ id: 'cleanup/iam-read', api: 'project', method: 'POST', path: policyPath, body: {} });
  await assert.rejects(s.port.request({ id: 'cleanup/iam-add', api: 'project', method: 'POST', path: policyPath.replace(':getIamPolicy', ':setIamPolicy'),
    body: { policy: { ...original, bindings: [...original.bindings, { role: 'roles/firebaseauth.viewer', members: [runtime] }] } } }), /removal-only/);
  await s.port.request({ id: 'cleanup/iam-remove', api: 'project', method: 'POST', path: policyPath.replace(':getIamPolicy', ':setIamPolicy'),
    body: { policy: { ...original, bindings: [original.bindings[0]] } } });
  assert.equal(s.mock.summary().requests, 2); assert.equal(s.prepaid.summary().phaseCounts.cleanup.issued, 2);
});

test('source upload remains pending through close, cannot be replayed and closed registration cannot write', async t => {
  const bucket = `gcf-v2-uploads-${n}.europe-west3`, waiting = {};
  waiting.entered = new Promise(ok => { waiting.enter = ok; }); waiting.response = new Promise(ok => { waiting.release = ok; });
  const s = await setup(t, async value => {
    if (value.target.startsWith('https://storage.googleapis.com/storage/v1/b?'))
      return { status: 200, data: { items: [{ name: bucket, projectNumber: n }] } };
    waiting.enter(); await waiting.response; return { status: 200, data: {} };
  });
  await s.port.request({ id: 'buckets/read', api: 'storage', path: `/storage/v1/b?project=${p}&maxResults=50` });
  const upload = s.port.upload(`https://storage.googleapis.com/${bucket}/source.zip`, { method: 'PUT', rawBody: Buffer.from('zip') });
  await waiting.entered; let finished = false; const closing = s.port.close().then(() => { finished = true; });
  await Promise.resolve(); assert.equal(finished, false);
  assert.throws(() => createCapacityK6LiveManagement(s.cap, s.prepaid, s.proof, s.file, {
    billingAccountHash: hash(account), mock: s.mock }), /owner-active/);
  waiting.release(); await upload; await closing;
  assert.equal(finished, true); const before = readFileSync(s.file, 'utf8');
  assert.throws(() => s.port.registerSource({}, {}, ''), /closed/); assert.equal(readFileSync(s.file, 'utf8'), before);
  assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 2);
  const reopened = createCapacityK6LiveManagement(s.cap, s.prepaid, s.proof, s.file, { billingAccountHash: hash(account), mock: s.mock });
  await assert.rejects(reopened.upload(`https://storage.googleapis.com/${bucket}/source.zip`, { method: 'PUT', rawBody: Buffer.from('zip') }), /upload-once/);
  await reopened.close();
});

test('unknown intent or policy journal replacement revokes owner before any additional socket and close releases both locks', async t => {
  for (const [label, policy, afterRename, faultAt = 1] of [['outer-before', false, false], ['outer-after', false, true],
    ['policy-before', true, false], ['policy-after-response', true, true, 2]]) {
    await t.test(label, async sub => {
      const s = await setup(sub, () => ({ status: 200, data: {} }));
      const rename = fs.renameSync, target = policy ? s.file + '.policy.json' : s.file;
      let fault = true, attempts = 0;
      fs.renameSync = (from, to) => {
        if (to === target && fault && ++attempts === faultAt) { fault = false; if (afterRename) rename(from, to);
          const error = Error('capacity-test-unknown-journal'); error.code = 'EIO'; throw error; }
        return rename(from, to);
      }; syncBuiltinESMExports();
      try { await assert.rejects(s.port.request({ id: 'unknown/1', api: 'project', path: `/v3/projects/${n}` }), /unknown-journal/); }
      finally { fs.renameSync = rename; syncBuiltinESMExports(); }
      assert.equal(s.mock.summary().requests, faultAt === 2 ? 1 : 0); assert.equal(s.port.summary().revoked, true);
      await assert.rejects(s.port.request({ id: 'unknown/2', api: 'project', path: `/v3/projects/${n}` }), /closed/);
      await s.port.close(); assert.equal(existsSync(s.file + '.lock'), false); assert.equal(existsSync(s.file + '.policy.json.lock'), false);
    });
  }
});

test('completed management history is re-read under exclusive owner and replay performs no second charge or wire', async t => {
  const s = await setup(t, () => ({ status: 200, data: { lifecycleState: 'ACTIVE' } }));
  const req = { id: 'read/once', api: 'project', path: `/v3/projects/${n}` };
  await s.port.request(req); await s.port.close();
  const port = createCapacityK6LiveManagement(s.cap, s.prepaid, s.proof, s.file, { billingAccountHash: hash(account), mock: s.mock });
  try { assert.equal((await port.request(req)).status, 200); assert.equal(port.history().length, 1); }
  finally { await port.close(); }
  assert.equal(s.mock.summary().requests, 1); assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 1);
});

test('supervision uses its finite monitoring allocation during bootstrap and allows only observer work across phase changes', async t => {
  let enter, release; const entered = new Promise(ok => { enter = ok; }), gate = new Promise(ok => { release = ok; });
  const s = await setup(t, async value => {
    if (value.target.includes('/timeSeries')) { enter(); await gate; }
    return { status: 200, data: {} };
  });
  const metric = s.port.request({ id: 'monitor/1', api: 'monitoring', path: `/v3/projects/${p}/timeSeries?filter=metric` });
  await entered; s.port.setPhase('preparation');
  assert.equal(Object.isFrozen(s.port), true);
  await assert.rejects(s.port.request({ id: 'inspect/mutation', api: 'project', method: 'POST', path: `/v3/projects/${n}:undelete`, body: {} }),
    /inspection-read-only/);
  await s.port.request({ id: 'inspect/1', api: 'project', path: `/v3/projects/${n}` });
  assert.equal(s.prepaid.summary().phaseCounts.bootstrap.issued, 0);
  assert.equal(s.prepaid.summary().phaseCounts['monitoring-shared'].issued, 1);
  assert.equal(s.prepaid.summary().phaseCounts.preparation.issued, 1);
  const cleanup = createCapacityK6LiveCleanupAuthorization(s.definition, s.prepaid);
  assert.throws(() => s.port.setPhase('cleanup', cleanup), /phase-transition/);
  release(); await metric; s.port.setPhase('cleanup', cleanup);
  await assert.rejects(s.port.request({ id: 'monitor/late', api: 'monitoring', path: `/v3/projects/${p}/timeSeries?filter=metric` }), /cleanup-monitoring/);
  assert.equal(s.mock.summary().requests, 2);
});
