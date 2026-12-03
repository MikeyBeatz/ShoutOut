// A local filesystem/host experiment, never a cloud-capacity runner.
import { performance } from 'node:perf_hooks';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';
import { beginCapacityCheckpointProbe } from './cloud_capacity_runner.mjs';
import { beginCapacityAppendProbe } from './cloud_capacity_append_store.mjs';
import { createCapacityPreparedFixture, capacityPreparedSourceInputs } from './cloud_capacity_prepared_fixture.mjs';

const localBuild = resolve(import.meta.dirname, '../build');
const insideBuild = path => { const part = relative(localBuild, path); return part && !part.startsWith('..') && !isAbsolute(part); };
const canonicalCandidate = path => {
  let parent = path;
  while (!existsSync(parent)) parent = dirname(parent);
  return resolve(realpathSync(parent), relative(parent, path));
};
export function parseCapacityHostProbe(args) {
  if (!Array.isArray(args)) throw Error('capacity-host-probe-usage');
  const append = args[1] === '--append-journal', cooperative = append && args[2] === '--cooperative-launch';
  const selected = append ? [args[0], ...args.slice(cooperative ? 3 : 2)] : args;
  if (selected.length !== 3 || selected[0] !== '--real-clock' || selected[1] !== '--output' ||
    typeof selected[2] !== 'string' || !selected[2] || /^[a-z][a-z0-9+.-]*:\/\//i.test(selected[2]) || /^[/\\]{2}/.test(selected[2]))
    throw Error('capacity-host-probe-usage');
  const output = resolve(selected[2]);
  if (!insideBuild(output) || !output.endsWith('.json')) throw Error('capacity-host-probe-local-output-required');
  // A local-looking path through a junction must not redirect a report to an
  // external directory or network share. No fixture exists at this point.
  const resolvedParent = canonicalCandidate(dirname(output)), resolvedBuild = canonicalCandidate(localBuild);
  const realPart = relative(resolvedBuild, resolvedParent);
  if (realPart.startsWith('..') || isAbsolute(realPart)) throw Error('capacity-host-probe-local-output-required');
  if (existsSync(output)) throw Error('capacity-host-probe-output-already-exists');
  return { realClock: true, output, ...(append ? { storageFormat: 'append-v1' } : {}), ...(cooperative ? { cooperativeLaunch: true } : {}) };
}

// Test seams replace only local synthetic fixtures/the stage. The command
// line has no target, URL, credentials, clock, duration or provider override.
export async function runCapacityHostProbe(options, { fixtureFactory = createCapacityPreparedFixture,
  stage = runCapacityCloudStage, checkpointProbe = beginCapacityCheckpointProbe } = {}) {
  if (!options || !['output,realClock', 'output,realClock,storageFormat', 'cooperativeLaunch,output,realClock,storageFormat'].includes(Object.keys(options).sort().join()) ||
    options.realClock !== true || Object.hasOwn(options, 'storageFormat') && options.storageFormat !== 'append-v1' ||
    Object.hasOwn(options, 'cooperativeLaunch') && options.cooperativeLaunch !== true)
    throw Error('capacity-host-probe-usage');
  const checked = parseCapacityHostProbe(['--real-clock', ...(options.storageFormat ? ['--append-journal'] : []),
    ...(options.cooperativeLaunch ? ['--cooperative-launch'] : []), '--output', options.output]);
  const f = fixtureFactory({ realClock: true, ...(checked.storageFormat ? { storageFormat: checked.storageFormat } : {}),
    ...(checked.cooperativeLaunch ? { cooperativeLaunch: true } : {}) });
  let sourceInputs, probe, appendProbe;
  try { sourceInputs = capacityPreparedSourceInputs(); probe = checkpointProbe();
    if (checked.storageFormat) appendProbe = beginCapacityAppendProbe(); }
  catch (error) { appendProbe?.close(); probe?.close(); await f.dispose(); throw error; }
  const began = performance.now(), cpuStart = process.cpuUsage();
  const startTime = Date.now(); let result = null, failure = null, aggregate, io, appendIO, timing;
  try {
    result = await stage(f.manifest, f.authorization, f.options, f.dependencies);
  } catch (error) {
    const category = ['Error', 'TypeError', 'RangeError', 'AssertionError'].includes(error?.name) ? error.name : 'Error';
    failure = { category, reason: 'capacity-local-stage-rejected' };
  } finally {
    // Capture both journals even if an early allocation or cleanup exception
    // prevented the ordinary stage report from being produced. Unknown or
    // unreadable checkpoint values stay unknown, never fabricated zeroes.
    try { aggregate = f.capture(); }
    catch { aggregate = { available: false, reason: 'aggregate-capture-failed' }; }
    io = probe.snapshot(); probe.close();
    if (appendProbe) { appendIO = appendProbe.snapshot(); appendProbe.close(); }
    if (checked.cooperativeLaunch) timing = f.diagnostics?.snapshot();
  }
  const elapsedMillisLocal = Math.round(performance.now() - began), cpu = process.cpuUsage(cpuStart), counts = f.counts();
  const complete = result?.complete === true && aggregate?.bank?.available === true && aggregate.bank.status === 'complete' &&
    counts.seedCompleted === 200 && counts.measuredCompleted === 2113 && counts.seedPeak === 1 &&
    aggregate.bank.totals.costMicros === aggregate.campaign?.chargedCostMicros && (!checked.storageFormat ||
      appendIO?.failures === 0 && appendIO.logBytesWritten > 0 && appendIO.sealBytesWritten > 0 && appendIO.fsyncs > 0) &&
    (!checked.cooperativeLaunch || timing?.counts?.launch === 2113 && timing.counts['yield-end'] === 2113 &&
      counts.mockIoMacrotaskYields > 0 && aggregate.bank.recordedScheduleSamples === 2113 &&
      aggregate.supervision?.timingObservationFailures === 0);
  const record = { kind: 'capacity-local-real-clock-host-probe', version: 1,
    sourceCommit: process.env.CAPACITY_SOURCE_COMMIT ?? 'working-tree', sourceInputs,
    scope: 'Actual Date.now/setTimeout, fixed offered scheduler and recovery/export rules, real local supervisor and durable journals. Completed synthetic I/O yields a setImmediate macrotask; opt-in cooperative launch adds a real turn between independent starts outside funding barriers. All CPU, reservation and journal cost remains measured. Synthetic payloads, identity, transport, write registry and provider results; no network or credentials. Not a cloud readiness, billing, latency or capacity result.',
    realClock: true, ...(checked.storageFormat ? { storageFormat: checked.storageFormat } : {}),
    ...(checked.cooperativeLaunch ? { cooperativeLaunch: true, timingDiagnostics: timing ?? null } : {}),
    executionAllowed: false, physicalProviderRequests: 0, registeredAccounts: 0, httpRequests: 0,
    cloudCapacityVerified: false, actualInvoiceVerified: false, acceptedLocalHostMeasurement: complete,
    startTime, elapsedMillisLocal, cpuUserMicros: cpu.user, cpuSystemMicros: cpu.system,
    rssBytesAfter: process.memoryUsage().rss, localCheckpointIO: io,
    ...(checked.storageFormat ? { localAppendIO: appendIO,
      ioScope: 'Checkpoint and append observers are separate. Append counters measure actual cumulative log/seal writes and fsyncs; their timing/digest counters must not be added to overlapping checkpoint measurements.' } : {}),
    failure, counts, aggregate, cleanupComplete: result?.cleanupComplete ?? aggregate?.stage?.cleanupComplete ?? false,
    differencesFromAcceleratedFixture: { realOfferedPacing: true, scheduleSamplesWritten: true,
      realSupervisorCadenceAndOversight: true, artificialPreparationWaits: false, artificialPerSeedWait: false,
      seedGapMillis: 120000, extraSyntheticRecoveryRequests: false,
      completedSyntheticIoMacrotaskYields: true, actualSynchronousReservationBatchCostStillUnresolved: true,
      ...(checked.cooperativeLaunch ? { cooperativeLaunchMacrotaskTurns: true, fixedOfferedTimesRetained: true,
        timingDiagnosticsBoundedAndVolatile: true } : {}),
      syntheticProductionWriteRegistryOmitted: true, mockPayloadAndIdentityJournalsUnderstateActualClientWork: true },
  };
  try { await f.dispose(); record.fixtureDisposed = true; }
  catch { record.fixtureDisposed = false; record.acceptedLocalHostMeasurement = false;
    record.failure ??= { category: 'Error', reason: 'capacity-local-fixture-disposal-failed' }; }
  mkdirSync(dirname(checked.output), { recursive: true });
  writeFileSync(checked.output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
  return record;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseCapacityHostProbe(process.argv.slice(2)), record = await runCapacityHostProbe(options);
    console.log(JSON.stringify({ kind: record.kind, acceptedLocalHostMeasurement: record.acceptedLocalHostMeasurement,
      elapsedMillisLocal: record.elapsedMillisLocal, seedPublications: record.counts.seedCompleted,
      offeredMeasuredCompleted: record.counts.measuredCompleted, output: options.output }));
    if (!record.acceptedLocalHostMeasurement) process.exitCode = 2;
  } catch {
    console.error('capacity-host-probe-refused-or-report-write-failed'); process.exitCode = 1;
  }
}
