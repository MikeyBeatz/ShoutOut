import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeRegistrationGuardSetupPlan, createRegistrationGuardSetup, completeRegistrationGuardSetup, guardSetupUrls as urls,
  guardRole, guardRuntimeAccount, guardPermissions, registrationGuardSetupRoute, guardDatabaseCondition} from './registration_guard_setup.mjs';
import {createRegistrationGuardTransport, createRegistrationGuardDatabase} from './registration_guard_cloud_transport.mjs';
import {RegistrationGuardNotSent} from './registration_guard_transition.mjs';
const clone = structuredClone, now = 1797552000000;
test('real Firestore/OAuth SDK accepts the CLI adapter, caches/refreshes only in RAM and rejects expired tokens', async () => {
  let count = 0;const at = Date.now();
  const db = createRegistrationGuardDatabase({clock: () => at, getToken: async () => ({access_token: 'synthetic-' + ++count, expires_at: at + 3600000})});
  try {
    assert.equal(db.projectId, 'shoutout-dev-46c81');assert.equal(db.databaseId, '(default)');assert.equal(count, 0);
    const client = db._settings.authClient;
    assert.equal((await client.getAccessToken()).token, 'synthetic-1');assert.equal((await client.getAccessToken()).token, 'synthetic-1');
    client.credentials.expiry_date = Date.now() - 1;assert.equal((await client.getAccessToken()).token, 'synthetic-2');
  } finally {await db.terminate();}
  const expired = createRegistrationGuardDatabase({getToken: async () => ({access_token: 'synthetic-expired', expires_at: Date.now() - 1})});
  try {await assert.rejects(expired._settings.authClient.getAccessToken(), /expired-token/);} finally {await expired.terminate();}
});
function fixture() {
  const plan = makeRegistrationGuardSetupPlan({release: {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), operatorDigest: 'c'.repeat(64), ciRun: '123'}, baselineDigest: 'f'.repeat(64), nonce: 'd'.repeat(32), now});
  const resources = new Map(), policies = new Map([urls.projectPolicy, urls.account, urls.secret].map(url => [url, {etag: '1', version: 3,
    bindings: url === urls.projectPolicy ? [{role: 'roles/viewer', members: ['user:preserve@example.test']}] : []}]));
  const observedPolicy = policy => policy.bindings.length ? ({...clone(policy), version: policy.bindings.some(row => row.condition) ? 3 : 1}) : {etag: policy.etag};
  let state = null, loss, interference, calls = [], key, entropy = 0, inheritedActAs = false;
  const store = {load: async () => clone(state), save: async row => state = clone(row)};
  const send = async (method, url, body) => {
    assert(registrationGuardSetupRoute(method, url, body), 'request must match a concrete setup route');
    calls.push({method, url});
    if (url.endsWith(':getIamPolicy?options.requestedPolicyVersion=3')) {assert.equal(method, url.startsWith(urls.account) ? 'POST' : 'GET');return {status: 200, body: observedPolicy(policies.get(url.split(':getIamPolicy')[0]))};}
    if (url === urls.projectPolicy + ':getIamPolicy') return {status: 200, body: observedPolicy(policies.get(url.split(':getIamPolicy')[0]))};
    if (url.endsWith(':testIamPermissions')) return {status: 200, body: {permissions: inheritedActAs ? ['iam.serviceAccounts.actAs'] : []}};
    if (method === 'GET' && url.endsWith('/versions/1:access')) return {status: 200, body: {payload: {data: key}}};
    if (method === 'GET') return resources.has(url) ? {status: 200, body: clone(resources.get(url))} : {status: 404, body: {}};
    assert.equal(method, 'POST');assert(state?.pending, 'checkpoint must precede every mutation');
    let result;
    if (url === urls.roles) {result = {name: guardRole, ...clone(body.role)};resources.set(urls.role, result);}
    else if (url === urls.accounts) {result = {name: 'projects/shoutout-dev-46c81/serviceAccounts/' + guardRuntimeAccount,
      email: guardRuntimeAccount, projectId: 'shoutout-dev-46c81', uniqueId: '123456789012345678901', ...clone(body.serviceAccount)};resources.set(urls.account, result);}
    else if (url === urls.secrets) {result = {name: 'projects/shoutout-dev-46c81/secrets/SHOUTOUT_REGISTRATION_GUARD_KEY', ...clone(body)};resources.set(urls.secret, result);}
    else if (url === urls.secret + ':addVersion') {assert(!resources.has(urls.secret + '/versions/1'));key = body.payload.data;
      result = {name: 'projects/shoutout-dev-46c81/secrets/SHOUTOUT_REGISTRATION_GUARD_KEY/versions/1', state: 'ENABLED'};resources.set(urls.secret + '/versions/1', result);}
    else if (url.endsWith(':setIamPolicy')) {const target = url.split(':setIamPolicy')[0];assert.equal(body.policy.etag, policies.get(target).etag);
      result = {...clone(body.policy), etag: '2'};policies.set(target, result);if (interference) policies.get(target).bindings.push({role: 'roles/viewer', members: ['user:concurrent@example.test']});}
    else assert.fail(url);
    if (loss === url) {loss = null;throw Error('lost-ack');}return {status: 200, body: clone(result)};
  };
  const setup = createRegistrationGuardSetup({send, apply: true, authorize: async () => {}, operatorMember: 'user:owner@example.test', clock: () => now,
    entropy: () => {entropy++;return Buffer.alloc(32, 7);}});
  return {plan, resources, policies, store, send, setup, step: action => setup.step({plan, store, action}),
    journal: () => clone(state), calls: () => calls, key: () => key, entropy: () => entropy,
    lose: url => loss = url, interfere: () => interference = true, inheritActAs: () => inheritedActAs = true};
}
async function base(f) {for (const action of ['role', 'account', 'secret', 'version']) await f.step(action);}

