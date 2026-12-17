import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRegistrationGuardAuthReader, normalizeRegistrationGuardAuth} from './registration_guard_auth_read.mjs';
import {makeRegistrationGuardTransitionPlan, registrationInstallationProof, registrationTransitionDigest,
  validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';
import {runRegistrationGuardWindow, createRegistrationGuardWindowAdapter} from './registration_guard_window.mjs';

const target = {projectId: 'shoutout-dev-46c81', number: '696035472864'}, clone = structuredClone;
const data = () => ({config: {name: `projects/${target.number}/config`, subtype: 'IDENTITY_PLATFORM',
  signIn: {email: {enabled: true, passwordRequired: true}}, multiTenant: {}, client: {apiKey: 'synthetic-private-key'},
  blockingFunctions: {triggers: {beforeSignIn: {functionUri: 'https://example.test/keep'}}, forwardInboundCredentials: {accessToken: true}}},
defaults: {}, oidc: {}, saml: {}, tenants: {}, observedAt: 1700000000000});

async function fixture(t, {http = false} = {}) {
  const root = mkdtempSync(join(tmpdir(), 'guard-window-'));
  t.after(() => {assert.equal(dirname(root), resolve(tmpdir()));assert(root.startsWith(join(tmpdir(), 'guard-window-')));rmSync(root, {recursive: true, force: true});});
  const metadata = data(), calls = [];let now = metadata.observedAt, installation = null, endpoint = null, loss, onRead, hold, postChange;
  const route = path => ({config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc', inboundSamlConfigs: 'saml', tenants: 'tenants'})[new URL(path, 'https://example.test').pathname.split('/').at(-1)];
  const execute = async (method, url, body) => {
    calls.push({method, url, body: clone(body)});
    if (method === 'GET') {if (onRead) await onRead(route(url));return {status: 200, body: clone(metadata[route(url)])};}
    assert.equal(method, 'PATCH');assert(url.endsWith('/config?updateMask=blockingFunctions'));
    assert.deepEqual(Object.keys(body), ['blockingFunctions']);
    if (hold) await hold();
    if (loss === 'before') throw Error('uncertain-network');
    metadata.config.blockingFunctions = clone(body.blockingFunctions);
    if (postChange) postChange();
    if (loss === 'after') throw Error('lost-ack');
    return {status: 200, body: {}};
  };
  let send = execute, port;
  if (http) {
    const server = createServer(async (req, res) => {
      try {let text = '';for await (const chunk of req) text += chunk;
        if (req.url === '/_other') {res.writeHead(200, {'content-type': 'application/json'});res.end(JSON.stringify(await other()));return;}
        const result = await execute(req.method, req.url, text ? JSON.parse(text) : undefined);
        res.writeHead(result.status, {'content-type': 'application/json'});res.end(JSON.stringify(result.body));
      } catch {res.destroy();}
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
    t.after(async () => {server.closeAllConnections();await new Promise(r => server.close(r));});
    send = async (method, url, body) => {
      assert.equal(new URL(url).origin, 'https://identitytoolkit.googleapis.com');
      const path = new URL(url).pathname + new URL(url).search;
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {method,
        headers: {'content-type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {}), signal: AbortSignal.timeout(3000)});
      return {status: response.status, body: await response.json()};
    };
  }
  const inventory = normalizeRegistrationGuardAuth(metadata);
  const release = {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), operatorDigest: 'c'.repeat(64),
    ci: {headSha: 'a'.repeat(40), status: 'completed', conclusion: 'success', full: true, runId: '123'}};
  const plan = makeRegistrationGuardTransitionPlan({snapshot: {...inventory, appCheckMode: 'OFF', endpoint, installation}, release,
    scopeId: 'dev-' + 'd'.repeat(32), keyFingerprint: 'e'.repeat(64), exclusiveAdministration: true, now});
  const other = async () => ({...target, observedAt: now, appCheckMode: 'OFF', endpoint: clone(endpoint), installation: clone(installation)});
  const createAdapter = ({authorize}) => createRegistrationGuardWindowAdapter({plan, send, inspectOther: other, authorize, clock: () => now,
    mutateOther: async command => {
      if (command === 'install') installation = {proof: registrationInstallationProof(plan), mode: 'paused', retired: false};
      else if (command === 'stage') endpoint = {uri: plan.endpointUri, artifactDigest: release.artifactDigest,
        keyFingerprint: plan.policy.keyFingerprint, resources: clone(plan.resources), transport: 'https-with-sdk-blocking-verifier', policy: clone(plan.policy)};
      else if (command === 'arm') installation.mode = 'enforce';
      else if (command === 'pause') installation.mode = 'paused';
      else if (command === 'seal') installation.retired = true;
      else if (command === 'remove-endpoint') endpoint = null;
      else assert.fail(command);
    }});
  // This fixture has no GitHub/source tree. Only release verification is
  // replaced; separate tests exercise its real Git/artefact implementation.
  const verifyRelease = async ({plan}) => ({...plan.release, full: true});
  const step = command => runRegistrationGuardWindow({root, plan, command, createAdapter, verifyRelease, clock: () => now});
  const recover = command => runRegistrationGuardWindow({root, plan, command, createAdapter, verifyRelease, recover: true, clock: () => now});
  const journal = () => JSON.parse(readFileSync(join(root, 'docs', 'local', 'registration-guard-window', plan.policy.scopeId + '.json'), 'utf8'));
  return {root, plan, metadata, calls, send, step, recover, journal, createAdapter, verifyRelease, port, endpoint: () => endpoint, clock: () => now, advance: n => now += n,
    lose: value => loss = value, read: fn => onRead = fn, hold: fn => hold = fn, post: fn => postChange = fn,
    patches: () => calls.filter(c => c.method === 'PATCH')};
}
async function staged(f) {for (const c of ['install', 'stage', 'arm']) await f.step(c);}
async function cleanup(f) {for (const c of ['detach', 'pause', 'seal', 'remove-endpoint']) await f.step(c);}

test('disabled tenant evidence is explicit, never a successful empty list or a generic HTTP bypass', async () => {
  const value = {...data(), tenantStatus: 400, tenantError: 'INVALID_PROJECT_ID'};
  const observed = normalizeRegistrationGuardAuth(value);assert.equal(observed.tenantState, 'disabled-unlisted');assert.equal(observed.tenantCount, null);
  for (const change of [x => x.config.name = 'projects/foreign/config', x => x.config.multiTenant.allowTenants = true,
    x => delete x.config.multiTenant, x => x.config.multiTenant.allowTenants = null, x => x.tenantStatus = 403,
    x => x.tenantStatus = 404, x => x.tenantError = 'INVALID_PROJECT_ID: other', x => x.tenantError = 'PERMISSION_DENIED']) {
    const altered = clone(value);change(altered);assert.throws(() => normalizeRegistrationGuardAuth(altered));
  }
});
test('restoration reads only the bound project config and never claims provider/tenant coverage', async () => {
  const metadata = data(), seen = [];
  metadata.config.signIn.anonymous = {enabled: true};metadata.config.multiTenant.allowTenants = true;
  const reader = createRegistrationGuardAuthReader({clock: () => 1000, send: async (method, url) => {
    seen.push({method, url});assert(url.endsWith('/config'));return {status: 200, body: metadata.config};
  }});
  const result = await reader.inspect({restoring: true});assert.equal(seen.length, 1);
  assert.equal(result.providers, null);assert.equal(result.providerInventoryComplete, false);assert.equal(result.tenantCount, null);
  assert(!JSON.stringify(result).includes('synthetic-private-key'));
});
test('explicit v2 plan cannot be disguised as the old atomic model or moved to another operator', async t => {
  const f = await fixture(t);assert.equal(f.plan.schemaVersion, 2);
  for (const change of [p => p.schemaVersion = 1, p => p.administrativeWindow.operatorDigest = 'f'.repeat(64),
    p => p.administrativeWindow.acknowledgedAt++, p => p.administrativeWindow.mode = 'atomic']) {
    const altered = clone(f.plan);change(altered);const {digest: _, ...body} = altered;altered.digest = registrationTransitionDigest(body);
    assert.throws(() => validateRegistrationGuardTransitionPlan(altered));
  }
});
test('a stale release proof is refused before adapter construction or any Auth request', async t => {
  const f = await fixture(t);let factories = 0;
  await assert.rejects(runRegistrationGuardWindow({root: f.root, plan: f.plan, command: 'install', clock: f.clock,
    createAdapter: async () => {factories++;return {};}, verifyRelease: async () => ({...f.plan.release, full: false})}), /release-drift/);
  assert.equal(factories, 0);assert.equal(f.calls.length, 0);
});
test('a same-key endpoint using another counter scope cannot be attached', async t => {
  const f = await fixture(t);await staged(f);f.endpoint().policy.scopeId = 'dev-' + 'f'.repeat(32);
  await assert.rejects(f.step('attach'), /endpoint-drift/);assert.equal(f.patches().length, 0);
});
test('real local HTTP executes the complete journalled window, preserves unrelated settings, and closes it', async t => {
  const f = await fixture(t, {http: true}), original = clone(f.metadata.config);
  await staged(f);await f.step('attach');await f.step('attach');assert.equal(f.patches().length, 1);
  await cleanup(f);assert.equal(f.patches().length, 2);assert.equal(f.journal().closed, true);
  assert.deepEqual(f.metadata.config, original);
  assert.equal(JSON.parse(readFileSync(join(f.root, 'docs/local/registration-guard-window/window.json'))).closedAt, f.clock());
  await assert.rejects(f.step('attach'), /closed|stopped/);
});
test('lost HTTP acknowledgement after commit is reconciled on restart without another PATCH', async t => {
  const f = await fixture(t, {http: true});await staged(f);f.lose('after');await assert.rejects(f.step('attach'));
  assert.equal(f.journal().pending.command, 'attach');f.lose(null);
  assert.equal((await f.step('attach')).reconciled, true);assert.equal(f.patches().length, 1);await cleanup(f);
});
test('a killed real operator leaves durable locks/pending; dead-owner recovery only reconciles the late commit', {timeout: 20000}, async t => {
  const f = await fixture(t, {http: true});await staged(f);
  let release, reached, committed;
  const blocked = new Promise(r => release = r), entered = new Promise(r => reached = r), applied = new Promise(r => committed = r);
  f.hold(async () => {reached();await blocked;});f.post(() => committed());
  const moduleUrl = new URL('./registration_guard_window.mjs', import.meta.url).href;
  const script = `import {runRegistrationGuardWindow,createRegistrationGuardWindowAdapter} from ${JSON.stringify(moduleUrl)};
    const f=JSON.parse(process.env.REG_GUARD_FIXTURE);
    const read=async path=>{const r=await fetch('http://127.0.0.1:'+f.port+path);return r.json()};
    await runRegistrationGuardWindow({root:f.root,plan:f.plan,command:'attach',clock:()=>f.now,
      verifyRelease:async({plan})=>({...plan.release,full:true}),
      createAdapter:({authorize})=>createRegistrationGuardWindowAdapter({plan:f.plan,authorize,clock:()=>f.now,
        inspectOther:()=>read('/_other'),mutateOther:async()=>{throw Error('unexpected-mutation')},
        send:async(method,url,body)=>{const u=new URL(url);const r=await fetch('http://127.0.0.1:'+f.port+u.pathname+u.search,
          {method,headers:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,body:await r.json()}}})});`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {windowsHide: true,
    env: {...process.env, REG_GUARD_FIXTURE: JSON.stringify({root: f.root, plan: f.plan, now: f.clock(), port: f.port})}, stdio: ['ignore', 'pipe', 'pipe']});
  let errors = '';child.stderr.on('data', chunk => errors += chunk.toString());
  const exited = once(child, 'exit');t.after(() => {if (child.exitCode === null && child.signalCode === null) child.kill();release();});
  await Promise.race([entered, exited.then(() => {assert.fail('operator exited before pending PATCH: ' + errors);})]);
  assert.equal(f.journal().pending.command, 'attach');child.kill();await exited;
  release();await applied;f.hold(null);f.post(null);
  assert.equal((await f.recover('attach')).reconciled, true);assert.equal(f.patches().length, 1);
  await cleanup(f);
});
test('an uncertain uncommitted request is not retried or treated as detached before a late commit', async t => {
  const f = await fixture(t);await staged(f);f.lose('before');await assert.rejects(f.step('attach'), /uncertain-network/);f.lose(null);
  await assert.rejects(f.step('attach'), /uncertain-operation/);await assert.rejects(f.step('detach'), /unsettled/);
  assert.equal(f.patches().length, 1);f.metadata.config.blockingFunctions.triggers.beforeCreate = {functionUri: f.plan.endpointUri};
  await cleanup(f);assert.equal(f.journal().stopped, true);assert.equal(f.patches().length, 2);
});
test('two processes/plan journals share a single window lock and a different plan cannot interleave', async t => {
  const f = await fixture(t);await staged(f);
  let release, reached;const blocked = new Promise(r => release = r), entered = new Promise(r => reached = r);
  f.hold(async () => {reached();await blocked;});const first = f.step('attach');await entered;
  await assert.rejects(f.step('attach'), /already-locked/);release();await first;f.hold(null);
  const other = clone(f.plan);other.policy.scopeId = 'dev-' + 'f'.repeat(32);const {digest: _, ...body} = other;other.digest = registrationTransitionDigest(body);
  await assert.rejects(runRegistrationGuardWindow({root: f.root, plan: other, command: 'install', createAdapter: f.createAdapter, clock: f.clock}), /another-plan/);
  await cleanup(f);
});
test('expiry and STOP permit owned cleanup but never a new attach', async t => {
  for (const expired of [false, true]) {
    const f = await fixture(t);await staged(f);await f.step('attach');
    if (expired) f.advance(1800000);else await f.step('stop');
    await assert.rejects(f.step('attach'), /stopped/);await cleanup(f);assert.equal(f.patches().length, 2);
  }
});
test('an expired window that never sent a mutation closes without creating a scope or discarding STOP', async t => {
  const f = await fixture(t);f.advance(1800000);await assert.rejects(f.step('install'), /stopped/);
  assert.equal((await f.step('remove-endpoint')).emptyClosed, true);assert.equal(f.journal().closed, true);
  assert.equal(f.journal().stopped, true);assert.equal(f.journal().receipts.length, 0);assert.equal(f.patches().length, 0);
});
test('a foreign hook or changed policy found before sending cancels the journal and permits safe cleanup', async t => {
  const f = await fixture(t);await staged(f);let reads = 0;
  f.read(name => {if (name === 'config' && ++reads === 3) f.metadata.config.quota = {synthetic: 'changed'};});
  await assert.rejects(f.step('attach'), /not-sent/);assert.equal(f.patches().length, 0);
  assert.equal(f.journal().pending, null);assert.equal(f.journal().stopped, true);assert.equal(f.journal().receipts.at(-1).cancelledBeforeSend, true);
  f.read(null);await cleanup(f);assert.equal(f.metadata.config.quota.synthetic, 'changed');
});
test('a concurrent console change during PATCH is detected after sending, not presented as atomic exclusion', async t => {
  const f = await fixture(t);await staged(f);f.post(() => f.metadata.config.quota = {synthetic: 'foreign'});
  await assert.rejects(f.step('attach'), /unconfirmed-poststate/);assert.equal(f.journal().pending.command, 'attach');
  f.post(null);f.metadata.config.signIn.anonymous = {enabled: true};f.metadata.config.multiTenant.allowTenants = true;
  await cleanup(f);assert.equal(f.metadata.config.quota.synthetic, 'foreign');assert.equal(f.metadata.config.signIn.anonymous.enabled, true);
});
test('expiration during Auth preflight is a proved-unsent STOP, not an endlessly pending request', async t => {
  const f = await fixture(t);await staged(f);let reads = 0;
  f.read(name => {if (name === 'config' && ++reads === 3) f.advance(1800000);});
  await assert.rejects(f.step('attach'), /not-sent/);assert.equal(f.patches().length, 0);assert.equal(f.journal().pending, null);
  f.read(null);await cleanup(f);
});
