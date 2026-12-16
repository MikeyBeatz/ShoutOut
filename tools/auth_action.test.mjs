import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html = readFileSync(new URL('../web/auth-action.html', import.meta.url), 'utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^\s*import .*;$/gm, '');
async function page({search = '?lang=en&mode=verifyEmail&oobCode=synthetic-code', getToken = async () => ({}),
  applyActionCode = async () => {}, timers = {setTimeout, clearTimeout}, configPatch = {}} = {}) {
  const elements = new Map(), initialized = [], authOptions = [], tokenCalls = [];
  const element = key => {
    if (!elements.has(key)) {
      const callbacks = {};
      elements.set(key, {hidden: false, value: '', callbacks, addEventListener: (name, fn) => callbacks[name] = fn,
        querySelector: () => element('#submit-password')});
    }
    return elements.get(key);
  };
  const config = {environment: 'dev', appUrl: 'https://shoutout-dev-46c81.web.app', hostingSite: 'shoutout-dev-46c81',
    registrationProtectionClient: true, appCheckSiteKey: 'synthetic_enterprise_key_12345', firebase: {projectId: 'shoutout-dev-46c81',
      apiKey: 'synthetic-key', appId: 'synthetic-app', authDomain: 'shoutout-dev-46c81.firebaseapp.com'}, ...configPatch};
  const memory = {};
  await runInNewContext(`(async()=>{${source}})()`, {
    document: {documentElement: {}, querySelector: element}, navigator: {language: 'en'},
    location: {hostname: 'shoutout-dev-46c81.web.app', search}, URLSearchParams, ...timers,
    fetch: async () => ({ok: true, json: async () => config}),
    initializeApp: (options, name) => {initialized.push({options, name});return {};},
    initializeAuth: (_, options) => {authOptions.push(options);return {};}, inMemoryPersistence: memory,
    initializeAppCheck: () => ({}), ReCaptchaEnterpriseProvider: function () {},
    getToken: (...args) => {tokenCalls.push(args[1]);return getToken(...args);}, applyActionCode,
    verifyPasswordResetCode: async () => 'synthetic@example.test', confirmPasswordReset: async () => {},
  });
  return {element, initialized, authOptions, memory, tokenCalls};
}
test('action page pins the same SDK and never puts provider details into displayed errors', () => {
  const imports = [...html.matchAll(/https:\/\/www.gstatic.com\/firebasejs\/([^/]+)\/firebase-[^']+/g)];
  assert.equal(imports.length, 3);assert(imports.every(m => m[1] === '12.19.0'));
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert(!html.includes('console.'));assert(!html.includes('error.message'));
});
test('link actions use a named in-memory session and only locally supplied Firebase configuration', async () => {
  let applied = 0;
  const p = await page({search: '?lang=en&mode=verifyEmail&oobCode=synthetic-code&apiKey=foreign-key',applyActionCode: async () => applied++});
  assert.equal(applied, 1);assert.equal(p.initialized[0].name, 'shoutout-email-action');
  assert.equal(p.initialized[0].options.apiKey, 'synthetic-key');assert.equal(p.authOptions[0].persistence, p.memory);
  assert.equal(p.element('#title').textContent, 'Email verified');
});
test('a verification timeout settles the UI and cannot launch a late mutation; explicit retry is safe', async () => {
  let resolveToken, applied = 0, calls = 0, deadlines = 0;
  const token = new Promise(r => resolveToken = r);
  const p = await page({getToken: async () => ++calls === 1 ? token : {}, applyActionCode: async () => applied++,
    timers: {setTimeout: (callback, ms) => {assert.equal(ms, 20000);if (++deadlines === 1) {queueMicrotask(callback);return null;}return setTimeout(callback, ms);},clearTimeout: value => clearTimeout(value)}});
  assert.equal(p.element('#title').textContent, 'Security verification failed');assert.equal(applied, 0);
  resolveToken({});await Promise.resolve();assert.equal(applied, 0);
  // Use real deadlines for the explicit retry, without an automatic Auth replay.
  await p.element('#retry').callbacks.click();
  assert.equal(p.tokenCalls[1], true);assert.equal(applied, 1);
});
test('duplicate or unsupported link parameters never initialize Auth or attestation', async () => {
  for (const search of ['?mode=verifyEmail&oobCode=a&oobCode=b', '?mode=verifyEmail&mode=resetPassword&oobCode=a', '?mode=other&oobCode=a']) {
    const p = await page({search});assert.equal(p.initialized.length, 0);assert.equal(p.element('#title').textContent, 'Invalid request');
  }
});
test('invalid protected configuration cannot fall back to an unprotected action', async () => {
  for (const configPatch of [{firebase: null}, {appCheckSiteKey: null}, {appCheckSiteKey: 'invalid'}, {registrationProtectionClient: 'true'}]) {
    let applied = 0;
    const p = await page({configPatch, applyActionCode: async () => applied++});
    assert.equal(p.initialized.length, 0);assert.equal(applied, 0);
    assert.equal(p.element('#title').textContent, 'Verification configuration is unavailable');
    assert.equal(p.element('#retry').hidden, false);
  }
});
