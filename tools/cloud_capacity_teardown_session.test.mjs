import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder, testCapacityManifest } from './cloud_capacity_test_helpers.mjs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';

function fixture(t) {
  const m = testCapacityManifest(), file = resolve(testCapacityFolder(t), 'teardown');
  const rows = new Map(), calls = []; let exists = true, lose = false, foreign = false;
  const escrow = { async request(proof, send) {
    assert(!rows.has(proof)); rows.set(proof, { proof, state: 'uncertain' }); const reply = await send(); rows.get(proof).state = 'done'; return reply;
  }, inspect: proof => rows.get(proof), reconcile(proof, evidence) { assert.equal(rows.get(proof).state, 'uncertain'); rows.get(proof).state = 'done'; rows.get(proof).evidence = evidence; } };
  const port = { request: async r => { calls.push(r); if (r.method === 'DELETE') { exists = false; if (lose) { lose = false; throw Error('lost-delete'); } return { status: 200, data: {} }; }
    return { status: exists ? 200 : 404, data: { source: foreign ? 'foreign' : m.source } }; } };
  const options = { wait: async () => {} }, verify = data => assert.equal(data.source, m.source);
  const open = () => createCapacityTeardownSession(m, port, escrow, file, options);
  return { m, file, rows, calls, escrow, verify, open, lose() { lose = true; }, foreign() { foreign = true; } };
}
test('delete intent is observed to404, complete deletion is not resent, and ownership is checked before any delete', async t => {
  const f = fixture(t), s = f.open();
  assert.equal((await s.erase('function', 'functions', '/owned', { verify: f.verify })).absent, true);
  await f.open().erase('function', 'functions', '/owned', { verify: f.verify });
  assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 1); assert.equal(s.summary().uncertain, 0);
  await assert.rejects(f.open().erase('function', 'functions', '/different', { verify: f.verify }), /intent-changed/);
  const g = fixture(t); g.foreign(); await assert.rejects(g.open().erase('function', 'functions', '/owned', { verify: g.verify }));
  assert.equal(g.calls.filter(r => r.method === 'DELETE').length, 0);
});
test('a lost delete response is reconciled from fresh absence on restart; no second mutation or refund', async t => {
  const f = fixture(t); f.lose();
  await assert.rejects(f.open().erase('function', 'functions', '/owned', { verify: f.verify }), /lost-delete/);
  const s = f.open(); assert.equal(s.summary().uncertain, 1);
  const result = await s.erase('function', 'functions', '/owned', { verify: f.verify });
  assert.equal(result.originalResponseUnknown, true); assert.equal(s.summary().uncertain, 0);
  assert.equal(f.calls.filter(r => r.method === 'DELETE').length, 1); assert([...f.rows.values()].every(row => row.state === 'done'));
});
test('asynchronous deletion polls to its bound and restart cannot blindly issue a second delete', async t => {
  const f = fixture(t), calls = []; let deleted = 0;
  const port = { request: async r => { calls.push(r); if (r.method === 'DELETE') deleted++; return { status: 200, data: { source: f.m.source } }; } };
  const s = createCapacityTeardownSession(f.m, port, f.escrow, f.file, { wait: async () => {} });
  await assert.rejects(s.erase('function', 'functions', '/owned', { verify: f.verify, polls: 2 }), /still-pending/);
  await assert.rejects(s.erase('function', 'functions', '/owned', { verify: f.verify, polls: 2 }), /still-pending/);
  assert.equal(deleted, 1); assert.equal(calls.length, 7);
});

test('only an accepted DELETE carries confirmed context across restart, never an unknown or embedded error response', async t => {
  for (const kind of ['accepted', 'unknown', 'error']) {
    const f = fixture(t), contexts = []; let deleted = 0;
    const port = { request: async r => {
      if (r.method === 'DELETE') {
        deleted++;
        if (kind === 'unknown') throw Error('lost-delete');
        return { status: 200, data: kind === 'error' ? { error: { code: 500 } } : {} };
      }
      return { status: 200, data: { source: f.m.source } };
    } };
    const open = () => createCapacityTeardownSession(f.m, port, f.escrow, f.file, { wait: async () => {} });
    const verify = (data, context) => { f.verify(data); contexts.push(context); };
    await assert.rejects(open().erase('function', 'functions', '/owned', { verify, polls: 1 }));
    await assert.rejects(open().erase('function', 'functions', '/owned', { verify, polls: 1 }));
    assert.equal(contexts[0].beforeDelete, true); assert.equal(contexts[0].deleteConfirmed, false);
    assert.equal(contexts.at(-1).beforeDelete, false); assert.equal(contexts.at(-1).deleteConfirmed, kind === 'accepted');
    assert.equal(deleted, 1); assert.equal(open().intent('function').done, false);
  }
});

test('accepted DELETE is durable before erase continuation and survives loss of control at that boundary', async t => {
  const f = fixture(t), calls = []; let deleted = false;
  const port = { request: async r => {
    calls.push(r);
    if (r.method === 'DELETE') { deleted = true; return { status: 200, data: {} }; }
    return { status: 200, data: deleted ? { state: 'DELETING' } : { source: f.m.source } };
  } };
  const open = () => createCapacityTeardownSession(f.m, port, f.escrow, f.file, { wait: async () => {} });
  // Stop immediately after the request's durable received transition. No
  // erase continuation is allowed to add a second checkpoint before restart.
  await assert.rejects((async () => {
    await open().request('function-delete', 'functions', 'DELETE', '/owned', undefined,
      { deleteIntent: 'function', intentResourcePath: '/owned' });
    throw Error('simulated-loss-before-erase-continuation');
  })(), /simulated-loss/);
  const restarted = open(); assert.equal(restarted.intent('function').confirmed, true);
  assert.equal(restarted.intent('function').requestState, 'received');
  const seen = [];
  await assert.rejects(restarted.erase('function', 'functions', '/owned', { polls: 1,
    verify: (data, context) => { assert.equal(data.state, 'DELETING'); seen.push(context); },
  }), /still-pending/);
  assert(seen.every(context => context.deleteConfirmed && !context.beforeDelete));
  assert.equal(calls.filter(r => r.method === 'DELETE').length, 1);
  assert.equal(restarted.intent('function').done, false);
  assert.equal(restarted.summary().uncertain, 0); assert.equal(f.rows.size, calls.length);
});
