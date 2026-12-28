import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import {buildExpiryProbe} from './expiry_client_probe.mjs';

const {projectId, appId} = JSON.parse(readFileSync(new URL('../config/dev.json', import.meta.url))).firebase;
const plan = {
  readerId: 'pilot-reader', authorId: 'pilot-author', shoutA: 'a'.repeat(64), shoutB: 'b'.repeat(64),
  commentId: 'c'.repeat(64), replyId: 'd'.repeat(64), expiresAtMs: 1800000000000, phase: 'open',
};
const a = 'shouts/' + plan.shoutA;
const paths = {a, b: 'shouts/' + plan.shoutB, comment: a + '/comments/' + plan.commentId, reply: a + '/privateReplies/' + plan.replyId};
const end = plan.expiresAtMs;

// Run exactly what is pasted, with no network, persistent stores or Firebase credentials.
async function exercise({phase = 'open', before = {}, after = {}, change, interrupt, now, mutate, pcOffsetMs = 0,
  readDelay = 0, participantDelay = 0} = {}) {
  let time = now ?? (phase === 'open' ? end - 60000 : end + 10000);
  const start = time, timers = new Map(), logs = [], calls = [], closed = [];
  let sequence = 0, authEvent, watchEvent, watchError;
  const app = {name: '[DEFAULT]', options: {projectId, appId}}, db = {path: ''};
  const auth = {currentUser: {uid: plan.readerId}};
  const ref = (parent, ...segments) => ({path: [parent.path, ...segments].filter(Boolean).join('/')});
  const snapshot = (target, status) => {
    const key = Object.keys(paths).find(name => paths[name] === target.path);
    const timestamp = {toMillis: () => end};
    const fields = {authorId: ['a', 'b'].includes(key) ? plan.authorId : plan.readerId,
      expiresAt: timestamp, publicUntil: timestamp, recipientId: plan.authorId, contentPurged: false};
    mutate?.(key, fields);
    return {ref: target, exists: () => true, metadata: {fromCache: status === 'cache', hasPendingWrites: status === 'pending'},
      get(field) {
        assert.ok(Object.hasOwn(fields, field), 'Probe attempted to read additional content');
        return fields[field];
      }};
  };
  async function read(target, kind) {
    const key = Object.keys(paths).find(name => paths[name] === target.path);
    assert.ok(key);
    const label = kind + ':' + key;
    calls.push({label, time});
    if (time >= end && kind !== 'cache') time += key === 'reply' ? participantDelay : readDelay;
    const status = (time < end ? before : after)[label] ??
      (kind === 'cache' ? key === 'b' ? 'miss' : 'cache' : time < end || key === 'reply' ? 'server' : 'denied');
    if (status === 'stuck') return new Promise(() => {});
    if (['denied', 'miss', 'unavailable', 'unauthenticated'].includes(status)) {
      throw Object.assign(new Error('Sensitive SDK message'), {code: status === 'denied' ? 'permission-denied' :
        status === 'miss' ? 'unavailable' : status});
    }
    return snapshot(target, status);
  }
  const context = {
    location: {origin: 'https://shoutout-dev-46c81.web.app'},
    document: Object.assign(new EventTarget(), {visibilityState: 'visible'}),
    navigator: {onLine: true}, window: new EventTarget(),
    console: {log: line => logs.push(line)},
    Date: {now: () => time + pcOffsetMs},
    performance: {now: () => time - start, timeOrigin: start + pcOffsetMs - 100, getEntriesByType: () => [{type: 'reload'}]},
    setTimeout(fn, delay) { timers.set(++sequence, {fn, delay}); return sequence; },
    clearTimeout(id) { timers.delete(id); },
    firebase_core: {getApps: () => [app]},
    firebase_auth: {
      getAuth(actual) { assert.equal(actual, app); return auth; },
      onAuthStateChanged(actual, next) {
        assert.equal(actual, auth); authEvent = next; next(auth.currentUser);
        return () => closed.push('auth');
      },
    },
    firebase_firestore: {
      getFirestore(actual) { assert.equal(actual, app); return db; },
      doc: ref, collection: ref, documentId: () => '__name__', where: (...args) => args, limit: max => max,
      query(parent, where, max) {
        assert.deepEqual(where, ['__name__', '==', plan.commentId]);
        assert.equal(max, 1);
        return ref(parent, where[2]);
      },
      onSnapshot(target, options, next, error) {
        assert.equal(target.path, paths.reply);
        assert.equal(options.includeMetadataChanges, true);
        watchEvent = status => next(snapshot(target, status));
        watchError = error;
        watchEvent('cache');
        if (before.watch === 'denied') error({code: 'permission-denied'});
        else if (before.watch !== 'stuck') watchEvent('server');
        return () => closed.push('watch');
      },
      getDocFromServer: target => read(target, 'direct'),
      getDocFromCache: target => read(target, 'cache'),
      async getDocsFromServer(target) {
        const doc = await read(target, 'page');
        return {size: 1, metadata: doc.metadata, docs: [doc]};
      },
      runTransaction(actual, callback, options) {
        assert.equal(actual, db);
        assert.equal(options.maxAttempts, 1);
        return callback({get: target => read(target, 'tx')});
      },
    },
  };
  change?.(context, app, auth);
  const pending = runInNewContext(buildExpiryProbe({...plan, phase, pcOffsetMs}), context);
  await setImmediate();
  if (interrupt) {
    interrupt({context, authEvent, watchEvent, watchError});
    await setImmediate();
  }
  for (let i = 0; i < 3 && timers.size; i++) {
    const [id, {fn, delay}] = [...timers.entries()].sort((x, y) => x[1].delay - y[1].delay)[0];
    timers.delete(id);
    time += delay;
    fn();
    await setImmediate();
  }
  assert.equal(await pending, undefined);
  assert.equal(timers.size, 0);
  for (const secret of [plan.authorId, plan.readerId, plan.shoutA, plan.shoutB, plan.commentId, plan.replyId, 'Sensitive SDK message']) {
    assert.equal(logs.join('').includes(secret), false);
  }
  const line = logs.at(-1);
  return {logs, calls, closed, result: JSON.parse(line.slice(line.indexOf(' ') + 1))};
}

