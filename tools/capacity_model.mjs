// Offline arithmetic only. No Firebase imports, credentials, Auth or network.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const defaultProfile = Object.freeze({
  registeredAccounts: 100000, activeUsers: 5000, windowSeconds: 600,
  initialArrivalSeconds: 60, refreshArrivalSeconds: 60,
  manualRefreshesPerUser: 1, initialFeedPages: 4, pageCards: 50,
  newReadMarkersPerUser: 60, pendingAtStart: 0, uploadBatch: 32,
  fullReadNodes: 21, deltaReadNodes: 1, downloadPageNodes: 32,
  reactionsPerUser: 2, savesPerUser: 1, commentsPerUser: 0.1,
  publicationsPerUser: 0.02, receiptCleanupPerRun: 500,
  readDiscoveryChecksPerUser: null,
});

function validate(p) {
  for (const [key, value] of Object.entries(p)) {
    if (key === 'readDiscoveryChecksPerUser' && value === null) continue;
    if (!Number.isFinite(value) || value < 0) throw Error(`invalid-profile:${key}`);
  }
  for (const key of ['registeredAccounts', 'activeUsers', 'windowSeconds', 'initialArrivalSeconds',
    'refreshArrivalSeconds', 'manualRefreshesPerUser', 'initialFeedPages', 'pageCards',
    'newReadMarkersPerUser', 'pendingAtStart', 'uploadBatch', 'fullReadNodes', 'deltaReadNodes',
    'downloadPageNodes', 'receiptCleanupPerRun']) {
    if (!Number.isSafeInteger(p[key])) throw Error(`invalid-integer:${key}`);
  }
  if (p.activeUsers > p.registeredAccounts || p.uploadBatch < 1 || p.uploadBatch > 32 ||
      p.downloadPageNodes < 1 || p.downloadPageNodes > 32 || p.windowSeconds < 1 ||
      p.initialArrivalSeconds < 1 || p.refreshArrivalSeconds < 1 || p.initialFeedPages < 1 ||
      p.pageCards < 1 || p.pageCards > 50 || p.receiptCleanupPerRun < 1) throw Error('invalid-profile-bounds');
}

// Stable synthetic identities; no profile documents or real accounts are created.
export function identityProof(count) {
  const digest = createHash('sha256');
  for (let i = 0; i < count; i++) digest.update(`capacity-account-${String(i).padStart(6, '0')}\n`);
  return { count, sha256: digest.digest('hex'), persistedProfiles: 0, authAccountsCreated: 0 };
}

export function requiredInstances(requestsPerSecond, serviceMillis, concurrency, utilization = 0.6) {
  if (![requestsPerSecond, serviceMillis, concurrency, utilization].every(Number.isFinite) ||
      requestsPerSecond < 0 || serviceMillis <= 0 || concurrency < 1 || !Number.isInteger(concurrency) ||
      utilization <= 0 || utilization > 1) throw Error('invalid-sizing-input');
  return Math.ceil(requestsPerSecond * serviceMillis / 1000 / concurrency / utilization);
}

