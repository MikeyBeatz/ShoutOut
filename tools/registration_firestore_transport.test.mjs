import {test} from 'node:test';
import {PassThrough} from 'node:stream';
import {EventEmitter, once} from 'node:events';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {firestoreCommand, terminal} from './registration_firestore_cli.mjs';
import {devReceipt} from './registration_firestore_recovery.mjs';
import {firestoreAudits, firestoreHosting} from './registration_enforcement.mjs';
import {appCheckFilter, appCheckSources} from './registration_protection_audit.mjs';
import {firestoreTransport} from './registration_firestore_transport.mjs';
import {nativeAuditReport} from './registration_native_audit.mjs';
import {nativeModeResource} from './registration_native_window.mjs';
import {nativeHostingUrl} from './registration_protection_cloud.mjs';
import {digest, target} from './registration_protection_state.mjs';

const owner = 'owner@example.test';
const {name, url} = nativeModeResource('firestore');
const command = (etag, enforcementMode = 'ENFORCED') =>
  ({name, updateMask:'enforcementMode', body:{name, etag, enforcementMode}});

// Neither the user's credentials nor the real HTTP client are used.
function fixture(action = 'pilot') {
  const f = {now:Date.parse('2026-12-31T12:00:00Z'), owner, events:[], writes:[],
    current:action === 'restore' ? {name, etag:'b', enforcementMode:'ENFORCED'} : {name, etag:'a'}};
  f.input = {action, clock:() => f.now,
    exec(program, args) {
      assert.equal(program, 'gcloud');
      if (args[1] === 'list') return owner;
      assert(args.includes('--account=' + owner));
      if (args[1] === 'describe') return target.number;
      assert.equal(args[1], 'print-access-token');
      return 'fixture-token';
    },
    authorize(c) { f.events.push(c.body.enforcementMode); return true; },
    async request(to, init) {
      const {method, signal, redirect} = init;
      const headers = new Headers(init.headers);
      assert.equal(redirect, 'error');
      assert(signal instanceof AbortSignal);
      assert.equal(headers.get('Authorization'), 'Bearer fixture-token');
      const reply = (value, status = 200) =>
        new Response(JSON.stringify(value), {status, headers:{date:new Date(f.now).toUTCString()}});
      if (to === 'https://oauth2.googleapis.com/tokeninfo') {
        return reply({email:owner, email_verified:true, scope:'https://www.googleapis.com/auth/cloud-platform', expires_in:3600});
      }
      assert.equal(headers.get('x-goog-user-project'), target.project);
      f.events.push(method);
      if (method === 'POST') {
        assert.equal(to, 'https://cloudresourcemanager.googleapis.com/v3/projects/' + target.number + ':getIamPolicy');
        f.onPolicy?.();
        return reply({etag:'policy', bindings:[{role:'roles/owner', members:['user:' + f.owner]}]});
      }
      if (method === 'PATCH') {
        const body = JSON.parse(init.body);
        f.writes.push(body);
        assert.equal(to, url + '?updateMask=enforcementMode');
        assert.equal(body.etag, f.current.etag);
        f.current = {name, etag:body.etag + 'x', enforcementMode:body.enforcementMode};
        if (f.lose) throw Error('private data');
        return reply(f.current);
      }
      assert.equal(method, 'GET');
      if (to === url) {
        if (f.disconnected) throw Error('unavailable');
        return reply(f.current);
      }
      if (action === 'restore') throw Error('other services unavailable');
      if (to === nativeHostingUrl) {
        const site = 'sites/' + target.project;
        return reply({name:site + '/channels/live', release:{type:'DEPLOY',
          version:{name:site + '/versions/' + (f.hosting ?? 'abc123'), status:'FINALIZED'}}});
      }
      if (to.startsWith('https://monitoring.googleapis.com/v3/projects/' + target.project + '/timeSeries?')) {
        return reply({timeSeries:f.series?.(new URL(to).searchParams) ?? []});
      }
      for (const field of ['email','auth']) {
        const resource = nativeModeResource(field);
        if (to === resource.url) {
          if (f.authUnavailable) throw Error('unavailable');
          return reply({name:resource.name, etag:'valid', ...(field === 'email' && f.email)});
        }
      }
      throw Error('unexpected destination');
    },
  };
  f.open = async () => {
    const api = await firestoreTransport(f.input);
    await api.verifyOperator();
    await api.readFirestore();
    return api;
  };
  return f;
}

