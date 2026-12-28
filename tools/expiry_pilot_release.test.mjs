import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeEach, test } from 'node:test';
import { checkExpiryRelease, openExpiryIdentity, readExpiryActors } from './expiry_pilot_release.mjs';

const projectId = 'shoutout-dev-46c81';
const db = { projectId, databaseId: '(default)' };
const branch = 'fix/dev-expiry-pilot';
const sha = 'a'.repeat(40);
const workflow = '.github/workflows/flutter.yml';
const fixture = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

beforeEach(t => {
  t.mock.property(process, 'versions', { ...process.versions, node: fixture('.nvmrc').trim() });
  t.mock.property(process, 'env', {});
});

function release(t) {
  const steps = [...fixture(workflow).matchAll(/^      - name: (.+)$/gm)].map(([, name]) =>
    ({ name, status: 'completed', conclusion: 'success' }));
  const state = { head: sha, branch, dirty: '', path: workflow, proof: {
    headSha: sha, headBranch: branch, event: 'push', workflowName: 'Flutter checks',
    status: 'completed', conclusion: 'success', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123',
    jobs: [{ conclusion: 'success', steps }],
  } };
  t.mock.method(childProcess, 'execFileSync', (binary, args) => {
    const command = [binary, ...args].join(' ');
    switch (command) {
      case 'git rev-parse HEAD': return state.head;
      case 'git branch --show-current': return state.branch;
      case 'git status --porcelain --untracked-files=all': return state.dirty;
      case 'gh run view 123 --repo MikeyBeatz/ShoutOut --json headSha,headBranch,event,status,conclusion,jobs,url,workflowName':
        return JSON.stringify(state.proof);
      case 'gh api repos/MikeyBeatz/ShoutOut/actions/runs/123 --jq .path':
        state.onProof?.();
        return state.path;
      default: assert.fail(command);
    }
  });
  return state;
}

test('only a clean matching push passes and source checks remain bound to the initial HEAD', t => {
  const state = release(t);
  const result = checkExpiryRelease('123');
  assert.equal(result.sha, sha);
  result.checkSource();
  for (const change of [{ dirty: '?? untracked' }, { branch: 'main' }, { head: 'b'.repeat(40) }]) {
    Object.assign(state, { dirty: '', branch, head: sha }, change);
    assert.throws(result.checkSource, /expiry-pilot-source/);
  }
  state.head = sha;
  state.onProof = () => { state.dirty = ' M tracked'; };
  assert.throws(() => checkExpiryRelease('123'), /expiry-pilot-source/);
});

test('a different workflow, partial CI, a stale commit and invalid run IDs all fail', t => {
  const state = release(t);
  for (const id of [123, '', '0', '--help', '1/2']) assert.throws(() => checkExpiryRelease(id), /ci-id/);
  const full = state.proof;
  for (const patch of [{ headBranch: 'main' }, { event: 'pull_request' }, { workflowName: 'Other' },
    { headSha: 'b'.repeat(40) }, { jobs: [{ conclusion: 'success', steps: [] }] }, { conclusion: 'failure' }]) {
    state.proof = { ...full, ...patch };
    assert.throws(() => checkExpiryRelease('123'), /workflow|full-ci-required/);
  }
  state.proof = full;
  state.path = '.github/workflows/other.yml';
  assert.throws(() => checkExpiryRelease('123'), /full-ci-required/);
});

function transport(t) {
  const require = createRequire(import.meta.url);
  const path = require.resolve('firebase-tools/lib/auth.js');
  const prior = require.cache[path];
  t.after(() => { if (prior) require.cache[path] = prior; else delete require.cache[path]; });
  const cli = {
    getGlobalDefaultAccount: t.mock.fn(() => ({ tokens: { refresh_token: 'fixture-refresh' } })),
    getAccessToken: async () => ({ access_token: 'fixture-access' }),
  };
  require.cache[path] = { id: path, filename: path, loaded: true, exports: cli };
  const state = { cli, calls: [] };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    state.calls.push({ url, ...options });
    return { ok: true, json: async () => state.reply };
  });
  return state;
}

