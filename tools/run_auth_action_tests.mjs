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
const scenarios = [
  {name: 'reset-success', mode: 'resetPassword'}, {name: 'verification-success', mode: 'verifyEmail'},
  {name: 'recovery-success', mode: 'recoverEmail'}, {name: 'weak-password', mode: 'resetPassword'},
  {name: 'read-network-retry', mode: 'resetPassword'}, {name: 'write-response-lost', mode: 'resetPassword'},
  {name: 'verification-response-lost', mode: 'verifyEmail'}, {name: 'expired', mode: 'resetPassword'},
  {name: 'attestation-unavailable', mode: 'resetPassword'}, {name: 'auth-attestation-refused', mode: 'resetPassword'},
  {name: 'off-compatible', mode: 'verifyEmail'}, {name: 'protected-no-key', mode: 'verifyEmail'},
  {name: 'wrong-project', mode: 'verifyEmail'}, {name: 'malformed-link', mode: 'resetPassword'},
];
let chrome;
try {
  chrome = await isolatedChrome({executable, outputRoot: resolve(root, 'build', 'auth-action-tests')});
  for (const scenario of scenarios) {
    current = {config: structuredClone(config), configReads: 0, calls: [], failures: [], applied: 0};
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
    const view = () => evaluate(`({title:document.querySelector('#title').textContent, message:document.querySelector('#message').textContent,form:!document.querySelector('#password-form').hidden,retry:!document.querySelector('#retry').hidden, pending:document.querySelector('#submit-password').disabled,passwordPresent:!!document.querySelector('#password').value,search:location.search,href:document.querySelector('#continue').getAttribute('href')})`);
    const submit = () => evaluate(`(()=>{document.querySelector('#password').value='synthetic-password';document.querySelector('#confirmation').value='synthetic-password';document.querySelector('#password-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);
    const tasks = new Set();
    const stop = chrome.onEvent(message => {
      if (message.sessionId !== sessionId || message.method !== 'Fetch.requestPaused') return;
      const task = intercept(message.params).catch(error => state.failures.push(error.message));tasks.add(task);task.finally(() => tasks.delete(task));
    });
    async function intercept({requestId, request}) {
      const u = new URL(request.url);
      if (u.origin === origin) return send('Fetch.continueRequest', {requestId});
      const fulfill = (data, status = 200, type = 'application/json') => send('Fetch.fulfillRequest', {requestId, responseCode: status,
        responseHeaders: [{name: 'content-type', value: type}, {name: 'access-control-allow-origin', value: origin},
          {name: 'access-control-allow-headers', value: '*'}, {name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS'}],
        body: Buffer.from(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)).toString('base64')});
      const asset = u.pathname.split('/').at(-1);
      if (u.origin === 'https://www.gstatic.com' && u.pathname === '/firebasejs/' + registrationWebSdkVersion + '/' + asset && Object.hasOwn(assets, asset)) return fulfill(assets[asset], 200, 'text/javascript');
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
      if (appCheckRequest) {
        const now = Math.floor(Date.now()/1000), token = [{alg:'none'}, {sub:'synthetic-app',iat:now,exp:now+3600}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')+'.';
        return fulfill({token, ttl: '3600s'});
      }
      const body = JSON.parse(request.postData ?? '{}'), write = !!body.newPassword || u.pathname.endsWith(':update');
      assert.equal(body.oobCode, 'synthetic-code');
      const checked = Object.entries(request.headers).some(([k,v]) => k.toLowerCase() === 'x-firebase-appcheck' && v);
      state.calls.push({write, checked});
      if (scenario.name !== 'off-compatible') assert(checked, 'App Check must precede every action RPC');
      const error = value => fulfill({error:{code:400,message:value,errors:[{message:value}]}},400);
      if (scenario.name === 'expired') return error('EXPIRED_OOB_CODE');
      if (scenario.name === 'auth-attestation-refused') return error('INVALID_APP_CREDENTIAL');
      if (scenario.name === 'read-network-retry' && state.calls.length === 1) return send('Fetch.failRequest', {requestId, errorReason:'ConnectionClosed'});
      if (scenario.name === 'weak-password' && write && state.applied === 0) {state.applied++;return error('WEAK_PASSWORD');}
      if (!write) return fulfill({email:'synthetic@example.test',requestType:'PASSWORD_RESET'});
      state.applied++;
      if (scenario.name.endsWith('response-lost')) return send('Fetch.failRequest', {requestId,errorReason:'ConnectionClosed'});
      if (scenario.name === 'reset-success') return new Promise(resolve => {state.release = () => fulfill({}).then(resolve);});
      return fulfill({});
    }
    try {
      await send('Fetch.enable', {patterns:[{urlPattern:'*',requestStage:'Request'}]});
      const query = scenario.name === 'malformed-link' ? '?lang=en&mode=resetPassword' : '?lang=en&mode='+scenario.mode+'&oobCode=synthetic-code&apiKey=ignored-foreign-key&continueUrl=https://untrusted.invalid';
      await send('Page.navigate', {url:origin+'/auth/action'+query});await ready();
      let ui = await view();assert.equal(ui.search, query);assert.equal(ui.href, '/');
      assert(!ui.message.includes('synthetic-code'));
      if (['protected-no-key','wrong-project','malformed-link'].includes(scenario.name)) {assert.equal(ui.title,scenario.name==='malformed-link'?'Invalid request':'Verification configuration is unavailable');assert.equal(state.calls.length,0);}
      else if (scenario.name === 'attestation-unavailable') {assert.equal(ui.title,'Security verification failed');assert.equal(ui.retry,true);assert.equal(state.calls.length,0);}
      else if (scenario.name === 'auth-attestation-refused') {assert.equal(ui.title,'Security verification failed');assert.equal(ui.retry,true);}
      else if (scenario.name === 'expired') {assert.equal(ui.title,'This link cannot be used');assert.equal(ui.retry,false);}
      else if (scenario.name === 'verification-response-lost') {assert.equal(ui.title,'The outcome is not confirmed');assert.equal(ui.retry,false);assert.equal(state.calls.length,1);}
      else if (scenario.mode === 'resetPassword') {
        if (scenario.name === 'read-network-retry') {
          assert.equal(ui.title,'Could not connect');assert.equal(ui.retry,true);assert.equal(state.calls.length,1);
          await evaluate(`document.querySelector('#retry').click()`);await ready();ui = await view();
          assert.equal(state.calls.length,2);
        }
        assert.equal(ui.form,true);
        if (scenario.name === 'reset-success') {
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
        if (scenario.name === 'write-response-lost') {
          assert.equal(ui.title,'The outcome is not confirmed');assert.equal(ui.form,false);assert.equal(ui.passwordPresent,false);
          const before=state.calls.length;await submit();assert.equal(state.calls.length,before);
        } else assert.equal(ui.title,'Password changed');
      } else assert.equal(ui.title,scenario.mode==='recoverEmail'?'Account email recovered':'Email verified');
      await Promise.all([...tasks]);assert.deepEqual(state.failures,[]);
      console.log('PASS auth action: '+scenario.name);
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
