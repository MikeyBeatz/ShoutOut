import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'legal_policy.dart';
import 'production_profile.dart';

/// Public web configuration, supplied by the checked build workflow.
class WebEnvironment {
  WebEnvironment.fromJson(Map<String, dynamic> json)
    : name = json['environment'] as String? ?? '',
      appUrl = json['appUrl'] as String? ?? '',
      hostingSite = json['hostingSite'] as String? ?? '',
      firebase = Map<String, dynamic>.from(json['firebase'] as Map? ?? {}) {
    final registrationPhase = json['registrationProtectionPhase'] ?? 'off';
    if (!['off', 'compatible', 'observe'].contains(registrationPhase) ||
        (json.containsKey('registrationProtectionClient') &&
            json['registrationProtectionClient'] is! bool)) {
      throw StateError('Invalid registration protection profile.');
    }
    registrationProtectionClient = json['registrationProtectionClient'] == true;
    if (json.containsKey('registrationRecaptchaPreload') &&
        json['registrationRecaptchaPreload'] is! bool) {
      throw StateError('Invalid registration preload flag.');
    }
    registrationRecaptchaPreload = json['registrationRecaptchaPreload'] == true;
    if (registrationRecaptchaPreload && !registrationProtectionClient) {
      throw StateError('Registration preload requires a protected DEV client.');
    }
    if (registrationProtectionClient != (registrationPhase != 'off') ||
        (registrationProtectionClient &&
            (name != 'dev' || json['appCheckSiteKey'] == null))) {
      throw StateError(
        'Registration protection requires an explicit DEV App Check profile.',
      );
    }
    if (!['dev', 'prod'].contains(name)) {
      throw StateError('Choose a configured dev or prod web environment.');
    }
    final productionManaged = validateProductionWebProfile(json);
    final managedEnvironment = name == 'dev' || productionManaged;
    final key = json['appCheckSiteKey'];
    if (json.containsKey('serverTechnicalLogs') &&
        json['serverTechnicalLogs'] is! bool) {
      throw StateError('serverTechnicalLogs must be a boolean.');
    }
    serverTechnicalLogs = json['serverTechnicalLogs'] == true;
    if (serverTechnicalLogs && (name != 'dev' || key == null)) {
      throw StateError(
        'Technical logs require a checked DEV App Check profile.',
      );
    }
    if (json.containsKey('serverNickname') && json['serverNickname'] is! bool) {
      throw StateError('serverNickname must be a boolean.');
    }
    serverNickname = json['serverNickname'] == true;
    if (serverNickname && (name != 'dev' || key == null)) {
      throw StateError(
        'Nickname authority requires an explicit DEV App Check profile.',
      );
    }
    if (json.containsKey('serverBusinessLogo') &&
        json['serverBusinessLogo'] is! bool) {
      throw StateError('serverBusinessLogo must be a boolean.');
    }
    serverBusinessLogo = json['serverBusinessLogo'] == true;
    if (serverBusinessLogo && (!managedEnvironment || key == null)) {
      throw StateError('Server Business logos require checked DEV App Check.');
    }
    if (json.containsKey('archiveDisclosureEnabled') &&
        json['archiveDisclosureEnabled'] is! bool) {
      throw StateError('archiveDisclosureEnabled must be a boolean.');
    }
    if (json.containsKey('legalVersion') && json['legalVersion'] is! String) {
      throw StateError('legalVersion must be a string.');
    }
    legalPolicy = LegalPolicy(
      archiveDisclosureEnabled: json['archiveDisclosureEnabled'] == true,
      version: json['legalVersion'] as String? ?? LegalPolicy.legacyVersion,
    );
    if (legalPolicy.archiveDisclosureEnabled && !managedEnvironment) {
      throw StateError('Archive disclosure requires a checked DEV release.');
    }
    if (json.containsKey('localReadTracking') &&
        json['localReadTracking'] is! bool) {
      throw StateError('localReadTracking must be a boolean.');
    }
    localReadTracking = json['localReadTracking'] == true;
    if (json.containsKey('serverReadSynchronization') &&
        json['serverReadSynchronization'] is! bool) {
      throw StateError('serverReadSynchronization must be a boolean.');
    }
    serverReadSynchronization = json['serverReadSynchronization'] == true;
    if (serverReadSynchronization &&
        (!managedEnvironment || !localReadTracking || key == null)) {
      throw StateError(
        'Read synchronization requires DEV local tracking and App Check.',
      );
    }
    final gateway = json['serverShoutCreation'];
    final commentsGateway = json['serverCommentCreation'];
    final privateRepliesGateway = json['serverPrivateReplyCreation'];
    final reactionsGateway = json['serverShoutReactions'];
    final commentReactionsGateway = json['serverCommentReactions'];
    final savesGateway = json['serverShoutSaves'];
    final reportsGateway = json['serverContentReports'];
    final archivedReports = json['serverArchivedReportLookup'];
    if (json.containsKey('serverArchivedReportLookup') &&
        archivedReports is! bool) {
      throw StateError('serverArchivedReportLookup must be a boolean.');
    }
    serverArchivedReportLookup = archivedReports == true;
    final lifecycle = json['serverContentLifecycle'];
    if (json.containsKey('serverContentLifecycle') && lifecycle is! bool) {
      throw StateError('serverContentLifecycle must be a boolean.');
    }
    serverContentLifecycle = lifecycle == true;
    final identity = json['serverArchiveIdentity'];
    if (json.containsKey('serverArchiveIdentity') && identity is! bool) {
      throw StateError('serverArchiveIdentity must be a boolean.');
    }
    serverArchiveIdentity = identity == true;
    if (serverArchiveIdentity &&
        (!managedEnvironment ||
            !serverContentLifecycle ||
            !legalPolicy.archiveDisclosureEnabled)) {
      throw StateError(
        'Archive identity requires DEV lifecycle and archive disclosure.',
      );
    }
    if (serverContentLifecycle &&
        (!managedEnvironment ||
            key == null ||
            reportsGateway != true ||
            json['serverSpatialFeed'] != true)) {
      throw StateError(
        'Content lifecycle requires DEV managed reports, spatial pages and App Check.',
      );
    }
    if (serverArchivedReportLookup && key == null) {
      throw StateError('Archived report lookup requires web App Check.');
    }
    if (key != null &&
        (key is! String || !RegExp(r'^[A-Za-z0-9_-]{20,200}$').hasMatch(key))) {
      throw StateError('Invalid reCAPTCHA Enterprise site key.');
    }
    if (gateway != null && gateway is! bool) {
      throw StateError('serverShoutCreation must be a boolean.');
    }
    if (commentsGateway != null && commentsGateway is! bool) {
      throw StateError('serverCommentCreation must be a boolean.');
    }
    if (privateRepliesGateway != null && privateRepliesGateway is! bool) {
      throw StateError('serverPrivateReplyCreation must be a boolean.');
    }
    appCheckSiteKey = key as String?;
    final accountPreparation = json['serverAccountDeletionPreparation'];
    if (json.containsKey('serverAccountDeletionPreparation') &&
        accountPreparation is! bool) {
      throw StateError('serverAccountDeletionPreparation must be a boolean.');
    }
    serverAccountDeletionPreparation = accountPreparation == true;
    final accountFinalization = json['serverAccountDeletionFinalization'];
    if (json.containsKey('serverAccountDeletionFinalization') &&
        accountFinalization is! bool) {
      throw StateError('serverAccountDeletionFinalization must be a boolean.');
    }
    serverAccountDeletionFinalization = accountFinalization == true;
    if (serverAccountDeletionFinalization &&
        (!serverAccountDeletionPreparation || key == null)) {
      throw StateError(
        'Server account deletion finalization requires preparation and App Check.',
      );
    }
    if (serverAccountDeletionPreparation && key == null) {
      throw StateError(
        'Server account deletion preparation requires web App Check.',
      );
    }
    final shoutDeletion = json['serverShoutDeletion'];
    if (json.containsKey('serverShoutDeletion') && shoutDeletion is! bool) {
      throw StateError('serverShoutDeletion must be a boolean.');
    }
    serverShoutDeletion = shoutDeletion == true;
    if (serverShoutDeletion && key == null) {
      throw StateError('Server Shout deletion requires web App Check.');
    }
    final deletionGateway = json['serverCommentDeletion'];
    if (json.containsKey('serverCommentDeletion') && deletionGateway is! bool) {
      throw StateError('serverCommentDeletion must be a boolean.');
    }
    serverCommentDeletion = deletionGateway == true;
    if (serverCommentDeletion && key == null) {
      throw StateError('Server comment deletion requires web App Check.');
    }
    if (json.containsKey('serverBusinessReview') &&
        json['serverBusinessReview'] is! bool) {
      throw StateError('serverBusinessReview must be a boolean.');
    }
    serverBusinessReview = json['serverBusinessReview'] == true;
    if (json.containsKey('serverBusinessIdentityClaims') &&
        json['serverBusinessIdentityClaims'] is! bool) {
      throw StateError('serverBusinessIdentityClaims must be a boolean.');
    }
    serverBusinessIdentityClaims = json['serverBusinessIdentityClaims'] == true;
    if (json.containsKey('serverBusinessIdentityCorrections') &&
        json['serverBusinessIdentityCorrections'] is! bool) {
      throw StateError('serverBusinessIdentityCorrections must be a boolean.');
    }
    serverBusinessIdentityCorrections =
        json['serverBusinessIdentityCorrections'] == true;
    if (serverBusinessIdentityCorrections && !serverBusinessIdentityClaims) {
      throw StateError(
        'Business identity corrections require managed identity claims.',
      );
    }
    if (serverBusinessIdentityClaims &&
        (!managedEnvironment || !serverBusinessReview || key == null)) {
      throw StateError(
        'Business identity claims require DEV Business review and App Check.',
      );
    }
    if (json.containsKey('serverBusinessPremium') &&
        json['serverBusinessPremium'] is! bool) {
      throw StateError('serverBusinessPremium must be a boolean.');
    }
    serverBusinessPremium = json['serverBusinessPremium'] == true;
    if (json.containsKey('serverBusinessBranchPremium') &&
        json['serverBusinessBranchPremium'] is! bool) {
      throw StateError('serverBusinessBranchPremium must be a boolean.');
    }
    serverBusinessBranchPremium = json['serverBusinessBranchPremium'] == true;
    if (serverBusinessBranchPremium && !serverBusinessPremium) {
      throw StateError('Branch premium requires managed Business premium.');
    }
    if (serverBusinessPremium &&
        (!managedEnvironment ||
            key == null ||
            gateway != true ||
            !serverBusinessReview)) {
      throw StateError(
        'Business premium requires DEV server publication, Business review and App Check.',
      );
    }
    if (serverBusinessReview && key == null) {
      throw StateError('Server Business review requires web App Check.');
    }
    final privateReportRemoval = json['serverPrivateReportRemoval'];
    if (json.containsKey('serverContentSanctions') &&
        json['serverContentSanctions'] is! bool) {
      throw StateError('serverContentSanctions must be a boolean.');
    }
    serverContentSanctions = json['serverContentSanctions'] == true;
    if (serverContentSanctions && key == null) {
      throw StateError('Server content sanctions require web App Check.');
    }
    if (json.containsKey('serverPublicReportRemoval') &&
        json['serverPublicReportRemoval'] is! bool) {
      throw StateError('serverPublicReportRemoval must be a boolean.');
    }
    serverPublicReportRemoval = json['serverPublicReportRemoval'] == true;
    if (serverPublicReportRemoval && key == null) {
      throw StateError('Server public report removal requires web App Check.');
    }
    if (json.containsKey('serverContentReportDecisions') &&
        json['serverContentReportDecisions'] is! bool) {
      throw StateError('serverContentReportDecisions must be a boolean.');
    }
    serverContentReportDecisions = json['serverContentReportDecisions'] == true;
    if (serverContentReportDecisions && key == null) {
      throw StateError('Server report decisions require web App Check.');
    }
    if (json.containsKey('serverPrivateReportRemoval') &&
        privateReportRemoval is! bool) {
      throw StateError('serverPrivateReportRemoval must be a boolean.');
    }
    serverPrivateReportRemoval = privateReportRemoval == true;
    if (serverPrivateReportRemoval && key == null) {
      throw StateError('Server private report removal requires web App Check.');
    }
    final privateDeletion = json['serverPrivateReplyDeletion'];
    if (json.containsKey('serverPrivateReplyDeletion') &&
        privateDeletion is! bool) {
      throw StateError('serverPrivateReplyDeletion must be a boolean.');
    }
    serverPrivateReplyDeletion = privateDeletion == true;
    if (serverPrivateReplyDeletion && key == null) {
      throw StateError('Server private reply deletion requires web App Check.');
    }
    if (json.containsKey('serverContentReports') && reportsGateway is! bool) {
      throw StateError('serverContentReports must be a boolean.');
    }
    serverContentReports = reportsGateway == true;
    if (serverContentReports && key == null) {
      throw StateError('Server content reports require web App Check.');
    }
    if (savesGateway != null && savesGateway is! bool) {
      throw StateError('serverShoutSaves must be a boolean.');
    }
    serverShoutSaves = savesGateway == true;
    if (serverShoutSaves && key == null) {
      throw StateError('Server Shout saves require web App Check.');
    }
    if (reactionsGateway != null && reactionsGateway is! bool) {
      throw StateError('serverShoutReactions must be a boolean.');
    }
    serverShoutReactions = reactionsGateway == true;
    if (commentReactionsGateway != null && commentReactionsGateway is! bool) {
      throw StateError('serverCommentReactions must be a boolean.');
    }
    serverCommentReactions = commentReactionsGateway == true;
    if (serverCommentReactions && key == null) {
      throw StateError('Server comment reactions require web App Check.');
    }
    if (serverShoutReactions && key == null) {
      throw StateError('Server Shout reactions require web App Check.');
    }
    serverShoutCreation = gateway == true;
    final spatial = json['serverSpatialFeed'];
    if (json.containsKey('serverSpatialFeed') && spatial is! bool) {
      throw StateError('serverSpatialFeed must be a boolean.');
    }
    serverSpatialFeed = spatial == true;
    if (json.containsKey('serverUnreadFeed') &&
        json['serverUnreadFeed'] is! bool) {
      throw StateError('serverUnreadFeed must be a boolean.');
    }
    serverUnreadFeed = json['serverUnreadFeed'] == true;
    if (serverUnreadFeed &&
        (!managedEnvironment ||
            !serverSpatialFeed ||
            !serverReadSynchronization)) {
      throw StateError('Unread feed requires DEV spatial feed and read sync.');
    }
    if (serverSpatialFeed &&
        (appCheckSiteKey == null ||
            !serverShoutCreation ||
            !serverShoutReactions ||
            !serverShoutDeletion ||
            !serverAccountDeletionFinalization)) {
      throw StateError('Spatial feed requires server gateways and App Check.');
    }
    serverCommentCreation = commentsGateway == true;
    serverPrivateReplyCreation = privateRepliesGateway == true;
    if (json.containsKey('serverDeltaFeed') &&
        json['serverDeltaFeed'] is! bool) {
      throw StateError('serverDeltaFeed must be a boolean.');
    }
    serverDeltaFeed = json['serverDeltaFeed'] == true;
    if (json.containsKey('serverCompactFeed') &&
        json['serverCompactFeed'] is! bool) {
      throw StateError('serverCompactFeed must be a boolean.');
    }
    serverCompactFeed = json['serverCompactFeed'] == true;
    if (serverCompactFeed && (!managedEnvironment || !serverDeltaFeed)) {
      throw StateError('Compact feed requires checked DEV delta feed.');
    }
    if (json.containsKey('serverFeedNews') && json['serverFeedNews'] is! bool) {
      throw StateError('serverFeedNews must be a boolean.');
    }
    serverFeedNews = json['serverFeedNews'] == true;
    if (json.containsKey('serverFeedMovement') &&
        json['serverFeedMovement'] is! bool) {
      throw StateError('serverFeedMovement must be a boolean.');
    }
    serverFeedMovement = json['serverFeedMovement'] == true;
    if (serverFeedMovement &&
        (!managedEnvironment || !serverDeltaFeed || !serverFeedNews)) {
      throw StateError('Feed movement requires DEV delta feed and news.');
    }
    if (serverFeedNews && (!managedEnvironment || !serverDeltaFeed)) {
      throw StateError('Feed news requires DEV delta feed.');
    }
    if (serverDeltaFeed &&
        (!managedEnvironment ||
            !serverSpatialFeed ||
            !serverUnreadFeed ||
            !serverCommentCreation ||
            !serverCommentDeletion ||
            !serverShoutSaves)) {
      throw StateError(
        'Delta feed requires DEV spatial/unread feed and server count writers.',
      );
    }
    if (serverShoutCreation && appCheckSiteKey == null) {
      throw StateError('Server Shout creation requires web App Check.');
    }
    if (serverCommentCreation && appCheckSiteKey == null) {
      throw StateError('Server comment creation requires web App Check.');
    }
    if (serverPrivateReplyCreation && appCheckSiteKey == null) {
      throw StateError('Server private replies require web App Check.');
    }
    for (final key in [
      'apiKey',
      'appId',
      'messagingSenderId',
      'projectId',
      'authDomain',
      'storageBucket',
    ]) {
      if (firebase[key] is! String ||
          (firebase[key] as String).trim().isEmpty) {
        throw StateError('Missing Firebase configuration: $key');
      }
    }
    if (json.containsKey('serverModerationQueue') &&
        json['serverModerationQueue'] is! bool) {
      throw StateError('serverModerationQueue must be a boolean.');
    }
    serverModerationQueue = json['serverModerationQueue'] == true;
    if (serverModerationQueue &&
        (!managedEnvironment ||
            key == null ||
            !serverContentLifecycle ||
            !serverContentSanctions ||
            !serverContentReportDecisions ||
            !serverPublicReportRemoval)) {
      throw StateError(
        'Moderation queue requires the complete checked DEV server path.',
      );
    }
    final project = firebase['projectId'];
    if (!RegExp(r'^[a-z][a-z0-9-]{4,28}[a-z0-9]$').hasMatch(project)) {
      throw StateError('Invalid Firebase project ID.');
    }
    if (name == 'dev' &&
        (project != 'shoutout-dev-46c81' ||
            hostingSite != 'shoutout-dev-46c81' ||
            appUrl != 'https://shoutout-dev-46c81.web.app')) {
      throw StateError('Development configuration must use the dev project.');
    }
    if (name == 'prod' &&
        (project != 'shoutout-production-a1b34' ||
            !RegExp(r'^[a-z0-9][a-z0-9-]*$').hasMatch(hostingSite) ||
            [
              'shoutout-dev-46c81',
              'shoutout-production-a1b34',
            ].contains(hostingSite) ||
            firebase['messagingSenderId'] == '696035472864' ||
            appUrl != 'https://go.shoutout-app.eu')) {
      throw StateError(
        'Production requires the shared project, a separate app Hosting site and go domain.',
      );
    }
    if (firebase['authDomain'] != '$project.firebaseapp.com' ||
        !RegExp(r'^1:\d+:web:[a-zA-Z0-9]+$').hasMatch(firebase['appId']) ||
        !(firebase['appId'] as String).startsWith(
          '1:${firebase['messagingSenderId']}:web:',
        ) ||
        ![
          '$project.firebasestorage.app',
          '$project.appspot.com',
        ].contains(firebase['storageBucket'])) {
      throw StateError(
        'Firebase web configuration does not match its project.',
      );
    }
  }

