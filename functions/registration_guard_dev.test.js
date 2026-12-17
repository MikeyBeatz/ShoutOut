import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {registrationDevPolicy, registrationDevTarget} from './registration_guard_profile.js';
import {registrationGuardPolicy} from './registration_guard.js';
import {registrationGuardDevHttpHost} from './registration_guard_dev_host.js';
import {registrationGuardMaintenance} from './registration_guard_installation.js';
import {registrationGuardHost} from './registration_guard_host.js';

const secret = Buffer.alloc(32, 9), policy = registrationDevPolicy({scopeId: 'dev-' + 'a'.repeat(32), keyFingerprint: createHash('sha256').update(secret).digest('hex')});
test('DEV candidate is exact, with no arbitrary project, altered limits or shortened receipts', () => {
  assert.equal(registrationGuardPolicy(policy).purpose, 'dev-controlled-pilot');
  assert.throws(() => registrationGuardHost({enabled: true, policy, secret, db: {projectId: registrationDevTarget.projectId},
    env: {GCLOUD_PROJECT: 'shoutout-rules-test', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080'}}), /laboratory-only/);
  for (const patch of [{projectId: 'production'}, {purpose: 'laboratory-only'}, {ip: {limit: 11, windowMs: 3600000}},
    {receiptRetentionMs: 1}, {handlerBudgetMs: 6000}, {scopeId: 'old-scope'}, {global: {limit: 100, windowMs: 3600000, extra: true}}]) {
    assert.throws(() => registrationGuardPolicy({...policy, ...patch}));
  }
});
test('host and maintenance are no-ops by default; the opt-in endpoint has only HTTPS discovery metadata', async () => {
  assert.equal(registrationGuardDevHttpHost({}), null);
  assert.deepEqual(await registrationGuardMaintenance({}), {scanned: 0, removed: 0, disabled: true});
  const fn = registrationGuardDevHttpHost({enabled: true, policy, secret, db: {projectId: registrationDevTarget.projectId}, env: {GCLOUD_PROJECT: registrationDevTarget.projectId}});
  assert(fn.__endpoint.httpsTrigger);assert.equal(fn.__endpoint.blockingTrigger, undefined);
  assert.equal(fn.__endpoint.maxInstances, 1);assert.equal(fn.__endpoint.concurrency, 1);assert.equal(fn.__endpoint.timeoutSeconds, 7);
});
test('DEV host refuses emulator routing and SDK debug-token bypass configuration', () => {
  for (const env of [{GCLOUD_PROJECT: 'other'}, {GCLOUD_PROJECT: registrationDevTarget.projectId, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080'},
    {GCLOUD_PROJECT: registrationDevTarget.projectId, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099'},
    {GCLOUD_PROJECT: registrationDevTarget.projectId, FIREBASE_DEBUG_MODE: 'true'},
    {GCLOUD_PROJECT: registrationDevTarget.projectId, FIREBASE_DEBUG_FEATURES: '{"skipTokenVerification":true}'}]) {
    assert.throws(() => registrationGuardDevHttpHost({enabled: true, policy, secret, db: {projectId: registrationDevTarget.projectId}, env}));
  }
});
test('actual nested identity SDK rejects unsigned HTTP without invoking a database transaction', async () => {
  let calls = 0;
  const fn = registrationGuardDevHttpHost({enabled: true, policy, secret,
    db: {projectId: registrationDevTarget.projectId, runTransaction: () => {calls++;throw Error('not-allowed');}},
    env: {GCLOUD_PROJECT: registrationDevTarget.projectId}});
  for (const [method, body] of [['GET', {}], ['POST', {}], ['POST', {data: {jwt: 'malformed'}}]]) {
    const req = Object.assign(new EventEmitter(), {method, body, headers: {'content-type': 'application/json'},
      get: key => key.toLowerCase() === 'content-type' ? 'application/json' : undefined});
    let status, response;
    const res = Object.assign(new EventEmitter(), {setHeader() {}, status(code) {status = code;return this;}, send(value) {response = value;return this;}});
    await fn(req, res);assert(status >= 400);assert(response.error);assert.equal(calls, 0);
  }
});
