import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serveSuite, testChrome} from './registration_firestore_browser.mjs';
import {testFirestoreStreams} from './registration_firestore_streams.mjs';

const projectId = 'shoutout-registration-local', uid = 'fixture', email = 'synthetic@example.test';
const valid = 'local-app-check-valid', base = 'projects/' + projectId + '/databases/(default)/documents';
const name = base + '/users/' + uid, time = '2026-01-01T00:00:00Z';

test('Firestore web SDK listens again with current credentials', testFirestoreStreams);

function localAuthToken(offset = 0) {
  const now = Math.floor(Date.now() / 1000) + offset;
  return [{alg: 'none'}, {sub: uid, user_id: uid, aud: projectId, iat: now, exp: now + 3600,
    auth_time: now, firebase: {sign_in_provider: 'password'}}]
    .map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
}

test('Firestore web SDK sends Auth and App Check independently on transaction reads and writes', async t => {
  const file = new URL('./registration_firestore_suite.js', import.meta.url);
  const idToken = localAuthToken(), renewed = localAuthToken(3601);
  const calls = [];
  let expired, refreshes;
  function handle(req, res, path, raw) {
    assert.equal(req.method, 'POST');
    const reply = (value, status = 200) =>
      res.writeHead(status, {'content-type': 'application/json'}).end(JSON.stringify(value));
    if (path === '/securetoken.googleapis.com/v1/token') {
      const fields = new URLSearchParams(raw);
      assert.equal(fields.get('grant_type'), 'refresh_token');
      assert.equal(fields.get('refresh_token'), 'synthetic');
      assert(expired);
      refreshes++;
      return reply({access_token: renewed, refresh_token: 'synthetic-next', expires_in: '3600'});
    }
    const data = JSON.parse(raw);
    if (path === '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword') {
      return reply({localId: uid, email, idToken, refreshToken: 'synthetic', expiresIn: '3600'});
    }
    if (path === '/identitytoolkit.googleapis.com/v1/accounts:lookup') {
      return reply({users: [{localId: uid, email, emailVerified: true}]});
    }
    const read = path === '/v1/' + base + ':batchGet';
    if (read) assert.deepEqual(data.documents, [name]);
    else {
      assert.equal(path, '/v1/' + base + ':commit');
      assert.equal(data.writes.length, 1);
      const {verify, update} = data.writes[0];
      assert.equal(verify ?? update.name, name);
      if (update) assert.equal(update.fields.marker.stringValue, 'after');
    }
    const token = req.headers['x-firebase-appcheck'];
    const action = read ? 'read' : data.writes[0].verify ? 'verify' : 'write';
    const signedIn = req.headers.authorization === 'Bearer ' + (expired ? renewed : idToken);
    calls.push({action, token, signedIn});
    if (!signedIn) return reply({error: {code: 401, status: 'UNAUTHENTICATED', message: 'Auth'}}, 401);
    if (token !== (expired ? valid + '-next' : valid)) return reply({error: {code: 403, status: 'PERMISSION_DENIED', message: 'App Check'}}, 403);
    if (read) return reply([{found: {name, fields: {marker: {stringValue: 'before'}}, updateTime: time}, readTime: time}]);
    return reply({writeResults: [{updateTime: time}], commitTime: time});
  }
  const chrome = await testChrome(t);
  const {version, evaluate} = await serveSuite(t, chrome, file, handle);
  for (const [scenario, token] of [['valid', valid], ['invalid', 'local-invalid'], ['missing', undefined]]) {
    await t.test(scenario, async () => {
      expired = false;
      calls.length = 0;
      const input = JSON.stringify({name: scenario, token, projectId, email});
      const result = await evaluate('window.firestoreScenario(' + input + ')');
      const allowed = scenario === 'valid';
      assert.deepEqual(result, {sdk: version, uid, read: allowed ? 'before' : 'permission-denied',
        write: allowed ? 'committed' : 'permission-denied'});
      const actions = allowed ? ['read', 'verify', 'write'] : ['read', 'write'];
      assert.deepEqual(calls, actions.map(action => ({action, token, signedIn: true})));
    });
  }

  for (const failRefresh of [false, true]) {
    await t.test(failRefresh ? 'renewal outage denies access until recovery' : 'both tokens renew on demand', async () => {
      expired = false;
      refreshes = 0;
      calls.length = 0;
      const config = {projectId, email, token: valid, failRefresh};
      const initial = await evaluate('window.startSession(' + JSON.stringify(config) + ')');
      assert.deepEqual(initial, {first: 'before', read: 'before', uid, grants: 1});
      const successful = (token, actions) => actions.map(action => ({action, token, signedIn: true}));
      assert.deepEqual(calls.splice(0), successful(valid, ['read', 'verify', 'read', 'verify']));
      assert.equal(refreshes, 0);
      expired = true;
      if (failRefresh) {
        const denied = await evaluate('window.useSession(false)');
        assert.deepEqual(denied, {read: 'permission-denied', write: 'permission-denied', uid, grants: 1});
        assert.deepEqual(calls.map(c => c.action), ['read', 'write']);
        assert(calls.every(c => c.signedIn && c.token !== valid && c.token !== valid + '-next'));
        calls.length = 0;
      }
      const {grants, ...after} = await evaluate('window.useSession(true)');
      // Auth's refresh and the Firestore transaction can request App Check
      // concurrently. Both must use a renewed credential, shared or separate.
      assert(grants === 2 || grants === 3);
      assert.deepEqual(after, {read: 'before', write: 'committed', uid});
      assert.equal(refreshes, 1);
      assert.deepEqual(calls, successful(valid + '-next', ['read', 'verify', 'write']));
    });
  }
});
