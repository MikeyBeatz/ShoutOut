import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { CapacityBank, capacityViewerId, digestCapacity, validateCapacityManifest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';
import { capacityWorkManagementPort, capacityMetricTypes, capacityMetricRequest, capacityMetricSnapshot } from './cloud_capacity_supervision.mjs';
import { inspectCapacityReadiness } from './cloud_capacity_readiness.mjs';
import { decodeCapacityRestValue, inventoryCapacityBootstrapData } from './cloud_capacity_cleanup_data.mjs';
import { capacityRestValue } from './cloud_capacity_installation.mjs';
import { teardownCapacityProject } from './cloud_capacity_teardown.mjs';
import { readCapacityCheckpoint as read, writeCapacityCheckpoint as write, runnerDigest as hash } from './cloud_capacity_runner.mjs';

export const preflightRecoveryApproval = 'call_d5f17b5d7e9d48d29ca0eff1152f4489';
const p = 'shoutout-capacity-20261201', source = '93388a1fe17bda4f27ab82c768bc3d8a34b5e007';
const db = `projects/${p}/databases/(default)`, controlPath = '/v1/' + db + '/documents/capacityControl/current';
const valueOf = doc => Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, v]) => [k, decodeCapacityRestValue(v)]));

export function validateCapacityPreflightSnapshot(manifest, snapshot) {
  validateCapacityManifest(manifest);
  const { bank, stage, supervision, escrow, ownership, management, transport, teardown, diagnostic } = snapshot;
  const rejected = management.requests.find(row => row.id === 'metrics/0'), observed = diagnostic.observations[0];
  check(!manifest.mock && manifest.source === source && manifest.projectId === p && manifest.projectNumber === '256947301604' &&
    manifest.sessions === 100 && bank.digest === manifest.digest && bank.status === 'stopped' && !bank.preflightRecovery &&
    bank.stopReason === 'metrics-poll-failed' && bank.totals.attempts === 1144 && bank.totals.measureAttempts === 0 &&
    bank.scheduleStartedAt === null && Object.keys(bank.scheduleSamples).length === 0 &&
    stage.digest === manifest.digest && stage.phase === 'cleanup-incomplete' && !stage.measuredStarted && !stage.complete &&
    stage.priorManagementRequests.length === 493 && supervision.digest === manifest.digest && supervision.stopped &&
    supervision.reason === 'metrics-poll-failed' && supervision.metrics.length === 0 && supervision.counter === 1 &&
    escrow.digest === manifest.digest && escrow.slots === 650 && escrow.next === 24 && !escrow.terminal &&
    escrow.results.length === 24 && escrow.results.every(row => row.state === 'done') &&
    ownership.digest === manifest.digest && Object.keys(ownership.actions).length === 0 &&
    management.requests.length === 517 && transport.digest === manifest.digest && Object.keys(transport.deletes).length === 0 &&
    !teardown.dataGoneProof && !teardown.complete &&
    rejected?.api === 'monitoring' && rejected.state === 'rejected' && rejected.status === 400 &&
    observed.status === 400 && observed.data?.error?.status === 'INVALID_ARGUMENT' &&
    /AND and OR cannot be mixed/.test(observed.data.error.message ?? '') && hash(observed.data) === rejected.responseHash,
    'capacity-preflight-original-failure-not-proven');
  return rejected;
}

