import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { capacityReleasePhase, capacityProjectId as p } from '../functions/capacity_profile.js';
import { directoryWindows } from '../functions/feed_block_index_store.js';
import { capacityWorkPolicy } from '../functions/capacity_work_guard.js';
import { capacityFixturePoint } from './cloud_capacity_workflow.mjs';
import { capacityViewerId, validateCapacityManifest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { capacityProjectNumber as n, createCapacityLiveAuthorization } from './cloud_capacity_live.mjs';
import { verifyCapacityServerArtifact } from './cloud_capacity_deployment.mjs';
import { capacityOperatorAccessToken } from './cloud_capacity_management.mjs';
import { capacityWorkManagementPort, finishCapacityMeasurements } from './cloud_capacity_supervision.mjs';
import { installCapacityCohort } from './cloud_capacity_cohort.mjs';
import { createCapacityWriteRegistry } from './cloud_capacity_registry.mjs';
import { inspectCapacityReadiness, explainCapacityQuery } from './cloud_capacity_readiness.mjs';
import { validateCapacityIndexSupplement } from './cloud_capacity_indexes.mjs';
import { activateCapacityPreflightControl } from './cloud_capacity_preflight_recovery.mjs';
import { capacityPriceProof, inspectCapacityArtifactStorage, verifyCapacityStorageAllowance } from './cloud_capacity_pricing.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';
import { teardownCapacityProject } from './cloud_capacity_teardown.mjs';
import { evaluateCapacityStage } from './cloud_capacity_evaluation.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

export function capacityExplainQueries(manifest) {
  const root = `projects/${p}/databases/(default)/documents`, result = [], select = { fields: [{ fieldPath: '__name__' }] };
  for (const generation of ['feed-v1', 'feed-v2', 'feed-v3']) {
    for (const [i, point] of [capacityFixturePoint, { ...capacityFixturePoint, latitude: capacityFixturePoint.latitude + .004 }].entries()) {
      for (const [j, w] of directoryWindows(point, 50).entries()) result.push({ label: `${generation}-directory-${i}-${j}`,
        parent: root + '/feedIndexGenerations/' + generation, query: { from: [{ collectionId: 'cells' }], select, limit: 202,
          where: { compositeFilter: { op: 'AND', filters: [['latCell', 'GREATER_THAN_OR_EQUAL', w.latStart], ['latCell', 'LESS_THAN_OR_EQUAL', w.latEnd],
            ['lonCell', 'GREATER_THAN_OR_EQUAL', w.lonStart], ['lonCell', 'LESS_THAN_OR_EQUAL', w.lonEnd]].map(([fieldPath, op, value]) =>
            ({ fieldFilter: { field: { fieldPath }, op, value: { integerValue: String(value) } } })) } },
          orderBy: ['latCell', 'lonCell'].map(fieldPath => ({ field: { fieldPath }, direction: 'ASCENDING' })) } });
    }
  }
  result.push({ label: 'presentation', parent: root + '/feedIndexGenerations/feed-v3', query: { select, from: [{ collectionId: 'publicStates' }], limit: 50,
    where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } },
    orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }] } });
  for (const index of [0, 99]) for (const incremental of [false, true]) result.push({ label: `read-${index}-${incremental}`,
    parent: root + '/users/' + capacityViewerId(manifest, index), query: { select, from: [{ collectionId: 'readBuckets' }], limit: 32,
      ...(incremental ? { where: { fieldFilter: { field: { fieldPath: 'revision' }, op: 'GREATER_THAN', value: { integerValue: '0' } } } } : {}),
      orderBy: [...(incremental ? [{ field: { fieldPath: 'revision' }, direction: 'ASCENDING' }] : []), { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }] } });
  return result;
}

