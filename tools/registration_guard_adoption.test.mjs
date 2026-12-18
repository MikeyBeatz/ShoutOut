import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {registrationGuardPreservedWorkerEnvironment, prepareRegistrationGuardMaintenanceArtifacts} from './registration_guard_deployment.mjs';
import {registrationGuardRuntimeConfiguration, registrationGuardRuntimeEnvironment} from './registration_guard_cloud.mjs';
import {registrationGuardEnvironment as fields} from '../functions/registration_guard_configuration.js';
import {makeRegistrationGuardTransitionPlan, registrationTransitionDigest as digest} from './registration_guard_transition.mjs';

const projectId = 'shoutout-dev-46c81', number = '696035472864', region = 'europe-west3', start = 1700000000000;
const clone = structuredClone;
function plan({scope = '1', now = start, key = 'f'} = {}) {
  return makeRegistrationGuardTransitionPlan({now, exclusiveAdministration: true,
    snapshot: {projectId, number, observedAt: now, emailMode: 'OFF', appCheckMode: 'OFF', protectedDigest: 'a'.repeat(64),
      providers: ['password'], hook: null, endpoint: null, installation: null},
    release: {sourceCommit: 'b'.repeat(40), artifactDigest: 'c'.repeat(64), operatorDigest: 'd'.repeat(64),
      ci: {headSha: 'b'.repeat(40), status: 'completed', conclusion: 'success', full: true, runId: '123'}},
    scopeId: 'dev-' + scope.repeat(32), keyFingerprint: key.repeat(64)});
}
function fixture() {
  const previous = plan(), next = plan({scope: '2', now: start + 1801000});
  const context = {runtimeAccount: `shoutout-registration-guard@${projectId}.iam.gserviceaccount.com`,
    runtimeUniqueId: '123456789012345678901', secretVersion: '1'};
  const application = {SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active', SHOUTOUT_BUSINESS_PREMIUM: 'true', SHOUTOUT_NICKNAME_CAPABILITY: 'false'};
  const environment = {...application, ...registrationGuardRuntimeEnvironment(previous, context, {maintenance: true}), GCLOUD_PROJECT: projectId};
  const options = {environment, previousRegistration: {plan: previous, context}, plan: next, context};
  return {previous, next, context, application, environment, options};
}
function folder(t) {
  const root = mkdtempSync(join(tmpdir(), 'registration-adoption-'));
  t.after(() => {assert.equal(dirname(root), resolve(tmpdir()));assert(root.startsWith(join(tmpdir(), 'registration-adoption-')));rmSync(root, {recursive: true, force: true});});
  mkdirSync(join(root, 'functions'));
  writeFileSync(join(root, 'functions/account_deletion_dev.js'), 'export const preparedOnly = true;\n');
  writeFileSync(join(root, 'functions/package.json'), JSON.stringify({name: 'adoption-fixture', type: 'module', scripts: {test: 'must-not-copy'}}));
  writeFileSync(join(root, 'functions/package-lock.json'), JSON.stringify({name: 'adoption-fixture', lockfileVersion: 3}));
  return root;
}
function workers(environment) {
  return ['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].map(name => ({name, state: 'ACTIVE', runtime: 'nodejs22',
    serviceConfig: {availableCpu: '1', availableMemory: '256Mi', minInstanceCount: 0, maxInstanceCount: 1,
      maxInstanceRequestConcurrency: 1, timeoutSeconds: 60, environmentVariables: clone(environment), secretEnvironmentVariables: []}}));
}

test('ordinary preparation still preserves application switches and rejects any existing guard without explicit adoption', () => {
  const f = fixture();
  assert.deepEqual(registrationGuardPreservedWorkerEnvironment({environment: {...f.application, GCLOUD_PROJECT: projectId}}), f.application);
  assert.throws(() => registrationGuardPreservedWorkerEnvironment({environment: f.environment}), /worker-existing-guard/);
  for (const environment of [undefined, null, [], {...f.application, SHOUTOUT_OTHER: {invalid: true}}]) {
    assert.throws(() => registrationGuardPreservedWorkerEnvironment({environment}), /worker-environment/);
  }
});

test('explicit adoption strips only the two exact owned bindings without mutating either snapshot', () => {
  const f = fixture(), original = clone(f.options);
  assert.deepEqual(registrationGuardPreservedWorkerEnvironment(f.options), f.application);
  assert.deepEqual(f.options, original);
});

