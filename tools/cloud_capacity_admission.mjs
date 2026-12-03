// Deterministic local arithmetic only. An admitted plan is neither cloud
// authorization nor a promise that all possible retries fit or will succeed.
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { capacitySchedule, validateCapacityManifest, verifyCapacityDigest, digestCapacity,
  requireCapacity as check, unitNames } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { freezeCapacityAppendRows, isCapacityAppendImmutableRow } from './cloud_capacity_append_store.mjs';

const phases = ['bootstrap', 'preparation', 'seededReadiness', 'recovery'];
const identityNames = ['sign', 'signin', 'lookup', 'refresh', 'appcheck'];
const timeNames = ['preparationMs', 'seedWorkMs', 'seededReadinessMs', 'retryMs', 'cleanupMs'];
const count = n => Number.isSafeInteger(n) && n >= 0;
const shape = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join() === [...names].sort().join();
function exact(value, names, reason) { check(shape(value, names), reason); }
function numbers(value, names, reason) { exact(value, names, reason); check(Object.values(value).every(count), reason); }
function sum(values) {
  const result = values.reduce((a, b) => a + b, 0); check(count(result), 'capacity-admission-unsafe-arithmetic'); return result;
}
function basis(manifest) {
  const value = structuredClone(manifest); delete value.digest; delete value.run.admissionDigest;
  return hash(value);
}

