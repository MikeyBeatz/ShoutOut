// Read-only preparation waits. A retry never invokes a deploy or Auth/DB write.
import {registrationGuardReadFailure} from './registration_guard_workers.mjs';
import {registrationTransitionDigest as digest} from './registration_guard_transition.mjs';
const fail = reason => {throw Error('registration-preparation-' + reason);};
export function assertRegistrationGuardClientReadiness(window, now, required = true) {
  const {plan, clientReadyAt} = window;
  if (!Object.hasOwn(window, 'clientReadyAt') || !Number.isSafeInteger(now) || now < plan.createdAt || now >= plan.expiresAt ||
      clientReadyAt === null && required || clientReadyAt !== null && (!Number.isSafeInteger(clientReadyAt) || clientReadyAt < plan.createdAt || clientReadyAt > now)) fail('client-not-ready');
  return true;
}
export function createRegistrationGuardReadWait({expiresAt, check, clock = Date.now,
  pause = ms => new Promise(resolve => setTimeout(resolve, ms)), observe = async () => {}}) {
  if (!Number.isSafeInteger(expiresAt) || typeof check !== 'function') fail('arguments');
  let retries = 0, last = clock();
  const current = async () => {
    const now = clock();if (!Number.isSafeInteger(now) || now < last || now >= expiresAt) fail('expired-or-clock');
    last = now;await check();if (clock() < now || clock() >= expiresAt) fail('expired-or-clock');
  };
  const wait = async delay => {
    await current();if (!Number.isSafeInteger(delay) || delay < 0 || clock() + delay >= expiresAt) fail('read-wait-exceeds-window');
    await pause(delay);await current();
  };
  return {wait, async read(operation) {
    if (typeof operation !== 'function') fail('read-operation');
    for (;;) {
      await current();
      try {const result = await operation();await current();return result;} catch (error) {
        const failure = registrationGuardReadFailure(error);
        if (!failure || retries >= 2) throw error;
        const delay = Math.max([30000, 60000][retries], failure.retryAfterMs ?? 0);retries++;
        await observe({event: 'read-retry', attempt: retries, delayMs: delay, ...failure});
        await wait(delay);
      }
    }
  }};
}
export async function waitRegistrationGuardWorkers({inspect, maintenance, wait, plan}) {
  let proof;
  for (;;) {
    try {proof = await wait.read(inspect);break;} catch (error) {
      // Only unsettled traffic/drain is a waiting state; malformed or foreign
      // sources, revisions and IAM remain immediate failures.
      if (!['b4-drain-traffic-not-settled', 'b4-drain-old-infrastructure-not-retired'].includes(error?.message)) throw error;
      await wait.wait(20000);
    }
  }
  // The full source/IAM proof stays fixed while waiting for one revision's log.
  // The controller repeats the full proof before every subsequent activation.
  const revision = proof.workers.find(row => row.name === 'resumeAccountDeletionJobsDev')?.revision;
  if (typeof revision !== 'string') fail('maintenance-revision');
  for (;;) {
    const tick = await wait.read(() => maintenance(revision));
    if (tick.observed) return makeRegistrationGuardWorkerReadiness({plan, proof, tick});
    await wait.wait(20000);
  }
}
export function makeRegistrationGuardWorkerReadiness({plan, proof, tick}) {
  const body = {version: 1, planDigest: plan.digest, workerDigest: proof.digest, maintenance: tick};
  const result = {...body, digest: digest(body)};assertRegistrationGuardWorkerReadiness(result, plan, proof);return result;
}
export function assertRegistrationGuardWorkerReadiness(row, plan, proof) {
  const {digest: hash, ...body} = row ?? {}, tick = body.maintenance;
  const {digest: proofHash, ...proofBody} = proof ?? {};
  const revision = proof?.workers?.find(worker => worker.name === 'resumeAccountDeletionJobsDev')?.revision;
  if (Object.keys(body).sort().join(',') !== 'maintenance,planDigest,version,workerDigest' || body.version !== 1 || hash !== digest(body) ||
      proofHash !== digest(proofBody) || proof?.planDigest !== plan.digest || proof.ready !== true || body.planDigest !== plan.digest || body.workerDigest !== proofHash ||
      !tick || Object.keys(tick).sort().join(',') !== 'observed,planDigest,removed,revision,scanned,timestamp,workBudget' ||
      tick.observed !== true || tick.planDigest !== plan.digest || tick.revision !== revision || Date.parse(tick.timestamp) < plan.createdAt ||
      !Number.isFinite(Date.parse(tick.timestamp)) || tick.workBudget !== 16 ||
      !['scanned', 'removed'].every(key => Number.isSafeInteger(tick[key]) && tick[key] >= 0 && tick[key] <= 16) || tick.removed > tick.scanned) fail('worker-readiness-drift');
  return true;
}
