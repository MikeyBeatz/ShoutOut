import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve, join, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {registrationDevTarget as target, registrationDevResources} from '../functions/registration_guard_profile.js';
import {registrationGuardSecretName as secret} from '../functions/registration_guard_configuration.js';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest, RegistrationGuardNotSent, registrationInstallationProof, stepRegistrationGuardTransition} from './registration_guard_transition.mjs';
import {normalizeRegistrationGuardAuth} from './registration_guard_auth_read.mjs';
import {createRegistrationGuardAuthWriter} from './registration_guard_auth_write.mjs';
import {registrationGuardRuntimeEnvironment, registrationGuardDeploymentEnvironment, registrationGuardEnvironmentFile, guardBytesHash,
  registrationGuardArchiveHashes, assertRegistrationGuardSource, collectRegistrationGuardEndpoint, createRegistrationGuardCloudAdapter,
  createRegistrationGuardInstallationPort} from './registration_guard_cloud.mjs';
import {createRegistrationGuardTransport, collectRegistrationGuardReadiness} from './registration_guard_cloud_transport.mjs';
import {prepareRegistrationGuardDeployment, createRegistrationGuardDeployment, prepareRegistrationGuardMaintenanceArtifacts} from './registration_guard_deployment.mjs';
import {prepareFunctionArtifact, functionDependencyClosure} from './function_artifact.mjs';

const repository = fileURLToPath(new URL('..', import.meta.url)), clone = structuredClone, now = 1797537600000;
const config = () => ({config: {name: `projects/${target.number}/config`, subtype: 'IDENTITY_PLATFORM',
  signIn: {email: {enabled: true, passwordRequired: true}}, client: {apiKey: 'synthetic-private-key'}}, defaults: {}, oidc: {}, saml: {}, tenants: {}, observedAt: now});