export function modelCapacity(overrides = {}) {
  for (const key of Object.keys(overrides)) if (!Object.hasOwn(defaultProfile, key)) throw Error(`unknown-profile:${key}`);
  const p = { ...defaultProfile, ...overrides }; validate(p);
  const n = p.activeUsers, refreshes = p.manualRefreshesPerUser;
  let uploaded = p.pendingAtStart, callsPerUser = Math.ceil(p.pendingAtStart / p.uploadBatch), previous = 0;
  let largestRefreshUpload = 0;
  // Reading is uniform; explicit refresh j is at j/(refreshes+1) of the window.
  // Reading after the last refresh remains durable locally, NOT silently uploaded.
  for (let j = 1; j <= refreshes; j++) {
    const read = Math.floor(p.newReadMarkersPerUser * j / (refreshes + 1));
    const batchCalls = Math.ceil((read - previous) / p.uploadBatch);
    uploaded += read - previous; callsPerUser += batchCalls;
    largestRefreshUpload = Math.max(largestRefreshUpload, batchCalls); previous = read;
  }
  const downloadPages = nodes => Math.max(1, Math.ceil(nodes / p.downloadPageNodes));
  const firstDownloadPages = downloadPages(p.fullReadNodes), deltaPages = downloadPages(p.deltaReadNodes);
  const readDownloads = n * (firstDownloadPages + refreshes * deltaPages);
  const receiptActions = p.reactionsPerUser + p.savesPerUser + p.commentsPerUser + p.publicationsPerUser;
  const receipts = Math.round(n * receiptActions);
  const feedPages = n * (p.initialFeedPages + refreshes);
  const initialReadRps = n * (Math.ceil(p.pendingAtStart / p.uploadBatch) + firstDownloadPages) / p.initialArrivalSeconds;
  const refreshReadRps = refreshes ? n * (largestRefreshUpload + deltaPages) / p.refreshArrivalSeconds : 0;
  const uploadRps = Math.max(n * Math.ceil(p.pendingAtStart / p.uploadBatch) / p.initialArrivalSeconds,
    refreshes ? n * largestRefreshUpload / p.refreshArrivalSeconds : 0);
  const downloadRps = Math.max(n * firstDownloadPages / p.initialArrivalSeconds,
    refreshes ? n * deltaPages / p.refreshArrivalSeconds : 0);
  return {
    kind: 'offline-workload-model-not-cloud-benchmark', assumptions: p,
    identities: identityProof(p.registeredAccounts),
    feed: { pageRequests: feedPages, fullCardDocumentReadsLowerBound: feedPages * p.pageCards,
      startupFirstPagesPerSecond: n / p.initialArrivalSeconds,
      refreshFirstPagesPerSecond: refreshes ? n / p.refreshArrivalSeconds : 0 },
    reading: { syncEvents: n * (1 + refreshes), uploadRequests: n * callsPerUser,
      downloadRequests: readDownloads, generatedMarkers: n * p.newReadMarkersPerUser,
      pendingAtStart: n * p.pendingAtStart, uploadedMarkers: n * uploaded,
      pendingAtEnd: n * (p.newReadMarkersPerUser - previous),
      maximumBoundaryAverageRequestsPerSecond: Math.max(initialReadRps, refreshReadRps),
      maximumBoundaryAverageUploadRequestsPerSecond: uploadRps,
      maximumBoundaryAverageDownloadRequestsPerSecond: downloadRps,
      // Current 10-second scheduler is not the chosen target. Comparison assumes
      // all clients have at least one new marker at every tick and no coalescing.
      previousTenSecondUploadIllustration: n * Math.floor(p.windowSeconds / 10),
      proposedDownloadDocumentReads: n * (p.fullReadNodes + refreshes * p.deltaReadNodes) + 20 * readDownloads,
      proposedDownloadRateWrites: readDownloads },
    cleanup: { newReceiptDocuments: receipts, existingDailyScanCapacity: p.receiptCleanupPerRun,
      existingScheduledInvocationsPerDay: { accountWorker: 1440, receiptCleanup: 1 },
      runsToScanThisWindowOnceMature: Math.ceil(receipts / p.receiptCleanupPerRun),
      note: 'Excludes retries, preserved/invalid receipts, GC and read-block cleanup; no new activity in drain calculation.' },
    sizingSensitivity: [250, 1000, 3000].flatMap(serviceMillis => [1, 8, 16].map(concurrency => ({
      serviceMillis, concurrency, utilization: 0.6,
      uploadInstancesArithmetic: requiredInstances(uploadRps, serviceMillis, concurrency),
      downloadInstancesArithmetic: requiredInstances(downloadRps, serviceMillis, concurrency),
    }))),
    unresolved: [
      ...(p.readDiscoveryChecksPerUser === null ? ['B4 discovery cadence, query design and cost are not chosen or included.'] : []),
      'Feed index traversal, eligibility, source revalidation, listeners and dependent services are excluded from feed lower bound.',
      'B2 upload document work must be supplied from measured traces; no zero-cost assumption.',
      'Sizing assumes independent work; CPU/RAM/DB contention, cold starts, retries and quotas require cloud validation.',
      'No latency guarantee, daily-active estimate, currency price or production maximum is inferred.',
    ],
    discoveryRequestsIfConfigured: p.readDiscoveryChecksPerUser === null ? null : n * p.readDiscoveryChecksPerUser,
  };
}

