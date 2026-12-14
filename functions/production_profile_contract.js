export default {
  "schemaVersion": 1,
  "profile": "managed-v1",
  "projectId": "shoutout-production-a1b34",
  "hostingSite": "shoutout-go-a1b34",
  "appUrl": "https://go.shoutout-app.eu",
  "legalVersion": "2026-11-27",
  "features": [
    "localReadTracking", "serverReadSynchronization", "serverUnreadFeed",
    "serverDeltaFeed", "serverCompactFeed", "serverFeedNews", "serverFeedMovement",
    "serverSpatialFeed", "serverShoutCreation", "serverAccountDeletionPreparation",
    "serverAccountDeletionFinalization", "serverCommentCreation", "serverPrivateReplyCreation",
    "serverPrivateReplyDeletion", "serverPrivateReportRemoval", "serverContentReportDecisions",
    "serverPublicReportRemoval", "serverContentSanctions", "serverModerationQueue",
    "serverBusinessReview", "serverBusinessPremium", "serverBusinessBranchPremium",
    "serverBusinessIdentityClaims", "serverBusinessIdentityCorrections", "serverShoutReactions",
    "serverCommentReactions", "serverShoutSaves", "serverContentReports", "serverCommentDeletion",
    "serverShoutDeletion", "serverArchivedReportLookup", "serverBusinessLogo",
    "archiveDisclosureEnabled", "serverContentLifecycle", "serverArchiveIdentity"
  ],
  "rollbackDisabledFeatures": ["serverCompactFeed", "serverBusinessIdentityCorrections"],
  "phases": {
    "SHOUTOUT_ARCHIVE_RELEASE_PHASE": ["active", "rollback"],
    "SHOUTOUT_MODERATION_QUEUE_PHASE": ["active", "rollback"],
    "SHOUTOUT_FEED_READ_RELEASE_PHASE": ["active", "compatibility"],
    "SHOUTOUT_BUSINESS_LOGO_PHASE": ["active", "rollback"],
    "SHOUTOUT_GEOGRAPHY_RELEASE_PHASE": ["active", "compatibility"],
    "SHOUTOUT_BUSINESS_PROMO_PHASE": ["active", "active"],
    "SHOUTOUT_BUSINESS_PREMIUM_PHASE": ["active", "rollback"],
    "SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE": ["active", "rollback"],
    "SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE": ["active", "rollback"],
    "SHOUTOUT_BUSINESS_IDENTITY_PHASE": ["active", "rollback"]
  }
};
