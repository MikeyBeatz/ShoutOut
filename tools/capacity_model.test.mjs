import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelCapacity, requiredInstances, projectCurrentCapacity } from './capacity_model.mjs';

test('approved population has stable synthetic identities and quiet traffic is zero', () => {
  const peak = modelCapacity(), quiet = modelCapacity({ activeUsers: 0 });
  assert.equal(peak.identities.count, 100000);
  assert.equal(peak.identities.sha256, quiet.identities.sha256);
  assert.equal(peak.identities.authAccountsCreated, 0);
  for (const key of ['uploadRequests', 'downloadRequests', 'pendingAtEnd']) assert.equal(quiet.reading[key], 0);
  assert.equal(quiet.feed.pageRequests, 0); assert.equal(quiet.cleanup.newReceiptDocuments, 0);
  assert.equal(peak.discoveryRequestsIfConfigured, null);
  assert(peak.unresolved.some(s => s.includes('B4')));
});

test('boundary-only sync conserves every marker, including reading after the final refresh', () => {
  for (const refreshes of [0, 1, 2, 7]) for (const backlog of [0, 31, 32, 33, 1000]) {
    const r = modelCapacity({ manualRefreshesPerUser: refreshes, pendingAtStart: backlog }).reading;
    assert.equal(r.generatedMarkers + r.pendingAtStart, r.uploadedMarkers + r.pendingAtEnd);
    assert.equal(r.pendingAtEnd, 5000 * (60 - Math.floor(60 * refreshes / (refreshes + 1))));
    if (!refreshes && !backlog) assert.equal(r.uploadRequests, 0);
  }
  const r = modelCapacity().reading;
  assert.equal(r.uploadRequests, 5000); assert.equal(r.downloadRequests, 10000);
  assert.equal(r.pendingAtEnd, 150000);
  assert.equal(r.previousTenSecondUploadIllustration, 300000);
});

test('burst shape changes capacity, not action counts; daily cleanup cannot drain mature peak receipts in one run', () => {
  const base = modelCapacity(), burst = modelCapacity({ initialArrivalSeconds: 1, refreshArrivalSeconds: 1 });
  assert.equal(base.reading.uploadRequests, burst.reading.uploadRequests);
  assert.equal(burst.reading.maximumBoundaryAverageRequestsPerSecond, base.reading.maximumBoundaryAverageRequestsPerSecond * 60);
  assert.equal(base.cleanup.newReceiptDocuments, 15600);
  assert.equal(base.cleanup.runsToScanThisWindowOnceMature, 32);
  assert.equal(base.feed.fullCardDocumentReadsLowerBound, 1250000);
});

test('sizing is explicitly hypothetical and invalid or silently ignored profile choices fail', () => {
  assert.equal(requiredInstances(100, 1000, 1), 167);
  assert.equal(requiredInstances(100, 1000, 10), 17);
  for (const p of [{ activeUsers: 100001 }, { uploadBatch: 33 }, { downloadPageNodes: 0 },
    { manualRefreshesPerUser: 0.5 }, { windowSeconds: 0 }, { mystery: 1 }]) assert.throws(() => modelCapacity(p));
  assert.throws(() => requiredInstances(10, 100, 0));
});

// Deliberately different costs catch accidental use of historical full-card or
// download-node constants. These are arithmetic fixtures, not benchmark data.
function currentSamples() {
  const metric = (label, readUnits = 10) => ({ label, offered: 1, completed: 1, errors: {}, readUnits,
    committedWrites: 2, attemptedWrites: 3, retries: 1, documentJsonBytes: 100,
    transport: { requests: label === 'feedCold' ? 2 : 1, requestJsonBytes: 20, responseJsonBytes: 40 } });
  return { version: 2, kind: 'emulator-current-stack-not-cloud-capacity', sourceCommit: 'synthetic-unit-fixture',
    readCases: ['feedCold', 'feedNextCold', 'feedRefreshAfter32Reads', 'feedRefreshMissingBodies', 'feedMovement',
      'readUpload32', 'readDownload', 'newsCountPublication', 'newsSignalsQuiet', 'publicationForNews'].map((name, i) => metric(name, i + 1)),
    writeCases: ['reactionSameShout', 'save', 'comment', 'publication', 'report', 'geographyCold', 'geographyWarm'].map(name => metric(name)),
    maintenance: [metric('sharedMaintenanceIdle', 12)],
    contracts: { readSyncRatePolicy: { capacity: 40, refillMillis: 1000 },
      retentionRuntimePolicy: { pageSize: 50, maxPages: 10, maxMillis: 10000, completedCooldownMillis: 86400000 } } };
}

