// Real Functions + Admin SDK validation and RSA cryptography. Only the public
// certificate-fetch boundary is replaced with an ephemeral local test key.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {EventEmitter} from 'node:events';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {registrationDevPolicy, registrationDevTarget} from './registration_guard_profile.js';
import {registrationGuardPolicy, registrationGuardControl, registrationGuardInitialGlobal, registrationGuardRoot} from './registration_guard.js';
import {registrationGuardDevHttpHost} from './registration_guard_dev_host.js';
import {createHash} from 'node:crypto';

const projectId = registrationDevTarget.projectId, endpoint = `https://europe-west3-${projectId}.cloudfunctions.net/registrationCreateGuardDev`;
let app, auth, originalKeys, oldProject;
const key = generateKeyPairSync('rsa', {modulusLength: 2048, publicKeyEncoding: {type: 'spki', format: 'pem'}, privateKeyEncoding: {type: 'pkcs8', format: 'pem'}});
before(() => {
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, undefined);
  oldProject = process.env.GCLOUD_PROJECT;process.env.GCLOUD_PROJECT = projectId;
  app = initializeApp({projectId});auth = getAuth(app);assert.equal(auth.emulatorMode, false);
  const fetcher = auth.authBlockingTokenVerifier.signatureVerifier.keyFetcher;
  originalKeys = fetcher.fetchPublicKeys;
  fetcher.fetchPublicKeys = async () => ({'synthetic-local': key.publicKey});
});
after(async () => {
  if (auth) auth.authBlockingTokenVerifier.signatureVerifier.keyFetcher.fetchPublicKeys = originalKeys;
  if (app) await deleteApp(app);
  if (oldProject === undefined) delete process.env.GCLOUD_PROJECT;else process.env.GCLOUD_PROJECT = oldProject;
});
function fixture() {
  const now = Date.now(), secret = Buffer.alloc(32, 19), rows = new Map(), stats = {reads: 0, writes: 0};
  const policy = registrationDevPolicy({scopeId: 'dev-' + 'e'.repeat(32), keyFingerprint: createHash('sha256').update(secret).digest('hex')});
  const normalized = registrationGuardPolicy(policy), root = registrationGuardRoot(normalized);
  rows.set(root + '/control/current', registrationGuardControl(normalized));rows.set(root + '/counters/global', registrationGuardInitialGlobal(policy, now));
  let tail = Promise.resolve();
  const snapshot = ref => ({exists: rows.has(ref.path), data: () => rows.get(ref.path)});
  const db = {projectId, doc: path => ({path}), runTransaction(fn) {
    const operation = tail.then(async () => {
      const writes = [], tx = {get: async ref => {stats.reads++;return snapshot(ref);},
        getAll: async (...refs) => {stats.reads += refs.length;return refs.map(snapshot);},
        set: (ref, value) => writes.push([ref.path, value]), create: (ref, value) => {assert(!rows.has(ref.path));writes.push([ref.path, value]);}};
      const result = await fn(tx);for (const [path, value] of writes) rows.set(path, value);stats.writes += writes.length;return result;
    });tail = operation.catch(() => {});return operation;
  }};
  const handler = registrationGuardDevHttpHost({enabled: true, db, policy, secret, clock: () => now});
  const claims = {iss: 'https://securetoken.google.com/' + projectId, sub: 'synthetic-person', aud: endpoint,
    iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 60, event_id: 'signed-create', event_type: 'beforeCreate',
    sign_in_method: 'password', ip_address: '192.0.2.1', user_record: {uid: 'synthetic-person', provider_data: []}};
  const token = (patch = {}, privateKey = key.privateKey, header = {alg: 'RS256', kid: 'synthetic-local'}) => {
    const input = [JSON.stringify(header), JSON.stringify({...claims, ...patch})]
      .map(value => Buffer.from(value).toString('base64url')).join('.');
    return input + '.' + sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url');
  };
  const request = async jwt => {
    const req = Object.assign(new EventEmitter(), {method: 'POST', body: {data: {jwt}}, headers: {'content-type': 'application/json'},
      get: name => name.toLowerCase() === 'content-type' ? 'application/json' : undefined,
      header: name => name.toLowerCase() === 'content-type' ? 'application/json' : undefined});
    let status, body;
    const res = Object.assign(new EventEmitter(), {setHeader() {}, status(code) {status = code;return this;}, send(value) {body = value;return this;}});
    await handler(req, res);return {status, body: typeof body === 'string' ? JSON.parse(body) : body};
  };
  return {request, token, stats, rows, root, claims};
}
test('real signed HTTP reaches the real guard; replay consumes no second allowance', async () => {
  const f = fixture(), jwt = f.token();assert.equal((await f.request(jwt)).status, 200);assert.equal(f.stats.writes, 3);
  assert.equal((await f.request(jwt)).status, 200);assert.equal(f.stats.writes, 3);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 1);
  assert.equal((await f.request(f.token({event_id: 'signed-google', sign_in_method: 'google.com', sub: 'synthetic-google', user_record: {uid: 'synthetic-google', provider_data: []}}))).status, 200);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 2);
});
test('wrong signature, issuer, project audience and expiry never read or write guard bookkeeping', async () => {
  const foreign = generateKeyPairSync('rsa', {modulusLength: 2048});
  for (const [patch, privateKey] of [[{}, foreign.privateKey], [{iss: 'https://securetoken.google.com/other'}],
    [{aud: 'https://europe-west3-other.cloudfunctions.net/foreign'}], [{exp: Math.floor(Date.now() / 1000) - 60}]]) {
    const f = fixture(), result = await f.request(f.token(patch, privateKey));
    assert(result.status >= 400);assert.equal(f.stats.reads, 0);assert.equal(f.stats.writes, 0);
  }
  for (const header of [{alg: 'none', kid: 'synthetic-local'}, {alg: 'RS256', kid: 'unknown-local-key'}]) {
    const f = fixture();assert((await f.request(f.token({}, undefined, header))).status >= 400);assert.equal(f.stats.reads, 0);
  }
});
test('a signed token intended for another endpoint of the same project is rejected', async () => {
  for (const aud of [`https://europe-west3-${projectId}.cloudfunctions.net/foreign`, endpoint + '?other=true', [endpoint]]) {
    const f = fixture(), result = await f.request(f.token({aud}));
    assert(result.status >= 400);assert.equal(f.stats.reads, 0);assert.equal(f.stats.writes, 0);
  }
});
