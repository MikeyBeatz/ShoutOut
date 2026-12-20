// flutter build web --no-pub --no-web-resources-cdn --no-wasm-dry-run --target=test/support/registration_autofill_web.dart --output=build/registration-autofill-web
// node tools/run_registration_autofill.mjs
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {extname, resolve, sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {isolatedChrome} from './diagnostics/isolated_chrome.mjs';

const executable = [process.env.CHROME_EXECUTABLE, process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(x => x && existsSync(x));
if (!executable) throw Error('isolated-test-chrome-required');
const root = resolve('build/registration-autofill-web');
const origin = 'http://127.0.0.1:19876';
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm',
  '.json': 'application/json', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png'};
const chrome = await isolatedChrome({executable, outputRoot: resolve('build/registration-autofill-chrome')});
try {
  for (const mode of ['login', 'register', 'business']) {
    const {sessionId, targetId} = await chrome.page();
    const send = (method, params) => chrome.send(method, params, sessionId);
    const errors = [];
    // Serve only the fixture from disk. No page requests are forwarded.
    async function serve({requestId, request}) {
      const url = new URL(request.url);
      const file = resolve(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)));
      if (url.origin !== origin || !file.startsWith(root + sep) || !existsSync(file)) {
        if (url.hostname !== 'fonts.gstatic.com') errors.push('Unexpected request outside fixture');
        return send('Fetch.failRequest', {requestId, errorReason: 'BlockedByClient'});
      }
      return send('Fetch.fulfillRequest', {requestId, responseCode: 200,
        responseHeaders: [{name: 'content-type', value: mime[extname(file)] ?? 'application/octet-stream'}],
        body: readFileSync(file).toString('base64')});
    }
    const stop = chrome.onEvent(({sessionId: id, method, params}) => {
      if (id !== sessionId) return;
      if (method === 'Fetch.requestPaused') serve(params).catch(error => errors.push(error.message));
      if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled') {
        const message = params.args.map(x => x.value).join(' ');
        if (params.type === 'error' || message.includes('Null check operator')) errors.push(message);
      }
    });
    const evaluate = async expression => {
      const r = await send('Runtime.evaluate', {expression, returnByValue: true});
      if (r.exceptionDetails) throw Error('Fixture evaluation failed: ' + r.exceptionDetails.text);
      return r.result.value;
    };
    const control = (type, index) => evaluate('window.registrationControl?.("' + type + '",' + index + ')');
    const click = async (point, settle = true) => {
      const {x, y} = point;
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1});
      }
      if (settle) await delay(350);
    };
    const resize = width => send('Emulation.setDeviceMetricsOverride',
      {width, height: 900, deviceScaleFactor: 1, mobile: false});
    try {
      await send('Fetch.enable', {patterns: [{urlPattern: '*'}]});
      await send('Runtime.enable');
      await resize(960);
      await send('Page.navigate', {url: origin + '/?' + mode});
      for (let i = 0; i < 100 && !await control('field', 0); i++) await delay(100);
      assert(await control('field', 0), 'Fixture did not load');
      if (mode === 'register') await click(await control('register', 0));
      for (let index = 0; index < (mode === 'login' ? 1 : 2); index++) {
        await control('reveal', index);
        await delay(400);
        await click(await control('field', index));
        const active = property => evaluate('document.activeElement?.' + property);
        assert.equal(await active('tagName'), 'INPUT');
        const hint = mode === 'login' ? 'current-password' : 'new-password';
        assert.equal(await active('autocomplete'), hint);
        const value = 'local-only-password';
        await send('Input.insertText', {text: value});
        await delay(120);
        await evaluate('document.activeElement.setSelectionRange(3, 3)');
        await delay(120);
        assert.equal(await active('selectionStart'), 3);
        for (const hidden of [false, true]) {
          await click(await control('toggle', index));
          assert.equal((await control('field', index)).hidden, hidden);
          await resize(hidden ? 960 : 920);
          await delay(350);
          assert.deepEqual(errors, []);
          assert.equal(await active('autocomplete'), hint);
          assert.equal(await active('value'), value);
          assert.equal(await active('selectionStart'), 3);
          assert.equal(await active('selectionEnd'), 3);
        }
        const toggle = await control('toggle', index);
        await click(toggle, false);
        await click(toggle);
        assert.equal((await control('field', index)).hidden, true);
        await send('Input.insertText', {text: 'x'});
        assert.equal(await active('value'), value.slice(0, 3) + 'x' + value.slice(3));
        assert.deepEqual(errors, []);
        console.log('PASS', mode, index);
      }
    } finally {
      stop();
      await chrome.send('Target.closeTarget', {targetId});
    }
  }
} finally {
  await chrome.close();
}
