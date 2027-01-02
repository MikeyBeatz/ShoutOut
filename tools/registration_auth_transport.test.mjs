import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authTransport} from './registration_firestore_transport.mjs';
import {NativeChangeNotSent, nativeModeResource} from './registration_native_window.mjs';
import {target} from './registration_protection_state.mjs';

const name = 'projects/696035472864/services/identitytoolkit.googleapis.com';
const url = 'https://firebaseappcheck.googleapis.com/v1/' + name;
const owner = 'owner@example.test';
const command = (etag, enforcementMode = 'ENFORCED') =>
  ({name, updateMask:'enforcementMode', body:{name, etag, enforcementMode}});
const unsent = error => error instanceof NativeChangeNotSent && error.message === 'auth-transport-unsent';

// Neither the shell nor the network is used. Distinct etags catch a service
// mix-up even when both services start in the same mode.
function fixture(action = 'pilot') {
  const f = {now:Date.parse('2027-01-02T00:00:00Z'), events:[], writes:[],
    auth:action === 'restore' ? {name, etag:'b', enforcementMode:'ENFORCED'} : {name, etag:'a'}};
  f.input = {action, clock:() => f.now,
    exec(program, args) {
      assert.equal(program, 'gcloud');
      if (args[1] === 'list') return owner;
      assert(args.includes('--account=' + owner));
      if (args[1] === 'describe') return target.number;
      assert.equal(args[1], 'print-access-token');
      return 'fixture-token';
    },
    async validateHosting() { f.events.push('hosting'); return true; },
    authorize(c) { f.events.push(c.body.enforcementMode); return true; },
    async request(to, init) {
      const {method, signal, redirect} = init;
      const headers = new Headers(init.headers);
      assert.equal(redirect, 'error');
      assert(signal instanceof AbortSignal);
      assert.equal(headers.get('Authorization'), 'Bearer fixture-token');
      const reply = (data, status = 200) =>
        new Response(JSON.stringify(data), {status, headers:{date:new Date(f.now).toUTCString()}});
      if (to === 'https://oauth2.googleapis.com/tokeninfo') {
        return reply({email:owner, email_verified:true, scope:'https://www.googleapis.com/auth/cloud-platform', expires_in:3600});
      }
      assert.equal(headers.get('x-goog-user-project'), 'shoutout-dev-46c81');
      f.events.push(method);
      if (method === 'POST') {
        assert.equal(to, 'https://cloudresourcemanager.googleapis.com/v3/projects/' + target.number + ':getIamPolicy');
        return reply({etag:'policy', bindings:[{role:'roles/owner', members:['user:' + owner]}]});
      }
      if (method === 'PATCH') {
        const body = JSON.parse(init.body);
        f.writes.push(body);
        assert.equal(to, url + '?updateMask=enforcementMode');
        assert.equal(body.etag, f.auth.etag);
        f.auth = {name, etag:body.etag + 'x', enforcementMode:body.enforcementMode};
        return f.respond ? f.respond(f.auth, reply) : reply(f.auth);
      }
      assert.equal(method, 'GET');
      if (to === url) return reply(f.auth);
      if (action !== 'restore') {
        for (const field of ['email','firestore']) {
          const resource = nativeModeResource(field);
          if (to === resource.url) return reply({name:resource.name, etag:field});
        }
      }
      throw Error('unavailable');
    },
  };
  f.open = async () => {
    const api = await authTransport(f.input);
    await api.verifyOperator();
    await api.readAuth();
    return api;
  };
  return f;
}

test('only the fixed Auth target is writable, with a final Hosting check and a conditional return', async () => {
  const f = fixture();
  Object.assign(f.input, {field:'firestore', service:'firestore', project:'other', url:'https://example.test/'});
  const api = await f.open();
  assert.equal(api.readFirestore, undefined);
  assert.deepEqual(Object.keys(await api.read()), ['email','auth','firestore']);
  const pending = api.patch(command('a'));
  await assert.rejects(api.patch(command('a')), /auth-transport-rejected/);
  const ack = await pending;
  await api.verifyOperator();
  await api.readAuth();
  await api.patch(command(ack.etag,'OFF'));
  assert.deepEqual(f.writes, [command('a').body, command(ack.etag,'OFF').body]);
  assert.deepEqual(f.events.slice(-7), ['hosting','ENFORCED','PATCH','POST','GET','OFF','PATCH']);
});