export function createCapacityAdmission(manifest, input) {
  validateCapacityManifest(manifest);
  check(manifest.v === 2 && manifest.run && manifest.sessions === 100 && manifest.bounds &&
    manifest.limits.durationMs === 1800000 && manifest.limits.costMicros === 330000000,
  'capacity-admission-v2-run-required');
  exact(input, ['work', 'identity', 'retry', 'time'], 'capacity-admission-plan-shape');
  exact(input.work, phases, 'capacity-admission-work-phases');
  for (const phase of phases) numbers(input.work[phase], ['install', 'inspect'], 'capacity-admission-work-counts');
  for (const phase of phases.filter(p => p !== 'recovery')) check(sum(Object.values(input.work[phase])) > 0,
    'capacity-admission-missing-work-phase');
  numbers(input.identity, identityNames, 'capacity-admission-identity-counts');
  for (const name of ['sign', 'signin', 'lookup']) check(input.identity[name] >= manifest.sessions,
    'capacity-admission-incomplete-identity');
  check(input.identity.appcheck >= 1, 'capacity-admission-appcheck-required');
  exact(input.retry, ['seed', 'measured'], 'capacity-admission-retry-shape');
  check(count(input.retry.seed), 'capacity-admission-retry-counts');
  numbers(input.retry.measured, capacityEndpoints, 'capacity-admission-retry-counts');
  numbers(input.time, timeNames, 'capacity-admission-time-budgets');
  for (const name of timeNames.filter(n => n !== 'retryMs')) check(input.time[name] > 0, 'capacity-admission-time-budgets');
  const retryAttempts = sum([input.retry.seed, ...Object.values(input.retry.measured)]);
  check((retryAttempts > 0) === (input.time.retryMs > 0), 'capacity-admission-retry-time-required');

  const schedule = capacitySchedule(manifest), offered = Object.fromEntries(capacityEndpoints.map(e => [e, 0]));
  for (const event of schedule) offered[event.endpoint]++;
  check(schedule.length === 2113 && manifest.resources.initialShouts === 200 && manifest.limits.perAction === 3,
    'capacity-admission-scenario-changed');
  check(input.retry.seed <= 200 * (manifest.limits.perAction - 1) && capacityEndpoints.every(endpoint =>
    input.retry.measured[endpoint] <= offered[endpoint] * (manifest.limits.perAction - 1)), 'capacity-admission-per-action-retries');
  const scheduledMs = sum([manifest.schedule.rampMs, manifest.schedule.steadyMs, manifest.schedule.recoveryMs]);
  check(scheduledMs === 840000, 'capacity-admission-scenario-changed');
  // The existing seed gap and final export allowance are real work-window
  // consumers. Cleanup stays financed after STOP, outside the work deadline.
  const workMs = sum([input.time.preparationMs, input.time.seedWorkMs, 120000, input.time.seededReadinessMs,
    scheduledMs, 240000, input.time.retryMs]);
  check(workMs <= manifest.limits.durationMs && sum([workMs, input.time.cleanupMs]) <= 3600000,
    'capacity-admission-time-does-not-fit');
  // Includes initial10, at most one poll per20s, and final10. Recovery uses
  // these same work-management slots, never an additional750-slot allowance.
  const monitoring = { initial: 10, periodic: Math.ceil(workMs / 20000), final: 10 };
  const workManagement = sum([...phases.flatMap(p => Object.values(input.work[p])), ...Object.values(monitoring)]);
  check(workManagement <= 750, 'capacity-admission-management-does-not-fit');

  const totals = Object.fromEntries(['attempts', 'measureAttempts', 'lifecycleAttempts', ...unitNames].map(k => [k, 0]));
  const endpointAttempts = { measure: Object.fromEntries(capacityEndpoints.map(e => [e, 0])), lifecycle: {} };
  const groups = [];
  const add = (phase, bucket, endpoint, attempts) => {
    if (!attempts) return;
    const units = Object.fromEntries(unitNames.map(key => {
      const value = manifest.bounds[endpoint][key] * attempts;
      check(count(value), 'capacity-admission-unsafe-arithmetic'); return [key, value];
    }));
    totals.attempts = sum([totals.attempts, attempts]);
    totals[bucket + 'Attempts'] = sum([totals[bucket + 'Attempts'], attempts]);
    for (const key of unitNames) totals[key] = sum([totals[key], units[key]]);
    endpointAttempts[bucket][endpoint] = sum([endpointAttempts[bucket][endpoint] ?? 0, attempts]);
    groups.push({ phase, bucket, endpoint, attempts, units });
  };
  for (const endpoint of capacityEndpoints) {
    add('measured-base', 'measure', endpoint, offered[endpoint]);
    add('measured-retry', 'measure', endpoint, input.retry.measured[endpoint]);
  }
  add('seed-base', 'lifecycle', 'createShout', 200);
  add('seed-retry', 'lifecycle', 'createShout', input.retry.seed);
  add('cleanup-preallocated', 'lifecycle', 'operator.cleanup', 650);
  for (const phase of phases) for (const operation of ['install', 'inspect'])
    add(phase, 'lifecycle', 'operator.' + operation, input.work[phase][operation]);
  add('monitoring-shared', 'lifecycle', 'operator.inspect', sum(Object.values(monitoring)));
  for (const name of identityNames) add('identity', 'lifecycle', name === 'appcheck' ? 'appcheck.exchange' : 'auth.' + name,
    input.identity[name]);
  const exceeded = Object.entries(totals).filter(([key, n]) => n > manifest.limits[key]);
  check(exceeded.length === 0, 'capacity-admission-counters-do-not-fit');
  return digestCapacity({ v: 1, kind: 'capacity-offline-admission', manifestBasisDigest: basis(manifest),
    runId: manifest.run.id, campaignDigest: manifest.run.campaignDigest, plan: structuredClone(input),
    initialPublications: 200, seedConcurrency: 1, offeredMeasuredActions: 2113, offeredByEndpoint: offered,
    retryAttempts, workManagement, monitoring, cleanupSlots: 650,
    time: { workMs, scheduledMs, seedGapMs: 120000, finalExportAllowanceMs: 240000, cleanupMs: input.time.cleanupMs,
      workClockResets: 0, cleanupFinancedAfterStop: true },
    totals, endpointAttempts, groups, admitted: true, executionAllowed: false, cloudCapacityVerified: false,
    assumptions: { runtimeMustEnforceCountsAndPhaseTimes: true, allThreeAttemptsNotGuaranteed: true,
      phaseBudgetsAreNotLatencyPromises: true, physicalCloudOrBillingVerified: false } });
}

export function validateCapacityAdmission(report, manifest) {
  verifyCapacityDigest(report);
  check(report?.digest === manifest?.run?.admissionDigest, 'capacity-admission-manifest-binding');
  const expected = createCapacityAdmission(manifest, report.plan);
  check(expected.digest === report.digest, 'capacity-admission-changed'); return report;
}

const runtimePhases = ['preparation', 'seed', 'seededReadiness', 'measuring', 'recovery', 'finalExport', 'cleanup'];
const groupKey = row => [row.phase, row.bucket, row.endpoint].join('|');

/** Durable local request/time fence. Call BEFORE campaign/bank charging and
 * sending. A failed later charge does not refund this conservative allowance.
 * Existing DONE operations skip reserve entirely; actual retries supply the
 * next bank attempt. save() must persist the snapshot before returning. */