  static WebEnvironment get current {
    const raw = String.fromEnvironment('SHOUTOUT_CONFIG');
    if (raw.isEmpty) {
      throw StateError(
        'Prepare the web environment with tools/web_environment.mjs.',
      );
    }
    final environment = WebEnvironment.fromJson(
      jsonDecode(raw) as Map<String, dynamic>,
    );
    environment.validateHost(Uri.base.host);
    return environment;
  }

  void validateHost(String host) {
    final allowed = name == 'dev'
        ? [
            'localhost',
            '127.0.0.1',
            '::1',
            'shoutout-dev-46c81.web.app',
            'shoutout-dev-46c81.firebaseapp.com',
          ]
        : ['go.shoutout-app.eu'];
    if (!allowed.contains(host)) {
      throw StateError('Web host does not match the selected environment.');
    }
  }

  final String name;
  final String appUrl;
  final String hostingSite;
  final Map<String, dynamic> firebase;
  late final String? appCheckSiteKey;
  late final bool serverNickname;
  late final bool serverTechnicalLogs;
  late final bool localReadTracking;
  late final bool serverShoutCreation;
  late final bool serverReadSynchronization;
  late final bool serverSpatialFeed;
  late final bool serverDeltaFeed;
  late final bool serverCompactFeed;
  late final bool serverFeedNews;
  late final bool serverFeedMovement;
  late final bool serverUnreadFeed;
  late final bool serverCommentCreation;
  late final bool serverPrivateReplyCreation;
  late final bool serverShoutReactions;
  late final bool serverCommentReactions;
  late final bool serverShoutSaves;
  late final bool serverContentReports;
  late final bool serverArchivedReportLookup;
  late final bool registrationProtectionClient;
  late final bool registrationRecaptchaPreload;
  late final bool serverContentLifecycle;
  late final bool serverArchiveIdentity;
  late final LegalPolicy legalPolicy;
  late final bool serverCommentDeletion;
  late final bool serverPrivateReplyDeletion;
  late final bool serverPrivateReportRemoval;
  late final bool serverContentReportDecisions;
  late final bool serverPublicReportRemoval;
  late final bool serverContentSanctions;
  late final bool serverBusinessReview;
  late final bool serverBusinessIdentityClaims;
  late final bool serverBusinessIdentityCorrections;
  late final bool serverBusinessPremium;
  late final bool serverBusinessBranchPremium;
  late final bool serverBusinessLogo;
  late final bool serverModerationQueue;
  late final bool serverShoutDeletion;
  late final bool serverAccountDeletionPreparation;
  late final bool serverAccountDeletionFinalization;

  FirebaseOptions get firebaseOptions => FirebaseOptions(
    apiKey: firebase['apiKey'] as String,
    appId: firebase['appId'] as String,
    messagingSenderId: firebase['messagingSenderId'] as String,
    projectId: firebase['projectId'] as String,
    authDomain: firebase['authDomain'] as String,
    storageBucket: firebase['storageBucket'] as String,
  );
}