export async function runCapacityProject(root, proof, binding, plan, directory, rawPort, catalogs, dependencies = {}) {
  check(capacityReleasePhase === 'active' || dependencies.runStage, 'capacity-run-release-off');
  const file = name => resolve(directory, name + '.json');
  const manifest = validateCapacityManifest(readCapacityCheckpoint(file('manifest')), proof.commit), installed = readCapacityCheckpoint(file('installation'));
  const artifact = readCapacityCheckpoint(file('artifact')), deployment = readCapacityCheckpoint(file('deployment')), builds = readCapacityCheckpoint(file('build-cost'));
  const settings = readCapacityCheckpoint(file('operator-settings'));
  check(manifest.source === binding.source && plan.digest === installed.planDigest && installed.source === manifest.source &&
    installed.phase === 'installed-not-deployed' && deployment.digest === artifact.digest && deployment.phase === 'deployed' &&
    deployment.ready.length === 8 && builds.source === manifest.source && builds.created.length === 8 && Object.keys(builds.builds).length === 8 &&
    Object.values(builds.builds).every(build => build.czkUpper >= 0) && Object.values(builds.builds).reduce((a, b) => a + b.czkUpper, 0) <= 50 &&
    settings.projectId === p && settings.projectNumber === n && settings.currencyCode === 'CZK' &&
    /^billingAccounts\/[A-F0-9-]+$/.test(settings.billingAccountName ?? ''), 'capacity-run-installed-source-and-budget-required');
  (dependencies.verifyArtifact ?? verifyCapacityServerArtifact)(root, artifact, proof);
  const recovery = dependencies.preflightRecovery ?? null;
  if (existsSync(file('bank'))) {
    const bank = readCapacityCheckpoint(file('bank'));
    check(!bank.preflightRecovery, 'capacity-run-recovered-bank-already-consumed');
    check(bank.status !== 'stopped' || recovery, 'capacity-run-stopped-recovery-required');
  }
  let readinessPlan = plan;
  if (plan.indexes) {
    const proposal = readCapacityCheckpoint(file('index-supplement-proposal')), supplement = readCapacityCheckpoint(file('index-supplement'));
    check(supplement.digest === proposal.digest && supplement.phase === 'applied-awaiting-readiness' &&
      supplement.basePlanDigest === plan.digest && supplement.actions.length === 32 && supplement.actions.every(action => action.complete),
      'capacity-run-index-supplement-required');
    readinessPlan = validateCapacityIndexSupplement(proposal, plan, proposal.digest);
    check(supplement.profileDigest === readinessPlan.digest, 'capacity-run-index-profile-changed');
  }
  if (recovery) check(recovery.profileDigest === readinessPlan.digest &&
    dependencies.recoveryReadiness?.evidenceDigest === recovery.indexEvidenceDigest &&
    dependencies.recoveryReadiness.indexes?.composites === 23 && dependencies.recoveryReadiness.indexes.fieldOverrides === 52,
    'capacity-run-recovery-index-proof-required');
  const prices = capacityPriceProof(catalogs), work = capacityWorkManagementPort(rawPort);
  const registry = createCapacityWriteRegistry(manifest, file('ownership'));
  const authorization = createCapacityLiveAuthorization(manifest, { pricingDigest: prices.digest,
    inventoryDigest: hash({ source: manifest.source, deployment: { digest: deployment.digest, ready: deployment.ready, phase: deployment.phase } }),
    boundsEvidenceDigest: hash({ source: manifest.source, bounds: manifest.bounds, policy: Object.fromEntries(artifact.endpoints.map(e => [e, capacityWorkPolicy(e)])) }) });
  writeCapacityCheckpoint(file('authorization'), authorization); writeCapacityCheckpoint(file('pricing'), prices);
  // Obtain the operator's token before the scoped Firebase SDK fetch hook is
  // installed. The controlled stage lasts<=30minutes; never export the token.
  const token = await (dependencies.accessToken ?? capacityOperatorAccessToken)();
  const initialHistory = rawPort.history();
  if (deployment.uploadStarted) initialHistory.push({ id: 'deployment/signed-source-put', fingerprint: hash({ zip: deployment.zipSha256, source: deployment.pinnedSource }),
    state: 'uncertain', responseHash: null }); // Exact generation/MD5 separately proves the uploaded bytes, not the original HTTP response.
  const ready = dependencies.readiness ?? inspectCapacityReadiness, explain = dependencies.explain ?? explainCapacityQuery;
  const report = await (dependencies.runStage ?? runCapacityCloudStage)(manifest, authorization, { directory,
    config: { ...installed.private.config, debugToken: installed.private.debugToken }, port: work, operatorAccessToken: async () => token,
    priorManagementRequests: initialHistory,
    preflightRecovery: recovery,
    prepareCohort: async ({ port }) => {
      if (recovery) await activateCapacityPreflightControl(manifest, recovery, port, file('preflight-recovery'));
      const billing = await port.request({ id: 'run-billing/' + port.summary().requests, api: 'billing', path: `/v1/projects/${p}/billingInfo` });
      check(billing.status === 200 && billing.data.billingEnabled === true && billing.data.billingAccountName === settings.billingAccountName,
        'capacity-run-billing-link-changed');
      let initial = await ready(manifest, artifact, installed, readinessPlan, port,
        { ownership: registry.snapshot(), expectedPublications: 0, ...(recovery ? { includeIndexes: false } : {}) });
      if (recovery) initial = { ...initial, indexes: dependencies.recoveryReadiness.indexes,
        preActivationIndexEvidenceDigest: recovery.indexEvidenceDigest,
        evidenceDigest: hash({ active: initial.evidenceDigest, pausedIndexAudit: recovery.indexEvidenceDigest }) };
      check(initial.ready === true, 'capacity-run-initial-readiness-required'); writeCapacityCheckpoint(file('initial-readiness'), initial);
      const authConfig = await port.request({ id: 'run-auth-config/' + port.summary().requests, api: 'auth', path: `/v2/projects/${p}/config` });
      check(authConfig.status === 200 && authConfig.data.client?.permissions?.disabledUserSignup === true &&
        authConfig.data.client.permissions.disabledUserDeletion === true, 'capacity-run-synthetic-cohort-not-closed');
      const storage = verifyCapacityStorageAllowance(manifest, prices, await (dependencies.artifactStorage ?? inspectCapacityArtifactStorage)(port));
      writeCapacityCheckpoint(file('storage'), storage);
      await (dependencies.installCohort ?? installCapacityCohort)(manifest, binding, port, file('cohort'));
    },
    verifySeededReadiness: async ({ port, registry: ownership }) => {
      // The index audit ran immediately before this cohort. Do not fetch the
      // same52 field definitions twice; still recheck project/database/source,
      // ownership and actual populated queries, and identify the earlier proof.
      const initial = readCapacityCheckpoint(file('initial-readiness'));
      check(initial.ready === true && initial.manifestDigest === manifest.digest, 'capacity-run-initial-index-proof-required');
      const observed = await ready(manifest, artifact, installed, readinessPlan, port, { ownership, expectedPublications: 200, includeIndexes: false });
      const queries = [];
      for (const q of capacityExplainQueries(manifest)) queries.push({ label: q.label,
        ...await explain(port, q.parent, q.query, 'run-explain/' + port.summary().requests) });
      const result = { ...observed, preCohortIndexEvidenceDigest: initial.evidenceDigest, queryExplain: queries,
        evidenceDigest: hash({ source: manifest.source, observed: observed.evidenceDigest, preCohort: initial.evidenceDigest, queries }) };
      writeCapacityCheckpoint(file('seeded-readiness'), result); return result;
    },
    finishMeasurements: dependencies.finishMeasurements ?? finishCapacityMeasurements,
    cleanup: async ({ escrow, ownership }) => (dependencies.teardown ?? teardownCapacityProject)(manifest, { directory, installation: installed,
      ownership, port: rawPort, escrow, billingAccountName: settings.billingAccountName, sourceMd5: deployment.zipMd5,
      preflightRecovery: recovery,
      cohort: existsSync(file('cohort')) ? readCapacityCheckpoint(file('cohort')) : null }),
  });
  const evaluation = (dependencies.evaluate ?? evaluateCapacityStage)(report, readCapacityCheckpoint(file('supervision')));
  writeCapacityCheckpoint(file('evaluation'), evaluation);
  return { action: 'run', source: manifest.source, manifestDigest: manifest.digest, complete: report.complete,
    cleanupComplete: report.cleanupComplete, evaluation, higherStageAuthorized: false };
}
