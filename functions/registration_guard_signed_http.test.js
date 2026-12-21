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
import {registrationGuardWireMessage} from './registration_guard_error.js';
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
function fixture({diagnostics, writeDiagnostic} = {}) {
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
  const handler = registrationGuardDevHttpHost({enabled: true, db, policy, secret, clock: () => now,
    env: {GCLOUD_PROJECT: projectId, SHOUTOUT_REGISTRATION_GUARD_DIAGNOSTICS: diagnostics}, writeDiagnostic});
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
  return {request, token, stats, rows, root, claims, policy};
}
test('real signed HTTP reaches the real guard; replay consumes no second allowance', async () => {
  const f = fixture(), jwt = f.token(), accepted = await f.request(jwt);
  assert.equal(accepted.status, 200);assert.equal(accepted.body.error, undefined);assert.equal(f.stats.writes, 3);
  assert.equal((await f.request(jwt)).status, 200);assert.equal(f.stats.writes, 3);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 1);
  assert.equal((await f.request(f.token({event_id: 'signed-google', sign_in_method: 'google.com', sub: 'synthetic-google', user_record: {uid: 'synthetic-google', provider_data: []}}))).status, 200);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 2);
});
function limited(result) {
  assert.equal(result.status, 403);
  assert.deepEqual(result.body, {error: {message: registrationGuardWireMessage('limited'), status: 'PERMISSION_DENIED'}});
}

test('only opt-in verified callbacks emit one fixed, identity-free decision each', async () => {
  const lines = [], writeDiagnostic = line => lines.push(line);
  for (const diagnostics of [undefined, 'false', '1']) {
    const off = fixture({diagnostics, writeDiagnostic});
    assert.equal((await off.request(off.token())).status, 200);
  }
  const f = fixture({diagnostics: 'true', writeDiagnostic});
  assert((await f.request(f.token({aud: 'other'}))).status >= 400);
  assert.equal(lines.length, 0);
  const jwt = f.token();
  assert.equal((await f.request(jwt)).status, 200);
  assert.equal((await f.request(jwt)).status, 200);
  const ip = [...f.rows.keys()].find(path => path.includes('/ips/'));
  f.rows.set(ip, {...f.rows.get(ip), count: f.policy.ip.limit});
  const other = f.token({event_id: 'another-event'});
  limited(await f.request(other));
  const control = f.root + '/control/current';
  f.rows.set(control, {...f.rows.get(control), mode: 'paused'});
  limited(await f.request(other));
  f.rows.delete(control);
  assert.equal((await f.request(other)).status, 503);
  assert.deepEqual(lines, ['reserved','replay','ip_limit','paused','unavailable'].map(outcome =>
    JSON.stringify({message:'registration-guard-decision', version:1, outcome}) + '\n'));
  assert.equal(f.stats.writes, 3);
});

test('a failed diagnostic sink cannot reject an allowance or release a paused guard', async () => {
  for (const writeDiagnostic of [() => { throw Error('sync'); }, async () => { throw Error('async'); }]) {
    const f = fixture({diagnostics: 'true', writeDiagnostic});
    assert.equal((await f.request(f.token())).status, 200);
    const control = f.root + '/control/current';
    f.rows.set(control, {...f.rows.get(control), mode: 'paused'});
    limited(await f.request(f.token()));
    assert.equal(f.stats.writes, 3);
  }
});

test('real signed paused requests return HTTP403 and the exact limited marker without reserving or replaying an allowance', async () => {
  const f = fixture(), control = f.root + '/control/current', initial = f.rows.get(control), jwt = f.token();
  f.rows.set(control, {...initial, mode: 'paused'});
  limited(await f.request(jwt));limited(await f.request(jwt));
  assert.equal(f.stats.writes, 0);assert.equal(f.rows.get(f.root + '/counters/global').count, 0);
  f.rows.set(control, initial);
  assert.equal((await f.request(jwt)).status, 200);assert.equal(f.stats.writes, 3);
  f.rows.set(control, {...initial, mode: 'paused'});
  limited(await f.request(jwt));assert.equal(f.stats.writes, 3);
  f.rows.set(control, initial);
  assert.equal((await f.request(jwt)).status, 200);assert.equal(f.stats.writes, 3);
  assert.equal(f.rows.get(f.root + '/counters/global').count, 1);
});

test('concurrent signed requests for the last global allowance admit one and deny the other; both replays preserve bookkeeping', async () => {
  const outcomes = [];
  const f = fixture({diagnostics:'true', writeDiagnostic: line => outcomes.push(JSON.parse(line).outcome)}), counter = f.root + '/counters/global';
  f.rows.set(counter, {...f.rows.get(counter), count: f.policy.global.limit - 1});
  const tokens = [f.token({event_id: 'signed-final-a', ip_address: '192.0.2.2'}), f.token({event_id: 'signed-final-b', ip_address: '192.0.2.3'})];
  const results = await Promise.all(tokens.map(jwt => f.request(jwt)));
  assert.deepEqual(results.map(row => row.status).sort(), [200, 403]);
  const accepted = results.findIndex(row => row.status === 200), rejected = 1 - accepted;
  limited(results[rejected]);assert.equal(results[accepted].body.error, undefined);
  assert.equal(f.stats.writes, 3);assert.equal(f.rows.get(counter).count, f.policy.global.limit);
  const replays = await Promise.all([f.request(tokens[accepted]), f.request(tokens[rejected]), f.request(tokens[rejected])]);
  assert.equal(replays[0].status, 200);limited(replays[1]);limited(replays[2]);
  assert.equal(f.stats.writes, 3);assert.equal(f.rows.get(counter).count, f.policy.global.limit);
  assert.equal([...f.rows.keys()].filter(path => path.includes('/receipts/')).length, 1);
  assert.deepEqual(outcomes.sort(), ['global_limit','global_limit','global_limit','replay','reserved']);
});

test('signed requests with missing guard state retain HTTP503 and unavailable rather than the deliberate-denial marker', async () => {
  const f = fixture();f.rows.delete(f.root + '/control/current');
  const result = await f.request(f.token());assert.equal(result.status, 503);
  assert.deepEqual(result.body, {error: {message: registrationGuardWireMessage('unavailable'), status: 'UNAVAILABLE'}});
  assert.equal(f.stats.writes, 0);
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
