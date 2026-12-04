// Test-only, newly owned temporary evidence. Never initialize real receipts.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid } from './cloud_capacity_k6_live_authorization.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';
import { createCapacityK6LiveSettlement, initializeCapacityK6LiveSettlement } from './cloud_capacity_k6_live_settlement.mjs';

let counter = 0;
export function createCapacityK6LiveSettlementFixture(t, { initialize = true } = {}) {
  const fixture = createCapacityPreparedFixture({ deferCampaign: true }), directory = fixture.directory,
    source = 'e38e97563d70a3312710981c1b7c6330e434037b', repair = '11f51922e08abf70cf9634d4fff1a72e14bfb8de',
    p = 'shoutout-capacity-20261201', n = '256947301604', file = name => resolve(directory, name + '.json'),
    plain = (name, value) => writeFileSync(resolve(dirname(directory), name), JSON.stringify(value)),
    byteHash = name => createHash('sha256').update(readFileSync(file(name))).digest('hex');
  t.after(() => fixture.dispose());
  const ci = { headSha: source, status: 'completed', conclusion: 'success', mode: 'full',
    url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/47314217015' },
    profile = createCapacityK6Profile({ source, runId: 'capacity-live100-settlement-fixture-' + counter++ }, hash),
    campaign = createCapacityCampaignDefinition({ ...fixture.definition, source, runId: profile.runId, evidence: fixture.evidence });
  const project = { projectId: p, name: 'projects/' + n, state: 'DELETE_REQUESTED',
    deleteTime: '2026-12-02T19:29:34.807930Z', createTime: '2026-12-01T19:14:14.684Z' },
    billing = { projectId: p, name: 'projects/' + p + '/billingInfo', billingEnabled: false, billingAccountName: '' },
    inventory = { checkedAt: Date.now(), response: { status: 200, data: project }, metadataReads: 1, mutations: 0 };
  const priorDefinition = createCapacityK6LiveDefinition(profile, campaign, { projectId: p, projectNumber: n, ci,
    pricingDigest: 'a'.repeat(64), inventoryDigest: hash(inventory), boundsEvidenceDigest: 'c'.repeat(64) });
  write(file('definition'), priorDefinition); write(file('release'), { commit: source, dirty: '', ci }); write(file('inventory'), inventory);
  const prepaid = initializeCapacityK6LivePrepaid(priorDefinition); prepaid.claim();
  try {
    const fundedAt = prepaid.summary().fundedAt, rows = [];
    const request = (id, phase, api, path, status, data, index) => {
      const endpoint = phase === 'bootstrap' ? 'operator.install' : 'operator.cleanup', route = { phase, endpoint, account: null },
        ticket = prepaid.take(route); prepaid.claimTicket(ticket, route); prepaid.settle(ticket, 'done');
      const response = { status, data }, row = { id, api, method: 'GET', path,
        fingerprint: hash({ service: api, method: 'GET', path, body: null }), phase, endpoint,
        startedAt: fundedAt + 2 * index, completedAt: fundedAt + 2 * index + 1, state: 'done', response };
      rows.push(row); return row;
    };
    request('live-setup/0/project', 'bootstrap', 'project', '/v3/projects/' + n, 403, { error: { status: 'PERMISSION_DENIED' } }, 0);
    prepaid.stop('capacity-live100-setup-http-403');
    request('teardown/0/bootstrap-project', 'cleanup', 'project', '/v3/projects/' + n, 403, { error: { status: 'PERMISSION_DENIED' } }, 1);
    const originalFunding = prepaid.summary();
    write(file('outcome'), { kind: 'capacity-live100-outcome', source, runId: profile.runId, definitionDigest: priorDefinition.digest,
      measuredAccepted: false, failure: 'capacity-live100-setup-http-403', funding: originalFunding });
    plain('live100-first-attempt-evidence.json', { kind: 'capacity-first-attempt-frozen-proof', source, runId: profile.runId,
      hashes: Object.fromEntries(['definition', 'release', 'inventory', 'outcome'].map(n => [n + '.json', byteHash(n)])),
      workloadRequests: 0, managementRequests: 2, managementMutations: 0, issuedCleanupTickets: 1,
      fundedAt, deadlineAt: fundedAt + 1800000, reservedMicros: 259785743, stopped: true, measuredAccepted: false });
    request('teardown/1/no-mutation-project', 'cleanup', 'project', '/v3/projects/' + n, 200, project, 2);
    request('teardown/2/no-mutation-billing', 'cleanup', 'billing', `/v1/projects/${p}/billingInfo`, 200, billing, 3);
    const result = { complete: true, manifestDigest: priorDefinition.digest, noMutationBootstrap: true, ownedRunCreatedZero: true,
      currentDatabaseAbsenceVerified: false, currentAuthAbsenceVerified: false, physicalProjectDeletionComplete: false,
      projectState: 'DELETE_REQUESTED', billingDisabledVerified: true, delayedChargesPossible: true,
      originalInventoryDigest: hash(inventory), originalHistoryDigest: hash(rows.slice(0, 2)),
      observedProjectDigest: hash(project), observedBillingDigest: hash(billing), source, runId: profile.runId, definitionDigest: priorDefinition.digest };
    write(file('teardown-no-mutation-bootstrap'), result); prepaid.finishCleanup(hash(result));
    const finance = prepaid.summary(), execution = { source: repair, fundingSource: source, definitionDigest: priorDefinition.digest,
      cleanupOnly: true, changedCleanupExecutor: true, ci: { headSha: repair, status: 'completed', conclusion: 'success' },
      fundingCIUrl: ci.url, noNewWorkAuthorized: true, executorCIUrl: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/47321672693' };
    write(file('cleanup-execution'), execution);
    write(file('management'), { v: 1, kind: 'capacity-live100-management', approval: 'call_f459414217984b0d98c84aea5306a827',
      definitionDigest: priorDefinition.digest, source, billingAccountHash: hash('owned-test-account'), requests: rows,
      resources: { buckets: [], builds: [], sources: [] }, operations: [] });
    write(file('cleanup-escrow'), { v: 1, kind: 'capacity-live100-cleanup-proof-journal', definitionDigest: priorDefinition.digest,
      fundingDefinitionDigest: priorDefinition.fundingDefinitionDigest, source, runId: profile.runId, slots: 650, next: 3, terminal: true,
      results: [1, 2, 3].map(i => ({ proof: hash({ slot: i }), state: 'done', resultHash: hash(rows[i].response) })) });
    write(file('cleanup-outcome'), { kind: 'capacity-live100-outcome', source, runId: profile.runId, definitionDigest: priorDefinition.digest,
      execution, failure: 'capacity-live100-requested-cleanup', measuredAccepted: false, evaluation: null, identity: null, serverAdmission: null,
      cleanup: { ...result, finance, cleanupOwnsExtraFinancialReservations: false }, funding: finance, actualInvoiceVerified: false });
    plain('live100-cleanup-full-ci-verified.json', { verified: true, fullMode: true, actualHeadSha: repair, runId: 47321672693, conclusion: 'success' });
  } finally { prepaid.close(); }
  const settlementDefinition = createCapacityK6LiveSettlement({ directory }), reference = initialize ? initializeCapacityK6LiveSettlement(settlementDefinition) : null;
  return { directory, oldEvidence: fixture.evidence, reference, priorDefinition, settlementDefinition,
    oldClaimPath: priorDefinition.fundingDefinition.claimPath, dispose: () => fixture.dispose(), read: n => read(file(n)), file };
}
