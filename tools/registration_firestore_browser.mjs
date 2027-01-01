import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolatedChrome} from './diagnostics/isolated_chrome.mjs';
import {registrationWebSdk, registrationWebSdkVersion as version} from './registration_web_sdk.mjs';

async function browserSdk() {
  const assets = await registrationWebSdk(fileURLToPath(new URL('../', import.meta.url)), {
    offline: process.env.REGISTRATION_SDK_OFFLINE === '1',
    firestore: true,
  });
  const scripts = new Map(Object.entries(assets).map(([name, bytes]) => ['/' + name, bytes]));
  return {version, scripts};
}

function suiteHtml(sdkVersion) {
  const imports = {['https://www.gstatic.com/firebasejs/' + sdkVersion + '/firebase-app.js']: '/firebase-app.js'};
  return '<!doctype html><script type="importmap">' + JSON.stringify({imports}) +
    '</script><script type="module" src="/suite.js"></script>';
}

export async function testChrome(t) {
  const executable = [process.env.CHROME_EXECUTABLE, process.env.CHROME_BIN,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(x => x && existsSync(x));
  assert(executable, 'isolated-test-chrome-required');
  const chrome = await isolatedChrome({executable, loopbackOnly: true,
    outputRoot: fileURLToPath(new URL('../build/registration-firestore-tests/', import.meta.url))});
  t.after(() => chrome.close());
  return chrome;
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

// Routes outside the pinned modules and the test suite must be explicitly
// handled by the simulated peer. No page needs access to a Firebase project.
export async function serveSuite(t, chrome, file, dispatch) {
  const {version, scripts} = await browserSdk();
  const html = suiteHtml(version);
  scripts.set('/suite.js', readFileSync(file));
  const failures = [];
  async function handle(req, res) {
    const {pathname, searchParams} = new URL(req.url, 'http://127.0.0.1');
    if (pathname === '/') {
      res.setHeader('content-type', 'text/html');
      res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'unsafe-inline'");
      return res.end(html);
    }
    if (scripts.has(pathname)) {
      res.setHeader('content-type', 'text/javascript');
      return res.end(scripts.get(pathname));
    }
    if (pathname === '/favicon.ico') return res.writeHead(204).end();
    let raw = '';
    for await (const chunk of req) raw += chunk;
    return dispatch(req, res, pathname, raw, searchParams);
  }
  const server = createServer((req, res) => handle(req, res).catch(error => {
    failures.push(error);
    res.writeHead(400).end();
  }));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const {sessionId} = await chrome.page();
  await loadSuite(chrome, sessionId, 'http://127.0.0.1:' + server.address().port + '/');
  async function evaluate(expression) {
    const r = await chrome.send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}, sessionId);
    assert.deepEqual(failures, []);
    assert.equal(r.exceptionDetails, undefined);
    return r.result.value;
  }
  return {version, evaluate};
}
