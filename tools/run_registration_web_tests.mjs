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
  {name: 'login-cold', expected: 'success', attempts: 2},
  {name: 'login-warm', warm: true, expected: 'success', attempts: 1},
  {name: 'verify-email', warm: true, expected: 'success', attempts: 2},
  {name: 'verify-refused', warm: true, expected: 'auth/invalid-app-credential', attempts: 2},
  {name: 'verify-dropped-response', warm: true, loseResponse: true, expected: 'auth/network-request-failed', attempts: 2},
  {name: 'invalid-token', warm: true, expected: 'auth/captcha-check-failed', attempts: 1},
  {name: 'missing-after-fallback', expected: 'auth/missing-recaptcha-token', attempts: 2},
  {name: 'dropped-response', expected: 'auth/network-request-failed', attempts: 1},
  {name: 'off-signup', expected: 'success', attempts: 1},
  {name: 'google-signin', expected: 'success', attempts: 1},
  {name: 'google-appcheck-missing', appCheck: 'missing', expected: 'auth/missing-app-credential', attempts: 1},
  {name: 'config-unavailable', expected: 'auth/internal-error', attempts: 1},
];
// Include automatic lookups and the forced token refresh so an unexpected
// retry or a write after a refusal cannot disappear from the trace.
const accountFlow = [
  'accounts:signUp', 'accounts:lookup', 'accounts:lookup', 'token',
  'accounts:signInWithPassword', 'accounts:lookup', 'accounts:update', 'accounts:lookup', 'accounts:delete',
];
for (const [step, refuse] of [['success'], ['reauth-refused', 'accounts:signInWithPassword'],
  ['password-refused', 'accounts:update'], ['delete-refused', 'accounts:delete']]) {
  scenarios.push({name: 'account-' + step, warm: true, account: true, refuse,
    expected: refuse ? 'auth/invalid-app-credential' : 'success',
    attempts: refuse ? accountFlow.indexOf(refuse) + 1 : accountFlow.length});
}
// Ordered pages in one isolated profile. No sign-in after the initial page.
const restarts = [
  {restart: 'login', actions: ['accounts:signInWithPassword', 'accounts:lookup'], signedIn: true},
  {restart: 'early', actions: ['accounts:lookup'], signedIn: true},
  {restart: 'late', actions: ['accounts:lookup'], signedIn: false},
  {restart: 'after-loss', actions: [], signedIn: false},
];
for (const stage of restarts) scenarios.push({name: 'session-' + stage.restart, ...stage});
const sessionTokens = {};
for (const flow of ['signup', 'login', 'reset']) {
  scenarios.push({name: flow + '-dropped-response', warm: true, loseResponse: true,
    expected: 'auth/network-request-failed', attempts: 1});
  for (const protection of ['captcha', 'appCheck']) {
    for (const fault of ['missing', 'invalid']) {
      const code = protection === 'captcha' ? 'recaptcha-token' : 'app-credential';
      scenarios.push({name: flow + '-' + protection + '-' + fault, warm: true, [protection]: fault,
        expected: 'auth/' + fault + '-' + code, attempts: 1});
    }
  }
}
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
// Each stage uses a fresh page of the same isolated origin. Clear the origin
// once before cold start, never between the actions and their restart checks.
const storageTokens = {};
const emptyStorage = {auth: 0, appCheck: 0, heartbeat: 0, otherDatabases: 0,
  local: 0, session: 0, visibleCookies: 0, caches: 0};