test('the last step can be completed read-only when actAs already exists; no account policy write or secret recreation', async () => {
  const f = fixture();await base(f);await f.step('data-access');await f.step('secret-access');f.inheritActAs();
  const before = f.calls().filter(row => row.method === 'POST' && !row.url.endsWith(':testIamPermissions') && !row.url.endsWith(':getIamPolicy')).length;
  const port = createRegistrationGuardSetup({send: f.send, operatorMember: 'user:owner@example.test', clock: () => now});
  await completeRegistrationGuardSetup({plan: f.plan, store: f.store, port});
  assert.equal(f.journal().receipts.length, 7);assert.equal(f.journal().receipts.at(-1).proof.inheritedActAs, true);
  assert.equal(f.calls().filter(row => row.method === 'POST' && !row.url.endsWith(':testIamPermissions') && !row.url.endsWith(':getIamPolicy')).length, before);
  assert(!f.calls().some(row => row.url === urls.account + ':setIamPolicy'));
});

test('read-only completion cannot add an actAs grant if the current operator lacks it', async () => {
  const f = fixture();await base(f);await f.step('data-access');await f.step('secret-access');
  const port = createRegistrationGuardSetup({send: f.send, operatorMember: 'user:owner@example.test', clock: () => now});
  await assert.rejects(completeRegistrationGuardSetup({plan: f.plan, store: f.store, port}), RegistrationGuardNotSent);
  assert.equal(f.journal().receipts.length, 6);assert(!f.calls().some(row => row.url === urls.account + ':setIamPolicy'));
});