// Version 1 exports above remain available as an explicitly historical baseline.
// Version 2 projects the offered workload using measured current-stack samples.
export const currentProfile = Object.freeze({ registeredAccounts: 100000, activeUsers: 5000,
  windowSeconds: 600, initialArrivalSeconds: 60, refreshArrivalSeconds: 60, initialFeedPages: 4,
  manualRefreshesPerUser: 1, newReadMarkersPerUser: 64, pendingAtStart: 0, reactionsPerUser: 2,
  savesPerUser: 1, commentsPerUser: .1, publicationsPerUser: .02, reportsPerUser: .01,
  movementEventsPerUser: 1, refreshRefillFraction: 0, newsMode: 'quiet', newsHeads: 31,
  newsCountChecksPerUser: 0, geoCacheMissFraction: .25, workloadWindowsPerDay: null });

export function projectCurrentCapacity(measurements, overrides = {}) {
  if (measurements?.version !== 2 || measurements.kind !== 'emulator-current-stack-not-cloud-capacity' ||
      !['readCases', 'writeCases', 'maintenance'].every(k => Array.isArray(measurements[k]))) throw Error('current-measurements-required');
  for (const key of Object.keys(overrides)) if (!Object.hasOwn(currentProfile, key)) throw Error(`unknown-current-profile:${key}`);
  const p = { ...currentProfile, ...overrides };
  const fractions = ['reactionsPerUser', 'savesPerUser', 'commentsPerUser', 'publicationsPerUser', 'reportsPerUser', 'refreshRefillFraction', 'geoCacheMissFraction'];
  for (const [key, value] of Object.entries(p)) {
    if (key === 'newsMode') { if (!['quiet', 'signals', 'batch', 'fallback'].includes(value)) throw Error('invalid-news-mode'); continue; }
    if (key === 'workloadWindowsPerDay' && value === null || key === 'newsHeads' && value === null) continue;
    if (!Number.isFinite(value) || value < 0 || !fractions.includes(key) && !Number.isSafeInteger(value)) throw Error(`invalid-current-profile:${key}`);
  }
  if (p.activeUsers > p.registeredAccounts || p.windowSeconds < 1 || p.initialArrivalSeconds < 1 ||
      p.refreshArrivalSeconds < 1 || p.initialFeedPages < 1 || p.refreshRefillFraction > 1 || p.geoCacheMissFraction > 1 ||
      ![0, 1000, 10000].includes(p.pendingAtStart) ||
      p.newsMode === 'fallback' && p.newsHeads !== null || p.newsMode !== 'fallback' && !(p.newsHeads >= 1 && p.newsHeads <= 64) ||
      p.workloadWindowsPerDay !== null && (p.workloadWindowsPerDay < 1 || p.windowSeconds * p.workloadWindowsPerDay > 86400)) throw Error('invalid-current-profile-bounds');
  const n = p.activeUsers, refresh = p.manualRefreshesPerUser, paths = [];
  const contracts = measurements.contracts;
  if (!Number.isSafeInteger(contracts?.readSyncRatePolicy?.capacity) || contracts.readSyncRatePolicy.capacity < 1 ||
      !Number.isSafeInteger(contracts.readSyncRatePolicy.refillMillis) || contracts.readSyncRatePolicy.refillMillis < 1 ||
      !['pageSize', 'maxPages', 'maxMillis', 'completedCooldownMillis'].every(k =>
        Number.isSafeInteger(contracts?.retentionRuntimePolicy?.[k]) && contracts.retentionRuntimePolicy[k] > 0)) throw Error('current-contracts-required');
  const sample = name => [...measurements.readCases, ...measurements.writeCases, ...measurements.maintenance]
    .find(r => r.label === name && (r.sources === undefined || r.sources === 2000) &&
      (r.generations === undefined || r.generations === 3) && (r.concurrency === undefined || r.concurrency === 1));
  function add(name, offeredActions, averageBoundaryRps = null, notes = []) {
    const m = sample(name);
    if (!m || !Number.isSafeInteger(m.completed) || m.completed < 1 || m.completed !== m.offered ||
        !['readUnits', 'committedWrites', 'attemptedWrites', 'retries', 'documentJsonBytes'].every(k => Number.isFinite(m[k]) && m[k] >= 0) ||
        !m.transport || !['requests', 'requestJsonBytes', 'responseJsonBytes'].every(k => Number.isFinite(m.transport[k]) && m.transport[k] >= 0)) throw Error(`current-sample-required:${name}`);
    const perAction = Object.fromEntries(['readUnits', 'committedWrites', 'attemptedWrites', 'retries', 'documentJsonBytes']
      .map(k => [k, m[k] / m.completed]));
    perAction.requestJsonBytes = m.transport.requestJsonBytes / m.completed;
    perAction.responseJsonBytes = m.transport.responseJsonBytes / m.completed;
    const callsPerAction = m.transport.requests / m.completed;
    paths.push({ name, offeredActions, averageBoundaryRps,
      averageCallableRps: averageBoundaryRps === null ? null : averageBoundaryRps * callsPerAction,
      sample: { sources: m.sources, authors: m.authors, generations: m.generations, concurrency: m.concurrency,
        offered: m.offered, completed: m.completed, errors: m.errors, returnedBodies: m.returnedBodies, callsPerAction },
    perAction, estimated: Object.fromEntries(Object.entries(perAction).map(([k, v]) => [k, v * offeredActions])), notes });
  }
  add('feedCold', n, n / p.initialArrivalSeconds,
    ['One first page per session with cold process block cache; real instances can share immutable metadata cache.']);
  add('feedNextCold', n * (p.initialFeedPages - 1), n * (p.initialFeedPages - 1) / p.windowSeconds,
    ['Next50 new bodies using the same session; separate from the first-page work.']);
  add('feedRefreshAfter32Reads', n * refresh, refresh ? n / p.refreshArrivalSeconds : 0,
    ['Measured refresh has32 confirmed markers; requested bodies depend on what remains in the client cache.']);
  add('feedRefreshMissingBodies', n * refresh * p.refreshRefillFraction, null,
    ['Cost is the measured refill sample, not an assumption of50 bodies per refresh.']);
  let previous = 0, freshUploadBatches = 0, largestRefreshUpload = 0;
  for (let j = 1; j <= refresh; j++) {
    const boundaryMarkers = Math.floor(p.newReadMarkersPerUser * j / (refresh + 1));
    const batches = Math.ceil((boundaryMarkers - previous) / 32);
    freshUploadBatches += batches; largestRefreshUpload = Math.max(largestRefreshUpload, batches); previous = boundaryMarkers;
  }
  const backlog = p.pendingAtStart ? sample(`readBacklog${p.pendingAtStart}`) : null;
  if (p.pendingAtStart && (backlog?.workflowResult?.downloaded !== p.pendingAtStart ||
      backlog.workflowResult.uploads !== Math.ceil(p.pendingAtStart / 32) || !Number.isSafeInteger(backlog.workflowResult.downloadPages) ||
      backlog.workflowResult.downloadPages < 1 || !Number.isSafeInteger(backlog.workflowResult.tokenWaitMillis))) throw Error('current-backlog-workflow-required');
  if (backlog) add(backlog.label, n, null,
    ['Complete measured upload+download workflow including denials. Sequential account token waits are not a single callable service time.']);
  add('readUpload32', n * freshUploadBatches, refresh ? n * largestRefreshUpload / p.refreshArrivalSeconds : 0,
    ['32-marker sample for new reading at refresh boundaries; partial batches and different tree depth change work.']);
  add('readDownload', n * (refresh + (backlog ? 0 : 1)), n / (refresh ? Math.min(p.initialArrivalSeconds, p.refreshArrivalSeconds) : p.initialArrivalSeconds),
    ['Measured32-marker snapshot; long startup backlog uses its own full workflow. Existing deeper remote trees may cost more.']);
  add('feedMovement', n * p.movementEventsPerUser, n * p.movementEventsPerUser / p.windowSeconds,
    ['Initial recenter only. Retained-page checks and missing-body hydration are separately measured/projected by feed_read_projection.mjs.']);
  for (const [name, frequency] of [['reactionSameShout', p.reactionsPerUser], ['save', p.savesPerUser],
    ['comment', p.commentsPerUser], ['publicationForNews', p.publicationsPerUser], ['report', p.reportsPerUser]]) {
    add(name, n * frequency, n * frequency / p.windowSeconds,
      [name === 'publicationForNews' ? 'Publication sample uses2000 existing sources and3 generations.' :
        'Sequential writer sample uses50 initial sources and3 generations; contention is reported separately.']);
  }
  const countEvents = n * p.newsCountChecksPerUser + (p.newsMode === 'fallback' ? n * Math.ceil(p.windowSeconds / 5) : 0);
  add('newsCountPublication', countEvents, countEvents / p.windowSeconds,
    ['Count sample contains one publication. Busy/dense cases are separate, not guaranteed to cost the same.']);
  const signalPolls = p.newsMode === 'batch' ? n * Math.ceil(p.windowSeconds / 5) : 0;
  add('newsSignalsQuiet', signalPolls, signalPolls / p.windowSeconds,
    ['5s is nominal cadence; runtime uses jitter and may change mode.']);
  add('geographyCold', n * p.publicationsPerUser * p.geoCacheMissFraction, null, ['Synthetic resolver result; not a real provider bill.']);
  add('geographyWarm', n * p.publicationsPerUser * (1 - p.geoCacheMissFraction));
  const receipts = n * (p.reactionsPerUser + p.savesPerUser + p.commentsPerUser + p.publicationsPerUser + p.reportsPerUser);
  const totals = {};
  for (const row of paths) for (const [k, v] of Object.entries(row.estimated)) totals[k] = (totals[k] ?? 0) + v;
  const quietSample = sample('sharedMaintenanceIdle');
  const maxReceiptScan = contracts.retentionRuntimePolicy.pageSize * contracts.retentionRuntimePolicy.maxPages;
  return { version: 2, kind: 'offline-current-stack-projection-not-cloud-benchmark', measurementSource: measurements.sourceCommit,
    assumptions: p, identities: identityProof(p.registeredAccounts), paths, estimatedSelectedSdkAndJsonTotals: totals,
    readMarkers: { syncEvents: n * (1 + refresh), generatedMarkers: n * p.newReadMarkersPerUser,
      pendingAtStart: n * p.pendingAtStart, uploadedMarkers: n * (p.pendingAtStart + previous),
      pendingAtEnd: n * (p.newReadMarkersPerUser - previous),
      uploadRequests: n * (Math.ceil(p.pendingAtStart / 32) + freshUploadBatches),
      downloadRequests: n * ((backlog?.workflowResult.downloadPages ?? 1) + refresh),
      perAccountStartupBacklog: backlog ? { ...backlog.workflowResult, ratePolicy: contracts.readSyncRatePolicy } : null,
      note: 'New reading after the last refresh stays local. Startup backlog is separate from new reading; no periodic upload is assumed.' },
    signals: { initialLogicalHeadSubscriptions: ['quiet', 'signals'].includes(p.newsMode) ? n * p.newsHeads : 0,
      notBilledReads: true, nominalSignalPollRequests: signalPolls, fullFallbackRequests: p.newsMode === 'fallback' ? countEvents : 0 },
    maintenance: { nominalInvocationsPerDay: { accountWorker: 1440, sharedRetentionWorker: 1440 },
      maxReceiptDocumentsPerRun: maxReceiptScan, receiptScanCeilingPerDayNotThroughput: 1440 * maxReceiptScan,
      newReceiptsPerWorkloadWindow: receipts, minimumRunsForThisIsolatedMatureDebt: Math.ceil(receipts / maxReceiptScan),
      completedScanCooldownHours: contracts.retentionRuntimePolicy.completedCooldownMillis / 3600000,
      quietSharedWorkerSdkSample: quietSample ?? null,
      nominalQuietSharedWorkerReadsPerDay: quietSample ? quietSample.readUnits * 1440 : null,
      dailyReceiptsIfActivitySupplied: p.workloadWindowsPerDay === null ? null : receipts * p.workloadWindowsPerDay,
      scanCeilingIsNotDeletionCapacity: true,
      actualDebtRecovery: measurements.maintenance.filter(r => r.label === 'debtSummary') },
    storage: { populationProfileSampleJsonBytes: measurements.storage ? measurements.storage.profileSampleJsonBytes * p.registeredAccounts : null,
      sample: measurements.storage ?? null, dailyActivityKnown: p.workloadWindowsPerDay !== null,
      notes: 'Synthetic JSON sample excludes contact bindings, indexes, data/transport encoding and per-user activity. Account count alone does not determine retained content size.' },
    sizingSensitivityNotConfiguration: [250, 1000, 3000].flatMap(serviceMillis => [1, 8, 16].map(concurrency => ({
      serviceMillis, concurrency, utilization: .6, endpoints: paths.filter(r => r.averageCallableRps !== null)
        .map(r => ({ name: r.name, requiredInstancesArithmetic: requiredInstances(r.averageCallableRps, serviceMillis, concurrency) })) }))),
    exclusions: ['No platform Auth/AppCheck, Rules-dependent listener reads, index-entry billing or wire framing costs.',
      'Movement follow-ups are excluded here; use the separate complete measured movement workflow comparison.',
      'Client listener deliveries/reconnects and5000-cloud-session latency are not inferred from emulator.',
      'Partial/empty pages, different author distribution, retry shape and permission failures change costs.',
      'Max1/concurrency1 is current DEV only. No production limits or budget are changed.',
      'Population/daily activity/financial costs and real provider usage must be validated separately.'] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--legacy-json') {
    console.log(JSON.stringify({ version: 1, historical: true, baseline: modelCapacity(), quiet: modelCapacity({ activeUsers: 0 }),
      backlog: modelCapacity({ pendingAtStart: 1000 }), synchronizedReturn: modelCapacity({ initialArrivalSeconds: 1, refreshArrivalSeconds: 1 }) }, null, 2));
  } else {
    if (!(args.length === 0 || args.length === 1 && args[0] === '--json' || args.length === 3 && args[0] === '--json' && args[1] === '--measurements')) throw Error('Usage: capacity_model.mjs --json [--measurements file] | --legacy-json');
    const file = args[2] ?? fileURLToPath(new URL('../docs/benchmarks/CAPACITY_CURRENT_STACK_2026-11-30.json', import.meta.url));
    const measurements = JSON.parse(readFileSync(file, 'utf8'));
    console.log(JSON.stringify({ baseline: projectCurrentCapacity(measurements), quiet: projectCurrentCapacity(measurements, { activeUsers: 0 }),
      busy: projectCurrentCapacity(measurements, { newsMode: 'batch', newsCountChecksPerUser: 40 }),
      fallback: projectCurrentCapacity(measurements, { newsMode: 'fallback', newsHeads: null }),
      backlog: projectCurrentCapacity(measurements, { pendingAtStart: 1000 }),
      synchronizedReturn: projectCurrentCapacity(measurements, { initialArrivalSeconds: 1, refreshArrivalSeconds: 1 }) }, null, 2));
  }
}
