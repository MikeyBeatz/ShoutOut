import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as logger from 'firebase-functions/logger';
import { runScheduledRetention, retentionScheduleOptions, retentionLogSummary } from './receipt_cleanup_handler.js';
import { geographySecretOptions } from './geography_host_runtime.js';

if (getApps().length === 0) initializeApp();

// Replace, rather than supplement, the old daily receipt runner.
export const cleanupOperationReceipts = onSchedule({ ...retentionScheduleOptions, ...geographySecretOptions }, async () => {
  try {
    logger.write(retentionLogSummary(await runScheduledRetention(getFirestore())));
  } catch {
    // The Scheduler SDK logs a rejected handler's message before sending 500.
    logger.write({ severity: 'ERROR', message: 'retention-maintenance', code: 'scan-failed' });
    throw new Error('retention-maintenance-failed');
  }
});
