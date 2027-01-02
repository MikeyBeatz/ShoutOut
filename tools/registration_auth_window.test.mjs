import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {authCommand} from './registration_auth_cli.mjs';
import {releaseDigest} from './registration_auth_web.mjs';
import {terminal} from './registration_app_check_command.mjs';
import {authReceipt, devReceipt} from './registration_firestore_recovery.mjs';
import {authTransport} from './registration_firestore_transport.mjs';
import {devFirestoreKind, firestoreAudits, firestoreHosting} from './registration_enforcement.mjs';
import {nativeModeResource} from './registration_native_window.mjs';
import {appCheckFilter, appCheckSources} from './registration_protection_audit.mjs';
import {nativeHostingUrl} from './registration_protection_cloud.mjs';
import {digest, target} from './registration_protection_state.mjs';

const owner = 'owner@example.test';
const auth = nativeModeResource('auth');
const files = ['index.html','app-config.json','main.dart.js','auth-action.html'];
const proof = {
  sourceCommit:'a'.repeat(40), ciRun:'12345', artifactDigest:'b'.repeat(64),
  rollbackDigest:'2696d443c2484722ff9b3ad4e0365e47ec7efe3398b5c1472acad12b36f88ba4',
  files:Object.fromEntries(files.map(path => [path, createHash('sha256').update(path).digest('hex')])),
};
const release = '--release=' + releaseDigest(proof);

function series(query, samples) {
  if (query.get('filter') !== appCheckFilter('appCheck')) return [];
  const [service,metric,resource] = appCheckSources.appCheck;
  const start = query.get('interval.startTime');
  const index = firestoreAudits.findIndex(w => w.start === start && w.end === query.get('interval.endTime'));
  assert.notEqual(index, -1);
  const at = delta => new Date(Date.parse(start) + delta).toISOString();
  return [{metricKind:'DELTA',valueType:'INT64',
    metric:{type:'firebaseappcheck.googleapis.com/' + metric,
      labels:{result:'ALLOW',security:'VALID',app_id:target.app}},
    resource:{type:'firebaseappcheck.googleapis.com/' + resource,
      labels:{service_id:service,project_id:target.project}},
    points:[{interval:{startTime:at(30000),endTime:at(90000)},value:{int64Value:String(samples[index])}}]}];
}

