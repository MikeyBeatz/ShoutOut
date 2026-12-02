// Financed transport and durable deletion intents. It does not choose resources.
import { existsSync } from 'node:fs';
import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

export function createCapacityTeardownSession(manifest, port, escrow, file, {
  wait = ms => new Promise(ok => setTimeout(ok, ms)),
} = {}) {
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, requests: [], deletes: {} };
  check(state.digest === manifest.digest && escrow && port, 'capacity-teardown-binding-required');
  const save = () => writeCapacityCheckpoint(file, state); save();
  function resolve(row, evidence) {
    check(row && /^[a-f0-9]{64}$/.test(evidence), 'capacity-teardown-inventory-proof-required');
    if (escrow.inspect(row.proof)?.state === 'uncertain') escrow.reconcile(row.proof, evidence);
    row.state = 'resolved'; row.inventoryProof = evidence; save();
  }
  async function request(label, api, method, path, body, { deleteIntent, intentResourcePath } = {}) {
    check(/^[a-zA-Z0-9_-]{1,60}$/.test(label), 'capacity-teardown-label-required');
    const id = 'teardown/' + state.requests.length + '/' + label;
    const fingerprint = hash({ api, method, path, body: body ?? null });
    const row = { id, label, api, method, path, fingerprint, proof: hash({ digest: manifest.digest, id, fingerprint }), state: 'uncertain' };
    state.requests.push(row);
    if (deleteIntent) { check(!state.deletes[deleteIntent], 'capacity-teardown-delete-already-attempted');
      state.deletes[deleteIntent] = { requestId: id, api, resourcePath: intentResourcePath, done: false }; }
    save();
    const reply = await escrow.request(row.proof, () => port.request({ id, api, method, path, ...(body ? { body } : {}) }));
    row.state = 'received'; row.responseHash = hash(reply); row.status = reply.status; save();
    if (method === 'GET') for (const previous of state.requests) {
      // Unknown reads have no mutation to repeat. Keep their charged slot and
      // resolve only by a fresh observation of that exact resource/query.
      if (previous !== row && previous.state === 'uncertain' && previous.fingerprint === fingerprint && previous.method === 'GET') {
        resolve(previous, hash({ freshRead: row.responseHash, originalResponseUnknown: true }));
      }
    }
    return reply;
  }
  async function erase(label, api, resourcePath, { verify, deletePath = () => resourcePath, body,
    gone = reply => reply.status === 404, polls = 40 } = {}) {
    check(typeof verify === 'function' && Number.isInteger(polls) && polls > 0 && polls <= 40, 'capacity-teardown-resource-verifier-required');
    const observe = () => request(label + '-observe', api, 'GET', resourcePath);
    let intent = state.deletes[label];
    check(!intent || intent.api === api && intent.resourcePath === resourcePath, 'capacity-teardown-resource-intent-changed');
    let reply = await observe();
    const finish = () => {
      if (intent) {
        const original = state.requests.find(row => row.id === intent.requestId);
        if (original.state === 'uncertain') resolve(original, hash({ gone: true, api, resourcePath, observation: hash(reply) }));
        intent.done = true; save();
      }
      return { absent: true, attemptedDelete: Boolean(intent), originalResponseUnknown: intent ?
        state.requests.find(row => row.id === intent.requestId).state === 'resolved' : false };
    };
    if (gone(reply)) return finish();
    check(reply.status === 200, 'capacity-teardown-observation-failed'); verify(reply.data);
    check(!intent?.done, 'capacity-teardown-resource-reappeared');
    if (!intent) {
      const path = deletePath(reply.data);
      const deletion = await request(label + '-delete', api, 'DELETE', path, body, { deleteIntent: label, intentResourcePath: resourcePath });
      intent = state.deletes[label];
      check(deletion.status >= 200 && deletion.status < 300 && !deletion.data?.error, 'capacity-teardown-delete-unconfirmed');
    }
    // Unknown/asynchronous DELETE is observed, never sent a second time.
    for (let i = 0; i < polls; i++) {
      await wait(1500); reply = await observe();
      if (gone(reply)) return finish();
      check(reply.status === 200, 'capacity-teardown-observation-failed'); verify(reply.data);
    }
    throw Error('capacity-teardown-deletion-still-pending');
  }
  return { request, erase,
    intent: label => state.deletes[label] ? { ...state.deletes[label] } : null,
    markGone(label, evidence) {
      const intent = state.deletes[label]; check(intent, 'capacity-teardown-delete-intent-required');
      const row = state.requests.find(row => row.id === intent.requestId);
      if (row.state === 'uncertain') resolve(row, evidence);
      intent.done = true; save();
    },
    reconcileLabel(label, evidence) {
      for (const row of state.requests) if (row.label === label && row.state === 'uncertain') resolve(row, evidence);
    },
    summary: () => ({ digest: manifest.digest, requests: state.requests.length,
      uncertain: state.requests.filter(row => row.state === 'uncertain').length,
      deletes: Object.keys(state.deletes).length, finishedDeletes: Object.values(state.deletes).filter(row => row.done).length }),
  };
}
