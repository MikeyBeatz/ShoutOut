import { assertProductionDatabase, isProductionRuntimeProject } from './production_profile.js';
import { createRetentionRuntime } from './retention_runtime.js';
import { createModerationQueueHandlers } from './moderation_queue_runtime.js';
import { moderationQueueConfiguration } from './moderation_queue.js';
import { performance } from 'node:perf_hooks';
import { getStorage } from 'firebase-admin/storage';
import { runBusinessLogoMaintenance } from './business_logo_cleanup_adapter.js';
import { businessLogoMaintenanceEnabled } from './business_logo_runtime.js';
import { businessLogoStorage } from './business_logo_storage.js';
import { geographyConfiguration } from './geography_configuration.js';
import { runPreparedGeographyMaintenance } from './geography_host_runtime.js';
import { bugReportCleanupDevActive, runBugReportCleanup } from './bug_report_cleanup.js';
import { bugReportHostEnabled } from './bug_report_host.js';

// Approved DEV pilot. Keep the existing Scheduler identity and resource limits.
export const retentionScheduleOptions = Object.freeze({
  schedule: '* * * * *', timeZone: 'Etc/UTC', region: 'europe-west3',
  minInstances: 0, maxInstances: 1, concurrency: 1, memory: '256MiB',
  timeoutSeconds: 60, retryCount: 0,
});

export async function runScheduledRetention(db, {
  moderationQueueEnabled = moderationQueueConfiguration.enabled, logoEnabled = businessLogoMaintenanceEnabled,
  geographyEnabled = geographyConfiguration.enabled,
  bugReportsEnabled = bugReportHostEnabled(process.env, bugReportCleanupDevActive) && db?.projectId === 'shoutout-dev-46c81',
  clock = () => new Date(), monotonic = () => performance.now(),
  runRetention = (db, clock) => createRetentionRuntime(db, { enabled: true, clock }).run(),
  runModeration = (db, clock) => createModerationQueueHandlers(db, { enabled: true, clock }).maintenance(),
  runLogo = (db, options) => runBusinessLogoMaintenance(db,
    () => businessLogoStorage(getStorage().bucket(`${db.projectId}.firebasestorage.app`), db.projectId), options),
  runGeography = runPreparedGeographyMaintenance,
  runBugReports = (db, options) => runBugReportCleanup(db,
    () => getStorage().bucket(`${db.projectId}.firebasestorage.app`), options),
} = {}) {
  if (typeof moderationQueueEnabled !== 'boolean' || typeof logoEnabled !== 'boolean' || typeof geographyEnabled !== 'boolean' ||
      typeof bugReportsEnabled !== 'boolean' ||
      [clock, monotonic, runRetention, runModeration, runLogo, runGeography, runBugReports].some(f => typeof f !== 'function')) throw new Error('invalid-moderation-queue-cleanup-option');
  if (db?.projectId !== 'shoutout-dev-46c81' && !isProductionRuntimeProject(db?.projectId) &&
      !(db?.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080')) {
    throw new Error('retention-schedule-dev-target-required');
  }
  assertProductionDatabase(db);
  // Missing/off control is fail-closed. Never fall back to the old receipt runner.
  const started = monotonic();
  if (!Number.isFinite(started)) throw Error('invalid-retention-elapsed-clock');
  let result = await runRetention(db, clock);
  if (!['checked', 'interrupted'].includes(result.state)) return result;
  if (moderationQueueEnabled) {
    try {
      const queue = await runModeration(db, clock);
      result = { ...result, moderationQueue: { state: 'checked', ...queue } };
    } catch (error) {
      return { ...result, state: 'interrupted', moderationQueue: { state: 'failed', needsReview: error?.code === 'failed-precondition' } };
    }
  }
  if (result.state !== 'checked') return result;
  let elapsed = monotonic() - started;
  // Preserve at least 15 s of the existing 60 s Function deadline. The logo
  // runner retains its own 5 s between-step budget and durable checkpoint.
  if (logoEnabled && (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= 45000)) return {
    ...result, logo: { status: 'deferred-budget', examined: 0, needsContinuation: true },
    ...(geographyEnabled ? { geography: { status: 'deferred-budget', steps: 0, needsContinuation: true } } : {}),
    ...(bugReportsEnabled ? { bugReports: { status: 'deferred-budget', examined: 0, needsContinuation: true } } : {}),
  };
  if (logoEnabled) {
    try { result = { ...result, logo: await runLogo(db, { enabled: true, clock, monotonic }) }; }
    catch (error) { return { ...result, state: 'interrupted', logo: { status: 'failed', needsReview: error?.code === 'failed-precondition' } }; }
  }
  if (!geographyEnabled && !bugReportsEnabled) return result;
  elapsed = monotonic() - started;
  // Admit the existing ten-second soft runner only before 35 s. It shares
  // that allowance with cleanup; do not append two independent ten-second phases.
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= 35000) return {
    ...result,
    ...(geographyEnabled ? { geography: { status: 'deferred-budget', steps: 0, needsContinuation: true } } : {}),
    ...(bugReportsEnabled ? { bugReports: { status: 'deferred-budget', examined: 0, needsContinuation: true } } : {}),
  };
  if (geographyEnabled) {
    try { result = { ...result, geography: await runGeography(db, { enabled: true, clock, monotonic,
      workMillis: bugReportsEnabled ? 5000 : 10000 }) }; }
    catch { return { ...result, state: 'interrupted', geography: { status: 'failed', needsReview: true } }; }
  }
  if (!bugReportsEnabled) return result;
  const spent = monotonic() - started - elapsed;
  if (!Number.isFinite(spent) || spent < 0 || spent >= 10000) return {
    ...result, bugReports: { status: 'deferred-budget', examined: 0, needsContinuation: true },
  };
  try {
    result = { ...result, bugReports: await runBugReports(db, { enabled: true, clock, monotonic, workMillis: 10000 - spent }) };
    if (result.bugReports.needsReview) result.state = 'interrupted';
    return result;
  } catch {
    return { ...result, state: 'interrupted', bugReports: { status: 'failed', needsReview: true, needsContinuation: true } };
  }
}