test('whole setup resumes its actual pending step after a lost later acknowledgement, without resending any mutation', async () => {
  for (const url of [urls.accounts, urls.secrets, urls.secret + ':addVersion', urls.projectPolicy + ':setIamPolicy', urls.secret + ':setIamPolicy', urls.account + ':setIamPolicy']) {
    const f = fixture(), options = {plan: f.plan, store: f.store, port: f.setup};f.lose(url);
    await assert.rejects(completeRegistrationGuardSetup(options), /lost-ack/);assert.ok(f.journal().pending);
    await completeRegistrationGuardSetup(options);assert.equal(f.journal().pending, null);assert.equal(f.journal().receipts.length, 7);
    assert.equal(f.calls().filter(row => row.method === 'POST' && row.url === url).length, 1);
  }
});
test('whole setup uses only the approved resources and exact minimal bindings, preserving unrelated IAM', async () => {
  const f = fixture();await base(f);for (const action of ['data-access', 'secret-access', 'actor-access']) await f.step(action);
  assert.deepEqual(f.resources.get(urls.role).includedPermissions, guardPermissions);
  const policy = f.policies.get(urls.projectPolicy);assert.deepEqual(policy.bindings[0], {role: 'roles/viewer', members: ['user:preserve@example.test']});
  assert.deepEqual(policy.bindings[1], {role: guardRole, members: ['serviceAccount:' + guardRuntimeAccount], condition: guardDatabaseCondition});
  assert.equal(f.entropy(), 1);assert.equal(f.journal().receipts.length, 7);
  const journal = JSON.stringify(f.journal()), encoded = Buffer.alloc(32, 7).toString('base64');
  assert(!journal.includes(encoded));assert(!journal.includes(f.key()));assert(!journal.includes('payload'));
  assert.equal(f.journal().receipts.find(row => row.action === 'version').proof.keyFingerprint, createHash('sha256').update(Buffer.alloc(32, 7)).digest('hex'));
});
for (const [action, url] of [['role', urls.roles], ['account', urls.accounts], ['secret', urls.secrets], ['version', urls.secret + ':addVersion'], ['data-access', urls.projectPolicy + ':setIamPolicy']]) {
  test('lost acknowledgement of ' + action + ' is observed, never resent', async () => {
    const f = fixture();for (const prior of ['role', 'account', 'secret', 'version', 'data-access']) {if (prior === action) break;await f.step(prior);}
    f.lose(url);await assert.rejects(f.step(action), /lost-ack/);assert.equal(f.journal().pending.action, action);
    const before = f.calls().filter(row => row.url === url && row.method === 'POST').length;
    await f.step(action);assert.equal(f.calls().filter(row => row.url === url && row.method === 'POST').length, before);
    assert.equal(f.journal().pending, null);assert.equal(f.journal().receipts.at(-1).reconciled, true);
    if (action === 'version') assert(f.calls().some(row => row.url.endsWith('/versions/1:access')));
  });
}
test('a foreign role or unexpectedly broadened runtime grant is never adopted or overwritten', async () => {
  const f = fixture();f.resources.set(urls.role, {name: guardRole, description: 'other project work', stage: 'GA', includedPermissions: guardPermissions});
  await assert.rejects(f.step('role'), /foreign-role/);assert(!f.calls().some(row => row.method === 'POST'));
  const other = fixture();await base(other);other.policies.get(urls.projectPolicy).bindings.push({role: 'roles/editor', members: ['serviceAccount:' + guardRuntimeAccount]});
  await assert.rejects(other.step('data-access'), /iam-unexpected-grant/);
});
test('concurrent IAM change after send remains pending and is not retried as a second grant', async () => {
  const f = fixture();await base(f);f.interfere();await assert.rejects(f.step('data-access'), /iam-unconfirmed/);
  await assert.rejects(f.step('data-access'), /iam-unconfirmed/);
  assert.equal(f.calls().filter(row => row.url.endsWith(':setIamPolicy')).length, 1);
});
test('disabled setup cannot create resources, and invalid project/release input is rejected', async () => {
  const f = fixture(), off = createRegistrationGuardSetup({send: f.send, operatorMember: 'user:owner@example.test', clock: () => now});
  await assert.rejects(off.step({plan: f.plan, store: f.store, action: 'role'}), RegistrationGuardNotSent);
  assert(!f.calls().some(row => row.method === 'POST'));assert.equal(f.journal(), null);
  const plan = {...f.plan, projectId: 'production'};await assert.rejects(off.step({plan, store: f.store, action: 'role'}), /plan/);
});
test('setup routes are separate/default off, reject foreign targets, and require authorization before secret recovery', async () => {
  let calls = 0;const request = async () => {calls++;return new Response('{}', {headers: {date: new Date(now).toUTCString()}});};
  const off = createRegistrationGuardTransport({token: async () => '', clock: () => now, request, setup: true});
  await assert.rejects(off('GET', urls.secret + '/versions/1:access'), /read-only/);assert.equal(calls, 0);
  await assert.rejects(off('GET', urls.secret.replace('shoutout-dev-46c81', 'foreign') + '/versions/1'), /route/);assert.equal(calls, 0);
  const ordinary = createRegistrationGuardTransport({token: async () => '', clock: () => now, request});
  await assert.rejects(ordinary('GET', urls.role), /route/);assert.equal(calls, 0);
  assert.equal(registrationGuardSetupRoute('GET', urls.account + ':getIamPolicy?options.requestedPolicyVersion=3'), null);
  assert.equal(registrationGuardSetupRoute('POST', urls.account + ':getIamPolicy?options.requestedPolicyVersion=3'), 'read');
});
