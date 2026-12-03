// Independent oversight spans identity setup, seed waits, measurement and recovery.
import { existsSync } from 'node:fs';
import { capacityProjectId as p, capacityEndpoints } from '../functions/capacity_profile.js';
import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { isCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

export const capacityMetricTypes = Object.freeze([
  'run.googleapis.com/container/instance_count',
  'run.googleapis.com/container/cpu/utilizations',
  'run.googleapis.com/container/memory/utilizations',
  'run.googleapis.com/container/startup_latencies',
  'run.googleapis.com/container/max_request_concurrencies',
  'run.googleapis.com/request_count',
  'run.googleapis.com/request_latencies',
  'firestore.googleapis.com/document/read_count',
  'firestore.googleapis.com/document/write_count',
  'firestore.googleapis.com/document/delete_count',
]);

// The journal retains1,400 total slots, partitioned into750 work/650 cleanup.
// Only cryptographically linked existing escrow reservations are cleanup;
// unknown/unclassified requests conservatively count as work.
export function capacityWorkManagementPort(port) {
  return {
    request(request) {
      const summary = port.summary();
      check((summary.workRequests ?? summary.requests) < 750, 'capacity-management-cleanup-reserve');
      return port.request(request);
    },
    summary: () => port.summary(), resources: () => port.resources(),
    registerSource: (...args) => port.registerSource(...args),
  };
}

export function capacityMetricRequest(type, start, end) {
  check(capacityMetricTypes.includes(type) && Number.isFinite(start) && end > start, 'capacity-metric-scope-required');
  const run = type.startsWith('run.');
  const services = capacityEndpoints.map(name => `"${name.toLowerCase()}"`).join(',');
  const filter = `metric.type="${type}" AND resource.labels.project_id="${p}"` +
    (run ? ` AND resource.type="cloud_run_revision" AND resource.labels.location="europe-west3" AND resource.labels.service_name=one_of(${services})` : ' AND resource.type="firestore_instance"');
  return `/v3/projects/${p}/timeSeries?` + new URLSearchParams({ filter,
    'interval.startTime': new Date(start).toISOString(), 'interval.endTime': new Date(end).toISOString(),
    view: 'FULL', pageSize: '50' });
}

// Preserve distributions; never average server percentiles. API reachability is
// separate from point freshness: Cloud Run samples/exports can lag by minutes.
export function capacityMetricSnapshot(type, response, checkedAt) {
  check(response?.status === 200 && response.data && !Array.isArray(response.data) &&
    Array.isArray(response.data.timeSeries ?? []), 'capacity-metrics-unavailable');
  const series = response.data.timeSeries ?? [];
  for (const row of series) {
    check(row.metric?.type === type && row.resource?.labels?.project_id === p, 'capacity-metric-foreign-series');
    if (type.startsWith('run.')) check(row.resource.type === 'cloud_run_revision' && row.resource.labels.location === 'europe-west3' &&
      capacityEndpoints.some(name => name.toLowerCase() === row.resource.labels.service_name), 'capacity-metric-foreign-service');
    else check(row.resource.type === 'firestore_instance', 'capacity-metric-foreign-resource');
  }
  const ends = series.flatMap(row => (row.points ?? []).map(point => Date.parse(point.interval?.endTime))).filter(Number.isFinite);
  return { type, checkedAt, newestPointAt: ends.length ? Math.max(...ends) : null,
    empty: series.length === 0, truncated: Boolean(response.data.nextPageToken), series };
}

export function createCapacitySupervisor(manifest, { bank, port, file, stopFile, registry, preflightRecovery = null,
  clock = () => Date.now(), stop = () => {}, diagnostics } = {}) {
  check(diagnostics === undefined || manifest.v === 2 && manifest.mock === true && isCapacityTimingDiagnostics(diagnostics),
    'capacity-supervisor-local-diagnostics-required');
  check(bank.manifest.digest === manifest.digest && port && file && stopFile, 'capacity-supervisor-binding');
  const prior = existsSync(file) ? readCapacityCheckpoint(file) : null;
  const recovered = prior?.stopped === true && preflightRecovery?.priorSupervisionDigest === hash(prior) &&
    bank.state.preflightRecovery?.proofDigest === preflightRecovery.digest;
  check(!prior || prior.digest === manifest.digest && (!prior.stopped || recovered) && Number.isSafeInteger(prior.counter), 'capacity-supervisor-restart-mismatch');
  const startedAt = recovered ? clock() : prior?.startedAt ?? clock(), samples = prior?.samples ?? [], metrics = prior?.metrics ?? [], controller = new AbortController();
  let lastApiAt = null, lastRequestAt = prior?.lastRequestAt ?? null, stopped = false, closed = false, reason = null,
    counter = prior?.counter ?? 0, metricIndex = prior?.metricIndex ?? 0;
  let timingObservationFailures = 0;
  let polling = null, refreshing = false, timer = null, nextPollAt = clock(), lastTick = clock(), priorCpu = process.cpuUsage();
  const observedAge = at => lastApiAt === null ? null : typeof at === 'number' && typeof lastApiAt === 'number' ? at - lastApiAt : NaN;
  function observe(kind, fields) {
    // Invalid observation clocks must not obstruct the original control path.
    // Keep their absence explicit rather than clamping time or refreshing age.
    if (Object.values(fields).some(value => value !== null &&
      (typeof value !== 'number' || !Number.isFinite(value) || value < 0))) { timingObservationFailures++; return; }
    try { diagnostics.record(kind, fields); }
    catch (error) {
      if (!(error instanceof TypeError) || error.message !== 'capacity-timing-diagnostic-record') throw error;
      timingObservationFailures++;
    }
  }
  const persist = () => writeCapacityCheckpoint(file, { digest: manifest.digest, startedAt, lastApiAt, lastRequestAt,
    stopped, reason, counter, metricIndex, samples, metrics,
    ...(recovered ? { priorStoppedEvidenceDigest: preflightRecovery.priorSupervisionDigest } : {}) });
  function halt(cause) {
    if (stopped || closed) return;
    if (diagnostics) { const at = clock(); observe('supervisor-stop',
      { at, lastApiAt, ageMs: observedAge(at) }); }
    stopped = true; reason = cause; controller.abort(); bank.stop(cause); persist(); stop(cause);
  }
  function healthy() {
    if (closed || stopped) return false;
    if (existsSync(stopFile)) { halt('manual-stop-file'); return false; }
    if (lastApiAt === null || clock() - lastApiAt >= manifest.limits.oversightMs) { halt('metrics-oversight-lost'); return false; }
    return true;
  }
  async function poll(dueAt = null) {
    const type = capacityMetricTypes[metricIndex++ % capacityMetricTypes.length], id = 'metrics/' + counter++;
    const pollCounter = counter;
    const reservation = bank.reserve({ id, endpoint: 'operator.inspect', fingerprint: hash({ type, id }), bucket: 'lifecycle', retryable: false });
    check(!reservation.done, 'capacity-metric-id-replayed'); persist();
    try {
      const now = clock();
      if (diagnostics) { const at = clock(); observe('poll-start',
        { at, dueAt, lastApiAt, ageMs: observedAge(at), counter: pollCounter }); }
      const result = await port.request({ id, api: 'monitoring', path: capacityMetricRequest(type, Math.min(startedAt - 300000, now - 1), now) });
      if (diagnostics) { const at = clock(); observe('poll-end',
        { at, dueAt, lastApiAt, ageMs: observedAge(at), counter: pollCounter }); }
      metrics.push(capacityMetricSnapshot(type, result, clock()));
      lastApiAt = clock(); bank.settle(id, 'done', hash(metrics.at(-1))); persist();
    } catch (error) { bank.settle(id, 'uncertain'); halt('metrics-poll-failed'); throw error; }
  }
  return {
    // Prime all types before workload; empty series are explicitly retained.
    async start() {
      check(!timer && !closed && !stopped && lastApiAt === null, 'capacity-supervisor-already-started');
      for (let i = 0; i < capacityMetricTypes.length; i++) {
        check(!existsSync(stopFile), 'capacity-manual-stop'); bank.heartbeat(); await poll();
      }
      lastTick = clock(); nextPollAt = clock() + 20000;
      timer = setInterval(() => this.tick(), 1000); persist();
    },
    tick() {
      try {
        if (diagnostics) { const at = clock(); observe('tick',
          { at, dueAt: lastTick + 1000, lastApiAt, ageMs: observedAge(at), lastTick }); }
        if (!healthy()) return;
        bank.heartbeat(); const now = clock(), cpu = process.cpuUsage(priorCpu); priorCpu = process.cpuUsage();
        samples.push({ at: now, eventLoopLagMs: Math.max(0, now - lastTick - 1000), rssBytes: process.memoryUsage().rss,
          cpuUserMicros: cpu.user, cpuSystemMicros: cpu.system }); lastTick = now;
        if (!polling && !refreshing && now >= nextPollAt) {
          const dueAt = nextPollAt;
          nextPollAt = now + 20000;
          polling = poll(dueAt).catch(() => {}).finally(() => { polling = null; });
        }
      } catch { halt('supervisor-failed'); }
    },
    beforeAttempt(action) { check(healthy(), 'capacity-oversight-unavailable'); bank.check(); registry?.record(action); },
    onTransport(event) { lastRequestAt = event.completedAt; },
    async refreshAll() {
      check(healthy() && !refreshing, 'capacity-oversight-unavailable'); refreshing = true;
      try {
        if (polling) await polling;
        for (let i = 0; i < capacityMetricTypes.length; i++) { check(healthy(), 'capacity-oversight-unavailable'); bank.heartbeat(); await poll(); }
      } finally { refreshing = false; nextPollAt = clock() + 20000; }
    },
    healthy,
    signal: controller.signal,
    lastRequestAt: () => lastRequestAt,
    summary: () => ({ digest: manifest.digest, stopped, reason, lastApiAt, lastRequestAt,
      metricPolls: metrics.length, truncatedPolls: metrics.filter(row => row.truncated).length, processSamples: samples.length,
      ...(diagnostics ? { timingObservationFailures } : {}) }),
    async close() { if (closed) return; if (timer) clearInterval(timer); closed = true; controller.abort(); if (polling) await polling; persist(); },
  };
}

export async function waitCapacityRecovery(manifest, { bank, oversight, lastRequestAt, signal,
  clock = () => Date.now(), wait = ms => new Promise(ok => setTimeout(ok, ms)) }) {
  const start = bank.state.scheduleStartedAt;
  check(Number.isFinite(start), 'capacity-recovery-without-schedule');
  let until;
  do {
    check(!signal?.aborted && oversight() === true, 'capacity-recovery-oversight-lost');
    bank.check(); bank.heartbeat();
    until = Math.max(start + manifest.schedule.rampMs + manifest.schedule.steadyMs + manifest.schedule.recoveryMs,
      (lastRequestAt() ?? start) + manifest.schedule.recoveryMs);
    if (clock() < until) await wait(Math.min(1000, until - clock()));
  } while (clock() < until);
  return { recoveryObservedUntil: clock(), requiredUntil: until, bankCompleted: false };
}

// Firestore counters can arrive later than the recovery interval. Keep the
// same heartbeat/STOP/budget while waiting, then read all metric types once.
export async function finishCapacityMeasurements({ manifest, bank, supervisor, signal,
  clock = () => Date.now(), wait = ms => new Promise(ok => setTimeout(ok, ms)) }) {
  const until = Math.max(clock(), (supervisor.lastRequestAt() ?? clock()) + 240000);
  while (clock() < until) {
    check(!signal?.aborted && supervisor.healthy(), 'capacity-final-metrics-oversight-lost'); bank.check(); bank.heartbeat();
    await wait(Math.min(1000, until - clock()));
  }
  check(!signal?.aborted && supervisor.healthy(), 'capacity-final-metrics-oversight-lost');
  await supervisor.refreshAll();
  return { manifestDigest: manifest.digest, checkedAt: clock(), exportDelayObservedUntil: until,
    completeSeriesNotAssumed: true, actualInvoiceVerified: false };
}
