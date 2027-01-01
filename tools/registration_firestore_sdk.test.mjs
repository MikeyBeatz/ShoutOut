import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolatedChrome} from './diagnostics/isolated_chrome.mjs';

// Full browser SDK from tools/package-lock.json. The loopback server tests
// header propagation and client handling of a denial. No Rules or live verdict.
const version = JSON.parse(readFileSync(new URL('./package-lock.json', import.meta.url))).packages['node_modules/firebase'].version;
const imports = {['https://www.gstatic.com/firebasejs/' + version + '/firebase-app.js']: '/firebase-app.js'};
const html = '<!doctype html><script type="importmap">' + JSON.stringify({imports}) +
  '</script><script type="module" src="/suite.js"></script>';
const scripts = new Map(['/firebase-app.js', '/firebase-app-check.js', '/firebase-auth.js', '/firebase-firestore.js']
  .map(path => [path, readFileSync(new URL('./node_modules/firebase' + path, import.meta.url))]));
scripts.set('/suite.js', readFileSync(new URL('./registration_firestore_suite.js', import.meta.url)));

const projectId = 'shoutout-registration-local', uid = 'fixture', email = 'synthetic@example.test';
const valid = 'local-app-check-valid', base = 'projects/' + projectId + '/databases/(default)/documents';
const name = base + '/users/' + uid, time = '2026-01-01T00:00:00Z';

function localAuthToken() {
  const now = Math.floor(Date.now() / 1000);
  return [{alg: 'none'}, {sub: uid, user_id: uid, aud: projectId, iat: now, exp: now + 3600,
    auth_time: now, firebase: {sign_in_provider: 'password'}}]
    .map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
}

// Page.navigate may resolve while the about:blank execution context still
// exists. Subscribe before navigating so even a fast module load is observed.
async function loadSuite(chrome, sessionId, url) {
  await chrome.send('Page.enable', {}, sessionId);
  const loaded = Promise.withResolvers();
  let loader;
  const stop = chrome.onEvent(event => {
    if (event.sessionId !== sessionId) return;
    if (event.method === 'Page.frameNavigated' && event.params.frame.url === url) {
      loader = event.params.frame.loaderId;
    }
    if (loader && event.method === 'Page.loadEventFired') loaded.resolve(loader);
  });
  const timer = setTimeout(() => loaded.reject(Error('firestore-suite-load-timeout')), 20000);
  try {
    const [page, loaderId] = await Promise.all([chrome.send('Page.navigate', {url}, sessionId), loaded.promise]);
    assert.equal(page.errorText, undefined);
    assert.equal(page.loaderId, loaderId);
  } finally {
    clearTimeout(timer);
    stop();
  }
}

test('Firestore web SDK sends Auth and App Check independently on transaction reads and writes', async t => {
  const executable = [process.env.CHROME_EXECUTABLE, process.env.CHROME_BIN,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(x => x && existsSync(x));
  assert(executable, 'isolated-test-chrome-required');
  const idToken = localAuthToken(), calls = [], failures = [];
  async function handle(req, res) {
    const path = req.url.split('?')[0];
    if (path === '/') {
      res.setHeader('content-type', 'text/html');
      res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'unsafe-inline'");
      return res.end(html);
    }
    if (scripts.has(path)) {
      res.setHeader('content-type', 'text/javascript');
      return res.end(scripts.get(path));
    }
    if (path === '/favicon.ico') return res.writeHead(204).end();
    assert.equal(req.method, 'POST');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const data = JSON.parse(raw);
    const reply = (value, status = 200) =>
      res.writeHead(status, {'content-type': 'application/json'}).end(JSON.stringify(value));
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
    const signedIn = req.headers.authorization === 'Bearer ' + idToken;
    calls.push({action, token, signedIn});
    if (!signedIn) return reply({error: {code: 401, status: 'UNAUTHENTICATED', message: 'Auth'}}, 401);
    if (token !== valid) return reply({error: {code: 403, status: 'PERMISSION_DENIED', message: 'App Check'}}, 403);
    if (read) return reply([{found: {name, fields: {marker: {stringValue: 'before'}}, updateTime: time}, readTime: time}]);
    return reply({writeResults: [{updateTime: time}], commitTime: time});
  }
  const server = createServer((req, res) => handle(req, res).catch(error => {
    failures.push(error);
    res.writeHead(400).end();
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const chrome = await isolatedChrome({executable, loopbackOnly: true,
    outputRoot: fileURLToPath(new URL('../build/registration-firestore-tests/', import.meta.url))});
  t.after(() => chrome.close());
  const {sessionId} = await chrome.page();
  await loadSuite(chrome, sessionId, 'http://127.0.0.1:' + server.address().port + '/');
  for (const [scenario, token] of [['valid', valid], ['invalid', 'local-invalid'], ['missing', undefined]]) {
    await t.test(scenario, async () => {
      calls.length = 0;
      const input = JSON.stringify({name: scenario, token, projectId, email});
      const result = await chrome.send('Runtime.evaluate', {expression: 'window.firestoreScenario(' + input + ')',
        awaitPromise: true, returnByValue: true}, sessionId);
      assert.deepEqual(failures, []);
      assert.equal(result.exceptionDetails, undefined);
      const allowed = scenario === 'valid';
      assert.deepEqual(result.result.value, {sdk: version, uid, read: allowed ? 'before' : 'permission-denied',
        write: allowed ? 'committed' : 'permission-denied'});
      const actions = allowed ? ['read', 'verify', 'write'] : ['read', 'write'];
      assert.deepEqual(calls, actions.map(action => ({action, token, signedIn: true})));
    });
  }
});
