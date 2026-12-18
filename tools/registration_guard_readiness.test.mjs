import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {normalizeRegistrationGuardAuth, createRegistrationGuardAuthReader} from './registration_guard_auth_read.mjs';
import {prepareRegistrationGuardCandidate, verifyRegistrationGuardCandidateRelease} from './registration_guard_release.mjs';
import {functionDependencyClosure} from './function_artifact.mjs';
import {registrationCloudResponseBody} from './registration_protection_cloud.mjs';
import {prepareRegistrationGuardWindowPlan, verifyRegistrationGuardWindowRelease, runRegistrationGuardWindow} from './registration_guard_window.mjs';

const projectId = 'shoutout-dev-46c81', number = '696035472864', repository = resolve(fileURLToPath(new URL('..', import.meta.url)));
const clone = value => structuredClone(value);
function metadata() {
  return {config: {name: `projects/${number}/config`, subtype: 'IDENTITY_PLATFORM',
    signIn: {email: {enabled: true, passwordRequired: true}}, client: {apiKey: 'synthetic-api-key'},
    notification: {sendEmail: {smtp: {password: 'synthetic-mail-secret'}}}},
  defaults: {defaultSupportedIdpConfigs: [{name: `projects/${number}/defaultSupportedIdpConfigs/google.com`, enabled: true,
    clientSecret: 'synthetic-oauth-secret'}]}, oidc: {}, saml: {}, tenants: {}, observedAt: 1000};
}
test('complete read-only inventory reports only bindings, never contact or provider secrets', () => {
  const result = normalizeRegistrationGuardAuth(metadata());
  assert.deepEqual(result.providers, ['google.com', 'password']);assert.equal(result.hook, null);assert.equal(result.tenantCount, 0);
  const json = JSON.stringify(result);assert(!json.includes('synthetic-api-key'));assert(!json.includes('synthetic-mail-secret'));assert(!json.includes('synthetic-oauth-secret'));
});
test('intended create URI/update time are separated while unrelated or unknown policy fields remain guarded', () => {
  const data = metadata(), base = normalizeRegistrationGuardAuth(data);
  data.config.blockingFunctions = {triggers: {beforeCreate: {functionUri: `https://europe-west3-${projectId}.cloudfunctions.net/registrationCreateGuardDev`, updateTime: '2026-12-17T00:00:00Z'}}};
  const own = normalizeRegistrationGuardAuth(data);assert.equal(own.protectedDigest, base.protectedDigest);assert(own.hook);
  for (const change of [cfg => cfg.blockingFunctions.triggers.beforeCreate.futureOption = true,
    cfg => cfg.blockingFunctions.triggers.beforeSignIn = {functionUri: 'https://other.invalid'},
    cfg => cfg.blockingFunctions.forwardInboundCredentials = {accessToken: true}, cfg => cfg.futureSetting = {mode: 'strict'},
    cfg => cfg.recaptchaConfig = {emailPasswordEnforcementState: 'ENFORCE'}]) {
    const changed = clone(data);change(changed.config);assert.notEqual(normalizeRegistrationGuardAuth(changed).protectedDigest, base.protectedDigest);
  }
});
for (const [label, change] of [
  ['wrong project', x => x.config.name = 'projects/other/config'], ['basic auth', x => x.config.subtype = 'FIREBASE_AUTH'],
  ['phone', x => x.config.signIn.phoneNumber = {enabled: true}], ['anonymous', x => x.config.signIn.anonymous = {enabled: true}],
  ['signup disabled', x => x.config.client.permissions = {disabledUserSignup: true}], ['deletion disabled', x => x.config.client.permissions = {disabledUserDeletion: true}],
  ['paginated defaults', x => x.defaults.nextPageToken = 'next'], ['malformed list', x => x.oidc = {unrelated: []}],
  ['cross-project provider', x => x.defaults.defaultSupportedIdpConfigs[0].name = 'projects/other/defaultSupportedIdpConfigs/google.com'],
  ['enabled Apple', x => x.defaults.defaultSupportedIdpConfigs.push({name: `projects/${number}/defaultSupportedIdpConfigs/apple.com`, enabled: true})],
  ['enabled OIDC', x => x.oidc.oauthIdpConfigs = [{name: `projects/${number}/oauthIdpConfigs/oidc.test`, enabled: true}]],
  ['enabled SAML', x => x.saml.inboundSamlConfigs = [{name: `projects/${number}/inboundSamlConfigs/saml.test`, enabled: true}]],
  ['tenant', x => x.tenants.tenants = [{name: `projects/${number}/tenants/synthetic`}]],
  ['tenant creation', x => x.config.multiTenant = {allowTenants: true}], ['unsafe hook', x => x.config.blockingFunctions = {triggers: {beforeCreate: {functionUri: 'https://example.test/?token=synthetic'}}}],
]) test(`readiness refuses ${label} without claiming complete supported state`, () => {
  const data = metadata();change(data);assert.throws(() => normalizeRegistrationGuardAuth(data), /registration-auth-read/);
});
test('real local HTTP exercises all five GET routes and no mutation; latency is measured on completion', async t => {
  const data = metadata(), seen = [];let now = 1000;
  const mapping = {config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc', inboundSamlConfigs: 'saml', tenants: 'tenants'};
  const server = createServer((req, res) => {seen.push({method: req.method, url: req.url});res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(data[mapping[new URL(req.url, 'http://localhost').pathname.split('/').at(-1)]]));});
  await new Promise(r => server.listen(0, '127.0.0.1', r));t.after(async () => {server.closeAllConnections();await new Promise(r => server.close(r));});
  const reader = createRegistrationGuardAuthReader({clock: () => now, send: async (method, url) => {
    const target = new URL(url);assert.equal(method, 'GET');assert.equal(target.origin, 'https://identitytoolkit.googleapis.com');
    assert(target.pathname.startsWith(target.pathname.endsWith('/tenants') ? `/v2/projects/${projectId}/` : `/admin/v2/projects/${projectId}/`));
    const response = await fetch(`http://127.0.0.1:${server.address().port}${target.pathname}${target.search}`, {method});
    now += 10;return {status: response.status, body: await response.json()};
  }});
  const result = await reader.inspect();assert.equal(seen.length, 5);assert(seen.every(row => row.method === 'GET'));assert.equal(result.observedAt, 1050);
});
test('a failed or excessively delayed metadata read returns no partial inventory or provider body', async () => {
  await assert.rejects(createRegistrationGuardAuthReader({send: async () => ({status: 403, body: {secret: 'not-for-errors'}})}).inspect(), /metadata-http-403/);
  let now = 0;
  await assert.rejects(createRegistrationGuardAuthReader({clock: () => now, send: async () => {now += 60001;return {status: 200, body: {}};}}).inspect(), /stale-read/);
});