function planFor(manifest) {
  const sourceCommit = manifest.sourceCommit;
  return makeRegistrationGuardTransitionPlan({snapshot: {...normalizeRegistrationGuardAuth(config()), appCheckMode: 'OFF', endpoint: null, installation: null},
    release: {sourceCommit, artifactDigest: digest(manifest), operatorDigest: 'c'.repeat(64),
      ci: {headSha: sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: '123'}},
    scopeId: 'dev-' + 'd'.repeat(32), keyFingerprint: 'e'.repeat(64), now, exclusiveAdministration: true});
}
const context = {runtimeAccount: `registration-guard@${target.projectId}.iam.gserviceaccount.com`, runtimeUniqueId: '123456789012345678901', secretVersion: '1'};
function fixture() {
  const manifest = {projectId: target.projectId, sourceCommit: 'a'.repeat(40), files: {'index.js': guardBytesHash('export{}')}};
  const plan = planFor(manifest), environment = registrationGuardRuntimeEnvironment(plan, context);
  const zipFiles = {'index.js': 'export{}', [`.env.${target.projectId}`]: registrationGuardEnvironmentFile(registrationGuardDeploymentEnvironment(plan, context))};
  const hashes = Object.fromEntries(Object.entries(zipFiles).map(([k, v]) => [k, guardBytesHash(v)]));
  const name = `projects/${target.projectId}/locations/${target.region}/functions/registrationCreateGuardDev`;
  const fn = {name, state: 'ACTIVE', environment: 'GEN_2', buildConfig: {runtime: 'nodejs22', entryPoint: 'registrationCreateGuardDev',
    source: {storageSource: {bucket: `gcf-v2-sources-${target.number}-${target.region}`, object: 'guard/function-source.zip', generation: '1'}}},
  serviceConfig: {availableCpu: '1', availableMemory: '256Mi', minInstanceCount: 0, maxInstanceCount: 1, maxInstanceRequestConcurrency: 1,
    timeoutSeconds: 7, serviceAccountEmail: context.runtimeAccount, ingressSettings: 'ALLOW_ALL', revision: 'guard-00001',
    service: `projects/${target.number}/locations/${target.region}/services/registrationcreateguarddev`, environmentVariables: environment,
    secretEnvironmentVariables: [{key: secret, secret, projectId: target.projectId, version: '1'}]}};
  const state = {fn, missing: false, iam: {bindings: [{role: 'roles/run.invoker', members: ['allUsers']}]},
    account: {email: context.runtimeAccount, uniqueId: context.runtimeUniqueId, projectId: target.projectId},
    secret: {name: `projects/${target.projectId}/secrets/${secret}/versions/1`, state: 'ENABLED'}};
  const seen = [], authData = config();
  const send = async (method, url) => {seen.push({method, url});assert.equal(method, 'GET');const u = new URL(url);
    if (u.hostname === 'cloudfunctions.googleapis.com') return {status: state.missing ? 404 : 200, body: state.fn};
    if (u.hostname === 'run.googleapis.com') return {status: 200, body: state.iam};
    if (u.hostname === 'iam.googleapis.com') return {status: 200, body: state.account};
    if (u.hostname === 'secretmanager.googleapis.com') return {status: 200, body: state.secret};
    if (u.hostname === 'storage.googleapis.com') return {status: 200, body: new Uint8Array([1])};
    if (u.hostname === 'firebaseappcheck.googleapis.com') return {status: 200, body: {name: `projects/${target.number}/services/identitytoolkit.googleapis.com`, enforcementMode: 'OFF'}};
    const key = {config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc', inboundSamlConfigs: 'saml', tenants: 'tenants'}[u.pathname.split('/').at(-1)];
    return {status: 200, body: authData[key]};
  };
  return {manifest, plan, context, hashes, zipFiles, state, seen, send,
    options: {send, plan, manifest, context, archiveHashes: () => hashes}};
}
test('endpoint proof reads actual runtime, identity, secret metadata, IAM and uploaded source bytes', async () => {
  const f = fixture(), result = await collectRegistrationGuardEndpoint(f.options);
  assert.deepEqual(result.endpoint.policy, f.plan.policy);assert.deepEqual(result.endpoint.resources, registrationDevResources);
  assert.equal(result.evidence.runtimeUniqueId, context.runtimeUniqueId);assert.equal(f.seen.length, 5);
  assert(f.seen.every(row => !row.url.includes(':access')));
  f.state.missing = true;assert.equal((await collectRegistrationGuardEndpoint(f.options)).endpoint, null);
});
test('complete endpoint proof accepts the exact optional SDK/platform metadata shape, including absent fields', async () => {
  const platformMetadata = {FUNCTION_REGION: target.region,
    EVENTARC_CLOUD_EVENT_SOURCE: `projects/${target.projectId}/locations/${target.region}/services/registrationCreateGuardDev`};
  for (const metadata of [{}, {FUNCTION_REGION: platformMetadata.FUNCTION_REGION},
    {EVENTARC_CLOUD_EVENT_SOURCE: platformMetadata.EVENTARC_CLOUD_EVENT_SOURCE}, platformMetadata]) {
    const f = fixture(), observed = f.state.fn.serviceConfig.environmentVariables;
    Object.assign(observed, {GCLOUD_PROJECT: target.projectId, GOOGLE_CLOUD_PROJECT: target.projectId,
      FIREBASE_CONFIG: JSON.stringify({projectId: target.projectId, storageBucket: `${target.projectId}.firebasestorage.app`}),
      FUNCTION_TARGET: 'registrationCreateGuardDev', FUNCTION_SIGNATURE_TYPE: 'http', LOG_EXECUTION_ID: 'true', ...metadata});
    // The deployed JSON is semantically equal even if its property order differs.
    const configuration = JSON.parse(observed.SHOUTOUT_REGISTRATION_GUARD_CONFIG);
    observed.SHOUTOUT_REGISTRATION_GUARD_CONFIG = JSON.stringify(Object.fromEntries(Object.entries(configuration).reverse()));
    const zip = execFileSync('python', ['-c',
      "import sys,io,json,zipfile;a=json.load(sys.stdin);b=io.BytesIO();z=zipfile.ZipFile(b,'w');[z.writestr(k,v) for k,v in a];z.close();sys.stdout.buffer.write(b.getvalue())"],
    {input: JSON.stringify(Object.entries(f.zipFiles)), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    const send = async (method, url) => {const response = await f.send(method, url);
      return new URL(url).hostname === 'storage.googleapis.com' ? {...response, body: zip} : response;};
    const result = await collectRegistrationGuardEndpoint({...f.options, send, archiveHashes: registrationGuardArchiveHashes});
    assert.deepEqual(result.endpoint.policy, f.plan.policy);assert.deepEqual(result.endpoint.resources, registrationDevResources);
    assert.equal(result.evidence.sourceDigest, digest(f.hashes));assert.equal(result.evidence.iamDigest, digest(f.state.iam));
    assert.equal(result.evidence.runtimeUniqueId, context.runtimeUniqueId);assert.equal(result.evidence.secretVersion, context.secretVersion);
    assert.deepEqual(f.seen.map(row => new URL(row.url).hostname).sort(), ['cloudfunctions.googleapis.com', 'iam.googleapis.com',
      'run.googleapis.com', 'secretmanager.googleapis.com', 'storage.googleapis.com'].sort());
    assert(f.seen.every(row => row.method === 'GET' && !row.url.includes(':access')));
  }
});
test('present platform metadata rejects empty, wrong, non-string and foreign values instead of treating them as absent', async () => {
  const source = `projects/${target.projectId}/locations/${target.region}/services/registrationCreateGuardDev`;
  const variants = [
    ...['', 'europe-west1', target.region + ' ', null, undefined, 0, true].map(FUNCTION_REGION => ({FUNCTION_REGION})),
    ...['', source.toLowerCase(), source + '/', source.replace(target.projectId, 'foreign'), source.replace(target.region, 'europe-west1'),
      null, undefined, 0, true].map(EVENTARC_CLOUD_EVENT_SOURCE => ({EVENTARC_CLOUD_EVENT_SOURCE})),
    {FUNCTION_REGION: target.region, EVENTARC_CLOUD_EVENT_SOURCE: source, UNKNOWN_PLATFORM_METADATA: 'synthetic-private-invalid'},
  ];
  for (const metadata of variants) {
    const f = fixture();Object.assign(f.state.fn.serviceConfig.environmentVariables, metadata);
    await assert.rejects(collectRegistrationGuardEndpoint(f.options), error => error.message === 'registration-cloud-endpoint-environment' &&
      !JSON.stringify(error).includes('synthetic-private'));
    assert.equal(f.seen.length, 1);
  }
});
test('allowed platform metadata never bypasses archive, IAM, resource, identity or pinned-secret proofs', async () => {
  for (const [change, reason] of [
    [f => {f.hashes['index.js'] = 'f'.repeat(64);}, 'source-bytes'],
    [f => {f.hashes['foreign.js'] = 'f'.repeat(64);}, 'source-file-set'],
    [f => {f.state.iam.bindings = [];}, 'endpoint-invoker'],
    [f => {f.state.fn.serviceConfig.maxInstanceCount = 2;}, 'endpoint-runtime'],
    [f => {f.state.account.uniqueId = '999999999999999999999';}, 'runtime-identity'],
    [f => {f.state.fn.serviceConfig.secretEnvironmentVariables[0].version = 'latest';}, 'endpoint-secret'],
  ]) {
    const f = fixture();Object.assign(f.state.fn.serviceConfig.environmentVariables, {FUNCTION_REGION: target.region,
      EVENTARC_CLOUD_EVENT_SOURCE: `projects/${target.projectId}/locations/${target.region}/services/registrationCreateGuardDev`});
    change(f);await assert.rejects(collectRegistrationGuardEndpoint(f.options), {message: 'registration-cloud-' + reason});
  }
});
for (const [label, change] of [
  ['source', f => f.hashes['index.js'] = 'f'.repeat(64)], ['extra module', f => f.hashes['extra.js'] = 'f'.repeat(64)],
  ['policy', f => {const env = f.state.fn.serviceConfig.environmentVariables;const cfg = JSON.parse(env.SHOUTOUT_REGISTRATION_GUARD_CONFIG);cfg.policy.scopeId = 'dev-' + 'f'.repeat(32);env.SHOUTOUT_REGISTRATION_GUARD_CONFIG = JSON.stringify(cfg);}],
  ['preload', f => f.state.fn.serviceConfig.environmentVariables.NODE_OPTIONS = '--import=extra.js'],
  ['Firebase project config', f => f.state.fn.serviceConfig.environmentVariables.FIREBASE_CONFIG = '{"projectId":"foreign"}'],
  ['malformed config', f => f.state.fn.serviceConfig.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_CONFIG = 'synthetic-private-invalid'],
  ['foreign target', f => f.state.fn.name = 'projects/foreign/locations/europe-west3/functions/registrationCreateGuardDev'],
  ['runtime', f => f.state.fn.serviceConfig.maxInstanceCount = 2], ['secret version', f => f.state.fn.serviceConfig.secretEnvironmentVariables[0].version = 'latest'],
  ['identity incarnation', f => f.state.account.uniqueId = '999999999999999999999'], ['invoker', f => f.state.iam.bindings = []],
  ['build override', f => f.state.fn.buildConfig.environmentVariables = {NODE_OPTIONS: '--import=extra.js'}],
]) test('endpoint rejects ' + label + ' before it can count as staged', async () => {
  const f = fixture();change(f);await assert.rejects(collectRegistrationGuardEndpoint(f.options), error => /^registration-cloud-/.test(error.message) && !error.message.includes('synthetic-private'));
});
test('actual ZIP parser hashes every member and rejects duplicates and traversal without extracting', () => {
  const f = fixture(), zip = files => execFileSync('python', ['-c',
    "import sys,io,json,zipfile;a=json.load(sys.stdin);b=io.BytesIO();z=zipfile.ZipFile(b,'w');[z.writestr(k,v) for k,v in a];z.close();sys.stdout.buffer.write(b.getvalue())"],
  {input: JSON.stringify(files), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
  assertRegistrationGuardSource(registrationGuardArchiveHashes(zip(Object.entries(f.zipFiles))), f.manifest, registrationGuardDeploymentEnvironment(f.plan, context));
  for (const files of [[['../escape', 'x']], [['same', 'x'], ['same', 'y']]]) assert.throws(() => registrationGuardArchiveHashes(zip(files)), /archive-invalid/);
  // Python normalizes native separators on Windows; craft the actual ZIP name
  // in both headers so the parser, not the fixture writer, sees a backslash.
  const backslash = new Uint8Array(zip([['back/slash', 'x']])).map(byte => byte === 47 ? 92 : byte);
  assert.throws(() => registrationGuardArchiveHashes(backslash), /archive-invalid/);
});
test('concrete adapter combines the complete Auth inventory and optional installation; restoration skips App Check', async () => {
  const f = fixture();let installed = null, writes = 0;
  const adapter = createRegistrationGuardCloudAdapter({...f.options, clock: () => now, authorize: async () => {},
    installation: {inspect: async () => installed, mutate: async () => writes++}, deployment: {mutate: async () => writes++}});
  const initial = await adapter.inspect(f.plan);assert.equal(initial.providers[0], 'password');assert.equal(initial.endpoint.policy.scopeId, f.plan.policy.scopeId);
  installed = {proof: registrationInstallationProof(f.plan), mode: 'paused', retired: false};
  f.seen.length = 0;const restored = await adapter.inspect(f.plan, {restoring: true});
  assert.equal(restored.providerInventoryComplete, false);assert.equal(restored.installation.mode, 'paused');
  assert(!f.seen.some(row => row.url.includes('firebaseappcheck')));assert.equal(writes, 0);
  const port = createRegistrationGuardInstallationPort({db: {projectId: target.projectId}});
  await assert.rejects(port.mutate('install', f.plan), RegistrationGuardNotSent);
  const denied = createRegistrationGuardInstallationPort({db: {projectId: target.projectId}, apply: true, authorize: async () => {throw Error('denied');}});
  await assert.rejects(denied.mutate('install', f.plan), RegistrationGuardNotSent);
});
test('owned Auth detach works during resource outages; unknown resources never authorize activation, deletion or reconciliation', async () => {
  const f = fixture(), authData = config();authData.config.blockingFunctions = {triggers: {beforeCreate: {functionUri: f.plan.endpointUri}, beforeSignIn: {functionUri: 'https://example.test/keep'}}};
  let journal = null, writes = 0;
  const send = async (method, url, body) => {
    assert.equal(new URL(url).hostname, 'identitytoolkit.googleapis.com', 'No dependency on failing resource APIs for detach');
    if (method === 'GET') return {status: 200, body: authData.config};
    assert.equal(method, 'PATCH');authData.config.blockingFunctions = clone(body.blockingFunctions);writes++;return {status: 200, body: {}};
  };
  const adapter = createRegistrationGuardCloudAdapter({...f.options, send, clock: () => now, authorize: async () => {},
    installation: {inspect: async () => {throw Error('offline');}, mutate: async () => {throw Error('unreachable');}}, deployment: {mutate: async () => {throw Error('unreachable');}}});
  const store = {load: async () => clone(journal), save: async value => journal = clone(value)};
  const step = command => stepRegistrationGuardTransition({plan: f.plan, adapter, store, command, clock: () => now});
  await step('detach');assert.equal(writes, 1);assert.equal(authData.config.blockingFunctions.triggers.beforeCreate, undefined);
  assert.equal(authData.config.blockingFunctions.triggers.beforeSignIn.functionUri, 'https://example.test/keep');
  journal.pending = {sequence: journal.receipts.length + 1, command: 'stage', startedAt: now};
  await assert.rejects(step('detach'), /pending-resource-unverified/);assert.equal(writes, 1);assert.equal(journal.pending.command, 'stage');
  await assert.rejects(step('remove-endpoint'), /offline|dependency/);
});
test('SDK artifact has a separate selector and pinned secret reference, without a self-referential static digest', t => {
  const root = mkdtempSync(join(tmpdir(), 'guard-deploy-'));t.after(() => rmSync(root, {recursive: true, force: true}));
  mkdirSync(join(root, 'functions'));
  for (const file of [...functionDependencyClosure('registration_guard_entry.js', file => readFileSync(resolve(repository, 'functions', file), 'utf8')), 'package.json', 'package-lock.json']) {
    writeFileSync(join(root, 'functions', file), readFileSync(resolve(repository, 'functions', file)));
  }
  const candidate = prepareFunctionArtifact(root, 'candidate', 'registration_guard_entry.js');
  const manifest = {projectId: target.projectId, sourceCommit: 'a'.repeat(40), entry: 'registration_guard_entry.js',
    files: Object.fromEntries([...candidate.files, 'package.json', 'package-lock.json'].map(file => [file, guardBytesHash(readFileSync(join(candidate.target, file)))]))};
  const plan = planFor(manifest), bundle = prepareRegistrationGuardDeployment({root, plan, manifest, context});
  assert.equal(bundle.selector, 'functions:registration-guard:registrationCreateGuardDev');
  const text = readFileSync(join(bundle.source, `.env.${target.projectId}`), 'utf8');
  assert(text.includes(`FIREBASE_SECRET_REF_${secret}='${secret}:1'`));assert(text.includes(plan.digest));
  const cli = createRequire(new URL('./package.json', import.meta.url));
  const build = cli('firebase-tools/lib/deploy/functions/build.js');
  assert.deepEqual(build.parseSecretRef(`${secret}:1`), {secretId: secret, version: '1'});
  let executed = 0;
  const disabled = createRegistrationGuardDeployment({root, manifest, context, exec: () => executed++});
  return (async () => {
    const packed = await cli('firebase-tools/lib/deploy/functions/prepareFunctionsUpload.js').prepareFunctionsUpload(root, bundle.source, {}, []);
    t.after(() => {assert(resolve(packed.pathToSource).startsWith(resolve(tmpdir()) + sep));rmSync(packed.pathToSource, {force: true});});
    assertRegistrationGuardSource(registrationGuardArchiveHashes(readFileSync(packed.pathToSource)), manifest, registrationGuardDeploymentEnvironment(plan, context));
    const sdkBuild = {params: [{type: 'secret', name: secret}], endpoints: {guard: {project: target.projectId, secretEnvironmentVariables: [{key: secret}]}}};
    build.applyEnvSecretBindingsToParams(sdkBuild.params, {[secret]: build.parseSecretRef(`${secret}:1`)});
    await build.applyEnvSecretBindingsToBuild(sdkBuild, {[secret]: build.parseSecretRef(`${secret}:1`)});
    assert.equal(sdkBuild.params[0].version, '1');assert.equal(sdkBuild.endpoints.guard.secretEnvironmentVariables[0].allowVersionPinning, true);
    await assert.rejects(disabled.mutate('stage', plan), RegistrationGuardNotSent);assert.equal(executed, 0);
    mkdirSync(join(root, 'tools/node_modules/firebase-tools/lib/bin'), {recursive: true});writeFileSync(join(root, 'tools/node_modules/firebase-tools/lib/bin/firebase.js'), '');
    mkdirSync(join(bundle.source, 'node_modules/firebase-functions'), {recursive: true});writeFileSync(join(bundle.source, 'node_modules/firebase-functions/package.json'), '{"version":"7.4.0"}');
    const active = createRegistrationGuardDeployment({root, manifest, context, apply: true, clock: () => now, authorize: async () => {},
      exec: (_, args) => {executed++;assert(args.includes(target.projectId));throw Error('synthetic lost CLI answer');}});
    await assert.rejects(active.mutate('stage', plan), error => error.message === 'registration-deployment-unconfirmed' && !(error instanceof RegistrationGuardNotSent));
    assert.equal(executed, 1);
    writeFileSync(join(bundle.source, 'foreign.js'), '');assert.throws(() => prepareRegistrationGuardDeployment({root, plan, manifest, context}), /directory-entry/);
    rmSync(join(bundle.source, 'foreign.js'));symlinkSync(candidate.target, join(bundle.source, 'linked'), 'junction');
    assert.throws(() => prepareRegistrationGuardDeployment({root, plan, manifest, context}), /directory-entry/);
  })();
});
test('maintenance preparation preserves existing switches, selectors and resources without exporting the request host', t => {
  const f = fixture(), root = mkdtempSync(join(tmpdir(), 'guard-worker-'));t.after(() => rmSync(root, {recursive: true, force: true}));
  mkdirSync(join(root, 'functions'));
  for (const file of [...functionDependencyClosure('account_deletion_dev.js', file => readFileSync(resolve(repository, 'functions', file), 'utf8')), 'package.json', 'package-lock.json']) {
    writeFileSync(join(root, 'functions', file), readFileSync(resolve(repository, 'functions', file)));
  }
  const workers = ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].map(name => ({name, state: 'ACTIVE', runtime: 'nodejs22',
    serviceConfig: {...f.state.fn.serviceConfig, secretEnvironmentVariables: [], timeoutSeconds: 60, environmentVariables: {SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active', SHOUTOUT_FEED_PHASE: 'active'}}}));
  const bundles = prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.plan, context, workers});
  assert.equal(bundles.length, 2);
  for (const bundle of bundles) {
    assert(!Object.hasOwn(bundle.hashes, 'registration_guard_entry.js'));assert(Object.hasOwn(bundle.hashes, 'registration_guard_configuration.js'));
    const text = readFileSync(join(bundle.source, `.env.${target.projectId}`), 'utf8');
    assert(text.includes("SHOUTOUT_ARCHIVE_RELEASE_PHASE='active'"));assert(text.includes("SHOUTOUT_REGISTRATION_GUARD_MAINTENANCE_ENABLED='true'"));
    assert(!text.includes('FIREBASE_SECRET_REF_'));assert.equal(bundle.selector, `functions:${bundle.name}`);
  }
  workers[0].serviceConfig.secretEnvironmentVariables = [{key: 'SHOUTOUT_ARCHIVE_IDENTITY_KEY', secret: 'SHOUTOUT_ARCHIVE_IDENTITY_KEY', projectId: target.projectId, version: '2'}];
  const pinned = prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.plan, context, workers});
  assert(readFileSync(join(pinned[0].source, `.env.${target.projectId}`), 'utf8').includes("FIREBASE_SECRET_REF_SHOUTOUT_ARCHIVE_IDENTITY_KEY='SHOUTOUT_ARCHIVE_IDENTITY_KEY:2'"));
  writeFileSync(join(pinned[0].source, '.env.local'), 'SHOUTOUT_ARCHIVE_RELEASE_PHASE=off');
  assert.throws(() => prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.plan, context, workers}), /worker-directory-entry/);
  rmSync(join(pinned[0].source, '.env.local'));
  workers[0].serviceConfig.timeoutSeconds = 15;
  assert.throws(() => prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.plan, context, workers}), /worker-resources/);
});
test('read transport restricts project/routes, disallows secret access and learns ZIP references only from Function metadata', async t => {
  const f = fixture(), calls = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost').searchParams.get('url');calls.push(url);
    res.setHeader('content-type', 'application/json');res.setHeader('date', new Date(now).toUTCString());res.end(JSON.stringify(f.state.fn));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));t.after(async () => {server.closeAllConnections();await new Promise(r => server.close(r));});
  const send = createRegistrationGuardTransport({token: async () => 'synthetic-token', clock: () => now,
    request: (url, options) => {assert.equal(options.redirect, 'error');assert.equal(options.headers.Authorization, 'Bearer synthetic-token');
      return fetch(`http://127.0.0.1:${server.address().port}/?url=${encodeURIComponent(url)}`, options);}});
  const source = f.state.fn.buildConfig.source.storageSource;
  const zip = `https://storage.googleapis.com/storage/v1/b/${source.bucket}/o/${encodeURIComponent(source.object)}?alt=media&generation=1`;
  for (const url of [zip, `https://secretmanager.googleapis.com/v1/projects/${target.projectId}/secrets/${secret}/versions/1:access`,
    'https://cloudfunctions.googleapis.com/v2/projects/foreign/locations/europe-west3/functions?pageSize=100',
    'https://example.test/', `https://identitytoolkit.googleapis.com/v1/projects/${target.projectId}/accounts:lookup`]) {
    await assert.rejects(send('GET', url), /registration-transport/);
  }
  assert.equal(calls.length, 0);
  await send('GET', `https://cloudfunctions.googleapis.com/v2/${f.state.fn.name}`);await send('GET', zip);assert.equal(calls.length, 2);
  await assert.rejects(send('PATCH', `https://identitytoolkit.googleapis.com/admin/v2/projects/${target.projectId}/config?updateMask=blockingFunctions`, {blockingFunctions: {}}), /read-only/);
});
test('transport errors, stale clocks and provider parser failures are bounded and redacted', async () => {
  for (const [request, expected] of [[async () => {throw Error('synthetic-sensitive');}, /request-failed/],
    [async () => new Response('{}', {headers: {date: new Date(now - 60001).toUTCString()}}), /server-clock/],
    [async () => new Response('synthetic-sensitive', {headers: {date: new Date(now).toUTCString()}}), /metadata-invalid-json/]]) {
    const send = createRegistrationGuardTransport({token: async () => '', clock: () => now, request});
    await assert.rejects(send('GET', `https://cloudfunctions.googleapis.com/v2/projects/${target.projectId}/locations/europe-west3/functions?pageSize=100`), error => expected.test(error.message) && !error.message.includes('sensitive'));
  }
});
test('transport exposes bounded Retry-After only for reads and never retries a request itself', async () => {
  const url = `https://cloudfunctions.googleapis.com/v2/projects/${target.projectId}/locations/europe-west3/functions?pageSize=100`;
  for (const [retry, expected] of [['45', 45000], [new Date(now + 60000).toUTCString(), 60000], ['private arbitrary text', undefined], ['999999999', undefined]]) {
    let requests = 0;
    const send = createRegistrationGuardTransport({token: async () => '', clock: () => now, request: async () => {
      requests++;return new Response('{}', {status: 429, headers: {date: new Date(now).toUTCString(), 'retry-after': retry}});
    }});
    const result = await send('GET', url);assert.equal(result.retryAfterMs, expected);assert.equal(requests, 1);
  }
  const send = createRegistrationGuardTransport({token: async () => '', clock: () => now, apply: true, authorizeWrite: async () => {},
    request: async () => new Response('{}', {status: 503, headers: {date: new Date(now).toUTCString(), 'retry-after': '30'}})});
  const result = await send('PATCH', `https://identitytoolkit.googleapis.com/admin/v2/projects/${target.projectId}/config?updateMask=blockingFunctions`, {blockingFunctions: {}});
  assert.equal(result.retryAfterMs, undefined);
});
test('Auth changes or expiry during worker authorization waiting cancel the unsent PATCH', async () => {
  for (const change of [
    state => state.data.config.passwordPolicyConfig = {passwordPolicyEnforcementState: 'ENFORCE'},
    state => state.data.config.blockingFunctions = {triggers: {beforeCreate: {functionUri: 'https://foreign.invalid/guard'}}},
    state => state.data.defaults.defaultSupportedIdpConfigs = [{name: `projects/${target.number}/defaultSupportedIdpConfigs/google.com`, enabled: true}],
    state => state.at = state.plan.expiresAt,
  ]) {
    const f = fixture(), state = {data: config(), at: now, plan: f.plan};let patches = 0, authorizations = 0;
    const expected = normalizeRegistrationGuardAuth(state.data), writer = createRegistrationGuardAuthWriter({clock: () => state.at,
      authorize: async () => {authorizations++;state.at += 90000;change(state);}, send: async (method, url) => {
        if (method === 'PATCH') {patches++;assert.fail('preflight must cancel before a changed Auth request is sent');}
        assert.equal(method, 'GET');const key = {config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc',
          inboundSamlConfigs: 'saml', tenants: 'tenants'}[new URL(url).pathname.split('/').at(-1)];
        return {status: 200, body: clone(state.data[key])};
      }});
    await assert.rejects(writer.mutate('attach', f.plan, expected), error => error instanceof RegistrationGuardNotSent && /auth-drift|expired-or-clock/.test(error.message));
    assert.equal(authorizations, 1);assert.equal(patches, 0);
  }
});
test('unchanged Auth after a bounded authorization wait is freshly read and patched exactly once', async () => {
  const f = fixture(), data = config(), calls = [];let at = now;
  const expected = normalizeRegistrationGuardAuth(data), writer = createRegistrationGuardAuthWriter({clock: () => at,
    authorize: async () => {at += 90000;}, send: async (method, url, body) => {
      calls.push({method, url});
      if (method === 'PATCH') {data.config.blockingFunctions = clone(body.blockingFunctions);return {status: 200, body: {}};}
      const key = {config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc', inboundSamlConfigs: 'saml', tenants: 'tenants'}[new URL(url).pathname.split('/').at(-1)];
      return {status: 200, body: clone(data[key])};
    }});
  assert.equal((await writer.mutate('attach', f.plan, expected)).changed, true);
  assert.equal(calls.filter(row => row.method === 'PATCH').length, 1);
  const beforePatch = calls.slice(0, calls.findIndex(row => row.method === 'PATCH'));
  assert.equal(beforePatch.filter(row => row.url.endsWith('/config')).length, 2);
});
test('expired emergency Auth detach still uses only config reads, preserving unrelated settings without provider access', async () => {
  const f = fixture(), data = config();data.config.blockingFunctions = {triggers: {beforeCreate: {functionUri: f.plan.endpointUri},
    beforeSignIn: {functionUri: 'https://example.test/keep'}}, forwardInboundCredentials: {accessToken: true}};
  const expected = normalizeRegistrationGuardAuth(data), calls = [];let at = f.plan.expiresAt + 1000;
  const writer = createRegistrationGuardAuthWriter({clock: () => at, authorize: async () => {at += 90000;}, send: async (method, url, body) => {
    calls.push({method, url});
    if (method === 'PATCH') {data.config.blockingFunctions = clone(body.blockingFunctions);return {status: 200, body: {}};}
    assert.equal(method, 'GET');assert(url.endsWith('/config'), 'restoration must not depend on unavailable provider inventory');
    return {status: 200, body: clone(data.config)};
  }});
  assert.equal((await writer.mutate('detach', f.plan, expected)).changed, true);assert.equal(calls.filter(row => row.method === 'PATCH').length, 1);
  assert.equal(data.config.blockingFunctions.triggers.beforeCreate, undefined);
  assert.equal(data.config.blockingFunctions.triggers.beforeSignIn.functionUri, 'https://example.test/keep');
  assert.deepEqual(data.config.blockingFunctions.forwardInboundCredentials, {accessToken: true});
});
test('real local HTTP detach preserves unrelated triggers and reconciles a lost response without a second PATCH', async t => {
  const f = fixture(), authData = config();let writes = 0, journal = null;
  authData.config.blockingFunctions = {triggers: {beforeCreate: {functionUri: f.plan.endpointUri}, beforeSignIn: {functionUri: 'https://example.test/keep'}}};
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');res.setHeader('date', new Date(now).toUTCString());
    if (req.method === 'PATCH') {let text = '';for await (const chunk of req) text += chunk;
      authData.config.blockingFunctions = JSON.parse(text).blockingFunctions;writes++;res.destroy();return;}
    assert.equal(req.method, 'GET');res.end(JSON.stringify(authData.config));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));t.after(async () => {server.closeAllConnections();await new Promise(r => server.close(r));});
  const send = createRegistrationGuardTransport({token: async () => 'synthetic', apply: true, authorizeWrite: async () => {}, clock: () => now,
    request: (url, options) => {const uri = new URL(url);assert.equal(uri.hostname, 'identitytoolkit.googleapis.com');
      return fetch(`http://127.0.0.1:${server.address().port}${uri.pathname}${uri.search}`, options);}});
  const adapter = createRegistrationGuardCloudAdapter({...f.options, send, authorize: async () => {}, clock: () => now,
    installation: {inspect: async () => {throw Error('offline');}}, deployment: {}});
  const store = {load: async () => clone(journal), save: async value => journal = clone(value)};
  const step = () => stepRegistrationGuardTransition({plan: f.plan, adapter, store, command: 'detach', clock: () => now});
  await assert.rejects(step(), /mutation-unconfirmed/);assert.equal(journal.pending.command, 'detach');
  assert.equal((await step()).reconciled, true);assert.equal(writes, 1);
  assert.equal(authData.config.blockingFunctions.triggers.beforeSignIn.functionUri, 'https://example.test/keep');
});
test('readiness inventory never persists arbitrary runtime configuration or contact/provider credentials', async () => {
  const f = fixture();
  const send = async (method, url) => {
    if (url.includes('cloudfunctions')) return {status: 200, body: {functions: [f.state.fn]}};
    if (url.includes('iam.googleapis')) return {status: 200, body: {accounts: [f.state.account]}};
    if (url.includes('secretmanager')) return {status: 404, body: {}};
    return f.send(method, url);
  };
  const result = await collectRegistrationGuardReadiness(send, () => now);
  assert.equal(result.guardSecretPresent, false);assert.equal(result.functions.length, 1);assert(!JSON.stringify(result).includes('synthetic-private-key'));
  assert(!JSON.stringify(result).includes('SHOUTOUT_REGISTRATION_GUARD_CONFIG'));
});