export async function prepareCapacityPreflightRecovery(manifest, artifact, installation, profile, port, directory, dependencies = {}) {
  const file = name => resolve(directory, name + '.json'), recordFile = file('preflight-recovery');
  check(!existsSync(file('cohort')) && !existsSync(file('seed')) && !existsSync(file('workflow')) && !existsSync(resolve(directory, 'STOP')),
    'capacity-preflight-cohort-or-manual-stop-present');
  const record = existsSync(recordFile) ? read(recordFile) : { phase: 'prepared', snapshot: {
    bank: read(file('bank')), stage: read(file('stage')), supervision: read(file('supervision')), escrow: read(file('cleanup-escrow')),
    ownership: read(file('ownership')), management: read(file('management')), transport: read(file('teardown-transport')),
    teardown: read(file('teardown')), diagnostic: read(file('stopped-preflight-diagnostic')),
  } };
  const rejected = validateCapacityPreflightSnapshot(manifest, record.snapshot);
  check(['prepared', 'guard-failed', 'guarded'].includes(record.phase) && !record.activation,
    'capacity-preflight-recovery-already-consumed');
  record.snapshotDigest ??= hash(record.snapshot);
  check(record.snapshotDigest === hash(record.snapshot), 'capacity-preflight-snapshot-changed'); write(recordFile, record);
  const bank = new CapacityBank(manifest, file('bank'), { recoverDeadOwner: true }); let escrow;
  try {
    check(bank.state.status === 'stopped' && bank.state.stopReason === 'metrics-poll-failed' && !bank.state.preflightRecovery &&
      hash(bank.state.totals) === hash(record.snapshot.bank.totals), 'capacity-preflight-bank-already-used');
    escrow = prepareCapacityCleanupEscrow(manifest, bank, file('cleanup-escrow'), { recoverDeadOwner: true });
    const work = capacityWorkManagementPort(port), guardedPort = { ...work, request: async request => {
      check(request.method === undefined || request.method === 'GET' || request.method === 'POST' && /:(runQuery|listCollectionIds)$/.test(request.path),
        'capacity-preflight-read-only-admission');
      return escrow.request(hash({ manifest: manifest.digest, admission: request.id, at: work.summary().requests }), () => work.request(request));
    } };
    const observation = async (label, api, path) => guardedPort.request({ id: 'preflight-guard/' + work.summary().requests + '/' + label, api, path });
    const auth = await observation('auth', 'auth', `/v1/projects/${p}/accounts:batchGet?maxResults=100`);
    check(auth.status === 200 && !(auth.data.users ?? []).length && !auth.data.nextPageToken, 'capacity-preflight-auth-not-empty');
    const config = await observation('auth-config', 'auth', `/v2/projects/${p}/config`);
    check(config.status === 200 && config.data.client?.permissions?.disabledUserSignup === true &&
      config.data.client.permissions.disabledUserDeletion === true, 'capacity-preflight-auth-not-closed');
    // Strict bootstrap whitelist prevents adopting even a canonical-looking
    // fixture left by an unrecorded import. Both hierarchy and index audit run.
    const bootstrap = await (dependencies.bootstrap ?? inventoryCapacityBootstrapData)(manifest, installation.private.database,
      (label, method, path, body) => guardedPort.request({ id: 'preflight-bootstrap/' + work.summary().requests + '/' + label,
        api: 'firestore', method, path, ...(body ? { body } : {}) }));
    const ownership = { ...record.snapshot.ownership, users: Array.from({ length: 100 }, (_, i) => capacityViewerId(manifest, i)), paths: [] };
    const ready = await (dependencies.readiness ?? inspectCapacityReadiness)(manifest, artifact, installation, profile, guardedPort,
      { ownership, expectedPublications: 0, controlMode: 'paused' });
    check(ready.ready && ready.manifestDigest === manifest.digest && ready.indexes?.composites === 23 && ready.indexes.fieldOverrides === 52 &&
      ready.data.writersPaused && bootstrap.unseededBootstrapOnly, 'capacity-preflight-complete-readiness-required');
    const metrics = [];
    for (const [i, type] of capacityMetricTypes.entries()) {
      const now = Date.now(), response = await observation('metric-' + i, 'monitoring', capacityMetricRequest(type, now - 300000, now));
      metrics.push(capacityMetricSnapshot(type, response, Date.now()));
    }
    check(!existsSync(resolve(directory, 'STOP')), 'capacity-preflight-manual-stop');
    const evidence = { ready, bootstrap, metrics, authEmpty: true, checkedAt: Date.now() };
    const proof = digestCapacity({ kind: 'capacity-precohort-recovery', approval: preflightRecoveryApproval, manifestDigest: manifest.digest,
      bankStateDigest: hash(bank.state), snapshotDigest: record.snapshotDigest, priorSupervisionDigest: hash(record.snapshot.supervision),
      guardEvidenceDigest: hash(evidence), indexEvidenceDigest: ready.evidenceDigest, profileDigest: profile.digest,
      guardCheckedAt: evidence.checkedAt,
      rejectedMetric: { requestId: 'metrics/0', status: rejected.status, responseHash: rejected.responseHash } });
    record.phase = 'guarded'; record.guard = evidence; record.proof = proof; write(recordFile, record);
    return { proof, readiness: ready };
  } catch (error) { record.phase = 'guard-failed'; write(recordFile, record); throw error; }
  finally { escrow?.close(); bank.close(); }
}

