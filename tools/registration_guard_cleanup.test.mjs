import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest, registrationInstallationProof} from './registration_guard_transition.mjs';
import {makeRegistrationGuardSetupPlan} from './registration_guard_setup.mjs';
import * as originalWindow from './registration_guard_window.mjs';
import {normalizeRegistrationGuardAuth} from './registration_guard_auth_read.mjs';
import {createRegistrationGuardCloudAdapter, registrationGuardRuntimeEnvironment, registrationGuardDeploymentEnvironment,
  registrationGuardEnvironmentFile, guardBytesHash} from './registration_guard_cloud.mjs';
import {assertRegistrationGuardCleanupBinding, assertRegistrationGuardCleanupSources, assertRegistrationGuardCleanupJournal,
  createRegistrationGuardCleanupAdapter, runRegistrationGuardCleanup, registrationGuardCleanupOriginal,
  parseRegistrationGuardCleanupArguments, registrationGuardCleanupFailureReason} from './registration_guard_cleanup.mjs';

const clone = structuredClone;
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'registration-cleanup-')), directory = join(root, 'docs/local/registration-guard-window');mkdirSync(directory, {recursive: true});
  t.after(() => {assert.equal(dirname(root), resolve(tmpdir()));assert(root.startsWith(join(tmpdir(), 'registration-cleanup-')));rmSync(root, {recursive: true, force: true});});
  const start = 1700000000000, manifest = {projectId: 'shoutout-dev-46c81', sourceCommit: 'a'.repeat(40), files: {'index.js': guardBytesHash('export{}')}};
  const authData = {config: {name: 'projects/696035472864/config', subtype: 'IDENTITY_PLATFORM',
    signIn: {email: {enabled: true, passwordRequired: true}}, multiTenant: {}}, defaults: {}, oidc: {}, saml: {}, tenants: {}, observedAt: start};
  const release = {sourceCommit: 'a'.repeat(40), artifactDigest: digest(manifest), operatorDigest: 'c'.repeat(64), ciRun: '123'};
  const makePlan = (r, scopeId = 'dev-' + 'e'.repeat(32), at = start) => makeRegistrationGuardTransitionPlan({snapshot: {projectId: 'shoutout-dev-46c81', number: '696035472864', observedAt: at,
    emailMode: 'OFF', appCheckMode: 'OFF', protectedDigest: normalizeRegistrationGuardAuth({...authData, observedAt: at}).protectedDigest,
    providers: ['password'], hook: null, endpoint: null, installation: null},
  release: {sourceCommit: r.sourceCommit, artifactDigest: r.artifactDigest, operatorDigest: r.operatorDigest,
    ci: {headSha: r.sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: r.ciRun}},
  scopeId, keyFingerprint: 'f'.repeat(64), now: at, exclusiveAdministration: true});
  const plan = makePlan(release), beforeBody = {projectId: plan.target.projectId, functions: [], workers: [], jobs: [], hosting: 'synthetic', rules: {}}, before = {...beforeBody, digest: digest(beforeBody)};
  const setup = makeRegistrationGuardSetupPlan({release, baselineDigest: before.digest, nonce: '0'.repeat(32), now: start - 10000});
  const context = {runtimeAccount: 'registration-guard@shoutout-dev-46c81.iam.gserviceaccount.com', runtimeUniqueId: '123456789012345678901', secretVersion: '1'};
  const steps = {version: 1, planDigest: setup.digest, pending: null, receipts: ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access']
    .map(action => ({action, proof: action === 'account' ? {runtimeAccount: context.runtimeAccount, runtimeUniqueId: context.runtimeUniqueId} :
      action === 'version' ? {secretVersion: context.secretVersion, keyFingerprint: plan.policy.keyFingerprint} : {synthetic: true}}))};
  const readyBody = {version: 1, setupDigest: setup.digest, previousReleaseDigest: digest(release), release, checkedAt: start - 1000};
  const id = '1'.repeat(32), parentScope = 'dev-' + '2'.repeat(32), parentPlan = makePlan(release, parentScope, start - 3000), parentDigest = parentPlan.digest, referenceHash = '4'.repeat(64);
  const markerBody = {version: 1, id, parentFile: 'log-recovery.json', parentEnvelopeDigest: referenceHash, parentWindowDigest: parentDigest,
    parentScopeId: parentScope, parentWindowState: {version: 1, planDigest: parentDigest, operatorDigest: release.operatorDigest,
      lastObservedAt: start - 2000, closedAt: start - 2000},
    references: ['setup.json', 'pilot-input.json', 'log-recovery.json', parentScope + '.json', parentScope + '-workers.json', parentScope + '-watch.json']
      .sort().map(file => ({file, digest: referenceHash})), resourceDigest: digest({plan: setup, before, steps}), pilotInputDigest: referenceHash,
    releaseDigest: digest(release), preparedAt: start - 1000};
  const envelope = {version: 1, plan: setup, before, steps, readyRelease: {...readyBody, digest: digest(readyBody)},
    attempt: {...markerBody, digest: digest(markerBody)}, window: {plan, context, before: clone(before), clientReadyAt: null,
      previousRegistration: {plan: parentPlan, context: clone(context)}}};
  const expected = {attemptId: id, planDigest: plan.digest, setupDigest: setup.digest, ...release};
  const newProof = {sourceCommit: '5'.repeat(40), artifactDigest: '6'.repeat(64), operatorDigest: '7'.repeat(64), ciRun: '456', full: true};
  const oldProof = {...release, full: true}, write = (file, value) => writeFileSync(join(directory, file), JSON.stringify(value, null, 2));
  write('attempt-' + id + '.json', envelope);
  write('window.json', {version: 1, planDigest: plan.digest, operatorDigest: release.operatorDigest, lastObservedAt: start + 10, closedAt: null});
  write(plan.policy.scopeId + '.json', {version: 1, planDigest: plan.digest, stopped: true, closed: false,
    pending: {sequence: 2, command: 'stage', startedAt: start + 2}, receipts: [{sequence: 1, command: 'install', at: start + 1}]});
  const counters = {gates: 0, checks: 0, opened: 0, closed: 0, inspections: 0, sourceReads: 0, deployments: 0, removed: 0, mutations: [], sessionApply: []};
  const state = {now: plan.expiresAt + 1000, hook: null, emailMode: 'OFF', appCheckMode: 'OFF', projectId: plan.target.projectId,
    endpoint: {uri: plan.endpointUri, artifactDigest: release.artifactDigest, keyFingerprint: plan.policy.keyFingerprint, resources: plan.resources,
      policy: plan.policy, transport: 'https-with-sdk-blocking-verifier'},
    installation: {proof: registrationInstallationProof(plan), mode: 'paused', retired: false, unused: true}, drift: false, loss: null};
  const ports = {original: expected, clock: () => state.now, verify: async () => {
    counters.gates++;return {envelope: clone(envelope), plan, directory, newProof: clone(newProof), oldProof: clone(oldProof), manifest, originalWindow,
      check: async () => {counters.checks++;if (state.drift) throw Error('registration-cleanup-source-drift');},
      originalDeployment: {createRegistrationGuardDeployment({apply}) {return {async mutate(command) {
        if (command === 'stage') {counters.deployments++;assert.fail('staging must never be available to cleanup');}
        assert.equal(command, 'remove-endpoint');assert.equal(apply, true);counters.removed++;
        if (state.loss === 'before') throw Error('registration-deployment-unconfirmed');state.endpoint = null;
        if (state.loss === 'after') throw Error('registration-deployment-unconfirmed');
      } };}}};
  }, openSession: async options => {
    counters.opened++;counters.sessionApply.push(options.apply);
    return {send: async () => assert.fail('only the injected read adapter may access synthetic state'), installation: {
      inspectUnused: async () => clone(state.installation)}, close: async () => counters.closed++};
  }, createAdapter: ({deployment, authorize}) => ({consistency: 'exclusive-admin-window', windowDigest: plan.digest,
    async inspect(_, {command}) {
      counters.inspections++;counters.sourceReads++;
      const authOnly = command === 'detach';
      return {projectId: state.projectId, number: plan.target.number, observedAt: state.now, emailMode: state.emailMode, hook: state.hook,
        appCheckMode: authOnly ? null : state.appCheckMode, protectedDigest: plan.baseline.protectedDigest,
        providers: authOnly ? null : ['password'], providerInventoryComplete: !authOnly,
        endpoint: authOnly ? {observation: 'not-read-for-auth-detach'} : clone(state.endpoint),
        installation: authOnly ? {observation: 'not-read-for-auth-detach'} : clone(state.installation)};
    }, async mutate(command, active) {
      counters.mutations.push(command);await authorize(command, active);
      if (command === 'detach') state.hook = null;
      else if (command === 'pause') state.installation.mode = 'paused';
      else if (command === 'seal') state.installation.retired = true;
      else if (command === 'remove-endpoint') await deployment.mutate(command, active);
      else assert.fail('forward mutation is forbidden');
    }, prepare: async () => {counters.deployments++;assert.fail('worker/endpoint preparation is forbidden');}})};
  const options = {root, oldRoot: root, sourceCommit: newProof.sourceCommit, ciRun: newProof.ciRun, attemptId: id, planDigest: plan.digest, apply: true};
  const run = command => runRegistrationGuardCleanup({...options, command}, ports);
  return {root, directory, envelope, expected, plan, manifest, authData, context, newProof, oldProof, state, counters, ports, options, run, write,
    journal: () => JSON.parse(readFileSync(join(directory, plan.policy.scopeId + '.json'), 'utf8'))};
}
test('cleanup verifies the correction and original source independently without rebinding the old artifact/operator', () => {
  const expected = registrationGuardCleanupOriginal, options = {sourceCommit: 'a'.repeat(40), ciRun: '456'};
  const proof = {newProof: {...options, full: true, artifactDigest: 'a'.repeat(64), operatorDigest: 'b'.repeat(64)}, oldProof: {...expected, full: true}};
  assertRegistrationGuardCleanupSources(proof, options);
  for (const change of [x => x.newProof.sourceCommit = 'b'.repeat(40), x => x.newProof.ciRun = '999', x => x.newProof.full = false,
    x => x.oldProof.sourceCommit = 'b'.repeat(40), x => x.oldProof.operatorDigest = x.newProof.operatorDigest,
    x => x.oldProof.artifactDigest = x.newProof.artifactDigest, x => x.oldProof.ciRun = '999', x => x.oldProof.full = false]) {
    const bad = clone(proof);change(bad);assert.throws(() => assertRegistrationGuardCleanupSources(bad, options), /dual-source-proof/);
  }
});
test('client acceptance, context substitution, wrong plan and missing STOP cannot grant cleanup authority', t => {
  const f = fixture(t);assertRegistrationGuardCleanupBinding(f.envelope, f.options, f.expected);
  for (const change of [x => x.window.clientReadyAt = x.window.plan.createdAt + 1, x => x.window.context.secretVersion = '2',
    x => x.window.context.runtimeAccount = 'foreign@shoutout-dev-46c81.iam.gserviceaccount.com', x => x.window.plan.digest = '9'.repeat(64)]) {
    const bad = clone(f.envelope);change(bad);assert.throws(() => assertRegistrationGuardCleanupBinding(bad, f.options, f.expected));
  }
  const bad = f.journal();bad.stopped = false;assert.throws(() => assertRegistrationGuardCleanupJournal(bad, f.plan, 'reconcile-stage'), /journal/);
  bad.stopped = true;bad.pending.command = 'attach';assert.throws(() => assertRegistrationGuardCleanupJournal(bad, f.plan, 'reconcile-stage'), /stage/);
});
test('stopped expired stage is read-reconciled with zero deploys, cloud writes or forward preparation capability', async t => {
  const f = fixture(t), deadline = f.plan.expiresAt, result = await f.run('reconcile-stage');
  assert.equal(result.result.reconciled, true);assert.equal(result.originalOperatorDigest, f.oldProof.operatorDigest);
  assert.equal(result.cleanupOperatorDigest, f.newProof.operatorDigest);assert.notEqual(result.originalOperatorDigest, result.cleanupOperatorDigest);
  assert.deepEqual(f.counters.sessionApply, [false]);assert.equal(f.counters.deployments, 0);assert.equal(f.counters.removed, 0);assert.deepEqual(f.counters.mutations, []);
  assert.equal(f.journal().pending, null);assert.equal(f.journal().stopped, true);assert.equal(f.journal().receipts[1].reconciled, true);
  assert.equal(f.plan.expiresAt, deadline);assert(f.state.now > deadline);assert.equal(f.counters.closed, 1);
});
test('a lost local reconciliation response replays only the recorded receipt without re-running stage', async t => {
  const f = fixture(t);await f.run('reconcile-stage');const after = readFileSync(join(f.directory, f.plan.policy.scopeId + '.json'), 'utf8');
  const result = await f.run('reconcile-stage');assert.equal(result.result.replay, true);
  assert.equal(readFileSync(join(f.directory, f.plan.policy.scopeId + '.json'), 'utf8'), after);
  assert.equal(f.counters.deployments, 0);assert.equal(f.counters.removed, 0);assert.equal(f.journal().receipts.length, 2);
});
test('changed source proofs or handover stop cleanup before opening a mutating session', async t => {
  const f = fixture(t), verify = f.ports.verify;
  await assert.rejects(runRegistrationGuardCleanup({...f.options, command: 'reconcile-stage'}, {...f.ports, verify: async args => {
    const result = await verify(args);result.oldProof.artifactDigest = '9'.repeat(64);return result;
  }}), /dual-source-proof/);
  assert.equal(f.counters.opened, 0);
  f.state.drift = true;await assert.rejects(f.run('reconcile-stage'), /source-drift/);assert.equal(f.counters.opened, 0);
  f.state.drift = false;f.write(f.plan.policy.scopeId + '-steady.json', {phase: 'prepared'});
  await assert.rejects(f.run('reconcile-stage'), /handover/);assert.equal(f.counters.opened, 0);
});
test('wrong project, hook, paused mode, used scope or missing endpoint never acknowledges the pending stage', async t => {
  for (const change of [f => f.state.projectId = 'foreign', f => f.state.hook = f.plan.endpointUri,
    f => f.state.installation.mode = 'enforce', f => f.state.installation.unused = false,
    f => f.state.installation.retired = true, f => f.state.endpoint = null, f => f.state.endpoint.artifactDigest = '9'.repeat(64)]) {
    const f = fixture(t);change(f);await assert.rejects(f.run('reconcile-stage'));assert(f.journal().pending);
    assert.equal(f.counters.deployments, 0);assert.equal(f.counters.removed, 0);assert.deepEqual(f.counters.mutations, []);
  }
});
test('only explicit safety commands can withdraw and close the original expired plan', async t => {
  const f = fixture(t);await assert.rejects(f.run('detach'), /stage-not-reconciled/);await f.run('reconcile-stage');
  for (const command of ['detach', 'pause', 'seal', 'remove-endpoint']) await f.run(command);
  assert.equal(f.journal().stopped, true);assert.equal(f.journal().closed, true);assert.equal(f.journal().pending, null);
  assert.equal(f.state.installation.retired, true);assert.equal(f.state.installation.unused, true);assert.equal(f.state.endpoint, null);
  assert.equal(f.counters.removed, 1);assert.equal(f.counters.deployments, 0);assert(f.counters.mutations.every(command => ['seal', 'remove-endpoint'].includes(command)));
  const global = JSON.parse(readFileSync(join(f.directory, 'window.json'), 'utf8'));assert.equal(global.closedAt, f.state.now);
  assert(!existsSync(join(f.directory, f.plan.policy.scopeId + '-steady.json')));
});
test('real corrected cloud reader preserves not-read App Check during safety and completes the stopped cleanup', async t => {
  const f = fixture(t), modes = [], originalOpen = f.ports.openSession;let appCheckReads = 0;
  const target = f.plan.target, service = `projects/${target.number}/locations/${target.region}/services/registrationcreateguarddev`;
  const hashes = {...f.manifest.files, [`.env.${target.projectId}`]: guardBytesHash(registrationGuardEnvironmentFile(registrationGuardDeploymentEnvironment(f.plan, f.context)))};
  const send = async (method, url) => {
    assert.equal(method, 'GET', 'this paused/no-hook fixture never needs an Auth PATCH');const u = new URL(url);
    if (u.hostname === 'cloudfunctions.googleapis.com') return {status: f.state.endpoint ? 200 : 404, body: {
      name: `projects/${target.projectId}/locations/${target.region}/functions/registrationCreateGuardDev`, state: 'ACTIVE', environment: 'GEN_2',
      buildConfig: {runtime: 'nodejs22', entryPoint: 'registrationCreateGuardDev', source: {storageSource: {
        bucket: `gcf-v2-sources-${target.number}-${target.region}`, object: 'guard/function-source.zip', generation: '1'}}},
      serviceConfig: {availableCpu: '1', availableMemory: '256Mi', minInstanceCount: 0, maxInstanceCount: 1, maxInstanceRequestConcurrency: 1,
        timeoutSeconds: 7, serviceAccountEmail: f.context.runtimeAccount, ingressSettings: 'ALLOW_ALL', revision: 'guard-00001', service,
        environmentVariables: {...registrationGuardRuntimeEnvironment(f.plan, f.context), FUNCTION_REGION: target.region,
          EVENTARC_CLOUD_EVENT_SOURCE: `projects/${target.projectId}/locations/${target.region}/services/registrationCreateGuardDev`},
        secretEnvironmentVariables: [{key: 'SHOUTOUT_REGISTRATION_GUARD_KEY', secret: 'SHOUTOUT_REGISTRATION_GUARD_KEY', projectId: target.projectId, version: '1'}]}}};
    if (u.hostname === 'run.googleapis.com') return {status: 200, body: {bindings: [{role: 'roles/run.invoker', members: ['allUsers']}]}};
    if (u.hostname === 'iam.googleapis.com') return {status: 200, body: {email: f.context.runtimeAccount, uniqueId: f.context.runtimeUniqueId, projectId: target.projectId}};
    if (u.hostname === 'secretmanager.googleapis.com') return {status: 200, body: {
      name: `projects/${target.projectId}/secrets/SHOUTOUT_REGISTRATION_GUARD_KEY/versions/1`, state: 'ENABLED'}};
    if (u.hostname === 'storage.googleapis.com') return {status: 200, body: new Uint8Array([1])};
    if (u.hostname === 'firebaseappcheck.googleapis.com') {appCheckReads++;return {status: 200, body: {
      name: `projects/${target.number}/services/identitytoolkit.googleapis.com`, enforcementMode: 'OFF'}};}
    const key = {config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc', inboundSamlConfigs: 'saml', tenants: 'tenants'}[u.pathname.split('/').at(-1)];
    assert(key);return {status: 200, body: clone(f.authData[key])};
  };
  const ports = {...f.ports, openSession: async options => {
    const session = await originalOpen(options);return {...session, send, installation: {...session.installation,
      inspect: async () => clone(f.state.installation), mutate: async (command, plan) => {
        await options.authorizeDatabase(command, plan);f.counters.mutations.push(command);
        if (command === 'seal') f.state.installation.retired = true;else if (command !== 'pause') assert.fail(command);
      }}};
  }, createAdapter: options => {
    const base = createRegistrationGuardCloudAdapter({...options, archiveHashes: () => hashes});
    return {...base, async inspect(plan, context) {const result = await base.inspect(plan, context);modes.push([context.command, result.appCheckMode]);return result;}};
  }};
  for (const command of ['reconcile-stage', 'detach', 'pause', 'seal', 'remove-endpoint']) await runRegistrationGuardCleanup({...f.options, command}, ports);
  assert(modes.some(([command, mode]) => command === 'stage' && mode === 'OFF'));
  assert(modes.filter(([command]) => command !== 'stage').every(([, mode]) => mode === null));
  assert.equal(appCheckReads, 1);assert.equal(f.counters.deployments, 0);assert.equal(f.counters.removed, 1);assert.equal(f.journal().closed, true);
});
test('lost committed deletion acknowledgement is reconciled on restart and never sends a second delete', async t => {
  const f = fixture(t);await f.run('reconcile-stage');await f.run('seal');f.state.loss = 'after';
  await assert.rejects(f.run('remove-endpoint'), /deployment-unconfirmed/);assert.equal(f.journal().pending.command, 'remove-endpoint');
  f.state.loss = null;const result = await f.run('remove-endpoint');assert.equal(result.result.reconciled, true);
  assert.equal(f.counters.removed, 1);assert.equal(f.journal().pending, null);assert.equal(f.counters.deployments, 0);
  const bytes = readFileSync(join(f.directory, 'window.json'), 'utf8');f.state.now += 1000;
  const closed = await f.run('remove-endpoint');assert.equal(closed.result.closed, true);assert.equal(closed.result.replay, true);
  assert.equal(readFileSync(join(f.directory, 'window.json'), 'utf8'), bytes, 'a completed cleanup does not renew its closed timestamp');
  assert.equal(f.counters.removed, 1);
});
test('an uncertain uncommitted delete stays pending instead of being blindly retried', async t => {
  const f = fixture(t);await f.run('reconcile-stage');await f.run('seal');f.state.loss = 'before';
  await assert.rejects(f.run('remove-endpoint'), /deployment-unconfirmed/);f.state.loss = null;
  await assert.rejects(f.run('remove-endpoint'), /uncertain-operation/);
  assert.equal(f.counters.removed, 1);assert.equal(f.journal().pending.command, 'remove-endpoint');assert.equal(f.journal().stopped, true);
});
test('reconciliation capabilities cannot deploy or mutate even if a kernel accidentally asks', async t => {
  const f = fixture(t), calls = [];
  const adapter = createRegistrationGuardCleanupAdapter({plan: f.plan, command: 'reconcile-stage', check: async () => {},
    installation: {inspectUnused: async () => clone(f.state.installation)},
    base: {inspect: async () => ({}), mutate: async name => calls.push(name)}, clock: () => f.state.now});
  await assert.rejects(adapter.mutate('stage', f.plan), /mutation-forbidden/);await assert.rejects(adapter.prepare(), /deployment-forbidden/);assert.deepEqual(calls, []);
});
test('CLI has one original binding, no root/source proof override, and no forward commands', () => {
  const original = registrationGuardCleanupOriginal;
  const args = ['--source=' + 'a'.repeat(40), '--ci=456', '--old-root=' + resolve('build/releases/original'), '--attempt=' + original.attemptId,
    '--plan=' + original.planDigest, '--step=reconcile-stage', '--apply'];
  assert.equal(parseRegistrationGuardCleanupArguments(args).command, 'reconcile-stage');
  for (const value of ['--project=foreign', '--root=foreign', '--skip-proof', '--apply=false', '--step=stage', '--step=arm', '--step=attach']) {
    const next = args.filter(arg => !(value.startsWith('--step=') && arg.startsWith('--step=')));assert.throws(() => parseRegistrationGuardCleanupArguments([...next, value]), /arguments/);
  }
  assert.throws(() => parseRegistrationGuardCleanupArguments(args.filter(value => value !== '--apply')), /arguments/);
  assert.equal(registrationGuardCleanupFailureReason(Error('private secret provider payload')), 'registration-cleanup-unconfirmed');
});
