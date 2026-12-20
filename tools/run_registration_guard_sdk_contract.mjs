// Real browser SDK -> isolated Auth Emulator -> local HTTP blocking callback,
// plus in-memory Auth responses for paths the emulator does not reproduce.
// Only public, hash-pinned SDK asset preparation may use the network. The SDK
// operation and emulator callback are restricted to our own loopback servers.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, readFile, writeFile, rm, lstat, realpath} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, dirname, isAbsolute, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {registrationWebSdk, registrationWebSdkVersion} from './registration_web_sdk.mjs';
import {registrationGuardWireMessage} from '../functions/registration_guard_error.js';

const file = fileURLToPath(import.meta.url), root = resolve(dirname(file), '..');
const projectId = 'demo-registration-guard-errors';
const fail = reason => {throw Error('registration-sdk-contract-' + reason);};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function below(parent, target) {
  const path = relative(resolve(parent), resolve(target));
  return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}
async function bounded(promise, milliseconds, reason) {
  let timer;
  try {return await Promise.race([promise, new Promise((_, reject) => {timer = setTimeout(() => reject(Error('registration-sdk-contract-' + reason)), milliseconds);})]);}
  finally {clearTimeout(timer);}
}
function child(args, env) {
  const process = spawn(globalThis.process.execPath, args, {cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
  const row = {process, messages: [], exited: false, error: null};
  // Bound child log volume; never dump arbitrary SDK/emulator payloads.
  let outputBytes = 0;
  for (const stream of [process.stdout, process.stderr]) stream.on('data', bytes => {outputBytes += bytes.length;if (outputBytes > 262144) process.kill();});
  process.on('message', message => row.messages.push(message));
  row.done = new Promise(resolve => {
    process.once('error', error => {row.error = error;});
    process.once('close', (code, signal) => {row.exited = true;resolve({code, signal});});
  });
  return row;
}
async function stopChild(row) {
  if (!row || row.exited) return;
  if (row.process.connected) row.process.send({stop: true}, () => {});
  try {await bounded(row.done, 3000, 'owned-child-grace-timeout');}
  catch {row.process.kill();await bounded(row.done, 3000, 'owned-child-stop-timeout');}
}
function childFailure(row) {
  return row.messages.find(message => message?.failed === true)?.reason ?? (row.error ? 'child-spawn-failed' : 'child-exited');
}
function findFlutter() {
  const names = globalThis.process.platform === 'win32' ? ['flutter.bat', 'flutter.exe', 'flutter'] : ['flutter'];
  const candidates = [globalThis.process.env.FLUTTER_BIN, ...((globalThis.process.env.PATH ?? '').split(delimiter).flatMap(dir => names.map(name => resolve(dir, name))))];
  const bin = candidates.find(path => path && existsSync(path));
  if (!bin) fail('flutter-required');
  const sdk = resolve(dirname(bin), '..'), dart = resolve(sdk, 'bin/cache/dart-sdk/bin', globalThis.process.platform === 'win32' ? 'dart.exe' : 'dart');
  const snapshot = resolve(sdk, 'bin/cache/flutter_tools.snapshot'), packages = resolve(sdk, 'packages/flutter_tools/.dart_tool/package_config.json');
  if (![dart, snapshot, packages].every(existsSync)) fail('prepared-flutter-required');
  return {dart, snapshot, packages};
}
async function runFlutter(capture) {
  const {dart, snapshot, packages} = findFlutter();
  const test = spawn(dart, ['--disable-dart-dev', '--packages=' + packages, snapshot, 'test', 'tools/fixtures/registration_guard_sdk_contract_test.dart',
    '--no-pub', '--dart-define=REGISTRATION_GUARD_SDK_CAPTURE=' + capture], {cwd: root, env: globalThis.process.env, windowsHide: true, stdio: 'inherit'});
  const done = new Promise(resolve => {test.once('error', () => resolve(-1));test.once('close', code => resolve(code));});
  try {if (await bounded(done, 180000, 'flutter-timeout') !== 0) fail('dart-parser-contract-failed');}
  finally {if (test.exitCode === null) {test.kill();await bounded(done, 3000, 'flutter-stop-timeout');}}
}
async function freePorts() {
  const servers = [createServer(), createServer()];
  try {
    for (const server of servers) await new Promise((resolve, reject) => {server.once('error', reject);server.listen(0, '127.0.0.1', resolve);});
    return servers.map(server => server.address().port);
  } finally {for (const server of servers) if (server.listening) await new Promise(resolve => server.close(resolve));}
}
function isolatedConfig() {
  const directory = globalThis.process.env.XDG_CONFIG_HOME;
  if (!directory || !isAbsolute(directory) || !globalThis.process.env.XDG_CACHE_HOME) fail('isolated-xdg-required');
  const require = createRequire(new URL('./package.json', import.meta.url));
  const {configstore} = require('firebase-tools/lib/configstore.js');
  if (!below(directory, configstore.path) || Object.keys(configstore.all).length !== 0) fail('isolated-empty-cli-config-required');
  return require;
}
async function emulatorChild(port, callbackPort) {
  const require = isolatedConfig(), http = require('node:http'), https = require('node:https');
  let externalRequests = 0;
  const allowed = value => {
    try {
      const url = typeof value === 'string' || value instanceof URL ? new URL(value) : new URL((value.protocol ?? 'http:') + '//' + (value.hostname ?? value.host) + ':' + value.port + (value.path ?? '/'));
      return url.href === 'http://127.0.0.1:' + callbackPort + '/guard';
    } catch {return false;}
  };
  const request = http.request;
  http.request = function(...args) {if (!allowed(args[0])) {externalRequests++;fail('emulator-external-request-forbidden');}return Reflect.apply(request, this, args);};
  http.get = (...args) => {const result = http.request(...args);result.end();return result;};
  https.request = https.get = () => {externalRequests++;fail('emulator-external-request-forbidden');};
  const localFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    if (!allowed(input) || options?.method !== 'POST') {externalRequests++;fail('emulator-fetch-forbidden');}
    return localFetch(input, {...options, redirect: 'error', signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000)});
  };
  const {AuthEmulator, SingleProjectMode} = require('firebase-tools/lib/emulator/auth/index.js');
  const emulator = new AuthEmulator({projectId, host: '127.0.0.1', port, singleProjectMode: SingleProjectMode.ERROR});
  let closing = false;
  const close = async () => {
    if (closing) return;closing = true;
    await emulator.stop();
    if (globalThis.process.connected) {globalThis.process.send({stopped: true, externalRequests});globalThis.process.disconnect();}
  };
  globalThis.process.on('message', message => {if (message?.stop === true) close().catch(() => {globalThis.process.exitCode = 1;});});
  globalThis.process.once('disconnect', () => {close().catch(() => {globalThis.process.exitCode = 1;});});
  globalThis.process.once('SIGINT', () => {close().catch(() => {globalThis.process.exitCode = 1;});});
  await emulator.start();
  globalThis.process.send({ready: true, port, externalRequests, credentialsIsolated: true});
}
function cases() {
  const limited = registrationGuardWireMessage('limited'), unavailable = registrationGuardWireMessage('unavailable');
  const response = (message, status, extra = {}) => JSON.stringify({error: {message, status, ...extra}});
  const foreign = JSON.stringify({kind: 'foreign-guard', version: 1, reason: 'limited'});
  const denied = 'PERMISSION_DENIED';
  // The emulator always wraps a failing callback in a BLOCKING_FUNCTION_ERROR_RESPONSE.
  // Inject the outer Auth response separately, without changing the SDK or its error handling.
  const direct = (name, status, message, code, expected = null, sdkText = 'Error') => ({
    name, expected, sdkCode: 'auth/' + code, sdkText,
    authError: {code: status, message, errors: [{message, domain: 'global', reason: status === 503 ? 'backendError' : 'invalid'}]},
  });
  const blocking = (name, text, expected = null) =>
    direct(name, 400, 'BLOCKING_FUNCTION_ERROR_RESPONSE : ' + text, 'internal-error', expected, text);
  const cloudMessage = (message, status = denied) =>
    'HTTP Cloud Function returned an error. Code: 403, Status: "' + status + '", Message: ' + JSON.stringify(message);
  const cloudEnvelope = (message, code = 403) =>
    'HTTP Cloud Function returned an error: ' + JSON.stringify({error: {code, status: denied, message}});
  return [
    {name: 'limited-http403', status: 403, body: response(limited, denied), expected: 'limited'},
    {name: 'http403-conflicting-status', status: 403, body: response(limited, 'RESOURCE_EXHAUSTED'), expected: null},
    {name: 'http429-conflicting-denial', status: 429, body: response(limited, denied), expected: null},
    {name: 'http403-conflicting-reason', status: 403, body: response(unavailable, denied), expected: null},
    {name: 'http403-foreign-marker', status: 403, body: response(foreign, denied), expected: null},
    {name: 'http403-without-marker', status: 403, body: response('Forbidden', denied), expected: null},
    {name: 'limited-http429', status: 429, body: response(limited, 'RESOURCE_EXHAUSTED'), expected: 'limited'},
    {name: 'unavailable-http503', status: 503, body: response(unavailable, 'UNAVAILABLE'), expected: 'unavailable'},
    {name: 'limited-conflicting-status', status: 429, body: response(limited, 'UNAVAILABLE'), expected: null},
    {name: 'limited-conflicting-http', status: 503, body: response(limited, 'RESOURCE_EXHAUSTED'), expected: null},
    {name: 'unavailable-conflicting-status', status: 503, body: response(unavailable, 'RESOURCE_EXHAUSTED'), expected: null},
    {name: 'unknown-reason', status: 429, body: response(JSON.stringify({kind: 'shoutout-registration-guard', version: 1, reason: 'unknown'}), 'RESOURCE_EXHAUSTED'), expected: null},
    {name: 'unknown-version', status: 429, body: response(JSON.stringify({kind: 'shoutout-registration-guard', version: 2, reason: 'limited'}), 'RESOURCE_EXHAUSTED'), expected: null},
    {name: 'extra-marker-field', status: 429, body: response(JSON.stringify({kind: 'shoutout-registration-guard', version: 1, reason: 'limited', extra: true}), 'RESOURCE_EXHAUSTED'), expected: null},
    {name: 'extra-error-field', status: 429, body: response(limited, 'RESOURCE_EXHAUSTED', {extra: true}), expected: null},
    {name: 'extra-envelope-field', status: 429, body: JSON.stringify({error: {message: limited, status: 'RESOURCE_EXHAUSTED'}, extra: true}), expected: null},
    {name: 'malformed-json', status: 429, body: 'not-json', expected: null},
    // The first response is the observed opaque DEV failure. The following
    // shapes are synthetic controls, not evidence of live marker delivery.
    direct('auth-opaque-503', 503, 'Error code: 47', 'error-code:-47'),
    direct('auth-other-503', 503, 'Error code: 48', 'error-code:-48'),
    direct('auth-bare-403', 403, denied, 'permission-denied'),
    direct('auth-bare-429', 429, 'RESOURCE_EXHAUSTED', 'resource-exhausted'),
    blocking('auth-denial', response(limited, denied), 'limited'),
    blocking('auth-foreign-denial', response(foreign, denied)),
    blocking('auth-cloud-message', cloudMessage(limited), 'limited'),
    blocking('auth-cloud-envelope', cloudEnvelope(limited), 'limited'),
    blocking('auth-cloud-message-conflicting-status', cloudMessage(limited, 'UNAVAILABLE')),
    blocking('auth-cloud-envelope-conflicting-code', cloudEnvelope(limited, 503)),
    blocking('auth-cloud-message-foreign', cloudMessage(foreign)),
    blocking('auth-cloud-envelope-foreign', cloudEnvelope(foreign)),
    {name: 'emulator-allowed', status: 200, body: '{}', expected: 'success'},
  ];
}
async function vmChild(emulatorPort, callbackPort, capture) {
  const {SourceTextModule, createContext} = await import('node:vm');
  if (typeof SourceTextModule !== 'function') fail('vm-module-flag-required');
  const assets = await registrationWebSdk(root, {offline: true});
  const emulator = 'http://127.0.0.1:' + emulatorPort;
  let current = null, callbacks = 0, externalRequests = 0, signUps = 0, lookups = 0;
  const callbackUrl = 'http://127.0.0.1:' + callbackPort + '/guard';
  const callback = createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/guard' || !current || current.authError) {res.writeHead(404);res.end();return;}
    callbacks++;req.resume();res.writeHead(current.status, {'content-type': 'application/json'});res.end(current.body);
  });
  await new Promise((resolve, reject) => {callback.once('error', reject);callback.listen(callbackPort, '127.0.0.1', resolve);});
  const close = async () => {callback.closeAllConnections();if (callback.listening) await new Promise(resolve => callback.close(resolve));};
  globalThis.process.once('disconnect', () => {close().catch(() => {globalThis.process.exitCode = 1;});});
  const timers = new Set(), intervals = new Set();
  try {
    const config = await fetch(emulator + '/identitytoolkit.googleapis.com/v2/projects/' + projectId + '/config?updateMask=blockingFunctions', {
      method: 'PATCH', headers: {authorization: 'Bearer owner', 'content-type': 'application/json'},
      body: JSON.stringify({blockingFunctions: {triggers: {beforeCreate: {functionUri: callbackUrl}}}}), signal: AbortSignal.timeout(5000)});
    assert.equal(config.status, 200);await config.json();
    const localFetch = (input, options) => {
      const url = new URL(String(input));
      if (url.origin !== emulator) {externalRequests++;fail('sdk-external-request-forbidden');}
      if (!current || options?.method !== 'POST') fail('unexpected-sdk-method');
      if (url.pathname === '/identitytoolkit.googleapis.com/v1/accounts:signUp') {
        signUps++;
        if (current.authError) {
          return Promise.resolve(Response.json({error: current.authError}, {status: current.authError.code}));
        }
      } else if (url.pathname === '/identitytoolkit.googleapis.com/v1/accounts:lookup' && current.expected === 'success') {
        lookups++;
      } else fail('unexpected-sdk-operation');
      return fetch(input, {...options, redirect: 'error', signal: options?.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000)});
    };
    const context = createContext({fetch: localFetch, URL, console, TextEncoder, TextDecoder, Headers, Response, Request, AbortController, atob, btoa, crypto: globalThis.crypto,
      setTimeout: (...args) => {const timer = setTimeout(...args);timers.add(timer);return timer;}, clearTimeout: timer => {timers.delete(timer);clearTimeout(timer);},
      setInterval: (...args) => {const timer = setInterval(...args);intervals.add(timer);return timer;}, clearInterval: timer => {intervals.delete(timer);clearInterval(timer);}});
    const appModule = new SourceTextModule(assets['firebase-app.js'].toString('utf8'), {context, identifier: 'firebase-app.js'});
    const authModule = new SourceTextModule(assets['firebase-auth.js'].toString('utf8'), {context, identifier: 'firebase-auth.js'});
    await appModule.link(() => fail('unexpected-app-import'));await appModule.evaluate({timeout: 10000});
    await authModule.link(specifier => {assert.equal(specifier, 'https://www.gstatic.com/firebasejs/' + registrationWebSdkVersion + '/firebase-app.js');return appModule;});
    await authModule.evaluate({timeout: 10000});assert.equal(appModule.namespace.SDK_VERSION, '12.19.0');
    const results = [];
    for (const [index, scenario] of cases().entries()) {
      current = scenario;const before = callbacks, beforeSignUps = signUps, beforeLookups = lookups;
      const app = appModule.namespace.initializeApp({projectId, apiKey: 'synthetic-local-only', appId: 'local-only'}, 'contract-' + index);
      const auth = authModule.namespace.initializeAuth(app, {persistence: authModule.namespace.inMemoryPersistence});
      authModule.namespace.connectAuthEmulator(auth, emulator, {disableWarnings: true});
      const email = 'contract-' + index + '@example.test';
      const successful = scenario.expected === 'success';
      let code = null, message = null;
      try {
        const credential = await bounded(authModule.namespace.createUserWithEmailAndPassword(auth, email, 'synthetic-local-password'), 10000, 'sdk-case-timeout');
        if (!successful) fail('unexpected-signup-success');
        assert(credential.user.uid && credential.user.uid === auth.currentUser?.uid && credential.user.email === email);
      } catch (error) {
        if (successful || error?.name !== 'FirebaseError') throw error;
        // Persist only exact synthetic outputs. Never capture an SDK credential,
        // raw request, unexpected error text or an arbitrary provider code.
        const expectedCode = scenario.sdkCode ?? 'auth/internal-error';
        const text = scenario.sdkText ?? '((HTTP request to ' + callbackUrl + ' returned HTTP error ' + scenario.status + ': ' + scenario.body + '))';
        if (error.code !== expectedCode) fail(scenario.name + '-sdk-code');
        if (error.message !== 'Firebase: ' + text + ' (' + expectedCode + ').') fail(scenario.name + '-sdk-message');
        if (auth.currentUser !== null) fail(scenario.name + '-unexpected-user');
        code = error.code;message = error.message;
      } finally {await appModule.namespace.deleteApp(app);}
      const callbackCount = callbacks - before, signUpCount = signUps - beforeSignUps, lookupCount = lookups - beforeLookups;
      if (callbackCount !== (scenario.authError ? 0 : 1)) fail(scenario.name + '-callback-count');
      if (signUpCount !== 1) fail(scenario.name + '-signup-count');
      if (lookupCount !== (successful ? 1 : 0)) fail(scenario.name + '-lookup-count');
      results.push({name: scenario.name, code, message, expected: scenario.expected, callbackCount, signUpCount, lookupCount});
      current = null;
    }
    assert.equal(externalRequests, 0);
    await writeFile(capture, JSON.stringify({version: 2, sdk: registrationWebSdkVersion, projectId, externalRequests, cases: results}, null, 2) + '\n', {flag: 'wx'});
  } finally {for (const timer of timers) clearTimeout(timer);for (const timer of intervals) clearInterval(timer);await close();}
}
async function main() {
  if (globalThis.process.versions.node.split('.')[0] !== '22') fail('node22-required');
  await registrationWebSdk(root, {offline: globalThis.process.env.REGISTRATION_SDK_OFFLINE === '1'});
  const temporaryBase = resolve(tmpdir()), directory = await mkdtemp(join(temporaryBase, 'shoutout-registration-contract-'));
  const output = resolve(root, 'build/registration-sdk-contract');await mkdir(output, {recursive: true});
  const capture = resolve(output, 'capture-' + Date.now() + '-' + globalThis.process.pid + '.json');
  const config = resolve(directory, 'config'), cache = resolve(directory, 'cache');await mkdir(config);await mkdir(cache);
  const env = {...globalThis.process.env, XDG_CONFIG_HOME: config, XDG_CACHE_HOME: cache, CI: 'true'};
  for (const key of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_SERVICE_ACCOUNT_PATH', 'FIREBASE_TOKEN', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) delete env[key];
  let auth, vm;
  try {
    const [port, callbackPort] = await freePorts();auth = child([file, '--emulator-child', String(port), String(callbackPort)], env);
    await bounded((async () => {while (!auth.messages.some(row => row?.ready === true)) {if (auth.exited || auth.error) fail('emulator-start-failed-' + childFailure(auth));await delay(20);}})(), 20000, 'emulator-start-timeout');
    const ready = auth.messages.find(row => row?.ready === true);assert.equal(ready.port, port);assert.equal(ready.credentialsIsolated, true);assert.equal(ready.externalRequests, 0);
    const response = await fetch('http://127.0.0.1:' + port + '/', {signal: AbortSignal.timeout(5000)});assert.equal(response.status, 200);assert.equal((await response.json()).authEmulator.ready, true);
    console.log('Registration guard SDK contract: isolated emulator ready.');
    vm = child(['--experimental-vm-modules', file, '--vm-child', String(port), String(callbackPort), capture], env);
    const result = await bounded(vm.done, 120000, 'vm-timeout');if (result.code !== 0 || vm.error) fail('real-sdk-capture-failed-' + childFailure(vm));
    await stopChild(auth);const stopped = auth.messages.find(row => row?.stopped === true);assert(stopped);assert.equal(stopped.externalRequests, 0);
    const evidence = JSON.parse(await readFile(capture, 'utf8'));assert.equal(evidence.cases.length, cases().length);assert.equal(evidence.externalRequests, 0);
  } finally {
    const cleanup = await Promise.allSettled([stopChild(vm), stopChild(auth)]);
    if (cleanup.some(row => row.status === 'rejected') || [vm, auth].some(row => row && !row.exited)) fail('owned-child-cleanup-unconfirmed');
    const physicalBase = await realpath(temporaryBase), physicalDirectory = await realpath(directory), info = await lstat(directory);
    if (!below(temporaryBase, directory) || !below(physicalBase, physicalDirectory) || info.isSymbolicLink() || !info.isDirectory()) fail('unsafe-temp-cleanup');
    await rm(directory, {recursive: true, force: true});
  }
  await runFlutter(capture);
  console.log(JSON.stringify({registrationGuardSdkContract: 'passed', sdk: registrationWebSdkVersion, projectId, cases: cases().length, externalRequests: 0, capture}));
}

try {
  const args = globalThis.process.argv.slice(2);
  const validPort = value => /^\d+$/.test(value ?? '') && Number(value) > 0 && Number(value) < 65536;
  if (args[0] === '--emulator-child' && args.length === 3 && validPort(args[1]) && validPort(args[2]) && args[1] !== args[2] && globalThis.process.send) await emulatorChild(Number(args[1]), Number(args[2]));
  else if (args[0] === '--vm-child' && args.length === 4 && validPort(args[1]) && validPort(args[2]) && args[1] !== args[2] && below(resolve(root, 'build/registration-sdk-contract'), args[3]) && globalThis.process.send) {await vmChild(Number(args[1]), Number(args[2]), args[3]);globalThis.process.disconnect();}
  else if (args.length === 0) await main();
  else fail('arguments');
} catch (error) {
  const reason = /^registration-sdk-contract-[a-z0-9-]+$/.test(error?.message ?? '') ? error.message : error?.code === 'ERR_ASSERTION' ? 'assertion-failed' : 'local-child-operation-failed';
  if (globalThis.process.connected) globalThis.process.send({failed: true, reason}, () => {if (globalThis.process.connected) globalThis.process.disconnect();});
  console.error(reason);globalThis.process.exitCode = 1;
}
