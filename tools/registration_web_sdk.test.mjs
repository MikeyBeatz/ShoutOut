import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve, relative, isAbsolute} from 'node:path';
import {readFileSync} from 'node:fs';
import {registrationWebSdk, registrationWebSdkVersion, registrationWebSdkFiles} from './registration_web_sdk.mjs';

async function root(t) {
  const parent = resolve(tmpdir()), dir = await mkdtemp(join(parent, 'shoutout-registration-sdk-'));
  t.after(async () => {const target = resolve(dir), rel = relative(parent, target);if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw Error('unsafe-test-cleanup');await rm(target, {recursive: true, force: true});});
  return dir;
}
test('browser SDK is separately pinned to the Flutter web dependency, not the Node protocol stub', () => {
  assert.equal(registrationWebSdkVersion, '12.19.0');
  const block = readFileSync(new URL('../pubspec.lock', import.meta.url), 'utf8').match(/^  firebase_core_web:\r?\n((?: {4}[^\n]*\n)+)/m)?.[1];
  assert(block);assert.match(block, /^    version: "3\.12\.0"\r?$/m);
  assert.equal(Object.keys(registrationWebSdkFiles).length, 3);
  for (const hash of Object.values(registrationWebSdkFiles)) assert.match(hash, /^[a-f0-9]{64}$/);
});
test('offline mode never falls through to a network request', async t => {
  const dir = await root(t);t.mock.method(globalThis, 'fetch', () => {throw Error('network-forbidden');});
  await assert.rejects(registrationWebSdk(dir, {offline: true}), /sdk-cache-required/);
});
test('changed or truncated cached SDK bytes fail closed without fetching replacements', async t => {
  const dir = await root(t), cache = join(dir, 'build', 'registration-sdk-' + registrationWebSdkVersion);await mkdir(cache, {recursive: true});
  await writeFile(join(cache, 'firebase-app.js'), 'truncated');
  t.mock.method(globalThis, 'fetch', () => {throw Error('network-forbidden');});
  await assert.rejects(registrationWebSdk(dir), /sdk-hash-mismatch/);
});
test('SDK downloader uses only the exact public asset URL and rejects unpinned bytes', async t => {
  const dir = await root(t);let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {calls++;assert.equal(url, 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js');assert.equal(options.redirect, 'error');return new Response('untrusted SDK');});
  await assert.rejects(registrationWebSdk(dir), /sdk-hash-mismatch/);assert.equal(calls, 1);
});