test('preflight and inspect only read DEV, including the verified channel and bounded audit series', async () => {
  for (const action of ['preflight','inspect']) {
    const f = fixture(action), api = await f.open();
    assert.equal(api.operator, digest(owner));
    assert.deepEqual(Object.keys(await api.read()), ['email','auth','firestore']);
    assert.equal(await api.cloud.hostingVersion(), 'abc123');
    const report = await nativeAuditReport(api.cloud.readMetrics, {
      start:'2026-12-31T11:50:00Z', end:'2026-12-31T11:55:00Z'}, f.now);
    assert.equal(report.readOnly, true);
    await assert.rejects(api.cloud.readMetrics('GET', 'https://example.test/'));
    await assert.rejects(api.patch(command('a')));
    assert.deepEqual(f.writes, []);
  }
});

// Use the real parser, IAM checks, two Monitoring reports, transport and
// journal. Only the shell, network, clock and terminal are simulated.
function windowFixture(t) {
  const f = fixture();
  f.now = Date.parse('2027-01-01T20:01:00Z');
  f.hosting = firestoreHosting;
  f.email = {subtype:'IDENTITY_PLATFORM', signIn:{email:{enabled:true, passwordRequired:true}},
    blockingFunctions:{triggers:{beforeCreate:{functionUri:registrationDevEndpointUri}}},
    emailPrivacyConfig:{enableImprovedEmailPrivacy:true},
    recaptchaConfig:{recaptchaKeys:[{type:'WEB', key:'projects/' + target.number + '/keys/example'}]}};
  f.series = q => {
    const keys = ['firestoreService','firestoreResource','firestoreVerdict'];
    const index = keys.findIndex(k => appCheckFilter(k) === q.get('filter'));
    if (index < 0) return [];
    const key = keys[index];
    const [service,metric,resource] = appCheckSources[key];
    const start = q.get('interval.startTime');
    const which = firestoreAudits.findIndex(w => w.start === start && w.end === q.get('interval.endTime'));
    const count = [[116,113,110],[206,206,203]][which][index] + (f.drift ?? 0);
    const at = delta => new Date(Date.parse(start) + delta).toISOString();
    return [{metricKind:'DELTA',valueType:'INT64',
      metric:{type:'firebaseappcheck.googleapis.com/' + metric,
        labels:{result:'ALLOW',security:'VALID',app_id:target.app}},
      resource:{type:'firebaseappcheck.googleapis.com/' + resource,
        labels:{service_id:service,app_id:target.app,project_id:target.project}},
      points:[{interval:{startTime:at(30000),endTime:at(90000)},value:{int64Value:String(count)}}]}];
  };
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'firestore-shell-')));
  const root = join(home, '.shoutout-firestore-dev');
  f.file = join(root, devReceipt);
  t.after(() => {
    if (existsSync(f.file)) unlinkSync(f.file);
    if (existsSync(root)) rmdirSync(root);
    rmdirSync(home);
  });
  const env = {CLOUD_SHELL:'true',HOME:home};
  const clock = () => f.now;
  const connect = options => firestoreTransport({...f.input,...options,
    authorize:command => !f.block?.(command.body.enforcementMode) && options.authorize(command)});
  f.stop = new AbortController();
  f.wait = async () => true;
  const controls = ({deadline}) => {
    assert.equal(deadline, f.now + 24 * 60000);
    return {signal:f.stop.signal, wait:() => f.wait(), close:() => { f.closed = true; }};
  };
  f.run = (action, ...flags) => firestoreCommand([action, '--project=' + target.project, '--persistent-home', ...flags],
    {env, clock, connect, controls});
  f.plan = async () => {
    const p = await f.run('preflight');
    assert.equal(p.authorizesLiveChanges, false);
    return ['--plan=' + p.planDigest, '--issued=' + p.issued, '--exclusive', '--apply',
      '--clients-reviewed', '--cost-approved', '--client-ready'];
  };
  f.restore = state => f.run('restore', '--plan=' + state.planDigest, '--run-id=' + state.runId,
    '--exclusive', '--apply', '--original-stopped');
  return f;
}

