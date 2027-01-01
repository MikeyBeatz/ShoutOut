// Actual HTML + actual pinned SDK in isolated Chrome. All provider RPCs mocked.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, dirname} from 'node:path';
import {isolatedChrome} from './diagnostics/isolated_chrome.mjs';
import {registrationWebSdk, registrationWebSdkVersion} from './registration_web_sdk.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assets = await registrationWebSdk(root, {offline: process.env.REGISTRATION_SDK_OFFLINE === '1'});
const html = readFileSync(new URL('../web/auth-action.html', import.meta.url));
const executable = [process.env.CHROME_EXECUTABLE, process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(x => x && existsSync(x));
if (!executable) throw Error('isolated-test-chrome-required');
const config = {environment: 'dev', appUrl: 'https://shoutout-dev-46c81.web.app', hostingSite: 'shoutout-dev-46c81',
  registrationProtectionClient: true, appCheckSiteKey: 'synthetic_enterprise_site_key_only_12345',
  firebase: {projectId: 'shoutout-dev-46c81', apiKey: 'synthetic-local-only', appId: '1:696035472864:web:synthetic', messagingSenderId: '696035472864', authDomain: 'shoutout-dev-46c81.firebaseapp.com'}};
let current;
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('content-type', path === '/app-config.json' ? 'application/json' : 'text/html');
  if (path === '/app-config.json') {current.configReads++;return res.end(JSON.stringify(current.config));}
  if (path === '/auth/action') return res.end(html);
  res.writeHead(404);res.end('');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + server.address().port;
const expiredTitles = {
  cs: 'Odkaz nelze použít', en: 'This link cannot be used', de: 'Link ungültig',
  fr: 'Lien inutilisable', it: 'Link inutilizzabile', eo: 'Neuzebla ligilo',
  pl: 'Nie można użyć tego linku', sk: 'Odkaz sa nedá použiť',
  uk: 'Не вдається скористатися посиланням', vi: 'Không thể dùng liên kết này',
};
const scenarios = [
  {name: 'reset-success', mode: 'resetPassword'}, {name: 'verification-success', mode: 'verifyEmail'},
  {name: 'recovery-success', mode: 'recoverEmail'}, {name: 'weak-password', mode: 'resetPassword'},
  {name: 'read-network-retry', mode: 'resetPassword'}, {name: 'write-response-lost', mode: 'resetPassword'},
  {name: 'verification-response-lost', mode: 'verifyEmail'},
  ...Object.keys(expiredTitles).map(lang => ({name:'expired', mode:'resetPassword', lang})),
  {name: 'expired-during-submit', mode: 'resetPassword'},
  {name: 'password-length', mode: 'resetPassword', lang: 'cs'},
  {name: 'password-mismatch', mode: 'resetPassword', lang: 'de'},
  {name: 'sdk-offline', mode: 'verifyEmail', lang: 'fr'},
  {name: 'config-offline', mode: 'recoverEmail'},
  {name: 'attestation-unavailable', mode: 'resetPassword'},
  {name: 'auth-attestation-refused', mode: 'resetPassword', fault: 'invalid'},
  {name: 'reset-write-attestation-refused', mode: 'resetPassword', fault: 'invalid', onSubmit: true},
  {name: 'verification-attestation-missing', mode: 'verifyEmail', fault: 'missing'},
  {name: 'verification-attestation-refused', mode: 'verifyEmail', fault: 'invalid'},
  {name: 'recovery-attestation-refused', mode: 'recoverEmail', fault: 'invalid'},
  {name: 'off-compatible', mode: 'verifyEmail'}, {name: 'protected-no-key', mode: 'verifyEmail'},
  {name: 'wrong-project', mode: 'verifyEmail'}, {name: 'malformed-link', mode: 'resetPassword'},
];
let chrome;
try {
  chrome = await isolatedChrome({executable, loopbackOnly: true, outputRoot: resolve(root, 'build', 'auth-action-tests')});
  for (const scenario of scenarios) {
    current = {config: structuredClone(config), configReads: 0, calls: [], failures: [], applied: 0, exchanges: 0,
      modules: 0, offline: scenario.name === 'sdk-offline'};
    const state = current;
    if (['off-compatible', 'protected-no-key'].includes(scenario.name)) delete state.config.appCheckSiteKey;
    if (scenario.name === 'off-compatible') state.config.registrationProtectionClient = false;
    if (scenario.name === 'wrong-project') state.config.firebase.projectId = 'wrong-project';
    const {browserContextId} = await chrome.send('Target.createBrowserContext');
    const {targetId} = await chrome.send('Target.createTarget', {url: 'about:blank', browserContextId});
    const {sessionId} = await chrome.send('Target.attachToTarget', {targetId, flatten: true});
    const send = (method, params) => chrome.send(method, params, sessionId);
    const evaluate = async expression => {
      const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
      assert.equal(r.exceptionDetails, undefined, 'page evaluation must settle');return r.result.value;
    };
    const ready = () => evaluate(`(async()=>{for(let i=0;i<400;i++){const s=document.querySelector('#spinner'),b=document.querySelector('#submit-password');if(s?.hidden&&!b.disabled)return true;await new Promise(r=>setTimeout(r,25));}throw Error('action-page-not-ready');})()`);
    const view = () => evaluate(`({
      title:document.querySelector('#title').textContent, message:document.querySelector('#message').textContent,
      form:!document.querySelector('#password-form').hidden, retry:!document.querySelector('#retry').hidden,
      pending:document.querySelector('#submit-password').disabled,
      passwordPresent:!!(document.querySelector('#password').value || document.querySelector('#confirmation').value),
      search:location.search, href:document.querySelector('#continue').getAttribute('href'),
      back:!document.querySelector('#continue').hidden, lang:document.documentElement.lang,
      focused:document.activeElement.id, overflow:document.documentElement.scrollWidth>innerWidth
    })`);
    const submit = () => evaluate(`(()=>{document.querySelector('#password').value='synthetic-password';document.querySelector('#confirmation').value='synthetic-password';document.querySelector('#password-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);
    const tasks = new Set();
    const stop = chrome.onEvent(message => {
      if (message.sessionId !== sessionId || message.method !== 'Fetch.requestPaused') return;
      const task = intercept(message.params).catch(error => {
        state.failures.push(error.message);
        return send('Fetch.failRequest', {requestId: message.params.requestId, errorReason: 'BlockedByClient'}).catch(() => {});
      });
      tasks.add(task);task.finally(() => tasks.delete(task));
    });
    async function intercept({requestId, request}) {
      const u = new URL(request.url);
      if (Object.entries(request.headers).some(([k,v]) => k.toLowerCase() === 'referer' && /oobCode|synthetic-code/.test(v))) {
        state.failures.push('action-code-in-referrer');
      }
      if (u.origin === origin && u.pathname === '/app-config.json' && scenario.name === 'config-offline') {
        return send('Fetch.failRequest', {requestId, errorReason:'ConnectionClosed'});
      }
      if (u.origin === origin) return send('Fetch.continueRequest', {requestId});
      const fulfill = (data, status = 200, type = 'application/json') => send('Fetch.fulfillRequest', {requestId, responseCode: status,
        responseHeaders: [{name: 'content-type', value: type}, {name: 'access-control-allow-origin', value: origin},
          {name: 'access-control-allow-headers', value: '*'}, {name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS'}],
        body: Buffer.from(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)).toString('base64')});
      const asset = u.pathname.split('/').at(-1);
      if (u.origin === 'https://www.gstatic.com' && u.pathname === '/firebasejs/' + registrationWebSdkVersion + '/' + asset && Object.hasOwn(assets, asset)) {
        state.modules++;
        if (state.offline) return send('Fetch.failRequest', {requestId, errorReason:'ConnectionClosed'});
        return fulfill(assets[asset], 200, 'text/javascript');
      }
      if (u.origin === 'https://www.google.com' && u.pathname === '/recaptcha/enterprise.js') {
        const execution = scenario.name === 'attestation-unavailable' ? 'Promise.reject(Error("synthetic-unavailable"))' : 'Promise.resolve("synthetic-attestation")';
        return fulfill('(()=>{let done;window.grecaptcha={enterprise:{ready:f=>f(),render:(_,o)=>{done=o.callback;return 1},execute:()=>{'+
          (scenario.name === 'attestation-unavailable' ? '' : 'done();')+'return '+execution+'}}};})();', 200, 'text/javascript');
      }
      const authRequest = u.origin === 'https://identitytoolkit.googleapis.com' && /^\/v1\/accounts:(?:update|resetPassword)$/.test(u.pathname);
      const appCheckRequest = u.origin === 'https://content-firebaseappcheck.googleapis.com' && /^\/v1\/projects\/shoutout-dev-46c81\/apps\/[^/]+:exchangeRecaptchaEnterpriseToken$/.test(u.pathname);
      if (!(authRequest || appCheckRequest) || u.searchParams.get('key') !== 'synthetic-local-only') {
        state.failures.push('unexpected-provider-path:' + u.origin + u.pathname);return send('Fetch.failRequest', {requestId, errorReason: 'BlockedByClient'});
      }
      if (request.method === 'OPTIONS') return fulfill('', 204);
      assert.equal(request.method, 'POST');
      const body = JSON.parse(request.postData ?? '{}');
      if (appCheckRequest) {
        assert.equal(body.recaptcha_enterprise_token, 'synthetic-attestation');
        const now = Math.floor(Date.now() / 1000), sequence = ++state.exchanges;
        state.token = [{alg: 'none'}, {sub: 'synthetic-app', sequence, iat: now, exp: now + 3600}]
          .map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
        const empty = scenario.fault === 'missing' && sequence === 1;
        return fulfill({token: empty ? '' : state.token, ttl: '3600s'});
      }
      const write = !!body.newPassword || u.pathname.endsWith(':update');
      assert.equal(u.pathname, scenario.mode === 'resetPassword' ? '/v1/accounts:resetPassword' : '/v1/accounts:update');
      assert.equal(body.oobCode, 'synthetic-code');
      const header = Object.entries(request.headers).find(([k]) => k.toLowerCase() === 'x-firebase-appcheck')?.[1];
      // Revoke only the first issued token. A replay without a fresh exchange must fail.
      const revoked = scenario.fault === 'invalid' && state.exchanges === 1 && (!scenario.onSubmit || write);
      const check = !header ? 'missing' : header !== state.token || revoked ? 'invalid' : 'valid';
      state.calls.push({write, check});
      const error = value => fulfill({error:{code:400,message:value,errors:[{message:value}]}},400);
      if (scenario.name === 'off-compatible') assert.equal(check, 'missing');
      else if (check !== 'valid') {
        assert.equal(check, scenario.fault);
        return error(check === 'missing' ? 'MISSING_APP_CREDENTIAL' : 'INVALID_APP_CREDENTIAL');
      }
      if (scenario.name === 'expired' || (scenario.name === 'expired-during-submit' && write)) return error('EXPIRED_OOB_CODE');
      if (scenario.name === 'read-network-retry' && state.calls.length === 1) return send('Fetch.failRequest', {requestId, errorReason:'ConnectionClosed'});
      if (scenario.name === 'weak-password' && write && state.calls.length === 2) return error('WEAK_PASSWORD');
      if (!write) return fulfill({email:'synthetic@example.test',requestType:'PASSWORD_RESET'});
      state.applied++;
      assert.equal(state.applied, 1, 'a code must never be applied twice');
      if (scenario.name.endsWith('response-lost')) return send('Fetch.failRequest', {requestId,errorReason:'ConnectionClosed'});
      if (scenario.name === 'reset-success') return new Promise(resolve => {state.release = () => fulfill({}).then(resolve);});
      return fulfill({});
    }
    try {
      await send('Fetch.enable', {patterns:[{urlPattern:'*',requestStage:'Request'}]});
      await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:true});
      if (['password-mismatch','sdk-offline'].includes(scenario.name)) {
        await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
      }
      const lang = scenario.lang ?? 'en';
      const query = scenario.name === 'malformed-link' ? '?lang=en&mode=resetPassword' : '?lang='+lang+'&mode='+scenario.mode+'&oobCode=synthetic-code&apiKey=ignored-foreign-key&continueUrl=https://untrusted.invalid';
      await send('Page.navigate', {url:origin+'/auth/action'+query});await ready();
      let ui = await view();assert.equal(ui.search, query);assert.equal(ui.href, '/');
      assert(!ui.message.includes('synthetic-code'));assert.equal(ui.lang,lang);assert(ui.back);assert(!ui.overflow);
      if (['protected-no-key','wrong-project','malformed-link'].includes(scenario.name)) {
        assert.equal(ui.title,scenario.name==='malformed-link'?'Invalid request':'Verification configuration is unavailable');
        assert.equal(state.calls.length,0);assert.equal(state.modules,0);
        if (scenario.name === 'malformed-link') assert.equal(state.configReads,0);
      }
      else if (scenario.name === 'config-offline') {
        assert.equal(ui.title,'Could not connect');assert(ui.retry);
        assert.equal(state.modules,0);assert.equal(state.calls.length,0);
      }
      else if (scenario.name === 'sdk-offline') {
        assert.equal(ui.title,'Connexion impossible');assert(ui.retry);assert(state.modules>0);
        assert.equal(state.calls.length,0);
        state.offline = false;
        await evaluate("document.querySelector('#retry').click()");
        for (let i=0; i<200 && state.configReads<2; i++) await new Promise(r=>setTimeout(r,20));
        assert.equal(state.configReads,2);await ready();
        ui = await view();
        assert.equal(ui.title,'Adresse e-mail vérifiée');assert.equal(ui.search,query);assert(!ui.retry);
        assert.equal(state.calls.length,1);assert.equal(state.applied,1);
      }
      else if (scenario.name === 'attestation-unavailable') {assert.equal(ui.title,'Security verification failed');assert.equal(ui.retry,true);assert.equal(state.calls.length,0);}
      else if (scenario.fault) {
        const reset = scenario.mode === 'resetPassword';
        if (scenario.onSubmit) {
          assert(ui.form);
          await submit();await ready();ui = await view();
        }
        assert.equal(ui.title, 'Security verification failed');
        assert.equal(ui.retry, !scenario.onSubmit);
        assert.equal(ui.form, !!scenario.onSubmit);
        assert.equal(ui.passwordPresent, !!scenario.onSubmit);
        assert.equal(state.applied, 0);
        assert.equal(state.exchanges, 1);
        assert.equal(state.calls.length, scenario.onSubmit ? 2 : 1);
        assert.deepEqual(state.calls.at(-1), {write: !reset || !!scenario.onSubmit, check: scenario.fault});
        // Explicit retry only, with the original code and exactly one new token.
        if (scenario.onSubmit) await evaluate("document.querySelector('#password-form').requestSubmit()");
        else await evaluate("document.querySelector('#retry').click()");
        await ready();ui = await view();
        if (reset && !scenario.onSubmit) {
          assert(ui.form);
          await submit();await ready();ui = await view();
        }
        assert.equal(ui.title, reset ? 'Password changed' : scenario.mode === 'verifyEmail' ? 'Email verified' : 'Account email recovered');
        assert(!ui.retry && !ui.form && !ui.passwordPresent);
        assert.equal(state.exchanges, 2);
        assert.equal(state.calls.length, reset ? 3 : 2);
        assert.deepEqual(state.calls.at(-1), {write: true, check: 'valid'});
        assert.equal(state.applied, 1);
      }
      else if (scenario.name === 'expired') {assert.equal(ui.title,expiredTitles[lang]);assert(!ui.retry);assert(!ui.form);}
      else if (scenario.name === 'verification-response-lost') {assert.equal(ui.title,'The outcome is not confirmed');assert.equal(ui.retry,false);assert.equal(state.calls.length,1);}
      else if (scenario.name === 'password-mismatch') {
        assert(ui.form);
        await evaluate(`(() => {
          document.querySelector('#password').value='synthetic-password';
          document.querySelector('#confirmation').value='other-password';
          document.querySelector('#submit-password').click();
        })()`);
        ui = await view();
        assert.equal(ui.title,'Passwörter stimmen nicht überein');
        assert.equal(ui.focused,'confirmation');assert(ui.form);assert(!ui.overflow);
        assert.equal(state.calls.filter(c=>c.write).length,0);
      }
      else if (scenario.mode === 'resetPassword') {
        if (scenario.name === 'read-network-retry') {
          assert.equal(ui.title,'Could not connect');assert.equal(ui.retry,true);assert.equal(state.calls.length,1);
          await evaluate(`document.querySelector('#retry').click()`);await ready();ui = await view();
          assert.equal(state.calls.length,2);
        }
        assert.equal(ui.form,true);
        if (scenario.name === 'password-length') {
          for (const n of [7, 8, 9, 10]) {
            for (const field of ['password','confirmation']) {
              await evaluate(`document.getElementById('${field}').select()`);
              await send('Input.insertText',{text:'abcdefghij'.slice(0,n)});
            }
            assert.equal(await evaluate("document.querySelector('#password-form').checkValidity()"),n === 10);
            await evaluate("document.querySelector('#password-form').requestSubmit()");
            await ready();
            const result = await view();
            assert.equal(state.calls.filter(c=>c.write).length,n === 10 ? 1 : 0);
            assert.equal(result.title,n === 10 ? 'Heslo bylo změněno' : 'Heslo je příliš krátké');
            assert(!result.overflow);
            if (n < 10) {
              assert.equal(result.focused,'password');assert(result.form);assert(result.message.includes('10'));
            } else assert(!result.passwordPresent);
          }
        } else if (scenario.name === 'reset-success') {
          await submit();await submit();
          for(let i=0;i<200&&!state.release;i++)await new Promise(r=>setTimeout(r,10));
          assert(state.release);assert.equal((await view()).pending,true);assert.equal(state.calls.filter(c=>c.write).length,1);
          await state.release();state.release=null;
        } else await submit();
        await ready();ui=await view();
        if (scenario.name === 'weak-password') {
          assert.equal(ui.title,'Choose a stronger password');assert.equal(ui.form,true);assert.equal(ui.passwordPresent,true);
          await submit();await ready();ui=await view();
        }
        if (['write-response-lost', 'expired-during-submit'].includes(scenario.name)) {
          assert.equal(ui.title,scenario.name === 'expired-during-submit' ? expiredTitles.en : 'The outcome is not confirmed');
          assert(!ui.form);assert(!ui.passwordPresent);assert(!ui.retry);
          const before=state.calls.length;await submit();assert.equal(state.calls.length,before);
        } else assert.equal(ui.title,lang === 'cs' ? 'Heslo bylo změněno' : 'Password changed');
      } else assert.equal(ui.title,scenario.mode==='recoverEmail'?'Account email recovered':'Email verified');
      await Promise.all([...tasks]);assert.deepEqual(state.failures,[]);
      console.log('PASS auth action: '+scenario.name+' '+lang);
    } catch (error) {
      console.error(JSON.stringify({scenario:scenario.name,failures:state.failures,calls:state.calls,configReads:state.configReads}));throw error;
    } finally {
      if(state.release)await state.release();
      await chrome.send('Target.closeTarget',{targetId}).catch(()=>{});stop();
      await chrome.send('Target.disposeBrowserContext',{browserContextId});
    }
  }
  console.log(JSON.stringify({scenarios:scenarios.length,liveAuthRequests:0,liveAssessments:0,realHtml:true,sdk:registrationWebSdkVersion}));
} finally {if(chrome)await chrome.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