export function createCapacityAdmissionFence(report, manifest, { startedAt, now = () => Date.now(), state = null,
  save = () => {}, immutableRows = false } = {}) {
  validateCapacityAdmission(report, manifest);
  check(typeof immutableRows === 'boolean', 'capacity-admission-immutable-mode');
  check(count(startedAt), 'capacity-admission-clock-required');
  let value = state ? structuredClone(state) : { v: 1, digest: report.digest, startedAt,
    phase: 'preparation', phaseStartedAt: startedAt, checkedAt: startedAt,
    elapsed: Object.fromEntries(runtimePhases.map(p => [p, 0])), requests: {} };
  check(value?.v === 1 && value.digest === report.digest && value.startedAt === startedAt &&
    runtimePhases.includes(value.phase) && count(value.phaseStartedAt) && count(value.checkedAt) &&
    value.phaseStartedAt >= startedAt && value.checkedAt >= value.phaseStartedAt &&
    shape(value.elapsed, runtimePhases) && Object.values(value.elapsed).every(count) &&
    value.requests && typeof value.requests === 'object' && !Array.isArray(value.requests), 'capacity-admission-runtime-state');
  check(sum(Object.values(value.elapsed)) === value.phaseStartedAt - startedAt &&
    runtimePhases.filter(p => runtimePhases.indexOf(p) > runtimePhases.indexOf(value.phase)).every(p => value.elapsed[p] === 0),
  'capacity-admission-runtime-clock-state');
  const capacity = new Map(report.groups.map(row => [groupKey(row), row.attempts]));
  const offers = new Map(capacitySchedule(manifest).map(row => [row.id, row.endpoint]));
  const used = new Map();
  const route = (row, phase) => {
    const { id, bucket, endpoint, attempt } = row;
    check(typeof id === 'string' && /^[A-Za-z0-9:/_-]{1,128}$/.test(id) &&
      ['measure', 'lifecycle'].includes(bucket) && count(attempt) && attempt >= 1 && attempt <= manifest.limits.perAction,
    'capacity-admission-request-required');
    if (bucket === 'measure') {
      check(phase === 'measuring' && offers.get(id) === endpoint, 'capacity-admission-request-phase');
      return groupKey({ phase: attempt === 1 ? 'measured-base' : 'measured-retry', bucket, endpoint });
    }
    if (/^cleanup\/[0-9]+$/.test(id)) {
      check(/^cleanup\/(?:0|[1-9][0-9]{0,2})$/.test(id) && Number(id.slice(8)) < report.cleanupSlots &&
        endpoint === 'operator.cleanup' && attempt === 1, 'capacity-admission-request-phase');
      return groupKey({ phase: 'cleanup-preallocated', bucket, endpoint });
    }
    check(phase !== 'cleanup', 'capacity-admission-cleanup-only');
    let category;
    if (/^seed\/[01]\/(?:0|[1-9][0-9]?)$/.test(id) && endpoint === 'createShout' && phase === 'seed')
      category = attempt === 1 ? 'seed-base' : 'seed-retry';
    else if (/^identity\/[0-9]+$/.test(id) && ['auth.sign', 'auth.signin', 'auth.lookup', 'auth.refresh', 'appcheck.exchange'].includes(endpoint))
      category = 'identity';
    else if (/^metrics\/[0-9]+$/.test(id) && endpoint === 'operator.inspect') category = 'monitoring-shared';
    else if (/^management\/prior\/[0-9]+$/.test(id) && ['operator.install', 'operator.inspect'].includes(endpoint) && phase === 'preparation')
      category = 'bootstrap';
    else if (/^management\/live\/[a-f0-9]{64}$/.test(id) && ['operator.install', 'operator.inspect'].includes(endpoint) &&
      ['preparation', 'seededReadiness', 'recovery'].includes(phase)) category = phase;
    check(category, 'capacity-admission-request-unplanned');
    return groupKey({ phase: category, bucket, endpoint });
  };
  for (const [key, row] of Object.entries(value.requests)) {
    check(runtimePhases.includes(row.phase) && key === hash({ id: row.id, attempt: row.attempt }) &&
      row.group === route(row, row.phase), 'capacity-admission-runtime-reservations');
    used.set(row.group, (used.get(row.group) ?? 0) + 1);
    check((used.get(row.group) ?? 0) <= (capacity.get(row.group) ?? 0), 'capacity-admission-runtime-reservations');
    if (row.attempt > 1) {
      const prior = value.requests[hash({ id: row.id, attempt: row.attempt - 1 })];
      check(prior?.endpoint === row.endpoint && prior?.bucket === row.bucket, 'capacity-admission-runtime-reservations');
    }
  }
  // Only successful writes establish a clean in-memory snapshot. A failed
  // save may have changed checkedAt (or a reservation/phase) already, so the
  // next same-clock check must retry rather than treating it as durable.
  let persisted = false;
  const persist = () => {
    persisted = false;
    if (!immutableRows) save(structuredClone(value));
    else {
      // Private immutable leaf rows may be shared; headers/maps and every
      // mutable or nested row retain their independent snapshot boundary.
      freezeCapacityAppendRows({ admissionState: value }, 'bank');
      const requests = Object.fromEntries(Object.entries(value.requests).map(([key, row]) =>
        [key, isCapacityAppendImmutableRow(row) ? row : structuredClone(row)]));
      save({ ...value, elapsed: { ...value.elapsed }, requests });
    }
    persisted = true;
  };
  const at = () => {
    const time = now(); check(count(time) && time >= value.checkedAt, 'capacity-admission-clock-regressed'); return time;
  };
  function checkTime(time) {
    const elapsed = { ...value.elapsed, [value.phase]: value.elapsed[value.phase] + time - value.phaseStartedAt };
    if (value.phase === 'cleanup') return { cleanupOverdue: elapsed.cleanup > report.time.cleanupMs ||
      time - startedAt > report.time.workMs + report.time.cleanupMs, cleanupFinancedAfterStop: true };
    const pools = [[elapsed.preparation, report.plan.time.preparationMs],
      [elapsed.seed, report.plan.time.seedWorkMs + report.time.seedGapMs],
      [elapsed.seededReadiness, report.plan.time.seededReadinessMs],
      [elapsed.measuring + elapsed.recovery, report.time.scheduledMs],
      [elapsed.finalExport, report.time.finalExportAllowanceMs]];
    const extra = sum(pools.map(([spent, budget]) => Math.max(0, spent - budget)));
    check(time - startedAt <= report.time.workMs && time - startedAt < manifest.limits.durationMs &&
      extra <= report.plan.time.retryMs, 'capacity-admission-phase-time-exhausted');
    return { workElapsedMs: time - startedAt, retryTimeUsedMs: extra, cleanupOverdue: false };
  }
  // Loading does not refund counts or reset a phase/absolute deadline.
  // An expired work phase may be loaded for already-financed cleanup. Its
  // next work check/reservation still fails; only enter('cleanup') bypasses it.
  const openedAt = at(); if (!state) { checkTime(openedAt); persist(); }
  return {
    get phase() { return value.phase; },
    check() {
      const time = at(), result = checkTime(time), unchanged = time === value.checkedAt;
      value.checkedAt = time;
      if (!unchanged || !persisted) persist();
      return result;
    },
    enter(phase) {
      check(runtimePhases.includes(phase), 'capacity-admission-phase-required');
      const current = runtimePhases.indexOf(value.phase), next = runtimePhases.indexOf(phase), time = at();
      check(next === current || next === current + 1 || phase === 'cleanup', 'capacity-admission-phase-order');
      if (phase === 'measuring' && phase !== value.phase) check(
        Math.min(report.time.workMs, manifest.limits.durationMs) - (time - startedAt) >=
          report.time.scheduledMs + report.time.finalExportAllowanceMs,
      'capacity-admission-measurement-window-too-short');
      if (phase !== 'cleanup') checkTime(time);
      if (phase !== value.phase) {
        value.elapsed[value.phase] += time - value.phaseStartedAt;
        value.phase = phase; value.phaseStartedAt = time;
      }
      value.checkedAt = time; persist(); return checkTime(time);
    },
    reserve({ id, endpoint, bucket = 'measure', attempt = 1 }) {
      const time = at(); checkTime(time);
      if (value.phase === 'cleanup') check(/^cleanup\/[0-9]+$/.test(id ?? '') && endpoint === 'operator.cleanup' && bucket === 'lifecycle',
        'capacity-admission-cleanup-only');
      const key = hash({ id, attempt }), previous = value.requests[key];
      if (previous) {
        check(previous.id === id && previous.attempt === attempt && previous.endpoint === endpoint && previous.bucket === bucket,
          'capacity-admission-request-changed');
        check(previous.group === route({ id, endpoint, bucket, attempt }, value.phase), 'capacity-admission-request-phase');
        value.checkedAt = time; persist(); return { alreadyReserved: true };
      }
      const row = { id, endpoint, bucket, attempt, phase: value.phase };
      row.group = route(row, value.phase);
      if (attempt > 1) {
        const prior = value.requests[hash({ id, attempt: attempt - 1 })];
        check(prior?.endpoint === endpoint && prior?.bucket === bucket, 'capacity-admission-attempt-order');
      }
      check((used.get(row.group) ?? 0) < (capacity.get(row.group) ?? 0), 'capacity-admission-group-exhausted');
      used.set(row.group, (used.get(row.group) ?? 0) + 1); value.requests[key] = row; value.checkedAt = time;
      persist(); return { alreadyReserved: false };
    },
    reserveCleanupSlots() {
      // The fixed prefinanced group has no transport side effect. Validate
      // its complete old prefix and final allowance before changing memory;
      // one durable admission WAL then covers all650 original identities.
      const time = at(); checkTime(time);
      const additions = []; let missing = false;
      for (let slot = 0; slot < 650; slot++) {
        const id = 'cleanup/' + slot, key = hash({ id, attempt: 1 }), previous = value.requests[key];
        const row = { id, endpoint: 'operator.cleanup', bucket: 'lifecycle', attempt: 1, phase: value.phase };
        row.group = route(row, value.phase);
        if (previous) {
          check(!missing && previous.id === id && previous.attempt === 1 && previous.endpoint === row.endpoint &&
            previous.bucket === row.bucket && previous.group === row.group, 'capacity-admission-cleanup-prefix-conflict');
        } else { missing = true; additions.push([key, row]); }
      }
      const group = groupKey({ phase: 'cleanup-preallocated', bucket: 'lifecycle', endpoint: 'operator.cleanup' });
      check((used.get(group) ?? 0) + additions.length <= (capacity.get(group) ?? 0), 'capacity-admission-group-exhausted');
      if (additions.length) {
        used.set(group, (used.get(group) ?? 0) + additions.length);
        value.requests = { ...value.requests, ...Object.fromEntries(additions) };
      }
      const changed = time !== value.checkedAt; value.checkedAt = time;
      if (additions.length || changed || !persisted) persist();
      return { reserved: 650, newlyReserved: additions.length };
    },
    // This verifies the budgeted request trace, not server acknowledgments.
    // The stage must separately require successful bank settlements and the
    // real seeded-readiness/final-metric evidence before reporting completion.
    requireBaseComplete() {
      checkTime(at());
      check(value.phase === 'finalExport', 'capacity-admission-base-incomplete');
      const first = (id, endpoint, bucket, category) => {
        const row = value.requests[hash({ id, attempt: 1 })];
        return row?.endpoint === endpoint && row.bucket === bucket && row.group === groupKey({ phase: category, bucket, endpoint });
      };
      check([...offers].every(([id, endpoint]) => first(id, endpoint, 'measure', 'measured-base')) &&
        Array.from({ length: 200 }, (_, i) => first(`seed/${Math.floor(i / 100)}/${i % 100}`, 'createShout', 'lifecycle', 'seed-base')).every(Boolean) &&
        Array.from({ length: 650 }, (_, i) => first('cleanup/' + i, 'operator.cleanup', 'lifecycle', 'cleanup-preallocated')).every(Boolean),
      'capacity-admission-base-incomplete');
      const rows = Object.values(value.requests);
      for (const endpoint of ['auth.sign', 'auth.signin', 'auth.lookup']) check(rows.filter(row => row.group ===
        groupKey({ phase: 'identity', bucket: 'lifecycle', endpoint })).length >= 100, 'capacity-admission-base-incomplete');
      check(rows.some(row => row.group === groupKey({ phase: 'identity', bucket: 'lifecycle', endpoint: 'appcheck.exchange' })) &&
        rows.some(row => row.group.startsWith('bootstrap|')) &&
        rows.filter(row => row.group === groupKey({ phase: 'monitoring-shared', bucket: 'lifecycle', endpoint: 'operator.inspect' })).length >= 20 &&
        rows.filter(row => row.phase === 'finalExport' && row.group ===
          groupKey({ phase: 'monitoring-shared', bucket: 'lifecycle', endpoint: 'operator.inspect' })).length >= 10,
      'capacity-admission-base-incomplete');
      return { completeTrace: true, serverAcknowledgmentsVerified: false };
    },
    snapshot: () => structuredClone(value),
  };
}