test('portable DEV window checks both old samples, finalizes once, never serializes credentials', async t => {
  const f = windowFixture(t);
  const flags = await f.plan();
  assert.equal(existsSync(f.file), false);
  for (const flag of flags) {
    await assert.rejects(f.run('pilot', ...flags.filter(x => x !== flag)), /arguments/);
  }
  await assert.rejects(f.run('preflight', '--apply'), /arguments/);
  f.drift = 1;
  await assert.rejects(f.run('pilot', ...flags), /audit-counts/);
  f.drift = 0;
  f.hosting = 'aaaaaaaaaaaaaaaa';
  await assert.rejects(f.run('pilot', ...flags), /preview/);
  f.hosting = firestoreHosting;
  f.now += 600001;
  await assert.rejects(f.run('pilot', ...flags), /stale/);
  assert.deepEqual(f.writes, []);
  f.wait = async () => {
    const state = await f.run('inspect');
    assert.equal(state.phase, 'active');
    assert.equal(state.enforcementMode, 'ENFORCED');
    assert.equal(state.revisionMatches, true);
    await assert.rejects(f.restore(state), /journal-owned/);
    return true;
  };
  assert.equal((await f.run('pilot', ...await f.plan())).phase, 'closed');
  assert.equal(f.closed, true);
  assert.doesNotMatch(readFileSync(f.file,'utf8'), /recaptchaKeys|fixture-token|owner@example|functionUri/);
  const state = await f.run('inspect');
  assert.equal(state.enforcementMode, 'OFF');
  assert.equal((await f.restore(state)).phase, 'closed');
  await assert.rejects(f.run('pilot', ...flags), /restore-only/);
  assert.deepEqual(f.writes.map(w => w.enforcementMode), ['ENFORCED','OFF']);
});

test('a second session restores after interruption and can finish later if Auth is unavailable', async t => {
  const f = windowFixture(t);
  f.wait = async () => {
    f.disconnected = true;
    f.stop.abort();
    return new Promise(() => {});
  };
  await assert.rejects(f.run('pilot', ...await f.plan()), /transport-read/);
  assert.equal(f.closed, true);
  f.disconnected = false;
  const state = await f.run('inspect');
  assert.equal(state.phase, 'active');
  await assert.rejects(f.restore({...state, runId:'0'.repeat(32)}), /binding/);
  f.authUnavailable = true;
  await assert.rejects(f.restore(state), /transport-read/);
  const pending = await f.run('inspect');
  assert.equal(pending.enforcementMode, 'OFF');
  assert.equal(pending.phase, 'restored');
  f.authUnavailable = false;
  assert.equal((await f.restore(state)).phase, 'closed');
  assert.deepEqual(f.writes.map(w => w.enforcementMode), ['ENFORCED','OFF']);
});

test('slow activation that never left the shell closes OFF without dispatching', async t => {
  const f = windowFixture(t);
  const flags = await f.plan();
  f.onPolicy = () => {
    if (existsSync(f.file) && JSON.parse(readFileSync(f.file)).receipt.phase === 'starting') f.now += 61000;
  };
  await assert.rejects(f.run('pilot', ...flags), /transport-unsent/);
  assert.equal((await f.run('inspect')).phase, 'closed');
  assert.deepEqual(f.writes, []);
});

test('only proven non-dispatch leaves a conditional return available to the next session', async t => {
  const f = windowFixture(t);
  f.block = mode => mode === 'OFF';
  await assert.rejects(f.run('pilot', ...await f.plan()), /transport-unsent/);
  const active = await f.run('inspect');
  assert.equal(active.phase, 'active');
  assert.equal(active.revisionMatches, true);
  assert.equal(f.writes.length, 1);
  f.block = undefined;
  const opening = f.file + '.open.json.lock';
  writeFileSync(opening, 'other acquisition', {flag:'wx'});
  try {
    await assert.rejects(f.restore(active), /journal-already-locked/);
    assert.equal(readFileSync(opening, 'utf8'), 'other acquisition');
    assert.equal(f.writes.length, 1);
  } finally { unlinkSync(opening); }
  assert.equal((await f.restore(active)).phase, 'closed');
  assert.deepEqual(f.writes.map(w => w.enforcementMode), ['ENFORCED','OFF']);
});

test('an ambiguous activation never permits a new pilot or a guessed return', async t => {
  const f = windowFixture(t);
  f.lose = true;
  await assert.rejects(f.run('pilot', ...await f.plan()), /activation-unresolved/);
  const pending = await f.run('inspect');
  assert.equal(pending.phase, 'starting');
  await assert.rejects(f.restore(pending), /activation-unresolved/);
  await assert.rejects(f.plan(), /restore-only/);
  assert.equal(f.writes.length, 1);
});