test('restore only requires IAM and Auth, including a default OFF response', async () => {
  const f = fixture('restore');
  f.input.validateHosting = async () => { throw Error('unavailable'); };
  f.respond = (ack, reply) => reply({name, etag:ack.etag});
  const api = await f.open();
  await assert.rejects(api.patch(command('b')), unsent);
  await api.patch(command('b','OFF'));
  assert.deepEqual(f.writes, [command('b','OFF').body]);
  assert.deepEqual(f.events, ['POST','POST','GET','OFF','PATCH']);
});

test('read-only actions, foreign services, projects, masks and stale revisions cannot write', async () => {
  for (const action of ['preflight','inspect']) {
    const f = fixture(action);
    await assert.rejects((await f.open()).patch(command('a')), unsent);
    assert.deepEqual(f.writes, []);
  }
  const f = fixture(), api = await f.open();
  const cmd = command('a');
  for (const other of [nativeModeResource('firestore').name, nativeModeResource('email').name,
    name.replace(target.number, '123456789')]) {
    await assert.rejects(api.patch({...cmd, name:other, body:{...cmd.body, name:other}}), unsent);
    await assert.rejects(api.patch({...cmd, body:{...cmd.body, name:other}}), unsent);
  }
  await assert.rejects(api.patch({...cmd, updateMask:'*'}), unsent);
  await assert.rejects(api.patch(command('firestore')), unsent);
  await assert.rejects(api.patch(command('a','OFF')), unsent);
  f.auth.name = nativeModeResource('firestore').name;
  await assert.rejects(api.readAuth(), {message:'auth-transport-read'});
  await assert.rejects(api.patch(cmd), unsent);
  assert.deepEqual(f.writes, []);
});

test('missing, changed, unavailable or slow Hosting cannot dispatch or rearm activation', async () => {
  for (const validate of [undefined, async () => false, async () => 'true', async () => { throw Error('private'); },
    async f => { f.now += 60001; return true; }]) {
    const f = fixture();
    f.input.validateHosting = validate && (() => validate(f));
    const api = await f.open();
    await assert.rejects(api.patch(command('a')), unsent);
    await api.verifyOperator();
    await api.readAuth();
    await assert.rejects(api.patch(command('a')), unsent);
    assert(!f.events.includes('ENFORCED'));
    assert.deepEqual(f.writes, []);
  }
});

test('approval must still be synchronous and true after Hosting is checked', async () => {
  for (const authorize of [undefined, () => false, async () => true]) {
    const f = fixture();
    f.input.authorize = authorize;
    await assert.rejects((await f.open()).patch(command('a')), unsent);
    assert.equal(f.events.at(-1), 'hosting');
    assert.deepEqual(f.writes, []);
  }
});

test('a later enforced revision cannot be rolled back by the original pilot', async () => {
  const f = fixture(), api = await f.open();
  const ack = await api.patch(command('a'));
  f.auth.etag = 'other-revision';
  await api.verifyOperator();
  await api.readAuth();
  await assert.rejects(api.patch(command(ack.etag,'OFF')), unsent);
  await assert.rejects(api.patch(command(f.auth.etag,'OFF')), unsent);
  assert.deepEqual(f.writes, [command('a').body]);
});

test('lost or invalid acknowledgement never permits replay or guessed return', async () => {
  for (const respond of [() => { throw Error('private'); }, (ack, reply) => reply(ack, 403),
    (ack, reply) => reply({...ack, name:nativeModeResource('firestore').name}),
    (ack, reply) => reply({...ack, etag:'a'}), (ack, reply) => reply({...ack, enforcementMode:'OFF'})]) {
    const f = fixture(), api = await f.open();
    f.respond = respond;
    await assert.rejects(api.patch(command('a')), {message:'auth-transport-patch'});
    await api.verifyOperator();
    await api.readAuth();
    await assert.rejects(api.patch(command(f.auth.etag,'OFF')), unsent);
    await assert.rejects(api.patch(command('a')), unsent);
    assert.equal(f.writes.length, 1);
  }
});