test('only two distinct Shouts and their exact synthetic children can be addressed', () => {
  for (const invalid of [{phase: 'other'}, {readerId: plan.authorId}, {authorId: '../other'}, {expiresAtMs: Infinity},
    {readerId: 'abc");throw 1;('}, {shoutB: plan.shoutA}, {shoutA: 'A'.repeat(64)}, {commentId: '../comments/other'}, {replyId: 1}]) {
    assert.throws(() => buildExpiryProbe({...plan, ...invalid}), /Invalid DEV/);
  }
  assert.doesNotMatch(buildExpiryProbe(plan), /getIdToken|signIn|signOut|fetch\(|localStorage|sessionStorage|setDoc|updateDoc|deleteDoc|enableNetwork|disableNetwork/);
});

test('clock calibration never moves the server deadlines or issues early reads on a fast PC', async () => {
  for (const pcOffsetMs of [2625, -2900]) {
    const {result, calls} = await exercise({pcOffsetMs});
    assert.equal(calls.find(c => c.label === 'direct:b').time, end + 2000);
    assert.equal(result.outcome, 'public-denied');
    assert.equal((await exercise({pcOffsetMs, phase: 'fresh', now: end + 2100})).result.outcome, 'public-denied');
  }
  assert.throws(() => buildExpiryProbe({...plan, pcOffsetMs: NaN}), /Invalid DEV/);
});

test('the open check waits through expiry, checks B cache first and reads only the known IDs once per method', async () => {
  const {result, calls, logs, closed} = await exercise();
  assert.match(logs[0], /^EXPIRY_PROBE_READY /);
  assert.match(logs[1], /^EXPIRY_PROBE_RESULT /);
  assert.deepEqual(closed, ['auth', 'watch']);
  assert.deepEqual(calls.filter(c => c.time < end).map(c => c.label), ['direct:a', 'direct:comment', 'page:comment', 'tx:a']);
  assert.deepEqual(calls.filter(c => c.time >= end).map(c => c.label), ['cache:b', 'cache:comment', 'direct:b',
    'direct:a', 'direct:comment', 'page:comment', 'tx:a', 'tx:comment', 'tx:reply']);
  assert.deepEqual(result, {phase: 'open', pilot: '8c0d12e', expiresAtMs: end, secondsRemaining: 60,
    msAfter: 2000, publicFinishedAfterMs: 2000, cacheB: 'miss', cacheComment: 'cache',
    b: 'denied', a: 'denied', comment: 'denied', page: 'denied', txA: 'denied', txComment: 'denied',
    txParticipant: 'server', outcome: 'public-denied'});
});

test('denial before the deadline fails the baseline independently, without a post-expiry read', async () => {
  for (const [label, key] of [['direct:a', 'a'], ['direct:comment', 'comment'], ['page:comment', 'page'], ['tx:a', 'txA']]) {
    const {logs, calls, result} = await exercise({before: {[label]: 'denied'}});
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^EXPIRY_PROBE_FAILED /);
    assert.deepEqual(result, {phase: 'open', pilot: '8c0d12e', expiresAtMs: end, baseline: {key, status: 'denied'}, reason: 'baseline'});
    assert.equal(calls.at(-1).label, label);
    assert.ok(calls.every(c => c.time < end));
  }
  assert.equal((await exercise({before: {watch: 'denied'}})).result.reason, 'watch-lost');
});

test('short open runs distinguish cache hits and public reads, even with a PC clock offset', async () => {
  for (const seconds of [60, 90, 120]) {
    for (const pcOffsetMs of [-2800, 0, 2750]) {
      for (const [outcome, after] of [['public-denied', {}], ['public-readable', {'direct:b': 'server'}],
        ['inconclusive', {'cache:b': 'cache'}]]) {
        const {result, calls} = await exercise({pcOffsetMs, now: end - seconds * 1000, after});
        assert.equal(result.secondsRemaining, seconds);
        assert.equal(result.outcome, outcome);
        assert.equal(calls.find(c => c.label === 'cache:b').time, end + 2000);
      }
    }
  }
});

