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
  async function request(label, api, method, path, body, { deleteIntent, intentResourcePath, retryPrecondition = false } = {}) {
    check(/^[a-zA-Z0-9_-]{1,60}$/.test(label), 'capacity-teardown-label-required');
    const id = 'teardown/' + state.requests.length + '/' + label;
    const fingerprint = hash({ api, method, path, body: body ?? null });
    const row = { id, label, api, method, path, fingerprint, proof: hash({ digest: manifest.digest, id, fingerprint }), state: 'uncertain' };
    state.requests.push(row);
    if (deleteIntent) {
      const previous = state.deletes[deleteIntent];
      check(!previous || retryPrecondition && previous.rejectedPrecondition === true &&
        previous.api === api && previous.resourcePath === intentResourcePath &&
        state.requests.find(row => row.id === previous.requestId)?.state === 'received', 'capacity-teardown-delete-already-attempted');
      state.deletes[deleteIntent] = { requestId: id, api, resourcePath: intentResourcePath, done: false,
        attempts: (previous?.attempts ?? (previous ? 1 : 0)) + 1,
        rejectedRequestIds: [...(previous?.rejectedRequestIds ?? []), ...(previous ? [previous.requestId] : [])] };
    }
    save();
    const reply = await escrow.request(row.proof, () => port.request({ id, api, method, path, ...(body ? { body } : {}) }));
    row.state = 'received'; row.responseHash = hash(reply); row.status = reply.status;
    // The accepted receipt and its deletion proof are one durable transition.
    // A restart between request() and erase() must not lose acceptance evidence.
    if (method === 'DELETE' && deleteIntent && reply.status >= 200 && reply.status < 300 && !reply.data?.error)
      state.deletes[deleteIntent].confirmed = true;
    save();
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
    gone = reply => reply.status === 404, polls = 40, retryConditionalDelete = false } = {}) {
    check(typeof verify === 'function' && Number.isInteger(polls) && polls > 0 && polls <= 40, 'capacity-teardown-resource-verifier-required');
    const observe = () => request(label + '-observe', api, 'GET', resourcePath);
    let intent = state.deletes[label];
    const confirmedDeletion = () => {
      const row = intent && state.requests.find(row => row.id === intent.requestId);
      return intent?.confirmed === true && row?.state === 'received' && row.status >= 200 && row.status < 300;
    };
    check(!intent || intent.api === api && intent.resourcePath === resourcePath, 'capacity-teardown-resource-intent-changed');
    check(!retryConditionalDelete || api === 'firestore' && resourcePath === '/v1/projects/shoutout-capacity-20261201/databases/(default)',
      'capacity-teardown-conditional-retry-scope');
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
    check(reply.status === 200, 'capacity-teardown-observation-failed'); verify(reply.data, {
      beforeDelete: !intent || intent.rejectedPrecondition === true, deleteConfirmed: confirmedDeletion(),
    });
    check(!intent?.done, 'capacity-teardown-resource-reappeared');
    while (!intent || retryConditionalDelete && intent.rejectedPrecondition === true) {
      check((intent?.attempts ?? (intent ? 1 : 0)) < manifest.limits.perAction, 'capacity-teardown-precondition-attempts-exhausted');
      const path = deletePath(reply.data);
      check(!retryConditionalDelete || path.startsWith(resourcePath + '?etag=') && new URL(path, 'https://firestore.googleapis.com').searchParams.get('etag') === reply.data.etag,
        'capacity-teardown-fresh-etag-required');
      const deletion = await request(label + '-delete', api, 'DELETE', path, body,
        { deleteIntent: label, intentResourcePath: resourcePath, retryPrecondition: Boolean(intent) });
      intent = state.deletes[label];
      if (retryConditionalDelete && [400, 412].includes(deletion.status) && deletion.data?.error?.status === 'FAILED_PRECONDITION' &&
        /etag/i.test(deletion.data.error.message ?? '')) {
        intent.rejectedPrecondition = true; save();
        reply = await observe();
        if (gone(reply)) return finish();
        check(reply.status === 200, 'capacity-teardown-observation-failed'); verify(reply.data, { beforeDelete: true });
        continue;
      }
      check(deletion.status >= 200 && deletion.status < 300 && !deletion.data?.error, 'capacity-teardown-delete-unconfirmed');
      break;
    }
    // Unknown/asynchronous DELETE is observed, never sent a second time.
    for (let i = 0; i < polls; i++) {
      await wait(1500); reply = await observe();
      if (gone(reply)) return finish();
      check(reply.status === 200, 'capacity-teardown-observation-failed'); verify(reply.data, { beforeDelete: false, deleteConfirmed: confirmedDeletion() });
    }
    throw Error('capacity-teardown-deletion-still-pending');
  }
  return { request, erase,
    intent: label => {
      const intent = state.deletes[label]; if (!intent) return null;
      const row = state.requests.find(row => row.id === intent.requestId);
      return { ...intent, requestState: row?.state, requestStatus: row?.status, requestPath: row?.path };
    },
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
