import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {agentRole, digest, member, target} from './registration_protection_state.mjs';
import {nativeAuditPlan, nativeAuditReport} from './registration_native_audit.mjs';
import {NativeChangeNotSent, startNativeWindow} from './registration_native_window.mjs';
import {bindNativeOperator, createNativeCloud} from './registration_native_cloud.mjs';

const owner = 'pilot@example.test';
const project = 'projects/' + target.number;
const policy = 'https://cloudresourcemanager.googleapis.com/v3/' + project + ':getIamPolicy';
const service = key => project + '/services/' + key + '.googleapis.com';
const routes = {
  email: 'https://identitytoolkit.googleapis.com/admin/v2/projects/' + target.project + '/config',
  auth: 'https://firebaseappcheck.googleapis.com/v1/' + service('identitytoolkit'),
  firestore: 'https://firebaseappcheck.googleapis.com/v1/' + service('firestore'),
};
const hosting = 'https://firebasehosting.googleapis.com/v1beta1/sites/' + target.project +
  '/channels/live?fields=name,release(type,version(name,status))';
const start = '2026-12-22T12:00:00Z', end = '2026-12-22T12:01:00Z';
const ok = body => ({status: 200, body: structuredClone(body)});
const labels = (...keys) => keys.map(key => ({key}));
const prefix = 'firebaseappcheck.googleapis.com/';

test('native credential guard rejects CLI fallback before introspection and pins verified operator through refresh', async () => {
  const inspected = [];
  let access = 'simulated-fallback';
  const injected = {refresh: access, token: async () => access, identify: async value => {
    inspected.push(value);
    if (value === 'bad-scope') throw Error('PRIVATE');
    return value === 'changed' ? 'other@example.test' : owner;
  }};
  await assert.rejects(bindNativeOperator(injected), /native-credential-unproven/);
  assert.deepEqual(inspected, []);
  access = 'first';
  const {email, bearer} = await bindNativeOperator(injected);
  assert.equal(email, owner);
  assert.equal(await bearer(), 'first');
  access = 'renewed';
  assert.equal(await bearer(), 'renewed');
  for (access of [injected.refresh, null, '', 'bad value', 'changed', 'changed', 'bad-scope']) {
    await assert.rejects(bearer(), e => e.message === 'native-credential-unproven');
  }
  assert.deepEqual(inspected, ['first', 'renewed', 'changed', 'changed', 'bad-scope']);
});

