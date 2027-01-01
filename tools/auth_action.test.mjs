import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html = readFileSync(new URL('../web/auth-action.html', import.meta.url), 'utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\bimport\(/g, 'importSdk(');
async function page({search = '?lang=en&mode=verifyEmail&oobCode=synthetic-code', getToken = async () => ({}),
  applyActionCode = async () => {}, timers = {setTimeout, clearTimeout}, configPatch = {},
  language = 'en', load = async () => {}, beforeConfig = async () => {}, reload = () => {}} = {}) {
  const elements = new Map(), initialized = [], authOptions = [], tokenCalls = [], imports = [];
  const element = key => {
    if (!elements.has(key)) {
      const callbacks = {};
      elements.set(key, {hidden: false, value: '', callbacks, addEventListener: (name, fn) => callbacks[name] = fn,
        setAttribute(name, value) {this[name] = value;}, querySelector: () => element('#submit-password')});
    }
    return elements.get(key);
  };
  const config = {environment: 'dev', appUrl: 'https://shoutout-dev-46c81.web.app', hostingSite: 'shoutout-dev-46c81',
    registrationProtectionClient: true, appCheckSiteKey: 'synthetic_enterprise_key_12345', firebase: {projectId: 'shoutout-dev-46c81',
      apiKey: 'synthetic-key', appId: 'synthetic-app', authDomain: 'shoutout-dev-46c81.firebaseapp.com'}, ...configPatch};
  const memory = {};
  const document = {documentElement: {}, querySelector: element};
  const sdk = {
    initializeApp: (options, name) => {initialized.push({options, name});return {};},
    initializeAuth: (_, options) => {authOptions.push(options);return {};}, inMemoryPersistence: memory,
    initializeAppCheck: () => ({}), ReCaptchaEnterpriseProvider: function () {},
    getToken: (...args) => {tokenCalls.push(args[1]);return getToken(...args);}, applyActionCode,
    verifyPasswordResetCode: async () => 'synthetic@example.test', confirmPasswordReset: async () => {},
  };
  const translations = await runInNewContext(`(async()=>{${source}\nreturn text;})()`, {
    document, navigator: {language},
    location: {hostname: 'shoutout-dev-46c81.web.app', search, reload}, URLSearchParams, ...timers,
    fetch: async () => ({ok: true, json: async () => {await beforeConfig();return config;}}),
    importSdk: async url => {imports.push(url);await load(url);return sdk;},
  });
  return {element, initialized, authOptions, memory, tokenCalls, imports, document, translations};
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
  let resolveToken, applied = 0, calls = 0;
  const token = new Promise(r => resolveToken = r);
  const p = await page({getToken: async () => ++calls === 1 ? token : {}, applyActionCode: async () => applied++,
    timers: {setTimeout: (callback, ms) => {assert.equal(ms, 20000);if (calls === 1) {queueMicrotask(callback);return null;}return setTimeout(callback, ms);},clearTimeout: value => clearTimeout(value)}});
  assert.equal(p.element('#title').textContent, 'Security verification failed');assert.equal(applied, 0);
  resolveToken({});await Promise.resolve();assert.equal(applied, 0);
  // Use real deadlines for the explicit retry, without an automatic Auth replay.
  await p.element('#retry').callbacks.click();
  assert.equal(p.tokenCalls[1], true);assert.equal(applied, 1);
});
test('duplicate or unsupported link parameters never initialize Auth or attestation', async () => {
  for (const search of ['?mode=verifyEmail&oobCode=a&oobCode=b', '?mode=verifyEmail&mode=resetPassword&oobCode=a', '?mode=other&oobCode=a']) {
    const p = await page({search});assert.equal(p.initialized.length, 0);assert.equal(p.element('#title').textContent, 'Invalid request');
    assert.deepEqual(p.imports, []);
  }
});
test('invalid protected configuration cannot fall back to an unprotected action', async () => {
  for (const configPatch of [{firebase: null}, {appCheckSiteKey: null}, {appCheckSiteKey: 'invalid'}, {registrationProtectionClient: 'true'}]) {
    let applied = 0;
    const p = await page({configPatch, applyActionCode: async () => applied++});
    assert.equal(p.initialized.length, 0);assert.equal(applied, 0);
    assert.deepEqual(p.imports, []);
    assert.equal(p.element('#title').textContent, 'Verification configuration is unavailable');
    assert.equal(p.element('#retry').hidden, false);
  }
});

test('all app locales cover all action states and both password fields require ten characters', async () => {
  const {translations} = await page();
  const dart = readFileSync(new URL('../lib/l10n/app_localizations.dart', import.meta.url), 'utf8');
  const supported = dart.match(/supportedLocales = <Locale>\[([\s\S]*?)\];/)[1];
  const locales = [...supported.matchAll(/Locale\('([^']+)'\)/g)].map(m => m[1]);
  assert.deepEqual(Object.keys(translations).sort(), locales.sort());
  for (const [locale, copy] of Object.entries(translations)) {
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(translations.en).sort(), locale);
    for (const [key, value] of Object.entries(copy)) {
      const label = locale + '.' + key;
      assert.equal(Array.isArray(value), Array.isArray(translations.en[key]), label);
      if (Array.isArray(value)) assert.equal(value.length, 2, label);
      for (const part of [value].flat()) assert(typeof part === 'string' && part.trim(), label);
    }
    assert.match(copy.short[1], /\b10\b/);
    assert.match(copy.reset[1], /\b10\b/);
  }
  for (const id of ['password', 'confirmation']) {
    const tag = html.match(new RegExp('<input id="' + id + '"[^>]*>'))[0];
    assert.match(tag, /minlength="10"/);
  }
});

test('language and action determine the page title, controls and screen-reader label', async () => {
  for (const [param, language, expected] of [['FR-fr', 'cs', 'fr'], ['cs_CZ', 'en', 'cs'],
    ['', 'uk-UA', 'uk'], ['xx', 'fr', 'en'], ['constructor', 'cs', 'en']]) {
    for (const [mode, tab] of [['verifyEmail', 'tabVerify'], ['recoverEmail', 'tabRecover'], ['resetPassword', 'tabReset']]) {
      const p = await page({language, search: '?lang=' + param + '&mode=' + mode + '&oobCode=a'});
      const copy = p.translations[expected];
      assert.equal(p.document.documentElement.lang, expected);
      assert.equal(p.document.title, copy[tab] + ' · ShoutOut');
      assert.equal(p.element('#spinner')['aria-label'], copy.loading);
      assert.equal(p.element('#retry').textContent, copy.retry);
      assert.equal(p.element('#continue').textContent, copy.button);
      assert.equal(p.element('#submit-password').textContent, copy.savePassword);
      assert.equal(p.element('#title').textContent, copy[mode === 'verifyEmail' ? 'success' :
        mode === 'recoverEmail' ? 'recovered' : 'reset'][0]);
    }
  }
});

for (const stage of ['configuration', 'SDK']) {
  test('late ' + stage + ' cannot initialize Auth or launch a verification after timeout', async () => {
    let finish, started = false, writes = 0, reloads = 0;
    const stalled = new Promise(resolve => {finish = resolve;});
    const pause = () => {started = true;return stalled;};
    const p = await page({
      ...(stage === 'configuration' ? {beforeConfig: pause} : {load: pause}),
      applyActionCode: async () => writes++,
      reload: () => reloads++,
      timers: {
        setTimeout(callback, ms) {
          assert.equal(ms, 20000);
          // Run after the pending microtasks so the simulated JSON read can start.
          return setTimeout(() => {if (started) callback();}, 0);
        },
        clearTimeout,
      },
    });
    assert.equal(p.element('#title').textContent, 'Could not connect');
    for (const key of ['#retry', '#continue']) assert.equal(p.element(key).hidden, false);
    assert.equal(p.element('#spinner').hidden, true);
    assert.equal(p.imports.length, stage === 'configuration' ? 0 : 3);
    finish();
    await new Promise(resolve => setImmediate(resolve));
    if (stage === 'configuration') assert.deepEqual(p.imports, []);
    assert.equal(p.initialized.length, 0);
    assert.equal(writes, 0);
    assert.equal(reloads, 0);
    if (stage === 'SDK') {
      await p.element('#retry').callbacks.click();
      await p.element('#retry').callbacks.click();
      assert.equal(reloads, 1);
      assert.equal(writes, 0);
    }
  });
}