export async function activateCapacityPreflightControl(manifest, proof, port, file) {
  const record = read(file); check(record.proof?.digest === proof.digest && record.snapshotDigest === proof.snapshotDigest,
    'capacity-preflight-activation-proof-changed');
  const request = async (label, method, path, body) => {
    const response = await port.request({ id: 'preflight-activate/' + port.summary().requests + '/' + label,
      api: 'firestore', method, path, ...(body ? { body } : {}) });
    check(response.status === 200, 'capacity-preflight-activation-rejected'); return response.data;
  };
  const before = await request('before', 'GET', controlPath), data = valueOf(before);
  check(data.source === manifest.source && data.mode === 'paused' && Number.isSafeInteger(data.revision) && !record.activation,
    'capacity-preflight-control-not-paused');
  record.activation = { intent: true, priorUpdateTime: before.updateTime, revision: data.revision + 1 }; write(file, record);
  await request('commit', 'POST', '/v1/' + db + '/documents:commit', { writes: [{
    update: { name: db + '/documents/capacityControl/current', fields: { mode: capacityRestValue('active'), revision: capacityRestValue(data.revision + 1) } },
    updateMask: { fieldPaths: ['mode', 'revision'] }, currentDocument: { updateTime: before.updateTime },
  }] });
  const after = await request('after', 'GET', controlPath), active = valueOf(after);
  check(active.source === manifest.source && active.mode === 'active' && active.revision === record.activation.revision,
    'capacity-preflight-control-activation-unconfirmed');
  record.phase = 'running'; record.activation.confirmedUpdateTime = after.updateTime; write(file, record);
}

export async function cleanupCapacityStoppedPreflight(manifest, installation, port, directory, { imported = false } = {}) {
  const file = name => resolve(directory, name + '.json'), bank = new CapacityBank(manifest, file('bank'), { recoverDeadOwner: true }); let escrow;
  try {
    check(manifest.source === source && (imported ? bank.state.preflightRecovery :
      !existsSync(file('cohort')) && !existsSync(file('seed')) && !existsSync(file('workflow'))),
      'capacity-preflight-cleanup-not-unseeded');
    bank.stop('operator-cleanup'); escrow = prepareCapacityCleanupEscrow(manifest, bank, file('cleanup-escrow'), { recoverDeadOwner: true });
    const deployment = read(file('deployment')), settings = read(file('operator-settings')), registry = read(file('ownership'));
    check(imported || Object.keys(registry.actions).length === 0, 'capacity-preflight-cleanup-owned-content-present');
    const recovery = imported ? read(file('preflight-recovery')).proof : null;
    if (recovery) check(bank.state.preflightRecovery.proofDigest === recovery.digest, 'capacity-preflight-cleanup-recovery-mismatch');
    const result = await teardownCapacityProject(manifest, { directory, installation, port, escrow,
      ownership: { ...registry, users: imported ? Array.from({ length: 100 }, (_, i) => capacityViewerId(manifest, i)) : [],
        paths: Object.values(registry.actions).map(row => row.path) },
      cohort: existsSync(file('cohort')) ? read(file('cohort')) : null, preflightRecovery: recovery,
      billingAccountName: settings.billingAccountName, sourceMd5: deployment.zipMd5 });
    escrow.finish(); return result;
  } finally { escrow?.close(); bank.close(); }
}