test('interactive gate handles Enter, early input, disconnect, signals and timeout', async () => {
  for (const reason of ['Enter','early','disconnect','SIGTERM','SIGHUP','SIGINT','timeout']) {
    const input = new PassThrough(), events = new EventEmitter();
    const options = {input, events, report:() => {}, deadline:reason === 'timeout' ? 0 : 5000, clock:() => 0};
    assert.throws(() => terminal(options), /terminal/);
    input.isTTY = true;
    const gate = terminal(options);
    try {
      if (reason === 'Enter') {
        const done = gate.wait();
        input.write('\n');
        assert.equal(await done, true);
        assert.equal(gate.signal.aborted, false);
      } else {
        const stop = once(gate.signal, 'abort');
        if (reason === 'early') input.write('\n');
        else if (reason === 'disconnect') input.end();
        else if (reason !== 'timeout') events.emit(reason);
        await stop;
        assert.equal(gate.signal.aborted, true);
      }
    } finally { gate.close(); }
    assert.deepEqual(events.eventNames(), []);
  }
});

test('one conditional activation and one return, each gated synchronously before dispatch', async () => {
  const f = fixture(), api = await f.open();
  const pending = api.patch(command('a'));
  await assert.rejects(api.patch(command('a')));
  const ack = await pending;
  assert.equal(ack.enforcementMode, 'ENFORCED');
  await assert.rejects(api.patch(command(ack.etag,'OFF')));
  await api.verifyOperator();
  await api.read();
  await assert.rejects(api.patch(command('a','OFF')));
  await api.patch(command(ack.etag,'OFF'));
  await api.verifyOperator();
  await api.read();
  await assert.rejects(api.patch(command(f.current.etag)));
  assert.deepEqual(f.writes, [command('a').body, command(ack.etag,'OFF').body]);
  const approvals = f.events.flatMap((event, index) => event === 'PATCH' ? [f.events[index-1]] : []);
  assert.deepEqual(approvals, ['ENFORCED','OFF']);
});

test('an independent restore needs only IAM and Firestore App Check, never a client read', async () => {
  const f = fixture('restore'), api = await f.open();
  await assert.rejects(api.patch(command('b')));
  await api.patch(command('b','OFF'));
  assert.deepEqual(f.writes, [command('b','OFF').body]);
  assert.deepEqual(f.events, ['POST','POST','GET','OFF','PATCH']);
});

test('foreign command, unconfirmed owner, drift, stale reads and missing or async approval fail closed', async () => {
  const f = fixture(), api = await f.open();
  for (const c of [{...command('a'), name:'other'}, {...command('a'), updateMask:'*'}, command('a','OFF'),
    {...command('a'), body:{...command('a').body, replayProtection:'ENFORCED'}}, command('b')]) {
    await assert.rejects(api.patch(c));
  }
  f.now += 60001;
  await assert.rejects(api.patch(command('a')));
  await api.verifyOperator();
  await assert.rejects(api.patch(command('a')));
  await api.read();
  f.owner = 'other@example.test';
  await assert.rejects(api.verifyOperator());
  await assert.rejects(api.patch(command('a')));
  assert.deepEqual(f.writes, []);
  for (const authorize of [undefined, () => false, async () => true]) {
    const blocked = fixture();
    blocked.input.authorize = authorize;
    await assert.rejects((await blocked.open()).patch(command('a')));
    assert.deepEqual(blocked.writes, []);
  }
});

test('lost activation response and foreign enforced revision neither replay nor permit rollback', async () => {
  for (const lose of [false,true]) {
    const f = fixture(), api = await f.open();
    f.lose = lose;
    if (lose) await assert.rejects(api.patch(command('a')), {message:'firestore-transport-patch'});
    else {
      await api.patch(command('a'));
      f.current.etag = 'foreign';
    }
    await api.readFirestore();
    await api.verifyOperator();
    await assert.rejects(api.patch(command(f.current.etag,'OFF')));
    await assert.rejects(api.patch(command('a')));
    assert.equal(f.writes.length, 1);
  }
});

test('a failed or malformed Firestore read discards the previous revision and redacts provider errors', async () => {
  for (const data of [{name:'foreign', etag:'a'}, {name, etag:' '}, {name, etag:'a', nextPageToken:'more'},
    {error:{message:'private'}}, {name, etag:'a', unreachable:['other']}]) {
    const f = fixture(), send = f.input.request;
    let breakRead = false;
    f.input.request = (to, init) => breakRead && to === url
      ? new Response(JSON.stringify(data), {headers:{date:new Date(f.now).toUTCString()}})
      : send(to, init);
    const api = await f.open();
    breakRead = true;
    await assert.rejects(api.readFirestore(), {message:'firestore-transport-read'});
    await assert.rejects(api.patch(command('a')));
    assert.deepEqual(f.writes, []);
  }
});
