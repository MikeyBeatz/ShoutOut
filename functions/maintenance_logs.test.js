import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { accountMaintenanceLogEntry, runAccountMaintenanceTick } from './shout_expiration.js';
import { retentionLogSummary, runScheduledRetention } from './receipt_cleanup_handler.js';

const secret = 'SYNTHETIC_PRIVATE_DETAIL';

test('account maintenance preserves the registration proof and distinguishes problems from continuation', () => {
  const good = { registrationCollection: 'receipts', registrationScanned: 2, registrationRemoved: 1,
    registrationWorkBudget: 16, lifecycleState: 'continuation', indexState: 'gc:yielded',
    reachedLimit: true, deferred: 1, checkpointConflict: false, expirationInvalid: 0 };
  assert.deepEqual(accountMaintenanceLogEntry({ ...good, userId: secret, message: secret, severity: 'ERROR' }),
    { ...good, message: 'account-deletion-job-recovery', severity: 'INFO' });
  for (const warning of [
    { expirationInvalid: 1 }, { purgeFailed: 1 }, { purgeNeedsReview: 1 }, { purgeLeaseLost: 1 },
    { privateConflicts: 1 }, { ignored: 1 }, { lifecycleNeedsReview: 1 }, { lifecycleState: 'conflict' },
    { indexState: 'erasure:obsolete' },
    { indexState: 'erasure:auth-still-exists' }, { indexState: 'erasure:stale-proof' }, { indexState: 'gc:lease-lost' },
    { checkpointConflict: true }, { leaseLost: 1 }, { privateDisabled: 1 }, { indexFailed: 1 },
    { failed: 1 }, { indexState: secret }, { lifecycleState: secret }, { registrationCollection: secret },
    { registrationScanned: secret }, { expirationInvalid: -1 }, { checkpointConflict: secret },
  ]) {
    const entry = accountMaintenanceLogEntry({ ...good, ...warning });
    assert.equal(entry.severity, 'WARNING');
    assert(!JSON.stringify(entry).includes(secret));
  }
});

test('a previous skip remains visible without repeated warnings until there is new work', () => {
  for (const kind of ['receipts', 'reads']) {
    const report = phase => retentionLogSummary({ state: 'checked', phases: { [kind]: {
      scanned: 0, deleted: 0, pruned: 0, skipped: 0, needsReview: true, ...phase,
    } } });
    assert.equal(report({ state: 'complete', scanned: 1, skipped: 1 }).severity, 'WARNING');
    for (const state of ['idle', 'busy']) {
      const repeated = report({ state });
      assert.equal(repeated[kind].needsReview, true);
      assert.equal(repeated.severity, 'INFO');
      assert.equal(report({ state, scanned: 1, skipped: 1 }).severity, 'WARNING');
    }
  }
});

test('partial cleanup problems remain visible without leaking exception messages or user-controlled fields', async () => {
  const result = await runScheduledRetention({ projectId: 'shoutout-dev-46c81' }, {
    moderationQueueEnabled: false, logoEnabled: true, geographyEnabled: false, bugReportsEnabled: true,
    runRetention: async () => ({ state: 'checked', controlReads: 1 }),
    runLogo: async () => ({ status: 'interrupted', examined: 2, cleaned: 1, after: secret, needsReview: false }),
    runBugReports: async () => ({ status: 'checked', examined: 2, deleted: 1, filesDeleted: 1 }),
  });
  const entry = retentionLogSummary(result);
  assert.equal(entry.severity, 'WARNING');
  assert.equal(entry.logo.status, 'interrupted');
  assert.equal(entry.bugReports.filesDeleted, 1);
  assert(!JSON.stringify(entry).includes(secret));
  const good = { state: 'checked', controlReads: 1, logo: { status: 'idle' },
    phases: { reads: { state: 'yielded', needsContinuation: true } },
    bugReports: { status: 'deferred-budget', needsContinuation: true } };
  assert.equal(retentionLogSummary(good).severity, 'INFO');
  for (const warning of [
    { state: 'interrupted' }, { state: 'off', reason: 'missing-or-invalid-control' },
    { phases: { receipts: { state: 'failed' } } }, { phases: { reads: { state: 'complete', skipped: 1 } } },
    { moderationQueue: { state: 'checked', needsReview: true } }, { logo: { status: 'failed' } },
    { geography: { status: 'checked', failed: 1 } }, { bugReports: { status: 'checked', failed: 1 } },
    { state: secret }, { controlReads: secret }, { phases: { reads: { state: secret, scanned: secret } } },
    { logo: { status: secret, examined: secret } }, { moderationQueue: { state: secret, deleted: secret } },
  ]) {
    const summary = retentionLogSummary({ ...good, ...warning });
    assert.equal(summary.severity, 'WARNING');
    assert(!JSON.stringify(summary).includes(secret));
  }
});

test('failed work cannot be mistaken for success when a dependency rejects without a reason', async () => {
  const calls = [];
  const db = { doc() { throw null; } };
  await assert.rejects(runAccountMaintenanceTick(db, null, { maxJobs: 1, pageSize: 50,
    clock: () => new Date(), retentionPurgeEnabled: true,
    contentMaintenance: async () => { calls.push('content'); return {}; },
    registrationMaintenance: async () => { calls.push('registration'); return {}; },
  }));
  assert.deepEqual(calls, ['content', 'registration']);
});

test('real Scheduler HTTP handlers return 500 and send only fixed failure messages to the SDK', () => {
  // Capture the real logger (including the SDK catch block) in isolation.
  // Fail at reference construction, before any reads, writes or token requests.
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import {initializeApp} from 'firebase-admin/app';
    import {getFirestore} from 'firebase-admin/firestore';
    const db = getFirestore(initializeApp({projectId:'shoutout-rules-test'}));
    let calls = 0;
    db.doc = () => { calls++; throw Error('${secret}'); };
    const {resumeAccountDeletionJobsDev} = await import('./account_deletion_dev.js');
    const {cleanupOperationReceipts} = await import('./receipt_cleanup_schedule.js');
    for (const handler of [resumeAccountDeletionJobsDev, cleanupOperationReceipts]) {
      await handler({headers:{},header:()=>undefined}, {
        status(code) { console.log(code, calls); return this; }, send() {}
      });
    }
  `], { cwd: import.meta.dirname, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' } });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), ['500 1', '500 2']);
  assert(!result.stderr.includes(secret));
  const rows = result.stderr.trim().split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line));
  for (const event of ['account-deletion-job-recovery', 'retention-maintenance']) {
    assert(rows.some(row => row.message === event && row.severity === 'ERROR' && row.code === 'scan-failed'));
  }
});
