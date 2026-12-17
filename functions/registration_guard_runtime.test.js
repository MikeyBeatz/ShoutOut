import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createRegistrationGuardEntry} from './registration_guard_runtime.js';
import {readRegistrationRuntimeConfiguration, validateRegistrationRuntimeConfiguration} from './registration_guard_configuration.js';
import {registrationDevPolicy, registrationDevTarget} from './registration_guard_profile.js';

const key = Buffer.alloc(32, 7), config = {version: 1,
  policy: registrationDevPolicy({scopeId: 'dev-' + 'a'.repeat(32), keyFingerprint: createHash('sha256').update(key).digest('hex')}),
  proof: {sourceCommit: 'a'.repeat(40), artifactDigest: 'b'.repeat(64), planDigest: 'c'.repeat(64)},
  runtimeAccount: `registration-guard@${registrationDevTarget.projectId}.iam.gserviceaccount.com`, runtimeUniqueId: '123456789012345678901', secretVersion: '1'};
const env = () => ({GCLOUD_PROJECT: registrationDevTarget.projectId, SHOUTOUT_REGISTRATION_GUARD_ENABLED: 'true', SHOUTOUT_REGISTRATION_GUARD_CONFIG: JSON.stringify(config)});
const response = () => Object.assign(new EventEmitter(), {setHeader() {}, status(code) {this.code = code;return this;}, send(value) {this.value = value;return this;}});
test('default entry discovery is omitted, has no blocking trigger and never initializes or reads a secret', async () => {
  let touched = 0;
  const fn = createRegistrationGuardEntry({env: {}, secret: {name: 'S', value() {touched++;}}, db: () => {touched++;}});
  assert.equal(fn.__endpoint.omit, true);assert(fn.__endpoint.httpsTrigger);assert.equal(fn.__endpoint.blockingTrigger, undefined);
  const res = response();await fn(new EventEmitter(), res);assert.equal(res.code, 503);assert.equal(touched, 0);
});
test('enabled discovery uses only the secret reference; first request reads once, validates and reuses a warm host', async () => {
  let reads = 0, databases = 0, calls = 0;
  const fn = createRegistrationGuardEntry({env: env(), secret: {name: 'SHOUTOUT_REGISTRATION_GUARD_KEY', value() {reads++;return key.toString('base64');}},
    db: () => {databases++;return {};}, host: options => {assert.deepEqual(options.secret, key);return () => calls++;}});
  assert.equal(reads, 0);assert.equal(databases, 0);assert.equal(fn.__endpoint.omit, false);
  assert.equal(fn.__endpoint.serviceAccountEmail, config.runtimeAccount);assert.equal(fn.__endpoint.blockingTrigger, undefined);
  await fn(new EventEmitter(), response());await fn(new EventEmitter(), response());
  assert.equal(reads, 1);assert.equal(databases, 1);assert.equal(calls, 2);
});
test('malformed key yields a generic error, no database access or sensitive exception', async () => {
  let databases = 0;
  for (const encoded of ['synthetic-sensitive', key.toString('base64') + '\n']) {
    const fn = createRegistrationGuardEntry({env: env(), secret: {name: 'S', value: () => encoded}, db: () => databases++});
    const res = response();await fn(new EventEmitter(), res);assert.equal(res.code, 503);assert(!JSON.stringify(res.value).includes(encoded));
  }
  assert.equal(databases, 0);
});
test('runtime requires exact DEV policy/proof, numeric secret version, and separate maintenance opt-in', () => {
  assert.equal(readRegistrationRuntimeConfiguration(env(), {maintenance: true}).enabled, false);
  for (const patch of [{GCLOUD_PROJECT: 'other'}, {FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099'}, {FIREBASE_DEBUG_MODE: 'true'}, {SHOUTOUT_REGISTRATION_GUARD_CONFIG: 'invalid'}]) {
    assert.throws(() => readRegistrationRuntimeConfiguration({...env(), ...patch}));
  }
  for (const change of [x => x.secretVersion = 'latest', x => x.secretVersion = 1, x => x.runtimeAccount = 'foreign@example.test', x => x.proof.extra = true,
    x => x.policy.scopeId = 'wrong', x => x.policy.global.limit++, x => x.policy.extra = true]) {
    const changed = globalThis.structuredClone(config);change(changed);assert.throws(() => validateRegistrationRuntimeConfiguration(changed));
  }
});
test('real cold module discovery has no Admin app, no key value and no Auth blocking hook', () => {
  const output = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import {getApps} from 'firebase-admin/app';import {registrationCreateGuardDev as f} from './registration_guard_entry.js';console.log(JSON.stringify({apps:getApps().length,endpoint:f.__endpoint}));"],
  {cwd: new URL('.', import.meta.url), encoding: 'utf8', windowsHide: true,
    env: {...process.env, SHOUTOUT_REGISTRATION_GUARD_ENABLED: 'false', SHOUTOUT_REGISTRATION_GUARD_KEY: ''}});
  const actual = JSON.parse(output.trim());assert.equal(actual.apps, 0);assert.equal(actual.endpoint.omit, true);assert.equal(actual.endpoint.blockingTrigger, undefined);
});
test('real enabled SDK discovery resolves the runtime account without loading a secret value', () => {
  const output = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import {getApps} from 'firebase-admin/app';import {createRequire} from 'node:module';import * as mod from './registration_guard_entry.js';const req=createRequire(import.meta.url);const loader=req('./node_modules/firebase-functions/lib/runtime/loader.js');const endpoints={};loader.extractStack(mod,endpoints,[],{});console.log(JSON.stringify({apps:getApps().length,endpoints}));"],
  {cwd: new URL('.', import.meta.url), encoding: 'utf8', windowsHide: true,
    env: {...process.env, ...env(), SHOUTOUT_REGISTRATION_GUARD_KEY: ''}});
  const actual = JSON.parse(output.trim()), endpoint = actual.endpoints.registrationCreateGuardDev;
  assert.equal(actual.apps, 0);assert.equal(endpoint.omit, false);assert.equal(endpoint.serviceAccountEmail, config.runtimeAccount);
  assert.deepEqual(endpoint.secretEnvironmentVariables, [{key: 'SHOUTOUT_REGISTRATION_GUARD_KEY'}]);assert.equal(endpoint.blockingTrigger, undefined);
});