test('finish covers all six public reads, excluding the participant, even on a slow connection', async () => {
  for (const readDelay of [0, 1350]) {
    const {result, calls} = await exercise({pcOffsetMs: 2750, readDelay, participantDelay: 3200});
    assert.equal(result.msAfter, 2000);
    assert.equal(result.publicFinishedAfterMs, 2000 + readDelay * 6);
    assert.equal(result.publicFinishedAfterMs, calls.at(-1).time - end);
    assert.equal(result.outcome, 'public-denied');
  }
  const interrupted = await exercise({after: {'tx:comment': 'unavailable'}});
  assert.equal(interrupted.result.publicFinishedAfterMs, undefined);
  assert.equal(interrupted.result.outcome, undefined);
  assert.equal((await exercise({now: end - 1500})).result.reason, 'open-window');
});

test('interruption identifies only the event and never reports a completed observation', async () => {
  for (const event of ['offline', 'pagehide', 'visibilitychange']) {
    const {result, closed} = await exercise({interrupt: ({context}) => {
      (event === 'visibilitychange' ? context.document : context.window).dispatchEvent(new Event(event));
    }});
    assert.equal(result.reason, 'interrupted');
    assert.equal(result.event, event);
    assert.equal(result.outcome, undefined);
    assert.deepEqual(closed, ['auth', 'watch']);
  }
});

test('a server result on any public target survives denial on the other paths', async () => {
  for (const label of ['direct:a', 'direct:b', 'direct:comment', 'page:comment', 'tx:a', 'tx:comment']) {
    assert.equal((await exercise({after: {[label]: 'server'}})).result.outcome, 'public-readable');
  }
  for (const after of [{'cache:b': 'cache'}, {'direct:b': 'cache'}, {'page:comment': 'cache'}, {'tx:reply': 'denied'}]) {
    assert.equal((await exercise({after})).result.outcome, 'inconclusive');
  }
});

test('a second pass requires a real reload after expiry, independent of the original page', async () => {
  const {result, closed, logs} = await exercise({phase: 'fresh'});
  assert.equal(logs.length, 1);
  assert.equal(result.outcome, 'public-denied');
  assert.deepEqual(closed, ['auth']);
  for (const change of [ctx => { ctx.performance.timeOrigin = end - 1; },
    ctx => { ctx.performance.getEntriesByType = () => [{type: 'navigate'}]; }]) {
    const rejected = await exercise({phase: 'fresh', change});
    assert.equal(rejected.result.reason, 'reload');
    assert.equal(rejected.calls.length, 0);
  }
});

test('wrong environment, account or fixture cannot yield a valid observation', async () => {
  for (const change of [ctx => { ctx.location.origin += '.invalid'; }, (_, app) => { app.options.appId = 'other'; },
    (_, app) => { app.options.projectId = 'other'; }, (_, __, auth) => { auth.currentUser.uid = plan.authorId; },
    ctx => { ctx.firebase_core.getApps = () => []; }, ctx => { ctx.navigator.onLine = false; }]) {
    const {result, calls} = await exercise({change});
    assert.ok(result.reason);
    assert.equal(calls.length, 0);
  }
  for (const mutate of [(key, f) => { if (key === 'reply') f.recipientId = 'other'; },
    (key, f) => { if (key === 'comment') f.authorId = plan.authorId; },
    (key, f) => { if (key === 'a') f.publicUntil = {toMillis: () => end + 1}; }]) {
    assert.ok((await exercise({mutate})).result.reason);
  }
});

test('session, time and stream disruptions stop the observation and remove both listeners', async () => {
  for (const interrupt of [({authEvent}) => authEvent(null), ({watchEvent}) => watchEvent('cache'),
    ({watchError}) => watchError({code: 'permission-denied'}),
    ({context}) => context.document.dispatchEvent(new Event('visibilitychange')),
    ({context}) => context.window.dispatchEvent(new Event('offline')),
    ({context}) => { context.performance.now = () => 0; }]) {
    const {result, closed, calls} = await exercise({interrupt});
    assert.ok(result.reason);
    assert.deepEqual(closed, ['auth', 'watch']);
    assert.ok(calls.every(c => c.time < end));
  }
});

test('timeouts, unavailable, pending writes and lost authentication never count as a denial or cause a retry', async () => {
  for (const status of ['stuck', 'unavailable', 'pending', 'unauthenticated']) {
    const {result, calls, closed} = await exercise({after: {'direct:b': status}});
    assert.ok(result.reason);
    assert.equal(result.outcome, undefined);
    assert.deepEqual(closed, ['auth', 'watch']);
    assert.equal(calls.at(-1).label, 'direct:b');
    assert.equal(calls.filter(c => c.label === 'direct:b').length, 1);
  }
  assert.equal((await exercise({before: {watch: 'stuck'}})).result.reason, 'timeout');
});
