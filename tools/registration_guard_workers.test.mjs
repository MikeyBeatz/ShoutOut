import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectRegistrationGuardEnvironment, bindRegistrationGuardWorkerIam, collectRegistrationGuardWorkerProof,
  observeRegistrationGuardMaintenance, guardEnvironmentReadRoutes, guardWorkerNames, registrationGuardWorkerLogRoute,
  registrationGuardLogRequest, guardWorkerLogUrl} from './registration_guard_workers.mjs';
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
test('log access is restricted to this project, service, exact revision and maintenance fields', async () => {
  const f = await fixture(), body = registrationGuardLogRequest(f.options.plan, f.functions[1].serviceConfig.revision);
  assert(registrationGuardWorkerLogRoute('POST', guardWorkerLogUrl, body));
  for (const other of [{...body, resourceNames: ['projects/foreign']}, {...body, filter: 'resource.type="cloud_run_revision"'}, {...body, pageSize: 100}]) {
    assert.equal(registrationGuardWorkerLogRoute('POST', guardWorkerLogUrl, other), false);
  }
});