// Real parser, transport, journal and terminal. Both HTTP clients, gcloud,
// terminal streams, HOME and time are isolated from the operator's session.
function fixture(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'auth-window-')));
  const root = join(home, '.shoutout-auth-dev');
  const other = join(home, '.shoutout-firestore-dev');
  const f = {now:Date.parse('2027-01-02T00:00:00Z'), hosting:'0123456789abcdef', samples:[8,7],
    current:{name:auth.name, etag:'auth-a'}, writes:[], pages:[], events:[], externalReads:0,
    file:join(root, authReceipt), otherFile:join(other, devReceipt)};
  mkdirSync(other, {mode:0o700});
  t.after(() => {
    if (existsSync(f.file)) unlinkSync(f.file);
    if (existsSync(root)) rmdirSync(root);
    rmdirSync(other);
    rmdirSync(home);
  });
  function exec(program, args) {
    assert.equal(program, 'gcloud');
    if (args[1] === 'list') return owner;
    assert(args.includes('--account=' + owner));
    if (args[1] === 'describe') return target.number;
    assert.equal(args[1], 'print-access-token');
    return 'fixture-token';
  }
  function external() {
    f.externalReads++;
    if (f.outage) throw Error('Hosting and Monitoring unavailable');
  }
  async function cloud(to, init) {
    const reply = data => new Response(JSON.stringify(data), {headers:{date:new Date(f.now).toUTCString()}});
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fixture-token');
    if (to === 'https://oauth2.googleapis.com/tokeninfo') {
      return reply({email:owner, email_verified:true, scope:'https://www.googleapis.com/auth/cloud-platform', expires_in:3600});
    }
    if (init.method === 'POST') {
      assert.equal(to, 'https://cloudresourcemanager.googleapis.com/v3/projects/' + target.number + ':getIamPolicy');
      return reply({etag:'policy', bindings:[{role:'roles/owner', members:['user:' + owner]}]});
    }
    if (init.method === 'PATCH') {
      const body = JSON.parse(init.body);
      f.writes.push(body.enforcementMode);
      assert.equal(to, auth.url + '?updateMask=enforcementMode');
      assert.equal(body.etag, f.current.etag);
      f.current = {...body, etag:body.etag + 'x'};
      return reply(f.current);
    }
    assert.equal(init.method, 'GET');
    if (to === auth.url) {
      if (f.disconnected) throw Error('unavailable');
      return reply(f.current);
    }
    const email = nativeModeResource('email'), firestore = nativeModeResource('firestore');
    if (to === firestore.url) return reply({name:firestore.name, etag:'firestore-a'});
    if (to === email.url) return reply({name:email.name, subtype:'IDENTITY_PLATFORM',
      signIn:{email:{enabled:true, passwordRequired:true}}, emailPrivacyConfig:{enableImprovedEmailPrivacy:true},
      blockingFunctions:{triggers:{beforeCreate:{functionUri:registrationDevEndpointUri}}},
      recaptchaConfig:{recaptchaKeys:[{type:'WEB', key:'projects/' + target.number + '/keys/example'}]}});
    external();
    if (to === nativeHostingUrl) {
      const site = 'sites/' + target.project;
      return reply({name:site + '/channels/live', release:{type:'DEPLOY',
        version:{name:site + '/versions/' + f.hosting, status:'FINALIZED'}}});
    }
    assert(to.startsWith('https://monitoring.googleapis.com/v3/projects/' + target.project + '/timeSeries?'));
    return reply({timeSeries:series(new URL(to).searchParams, f.samples)});
  }
  async function request(url, init) {
    external();
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers, undefined);
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    f.pages.push(url);
    const path = new URL(url).pathname.slice(1);
    if (url === f.changed) return new Response('changed');
    return new Response(path === 'auth/action' ? 'auth-action.html' : path || 'index.html');
  }
  function controls(options) {
    assert.equal(options.deadline, f.now + 24 * 60000);
    const input = new PassThrough(), events = new EventEmitter();
    input.isTTY = true;
    const gate = terminal({...options, input, events});
    return {...gate, async wait() {
      const done = gate.wait();
      await f.onActive?.();
      input.write(f.stop ? 'STOP\n' : '\n');
      return done;
    }};
  }
  const report = event => {
    f.events.push(event.event);
    if (event.event === 'PREPARED') f.onPrepared?.();
  };
  const env = {CLOUD_SHELL:'true', HOME:home};
  const connect = options => authTransport({...options, request:cloud, exec});
  f.run = (action, ...flags) => authCommand([action, '--project=' + target.project, '--persistent-home', ...flags],
    {env, clock:() => f.now, connect, controls, report, request, readProof:() => { external(); return proof; }});
  f.plan = async () => {
    const plan = await f.run('preflight', release);
    assert.equal(plan.authorizesLiveChanges, false);
    assert.equal(plan.hosting, f.hosting);
    assert.equal(plan.release, releaseDigest(proof));
    return [release, '--plan=' + plan.planDigest, '--issued=' + plan.issued, '--exclusive', '--apply',
      '--clients-reviewed', '--cost-approved', '--client-ready'];
  };
  f.restore = state => f.run('restore', '--plan=' + state.planDigest, '--run-id=' + state.runId,
    '--exclusive', '--apply', '--original-stopped');
  return f;
}

test('Auth preflight binds both domains and reports, Enter restores OFF exactly once in its own slot', async t => {
  const f = fixture(t), flags = await f.plan();
  assert.equal(existsSync(f.file), false);
  const pages = ['web.app','firebaseapp.com'].flatMap(domain =>
    [...files,'','auth/action'].map(file => 'https://' + target.project + '.' + domain + '/' + file));
  assert.deepEqual(f.pages.slice().sort(), pages.sort());
  f.onActive = async () => {
    assert.deepEqual(f.pages.slice().sort(), [...pages,...pages,...pages].sort());
    const state = await f.run('inspect');
    assert.equal(state.phase, 'active');
    assert.equal(state.enforcementMode, 'ENFORCED');
    assert.equal(state.revisionMatches, true);
    await assert.rejects(f.restore(state), /journal-owned/);
  };
  assert.equal((await f.run('pilot', ...flags)).phase, 'closed');
  assert(f.events.includes('RETURN_ON_ENTER'));
  assert.equal(existsSync(f.otherFile), false);
  assert.doesNotMatch(readFileSync(f.file,'utf8'), /recaptchaKeys|fixture-token|owner@example|functionUri/);
  const state = await f.run('inspect');
  assert.equal(state.phase, 'closed');
  assert.equal(state.enforcementMode, 'OFF');
  assert.equal(state.revisionMatches, true);
  await assert.rejects(f.run('pilot', ...flags), /restore-only/);
  assert.deepEqual(f.writes, ['ENFORCED','OFF']);
});