// Local transport only. No Firebase CLI session, environment overrides or
// network fallback. The mock records failed dispatches as well as successes.
function fixture() {
  const calls = [], writes = [], claims = [];
  const key = project + '/keys/managed';
  const data = {
    iam: {etag: 'policy-v1', bindings: [{role: 'roles/owner', members: ['user:' + owner]}, {role: agentRole, members: [member]}]},
    email: {name: project + '/config', subtype: 'IDENTITY_PLATFORM',
      blockingFunctions: {triggers: {beforeCreate: {functionUri: registrationDevEndpointUri}}},
      signIn: {email: {enabled: true, passwordRequired: true}}, emailPrivacyConfig: {enableImprovedEmailPrivacy: true},
      recaptchaConfig: {recaptchaKeys: [{type: 'WEB', key}]}},
    auth: {name: service('identitytoolkit')}, firestore: {name: service('firestore')},
    hosting: {name: 'sites/' + target.project + '/channels/live', release: {type: 'DEPLOY',
      version: {status: 'FINALIZED', name: 'sites/' + target.project + '/versions/abc123'}}},
    now: Date.parse(end), approve: true,
  };
  async function send(method, url, body, kind) {
    calls.push({method, url, body, kind});
    if (method === 'POST' && url === policy && kind === 'read') return ok(data.iam);
    if (method === 'PATCH') {
      writes.push({url, body, kind});
      if (data.fault) return data.fault();
      const field = Object.keys(routes).find(k => routes[k] === url.split('?')[0]);
      if (field === 'email') Object.assign(data.email.recaptchaConfig, body.recaptchaConfig);
      else Object.assign(data[field], body);
      return ok(data[field]);
    }
    if (method !== 'GET' || body !== undefined || kind !== 'read') throw Error('unexpected-transport');
    if (url === hosting) return ok(data.hosting);
    for (const [field, route] of Object.entries(routes)) if (url === route) return ok(data[field]);
    const path = new URL(url).pathname;
    if (path.endsWith('/timeSeries')) return ok(data.metrics ?? {});
    if (path.endsWith('/metricDescriptors')) {
      const rows = [['services/verification_count', 'Service'], ['resources/verification_count', 'Resource'],
        ['services/verdict_count', 'Instance']];
      return ok({metricDescriptors: rows.map(([suffix, type]) => ({type: prefix + suffix, metricKind: 'DELTA',
        valueType: 'INT64', monitoredResourceTypes: [prefix + type], labels: labels('result', 'security', 'app_id')}))});
    }
    if (path.includes('/metricDescriptors/')) return ok({type: path.split('/metricDescriptors/')[1], metricKind: 'DELTA',
      valueType: path.endsWith('risk_scores') ? 'DISTRIBUTION' : 'INT64'});
    if (path.includes('/monitoredResourceDescriptors/')) return ok({type: path.split('/monitoredResourceDescriptors/')[1],
      labels: labels('service_id', 'app_id')});
    if (/\/(defaultSupportedIdpConfigs|oauthIdpConfigs|inboundSamlConfigs|tenants|consumerQuotaMetrics)$/.test(path)) return ok({});
    if (path.endsWith('/recaptchaEnterpriseConfig')) return ok({name: project + '/apps/' + target.app + '/recaptchaEnterpriseConfig'});
    if (path.endsWith('/keys')) return ok({keys: [{name: key, webSettings: {integrationType: 'SCORE'}}]});
    if (path.endsWith('/billingInfo')) return ok({billingEnabled: true, billingAccountName: 'PRIVATE'});
    if (path.includes('/serviceAccounts/')) return {status: 404, body: {}};
    if (path.includes('/services/')) return ok({name: path.slice(4), state: 'ENABLED'});
    throw Error('unexpected-target');
  }
  const clock = () => data.now;
  const open = options => createNativeCloud({send, clock, operator: owner,
    authorizeChange: claim => { claims.push(claim); return data.approve; }, ...options});
  return {data, calls, writes, claims, open, clock};
}

test('native window uses only the target owner, exact masked PATCHes and reverse independent OFF', async () => {
  const f = fixture();
  let saved = null;
  const session = await f.open({recoveryOnly: false, authorizeChange: ({field, value, operator}) => {
    assert.deepEqual(saved.record.pending, {field, value});
    assert.equal(operator, digest(owner));
    assert.equal(f.calls.at(-1).url, routes[field]);
    assert.equal(f.calls.at(-2).url, policy);
    return true;
  }});
  assert.equal(session.operator, digest(owner));
  assert.equal(await session.cloud.verifyOperator(), session.operator);
  assert.deepEqual(Object.keys(session.cloud).sort(), ['appCheckDescriptors', 'hostingVersion', 'nativeInventory',
    'readMetrics', 'verifyMetricDescriptors', 'verifyOperator']);
  const result = await startNativeWindow({...session, live: true, runId: 'a'.repeat(32), clock: f.clock,
    store: {mirrored: true, assertOwned() {}, load: () => structuredClone(saved), save: row => {saved = structuredClone(row);}},
    control: () => ({userSteps: 0, stop: f.data.now > Date.parse(end) + 60000}),
    pause: async ms => { f.data.now += ms; },
    release: async () => ({sourceCommit: 'a'.repeat(40), ciRun: '1', artifactDigest: digest('web'),
      configDigest: digest('dev'), hostingVersion: await session.cloud.hostingVersion()})});
  assert.equal(result.reason, 'operator-stop');
  assert.equal(result.protectedStateMatched, true);
  assert.doesNotMatch(JSON.stringify(saved), /PRIVATE|pilot@|keys\/managed/);
  const email = value => ({url: routes.email + '?updateMask=recaptchaConfig.emailPasswordEnforcementState',
    body: {recaptchaConfig: {emailPasswordEnforcementState: value}}, kind: 'write'});
  const app = (field, value) => ({url: routes[field] + '?updateMask=enforcementMode',
    body: {name: f.data[field].name, enforcementMode: value}, kind: 'write'});
  assert.deepEqual(f.writes, [email('AUDIT'), app('auth', 'UNENFORCED'), app('firestore', 'UNENFORCED'),
    app('firestore', 'OFF'), app('auth', 'OFF'), email('OFF')]);
  assert.equal(f.calls.filter(c => c.url.includes('/timeSeries?')).length, 7);
  assert(f.calls.every(c => c.method === 'GET' || c.method === 'POST' && c.url === policy || c.method === 'PATCH'));
});

