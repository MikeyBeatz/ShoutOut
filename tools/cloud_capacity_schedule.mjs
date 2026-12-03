import { requireCapacity as check, capacitySchedule } from './cloud_capacity_core.mjs';
import { setImmediate } from 'node:timers';
import { isCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

/** Fixed offered schedule with bounded concurrency. No closed-loop hiding of skipped load. */
export async function runCapacitySchedule(manifest, { bank, adapter, payload, viewerId, signal,
  clock = () => Date.now(), wait = ms => new Promise(ok => setTimeout(ok, ms)), oversight = () => true,
  schedule = capacitySchedule(manifest), finishBank = true, cooperativeLaunch = false, diagnostics } = {}) {
  check(typeof cooperativeLaunch === 'boolean', 'capacity-schedule-cooperative-option');
  check(!cooperativeLaunch || manifest.v === 2 && manifest.mock === true, 'capacity-schedule-cooperative-local-only');
  check(diagnostics === undefined || cooperativeLaunch && isCapacityTimingDiagnostics(diagnostics), 'capacity-schedule-diagnostics-required');
  const expected = capacitySchedule(manifest);
  check(JSON.stringify(schedule) === JSON.stringify(expected), 'capacity-schedule-changed');
  const start = bank.state.status === 'complete' ? bank.state.scheduleStartedAt : bank.startSchedule(clock());
  const states = new Map(), samples = [], work = new Set(); let stopped = false, fatal;
  for (const event of schedule) if (bank.state.operations[event.id]?.status === 'done') {
    states.set(event.id, 'done'); samples.push(bank.state.scheduleSamples[event.id] ?? {
      id: event.id, endpoint: event.endpoint, plannedAtMs: event.plannedAtMs, actualStartMs: null, elapsedMs: null,
      outcome: 'done', timingMissingAfterRestart: true });
  }
  const controller = new AbortController(), abort = () => { stopped = true; controller.abort(); bank.stop('manual-stop'); adapter.close(); };
  signal?.addEventListener('abort', abort); if (signal?.aborted) abort();
  const watch = setInterval(() => {
    try { if (oversight() !== true) { stopped = true; controller.abort(); bank.stop('oversight-lost'); adapter.close(); } else bank.heartbeat(); }
    catch (e) { fatal ??= e; stopped = true; controller.abort(); adapter.close(); }
  }, 1000);
  async function launch(event) {
    const at = clock(), actualStartMs = at - start;
    states.set(event.id, 'running');
    try {
      diagnostics?.record('launch', { at, plannedAtMs: event.plannedAtMs, actualStartMs, running: work.size + 1 });
      const data = await payload(event);
      await adapter.invoke({ id: event.id, endpoint: event.endpoint, data, viewer: viewerId(event.viewer), retryable: event.retryable }, controller.signal);
      states.set(event.id, 'done'); const sample = { id: event.id, endpoint: event.endpoint, plannedAtMs: event.plannedAtMs,
        actualStartMs, elapsedMs: clock() - start - actualStartMs, queueLagMs: Math.max(0, actualStartMs - event.plannedAtMs), outcome: 'done' };
      bank.recordSample(sample); samples.push(sample);
    } catch (e) {
      states.set(event.id, 'failed'); samples.push({ id: event.id, endpoint: event.endpoint, plannedAtMs: event.plannedAtMs, actualStartMs, outcome: 'failed' });
      fatal ??= e; stopped = true; controller.abort(); bank.stop('action-failed'); adapter.close();
    }
  }
  try {
    while (!stopped && states.size < schedule.length) {
      if (signal?.aborted) { abort(); break; }
      bank.check();
      if (oversight() !== true) { bank.stop('oversight-lost'); stopped = true; break; }
      const elapsed = clock() - start;
      diagnostics?.record('wave-start', { at: start + elapsed, elapsedMs: elapsed,
        dueCount: schedule.filter(event => event.plannedAtMs <= elapsed && !states.has(event.id) &&
          (!event.after || states.get(event.after) === 'done')).length, running: work.size });
      for (const event of schedule) {
        if (event.plannedAtMs > elapsed || states.has(event.id) || work.size >= manifest.limits.maxConcurrent ||
          event.after && states.get(event.after) !== 'done') continue;
        const promise = launch(event).finally(() => work.delete(promise)); work.add(promise);
        if (cooperativeLaunch) {
          // A genuine event-loop turn separates independent launches. The
          // adapter's synchronous reservation/charge/bank/ACK boundaries are
          // never split, and original offered times remain unchanged.
          diagnostics?.record('yield-start', { at: clock(), running: work.size });
          await new Promise(ok => setImmediate(ok));
          diagnostics?.record('yield-end', { at: clock(), running: work.size });
          if (signal?.aborted) { if (!stopped) abort(); break; }
          if (stopped) break;
          bank.check();
          if (oversight() !== true) { bank.stop('oversight-lost'); stopped = true; break; }
        }
      }
      if (states.size === schedule.length) break;
      await wait(10);
    }
    await Promise.allSettled([...work]);
    const complete = !stopped && samples.length === schedule.length && samples.every(s => s.outcome === 'done');
    if (complete && finishBank && bank.state.status !== 'complete') bank.complete(); else if (!complete) bank.stop('incomplete-schedule');
    return { kind: 'prepared-api-schedule-report', executionAllowed: false, cloudCapacityVerified: false,
      complete, offered: schedule.length, started: states.size, skipped: schedule.length - states.size, samples,
      timingMissingAfterRestart: samples.filter(s => s.timingMissingAfterRestart).length,
      failure: fatal ? 'capacity-schedule-stopped' : null, reservations: { ...bank.state.totals },
      transport: adapter.metrics() };
  } catch (error) {
    controller.abort(); adapter.close(); bank.stop('scheduler-failed'); await Promise.allSettled([...work]); throw error;
  } finally { clearInterval(watch); signal?.removeEventListener('abort', abort); }
}