test('non-JSON provider errors never expose their raw response through a parser exception', () => {
  assert.deepEqual(registrationCloudResponseBody('<html>synthetic-sensitive-error</html>', 404), {});
  assert.throws(() => registrationCloudResponseBody('synthetic-sensitive-body', 200), error => error.message === 'metadata-invalid-json');
});

function repo(t, window = false) {
  const root = mkdtempSync(join(tmpdir(), 'registration-release-'));t.after(() => rmSync(root, {recursive: true, force: true}));
  mkdirSync(join(root, 'functions'));mkdirSync(join(root, '.github', 'workflows'), {recursive: true});
  const files = [...functionDependencyClosure('registration_guard_entry.js', name => readFileSync(join(repository, 'functions', name), 'utf8')), 'package.json', 'package-lock.json'];
  for (const file of files) writeFileSync(join(root, 'functions', file), readFileSync(join(repository, 'functions', file)));
  if (window) {
    mkdirSync(join(root, 'tools'));
    for (const file of ['registration_guard_window.mjs', 'registration_guard_auth_write.mjs', 'registration_guard_auth_read.mjs',
      'registration_guard_transition.mjs', 'registration_guard_release.mjs', 'registration_protection_journal.mjs', 'registration_protection_state.mjs', 'function_artifact.mjs',
      'registration_guard_cloud.mjs', 'registration_guard_cloud_transport.mjs', 'registration_guard_deployment.mjs', 'registration_protection_cloud.mjs',
      'registration_guard_setup.mjs', 'registration_guard_lifecycle.mjs', 'registration_guard_workers.mjs',
      'registration_guard_dev.mjs', 'registration_guard_worker_stage.mjs', 'registration_guard_cli.mjs', 'registration_guard_followup.mjs', 'registration_guard_log_recovery.mjs', 'feed_revision_drain.mjs']) {
      writeFileSync(join(root, 'tools', file), readFileSync(join(repository, 'tools', file)));
    }
    for (const file of ['registration_guard_maintenance.js', 'registration_guard_installation.js', 'shout_expiration.js', 'account_deletion_dev.js']) writeFileSync(join(root, 'functions', file), readFileSync(join(repository, 'functions', file)));
  }
  const workflow = readFileSync(join(repository, '.github', 'workflows', 'flutter.yml'), 'utf8');writeFileSync(join(root, '.github', 'workflows', 'flutter.yml'), workflow);
  writeFileSync(join(root, '.gitignore'), 'build/\ndocs/local/\n');
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8', windowsHide: true});
  git(['init', '-q']);git(['add', '.']);git(['-c', 'user.name=Local test', '-c', 'user.email=synthetic@example.test', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
  const head = git(['rev-parse', 'HEAD']).trim(), required = [...workflow.matchAll(/^      - name: (.+)\r?$/gm)].map(m => m[1].trim())
    .filter(name => name.startsWith('Test') || ['Analyze', 'Verify formatting', 'Lint Cloud Functions', 'Build web'].includes(name));
  const ci = {headSha: head, status: 'completed', conclusion: 'success', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123',
    jobs: [{steps: required.map(name => ({name, status: 'completed', conclusion: 'success'}))}]};
  const run = {path: '.github/workflows/flutter.yml', headSha: head};
  let duringCi;
  const exec = (command, args, options) => {if (command === 'synthetic-gh') {if (duringCi) duringCi();return JSON.stringify(args[0] === 'api' ? run : ci);}return execFileSync(command, args, options);};
  const bundle = prepareRegistrationGuardCandidate({root, exec});
  const verify = () => verifyRegistrationGuardCandidateRelease({root, sourceCommit: head, ciRun: '123', artifactDirectory: bundle.directory,
    manifestPath: bundle.manifestPath, exec, gh: 'synthetic-gh'});
  return {root, head, ci, run, verify, bundle, exec, duringCi: fn => duringCi = fn};
}

test('window preparation derives release/operator proof from real clean Git files and full CI, with an explicit human acknowledgement', async t => {
  const f = repo(t, true), inventory = normalizeRegistrationGuardAuth(metadata());
  const options = {root: f.root, exec: f.exec, gh: 'synthetic-gh', sourceCommit: f.head, ciRun: '123',
    artifactDirectory: f.bundle.directory, manifestPath: f.bundle.manifestPath, clock: () => 1000,
    inspect: async () => ({...inventory, appCheckMode: 'OFF', endpoint: null, installation: null}),
    scopeId: 'dev-' + 'f'.repeat(32), keyFingerprint: 'd'.repeat(64)};
  await assert.rejects(prepareRegistrationGuardWindowPlan(options), /ack-required/);
  const plan = await prepareRegistrationGuardWindowPlan({...options, exclusiveAdministration: true});
  assert.equal(plan.schemaVersion, 2);assert.equal(plan.release.sourceCommit, f.head);assert.equal(plan.release.ci.full, true);
  assert.match(plan.release.operatorDigest, /^[a-f0-9]{64}$/);
  const offline = verifyRegistrationGuardWindowRelease({root: f.root, plan, offline: true,
    exec: (command, args, options) => {assert.equal(command, 'git', 'Emergency source verification cannot depend on GitHub');return f.exec(command, args, options);}});
  assert.equal(offline.full, false);assert.equal(offline.operatorDigest, plan.release.operatorDigest);
  const altered = structuredClone(plan);altered.release.operatorDigest = 'e'.repeat(64);altered.administrativeWindow.operatorDigest = 'e'.repeat(64);
  const {digest: _, ...body} = altered;altered.digest = (await import('./registration_guard_transition.mjs')).registrationTransitionDigest(body);
  let factoryCalls = 0;
  await assert.rejects(runRegistrationGuardWindow({root: f.root, plan: altered, command: 'install', clock: () => 1000,
    createAdapter: async () => {factoryCalls++;return {};},
    verifyRelease: args => verifyRegistrationGuardWindowRelease({...args, exec: f.exec, gh: 'synthetic-gh'})}), /release-drift/);
  assert.equal(factoryCalls, 0);
  writeFileSync(join(f.root, 'tools', 'registration_guard_window.mjs'), 'changed');
  await assert.rejects(prepareRegistrationGuardWindowPlan({...options, exclusiveAdministration: true}), /clean-exact-source/);
});
test('gate compares real Git source and every actual dependency byte, and requires complete CI', t => {
  const f = repo(t), result = f.verify();assert.equal(result.sourceCommit, f.head);assert.equal(result.requiredChecks, 29);
  assert.equal(result.candidateVerified, true);assert.equal(result.deployable, false);
  assert(f.bundle.manifest.files['registration_guard_profile.js']);assert(!f.bundle.manifest.files['registration_guard_lab.js']);
});
test('a green documentation job, a different source or skipped full step cannot pass', t => {
  const f = repo(t), original = clone(f.ci);
  for (const change of [ci => ci.headSha = 'a'.repeat(40), ci => ci.status = 'in_progress', ci => ci.conclusion = 'failure',
    ci => ci.jobs[0].steps.find(s => s.name === 'Test').conclusion = 'skipped', ci => ci.jobs[0].steps = []]) {
    Object.assign(f.ci, clone(original));change(f.ci);assert.throws(f.verify, /complete-exact-ci/);
  }
  Object.assign(f.ci, clone(original));f.run.path = '.github/workflows/other.yml';
  assert.throws(f.verify, /complete-exact-ci/);
});
test('manifest tampering, extra files and changed module or dependency bytes refuse the candidate', t => {
  for (const change of [f => writeFileSync(join(f.bundle.directory, 'unexpected.js'), 'export{}'),
    f => writeFileSync(join(f.bundle.directory, 'registration_guard_dev_host.js'), 'export{}'),
    f => writeFileSync(join(f.bundle.directory, 'package-lock.json'), '{}'), f => {const m = f.bundle.manifest;m.deployable = true;writeFileSync(f.bundle.manifestPath, JSON.stringify(m));}]) {
    const f = repo(t);change(f);assert.throws(f.verify, /registration-release/);
  }
});
test('dirty source and mutation during the remote CI read are detected', t => {
  const f = repo(t);f.duringCi(() => writeFileSync(join(f.bundle.directory, 'registration_guard_profile.js'), 'changed'));
  assert.throws(f.verify, /artifact-source-bytes|gate-drift/);
  const other = repo(t);writeFileSync(join(other.root, 'functions', 'registration_guard_profile.js'), 'changed');assert.throws(other.verify, /clean-exact-source/);
});
test('a dangling manifest link is rejected before any external file could be created', t => {
  const f = repo(t), outside = join(f.root, 'must-not-write.json');rmSync(f.bundle.manifestPath);
  try {symlinkSync(outside, f.bundle.manifestPath);} catch (error) {if (error.code === 'EPERM') {t.skip('symlink permission unavailable');return;}throw error;}
  assert.throws(() => prepareRegistrationGuardCandidate({root: f.root}), /artifact-outside-build|ENOENT/);
});