test('a session defaults to recovery only and never follows a stronger, unknown or mismatched state', async () => {
  const {open, data, writes, claims} = fixture();
  const {modes} = await open();
  await assert.rejects(modes.change('auth', 'UNENFORCED'), NativeChangeNotSent);
  await assert.rejects(modes.change('auth', 'OFF'), NativeChangeNotSent);
  for (const current of ['ENFORCED', 'AUDIT', 'unknown', null]) {
    data.auth.enforcementMode = current;
    await assert.rejects(modes.change('auth', 'OFF'), NativeChangeNotSent);
  }
  data.auth = {name: 'projects/other/services/identitytoolkit.googleapis.com', enforcementMode: 'UNENFORCED'};
  await assert.rejects(modes.change('auth', 'OFF'), NativeChangeNotSent);
  assert.deepEqual(claims, []);
  data.firestore.enforcementMode = 'UNENFORCED';
  await modes.change('firestore', 'OFF');
  assert.equal(writes.length, 1);
  assert.deepEqual(claims, [{field: 'firestore', value: 'OFF', operator: digest(owner)}]);
});

test('wrong field, same current mode, owner loss, conditional IAM or final STOP cannot dispatch', async () => {
  const {open, data, writes, claims} = fixture();
  const {modes} = await open({recoveryOnly: false});
  for (const [field, value] of [['__proto__', 'OFF'], ['phone', 'OFF'], ['email', 'ENFORCE'],
    ['auth', 'ENFORCED'], ['auth', 'AUDIT'], ['email', 'UNENFORCED'], ['firestore', 'OFF']]) {
    await assert.rejects(modes.change(field, value), NativeChangeNotSent);
  }
  data.email.recaptchaConfig.emailPasswordEnforcementState = 'AUDIT';
  await assert.rejects(modes.change('email', 'AUDIT'), NativeChangeNotSent);
  assert.deepEqual(claims, []);
  for (const approval of [false, null, undefined, 'true', 1]) {
    data.approve = approval;
    await assert.rejects(modes.change('auth', 'UNENFORCED'), NativeChangeNotSent);
  }
  data.approve = true;
  for (const binding of [{role: 'roles/editor', members: ['user:' + owner]}, {role: 'roles/owner', members: ['user:other']},
    {role: 'roles/owner', members: 'user:' + owner}, {role: 'roles/owner', members: ['user:' + owner], condition: {expression: 'true'}}]) {
    data.iam.bindings[0] = binding;
    await assert.rejects(modes.change('auth', 'UNENFORCED'), NativeChangeNotSent);
    await assert.rejects(open(), /native-owner-unproven/);
  }
  assert.equal(writes.length, 0);
});

test('ambiguous PATCH, even one throwing the special pre-dispatch error, stays unresolved without retry', async () => {
  for (const fault of [() => { throw new NativeChangeNotSent('PRIVATE'); },
    () => ({status: 503, body: {error: 'PRIVATE'}}), () => ok({error: 'PRIVATE'})]) {
    const {open, data, writes} = fixture();
    const {modes} = await open({recoveryOnly: false});
    data.fault = fault;
    const action = modes.change('auth', 'UNENFORCED');
    await assert.rejects(modes.change('email', 'AUDIT'), NativeChangeNotSent);
    await assert.rejects(action, e => !(e instanceof NativeChangeNotSent) && e.message === 'native-write-unconfirmed');
    assert.equal(writes.length, 1);
  }
});

