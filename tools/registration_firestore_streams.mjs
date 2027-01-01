import assert from 'node:assert/strict';
import {serveSuite, testChrome} from './registration_firestore_browser.mjs';

const projectId = 'shoutout-registration-local';
const database = 'projects/' + projectId + '/databases/(default)';
const channel = '/google.firestore.v1.Firestore/Listen/channel';
const token = 'synthetic-stream-token';

function account(uid) {
  const now = Math.floor(Date.now() / 1000);
  const idToken = [{alg: 'none'}, {sub: uid, user_id: uid, aud: projectId, iat: now, exp: now + 3600,
    auth_time: now, firebase: {sign_in_provider: 'password'}}]
    .map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
  return {localId: uid, email: uid + '@example.test', idToken, refreshToken: 'synthetic', expiresIn: '3600'};
}

function chunk(res, value) {
  const data = JSON.stringify(value);
  res.writeHead(200, {'content-type': 'text/plain'});
  res.end(data.length + '\n' + data);
}

// Minimal WebChannel Listen peer. The SDK opens a new channel with embedded
// headers and the first target, then requests changes on a back channel.
function listenPeer(accounts, force, calls) {
  const sessions = new Map();
  const steps = [
    {uid: 'personal', marker: 'before', appCheck: token + '1'},
    {uid: 'personal', marker: 'resumed', appCheck: token + '2'},
    {uid: 'business', marker: 'application', appCheck: token + '2'},
    {uid: 'business', marker: 'reconnected', appCheck: token + '2'},
  ];
  return (req, res, query, raw) => {
    if (query.get('TYPE') === 'terminate') return res.writeHead(204).end();
    assert.equal(query.get('database'), database);
    const sid = query.get('SID');
    if (!sid) {
      assert.equal(req.method, 'POST');
      const body = new URLSearchParams(raw);
      assert.equal(body.get('count'), '1');
      const headers = body.get('headers').split('\r\n');
      const step = steps[calls.length];
      assert(step, 'unexpected extra stream');
      const user = accounts.find(x => x.localId === step.uid);
      assert(headers.includes('Authorization:Bearer ' + user.idToken), 'wrong Auth context');
      assert(headers.includes('x-firebase-appcheck:' + step.appCheck), 'wrong App Check context');
      const request = JSON.parse(body.get('req0___data__'));
      assert.equal(request.database, database);
      const {addTarget} = request;
      const path = step.uid === 'personal' ? 'users/personal' : 'businessApplications/business';
      const name = database + '/documents/' + path;
      assert.deepEqual(addTarget.documents.documents, [name]);
      if (step.marker === 'reconnected') assert.equal(addTarget.resumeToken, 'AQID');
      calls.push(step.marker);
      const id = 'stream-' + calls.length;
      sessions.set(id, {name, targetId: addTarget.targetId, sequence: calls.length, step});
      return chunk(res, [[0, ['c', id, '', 8, 12, 30000]]]);
    }
    const session = sessions.get(sid);
    assert(session);
    if (req.method === 'POST') {
      const body = new URLSearchParams(raw);
      assert.equal(body.get('count'), '1');
      assert.equal(JSON.parse(body.get('req0___data__')).removeTarget, session.targetId);
      return chunk(res, [1, 4, 0]);
    }
    assert.equal(req.method, 'GET');
    if (session.sent) return; // Hold the next poll open until the client disconnects.
    assert.equal(query.get('CI'), force ? '1' : '0');
    session.sent = true;
    const {name, targetId, sequence, step} = session;
    const targetIds = [targetId];
    const readTime = '2027-01-01T00:00:0' + sequence + 'Z';
    const fields = {marker: {stringValue: step.marker}};
    if (step.uid === 'business') fields.status = {stringValue: 'checking'};
    const resumeToken = step.uid === 'business' ? 'AQID' : 'BAUG';
    const messages = [
      [1, [{targetChange: {targetChangeType: 'ADD', targetIds}}]],
      [2, [{documentChange: {document: {name, fields, updateTime: readTime}, targetIds}}]],
      [3, [{targetChange: {targetChangeType: 'CURRENT', targetIds, resumeToken}}]],
      [4, [{targetChange: {targetChangeType: 'NO_CHANGE', readTime}}]],
    ];
    // Drop the Business stream after the initial snapshot. Only the SDK
    // can open the next channel and send the supplied resume token.
    if (step.marker === 'application') messages.push([5, [{error: {status: 'UNAVAILABLE', message: 'interrupted'}}]]);
    return chunk(res, messages);
  };
}

export async function testFirestoreStreams(t) {
  const file = new URL('./registration_firestore_streams.js', import.meta.url);
  const chrome = await testChrome(t);
  for (const force of [false, true]) {
    await t.test(force ? 'forced long polling' : 'default transport', async s => {
      const calls = [];
      const accounts = ['personal', 'business'].map(account);
      const listen = listenPeer(accounts, force, calls);
      function handle(req, res, pathname, raw, searchParams) {
        if (pathname === channel) return listen(req, res, searchParams, raw);
        assert.equal(req.method, 'POST');
        const data = JSON.parse(raw);
        const user = accounts.find(x => x.email === data.email || x.idToken === data.idToken);
        assert(user);
        res.setHeader('content-type', 'application/json');
        if (pathname === '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword') {
          return res.end(JSON.stringify(user));
        }
        assert.equal(pathname, '/identitytoolkit.googleapis.com/v1/accounts:lookup');
        return res.end(JSON.stringify({users: [{...user, emailVerified: true}]}));
      }
      const {version, evaluate} = await serveSuite(s, chrome, file, handle);
      const input = JSON.stringify({projectId, force, token});
      const result = await evaluate('window.watchScenario(' + input + ')');
      assert.deepEqual(calls, ['before', 'resumed', 'application', 'reconnected']);
      assert.deepEqual(result, {sdk: version, events: [
        ['personal', 'users/personal', 'before', null, 'server'],
        ['personal', 'users/personal', 'before', null, 'cache'],
        ['personal', 'users/personal', 'resumed', null, 'server'],
        ['business', 'businessApplications/business', 'application', 'checking', 'server'],
        ['business', 'businessApplications/business', 'reconnected', 'checking', 'server'],
      ]});
    });
  }
}