test('lookup selects only required fields and returns creation times in requested order', async t => {
  const state = transport(t);
  const a = { localId: 'owner', emailVerified: true, createdAt: '1001' };
  const b = { localId: 'reader', emailVerified: true, disabled: false, createdAt: '2002' };
  const ids = ['owner', 'reader'];
  state.reply = { users: [b, a] };
  assert.deepEqual(await readExpiryActors(ids), [1000, 2000]);
  const [call] = state.calls;
  assert.equal(call.url, 'https://identitytoolkit.googleapis.com/v1/projects/shoutout-dev-46c81/accounts:lookup' +
    '?fields=users(localId,emailVerified,disabled,createdAt)');
  assert.equal(call.method, 'POST');
  assert.equal(call.redirect, 'error');
  assert.equal(call.headers.Authorization, 'Bearer fixture-access');
  assert.deepEqual(JSON.parse(call.body), { localId: ids });
  for (const users of [[a], [b, b], [a, b, b], [a, { ...b, disabled: true }], [a, { ...b, emailVerified: false }],
    [a, { ...b, createdAt: '1.2' }], [a, { ...b, createdAt: ['1'] }], [a, { ...b, createdAt: Date.now() + 60000 }]]) {
    state.reply = { users };
    await assert.rejects(readExpiryActors(ids), /expiry-pilot-actors/);
  }
});

test('invalid inputs, other projects and emulators are stopped before accessing credentials', async t => {
  const state = transport(t);
  for (const ids of [null, [], ['a'], ['a', 'a'], ['a', 'b', 'c'], ['a', 'b/c']]) {
    await assert.rejects(readExpiryActors(ids), /actor-ids/);
  }
  for (const target of [null, { ...db, projectId: 'other' }, { ...db, databaseId: 'other' }]) {
    await assert.rejects(openExpiryIdentity(target), /database/);
  }
  for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) {
    process.env[name] = 'other';
    await assert.rejects(readExpiryActors(['a', 'b']), /runtime/);
    await assert.rejects(openExpiryIdentity(db), /runtime/);
    delete process.env[name];
  }
  process.versions.node = '0.0.0';
  await assert.rejects(openExpiryIdentity(db), /runtime/);
  assert.equal(state.cli.getGlobalDefaultAccount.mock.callCount(), 0);
  assert.equal(state.calls.length, 0);
});

test('the identity runtime accepts only the pinned DEV key version and exposes no key material', async t => {
  const state = transport(t);
  const name = 'projects/696035472864/secrets/SHOUTOUT_ARCHIVE_IDENTITY_KEY/versions/1';
  const data = Buffer.from('b'.repeat(64)).toString('base64');
  state.reply = { name, payload: { data } };
  const runtime = await openExpiryIdentity(db);
  assert.equal(runtime.db, db);
  assert.equal(runtime.enabled, true);
  assert.equal(runtime.codec.keyVersion, 'v1');
  assert.equal(JSON.stringify(runtime).includes(data), false);
  assert.equal(JSON.stringify(runtime).includes('b'.repeat(64)), false);
  const [call] = state.calls;
  assert.equal(call.method, 'GET');
  assert.equal(call.body, undefined);
  assert.equal(call.redirect, 'error');
  assert.equal(call.url, 'https://secretmanager.googleapis.com/v1/projects/shoutout-dev-46c81/' +
    'secrets/SHOUTOUT_ARCHIVE_IDENTITY_KEY/versions/1:access');
  for (const reply of [{ name: name + '0', payload: { data } }, { name, payload: { data: data + '!' } },
    { name, payload: { data: data.slice(0, -1) + '!' } }, {}]) {
    state.reply = reply;
    await assert.rejects(openExpiryIdentity(db), /expiry-pilot-identity/);
  }
});

test('failed CLI authentication and response parsing do not return sensitive diagnostics', async t => {
  const state = transport(t);
  state.cli.getGlobalDefaultAccount = () => null;
  await assert.rejects(openExpiryIdentity(db), { message: 'expiry-pilot-read-failed' });
  assert.equal(state.calls.length, 0);
  state.cli.getGlobalDefaultAccount = () => ({ tokens: { refresh_token: 'fixture-refresh' } });
  state.reply = { error: 'synthetic failure' };
  await assert.rejects(openExpiryIdentity(db), { message: 'expiry-pilot-read-failed' });
  state.reply = Promise.reject(Error('synthetic sensitive response'));
  await assert.rejects(readExpiryActors(['a', 'b']), { message: 'expiry-pilot-read-failed' });
});
