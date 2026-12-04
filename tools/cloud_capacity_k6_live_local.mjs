// Explicit local assembly rehearsal of the live100 layers. The finance and SDK
// implementations are real; all evidence/data/providers are owned fixtures.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupCapacityK6LiveTest } from './cloud_capacity_k6_live_test_helpers.mjs';
import { withCapacityK6LiveIdentity, isCapacityK6LiveIdentity } from './cloud_capacity_k6_live_identity.mjs';
import { createCapacityK6LiveBridge } from './cloud_capacity_k6_live_bridge.mjs';
import { validateCapacityK6LiveAuthorization, createCapacityK6LiveCleanupAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { runCapacityK6Engine } from './cloud_capacity_k6_live_engine.mjs';
import { capacityK6Binary, capacityK6LocalPost, evaluateCapacityK6Local } from './cloud_capacity_k6_local.mjs';
import { capacityK6ProbeSourceInputs } from './cloud_capacity_k6_probe_local.mjs';
import { validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
const safe = error => /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-k6-live-rehearsal-failed';
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const wait = ms => new Promise(ok => setTimeout(ok, ms));
export function capacityK6LiveRehearsalSourceInputs() {
  const paths = [...capacityK6ProbeSourceInputs().map(row => row.path), ...[
    'authorization.mjs', 'transport.mjs', 'identity.mjs', 'bridge.mjs', 'engine.mjs', 'local.mjs', 'test_helpers.mjs',
    'management.mjs', 'scope.mjs', 'setup.mjs', 'supervision.mjs', 'teardown.mjs', 'run.mjs',
  ].map(name => 'tools/cloud_capacity_k6_live_' + name), 'functions/capacity_run_admission.js', 'functions/capacity_work_guard.js'];
  return [...new Set(paths)].map(path => ({ path, sha256: byteHash(new URL('../' + path, import.meta.url)) }));
}
function outputPath(value) {
  check(typeof value === 'string' && value && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^[/\\]{2}/.test(value), 'capacity-k6-rehearsal-local-output');
  const target = resolve(value), build = fileURLToPath(new URL('../build', import.meta.url)), part = relative(build, target);
  check(existsSync(build) && realpathSync(build) === build && part && part !== '..' && !part.startsWith('..' + sep) &&
    !isAbsolute(part) && !existsSync(target), 'capacity-k6-rehearsal-fresh-owned-output');
  let ancestor = dirname(target); while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const physical = relative(build, realpathSync(ancestor));
  check(physical !== '..' && !physical.startsWith('..' + sep) && !isAbsolute(physical), 'capacity-k6-rehearsal-output-junction'); return target;
}

export async function runCapacityK6LiveLocal({ k6Path, outputDirectory, source, runId, signal } = {}) {
  check(typeof k6Path === 'string' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(k6Path) && !/^[/\\]{2}/.test(k6Path) &&
    existsSync(k6Path) && byteHash(k6Path) === capacityK6Binary.sha256, 'capacity-k6-rehearsal-binary-proof');
  check(!signal?.aborted, 'capacity-k6-rehearsal-aborted');
  const output = outputPath(outputDirectory); mkdirSync(output, { recursive: true });
  const sourceInputs = capacityK6LiveRehearsalSourceInputs(), startedAt = Date.now(), disposers = [];
  let f, bridge, preparation, engineResult, identityReference, identityReport = null, evaluation = null, funding = null, fundingEvidence = null,
    bridgeReport = null, upstreamReport = null, cleanupEvidence = null, cleanupComplete = false, disposalComplete = false, failure = null;
  const evidenceFailures = [], controller = new AbortController();
  const stop = () => {
    controller.abort();
    try { f?.prepaid.stop('local-live-rehearsal-stopped'); } catch { failure ??= 'capacity-k6-rehearsal-stop-write-unknown'; }
  };
  const abort = () => stop(); signal?.addEventListener('abort', abort, { once: true });
  const phase = value => console.log(JSON.stringify({ kind: 'capacity-local-live100-phase', phase: value, elapsedMs: Date.now() - startedAt }));
  const modelTicket = route => { const ticket = f.prepaid.take(route); f.prepaid.claimTicket(ticket, route); f.prepaid.settle(ticket, 'done'); };
  try {
    f = await setupCapacityK6LiveTest({ after: fn => disposers.push(fn) }, { source, runId });
    check(f.upstream.mock === true && f.ownedMock.summary().physicalProviderRequests === 0, 'capacity-k6-rehearsal-owned-only');
    // This is an explicit modeled control plane, not live installation. The
    // nine conservative install slots cover a synthetic cohort +8 profile
    // batches; actual HTTP counts are reported independently below.
    for (let n = 0; n < 9; n++) modelTicket({ phase: 'bootstrap', endpoint: 'operator.install', account: null });
    modelTicket({ phase: 'preparation', endpoint: 'operator.inspect', account: null });
    check(f.mockDataSummary().identities === 100, 'capacity-k6-rehearsal-owned-cohort'); phase('owned-cohort-ready');
    await withCapacityK6LiveIdentity(f.cap, f.prepaid, f.upstream, async ({ identity, metrics }) => {
      identityReference = identity;
      try {
        bridge = createCapacityK6LiveBridge(f.cap, f.prepaid, f.upstream, identity);
        preparation = await bridge.seed({ signal: controller.signal }); // Real 120-second round gap.
        modelTicket({ phase: 'seededReadiness', endpoint: 'operator.inspect', account: null });
        check(f.mockDataSummary().sources === 200 && preparation.records.length === 200, 'capacity-k6-rehearsal-owned-seed');
        phase('200-normal-callable-mock-publications-ready');
        const config = await bridge.listen();
        for (let account = 0; account < 100; account++) {
          check(!controller.signal.aborted, 'capacity-k6-rehearsal-aborted');
          const reply = await capacityK6LocalPost(config.gateOrigin, '/getFeedPage', { runId: f.cap.runId, manifestDigest: f.profile.digest,
            probeDigest: f.cap.digest, phase: 'preflight', account, slot: -1, cold: true });
          check(reply.status === 200, 'capacity-k6-rehearsal-preflight-failed');
          validateCapacityK6Reply(reply.data, { project: f.cap.project, uid: f.cap.uids[account], cold: true });
        }
        phase('100-sdk-preflights-ready'); validateCapacityK6LiveAuthorization(f.cap, f.prepaid, { stage: 'workload' });
        check(f.prepaid.summary().deadlineAt - Date.now() >= f.profile.offeredWindowMs + 60000, 'capacity-k6-rehearsal-insufficient-time');
        engineResult = await runCapacityK6Engine({ profile: f.profile, config, k6Path, outputDirectory: resolve(output, 'engine'),
          signal: controller.signal, onStart: () => { validateCapacityK6LiveAuthorization(f.cap, f.prepaid, { stage: 'workload' }); phase('native-k6-running'); } });
        evaluation = evaluateCapacityK6Local(f.profile, engineResult.engine, bridge.summary());
        check(engineResult.native && engineResult.accepted && evaluation.accepted, engineResult.failure ?? 'capacity-k6-rehearsal-native-rejected');
        check(metrics.wireRequests === 301 && metrics.signings === 100 && metrics.signins === 100 && metrics.lookups === 100 &&
          metrics.appchecks === 1 && metrics.refreshes === 0, 'capacity-k6-rehearsal-identity-counts');
        check(f.observations.filter(row => row.route === 'createShout').length === 200 &&
          f.observations.filter(row => row.route === 'getFeedPage').length === 4548, 'capacity-k6-rehearsal-upstream-counts');
        f.prepaid.finish();
      } finally { identityReport = { ...metrics }; }
    });
  } catch (error) { failure ??= safe(error); stop(); }
  finally {
    signal?.removeEventListener('abort', abort);
    for (let n = 0; bridge?.summary().active && n < 180; n++) await wait(100);
    if (f) try {
      createCapacityK6LiveCleanupAuthorization(f.definition, f.prepaid);
      const route = { phase: 'cleanup', endpoint: 'operator.cleanup', account: null }, ticket = f.prepaid.take(route);
      f.prepaid.claimTicket(ticket, route);
      const empty = f.cleanupOwnedData(); check(empty.identities === 0 && empty.sources === 0, 'capacity-k6-rehearsal-cleanup');
      const inventoryDigest = hash({ runId: f.cap.runId, ...empty });
      f.prepaid.settle(ticket, 'done'); f.prepaid.finishCleanup(inventoryDigest);
      cleanupEvidence = { ...empty, inventoryDigest }; cleanupComplete = true;
    } catch (error) { failure ??= safe(error); evidenceFailures.push('cleanup-unknown'); }
  }
  if (f) {
    try { funding = f.prepaid.summary(); } catch { evidenceFailures.push('funding-summary-unavailable'); }
    try { bridgeReport = bridge?.summary() ?? null; upstreamReport = f.upstream.summary(); } catch { evidenceFailures.push('transport-summary-unavailable'); }
    try { fundingEvidence = { definition: f.definition, financialDefinition: f.prepaid.fundingDefinition,
      claim: read(f.prepaid.fundingDefinition.claimPath), ledger: read(f.prepaid.fundingDefinition.ledgerPath),
      historical: Object.fromEntries(Object.entries(f.fixture.evidence).map(([name, row]) => [name, { sha256: byteHash(row.path), value: read(row.path) }])) }; }
    catch { evidenceFailures.push('funding-journal-unavailable'); }
  }
  try { if (hash(sourceInputs) !== hash(capacityK6LiveRehearsalSourceInputs())) evidenceFailures.push('source-changed'); }
  catch { evidenceFailures.push('source-inputs-unavailable'); }
  try { await bridge?.close(); } catch { evidenceFailures.push('bridge-close-unknown'); }
  for (const dispose of disposers.reverse()) try { await dispose(); } catch { evidenceFailures.push('fixture-disposal-unknown'); }
  disposalComplete = !evidenceFailures.includes('fixture-disposal-unknown') && !evidenceFailures.includes('bridge-close-unknown');
  const disposalEvidence = { sdkScopeClosed: identityReference ? !isCapacityK6LiveIdentity(identityReference) : null,
    upstreamClosed: f ? f.upstream.summary().closed : null, ownedMockClosed: f ? f.ownedMock.summary().closed : null };
  if (evidenceFailures.length) failure ??= 'capacity-k6-rehearsal-evidence-incomplete';
  const report = { v: 1, kind: 'capacity-live100-local-rehearsal-report', localOnly: true, source, sourceInputs, runId,
    liveTransportVerified: false, cloudCapacityVerified: false, actualInvoiceVerified: false, actualAuthAccountsCreated: 0, providerRequests: 0,
    sourceEvidenceKind: 'Owned synthetic historical/CI fixtures, not a live campaign or provider attestation.',
    startedAt, endedAt: Date.now(), elapsedMs: Date.now() - startedAt,
    accepted: failure === null && engineResult?.native === true && engineResult.accepted && evaluation?.accepted && cleanupComplete && disposalComplete,
    failure, evidenceFailures, profile: f?.profile ?? null, authorizationDigest: f?.cap.digest ?? null,
    serverEnvelope: f?.serverEnvelope ?? null, preparation, engineResult, identity: identityReport,
    bridge: bridgeReport, mockUpstream: upstreamReport, funding, fundingEvidence, cleanupComplete, cleanupEvidence, disposalComplete, disposalEvidence,
    modeledSetup: { installTickets: 9, preparationInspectTickets: 1, seededInspectTickets: 1,
      modeledIdentities: 100, modeledProfileDocuments: 400, physicalProfileDocumentsCreated: 0, liveInventoryVerified: false },
    limitations: ['Real SDK, funding owner, single-attempt bridge and native real-clock k6; all target sockets remain owned loopback.',
      'Control plane/cohort/readiness are modeled fixtures, not execution of live installation or metadata inventory.',
      'No Firebase/Functions/Firestore capacity claim; HTTP proxy and mock-upstream latency are separate.',
      'Entire reservation remains charged after STOP; no retry or workload resume; cleanup and uncertain evidence remain explicit.'] };
  const encoded = JSON.stringify(report, null, 2);
  check(!['owned-live-refresh-', 'owned-live-test', 'owned-live-mock-operator', 'owned-live-page-proof', 'Synthetic body.',
    '11111111-2222-4333-8444-555555555555'].some(value => encoded.includes(value)), 'capacity-k6-rehearsal-report-privacy');
  writeFileSync(resolve(output, 'report.json'), encoded + '\n'); phase('disposed'); return report;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, binary, output, ...extra] = process.argv.slice(2);
  check(mode === '--local-live-rehearsal' && binary && output && !extra.length, 'usage-local-live-rehearsal-binary-new-output-required');
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  const report = await runCapacityK6LiveLocal({ k6Path: resolve(binary), outputDirectory: resolve(output), source,
    runId: 'live-local-' + Date.now(), signal: controller.signal });
  console.log(JSON.stringify({ accepted: report.accepted, failure: report.failure, elapsedMs: report.elapsedMs,
    measured: report.bridge?.workloadRequests ?? null, cleanupComplete: report.cleanupComplete, providerRequests: 0 }));
  process.exitCode = report.accepted ? 0 : 1;
}
