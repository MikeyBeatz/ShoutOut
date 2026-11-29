// Exact DEV release contract only. No deploy or live mutation entry point.
import { assertTransitionRelease } from './feed_generation_transition.mjs';
import { verifyRevisionDrain } from './feed_revision_drain.mjs';
export const geographyProject = 'shoutout-dev-46c81';
export const geographyContentFunctions = Object.freeze([
  'getModerationCasePage', 'startModerationCaseDecision', 'stepModerationCaseDecision', 'getLifecycleReportEvidence',
  'getOwnShouts', 'getSavedShouts', 'getFeedPage', 'prepareAccountDeletion', 'deleteShout', 'deleteComment',
  'removeReportedPrivateReply', 'decideContentReports', 'removeReportedPublicContent', 'sanctionContent',
  'deletePrivateReply', 'createShout', 'createComment', 'createPrivateReply', 'toggleShoutReaction',
  'toggleCommentReaction', 'toggleShoutSave', 'createContentReport', 'cleanupOperationReceipts',
]);
export const geographyAccountFunctions = Object.freeze(['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev']);
export const geographyNewFunctions = Object.freeze(['enrichShoutGeography']);
export function verifyGeographyRevisionDrain(project, before, after, services, revisions) {
  return verifyRevisionDrain(project, before, after, services, revisions, [...geographyContentFunctions, ...geographyAccountFunctions]);
}
export const geographyRequiredChecks = Object.freeze([
  'Test consistent B4 reader', 'Test B4 card states and resumable backfill',
  'Test B4 client transport, state Rules and Chrome against emulator', 'Test B4 controlled transition',
  'Test B4 news count and refresh fence', 'Test prepared private reply deletion', 'Test prepared content report decisions',
  'Test prepared moderation sanctions', 'Test inactive content lifecycle', 'Test inactive moderation queue and large decisions',
  'Test prepared Business review', 'Test inactive geography and archive compatibility', 'Test inactive Business logo processing and candidate Rules',
]);
export function assertGeographyRelease(project, proof, { sourcePhase, desiredPhase, approvedSource } = {}) {
  if (project !== geographyProject || !['off', 'compatibility', 'active'].includes(sourcePhase) ||
      !['compatibility', 'active'].includes(desiredPhase) || proof?.commit !== approvedSource ||
      !(sourcePhase === desiredPhase || sourcePhase === 'active' && desiredPhase === 'compatibility')) throw Error('geography-release-exact-dev-phase-required');
  assertTransitionRelease(project, proof);
  if (!geographyRequiredChecks.every(name => proof.ci.jobs.some(job => job.conclusion === 'success' &&
      job.steps?.some(step => step.name === name && step.conclusion === 'success')))) throw Error('geography-release-full-checks-required');
  return Object.freeze({ project, sourceCommit: proof.commit, phase: desiredPhase,
    providerEnabled: desiredPhase === 'active', compatibilityEnabled: true });
}