test('Auth rejects missing confirmations, a foreign release, changed historical evidence and stale plans', async t => {
  const f = fixture(t), flags = await f.plan();
  for (const flag of flags) {
    await assert.rejects(f.run('pilot', ...flags.filter(x => x !== flag)), /arguments/);
  }
  await assert.rejects(f.run('preflight'), /arguments/);
  await assert.rejects(f.run('preflight', release, '--apply'), /arguments/);
  await assert.rejects(f.run('pilot', ...flags, '--service=firestore'), /arguments/);
  await assert.rejects(f.run('pilot', '--release=' + '0'.repeat(64), ...flags.slice(1)), /release/);
  f.changed = 'https://' + target.project + '.firebaseapp.com/auth/action';
  await assert.rejects(f.run('pilot', ...flags), /auth-window-hosting/);
  f.changed = undefined;
  f.samples.reverse();
  await assert.rejects(f.run('pilot', ...flags), /audit-counts/);
  f.samples.reverse();
  const original = f.hosting;
  f.hosting = firestoreHosting;
  await assert.rejects(f.plan(), /preview/);
  f.hosting = 'aaaaaaaaaaaaaaaa';
  await assert.rejects(f.run('pilot', ...flags), /plan/);
  f.hosting = original;
  f.now += 600001;
  await assert.rejects(f.run('pilot', ...flags), /stale/);
  assert.equal(existsSync(f.file), false);
  assert.deepEqual(f.writes, []);
});

test('only an intact, closed Firestore receipt can coexist with a new Auth pilot', async t => {
  const f = fixture(t);
  const operator = digest(owner);
  const plan = {field:'firestore', kind:devFirestoreKind, project:target.project, authorizesLiveChanges:false,
    operator, hosting:firestoreHosting, issued:f.now - 600000};
  function record(phase) {
    const state = {field:plan.field, kind:plan.kind, phase, runId:'a'.repeat(32),
      revision:digest('rev'), planDigest:digest(plan)};
    const value = {operator, plan, receipt:{...state, checksum:digest(state)}};
    return JSON.stringify({...value, checksum:digest(value)});
  }
  try {
    writeFileSync(f.otherFile, record('active'), {flag:'wx', mode:0o600});
    await assert.rejects(f.plan(), /other-active/);
    writeFileSync(f.otherFile, record('active').replace('"active"', '"closed"'));
    await assert.rejects(f.plan(), /receipt/);
    assert.deepEqual(f.writes, []);
    const closed = record('closed');
    writeFileSync(f.otherFile, closed);
    assert.equal((await f.run('pilot', ...await f.plan())).phase, 'closed');
    assert.equal(readFileSync(f.otherFile, 'utf8'), closed);
  } finally { unlinkSync(f.otherFile); }
});

test('Auth refuses a concurrent Firestore window without modifying its lock', async t => {
  const f = fixture(t), flags = await f.plan(), lock = f.otherFile + '.lock';
  writeFileSync(lock, 'other session', {flag:'wx', mode:0o600});
  try {
    await assert.rejects(f.run('pilot', ...flags), /lock/);
    assert.equal(readFileSync(lock, 'utf8'), 'other session');
    assert.deepEqual(f.writes, []);
  } finally { unlinkSync(lock); }
});

test('changed web bytes or version, another service lock or expired plan prevents dispatch after preparation', async t => {
  for (const change of ['root','bytes','version','lock','age']) {
    const f = fixture(t), flags = await f.plan();
    const lock = f.otherFile + '.lock';
    if (change === 'age') f.now += 599000;
    f.onPrepared = () => {
      if (change === 'root') f.changed = 'https://' + target.project + '.web.app/';
      if (change === 'bytes') f.changed = 'https://' + target.project + '.firebaseapp.com/main.dart.js';
      if (change === 'version') f.hosting = 'ffffffffffffffff';
      if (change === 'age') f.now += 1001;
      if (change === 'lock') writeFileSync(lock, 'other session', {flag:'wx', mode:0o600});
    };
    try {
      await assert.rejects(f.run('pilot', ...flags), /auth-transport-unsent/);
      assert.equal((await f.run('inspect')).phase, 'closed');
      assert.deepEqual(f.writes, []);
    } finally { if (existsSync(lock)) unlinkSync(lock); }
  }
});

test('STOP during the Auth pilot returns to OFF without another activation', async t => {
  const f = fixture(t);
  f.stop = true;
  await assert.rejects(f.run('pilot', ...await f.plan()), /auth-window-interrupted/);
  const state = await f.run('inspect');
  assert.equal(state.phase, 'closed');
  assert.equal(state.enforcementMode, 'OFF');
  assert.deepEqual(f.writes, ['ENFORCED','OFF']);
});

test('a separate session can inspect and restore Auth without Hosting, proof or Monitoring', async t => {
  const f = fixture(t);
  f.onActive = () => { f.disconnected = true; };
  await assert.rejects(f.run('pilot', ...await f.plan()), /transport-read/);
  f.disconnected = false;
  f.outage = true;
  const before = f.externalReads;
  const state = await f.run('inspect');
  assert.equal(state.phase, 'active');
  await assert.rejects(f.restore({...state, runId:'0'.repeat(32)}), /binding/);
  assert.equal((await f.restore(state)).phase, 'closed');
  assert.equal((await f.run('inspect')).enforcementMode, 'OFF');
  assert.equal(f.externalReads, before);
  assert.deepEqual(f.writes, ['ENFORCED','OFF']);
});
