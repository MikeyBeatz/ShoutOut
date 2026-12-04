// First approved live100 pass. Fresh execution or cleanup-only; never resume load.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { capacityManagementBinding, capacityOperatorEmail, capacityOperatorAccessToken } from './cloud_capacity_management.mjs';
import { capacityHttpsJson, liveCapacityBounds } from './cloud_capacity_live.mjs';
import { createCapacityK6Profile, validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { capacityK6LocalPost, evaluateCapacityK6Local, capacityK6Binary } from './cloud_capacity_k6_local.mjs';
import { capacityPriceProof, inspectCapacityArtifactStorage, verifyCapacityStorageAllowance } from './cloud_capacity_pricing.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityK6LiveDefinition, initializeCapacityK6LivePrepaid, openCapacityK6LivePrepaid,
  createCapacityK6LiveBootstrapAuthorization, createCapacityK6LiveCleanupAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { createCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { setupCapacityK6Live, capacityK6LiveTimeGate, createCapacityK6LiveInspectionPort } from './cloud_capacity_k6_live_setup.mjs';
import { createCapacityK6LiveScope } from './cloud_capacity_k6_live_scope.mjs';
import { createCapacityK6LiveSupervisor } from './cloud_capacity_k6_live_supervision.mjs';
import { createCapacityK6LiveUpstream } from './cloud_capacity_k6_live_transport.mjs';
import { withCapacityK6LiveIdentity } from './cloud_capacity_k6_live_identity.mjs';
import { createCapacityK6LiveBridge } from './cloud_capacity_k6_live_bridge.mjs';
import { runCapacityK6Engine } from './cloud_capacity_k6_live_engine.mjs';
import { runCapacityK6LiveTeardown } from './cloud_capacity_k6_live_teardown.mjs';
import { installCapacityCohort } from './cloud_capacity_cohort.mjs';
import { capacityRestValue } from './cloud_capacity_installation.mjs';
import { createCapacityWriteRegistry } from './cloud_capacity_registry.mjs';
import { inspectCapacityReadiness, explainCapacityQuery } from './cloud_capacity_readiness.mjs';
import { capacityExplainQueries } from './cloud_capacity_run.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint as write, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

const root = resolve(import.meta.dirname, '..'), p = 'shoutout-capacity-20261201', n = '256947301604';
const check = (ok, code) => { if (!ok) throw Error(code); };
const bytesHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const safe = error => /^[a-z0-9-]{1,140}$/.test(error?.message ?? '') ? error.message : 'capacity-live100-failed';
function ownedBuildPath(value, fresh = false) {
  check(typeof value === 'string' && !/^[a-z]+:\/\//i.test(value) && !/^[/\\]{2}/.test(value), 'capacity-live100-private-path');
  const path = resolve(root, value), build = realpathSync(resolve(root, 'build')), rel = relative(build, path);
  check(rel && !rel.startsWith('..') && !isAbsolute(rel) && (!fresh || !existsSync(path)), 'capacity-live100-private-path');
  let ancestor = path; while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const physical = relative(build, realpathSync(ancestor));
  check(!physical.startsWith('..') && !isAbsolute(physical), 'capacity-live100-private-junction'); return path;
}
// Only this already-approved original evidence directory is read outside the
// current worktree. It grants no writable directory or transport authority.
export function capacityK6LiveOriginalPath(value, { workspaceRoot } = {}) {
  check(typeof value === 'string' && !/^[a-z]+:\/\//i.test(value) && !/^[/\\]{2}/.test(value), 'capacity-live100-original-path');
  const common = workspaceRoot === undefined ? resolve(root, execFileSync('git', ['rev-parse', '--git-common-dir'],
    { cwd: root, encoding: 'utf8' }).trim()) : null;
  const workspace = realpathSync(workspaceRoot ?? dirname(common));
  const approved = resolve(workspace, 'build/reviews/cloud-capacity-preparation/build/capacity-live-93388a1');
  const path = resolve(root, value);
  check(path === approved && existsSync(path) && realpathSync(path) === approved, 'capacity-live100-original-path');
  return path;
}
export function capacityK6LivePrivateConfig(installation) {
  const config = installation?.private?.config;
  check(config && config.projectId === p && config.appId === installation.private.appId &&
    /^[A-Za-z0-9_-]{20,100}$/.test(config.apiKey ?? '') &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(installation.private.debugToken ?? ''),
  'capacity-live100-private-config');
  return { projectId: config.projectId, appId: config.appId, apiKey: config.apiKey, debugToken: installation.private.debugToken };
}
// Original public API catalog captures are plain JSON, not financial/state
// checkpoints. Keep their reader separate; never weaken sealed state reads.
export function loadCapacityK6LiveCatalogs(original) {
  const directory = resolve(original, 'catalogs'), pattern = /^capacity-skus-([A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4})-CZK\.json$/;
  const files = readdirSync(directory, { withFileTypes: true }).filter(entry => pattern.test(entry.name)).sort((a, b) => a.name.localeCompare(b.name));
  check(files.length > 0, 'capacity-live100-public-catalogs-missing');
  return Object.fromEntries(files.map(entry => {
    check(entry.isFile(), 'capacity-live100-public-catalog-file');
    const serviceId = pattern.exec(entry.name)[1], row = JSON.parse(readFileSync(resolve(directory, entry.name), 'utf8'));
    check(row && typeof row === 'object' && !Array.isArray(row) && !Object.hasOwn(row, 'checksum') &&
      row.service?.serviceId === serviceId && row.status === 200 && Number.isFinite(Date.parse(row.checkedAt)) &&
      row.data && typeof row.data === 'object' && !Array.isArray(row.data) && Array.isArray(row.data.skus),
    'capacity-live100-public-catalog-shape');
    return [serviceId, row];
  }));
}
export function capacityK6LiveBinaryPath(value, signal) {
  check(!signal?.aborted, 'capacity-live100-already-stopped');
  check(typeof value === 'string' && value && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^[/\\]{2}/.test(value) && !/[\r\n]/.test(value),
    'capacity-live100-k6-path');
  const path = resolve(value);
  check(existsSync(path) && bytesHash(path) === capacityK6Binary.sha256, 'capacity-live100-k6-pinned-binary'); return path;
}
// Funding/payload history remains immutable when a later, independently checked
// executor repairs cleanup. This grants no new work, deadline or reservation.
export function capacityK6LiveExecutionProof(definition, fundingProof, executorProof, { cleanupOnly = false, compatible = false } = {}) {
  capacityManagementBinding(fundingProof); capacityManagementBinding(executorProof);
  check(fundingProof.commit === definition.source && definition.evidence?.ci?.headSha === definition.source &&
    hash({ ...fundingProof.ci, mode: 'full', url: definition.evidence.ci.url }) === definition.evidence.ciEvidenceDigest,
  'capacity-live100-original-release-proof');
  const changed = executorProof.commit !== definition.source;
  check(!changed || cleanupOnly && compatible === true, 'capacity-live100-exact-approved-source');
  return { policyProof: fundingProof, execution: { source: executorProof.commit, fundingSource: definition.source,
    definitionDigest: definition.digest, cleanupOnly, changedCleanupExecutor: changed,
    ci: { headSha: executorProof.ci.headSha, status: executorProof.ci.status, conclusion: executorProof.ci.conclusion },
    fundingCIUrl: definition.evidence.ci.url, noNewWorkAuthorized: cleanupOnly } };
}
function compatibleCleanupExecutor(original, current) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', original, current], { cwd: root, windowsHide: true });
    const changed = execFileSync('git', ['diff', '--name-only', original, current], { cwd: root, encoding: 'utf8', windowsHide: true })
      .trim().split(/\r?\n/).filter(Boolean);
    // Narrow repair surface: finance/authority/scope, policy, SDK, app/server
    // payload and workflow cannot ride this cleanup compatibility exception.
    return changed.every(path => path.startsWith('docs/') ||
      /^tools\/cloud_capacity_k6_live_(?:run|management|teardown)(?:\.test)?\.mjs$/.test(path));
  } catch { return false; }
}
/** Close failures are evidence, never permission to bypass owned cleanup. */
export async function capacityK6LiveCloseComponents(components) {
  const failures = [];
  for (const component of ['supervisor', 'bridge', 'upstream', 'management']) {
    try { await components[component]?.close(); }
    catch (error) { failures.push({ component, reason: safe(error) }); }
  }
  return failures;
}
export function verifyCapacityK6LiveViewerProof(cap, responseChunks) {
  check(Array.isArray(cap?.uids) && cap.uids.length === 100 && new Set(cap.uids).size === 100 &&
    Array.isArray(cap.profile?.sessions) && cap.profile.sessions.length === 100 &&
    Array.isArray(responseChunks) && responseChunks.length === 2, 'capacity-live100-viewer-proof-shape');
  const rows = new Map(), prefix = `projects/${p}/databases/(default)/documents/capacityRuns/${cap.runId}/viewers/`;
  for (const response of responseChunks) {
    check(response?.status === 200 && Array.isArray(response.data) && response.data.length === 50, 'capacity-live100-viewer-proof-response');
    for (const item of response.data) {
      const doc = item.found;
      check(doc && !item.missing && typeof doc.name === 'string' && doc.name.startsWith(prefix) &&
        cap.uids.includes(doc.name.slice(prefix.length)) && !rows.has(doc.name), 'capacity-live100-viewer-proof-document');
      rows.set(doc.name, doc.fields);
    }
  }
  let measuredRequests = 0;
  const verified = cap.uids.map((uid, index) => {
    const count = cap.profile.sessions[index]?.slotCount;
    check(Number.isSafeInteger(count) && count === Math.ceil((720000 - (600 + 1200 * index)) / 15000),
      'capacity-live100-viewer-proof-slots');
    const name = prefix + uid, expected = { v: 1, uid, runDigest: cap.serverEnvelopeDigest, preflight: true,
      measuredSlots: Array.from({ length: count }, (_, slot) => slot), seedSlots: [0, 1] };
    const fields = rows.get(name);
    check(fields && hash(fields) === hash(capacityRestValue(expected).mapValue.fields), 'capacity-live100-viewer-proof-incomplete');
    measuredRequests += count; return { name, fields };
  });
  check(measuredRequests === 4448, 'capacity-live100-viewer-proof-total');
  return { verified: true, definitionDigest: cap.definitionDigest, serverEnvelopeDigest: cap.serverEnvelopeDigest,
    viewers: 100, preflightRequests: 100, seedCalls: 200, measuredRequests, proofDigest: hash(verified) };
}
export function parseCapacityK6LiveCommand(argv) {
  const [action, ...args] = argv, options = {};
  check(['plan', 'run', 'cleanup'].includes(action) && args.length % 2 === 0, 'capacity-live100-usage');
  for (let i = 0; i < args.length; i += 2) {
    check(['--project', '--project-number', '--directory', '--original', '--ci-run', '--k6', '--approved-digest'].includes(args[i]) &&
      !Object.hasOwn(options, args[i]) && typeof args[i + 1] === 'string', 'capacity-live100-option'); options[args[i]] = args[i + 1];
  }
  check(options['--project'] === p && options['--project-number'] === n && /^[1-9][0-9]*$/.test(options['--ci-run'] ?? ''),
    'capacity-live100-explicit-target-and-ci');
  check(action === 'plan' || /^[a-f0-9]{64}$/.test(options['--approved-digest'] ?? ''), 'capacity-live100-plan-digest');
  return { action, options, directory: ownedBuildPath(options['--directory'], action === 'plan'),
    original: capacityK6LiveOriginalPath(options['--original']) };
}

export async function planCapacityK6Live({ directory, original, ciRun }) {
  check(!existsSync(directory), 'capacity-live100-fresh-directory');
  const proof = inspectTransitionRelease({ '--ci-run': ciRun }); capacityManagementBinding(proof);
  const settings = read(resolve(original, 'operator-settings.json'));
  check(settings.projectId === p && settings.projectNumber === n && settings.currencyCode === 'CZK' &&
    /^billingAccounts\/[A-F0-9-]+$/.test(settings.billingAccountName ?? ''), 'capacity-live100-original-settings');
  const publicEvidence = JSON.parse(readFileSync(resolve(root, 'docs/benchmarks/CAPACITY_NEXT_RUN_READINESS_2026-12-03.json'), 'utf8'));
  const paths = { bank: 'bank.json', outcome: 'preflight-recovery-outcome.json', buildCost: 'build-cost.json', pricing: 'pricing.json' };
  const evidence = Object.fromEntries(Object.entries(paths).map(([key, name]) => {
    const path = resolve(original, name), sha256 = bytesHash(path);
    check(sha256 === publicEvidence.oldEvidenceHashes[name], 'capacity-live100-old-evidence-changed'); return [key, { path, sha256 }];
  }));
  check(!existsSync(evidence.bank.path + '.campaign-claim'), 'capacity-live100-original-allocation-already-consumed');
  const catalogs = loadCapacityK6LiveCatalogs(original);
  const prices = capacityPriceProof(catalogs), token = await capacityOperatorAccessToken();
  const response = await capacityHttpsJson(`https://cloudresourcemanager.googleapis.com/v3/projects/${n}`, {
    method: 'GET', headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) });
  check(response.status === 200 && response.data?.name === 'projects/' + n && response.data.projectId === p &&
    ['ACTIVE', 'DELETE_REQUESTED'].includes(response.data.state), 'capacity-live100-fresh-original-inventory');
  mkdirSync(directory, { recursive: true }); const file = name => resolve(directory, name + '.json');
  const inventory = { checkedAt: Date.now(), response, metadataReads: 1, mutations: 0 }; write(file('inventory'), inventory);
  const runId = 'capacity-live100-' + Date.now(), profile = createCapacityK6Profile({ source: proof.commit, runId, fastFixture: false }, hash),
    campaign = createCapacityCampaignDefinition({ campaignId: 'original-1000-czk', ledgerPath: file('campaign'), runId, source: proof.commit, evidence });
  const definition = createCapacityK6LiveDefinition(profile, campaign, { projectId: p, projectNumber: n,
    ci: { ...proof.ci, mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/' + ciRun },
    pricingDigest: prices.digest, inventoryDigest: hash(inventory),
    boundsEvidenceDigest: hash({ source: proof.commit, bounds: liveCapacityBounds(),
      sourceProof: bytesHash(resolve(root, 'functions/capacity_run_admission.js')) }) });
  write(file('definition'), definition); write(file('release'), proof); write(file('pricing'), prices);
  write(file('operator-settings'), settings);
  return { definitionDigest: definition.digest, source: proof.commit, runId, target: definition.target,
    originalChargesVerified: true, newReservationMade: false, metadataReads: 1, mutations: 0 };
}

export async function runCapacityK6Live({ directory, original, ciRun, approvedDigest, k6Path, cleanupOnly = false, signal }) {
  // Validate all native launch prerequisites before a financial claim, release
  // lookup or provider socket. Cleanup never depends on having a k6 executable.
  if (!cleanupOnly) k6Path = capacityK6LiveBinaryPath(k6Path, signal);
  const file = name => resolve(directory, name + '.json'), definition = read(file('definition')),
    settings = read(file('operator-settings')), executorProof = inspectTransitionRelease({ '--ci-run': ciRun });
  const fundingProof = read(file('release'));
  const { policyProof: proof, execution } = capacityK6LiveExecutionProof(definition, fundingProof, executorProof, {
    cleanupOnly, compatible: cleanupOnly && compatibleCleanupExecutor(definition.source, executorProof.commit) });
  check(definition.digest === approvedDigest && settings.projectId === p && settings.projectNumber === n,
    'capacity-live100-exact-approved-source');
  check(cleanupOnly || !existsSync(file('outcome')) && !existsSync(file('management')) &&
    Date.now() - read(file('inventory')).checkedAt < 15 * 60000, 'capacity-live100-no-load-resume');
  if (cleanupOnly) write(file('cleanup-execution'), { ...execution, executorCIUrl: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/' + ciRun });
  let prepaid, management, setup, registry, supervisor, bridge, upstream, measured = null, readiness = null, failure = null,
    evaluation = null, serverAdmission = null, measurementComplete = false,
    cleanup = null, bridgeReport = null, identityReport = null, storage = null;
  const controller = new AbortController(), stop = () => { controller.abort(); try { prepaid?.stop('capacity-live100-external-stop'); } catch { /* reservation remains */ } };
  signal?.addEventListener('abort', stop, { once: true });
  const phase = phase => console.log(JSON.stringify({ kind: 'capacity-live100-phase', phase }));
  try {
    prepaid = cleanupOnly ? openCapacityK6LivePrepaid(definition, { recoverDeadOwner: true }) : initializeCapacityK6LivePrepaid(definition);
    if (cleanupOnly) throw Error('capacity-live100-requested-cleanup');
    const bootstrap = createCapacityK6LiveBootstrapAuthorization(definition, prepaid, prepaid.claim());
    management = createCapacityK6LiveManagement(bootstrap, prepaid, proof, file('management'), {
      operatorEmail: capacityOperatorEmail(), billingAccountHash: hash(settings.billingAccountName) });
    const catalogs = loadCapacityK6LiveCatalogs(original);
    setup = await setupCapacityK6Live(root, bootstrap, prepaid, proof, management, { directory,
      billingAccountName: settings.billingAccountName, operatorEmail: capacityOperatorEmail(),
      buildCatalog: catalogs['8B5D-EF7D-EB12'], onPhase: phase, onServicesReady: async () => {
        supervisor = createCapacityK6LiveSupervisor(bootstrap, prepaid, management, {
          file: file('supervision'), stopFile: resolve(directory, 'STOP') });
        await supervisor.start();
      } });
    const { cap, scope, installation, artifact, profile } = setup;
    registry = createCapacityWriteRegistry(scope, file('ownership'));
    // Installation verification pages select <=50docs and consume the original
    // bootstrap50read pool. Analyze:true Explain stays in the250read pool.
    management.setPhase('bootstrap', cap);
    const initial = await inspectCapacityReadiness(scope, artifact, installation, profile, management,
      { ownership: registry.snapshot(), expectedPublications: 0, includeIndexes: false }); write(file('initial-readiness'), initial);
    await installCapacityCohort(scope, capacityManagementBinding(proof), management, file('cohort'));
    management.setPhase('preparation', cap);
    storage = verifyCapacityStorageAllowance(scope, read(file('pricing')), await inspectCapacityArtifactStorage(management)); write(file('storage'), storage);
    check(supervisor?.healthy(), 'capacity-live100-bootstrap-oversight-required');
    // Seed120s, native720s, bounded completions and240s metrics lag must fit the
    // SAME funding deadline. Never refresh/rebase fundedAt after installation.
    write(file('time-admission'), capacityK6LiveTimeGate(prepaid, 120000 + 720000 + 240000 + 60000));
    upstream = await createCapacityK6LiveUpstream(cap, prepaid, capacityK6LivePrivateConfig(installation));
    await withCapacityK6LiveIdentity(cap, prepaid, upstream, async ({ identity, metrics }) => {
      try {
        bridge = createCapacityK6LiveBridge(cap, prepaid, upstream, identity);
        await bridge.seed({ signal: AbortSignal.any([controller.signal, supervisor.signal]), onPrepared: prepared => registry.record({
          id: 'seed/' + prepared.index, endpoint: 'createShout', viewer: prepared.uid, data: prepared.data }),
        onConfirmed: prepared => check(prepared.result.shoutId === prepared.expectedShoutId, 'capacity-live100-seed-id') });
        phase('seeded-installation-audit'); management.setPhase('bootstrap', cap);
        readiness = await inspectCapacityReadiness(scope, artifact, installation, profile,
          createCapacityK6LiveInspectionPort(cap, prepaid, management),
          { ownership: registry.snapshot(), expectedPublications: 200, includeIndexes: false });
        management.setPhase('seededReadiness', cap);
        const queryExplain = [];
        for (const q of capacityExplainQueries(scope)) queryExplain.push({ label: q.label,
          ...await explainCapacityQuery(management, q.parent, q.query, 'live-explain/' + queryExplain.length) });
        write(file('seeded-readiness'), { ...readiness, queryExplain, indexEvidence: read(file('index-readiness')) });
        const config = await bridge.listen();
        for (let account = 0; account < 100; account++) {
          const reply = await capacityK6LocalPost(config.gateOrigin, '/getFeedPage', { runId: cap.runId,
            manifestDigest: cap.profileDigest, probeDigest: cap.digest, phase: 'preflight', account, slot: -1, cold: true });
          check(reply.status === 200, 'capacity-live100-preflight-rejected');
          validateCapacityK6Reply(reply.data, { project: p, uid: cap.uids[account], cold: true });
        }
        write(file('measurement-time-admission'), capacityK6LiveTimeGate(prepaid, 720000 + 240000 + 60000));
        phase('native100-running');
        measured = await runCapacityK6Engine({ profile: cap.profile, config, k6Path,
          outputDirectory: resolve(directory, 'engine'), signal: AbortSignal.any([controller.signal, supervisor.signal]) });
        bridgeReport = bridge.summary(); evaluation = evaluateCapacityK6Local(cap.profile, measured.engine, bridgeReport);
        write(file('evaluation'), evaluation);
        check(measured.native && measured.accepted && evaluation.accepted, 'capacity-live100-measurement-failed');
        const observeUntil = Date.now() + 240000;
        while (Date.now() < observeUntil) { check(supervisor.healthy() && !controller.signal.aborted, 'capacity-live100-final-metrics-stopped');
          await new Promise(ok => setTimeout(ok, Math.min(1000, observeUntil - Date.now()))); }
        management.setPhase('recovery', cap);
        const responses = [];
        for (let offset = 0; offset < 100; offset += 50) responses.push(await management.request({
          id: 'recovery/server-admission-' + offset, api: 'firestore', method: 'POST',
          path: `/v1/projects/${p}/databases/(default)/documents:batchGet`, body: { documents: cap.uids.slice(offset, offset + 50)
            .map(uid => `projects/${p}/databases/(default)/documents/capacityRuns/${cap.runId}/viewers/${uid}`) } }));
        serverAdmission = verifyCapacityK6LiveViewerProof(cap, responses); write(file('server-admission-proof'), serverAdmission);
        await supervisor.finalRead(); prepaid.finish(); measurementComplete = true;
      } finally { identityReport = { ...metrics }; }
    });
  } catch (error) { failure = safe(error); try { prepaid?.stop(failure); } catch { /* no refund */ } }
  finally {
    signal?.removeEventListener('abort', stop);
    try { bridgeReport ??= bridge?.summary(); } catch { failure ??= 'capacity-live100-bridge-summary-failed'; }
    for (const item of await capacityK6LiveCloseComponents({ supervisor, bridge, upstream })) {
      failure ??= `capacity-live100-${item.component}-close-failed`;
      try { prepaid?.stop(failure); } catch { /* full reservation remains charged */ }
    }
    if (prepaid) {
      phase('owned-cleanup');
      try {
        const cleanupCap = createCapacityK6LiveCleanupAuthorization(definition, prepaid);
        if (management && !management.summary().closed) management.setPhase('cleanup', cleanupCap);
        else if (management) { await management.close(); management = null; }
        if (!management) management = createCapacityK6LiveManagement(cleanupCap, prepaid, proof, file('management'), {
          operatorEmail: capacityOperatorEmail(), billingAccountHash: hash(settings.billingAccountName), recoverDeadOwner: true });
        const installation = existsSync(file('installation')) ? read(file('installation')) : { source: definition.source, private: {} };
        const cleanupScope = createCapacityK6LiveScope(cleanupCap, prepaid, installation.private?.appId && existsSync(file('server-envelope')) ? {
          appId: installation.private.appId, serverEnvelopeDigest: read(file('server-envelope')).run.digest } : {});
        registry ??= createCapacityWriteRegistry(cleanupScope, file('ownership'));
        cleanup = await runCapacityK6LiveTeardown(cleanupCap, prepaid, { directory, installation, ownership: registry.snapshot(),
          management, billingAccountName: settings.billingAccountName,
          sourceMd5: existsSync(file('deployment')) ? read(file('deployment')).zipMd5 : null,
          cohort: existsSync(file('cohort')) ? read(file('cohort')) : null });
        check(cleanup.complete && prepaid.summary().status === 'cleaned', 'capacity-live100-cleanup-incomplete');
      } catch (error) { cleanup = { complete: false, failure: safe(error) }; failure ??= safe(error); }
    }
    for (const item of await capacityK6LiveCloseComponents({ management })) failure ??= `capacity-live100-${item.component}-close-failed`;
  }
  const funding = prepaid?.summary(); prepaid?.close();
  const report = { kind: 'capacity-live100-outcome', source: definition.source, definitionDigest: definition.digest,
    runId: definition.runId, target: definition.target, checkedAt: Date.now(), execution, failure,
    measuredAccepted: measurementComplete && measured?.native === true && measured?.accepted === true &&
      evaluation?.accepted === true && serverAdmission?.verified === true, evaluation, serverAdmission, cleanup, bridge: bridgeReport,
    identity: identityReport, supervision: supervisor?.summary(), funding, readiness, storage,
    higherStageAuthorized: false, actualInvoiceVerified: false };
  write(file(cleanupOnly ? 'cleanup-outcome' : 'outcome'), report); return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { action, options, directory, original } = parseCapacityK6LiveCommand(process.argv.slice(2)), controller = new AbortController();
    process.once('SIGINT', () => controller.abort());
    const result = action === 'plan' ? await planCapacityK6Live({ directory, original, ciRun: options['--ci-run'] }) :
      await runCapacityK6Live({ directory, original, ciRun: options['--ci-run'], approvedDigest: options['--approved-digest'],
        k6Path: options['--k6'] ? resolve(options['--k6']) : null, cleanupOnly: action === 'cleanup', signal: controller.signal });
    console.log(JSON.stringify({ source: result.source, definitionDigest: result.definitionDigest,
      measuredAccepted: result.measuredAccepted ?? false, cleanupComplete: result.cleanup?.complete ?? false, failure: result.failure ?? null }));
    if (action !== 'plan' && (!result.cleanup?.complete || action === 'run' && !result.measuredAccepted)) process.exitCode = 1;
  } catch (error) { console.error(JSON.stringify({ error: safe(error) })); process.exitCode = 1; }
}