test('adoption rejects a missing, partial, disabled, malformed or unknown guard for either worker', () => {
  const f = fixture();
  for (const mutate of [x => delete x.environment[fields.config], x => delete x.environment[fields.maintenance],
    x => x.environment[fields.maintenance] = 'false', x => x.environment[fields.config] = '{bad',
    x => x.environment[fields.enabled] = 'false', x => x.environment.SHOUTOUT_REGISTRATION_GUARD_UNKNOWN = 'true',
    x => x.environment = clone(f.application)]) {
    const options = clone(f.options);mutate(options);assert.throws(() => registrationGuardPreservedWorkerEnvironment(options), /worker-previous-guard/);
  }
});

test('same key, runtime identity, secret version and a distinct later scope are mandatory for adoption', () => {
  const f = fixture();
  for (const mutate of [x => x.context = {...x.context, secretVersion: '2'},
    x => x.context = {...x.context, runtimeUniqueId: '223456789012345678901'},
    x => x.context = {...x.context, runtimeAccount: `another-runtime@${projectId}.iam.gserviceaccount.com`},
    x => x.plan = plan({scope: '1', now: start + 1801000}), x => x.plan = plan({scope: '2', now: start}),
    x => x.plan = plan({scope: '2', now: start + 1801000, key: 'e'}),
    x => x.previousRegistration = {...x.previousRegistration, ignoredAuthority: true},
    x => x.previousRegistration = null]) {
    const options = clone(f.options);mutate(options);assert.throws(() => registrationGuardPreservedWorkerEnvironment(options), /worker-previous-guard/);
  }
});

test('a different prior source, proof, policy or runtime configuration cannot be overwritten', () => {
  const f = fixture();
  for (const mutate of [x => x.proof.sourceCommit = '9'.repeat(40), x => x.proof.planDigest = '9'.repeat(64),
    x => x.policy.scopeId = 'dev-' + '9'.repeat(32), x => x.runtimeUniqueId = '223456789012345678901',
    x => x.secretVersion = '2', x => x.policy.global.limit = 200]) {
    const options = clone(f.options), config = registrationGuardRuntimeConfiguration(f.previous, f.context);
    mutate(config);options.environment[fields.config] = JSON.stringify(config);
    assert.throws(() => registrationGuardPreservedWorkerEnvironment(options), /worker-previous-guard/);
  }
});

test('artifact builder rebinds both known workers while retaining application switches and original snapshot hashes', t => {
  const f = fixture(), root = folder(t), rows = workers(f.environment), original = clone(rows);
  const prepared = prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.next, context: f.context, workers: rows, previousRegistration: f.options.previousRegistration});
  assert.equal(prepared.length, 2);
  for (const [index, bundle] of prepared.entries()) {
    const text = readFileSync(join(bundle.source, `.env.${projectId}`), 'utf8');
    const values = Object.fromEntries(text.trim().split('\n').map(line => {const at = line.indexOf('=');return [line.slice(0, at), line.slice(at + 2, -1)];}));
    assert.deepEqual(JSON.parse(values[fields.config]), registrationGuardRuntimeConfiguration(f.next, f.context));
    assert.equal(values[fields.maintenance], 'true');
    for (const [key, value] of Object.entries(f.application)) assert.equal(values[key], value);
    assert.equal(bundle.baselineDigest, digest(original[index]));
    assert.equal(JSON.parse(readFileSync(join(bundle.source, 'package.json'), 'utf8')).scripts, undefined);
  }
  assert.deepEqual(rows, original);
});

test('artifact preparation refuses cold/known mixtures and unbound existing workers without changing their snapshots', t => {
  const f = fixture(), root = folder(t);
  for (const change of [rows => {rows[1].serviceConfig.environmentVariables = clone(f.application);},
    rows => {rows[0].serviceConfig.environmentVariables.SHOUTOUT_REGISTRATION_GUARD_EXTRA = 'x';}]) {
    const rows = workers(f.environment);change(rows);const original = clone(rows);
    assert.throws(() => prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.next, context: f.context, workers: rows,
      previousRegistration: f.options.previousRegistration}), /worker-previous-guard/);
    assert.deepEqual(rows, original);
  }
  assert.throws(() => prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.next, context: f.context, workers: workers(f.environment)}), /worker-existing-guard/);
});

test('ordinary two-worker artifact preparation remains compatible without a previous registration binding', t => {
  const f = fixture(), root = folder(t), rows = workers(f.application);
  assert.equal(prepareRegistrationGuardMaintenanceArtifacts({root, plan: f.next, context: f.context, workers: rows}).length, 2);
});
