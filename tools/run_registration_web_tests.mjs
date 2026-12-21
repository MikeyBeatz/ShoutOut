// Real isolated Chrome, exact SDK bytes, no Firebase backend or live CAPTCHA.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, dirname} from 'node:path';
import {isolatedChrome} from './diagnostics/isolated_chrome.mjs';
import {registrationWebSdk, registrationWebSdkVersion} from './registration_web_sdk.mjs';
import {registrationGuardWireMessage} from '../functions/registration_guard_error.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [process.env.CHROME_EXECUTABLE, process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const executable = candidates.find(x => x && existsSync(x));
if (!executable) throw Error('isolated-test-chrome-required');
const assets = await registrationWebSdk(root, {offline: process.env.REGISTRATION_SDK_OFFLINE === '1'});
const suite = readFileSync(new URL('./registration_web_suite.js', import.meta.url));
const mappings = Object.fromEntries(Object.keys(assets).map(name => ['https://www.gstatic.com/firebasejs/' + registrationWebSdkVersion + '/' + name, '/sdk/' + name]));
const html = '<!doctype html><meta charset="utf-8"><script type="importmap">' + JSON.stringify({imports: mappings}) + '</script><script type="module" src="/suite.js"></script>';
const server = createServer((req, res) => {
  const name = req.url?.startsWith('/sdk/') ? req.url.slice(5) : '';
  const bytes = Object.hasOwn(assets, name) ? assets[name] : req.url === '/suite.js' ? suite : req.url === '/' ? html : null;
  res.writeHead(bytes ? 200 : 404, {'content-type': req.url === '/' ? 'text/html' : 'text/javascript'});res.end(bytes ?? '');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + server.address().port;
let chrome;
const scenarios = [
  {name: 'cold-signup', expected: 'success', attempts: 2},
  {name: 'warm-signup', warm: true, expected: 'success', attempts: 1},
  {name: 'warm-audit', warm: true, expected: 'success', attempts: 1},
  {name: 'login-audit', warm: true, expected: 'success', attempts: 1},
  {name: 'reset-audit', warm: true, expected: 'success', attempts: 1},
  {name: 'preload-off', warm: true, expected: 'success', attempts: 1},
  {name: 'preload-failed', warm: true, expected: 'success', attempts: 2},
  {name: 'reset-cold', expected: 'success', attempts: 2},
  {name: 'reset-warm', warm: true, expected: 'success', attempts: 1},
  {name: 'reset-unknown', warm: true, expected: 'auth/user-not-found', attempts: 1},
  {name: 'login-warm', warm: true, expected: 'success', attempts: 1},
  {name: 'invalid-token', warm: true, expected: 'auth/captcha-check-failed', attempts: 1},
  {name: 'missing-after-fallback', expected: 'auth/missing-recaptcha-token', attempts: 2},
  {name: 'dropped-response', expected: 'auth/network-request-failed', attempts: 1},
  {name: 'off-signup', expected: 'success', attempts: 1},
  {name: 'google-signin', expected: 'success', attempts: 1},
  {name: 'google-appcheck-missing', expected: 'auth/invalid-app-credential', attempts: 1},
  {name: 'invalid-appcheck', warm: true, expected: 'auth/invalid-app-credential', attempts: 1},
  {name: 'config-unavailable', expected: 'auth/internal-error', attempts: 1},
];
const guardWire = JSON.parse(readFileSync(new URL('../test/fixtures/registration_guard_wire.json', import.meta.url), 'utf8'));
for (const fixture of guardWire) scenarios.push({name: 'guard-' + fixture.name, warm: true, expected: fixture.code, attempts: 1, fixture});
// Reproduce the observed opaque response, and independently exercise the
// documented (synthetic) denial. Neither response should trigger a retry.
const denial = 'HTTP Cloud Function returned an error. Code: 403, Status: "PERMISSION_DENIED", Message: ' +
  JSON.stringify(registrationGuardWireMessage('limited'));
scenarios.push(
  {name: 'guard-cloud-opaque', expected: 'auth/error-code:-47', attempts: 1, fixture: {
    status: 503, serverMessage: 'Error code: 47', message: 'Firebase: Error (auth/error-code:-47).'}},
  {name: 'guard-cloud-denial', expected: 'auth/internal-error', attempts: 1, fixture: {
    status: 400, serverMessage: 'BLOCKING_FUNCTION_ERROR_RESPONSE : ' + denial, message: 'Firebase: ' + denial + ' (auth/internal-error).'}},
);
scenarios.push({name: 'google-guard-limited', expected: 'auth/internal-error', attempts: 1, fixture: guardWire[0]});
const report = [];
try {
  chrome = await isolatedChrome({executable, outputRoot: resolve(root, 'build', 'registration-web-tests')});
  for (const scenario of scenarios) {
    const page = await chrome.page(), calls = [], failures = [], inflight = new Set();
    let configs = 0;
    const send = (method, params) => chrome.send(method, params, page.sessionId);
    const stop = chrome.onEvent(message => {
      if (message.sessionId !== page.sessionId || message.method !== 'Fetch.requestPaused') return;
      const task = intercept(message.params).catch(error => failures.push(error.message));
      inflight.add(task);task.finally(() => inflight.delete(task));
    });
    async function intercept({requestId, request}) {
      const url = new URL(request.url);
      if (url.origin === origin) return send('Fetch.continueRequest', {requestId});
      const fulfill = (body, status = 200, type = 'application/json') => send('Fetch.fulfillRequest', {requestId, responseCode: status,
        responseHeaders: [{'name': 'content-type', value: type}, {name: 'access-control-allow-origin', value: origin},
          {name: 'access-control-allow-headers', value: '*'}, {name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS'}],
        body: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)).toString('base64')});
      if (url.origin === 'https://www.google.com' && url.pathname === '/recaptcha/enterprise.js') {
        const callback = url.searchParams.get('onload');assert(/^[A-Za-z0-9_]+$/.test(callback));
        return fulfill('window.grecaptcha={enterprise:{ready:f=>f(),execute:()=>Promise.resolve("synthetic-captcha")}};window[' + JSON.stringify(callback) + ']();', 200, 'text/javascript');
      }
      const allowed = url.origin === 'https://identitytoolkit.googleapis.com' && url.searchParams.get('key') === 'synthetic-local-only' &&
        /^\/v[12]\/(?:recaptchaConfig|accounts:(?:signUp|sendOobCode|signInWithPassword|signInWithIdp|lookup))$/.test(url.pathname);
      if (!allowed) {failures.push('unexpected-external-request:' + url.origin + url.pathname);return send('Fetch.failRequest', {requestId, errorReason: 'BlockedByClient'});}
      if (request.method === 'OPTIONS') return fulfill('', 204);
      const action = url.pathname.split('/').at(-1), body = JSON.parse(request.postData ?? '{}');
      if (action === 'recaptchaConfig') {
        configs++;
        if (scenario.name === 'config-unavailable' || (scenario.name === 'preload-failed' && configs === 1)) return fulfill({error: {code: 503, message: 'INTERNAL_ERROR'}}, 503);
        const enforcementState = scenario.name === 'preload-off' ? 'OFF' : scenario.name.endsWith('-audit') ? 'AUDIT' : 'ENFORCE';
        return fulfill({recaptchaKey: 'projects/local/keys/synthetic-key', recaptchaEnforcementState: [{provider: 'EMAIL_PASSWORD_PROVIDER', enforcementState}]});
      }
      const token = body.captchaResponse ?? body.captchaResp;
      const appCheck = Object.entries(request.headers).some(([k, v]) => k.toLowerCase() === 'x-firebase-appcheck' && v);
      if (action === 'accounts:lookup') {
        assert(appCheck);
        return fulfill({users: [{localId: 'synthetic', email: 'synthetic@example.test', emailVerified: false,
          providerUserInfo: [{providerId: 'password', email: 'synthetic@example.test', federatedId: 'synthetic@example.test'}],
          createdAt: String(Date.now()), lastLoginAt: String(Date.now())}]});
      }
      calls.push({action, hasToken: !!token, appCheck, requestType: body.requestType});
      const error = message => fulfill({error: {code: 400, message, errors: [{message}]}}, 400);
      if (scenario.name.includes('appcheck')) return error('INVALID_APP_CREDENTIAL');
      if (scenario.fixture) {
        const {serverMessage: message, status = 400} = scenario.fixture;
        return fulfill({error: {code: status, message, errors: [
          {message, domain: 'global', reason: status === 503 ? 'backendError' : 'invalid'},
        ]}}, status);
      }
      if (scenario.name === 'dropped-response') return send('Fetch.failRequest', {requestId, errorReason: 'ConnectionClosed'});
      if (scenario.name === 'missing-after-fallback') return error('MISSING_RECAPTCHA_TOKEN');
      if (scenario.name === 'invalid-token') return error('CAPTCHA_CHECK_FAILED');
      if (action !== 'accounts:signInWithIdp' && !['off-signup','preload-off'].includes(scenario.name) && !token) return error('MISSING_RECAPTCHA_TOKEN');
      if (scenario.name === 'reset-unknown') return error('EMAIL_NOT_FOUND');
      if (action === 'accounts:sendOobCode') return fulfill({email: 'synthetic@example.test'});
      const now = Math.floor(Date.now() / 1000), idToken = [{alg: 'none'}, {sub: 'synthetic', user_id: 'synthetic', aud: 'shoutout-registration-local',
        iss: 'https://securetoken.google.com/shoutout-registration-local', iat: now, exp: now + 3600, auth_time: now,
        email: 'synthetic@example.test', email_verified: false, firebase: {sign_in_provider: 'password'}}].map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
      return fulfill({localId: 'synthetic', email: 'synthetic@example.test', idToken, refreshToken: 'synthetic-refresh', expiresIn: '3600', registered: true});
    }
    try {
      await send('Fetch.enable', {patterns: [{urlPattern: '*', requestStage: 'Request'}]});
      await send('Page.navigate', {url: origin});
      const result = await send('Runtime.evaluate', {expression: `(async()=>{for(let i=0;i<200;i++){if(window.registrationWebScenario)return window.registrationWebScenario(${JSON.stringify(scenario)});await new Promise(r=>setTimeout(r,25));}throw Error('local-suite-not-ready');})()`, awaitPromise: true, returnByValue: true});
      await Promise.all([...inflight]);
      assert.equal(result.exceptionDetails, undefined, 'browser scenario must settle');
      assert.deepEqual(failures, []);
      const value = result.result.value;assert.equal(value.sdk, registrationWebSdkVersion);
      assert.equal(value.outcome === 'success' ? 'success' : value.code, scenario.expected, JSON.stringify({scenario: scenario.name, calls}));
      if (scenario.fixture) assert.equal(value.message, scenario.fixture.message);
      assert.equal(calls.length, scenario.attempts);
      if (scenario.name.includes('appcheck-missing')) assert(calls.every(c => !c.appCheck));
      else assert(calls.every(c => c.appCheck), 'App Check must be sent on every actual Auth request');
      if (scenario.name.startsWith('reset')) assert(calls.every(c => c.requestType === 'PASSWORD_RESET'));
      if (scenario.name.endsWith('-audit')) {
        assert.equal(calls[0].action, {'login-audit': 'accounts:signInWithPassword',
          'reset-audit': 'accounts:sendOobCode', 'warm-audit': 'accounts:signUp'}[scenario.name]);
      }
      if (scenario.attempts === 2) {assert.equal(calls[0].hasToken, false);assert.equal(calls[1].hasToken, true);}
      if (scenario.name === 'preload-failed') assert.equal(configs, 2);
      else if (scenario.warm) {
        assert.equal(configs, 1);
        assert.equal(calls[0].hasToken, scenario.name !== 'preload-off');
      }
      if (scenario.name.startsWith('google')) {assert.equal(calls[0].action, 'accounts:signInWithIdp');assert.equal(calls[0].hasToken, false);}
      report.push({name: scenario.name, ...value, calls});
      console.log('PASS registration web: ' + scenario.name);
    } finally {await chrome.send('Target.closeTarget', {targetId: page.targetId}).catch(() => {});stop();}
  }
  console.log(JSON.stringify({sdk: registrationWebSdkVersion, scenarios: report.length, passed: report.length, liveAuthRequests: 0, liveAssessments: 0}));
} finally {
  if (chrome) await chrome.close();
  server.closeAllConnections();await new Promise(r => server.close(r));
}