test('credential preparation precedes owner, mode and synchronous STOP checks with no await before dispatch', async () => {
  for (const outcome of ['stop', 'drift', 'owner', 'refresh-failed', 'async', 'allow']) {
    const f = fixture();
    const events = [];
    let stop = false;
    const {modes} = await f.open({recoveryOnly: false, prepareWrite: async () => {
      await Promise.resolve();
      events.push('prepared');
      if (outcome === 'refresh-failed') throw Error('PRIVATE');
      if (outcome === 'drift') f.data.auth.enforcementMode = 'ENFORCED';
      if (outcome === 'stop') stop = true;
      return {operator: outcome === 'owner' ? 'other@example.test' : owner,
        dispatch: () => { events.push('sent'); return ok({}); }};
    }, authorizeChange: () => {
      events.push('checked');
      queueMicrotask(() => events.push('later'));
      return outcome === 'async' ? Promise.resolve(true) : !stop;
    }});
    const action = modes.change('auth', 'UNENFORCED');
    if (outcome === 'allow') {
      await action;
      assert.deepEqual(events, ['prepared', 'checked', 'sent', 'later']);
    } else {
      await assert.rejects(action, NativeChangeNotSent);
      assert.deepEqual(events, ['stop', 'async'].includes(outcome) ? ['prepared', 'checked', 'later'] : ['prepared']);
    }
  }
});

test('missing guard and incomplete inventory cannot authorize an observation', async () => {
  for (const edit of [data => delete data.email.blockingFunctions, data => (data.auth.enforcementMode = null),
    data => (data.firestore.name = service('identitytoolkit')), data => (data.email.subtype = 'FIREBASE_AUTH')]) {
    const f = fixture();
    edit(f.data);
    const {cloud} = await f.open();
    await assert.rejects(nativeAuditPlan(cloud, f.clock), /native-/);
    assert.equal(f.writes.length, 0);
  }
});

test('only the current DEV live channel can prove a finalized hosting version', async () => {
  const {data, calls, open} = fixture();
  const {cloud} = await open();
  assert.equal(await cloud.hostingVersion(), 'abc123');
  assert.equal(calls.at(-1).url, hosting);
  data.hosting.release.type = 'ROLLBACK';
  assert.equal(await cloud.hostingVersion(), 'abc123');
  for (const edit of [h => (h.name += '-preview'), h => (h.release.type = 'SITE_DISABLE'),
    h => (h.release.version.status = 'CREATED'), h => (h.release.version.name += '/other'),
    h => (h.release.version.name = 'sites/other/versions/abc123')]) {
    const prior = structuredClone(data.hosting);
    edit(data.hosting);
    await assert.rejects(cloud.hostingVersion(), /native-hosting-unproven/);
    data.hosting = prior;
  }
});

test('native metrics bind a single exact filter, DEV project, method and bounded UTC interval', async () => {
  const {data, calls, open} = fixture();
  const {cloud} = await open();
  const report = await nativeAuditReport(cloud.readMetrics, {start, end}, data.now);
  assert.equal(report.readOnly, true);
  const url = calls.at(-1).url;
  await cloud.readMetrics('GET', url + '&pageToken=a%2Bb%3D');
  const before = calls.length;
  for (const invalid of [url.replace(target.project, 'other'), url.replace('https://', 'https://user@'),
    url.replace('googleapis.com', 'googleapis.com:444'), url.replace('metric.type', 'metricXtype'),
    url + '&filter=extra', url + '&pageSize=100', url + '&key=PRIVATE', url + '#PRIVATE',
    url.replace(encodeURIComponent(start), '2026-12-21T11%3A00%3A00Z')]) {
    await assert.rejects(cloud.readMetrics('GET', invalid), /native-metrics-unproven/);
  }
  await assert.rejects(cloud.readMetrics('POST', url), /native-metrics-unproven/);
  assert.equal(before, calls.length);
  data.metrics = {executionErrors: [{message: 'PRIVATE'}]};
  await assert.rejects(cloud.readMetrics('GET', url), /native-metrics-unproven/);
});
