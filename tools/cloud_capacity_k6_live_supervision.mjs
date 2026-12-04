// Finite live100 oversight: one metrics request per20s, never retry a failure.
import { existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { capacityMetricTypes, capacityMetricRequest, capacityMetricSnapshot } from './cloud_capacity_supervision.mjs';
import { validateCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { validateCapacityK6LiveManagement } from './cloud_capacity_k6_live_management.mjs';
import { writeCapacityCheckpoint as write } from './cloud_capacity_runner.mjs';

const check = (ok, code) => { if (!ok) throw Error(code); };
export function createCapacityK6LiveSupervisor(cap, prepaid, management, { file, stopFile } = {}) {
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: cap.stage });
  validateCapacityK6LiveManagement(management, cap, prepaid);
  check(typeof file === 'string' && !existsSync(file) && typeof stopFile === 'string', 'capacity-live100-supervisor-fresh');
  const beganAt = Date.now(), beganMono = performance.now(), controller = new AbortController(), samples = [];
  let started = false, closed = false, failure = null, lastApiAt = null, timer = null, pending = null,
    priming = null, finalPending = null, finalStarted = false, nextPollAt = null, index = 0;
  const inFlight = new Set();
  const persist = () => write(file, { definitionDigest: cap.definitionDigest, source: cap.source,
    beganAt, lastApiAt, failure, closed, samples });
  const stop = reason => {
    if (failure || closed) return;
    failure = reason; controller.abort();
    try { prepaid.stop(reason); } catch { failure = 'capacity-live100-stop-write-unknown'; }
    try { persist(); } catch { failure = 'capacity-live100-supervision-write-unknown'; }
  };
  const healthy = () => {
    if (closed || failure) return false;
    try {
      validateCapacityK6LiveAuthorization(cap, prepaid, { stage: cap.stage });
      check(!existsSync(stopFile), 'capacity-live100-manual-stop');
      check(Date.now() - beganAt >= performance.now() - beganMono - 1000, 'capacity-live100-clock-regression');
      check(lastApiAt !== null && Date.now() - lastApiAt < 30000, 'capacity-live100-oversight-lost');
      return true;
    } catch (error) { stop(error.message); return false; }
  };
  const poll = async () => {
    check(!closed && !failure && !controller.signal.aborted, 'capacity-live100-supervisor-stopped');
    const type = capacityMetricTypes[index % capacityMetricTypes.length], id = 'live-monitor/' + index++;
    check(index <= 101, 'capacity-live100-monitor-slot-limit');
    const work = (async () => {
      const now = Date.now(), response = await management.request({ id, api: 'monitoring', method: 'GET',
        path: capacityMetricRequest(type, beganAt - 300000, now) });
      // A late successful response cannot revive oversight after STOP/close.
      validateCapacityK6LiveAuthorization(cap, prepaid, { stage: cap.stage });
      check(!closed && !failure && !controller.signal.aborted, 'capacity-live100-supervisor-stopped');
      check(Date.now() - beganAt >= performance.now() - beganMono - 1000, 'capacity-live100-clock-regression');
      check(lastApiAt === null || Date.now() - lastApiAt < 30000, 'capacity-live100-oversight-lost');
      samples.push(capacityMetricSnapshot(type, response, Date.now())); lastApiAt = Date.now(); persist();
    })();
    inFlight.add(work); return work.finally(() => inFlight.delete(work));
  };
  return {
    async start() {
      check(!started && !closed && !failure, 'capacity-live100-supervisor-once'); started = true;
      priming = (async () => { try { for (let i = 0; i < capacityMetricTypes.length; i++) {
        check(!existsSync(stopFile) && !controller.signal.aborted, 'capacity-live100-manual-stop'); await poll();
      } } catch (error) { stop('capacity-live100-metrics-prime-failed'); throw error; } })();
      try { await priming; } finally { priming = null; }
      check(!closed && !failure, 'capacity-live100-supervisor-stopped');
      nextPollAt = Date.now() + 20000;
      timer = setInterval(() => {
        if (!healthy() || pending || Date.now() < nextPollAt) return;
        nextPollAt = Date.now() + 20000;
        pending = poll().catch(() => stop('capacity-live100-metric-poll-failed')).finally(() => { pending = null; });
      }, 1000);
    },
    healthy, signal: controller.signal,
    summary: () => ({ beganAt, lastApiAt, metricPolls: samples.length, failure, closed,
      truncatedPolls: samples.filter(row => row.truncated).length, metricsAreInvoice: false }),
    async finalRead() {
      check(!finalStarted && healthy(), 'capacity-live100-final-read-once');
      finalStarted = true; clearInterval(timer); timer = null;
      finalPending = (async () => {
        if (pending) await pending;
        for (let i = 0; i < capacityMetricTypes.length; i++) { check(healthy(), 'capacity-live100-oversight-unavailable'); await poll(); }
      })();
      try { await finalPending; } catch (error) { stop('capacity-live100-final-metrics-failed'); throw error; }
      finally { finalPending = null; }
    },
    async close() { if (closed) return; clearInterval(timer); closed = true; controller.abort();
      await Promise.allSettled([...inFlight, ...[pending, priming, finalPending].filter(Boolean)]); persist(); },
  };
}