export function retentionLogSummary(result) {
  const summary = { message: 'retention-maintenance', severity: 'INFO' };
  function state(value, allowed) {
    const name = allowed.includes(value) ? value : 'unknown';
    if (['unknown', 'interrupted', 'failed', 'lease-lost'].includes(name)) summary.severity = 'WARNING';
    return name;
  }
  function counts(phase, keys) {
    const fields = {};
    for (const key of keys) {
      const n = phase[key];
      if (n === undefined) fields[key] = 0;
      else if (Number.isSafeInteger(n) && n >= 0) fields[key] = n;
      else { fields[key] = 0; summary.severity = 'WARNING'; }
    }
    // Receipt/read checkpoints retain skipped counts through the cooldown.
    // Keep needsReview visible, but do not alert again on an empty poll.
    const previousSkip = 'skipped' in fields && ['idle', 'busy'].includes(phase.state) &&
      Object.values(fields).every(value => value === 0);
    if (fields.failed || fields.skipped || (phase.needsReview && !previousSkip)) summary.severity = 'WARNING';
    return fields;
  }
  summary.state = state(result.state, ['off', 'disabled', 'paused', 'checked', 'interrupted']);
  summary.controlReads = counts(result, ['controlReads']).controlReads;
  if (result.reason === 'missing-or-invalid-control') {
    summary.reason = result.reason;
    summary.severity = 'WARNING';
  }
  for (const kind of ['receipts', 'reads']) {
    const phase = result.phases?.[kind];
    if (!phase) continue;
    summary[kind] = { state: state(phase.state, ['busy', 'idle', 'complete', 'yielded', 'lease-lost', 'failed']),
      ...counts(phase, ['scanned', 'deleted', 'pruned', 'skipped']),
      needsContinuation: phase.needsContinuation === true, needsReview: phase.needsReview === true };
  }
  if (result.moderationQueue) summary.moderationQueue = {
    state: state(result.moderationQueue.state, ['checked', 'failed']),
    ...counts(result.moderationQueue, ['examined', 'deleted']), needsReview: result.moderationQueue.needsReview === true,
  };
  if (result.logo) summary.logo = {
    status: state(result.logo.status, ['disabled', 'idle', 'checked', 'interrupted', 'deferred-budget', 'failed']),
    ...counts(result.logo, ['examined', 'cleaned']),
    needsReview: result.logo.needsReview === true, needsContinuation: result.logo.needsContinuation === true,
  };
  if (result.geography) summary.geography = {
    status: state(result.geography.status, ['off', 'paused', 'checked', 'quota', 'disabled', 'deferred-budget', 'failed']),
    ...counts(result.geography, ['steps', 'providerCalls', 'examined', 'deleted', 'failed']),
    needsReview: result.geography.needsReview === true, needsContinuation: result.geography.needsContinuation === true,
  };
  if (result.bugReports) summary.bugReports = {
    status: state(result.bugReports.status, ['off', 'paused', 'checked', 'deferred-budget', 'failed']),
    ...counts(result.bugReports, ['examined', 'deleted', 'filesDeleted', 'failed']),
    needsReview: result.bugReports.needsReview === true, needsContinuation: result.bugReports.needsContinuation === true,
  };
  return summary;
}
