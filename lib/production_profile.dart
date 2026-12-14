// Public configuration contract. This grants no backend authority: the server
// independently checks its own project, release phase and plan digest.
const productionFeatures = [
  'localReadTracking',
  'serverReadSynchronization',
  'serverUnreadFeed',
  'serverDeltaFeed',
  'serverCompactFeed',
  'serverFeedNews',
  'serverFeedMovement',
  'serverSpatialFeed',
  'serverShoutCreation',
  'serverAccountDeletionPreparation',
  'serverAccountDeletionFinalization',
  'serverCommentCreation',
  'serverPrivateReplyCreation',
  'serverPrivateReplyDeletion',
  'serverPrivateReportRemoval',
  'serverContentReportDecisions',
  'serverPublicReportRemoval',
  'serverContentSanctions',
  'serverModerationQueue',
  'serverBusinessReview',
  'serverBusinessPremium',
  'serverBusinessBranchPremium',
  'serverBusinessIdentityClaims',
  'serverBusinessIdentityCorrections',
  'serverShoutReactions',
  'serverCommentReactions',
  'serverShoutSaves',
  'serverContentReports',
  'serverCommentDeletion',
  'serverShoutDeletion',
  'serverArchivedReportLookup',
  'serverBusinessLogo',
  'archiveDisclosureEnabled',
  'serverContentLifecycle',
  'serverArchiveIdentity',
];
const productionRollbackDisabledFeatures = [
  'serverCompactFeed',
  'serverBusinessIdentityCorrections',
];
bool validateProductionWebProfile(Map<String, dynamic> json) {
  final profile = json.containsKey('runtimeProfile')
      ? json['runtimeProfile']
      : 'off';
  if (!['off', 'managed-v1'].contains(profile)) {
    throw StateError('Invalid production runtime profile.');
  }
  if (profile == 'off') {
    if (json.containsKey('productionReleasePhase') ||
        json.containsKey('productionPlanDigest') ||
        json['environment'] == 'prod' &&
            productionFeatures.any((k) => json[k] == true)) {
      throw StateError('Incomplete production runtime profile.');
    }
    return false;
  }
  final firebase = json['firebase'];
  final key = json['appCheckSiteKey'];
  final digest = json['productionPlanDigest'];
  if (json['environment'] != 'prod' ||
      firebase is! Map ||
      firebase['projectId'] != 'shoutout-production-a1b34' ||
      json['hostingSite'] != 'shoutout-go-a1b34' ||
      json['appUrl'] != 'https://go.shoutout-app.eu' ||
      !['active', 'rollback'].contains(json['productionReleasePhase']) ||
      digest is! String ||
      !RegExp(r'^[a-f0-9]{64}$').hasMatch(digest) ||
      json['legalVersion'] != '2026-11-27' ||
      key is! String ||
      !RegExp(r'^[A-Za-z0-9_-]{20,200}$').hasMatch(key)) {
    throw StateError('Invalid production runtime target or proof.');
  }
  for (final field in productionFeatures) {
    final expected =
        !(json['productionReleasePhase'] == 'rollback' &&
            productionRollbackDisabledFeatures.contains(field));
    if (json[field] != expected) {
      throw StateError('Incomplete production feature dependencies.');
    }
  }
  if (json.keys.any(
    (k) => k.startsWith('server') && !productionFeatures.contains(k),
  )) {
    throw StateError('Unknown production feature.');
  }
  return true;
}
