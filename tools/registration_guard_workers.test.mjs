import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectRegistrationGuardEnvironment, bindRegistrationGuardWorkerIam, collectRegistrationGuardWorkerProof,
  observeRegistrationGuardMaintenance, guardEnvironmentReadRoutes, guardWorkerNames, registrationGuardWorkerLogRoute,
  registrationGuardLogRequest, guardWorkerLogUrl, registrationGuardReadFailure} from './registration_guard_workers.mjs';
import {registrationGuardRuntimeConfiguration} from './registration_guard_cloud.mjs';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';

const projectId = 'shoutout-dev-46c81', number = '696035472864', region = 'europe-west3';
const location = `projects/${projectId}/locations/${region}`, now = 1700000000000;
const clone = value => structuredClone(value);
async function fixture({unrelated = false} = {}) {
  const plan = makeRegistrationGuardTransitionPlan({now, snapshot: {projectId, number, observedAt: now, emailMode: 'OFF', appCheckMode: 'OFF',
    protectedDigest: 'a'.repeat(64), providers: ['google.com', 'password'], hook: null, endpoint: null, installation: null},
  release: {sourceCommit: 'b'.repeat(40), artifactDigest: 'c'.repeat(64), operatorDigest: 'd'.repeat(64), ci: {headSha: 'b'.repeat(40), status: 'completed', conclusion: 'success', full: true, runId: '123'}},
  scopeId: 'dev-' + 'e'.repeat(32), keyFingerprint: 'f'.repeat(64)});
  const context = {runtimeAccount: `shoutout-registration-guard@${projectId}.iam.gserviceaccount.com`, runtimeUniqueId: '123456789012345678901', secretVersion: '1'};
  const functions = guardWorkerNames.map(name => ({name: location + '/functions/' + name, state: 'ACTIVE',
    buildConfig: {runtime: 'nodejs22', entryPoint: name, source: {storageSource: {bucket: `gcf-v2-sources-${number}-${region}`, object: name + '.zip', generation: '1'}}},
    serviceConfig: {service: location + '/services/' + name.toLowerCase(), revision: name.toLowerCase() + '-00001-old', availableCpu: '1', availableMemory: '256Mi',
      minInstanceCount: 0, maxInstanceCount: 1, maxInstanceRequestConcurrency: 1, timeoutSeconds: 60, serviceAccountEmail: number + '-compute@developer.gserviceaccount.com',
      environmentVariables: {SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active'}, secretEnvironmentVariables: []}}));
  for (const fn of functions) fn.eventTrigger = {triggerRegion: region, eventType: 'google.cloud.firestore.document.v1.created',
    eventFilters: [{attribute: 'database', value: '(default)'}, {attribute: 'namespace', value: '(default)'},
      {attribute: 'document', value: 'requests/{id}', operator: 'match-path-pattern'}]};
  if (unrelated) functions.push({...clone(functions[0]), name: location + '/functions/enrichShoutGeography'});
  const metadata = {jobs: [{name: location + '/jobs/preserve', schedule: '* * * * *', timeZone: 'UTC', scheduleTime: 'dynamic'}],
    hosting: {releases: [{version: {name: `sites/${projectId}/versions/preserve`}}], nextPageToken: 'older-release'},
    rules: {rulesetName: `projects/${projectId}/rulesets/preserve`}};
  const services = {}, revisions = {}, iam = {version: 1, etag: 'etag', bindings: []};let logs = [];
  const send = async (method, url, body) => {
    if (url === guardWorkerLogUrl) {assert(registrationGuardWorkerLogRoute(method, url, body));return {status: 200, body: {entries: logs}};}
    assert.equal(method, 'GET');let value;
    if (url === `https://cloudfunctions.googleapis.com/v2/${location}/functions?pageSize=100`) value = {functions};
    else if (url === guardEnvironmentReadRoutes()[0]) value = {jobs: metadata.jobs};
    else if (url === guardEnvironmentReadRoutes()[1]) value = metadata.hosting;
    else if (guardEnvironmentReadRoutes().slice(2).includes(url)) value = metadata.rules;
    else if (url.startsWith('https://storage.googleapis.com/')) value = new Uint8Array([1]);
    else if (url.endsWith(':getIamPolicy')) value = iam;
    else if (url.endsWith('/revisions?pageSize=100')) value = {revisions: revisions[url.split('/').at(-2)]};
    else if (url.startsWith('https://run.googleapis.com/v2/')) value = services[url.split('/').at(-1)];
    else assert.fail(url);
    return {status: 200, body: clone(value)};
  };
  const before = await bindRegistrationGuardWorkerIam(send, await collectRegistrationGuardEnvironment(send));
  const bundles = guardWorkerNames.map(name => ({name, hashes: {'index.js': '1'.repeat(64)}}));
  for (const fn of functions.filter(row => guardWorkerNames.includes(row.name.split('/').at(-1)))) {
    const s = fn.serviceConfig, old = s.revision, service = s.service.split('/').at(-1);s.revision = service + '-00002-new';
    s.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_MAINTENANCE_ENABLED = 'true';
    s.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_CONFIG = JSON.stringify(registrationGuardRuntimeConfiguration(plan, context));
    services[service] = {name: s.service, latestReadyRevision: s.service + '/revisions/' + s.revision, trafficStatuses: [{percent: 100, revision: s.revision}]};
    revisions[service] = [{name: s.service + '/revisions/' + old, conditions: [{type: 'Active', state: 'CONDITION_FAILED', revisionReason: 'RETIRED'}]}];
  }
  const options = {send, plan, before, bundles, context, guardPresent: false, archiveHashes: () => ({'index.js': '1'.repeat(64)})};
  return {options, functions, metadata, services, revisions, iam, setLogs: value => logs = value,
    proof: extra => collectRegistrationGuardWorkerProof({...options, ...extra})};
}
test('worker proof binds both source archives, original resources and IAM, unchanged jobs/rules and retired revisions', async () => {
  const f = await fixture(), result = await f.proof();assert.equal(result.ready, true);assert.equal(result.workers.length, 2);
  assert.equal(result.drain.validated, true);assert.equal(result.planDigest, f.options.plan.digest);
});
test('all trigger-filter orders preserve the exact legacy metadata proof without rebasing its source', async () => {
  const f = await fixture({unrelated: true}), before = f.options.before;
  // This is the existing durable baseline format, recorded before order-aware reads.
  for (const row of before.functions) delete row.equivalentMetadataDigests;
  const {digest: ignored, ...body} = before;before.digest = digest(body);
  const original = JSON.stringify(before), filters = clone(f.functions[2].eventTrigger.eventFilters);
  for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    f.functions[2].eventTrigger.eventFilters = order.map(i => filters[i]);
    f.functions[0].eventTrigger.eventFilters.reverse();
    assert.equal((await f.proof()).ready, true);assert.equal(JSON.stringify(before), original);
  }
});
test('filter reordering never hides a changed filter, operator, source, resource or other metadata', async () => {
  for (const change of [fn => {fn.eventTrigger.eventFilters[0].value = 'other';},
    fn => {fn.eventTrigger.eventFilters[2].operator = 'other';}, fn => {fn.buildConfig.source.storageSource.generation = '2';},
    fn => {fn.serviceConfig.maxInstanceCount = 2;}, fn => {fn.updateTime = 'changed';}]) {
    const f = await fixture({unrelated: true});f.functions[2].eventTrigger.eventFilters.reverse();change(f.functions[2]);
    await assert.rejects(f.proof(), /unrelated-function-change/);
  }
  const f = await fixture();f.functions[0].eventTrigger.eventFilters.reverse();
  f.functions[0].eventTrigger.eventFilters[0].value = 'other';
  await assert.rejects(f.proof(), /worker-trigger-or-secret-drift/);
});
test('a different archive, resource, preserved switch, invoker or job cannot pass worker readiness', async () => {
  for (const change of [f => f.functions[0].serviceConfig.timeoutSeconds++, f => f.functions[0].serviceConfig.environmentVariables.SHOUTOUT_ARCHIVE_RELEASE_PHASE = 'off',
    f => f.iam.bindings.push({role: 'roles/run.invoker', members: ['allUsers']}), f => f.metadata.jobs[0].schedule = '0 * * * *']) {
    const f = await fixture();change(f);await assert.rejects(f.proof());
  }
  const f = await fixture();await assert.rejects(f.proof({archiveHashes: () => ({'index.js': '2'.repeat(64)})}), /source-bytes/);
});
test('traffic shift alone is insufficient until every old worker revision is RETIRED', async () => {
  const f = await fixture();Object.values(f.revisions)[0][0].conditions[0].state = 'CONDITION_SUCCEEDED';
  await assert.rejects(f.proof(), /not-retired/);
});
test('separate worker deployment can reconcile one source without claiming the second source ready', async () => {
  const f = await fixture();f.functions[1].serviceConfig.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_MAINTENANCE_ENABLED = 'false';
  assert.equal((await f.proof({names: [guardWorkerNames[0]]})).workers.length, 1);await assert.rejects(f.proof(), /environment/);
});

test('known previous registration config can be replaced only through its explicit proof binding', async () => {
  const f = await fixture(), at = now - 3600000;
  const oldPlan = makeRegistrationGuardTransitionPlan({now: at, exclusiveAdministration: true,
    snapshot: {projectId, number, observedAt: at, emailMode: 'OFF', appCheckMode: 'OFF', protectedDigest: 'a'.repeat(64),
      providers: ['google.com', 'password'], hook: null, endpoint: null, installation: null},
    release: {sourceCommit: '7'.repeat(40), artifactDigest: '8'.repeat(64), operatorDigest: '9'.repeat(64),
      ci: {headSha: '7'.repeat(40), status: 'completed', conclusion: 'success', full: true, runId: '456'}},
    scopeId: 'dev-' + '1'.repeat(32), keyFingerprint: f.options.plan.policy.keyFingerprint});
  const previousRegistration = {plan: oldPlan, context: clone(f.options.context)};
  for (const worker of f.options.before.workers) {
    worker.serviceConfig.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_MAINTENANCE_ENABLED = 'true';
    worker.serviceConfig.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_CONFIG = JSON.stringify(registrationGuardRuntimeConfiguration(oldPlan, f.options.context));
  }
  const rebind = () => {const {digest: ignored, ...body} = f.options.before;f.options.before.digest = digest(body);};
  rebind();const original = JSON.stringify(f.options.before);
  await assert.rejects(f.proof(), /registration-deployment-/);
  assert.equal((await f.proof({previousRegistration})).ready, true);
  assert.equal(JSON.stringify(f.options.before), original);
  const changed = clone(previousRegistration);changed.context.secretVersion = '2';
  await assert.rejects(f.proof({previousRegistration: changed}), /registration-deployment-/);
  f.options.before.workers[0].serviceConfig.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_UNKNOWN = 'foreign';rebind();
  await assert.rejects(f.proof({previousRegistration}), /registration-deployment-/);
});
test('ordinary minute maintenance requires an actual matching new-revision log with bounded counts', async () => {
  const f = await fixture(), revision = f.functions[1].serviceConfig.revision;
  const check = () => observeRegistrationGuardMaintenance({send: f.options.send, plan: f.options.plan, revision});
  assert.equal((await check()).observed, false);
  const row = {timestamp: new Date(now + 60000).toISOString(), resource: {labels: {service_name: 'resumeaccountdeletionjobsdev', revision_name: revision}},
    jsonPayload: {message: 'account-deletion-job-recovery', registrationWorkBudget: 16, registrationScanned: 0, registrationRemoved: 0}};
  f.setLogs([{...row, timestamp: new Date(now - 1).toISOString()}]);assert.equal((await check()).observed, false);
  f.setLogs([{...row, jsonPayload: {...row.jsonPayload, registrationRemoved: 1}}]);assert.equal((await check()).observed, false);
  f.setLogs([row]);assert.equal((await check()).observed, true);
});

test('Logging partial response selects the Struct itself; the rejected dynamic-field selector never authorizes log access', async () => {
  const f = await fixture(), revision = f.functions[1].serviceConfig.revision;
  const oldUrl = 'https://logging.googleapis.com/v2/entries:list?fields=entries(timestamp,resource,jsonPayload(message,registrationWorkBudget,registrationScanned,registrationRemoved)),nextPageToken';
  // The actual BadRequest from DEV refers to dynamic jsonPayload children.
  // This provider boundary is independent of the operator's URL equality rule.
  const structSelectorRejected = url => /\bjsonPayload\s*\(/.test(new URL(url).searchParams.get('fields'));
  assert.equal(structSelectorRejected(oldUrl), true);
  assert.equal(structSelectorRejected(guardWorkerLogUrl), false);
  assert.equal(new URL(guardWorkerLogUrl).searchParams.get('fields'), 'entries(timestamp,resource,jsonPayload),nextPageToken');
  assert.equal(registrationGuardWorkerLogRoute('POST', oldUrl, registrationGuardLogRequest(f.options.plan, revision)), false);
  let requests = 0;
  const result = await observeRegistrationGuardMaintenance({plan: f.options.plan, revision,
    send: async (method, url, body) => {
      requests++;assert(registrationGuardWorkerLogRoute(method, url, body));
      assert.equal(body.pageSize, 5);assert.deepEqual(body.resourceNames, ['projects/' + projectId]);
      return structSelectorRejected(url) ? {status: 400, body: {error: {status: 'INVALID_ARGUMENT'}}} : {status: 200, body: {}};
    }});
  assert.deepEqual(result, {observed: false});assert.equal(requests, 1);
});

test('HTTP400,429 and503 are bounded failures, never empty/successful evidence, retried requests or provider text', async () => {
  const f = await fixture(), revision = f.functions[1].serviceConfig.revision;
  const secret = 'MUST-NOT-EXPORT-RAW-PROVIDER-TEXT';
  for (const status of [400, 429, 503]) {
    let requests = 0;
    await assert.rejects(observeRegistrationGuardMaintenance({plan: f.options.plan, revision,
      send: async () => {requests++;return {status, body: {error: {code: status, message: secret, details: [{secret}]}}};}}), error => {
      assert.equal(error.message, 'registration-workers-maintenance-log-http-' + status);
      assert.deepEqual(registrationGuardReadFailure(error), status === 400 ? null :
        {version: 1, operation: 'maintenance-log', status, retryAfterMs: null, quota: []});
      assert(!JSON.stringify(error).includes(secret));return true;
    });
    assert.equal(requests, 1);
  }
  for (const body of [null, [], {entries: null}, {entries: {}}, {entries: 'untrusted'}, {entries: Array(6).fill(null)}, {error: {message: secret}}]) {
    await assert.rejects(observeRegistrationGuardMaintenance({plan: f.options.plan, revision, send: async () => ({status: 200, body})}), /maintenance-log$/);
  }
});

test('transient Logging evidence exposes only bounded recognized quota fields and numeric Retry-After', async () => {
  const f = await fixture(), revision = f.functions[1].serviceConfig.revision;
  const secret = 'MUST-NOT-EXPORT-CONTACT-TOKEN-CONSUMER-OR-PROVIDER-TEXT';
  const technical = {'@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'RATE_LIMIT_EXCEEDED', domain: 'googleapis.com',
    metadata: {service: 'logging.googleapis.com', quota_metric: 'logging.googleapis.com/read_requests',
      quota_limit: 'ReadRequestsPerMinutePerProject', quota_limit_value: '60', consumer: secret, arbitrary: secret}, message: secret};
  const response = {status: 429, retryAfterMs: 30000, headers: {authorization: secret, 'retry-after': secret},
    body: {error: {message: secret, details: [
      {...technical, domain: secret}, {...technical, reason: secret}, {...technical, '@type': secret},
      {...technical, metadata: {...technical.metadata, service: secret}}, technical,
      {...technical, reason: 'QUOTA_EXCEEDED', metadata: {...technical.metadata, quota_metric: secret, quota_limit: secret, quota_limit_value: secret}},
      ...Array(20).fill(technical)]}}};
  let requests = 0;
  await assert.rejects(observeRegistrationGuardMaintenance({plan: f.options.plan, revision,
    send: async () => {requests++;return response;}}), error => {
    const proof = registrationGuardReadFailure(error);
    assert.equal(proof.operation, 'maintenance-log');assert.equal(proof.status, 429);assert.equal(proof.retryAfterMs, 30000);
    assert.equal(proof.quota.length, 5);
    assert.deepEqual(proof.quota[0], {reason: 'RATE_LIMIT_EXCEEDED', domain: 'googleapis.com', metadata: {
      service: 'logging.googleapis.com', quota_metric: 'logging.googleapis.com/read_requests', quota_limit: 'ReadRequestsPerMinutePerProject', quota_limit_value: 60}});
    assert.deepEqual(proof.quota[1], {reason: 'QUOTA_EXCEEDED', domain: 'googleapis.com', metadata: {service: 'logging.googleapis.com'}});
    assert(Object.isFrozen(proof));assert(Object.isFrozen(proof.quota));assert(Object.isFrozen(proof.quota[0]));assert(Object.isFrozen(proof.quota[0].metadata));
    assert.throws(() => {proof.status = 200;});assert.throws(() => {proof.quota[0].metadata.service = 'foreign';});
    assert(!JSON.stringify(error).includes(secret));assert(!error.message.includes(secret));return true;
  });
  assert.equal(requests, 1);assert.equal(response.body.error.message, secret);
});

test('invalid or unbounded Retry-After is omitted, with no raw header or general ErrorInfo forwarding', async () => {
  const f = await fixture(), revision = f.functions[1].serviceConfig.revision;
  for (const retryAfterMs of [undefined, '30000', -1, 0.5, Infinity, NaN, 86400001, Number.MAX_SAFE_INTEGER]) {
    await assert.rejects(observeRegistrationGuardMaintenance({plan: f.options.plan, revision,
      send: async () => ({status: 503, retryAfterMs, headers: {'retry-after': 'SECRET'},
        body: {error: {details: [{'@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'SECRET', metadata: {secret: 'SECRET'}}]}}})}), error => {
      assert.deepEqual(registrationGuardReadFailure(error), {version: 1, operation: 'maintenance-log', status: 503, retryAfterMs: null, quota: []});
      assert(!JSON.stringify(error).includes('SECRET'));return true;
    });
  }
  for (const retryAfterMs of [0, 86400000]) {
    await assert.rejects(observeRegistrationGuardMaintenance({plan: f.options.plan, revision, send: async () => ({status: 503, retryAfterMs})}), error => {
      assert.equal(registrationGuardReadFailure(error).retryAfterMs, retryAfterMs);return true;
    });
  }
});

test('only actual metadata GET429/503 and Logging reads provide recovery evidence; arbitrary errors cannot', async () => {
  for (const status of [429, 503]) {
    let requests = 0;
    await assert.rejects(collectRegistrationGuardEnvironment(async (method, url, body) => {
      requests++;assert.equal(method, 'GET');assert.equal(body, undefined);assert(url.startsWith('https://cloudfunctions.googleapis.com/'));
      return {status, retryAfterMs: 60000, body: {error: {message: 'SECRET', details: [{secret: 'SECRET'}]}}};
    }), error => {
      assert.equal(error.message, 'registration-workers-metadata-http-' + status);
      assert.deepEqual(registrationGuardReadFailure(error), {version: 1, operation: 'worker-metadata', status, retryAfterMs: 60000, quota: []});
      assert(!JSON.stringify(error).includes('SECRET'));return true;
    });
    assert.equal(requests, 1);
  }
  for (const status of [400, 403, 404, 500]) {
    await assert.rejects(collectRegistrationGuardEnvironment(async () => ({status})), error => {
      assert.equal(error.message, 'registration-workers-metadata-http-' + status);assert.equal(registrationGuardReadFailure(error), null);return true;
    });
  }
  const forged = Error('registration-workers-maintenance-log-http-429');
  forged.registrationReadFailure = {version: 1, operation: 'maintenance-log', status: 429, retryAfterMs: 0, quota: []};
  for (const error of [forged, Error('mutation-unconfirmed'), Error('maintenance-tick-pending'), null, undefined, '429', 429, {}]) {
    assert.equal(registrationGuardReadFailure(error), null);
  }
});

test('log proof waits for a valid current-revision record and releases only bounded technical fields', async () => {
  const f = await fixture(), revision = f.functions[1].serviceConfig.revision;
  const row = {timestamp: new Date(now + 60000).toISOString(), resource: {labels: {service_name: 'resumeaccountdeletionjobsdev', revision_name: revision}},
    jsonPayload: {message: 'account-deletion-job-recovery', registrationWorkBudget: 16, registrationScanned: 2, registrationRemoved: 1,
      privateExtra: 'MUST-NOT-EXPORT-UNKNOWN-PAYLOAD'}};
  const check = () => observeRegistrationGuardMaintenance({send: f.options.send, plan: f.options.plan, revision});
  for (const change of [r => r.timestamp = new Date(now - 1).toISOString(), r => r.resource.labels.revision_name = revision + '-foreign',
    r => r.resource.labels.service_name = 'other-service', r => r.jsonPayload.message = 'other-message', r => r.jsonPayload.registrationWorkBudget = 17,
    r => r.jsonPayload.registrationScanned = -1, r => r.jsonPayload.registrationScanned = 17, r => r.jsonPayload.registrationScanned = 0.5,
    r => r.jsonPayload.registrationScanned = '2', r => r.jsonPayload.registrationRemoved = -1, r => r.jsonPayload.registrationRemoved = 3]) {
    const changed = clone(row);change(changed);f.setLogs([null, changed]);assert.deepEqual(await check(), {observed: false});
  }
  f.setLogs([]);assert.deepEqual(await check(), {observed: false});
  f.setLogs([row]);const result = await check();
  assert.deepEqual(result, {observed: true, planDigest: f.options.plan.digest, revision, timestamp: row.timestamp, workBudget: 16, scanned: 2, removed: 1});
  assert(!JSON.stringify(result).includes('MUST-NOT-EXPORT'));assert.equal(row.jsonPayload.privateExtra, 'MUST-NOT-EXPORT-UNKNOWN-PAYLOAD');
});
test('log access is restricted to this project, service, exact revision and maintenance fields', async () => {
  const f = await fixture(), body = registrationGuardLogRequest(f.options.plan, f.functions[1].serviceConfig.revision);
  assert(registrationGuardWorkerLogRoute('POST', guardWorkerLogUrl, body));
  for (const other of [{...body, resourceNames: ['projects/foreign']}, {...body, filter: 'resource.type="cloud_run_revision"'}, {...body, pageSize: 100}]) {
    assert.equal(registrationGuardWorkerLogRoute('POST', guardWorkerLogUrl, other), false);
  }
});