test('current model uses measured page stages and callable counts, not historical full-card costs', () => {
  const m = currentSamples(), result = projectCurrentCapacity(m), path = name => result.paths.find(p => p.name === name);
  assert.equal(path('feedCold').offeredActions, 5000);
  assert.equal(path('feedNextCold').offeredActions, 15000);
  assert.equal(path('feedCold').estimated.readUnits, 5000);
  assert.equal(path('feedNextCold').estimated.readUnits, 30000);
  assert.equal(path('feedCold').averageCallableRps, 2 * 5000 / 60);
  assert.equal(path('feedCold').estimated.requestJsonBytes, 100000);
  assert.equal(path('feedRefreshMissingBodies').offeredActions, 0);
  assert.equal(result.maintenance.nominalQuietSharedWorkerReadsPerDay, 17280);
  assert.equal(result.maintenance.receiptScanCeilingPerDayNotThroughput, 720000);
  assert.equal(result.maintenance.dailyReceiptsIfActivitySupplied, null);
  assert.equal(result.readMarkers.generatedMarkers + result.readMarkers.pendingAtStart,
    result.readMarkers.uploadedMarkers + result.readMarkers.pendingAtEnd);
  assert.equal(result.readMarkers.pendingAtEnd, 160000);
  assert(!Object.hasOwn(result.readMarkers, 'previousTenSecondUploadIllustration'));
});

test('zero active clients preserves scheduled work while news fallback never becomes free', () => {
  const m = currentSamples(), quiet = projectCurrentCapacity(m, { activeUsers: 0 });
  assert.equal(quiet.estimatedSelectedSdkAndJsonTotals.readUnits, 0);
  assert.equal(quiet.maintenance.nominalInvocationsPerDay.sharedRetentionWorker, 1440);
  const busy = projectCurrentCapacity(m, { newsMode: 'batch' });
  assert.equal(busy.signals.nominalSignalPollRequests, 600000);
  const fallback = projectCurrentCapacity(m, { newsMode: 'fallback', newsHeads: null });
  assert.equal(fallback.signals.fullFallbackRequests, 600000);
  assert(fallback.paths.find(p => p.name === 'newsCountPublication').estimated.readUnits > 0);
  assert.equal(projectCurrentCapacity(m).signals.initialLogicalHeadSubscriptions, 155000);
});

test('startup backlog uses measured complete workflow once and conserves reading after refresh', () => {
  const m = currentSamples();
  m.readCases.push({ ...m.readCases[0], label: 'readBacklog1000', workflowResult: {
    uploads: 32, denied: 0, downloaded: 1000, downloadPages: 4, tokenWaitMillis: 0 } });
  const result = projectCurrentCapacity(m, { pendingAtStart: 1000, manualRefreshesPerUser: 2 });
  assert.equal(result.readMarkers.downloadRequests, 30000);
  assert.equal(result.readMarkers.uploadRequests, 170000);
  assert.equal(result.paths.find(p => p.name === 'readBacklog1000').offeredActions, 5000);
  assert.equal(result.paths.find(p => p.name === 'readBacklog1000').averageCallableRps, null);
  assert.equal(result.readMarkers.generatedMarkers + result.readMarkers.pendingAtStart,
    result.readMarkers.uploadedMarkers + result.readMarkers.pendingAtEnd);
  assert.equal(result.paths.find(p => p.name === 'readUpload32').offeredActions, 10000);
});

test('current model rejects incomplete evidence, unmeasured backlogs and invalid assumptions', () => {
  for (const p of [{ unknown: 1 }, { pendingAtStart: 31 }, { activeUsers: 100001 }, { newsMode: 'other' },
    { newsMode: 'fallback' }, { newsHeads: 65 }, { refreshRefillFraction: 2 }, { workloadWindowsPerDay: 145 }]) {
    assert.throws(() => projectCurrentCapacity(currentSamples(), p));
  }
  assert.throws(() => projectCurrentCapacity({ version: 1 }));
  assert.throws(() => projectCurrentCapacity(currentSamples(), { pendingAtStart: 1000 }));
  const missing = currentSamples(); missing.readCases.shift();
  assert.throws(() => projectCurrentCapacity(missing), /current-sample-required/);
  const invalid = currentSamples(); invalid.readCases[0].documentJsonBytes = NaN;
  assert.throws(() => projectCurrentCapacity(invalid), /current-sample-required/);
  const noTransfer = currentSamples(); delete noTransfer.readCases[0].transport;
  assert.throws(() => projectCurrentCapacity(noTransfer), /current-sample-required/);
  const partial = currentSamples(); partial.readCases[0].offered = 2;
  assert.throws(() => projectCurrentCapacity(partial), /current-sample-required/);
});