const signup = ['accounts:signUp', 'accounts:lookup', 'accounts:sendOobCode'];
const login = ['accounts:signInWithPassword', 'accounts:lookup'];
const erase = ['accounts:lookup', ...login, 'accounts:delete'];
const privacyStages = [
  {restart: 'cold', actions: []},
  {restart: 'signup-refused', actions: ['accounts:signUp'], refuse: 'accounts:signUp'},
  {restart: 'personal-signup', actions: signup, signedIn: true},
  {restart: 'restore', actions: ['accounts:lookup'], restored: true, signedIn: true},
  {restart: 'logout', actions: ['accounts:lookup'], restored: true},
  {restart: 'after-logout', actions: []},
  {restart: 'request-reset', actions: ['accounts:sendOobCode']},
  {restart: 'login', actions: login, signedIn: true},
  {restart: 'delete-refused', actions: erase, restored: true, signedIn: true, refuse: 'accounts:delete'},
  {restart: 'personal-delete', actions: erase, restored: true},
  {restart: 'after-delete', actions: []},
  {restart: 'business-signup', business: true, actions: signup, signedIn: true},
  {restart: 'business-cancel', business: true, actions: erase, restored: true},
  {restart: 'after-cancel', business: true, actions: []},
];
for (const stage of privacyStages) {
  scenarios.push({name: 'storage-' + stage.restart, account: true, privacy: true, ...stage});
}
const report = [];
try {
  chrome = await isolatedChrome({executable, loopbackOnly: true, outputRoot: resolve(root, 'build', 'registration-web-tests')});
  for (const scenario of scenarios) {
    const page = await chrome.page(), calls = [], failures = [], inflight = new Set();
    const accepted = [];
    const shared = scenario.privacy ? storageTokens : sessionTokens;
    const uid = scenario.business ? 'synthetic-business' : 'synthetic';
    const email = uid + '@example.test';
    let captchaScripts = 0, preflights = 0;
    let configs = 0, issuedIdToken = scenario.restart ? shared.id : undefined, lookups = 0;
    const now = Math.floor(Date.now() / 1000);
    const appToken = scenario.restart && shared.app || [{alg: 'none'}, {sub: scenario.name, iat: now, exp: now + 3600}]
      .map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
    const appCheckToken = scenario.appCheck === 'missing' ? null :
      scenario.appCheck === 'invalid' ? appToken + 'invalid' : appToken;
    const send = (method, params) => chrome.send(method, params, page.sessionId);
    function issueToken() {
      const stamp = Math.floor(Date.now() / 1000);
      issuedIdToken = [{alg: 'none'}, {sub: uid, user_id: uid, aud: 'shoutout-registration-local',
        iss: 'https://securetoken.google.com/shoutout-registration-local', iat: stamp, exp: stamp + 3600, auth_time: stamp,
        email, email_verified: lookups >= 2, sequence: calls.length,
        firebase: {sign_in_provider: 'password'}}].map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
      return issuedIdToken;
    }
    const stop = chrome.onEvent(message => {
      if (message.sessionId !== page.sessionId || message.method !== 'Fetch.requestPaused') return;
      const task = intercept(message.params).catch(error => {
        failures.push(error.message);
        return send('Fetch.failRequest', {requestId: message.params.requestId, errorReason: 'BlockedByClient'}).catch(() => {});
      });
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
        captchaScripts++;
        const callback = url.searchParams.get('onload');assert(/^[A-Za-z0-9_]+$/.test(callback));
        const reply = scenario.captcha === 'missing' ? '""' : scenario.captcha === 'invalid' ?
          '"synthetic-invalid"' : '"synthetic-" + action';
        return fulfill('window.grecaptcha={enterprise:{ready:f=>f(),execute:(_, {action})=>Promise.resolve(' +
          reply + ')}};window[' + JSON.stringify(callback) + ']();', 200, 'text/javascript');
      }
      const refresh = scenario.account && url.origin === 'https://securetoken.googleapis.com' && url.pathname === '/v1/token';
      const identity = url.origin === 'https://identitytoolkit.googleapis.com' &&
        (/^\/v[12]\/(?:recaptchaConfig|accounts:(?:signUp|sendOobCode|signInWithPassword|signInWithIdp|lookup))$/.test(url.pathname) ||
          (scenario.account && /^\/v1\/accounts:(?:update|delete)$/.test(url.pathname)));
      const allowed = (identity || refresh) && url.searchParams.get('key') === 'synthetic-local-only';
      if (!allowed) {failures.push('unexpected-external-request');return send('Fetch.failRequest', {requestId, errorReason: 'BlockedByClient'});}
      if (request.method === 'OPTIONS') {preflights++;return fulfill('', 204);}
      const action = url.pathname.split('/').at(-1);
      if (action === 'recaptchaConfig') {
        assert.equal(request.method, 'GET');
        configs++;
        if (scenario.name === 'config-unavailable' || (scenario.name === 'preload-failed' && configs === 1)) return fulfill({error: {code: 503, message: 'INTERNAL_ERROR'}}, 503);
        const enforcementState = scenario.name === 'preload-off' ? 'OFF' : scenario.name.endsWith('-audit') ? 'AUDIT' : 'ENFORCE';
        return fulfill({recaptchaKey: 'projects/local/keys/synthetic-key', recaptchaEnforcementState: [{provider: 'EMAIL_PASSWORD_PROVIDER', enforcementState}]});
      }
      assert.equal(request.method, 'POST');
      const header = Object.entries(request.headers).find(([k]) => k.toLowerCase() === 'x-firebase-appcheck')?.[1];
      const appCheck = !header ? 'missing' : header === appToken ? 'valid' : 'invalid';
      if (refresh) {
        assert.equal(appCheck, 'valid');
        const form = new URLSearchParams(request.postData);
        assert.equal(form.get('grant_type'), 'refresh_token');
        assert(form.get('refresh_token') === 'synthetic-refresh');
        calls.push({action, appCheck});
        accepted.push(action);
        return fulfill({access_token: issueToken(), refresh_token: 'synthetic-refresh', expires_in: '3600'});
      }
      const body = JSON.parse(request.postData ?? '{}');
      if (action === 'accounts:lookup') {
        assert(issuedIdToken && body.idToken === issuedIdToken);
        if (scenario.restart === 'late') {
          assert.equal(appCheck, 'missing');
          calls.push({action, appCheck});
          return fulfill({error: {code: 403, message: 'MISSING_APP_CREDENTIAL'}}, 403);
        }
        assert.equal(appCheck, 'valid');
        if (scenario.account || scenario.restart) {
          lookups++;
          calls.push({action, appCheck});
          accepted.push(action);
        }
        return fulfill({users: [{localId: uid, email, emailVerified: lookups >= 2,
          providerUserInfo: [{providerId: 'password', email, federatedId: email}],
          createdAt: String(Date.now()), lastLoginAt: String(Date.now())}]});
      }
      const verification = body.requestType === 'VERIFY_EMAIL';
      const captchaAction = verification ? undefined : {
        'accounts:signUp': 'signUpPassword',
        'accounts:signInWithPassword': 'signInWithPassword',
        'accounts:sendOobCode': 'getOobCode',
      }[action];
      const token = body.captchaResponse ?? body.captchaResp;
      if (token) {
        assert.equal(body.clientType, 'CLIENT_TYPE_WEB');
        assert.equal(body.recaptchaVersion, 'RECAPTCHA_ENTERPRISE');
        assert((captchaAction === 'getOobCode' ? body.captchaResp : body.captchaResponse) === token);
      }
      const captcha = !token ? 'missing' : token === 'synthetic-' + captchaAction ? 'valid' : 'invalid';
      calls.push({action, captcha, appCheck, requestType: body.requestType});
      const error = message => fulfill({error: {code: 400, message, errors: [{message}]}}, 400);
      if (appCheck === 'missing') return error('MISSING_APP_CREDENTIAL');
      if (appCheck === 'invalid') return error('INVALID_APP_CREDENTIAL');
      if (verification) {
        assert(issuedIdToken && body.idToken === issuedIdToken);
        if (scenario.name === 'verify-refused') return error('INVALID_APP_CREDENTIAL');
      }
      if (scenario.fixture) {
        const {serverMessage: message, status = 400} = scenario.fixture;
        return fulfill({error: {code: status, message, errors: [
          {message, domain: 'global', reason: status === 503 ? 'backendError' : 'invalid'},
        ]}}, status);
      }
      if (scenario.name === 'missing-after-fallback') return error('MISSING_RECAPTCHA_TOKEN');
      if (scenario.name === 'invalid-token') return error('CAPTCHA_CHECK_FAILED');
      if (scenario.name === 'dropped-response') return send('Fetch.failRequest', {requestId, errorReason: 'ConnectionClosed'});
      if (captchaAction && !['off-signup','preload-off'].includes(scenario.name)) {
        if (captcha === 'missing') return error('MISSING_RECAPTCHA_TOKEN');
        if (captcha === 'invalid') return error('INVALID_RECAPTCHA_TOKEN');
      }
      if (scenario.name === 'reset-unknown') return error('EMAIL_NOT_FOUND');
      if (scenario.account) {
        if (action === 'accounts:signInWithPassword' || action === 'accounts:signUp') {
          assert(body.email === email && body.password === 'synthetic-password');
        }
        if (scenario.restart === 'request-reset') {
          assert(action === 'accounts:sendOobCode' && body.requestType === 'PASSWORD_RESET' && body.email === email);
        }
        if (action === 'accounts:update' || action === 'accounts:delete') {
          assert(issuedIdToken && body.idToken === issuedIdToken);
          if (action === 'accounts:update') assert(body.password === 'synthetic-new-password');
        }
        if (scenario.refuse === action) return error('INVALID_APP_CREDENTIAL');
      }
      accepted.push(verification ? 'VERIFY_EMAIL' : action);
      if (scenario.loseResponse && calls.length === scenario.attempts) {
        return send('Fetch.failRequest', {requestId, errorReason: 'ConnectionClosed'});
      }
      if (action === 'accounts:sendOobCode') return fulfill({email});
      if (action === 'accounts:delete') return fulfill({});
      return fulfill({localId: uid, email, idToken: issueToken(), refreshToken: 'synthetic-refresh', expiresIn: '3600', registered: true});
    }
    try {
      if (scenario.privacy && scenario.restart === 'cold') {
        await send('Storage.clearDataForOrigin', {origin, storageTypes: 'all'});
      }
      await send('Fetch.enable', {patterns: [{urlPattern: '*', requestStage: 'Request'}]});
      await send('Page.navigate', {url: origin});
      const input = {name: scenario.name, warm: scenario.warm, appCheckToken, restart: scenario.restart};
      if (scenario.privacy) {
        input.privacy = {uid, email, warm: scenario.actions.some(action => action !== 'accounts:lookup')};
      }
      const result = await send('Runtime.evaluate', {expression: `(async()=>{for(let i=0;i<200;i++){if(window.registrationWebScenario)return window.registrationWebScenario(${JSON.stringify(input)});await new Promise(r=>setTimeout(r,25));}throw Error('local-suite-not-ready');})()`, awaitPromise: true, returnByValue: true});
      await Promise.all([...inflight]);
      assert.equal(result.exceptionDetails, undefined, 'browser scenario must settle');
      assert.deepEqual(failures, []);
      const value = result.result.value;assert.equal(value.sdk, registrationWebSdkVersion);
      if (scenario.privacy) {
        const {restart, actions, signedIn, restored, refuse} = scenario;
        const {storage, before} = value;
        if (restart === 'cold') assert.deepEqual(before, emptyStorage);
        assert.equal(value.outcome, refuse ? 'auth/invalid-app-credential' : 'success', scenario.name);
        assert.equal(value.restored, restored ? 'expected' : 'none', scenario.name);
        assert.equal(value.current, signedIn ? 'expected' : 'none', scenario.name);
        assert.equal(value.persisted, Boolean(signedIn), scenario.name);
        // The first heartbeat write happens asynchronously at startup.
        // Assert it once the SDK has sent a request, without forcing a write.
        if (restart === 'cold') assert([0, 1].includes(storage.heartbeat));
        assert.deepEqual(storage, {...emptyStorage, auth: signedIn ? 1 : 0,
          appCheck: restart === 'cold' ? 0 : 1,
          heartbeat: restart === 'cold' ? storage.heartbeat : 1}, scenario.name);
        assert.deepEqual(calls.map(c => c.action), actions, scenario.name);
        assert.deepEqual(accepted, (refuse ? actions.slice(0, -1) : actions).map(action =>
          action === 'accounts:sendOobCode' && restart !== 'request-reset' ? 'VERIFY_EMAIL' : action));
        assert(calls.every(c => c.appCheck === 'valid'));
        assert.equal(configs, Number(input.privacy.warm));
        assert.equal(captchaScripts, configs);
        Object.assign(storageTokens, {app: appToken, id: signedIn ? issuedIdToken : undefined});
        const summary = {stage: restart, before, storage, configs, captchaScripts, preflights, authCalls: calls.length};
        report.push(summary);
        console.log('PASS registration storage: ' + JSON.stringify(summary));
        continue;
      }
      if (scenario.restart) {
        const {restart, actions, signedIn} = scenario;
        assert.deepEqual(value, {sdk: registrationWebSdkVersion, restored: restart === 'early', signedIn, persisted: signedIn}, scenario.name);
        assert.deepEqual(calls.map(c => c.action), actions);
        assert.deepEqual(accepted, restart === 'late' ? [] : actions);
        assert(calls.every(c => c.appCheck === (restart === 'late' ? 'missing' : 'valid')));
        if (restart === 'login') {
          assert(issuedIdToken);
          Object.assign(sessionTokens, {app: appToken, id: issuedIdToken});
        }
        report.push({name: scenario.name, ...value, calls});
        console.log('PASS registration web: ' + scenario.name);
        continue;
      }
      assert.equal(value.outcome === 'success' ? 'success' : value.code, scenario.expected, JSON.stringify({scenario: scenario.name, calls}));
      if (scenario.fixture) assert.equal(value.message, scenario.fixture.message);
      assert.equal(calls.length, scenario.attempts);
      const verify = scenario.name.startsWith('verify-'), reset = scenario.name.startsWith('reset');
      const succeeded = scenario.expected === 'success';
      assert.equal(value.signedIn, scenario.account ? !succeeded : verify || (succeeded && !reset));
      assert(calls.every(c => c.appCheck === (scenario.appCheck ?? 'valid')));
      const expectedAction = reset ? 'accounts:sendOobCode' : scenario.name.startsWith('login') ?
        'accounts:signInWithPassword' : scenario.name.startsWith('google') ? 'accounts:signInWithIdp' : 'accounts:signUp';
      assert.equal(calls[0].action, expectedAction);
      // Separate all SDK attempts from the operations accepted by the stub.
      // A reported network error may already have consumed the only write.
      const applied = succeeded || scenario.loseResponse;
      if (scenario.account) {
        assert.deepEqual(calls.map(c => c.action), accountFlow.slice(0, scenario.attempts));
        assert.deepEqual(accepted, accountFlow.slice(0, applied ? scenario.attempts : scenario.attempts - 1));
        if (!succeeded) assert.equal(value.sameSession, true);
      } else if (verify) {
        assert.deepEqual(accepted, applied ? ['accounts:signUp', 'VERIFY_EMAIL'] : ['accounts:signUp']);
        assert.equal(calls[1].action, 'accounts:sendOobCode');
        assert.equal(calls[1].requestType, 'VERIFY_EMAIL');
        assert.equal(calls[1].captcha, 'missing');
      } else {
        assert.deepEqual(accepted, applied ? [expectedAction] : []);
        assert(calls.every(c => c.action === expectedAction));
      }
      if (reset) assert(calls.every(c => c.requestType === 'PASSWORD_RESET'));
      if (!verify && scenario.attempts === 2) assert.deepEqual(calls.map(c => c.captcha), ['missing', 'valid']);
      if (scenario.name === 'preload-failed') assert.equal(configs, 2);
      else if (scenario.warm) {
        assert.equal(configs, 1);
        assert.equal(calls[0].captcha, scenario.name === 'preload-off' ? 'missing' : scenario.captcha ?? 'valid');
      }
      if (scenario.name.startsWith('google')) assert.equal(calls[0].captcha, 'missing');
      report.push({name: scenario.name, ...value, calls});
      console.log('PASS registration web: ' + scenario.name);
    } finally {await chrome.send('Target.closeTarget', {targetId: page.targetId}).catch(() => {});stop();}
  }
  console.log(JSON.stringify({sdk: registrationWebSdkVersion, scenarios: report.length, passed: report.length, liveAuthRequests: 0, liveAssessments: 0}));
} finally {
  if (chrome) await chrome.close();
  server.closeAllConnections();await new Promise(r => server.close(r));
}
