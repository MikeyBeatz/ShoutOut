import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

// App ID exists only after bootstrap. Charge the already journalled finite
// management requests into that final manifest's bank before workload starts.
// Unknown historical responses stay explicitly unknown; their charge is kept.
export function financeCapacityBootstrap(bank, requests) {
  check(Array.isArray(requests) && requests.length <= 750, 'capacity-bootstrap-history-budget');
  let unknown = 0;
  for (const [index, row] of requests.entries()) {
    check(typeof row.id === 'string' && /^[a-f0-9]{64}$/.test(row.fingerprint ?? '') &&
      ['done', 'rejected', 'uncertain'].includes(row.state), 'capacity-bootstrap-history-invalid');
    const id = 'management/prior/' + index;
    const charged = { originalId: row.id, fingerprint: row.fingerprint, originalOutcome: row.state, responseHash: row.responseHash ?? null };
    const reserved = bank.reserve({ id, endpoint: 'operator.install', fingerprint: hash(charged), bucket: 'lifecycle', retryable: false });
    if (!reserved.done) bank.settle(id, 'done', hash({ chargedHistoricalRequest: charged, effectProvenSeparatelyByInstallation: true }));
    if (row.state === 'uncertain') unknown++;
    if (index % 25 === 0) bank.heartbeat();
  }
  return { managementRequests: requests.length, responsesStillHistoricallyUnknown: unknown, chargedRequests: requests.length, refunds: 0 };
}

export function financedCapacityManagementPort(bank, port) {
  return {
    async request(request) {
      const readOnly = request.method === undefined || request.method === 'GET' || request.method === 'POST' && /:(?:getIamPolicy|batchGet|runQuery|listCollectionIds)$/.test(request.path);
      const id = 'management/live/' + hash(request.id), fingerprint = hash({ api: request.api, method: request.method ?? 'GET', path: request.path, body: request.body ?? null });
      const reserved = bank.reserve({ id, endpoint: readOnly ? 'operator.inspect' : 'operator.install', fingerprint, bucket: 'lifecycle', retryable: false });
      check(!reserved.done, 'capacity-management-readback-before-replay');
      try {
        const reply = await port.request(request);
        // A404 can be a valid absence observation. The concrete caller checks
        // semantics; this records the physical response and its reserved cost.
        bank.settle(id, 'done', hash({ status: reply.status, response: hash(reply.data) })); return reply;
      } catch (error) { bank.settle(id, 'uncertain'); throw error; }
    },
    summary: () => port.summary(), resources: () => port.resources(), registerSource: (...args) => port.registerSource(...args),
  };
}
