import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as logger from 'firebase-functions/logger';
import { runScheduledRetention, retentionScheduleOptions, retentionLogSummary } from './receipt_cleanup_handler.js';
import { geographySecretOptions } from './geography_host_runtime.js';

if (getApps().length === 0) initializeApp();

// Replace, rather than supplement, the old daily receipt runner.
export const cleanupOperationReceipts = onSchedule({ ...retentionScheduleOptions, ...geographySecretOptions }, async () => {
  const result = await runScheduledRetention(getFirestore());
  const summary = retentionLogSummary(result);
  // Never log receipt IDs, user IDs, content or persisted scan cursors.
  const log = result.state === 'interrupted' || result.logo?.needsReview || result.geography?.needsReview || Object.values(result.phases ?? {}).some(phase => phase.needsReview)
    ? logger.warn : logger.info;
  log('retention-maintenance', summary);
});
