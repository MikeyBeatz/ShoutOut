// Approved one-run installation, with no workload retry/resume or target alias.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { capacityK6LiveServerEnvelope } from '../functions/capacity_run_admission.js';
import { capacityManagementBinding } from './cloud_capacity_management.mjs';
import { planCapacityCloudInstallation, executeCapacityCloudInstallation, capacityRestCreate,
  capacityRestValue } from './cloud_capacity_installation.mjs';
import { capacityCurrentIndexProfile } from './cloud_capacity_indexes.mjs';
import { verifyCapacityIndexes } from './cloud_capacity_readiness.mjs';
import { prepareCapacityServerArtifact } from './cloud_capacity_deployment.mjs';
import { deployCapacityFunctions } from './cloud_capacity_deploy_run.mjs';
import { capacityBuildPriceProof, createCapacityBuildBudget } from './cloud_capacity_build_cost.mjs';
import { createCapacityK6LiveAuthorization, validateCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { validateCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { createCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { capacityCleanupMetadataFieldsFor } from './cloud_capacity_cleanup_data.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';
import { digestCapacity } from './cloud_capacity_core.mjs';

const p = 'shoutout-capacity-20261201', n = '256947301604', db = `projects/${p}/databases/(default)`;
const check = (ok, code) => { if (!ok) throw Error(code); };
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const key = row => hash({ collectionGroup: row.collectionGroup, queryScope: row.queryScope,
  fields: row.fields.filter(field => field.fieldPath !== '__name__') });
const fieldKey = row => row.collectionGroup + '/' + row.fieldPath;

/** Read-only installation audit spends the already funded preparation pool
 * first, then remaining bootstrap slots. The actual management owner alone
 * allocates/claims/settles each socket; this projection adds no reservation. */
export function createCapacityK6LiveInspectionPort(cap, prepaid, management) {
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
  validateCapacityK6LiveManagement(management, cap, prepaid);
  const fields = new Set(['__name__', ...capacityCleanupMetadataFieldsFor(createCapacityK6LiveScope(cap, prepaid))]),
    documents = db + '/documents';
  const exact = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join() === [...names].sort().join();
  const getPaths = new Map([
    ['project', new Set(['/v3/projects/' + n])],
    ['firestore', new Set(['/v1/projects/' + p + '/databases', '/v1/' + db])],
    ['functions', new Set([`/v2/projects/${p}/locations/-/functions?pageSize=50`])],
  ]);
  function readOnly(request) {
    check(request && Object.keys(request).every(key => ['id', 'api', 'method', 'path', 'body'].includes(key)),
      'capacity-live100-inspection-request-shape');
    const method = request.method ?? 'GET';
    if (method === 'GET') {
      check(request.body === undefined && getPaths.get(request.api)?.has(request.path), 'capacity-live100-inspection-known-get'); return;
    }
    check(method === 'POST' && request.api === 'firestore', 'capacity-live100-inspection-read-only');
    if (request.path === '/v1/' + documents + ':listCollectionIds') {
      check(exact(request.body, ['pageSize']) && Number.isSafeInteger(request.body.pageSize) && request.body.pageSize >= 1 &&
        request.body.pageSize <= 50, 'capacity-live100-inspection-collection-page'); return;
    }
    const q = request.body?.structuredQuery;
    check(request.path === '/v1/' + documents + ':runQuery' && exact(request.body, ['structuredQuery']) &&
      (exact(q, ['select', 'from', 'orderBy', 'limit']) || exact(q, ['select', 'from', 'orderBy', 'limit', 'startAt'])) &&
      Number.isSafeInteger(q.limit) && q.limit >= 1 && q.limit <= 50 && exact(q.select, ['fields']) &&
      Array.isArray(q.select.fields) && q.select.fields.length > 0 && q.select.fields.length <= fields.size &&
      q.select.fields.every(field => exact(field, ['fieldPath']) && fields.has(field.fieldPath)) &&
      Array.isArray(q.from) && q.from.length === 1 && exact(q.from[0], ['allDescendants']) && q.from[0].allDescendants === true &&
      Array.isArray(q.orderBy) && q.orderBy.length === 1 && exact(q.orderBy[0], ['field', 'direction']) &&
      exact(q.orderBy[0].field, ['fieldPath']) && q.orderBy[0].field.fieldPath === '__name__' && q.orderBy[0].direction === 'ASCENDING',
    'capacity-live100-inspection-bounded-metadata-query');
    if (q.startAt !== undefined) check(exact(q.startAt, ['values', 'before']) && q.startAt.before === false &&
      Array.isArray(q.startAt.values) && q.startAt.values.length === 1 && exact(q.startAt.values[0], ['referenceValue']) &&
      typeof q.startAt.values[0].referenceValue === 'string' && q.startAt.values[0].referenceValue.startsWith(documents + '/') &&
      !q.startAt.values[0].referenceValue.split('/').includes('..'), 'capacity-live100-inspection-cursor');
  }
  let busy = false;
  return Object.freeze({
    async request(request) {
      check(!busy, 'capacity-live100-inspection-serial');
      const inspected = structuredClone(request); readOnly(inspected);
      validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
      validateCapacityK6LiveManagement(management, cap, prepaid);
      const issued = prepaid.summary().phaseCounts.preparation.issued;
      check(Number.isSafeInteger(issued) && issued >= 0 && issued <= 40, 'capacity-live100-inspection-original-pool');
      busy = true;
      try { management.setPhase(issued < 40 ? 'preparation' : 'bootstrap', cap); return await management.request(inspected); }
      finally { busy = false; }
    },
    summary: () => management.summary(), resources: () => management.resources(),
  });
}

export function capacityK6LiveTimeGate(prepaid, requiredMs, now = Date.now()) {
  const summary = prepaid.summary();
  check(Number.isSafeInteger(requiredMs) && requiredMs >= 0 && Number.isSafeInteger(now) &&
    Number.isSafeInteger(summary.fundedAt) && summary.deadlineAt === summary.fundedAt + 1800000 &&
    now >= summary.fundedAt && !summary.cleanupOnly && !summary.closed && summary.status === 'claimed' &&
    summary.deadlineAt - now > requiredMs, 'capacity-live100-insufficient-original-window');
  return { checkedAt: now, fundedAt: summary.fundedAt, deadlineAt: summary.deadlineAt,
    requiredMs, remainingMs: summary.deadlineAt - now };
}

export function capacityK6LiveIndexProposal(base, database, before) {
  const profile = capacityCurrentIndexProfile(base);
  check(database?.name === db && database.databaseEdition === 'STANDARD' && database.locationId === 'europe-west3' &&
    typeof database.uid === 'string' && Number.isFinite(Date.parse(database.createTime)), 'capacity-live100-index-database');
  const extras = profile.indexes.fieldOverrides.filter(row => !base.indexes.fieldOverrides.some(old => fieldKey(old) === fieldKey(row)));
  check(Array.isArray(before) && before.length === extras.length && new Set(before.map(row => row.name)).size === extras.length,
    'capacity-live100-index-before');
  const creates = profile.indexes.indexes.filter(row => !base.indexes.indexes.some(old => key(old) === key(row)))
    .map(({ collectionGroup, ...body }) => ({ method: 'POST', resource: `${db}/collectionGroups/${collectionGroup}/indexes`, body }));
  const patches = extras.map(({ collectionGroup, fieldPath, indexes }) => {
    const name = `${db}/collectionGroups/${collectionGroup}/fields/${fieldPath}`, old = before.find(row => row.name === name);
    check(old && old.indexConfig?.usesAncestorConfig === true && !old.indexConfig.reverting &&
      (!old.ttlConfig || old.ttlConfig.state === 'DISABLED') &&
      (old.indexConfig.indexes ?? []).every(row => row.state === 'READY'), 'capacity-live100-index-inherited-before');
    return { method: 'PATCH', resource: name, updateMask: 'indexConfig', before: old,
      body: { name, indexConfig: { indexes: indexes.map(index => ({ queryScope: index.queryScope,
        fields: [{ fieldPath, ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) }] })) } } };
  });
  return digestCapacity({ kind: 'proposed-capacity-current-index-supplement', projectId: p, projectNumber: n,
    payloadSource: base.source, basePlanDigest: base.digest, originalDatabase: database,
    ttlChanges: false, newCompositeCount: 23, newFieldOverrideCount: 52, creates, patches });
}

export function capacityK6LiveAdmissionWrites(cap, prepaid, control) {
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
  const envelope = capacityK6LiveServerEnvelope({ source: cap.source, appId: cap.appId, runId: cap.runId,
    manifestDigest: cap.definitionDigest, uidPrefix: cap.uidPrefix, uids: cap.uids, openedAt: prepaid.summary().fundedAt });
  check(envelope.run.digest === cap.serverEnvelopeDigest && control?.name === `${db}/documents/capacityControl/current` &&
    control.fields?.source?.stringValue === cap.source && control.fields?.mode?.stringValue === 'active' &&
    control.fields?.protocol === undefined && /^[1-9][0-9]*$/.test(control.fields?.revision?.integerValue ?? '') &&
    Number.isSafeInteger(Number(control.fields?.revision?.integerValue)) && Number(control.fields.revision.integerValue) < Number.MAX_SAFE_INTEGER &&
    typeof control.updateTime === 'string' && control.updateTime.length > 0,
  'capacity-live100-admission-control');
  return { envelope, writes: [capacityRestCreate(`capacityRuns/${cap.runId}`, envelope.run), {
    update: { name: control.name, fields: capacityRestValue({ ...envelope.control,
      revision: Number(control.fields.revision.integerValue) + 1 }).mapValue.fields },
    currentDocument: { updateTime: control.updateTime },
  }] };
}

/** Restore/install is never retried after an unknown mutation. Every intent is
 * additionally journalled by the funded management port before physical I/O. */
export async function setupCapacityK6Live(root, bootstrap, prepaid, proof, management, {
  directory, billingAccountName, operatorEmail, buildCatalog, onPhase = () => {}, onServicesReady = async () => {},
} = {}) {
  validateCapacityK6LiveAuthorization(bootstrap, prepaid, { stage: 'bootstrap' });
  validateCapacityK6LiveManagement(management, bootstrap, prepaid);
  check(/^billingAccounts\/[A-F0-9-]+$/.test(billingAccountName ?? '') && typeof operatorEmail === 'string',
    'capacity-live100-original-settings');
  const file = name => resolve(directory, name + '.json'), binding = capacityManagementBinding(proof),
    base = planCapacityCloudInstallation(binding), profile = capacityCurrentIndexProfile(base);
  check(!existsSync(file('setup-started')), 'capacity-live100-setup-not-resumable');
  write(file('setup-started'), { source: bootstrap.source, definitionDigest: bootstrap.definitionDigest, startedAt: Date.now() });
  let sequence = 0;
  const request = async (label, api, method, path, body) => {
    const reply = await management.request({ id: 'live-setup/' + sequence++ + '/' + label, api, method, path,
      ...(body === undefined ? {} : { body }) });
    check(reply.status >= 200 && reply.status < 300, 'capacity-live100-setup-http-' + reply.status); return reply.data;
  };
  management.setPhase('bootstrap');
  let project = await request('project', 'project', 'GET', '/v3/projects/' + n);
  check(project.projectId === p && project.name === 'projects/' + n && ['ACTIVE', 'DELETE_REQUESTED'].includes(project.state),
    'capacity-live100-original-project');
  if (project.state === 'DELETE_REQUESTED') {
    onPhase('restoring-original-project');
    const operation = await request('restore', 'project', 'POST', `/v3/projects/${n}:undelete`, {});
    if (operation.name && !operation.done) {
      let value = operation;
      for (let i = 0; i < 10 && !value.done; i++) { await wait(15000);
        value = await request('restore-poll', 'project', 'GET', '/v3/' + operation.name); }
      check(value.done && !value.error, 'capacity-live100-restore-not-ready');
    }
    project = await request('restored-project', 'project', 'GET', '/v3/projects/' + n);
    check(project.projectId === p && project.state === 'ACTIVE', 'capacity-live100-restore-not-active');
  }
  const billingPath = `/v1/projects/${p}/billingInfo`, billing = await request('billing', 'billing', 'GET', billingPath);
  check(!billing.billingAccountName || billing.billingAccountName === billingAccountName, 'capacity-live100-billing-changed');
  if (!billing.billingEnabled) await request('billing-attach', 'billing', 'PUT', billingPath, { billingAccountName });
  const attached = await request('billing-confirm', 'billing', 'GET', billingPath);
  check(attached.billingEnabled && attached.billingAccountName === billingAccountName, 'capacity-live100-billing-not-ready');
  write(file('plan'), base); write(file('profile'), profile);
  onPhase('installing-original-profile');
  let artifact, budget, deploymentTask, deploymentFailure;
  const startDeployment = () => {
    check(!deploymentTask, 'capacity-live100-deploy-once');
    const appId = read(file('installation')).private.appId;
    artifact = prepareCapacityServerArtifact(root, proof, { appId, uidPrefix: bootstrap.uidPrefix }); write(file('artifact'), artifact);
    budget = createCapacityBuildBudget(bootstrap.source, capacityBuildPriceProof(buildCatalog), file('build-cost'));
    onPhase('deploying-eight-functions');
    // Exactly the same eight serial builds, overlapped only with index wait.
    // No phase/capability handover occurs until this entire promise drains.
    deploymentTask = deployCapacityFunctions(root, artifact, proof, management, file('deployment'), {
      upload: (...args) => management.upload(...args), beforeCreate: name => budget.beforeCreate(name),
      onFunction: async fn => {
        const build = fn.buildConfig?.build;
        check(management.resources().builds.includes(build), 'capacity-live100-owned-build');
        const value = await request('build-cost', 'builds', 'GET', '/v1/' + build);
        budget.observe(fn.name.split('/').at(-1), value, management.resources().builds);
      },
    }).catch(error => { deploymentFailure = error;
      try { prepaid.stop('capacity-live100-bootstrap-deploy-failed'); } catch { /* no refund */ } });
  };
  try { await executeCapacityCloudInstallation(base, binding, management, { operatorEmail, indexProfile: profile,
    ...(bootstrap.legacyResources ? { legacyResources: bootstrap.legacyResources } : {}),
    load: () => existsSync(file('installation')) ? read(file('installation')) : null,
    save: value => write(file('installation'), value), onPhase,
    afterPhase: async name => { if (name === 'services') await onServicesReady();
      if (name === 'debug-token') startDeployment(); },
    // Same 80-poll ceiling; coarser reads cover slow empty-database indexes.
    wait: ms => wait(Math.max(ms, 15000)) });
  } finally { if (deploymentTask) await deploymentTask; }
  if (deploymentFailure) throw deploymentFailure;
  check(deploymentTask && budget.summary().measuredStageAllowed, 'capacity-live100-build-budget');
  const installation = read(file('installation')), appId = installation.private.appId;
  const envelope = capacityK6LiveServerEnvelope({ source: bootstrap.source, appId, runId: bootstrap.runId,
    manifestDigest: bootstrap.definitionDigest, uidPrefix: bootstrap.uidPrefix, uids: bootstrap.uids,
    openedAt: prepaid.summary().fundedAt });
  const cap = createCapacityK6LiveAuthorization(prepaid.definition, prepaid, bootstrap.claimProof,
    { appId, serverEnvelopeDigest: envelope.run.digest });
  management.setPhase('bootstrap', cap);
  write(file('server-envelope'), envelope);
  const control = await request('old-control', 'firestore', 'GET', `/v1/${db}/documents/capacityControl/current`);
  const admission = capacityK6LiveAdmissionWrites(cap, prepaid, control);
  await request('admission', 'firestore', 'POST', `/v1/${db}/documents:commit`, { writes: admission.writes });
  const saved = await request('admission-readback', 'firestore', 'GET', `/v1/${db}/documents/capacityRuns/${cap.runId}`);
  check(hash(saved.fields) === hash(capacityRestValue(envelope.run).mapValue.fields), 'capacity-live100-admission-readback');
  const composite = await request('all-indexes', 'firestore', 'GET', `/v1/${db}/collectionGroups/-/indexes`),
    fieldEvidence = installation.private.indexFieldEvidence;
  check(fieldEvidence?.profileDigest === profile.digest && fieldEvidence.fieldsDigest === hash(fieldEvidence.fields) &&
    Number.isSafeInteger(fieldEvidence.checkedAt) && fieldEvidence.checkedAt >= installation.preparedAt &&
    Date.now() >= fieldEvidence.checkedAt && Date.now() - fieldEvidence.checkedAt < 15 * 60000,
    'capacity-live100-protected-index-evidence');
  const fields = fieldEvidence.fields;
  const indexProof = verifyCapacityIndexes(profile, composite, fields); write(file('index-readiness'), { ...indexProof, checkedAt: Date.now(), profileDigest: profile.digest });
  return { cap, scope: createCapacityK6LiveScope(cap, prepaid), installation, base, profile, artifact,
    buildCost: budget.summary(), indexProof };
}
