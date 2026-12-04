// Explicit local protocol rehearsal. No live execution switch or cloud fallback.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCapacityK6Profile, validateCapacityK6Reply } from './cloud_capacity_k6_profile.mjs';
import { capacityK6Binary, capacityK6LocalPost, evaluateCapacityK6Local, capacityK6SourceInputs } from './cloud_capacity_k6_local.mjs';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { createCapacityCampaignDefinition } from './cloud_capacity_campaign.mjs';
import { createCapacityPrepaidDefinition, initializeCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { runnerDigest as hash, readCapacityCheckpoint as read } from './cloud_capacity_runner.mjs';
import { createCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { createCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';
import { withCapacityK6ProbeIdentity } from './cloud_capacity_k6_probe_identity.mjs';
import { createCapacityK6ProbeBridge } from './cloud_capacity_k6_probe_bridge.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
const byteHash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const safe = error => /^[a-z0-9-]{1,120}$/.test(error?.message ?? '') ? error.message : 'capacity-probe-local-failed';
const wait = ms => new Promise(ok => setTimeout(ok, ms));
export function capacityK6ProbeSourceInputs() {
  return [...capacityK6SourceInputs(), ...['contract.mjs', 'fixture.mjs', 'identity.mjs', 'profile.mjs', 'bridge.mjs', 'local.mjs']
    .map(name => 'tools/cloud_capacity_k6_probe_' + name), 'tools/cloud_capacity_sdk_identity_core.mjs',
    'tools/cloud_capacity_k6_probe.js', 'tools/package-lock.json']
    .map(value => typeof value === 'string' ? { path: value, sha256: byteHash(new URL('../' + value, import.meta.url)) } : value);
}
function outputPath(value) {
  check(typeof value === 'string' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^[/\\]{2}/.test(value), 'capacity-probe-output-local');
  const path = resolve(value), build = realpathSync(new URL('../build', import.meta.url)), rel = relative(build, path);
  check(rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel) && !existsSync(path), 'capacity-probe-output-fresh-owned');
  let ancestor = dirname(path); while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const physical = relative(build, realpathSync(ancestor));
  check(physical !== '..' && !physical.startsWith('..' + sep) && !isAbsolute(physical), 'capacity-probe-output-junction'); return path;
}
export async function runCapacityK6ProbeLocal({ k6Path, outputDirectory, source, runId, signal } = {}) {
  check(typeof k6Path === 'string' && !/^[a-z]+:\/\//i.test(k6Path) && !/^[/\\]{2}/.test(k6Path) && existsSync(k6Path) &&
    byteHash(k6Path) === capacityK6Binary.sha256, 'capacity-probe-binary-proof');
  outputDirectory = outputPath(outputDirectory); mkdirSync(outputDirectory, { recursive: true });
  const sourceInputs = capacityK6ProbeSourceInputs(), profile = createCapacityK6Profile({ source, runId, fastFixture: false }, hash),
    fixture = createCapacityPreparedFixture({ deferCampaign: true }), startedAt = Date.now();
  let prepaid, upstream, bridge, child, watchdog, engine = null, exit = null, failure = null, contract, preparation,
    identityReport, bridgeReport, upstreamReport, funding, fundingEvidence, cleanupComplete = false, evaluation;
  const stop = () => { try { prepaid?.stop('probe-run-stopped'); }
    catch { failure ??= 'capacity-probe-stop-write-unknown'; } finally { child?.kill(); } };
  signal?.addEventListener('abort', stop, { once: true });
  const say = phase => console.log(JSON.stringify({ kind: 'capacity-local-probe-phase', phase, elapsedMs: Date.now() - startedAt }));
  try {
    check(!signal?.aborted, 'capacity-probe-aborted');
    const campaign = createCapacityCampaignDefinition({ ...fixture.definition, source, runId, evidence: fixture.evidence });
    prepaid = initializeCapacityPrepaid(createCapacityPrepaidDefinition(profile, campaign));
    contract = createCapacityK6ProbeContract(profile, prepaid, prepaid.claim());
    upstream = await createCapacityK6ProbeUpstream(contract); await upstream.prepare(prepaid); say('owned-cohort-ready');
    await withCapacityK6ProbeIdentity(contract, prepaid, upstream, async ({ identity, metrics }) => {
      try {
      bridge = createCapacityK6ProbeBridge(contract, prepaid, upstream, identity);
      preparation = await bridge.seed({ signal }); say('200-mock-publications-ready');
      const config = await bridge.listen();
      for (let account = 0; account < 100; account++) {
        const reply = await capacityK6LocalPost(config.gateOrigin, '/getFeedPage', { runId, manifestDigest: profile.digest,
          probeDigest: contract.digest, phase: 'preflight', account, slot: -1, cold: true });
        check(reply.status === 200, 'capacity-probe-preflight-failed');
        validateCapacityK6Reply(reply.data, { project: contract.project, uid: contract.uids[account], cold: true });
      }
      say('100-sdk-preflights-ready');
      const configFile = resolve(outputDirectory, 'config.json'), engineFile = resolve(outputDirectory, 'engine.json'), runtimeConfig = resolve(outputDirectory, 'runtime-config.json');
      writeFileSync(configFile, JSON.stringify(config)); writeFileSync(runtimeConfig, '{}');
      const environment = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATH'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
      const script = fileURLToPath(new URL('./cloud_capacity_k6_probe.js', import.meta.url)); let stdout = '', stderr = '';
      child = spawn(k6Path, ['run', '--quiet', '--no-usage-report', '--config', runtimeConfig, '--out',
        'json=' + resolve(outputDirectory, 'metrics.jsonl'), script], { env: { ...environment, K6_NO_USAGE_REPORT: 'true',
          CAPACITY_K6_CONFIG: configFile, CAPACITY_K6_REPORT: engineFile }, windowsHide: true, cwd: dirname(script), stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', data => { if (stdout.length < 65536) stdout += data; });
      child.stderr.on('data', data => { if (stderr.length < 65536) stderr += data; });
      watchdog = setTimeout(stop, profile.offeredWindowMs + 60000); say('native-k6-running');
      exit = await new Promise((ok, fail) => { child.once('error', fail); child.once('close', (code, sig) => ok({ code, signal: sig })); });
      clearTimeout(watchdog); watchdog = null;
      writeFileSync(resolve(outputDirectory, 'engine-stdout.txt'), stdout); writeFileSync(resolve(outputDirectory, 'engine-stderr.txt'), stderr);
      if (existsSync(engineFile)) engine = JSON.parse(readFileSync(engineFile, 'utf8'));
      bridgeReport = bridge.summary();
      evaluation = evaluateCapacityK6Local(profile, engine, bridgeReport);
      check(exit.code === 0 && evaluation.accepted && engine.kind === 'capacity-local-k6-protocol-report' &&
        engine.probeDigest === contract.digest, 'capacity-probe-native-rejected');
      check(metrics.signings === 100 && metrics.signins === 100 && metrics.lookups === 100 && metrics.appchecks === 1 && metrics.refreshes === 0,
        'capacity-probe-sdk-count-mismatch');
      check(upstream.summary().routes.feed === 4548 && upstream.summary().routes.seed === 200 && metrics.wireRequests === 301,
        'capacity-probe-upstream-count-mismatch');
      prepaid.finish();
      } finally { identityReport = { ...metrics }; }
    });
  } catch (error) { failure = safe(error); try { prepaid?.stop(failure); } catch { /* full reservation remains charged */ } }
  finally {
    clearTimeout(watchdog); child?.kill(); signal?.removeEventListener('abort', stop);
    for (let i = 0; bridge?.summary().active && i < 180; i++) await wait(100);
    try { if (upstream && prepaid) { const result = await upstream.cleanup(prepaid);
      check(result.complete && result.identities === 0 && result.sources === 0, 'capacity-probe-cleanup-failed');
      prepaid.finishCleanup(hash({ probe: contract.digest, ...result })); cleanupComplete = true; }
    } catch (error) { failure ??= safe(error); }
  }
  try {
    bridgeReport = bridge?.summary() ?? null; upstreamReport = upstream?.summary() ?? null; funding = prepaid?.summary() ?? null;
    if (prepaid) fundingEvidence = { definition: prepaid.definition, claim: read(prepaid.definition.claimPath), ledger: read(prepaid.definition.ledgerPath),
      historical: Object.fromEntries(Object.entries(fixture.evidence).map(([name, row]) => [name, { sha256: byteHash(row.path), value: read(row.path) }])) };
    if (hash(sourceInputs) !== hash(capacityK6ProbeSourceInputs())) failure ??= 'capacity-probe-source-changed';
  } catch { failure ??= 'capacity-probe-evidence-capture-unknown'; }
  finally { try { await bridge?.close(); await upstream?.close(); } finally { prepaid?.close(); await fixture.dispose(); } }
  const report = { v: 1, kind: 'capacity-local-k6-protocol-report', localOnly: true, source, sourceInputs, runId,
    profile, probeDigest: contract?.digest ?? null, prepaidDefinitionDigest: contract?.prepaidDefinitionDigest ?? null, binary: capacityK6Binary,
    startedAt, endedAt: Date.now(), elapsedMs: Date.now() - startedAt, accepted: !failure && evaluation?.accepted && cleanupComplete,
    failure, engineExit: exit, evaluation, preparation, identity: identityReport, bridge: bridgeReport, mockUpstream: upstreamReport,
    funding, fundingEvidence, cleanupComplete, disposalComplete: true, engine, cloudCapacityVerified: false,
    actualAuthAccountsCreated: 0, providerRequests: 0, actualInvoiceVerified: false,
    limitations: ['Real Firebase client SDK, actual first-page envelope and packer, but owned loopback upstream only.',
      'Proxy k6 latency includes Node work. Mock upstream durations are separate and do not measure Functions or Firestore.',
      'Current cloud operation limits do not admit this new profile. No live authority, retry, continuation or body completion.',
      'Local cohort/readiness mirrors fixed manifests; does not execute or verify live installation/inventory.',
      'JSON body bytes exclude HTTP headers, TLS and billed traffic. Credentials and feed proof values are not persisted.'] };
  const encoded = JSON.stringify(report, null, 2);
  check(!['owned-refresh-', 'owned-mock-operator', '00000000-0000-4000-8000-000000000001', 'Synthetic body.',
    'owned-mock-page-proof'].some(value => encoded.includes(value)), 'capacity-probe-report-privacy');
  writeFileSync(resolve(outputDirectory, 'report.json'), encoded + '\n'); say('disposed'); return report;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, binary, output, ...extra] = process.argv.slice(2);
  check(mode === '--local-protocol' && binary && output && !extra.length, 'usage-local-protocol-binary-new-output-required');
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  const report = await runCapacityK6ProbeLocal({ k6Path: resolve(binary), outputDirectory: resolve(output), source,
    runId: 'local-probe-' + Date.now(), signal: controller.signal });
  console.log(JSON.stringify({ accepted: report.accepted, failure: report.failure, elapsedMs: report.elapsedMs,
    measured: report.bridge?.workloadRequests, cleanupComplete: report.cleanupComplete, cloudCapacityVerified: false }));
  process.exitCode = report.accepted ? 0 : 1;
}
