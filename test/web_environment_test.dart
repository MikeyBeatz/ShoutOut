import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/web_environment.dart';

Map<String, dynamic> gatewayFixture() => {
  ...jsonDecode(File('config/dev.json').readAsStringSync())
      as Map<String, dynamic>,
  'serverDeltaFeed': false,
  'serverCompactFeed': false,
  'serverFeedNews': false,
  'serverFeedMovement': false,
  'serverSpatialFeed': false,
  'serverReadSynchronization': false,
  'serverUnreadFeed': false,
  'serverContentReportDecisions': false,
  'serverPublicReportRemoval': false,
  'serverContentSanctions': false,
  'serverBusinessReview': false,
};

void main() {
  test('technical oversight is an opt-in DEV web feature with App Check', () {
    final config = gatewayFixture();
    expect(WebEnvironment.fromJson(config).serverTechnicalLogs, isFalse);
    final active = {...config, 'serverTechnicalLogs': true};
    expect(WebEnvironment.fromJson(active).serverTechnicalLogs, isTrue);
    for (final patch in [
      {'serverTechnicalLogs': 'true'},
      {'serverTechnicalLogs': 1},
      {'serverTechnicalLogs': null},
      {'environment': 'prod'},
      {'appCheckSiteKey': null},
    ]) {
      expect(
        () => WebEnvironment.fromJson({...active, ...patch}),
        throwsStateError,
      );
    }
  });

  test(
    'nickname authority defaults off and requires an explicit DEV App Check boolean',
    () {
      final config = gatewayFixture();
      expect(WebEnvironment.fromJson(config).serverNickname, false);
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverNickname': true,
        }).serverNickname,
        true,
      );
      for (final value in ['true', 1, null]) {
        expect(
          () => WebEnvironment.fromJson({...config, 'serverNickname': value}),
          throwsStateError,
        );
      }
      final noKey = {...config, 'serverNickname': true}
        ..remove('appCheckSiteKey');
      expect(() => WebEnvironment.fromJson(noKey), throwsStateError);
    },
  );
  test('registration release profile is explicit, consistent and DEV only', () {
    final config = gatewayFixture();
    expect(WebEnvironment.fromJson(config).registrationProtectionClient, false);
    expect(WebEnvironment.fromJson(config).registrationRecaptchaPreload, false);
    expect(
      () => WebEnvironment.fromJson({
        ...config,
        'registrationRecaptchaPreload': true,
      }),
      throwsStateError,
    );
    for (final phase in ['compatible', 'observe']) {
      final candidate = {
        ...config,
        'registrationProtectionPhase': phase,
        'registrationProtectionClient': true,
        'registrationRecaptchaPreload': true,
      };
      expect(
        WebEnvironment.fromJson(candidate).registrationRecaptchaPreload,
        true,
      );
      expect(
        WebEnvironment.fromJson(candidate).registrationProtectionClient,
        true,
      );
      for (final patch in [
        {'registrationProtectionClient': false},
        {'registrationProtectionClient': 'true'},
        {'registrationRecaptchaPreload': 'true'},
        {'registrationRecaptchaPreload': null},
        {'registrationProtectionPhase': 'ENFORCE'},
        {'environment': 'prod'},
        {'appCheckSiteKey': null},
        {'appCheckSiteKey': ''},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...candidate, ...patch}),
          throwsStateError,
        );
      }
    }
    expect(
      () => WebEnvironment.fromJson({
        ...config,
        'registrationProtectionClient': true,
      }),
      throwsStateError,
    );
  });
  test(
    'compact transport is opt-in DEV only and old configurations remain valid',
    () {
      final config =
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(WebEnvironment.fromJson(config).serverCompactFeed, isTrue);
      final legacy = {...config}..remove('serverCompactFeed');
      expect(WebEnvironment.fromJson(legacy).serverCompactFeed, isFalse);
      for (final patch in [
        {'serverCompactFeed': 'true'},
        {'serverDeltaFeed': false},
        {'environment': 'prod'},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...config, ...patch}),
          throwsStateError,
        );
      }
    },
  );
  test(
    'Business logo processing stays off and only accepts checked DEV App Check',
    () {
      final config = gatewayFixture();
      expect(WebEnvironment.fromJson(config).serverBusinessLogo, false);
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverBusinessLogo': true,
        }).serverBusinessLogo,
        true,
      );
      for (final patch in [
        {'serverBusinessLogo': 'true'},
        {'serverBusinessLogo': true, 'environment': 'prod'},
        {'serverBusinessLogo': true, 'appCheckSiteKey': null},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...config, ...patch}),
          throwsStateError,
        );
      }
    },
  );
  test(
    'moderation queue is off and requires the complete managed DEV stack',
    () {
      final config =
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(WebEnvironment.fromJson(config).serverModerationQueue, isFalse);
      final candidate = {
        ...config,
        'serverModerationQueue': true,
        'serverContentLifecycle': true,
      };
      expect(WebEnvironment.fromJson(candidate).serverModerationQueue, isTrue);
      for (final patch in [
        {'serverModerationQueue': 'true'},
        {'serverContentLifecycle': false},
        {'serverContentSanctions': false},
        {'serverContentReportDecisions': false},
        {'serverPublicReportRemoval': false},
        {'environment': 'prod'},
        {'appCheckSiteKey': ''},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...candidate, ...patch}),
          throwsStateError,
        );
      }
    },
  );
  test('content lifecycle is off by default and rejects an invalid flag', () {
    final config =
        jsonDecode(File('config/dev.json').readAsStringSync())
            as Map<String, dynamic>;
    expect(WebEnvironment.fromJson(config).serverContentLifecycle, isFalse);
    expect(
      () => WebEnvironment.fromJson({
        ...config,
        'serverContentLifecycle': true,
        'serverSpatialFeed': false,
      }),
      throwsStateError,
    );
    expect(
      () => WebEnvironment.fromJson({
        ...config,
        'serverContentLifecycle': 'true',
      }),
      throwsStateError,
    );
    expect(
      WebEnvironment.fromJson({
        ...config,
        'serverContentLifecycle': true,
      }).serverContentLifecycle,
      isTrue,
    );
    expect(
      () => WebEnvironment.fromJson({
        ...config,
        'environment': 'prod',
        'serverContentLifecycle': true,
      }),
      throwsStateError,
    );
  });
  test('movement is DEV-only and requires news and delta', () {
    final dev =
        jsonDecode(File('config/dev.json').readAsStringSync())
            as Map<String, dynamic>;
    expect(WebEnvironment.fromJson(dev).serverFeedMovement, isTrue);
    for (final patch in [
      {'serverFeedMovement': 'true'},
      {'serverFeedNews': false},
      {'serverDeltaFeed': false},
      {'environment': 'prod'},
    ]) {
      expect(
        () => WebEnvironment.fromJson({...dev, ...patch}),
        throwsStateError,
      );
    }
    expect(
      WebEnvironment.fromJson(
        jsonDecode(File('config/prod.json').readAsStringSync())
            as Map<String, dynamic>,
      ).serverFeedMovement,
      isFalse,
    );
  });
  test('B4b news is active in DEV and requires delta feed', () {
    final config =
        jsonDecode(File('config/dev.json').readAsStringSync())
            as Map<String, dynamic>;
    expect(WebEnvironment.fromJson(config).serverFeedNews, isTrue);
    expect(
      WebEnvironment.fromJson({
        ...config,
        'serverFeedNews': true,
      }).serverFeedNews,
      isTrue,
    );
    for (final patch in [
      {'serverFeedNews': 'true'},
      {'serverFeedNews': true, 'serverDeltaFeed': false},
    ]) {
      expect(
        () => WebEnvironment.fromJson({...config, ...patch}),
        throwsStateError,
      );
    }
    final prod =
        jsonDecode(File('config/prod.json').readAsStringSync())
            as Map<String, dynamic>;
    expect(WebEnvironment.fromJson(prod).serverFeedNews, isFalse);
  });
  test('B4 client is active in DEV and requires all count writers', () {
    final dev =
        jsonDecode(File('config/dev.json').readAsStringSync())
            as Map<String, dynamic>;
    expect(WebEnvironment.fromJson(dev).serverDeltaFeed, isTrue);
    expect(
      WebEnvironment.fromJson({
        ...dev,
        'serverDeltaFeed': true,
      }).serverDeltaFeed,
      isTrue,
    );
    for (final key in [
      'serverSpatialFeed',
      'serverUnreadFeed',
      'serverCommentCreation',
      'serverCommentDeletion',
      'serverShoutSaves',
    ]) {
      expect(
        () => WebEnvironment.fromJson({
          ...dev,
          'serverDeltaFeed': true,
          key: false,
        }),
        throwsStateError,
      );
    }
    expect(
      () => WebEnvironment.fromJson({...dev, 'serverDeltaFeed': 'true'}),
      throwsStateError,
    );
  });
  test('B3 flag defaults off and needs DEV feed/read synchronization', () {
    final dev =
        jsonDecode(File('config/dev.json').readAsStringSync())
            as Map<String, dynamic>;
    expect(WebEnvironment.fromJson(dev).serverUnreadFeed, isTrue);
    dev['serverDeltaFeed'] = false;
    dev['serverCompactFeed'] = false;
    dev['serverFeedNews'] = false;
    dev['serverFeedMovement'] = false;
    expect(
      WebEnvironment.fromJson(
        {...dev}..remove('serverUnreadFeed'),
      ).serverUnreadFeed,
      isFalse,
    );
    expect(
      WebEnvironment.fromJson({
        ...dev,
        'serverUnreadFeed': true,
      }).serverUnreadFeed,
      isTrue,
    );
    for (final broken in [
      {...dev, 'serverUnreadFeed': 'true'},
      {...dev, 'serverUnreadFeed': true, 'serverReadSynchronization': false},
      {...dev, 'serverUnreadFeed': true, 'serverSpatialFeed': false},
    ]) {
      expect(() => WebEnvironment.fromJson(broken), throwsStateError);
    }
  });

  test(
    'read synchronization is enabled only in DEV and requires local tracking and App Check',
    () {
      expect(
        WebEnvironment.fromJson(
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>,
        ).serverReadSynchronization,
        isTrue,
      );
      final dev = gatewayFixture();
      expect(WebEnvironment.fromJson(dev).serverReadSynchronization, isFalse);
      expect(
        WebEnvironment.fromJson(
          {...dev}..remove('serverReadSynchronization'),
        ).serverReadSynchronization,
        isFalse,
      );
      expect(
        WebEnvironment.fromJson({
          ...dev,
          'serverReadSynchronization': true,
        }).serverReadSynchronization,
        isTrue,
      );
      for (final value in [null, 'true', 1]) {
        expect(
          () => WebEnvironment.fromJson({
            ...dev,
            'serverReadSynchronization': value,
          }),
          throwsStateError,
        );
      }
      expect(
        () => WebEnvironment.fromJson({
          ...dev,
          'serverReadSynchronization': true,
          'localReadTracking': false,
        }),
        throwsStateError,
      );
      final prod =
          jsonDecode(File('config/prod.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(WebEnvironment.fromJson(prod).serverReadSynchronization, isFalse);
      expect(
        () => WebEnvironment.fromJson({
          ...prod,
          'serverReadSynchronization': true,
          'localReadTracking': true,
          'appCheckSiteKey': 'x' * 40,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'local reading is explicit in DEV, defaults off and rejects invalid configuration',
    () {
      final dev = gatewayFixture();
      expect(WebEnvironment.fromJson(dev).localReadTracking, isTrue);
      expect(
        WebEnvironment.fromJson(
          {...dev}..remove('localReadTracking'),
        ).localReadTracking,
        isFalse,
      );
      for (final value in [null, 1, 'true']) {
        expect(
          () => WebEnvironment.fromJson({...dev, 'localReadTracking': value}),
          throwsStateError,
        );
      }
      expect(
        WebEnvironment.fromJson(
          jsonDecode(File('config/prod.json').readAsStringSync())
              as Map<String, dynamic>,
        ).localReadTracking,
        isFalse,
      );
    },
  );
  test(
    'spatial feed defaults off, requires server gateways and rejects invalid flags',
    () {
      expect(
        WebEnvironment.fromJson(
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>,
        ).serverSpatialFeed,
        isTrue,
      );
      final dev = gatewayFixture();
      expect(
        WebEnvironment.fromJson(
          {...dev}..remove('serverSpatialFeed'),
        ).serverSpatialFeed,
        isFalse,
      );
      expect(
        WebEnvironment.fromJson({
          ...dev,
          'serverSpatialFeed': true,
        }).serverSpatialFeed,
        isTrue,
      );
      for (final value in [null, 'true', 1]) {
        expect(
          () => WebEnvironment.fromJson({...dev, 'serverSpatialFeed': value}),
          throwsStateError,
        );
      }
      for (final key in [
        'serverShoutCreation',
        'serverShoutReactions',
        'serverShoutDeletion',
        'serverAccountDeletionFinalization',
      ]) {
        expect(
          () => WebEnvironment.fromJson({
            ...dev,
            'serverSpatialFeed': true,
            key: false,
          }),
          throwsStateError,
        );
      }
      expect(
        () => WebEnvironment.fromJson({
          ...dev,
          'environment': 'prod',
          'serverSpatialFeed': true,
        }),
        throwsStateError,
      );
      final production =
          jsonDecode(File('config/prod.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(
        () => WebEnvironment.fromJson({
          ...production,
          'appCheckSiteKey': 'x' * 40,
          'serverSpatialFeed': true,
          'serverShoutCreation': true,
          'serverShoutReactions': true,
          'serverShoutDeletion': true,
          'serverAccountDeletionPreparation': true,
          'serverAccountDeletionFinalization': true,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'account finalization defaults off and requires preparation and App Check',
    () {
      final config = (gatewayFixture())
        ..remove('serverAccountDeletionFinalization');
      expect(
        WebEnvironment.fromJson(config).serverAccountDeletionFinalization,
        isFalse,
      );
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverAccountDeletionFinalization': true,
        }).serverAccountDeletionFinalization,
        isTrue,
      );
      for (final invalid in [null, 'true', 1]) {
        expect(
          () => WebEnvironment.fromJson({
            ...config,
            'serverAccountDeletionFinalization': invalid,
          }),
          throwsStateError,
        );
      }
      expect(
        () => WebEnvironment.fromJson({
          ...config,
          'serverAccountDeletionFinalization': true,
          'serverAccountDeletionPreparation': false,
        }),
        throwsStateError,
      );
      final disabled = {...config}..remove('appCheckSiteKey');
      for (final key
          in disabled.keys.where((key) => key.startsWith('server')).toList()) {
        disabled[key] = false;
      }
      expect(
        () => WebEnvironment.fromJson({
          ...disabled,
          'serverAccountDeletionFinalization': true,
          'serverAccountDeletionPreparation': true,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'account deletion preparation defaults off and independently requires App Check and a boolean',
    () {
      final config = (gatewayFixture())
        ..remove('serverAccountDeletionPreparation')
        ..['serverAccountDeletionFinalization'] = false;
      expect(
        WebEnvironment.fromJson(config).serverAccountDeletionPreparation,
        isFalse,
      );
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverAccountDeletionPreparation': true,
        }).serverAccountDeletionPreparation,
        isTrue,
      );
      for (final invalid in [null, 'true', 1]) {
        expect(
          () => WebEnvironment.fromJson({
            ...config,
            'serverAccountDeletionPreparation': invalid,
          }),
          throwsStateError,
        );
      }
      final disabled = {...config}..remove('appCheckSiteKey');
      for (final key
          in disabled.keys.where((key) => key.startsWith('server')).toList()) {
        disabled[key] = false;
      }
      expect(
        () => WebEnvironment.fromJson({
          ...disabled,
          'serverAccountDeletionPreparation': true,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'content reports default off and independently require a boolean and App Check',
    () {
      final config = gatewayFixture()..remove('serverContentReports');
      expect(WebEnvironment.fromJson(config).serverContentReports, isFalse);
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverContentReports': true,
        }).serverContentReports,
        isTrue,
      );
      for (final invalid in [null, 'true', 1, <String, dynamic>{}]) {
        expect(
          () => WebEnvironment.fromJson({
            ...config,
            'serverContentReports': invalid,
          }),
          throwsStateError,
        );
      }
      final withoutAppCheck =
          {
              ...config,
              'serverShoutCreation': false,
              'serverCommentCreation': false,
              'serverPrivateReplyCreation': false,
              'serverShoutReactions': false,
              'serverCommentReactions': false,
              'serverShoutSaves': false,
            }
            ..remove('appCheckSiteKey')
            ..['serverContentReports'] = false
            ..['serverPrivateReplyDeletion'] = false
            ..['serverPrivateReportRemoval'] = false
            ..['serverCommentDeletion'] = false
            ..['serverShoutDeletion'] = false
            ..['serverArchivedReportLookup'] = false
            ..['serverAccountDeletionPreparation'] = false
            ..['serverAccountDeletionFinalization'] = false;
      expect(
        WebEnvironment.fromJson(withoutAppCheck).serverContentReports,
        isFalse,
      );
      expect(
        () => WebEnvironment.fromJson({
          ...withoutAppCheck,
          'serverContentReports': true,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'Shout saves default off and independently require App Check and a boolean',
    () {
      final config = gatewayFixture()..remove('serverShoutSaves');
      expect(WebEnvironment.fromJson(config).serverShoutSaves, isFalse);
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverShoutSaves': true,
        }).serverShoutSaves,
        isTrue,
      );
      expect(
        () => WebEnvironment.fromJson({...config, 'serverShoutSaves': 'true'}),
        throwsStateError,
      );
      final withoutAppCheck =
          {
              ...config,
              'serverShoutCreation': false,
              'serverCommentCreation': false,
              'serverPrivateReplyCreation': false,
              'serverShoutReactions': false,
              'serverCommentReactions': false,
            }
            ..remove('appCheckSiteKey')
            ..['serverContentReports'] = false
            ..['serverPrivateReplyDeletion'] = false
            ..['serverPrivateReportRemoval'] = false
            ..['serverCommentDeletion'] = false
            ..['serverShoutDeletion'] = false
            ..['serverArchivedReportLookup'] = false
            ..['serverAccountDeletionPreparation'] = false
            ..['serverAccountDeletionFinalization'] = false;
      expect(
        WebEnvironment.fromJson(withoutAppCheck).serverShoutSaves,
        isFalse,
      );
      expect(
        () => WebEnvironment.fromJson({
          ...withoutAppCheck,
          'serverShoutSaves': true,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'comment reactions are independently optional and require App Check',
    () {
      final config = gatewayFixture()..remove('serverCommentReactions');
      expect(WebEnvironment.fromJson(config).serverCommentReactions, isFalse);
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverCommentReactions': true,
        }).serverCommentReactions,
        isTrue,
      );
      expect(
        () => WebEnvironment.fromJson({
          ...config,
          'serverCommentReactions': 'true',
        }),
        throwsStateError,
      );
      expect(
        () => WebEnvironment.fromJson({
          ...config,
          'appCheckSiteKey': null,
          'serverContentReports': false,
          'serverPrivateReplyDeletion': false,
          'serverCommentDeletion': false,
          'serverShoutDeletion': false,
          'serverShoutSaves': false,
          'serverShoutCreation': false,
          'serverCommentCreation': false,
          'serverPrivateReplyCreation': false,
          'serverShoutReactions': false,
          'serverCommentReactions': true,
        }),
        throwsStateError,
      );
    },
  );
  test('Shout reaction gateway defaults off and requires App Check', () {
    final config = gatewayFixture()..remove('serverShoutReactions');
    expect(WebEnvironment.fromJson(config).serverShoutReactions, isFalse);
    expect(
      WebEnvironment.fromJson({
        ...config,
        'serverShoutReactions': true,
      }).serverShoutReactions,
      isTrue,
    );
    for (final invalid in [
      {...config, 'serverShoutReactions': 'true'},
      {
        ...config,
        'appCheckSiteKey': null,
        'serverContentReports': false,
        'serverPrivateReplyDeletion': false,
        'serverCommentDeletion': false,
        'serverShoutDeletion': false,
        'serverShoutSaves': false,
        'serverShoutCreation': false,
        'serverCommentCreation': false,
        'serverPrivateReplyCreation': false,
        'serverShoutReactions': true,
        'serverCommentReactions': false,
      },
    ]) {
      expect(() => WebEnvironment.fromJson(invalid), throwsStateError);
    }
  });
  test('web initialization has no implicit development fallback', () {
    expect(() => WebEnvironment.current, throwsStateError);
  });

  Map<String, dynamic> development() =>
      jsonDecode(File('config/dev.json').readAsStringSync())
          as Map<String, dynamic>;

  test('web configuration keeps Firebase and email return URL together', () {
    final environment = WebEnvironment.fromJson(development());
    expect(environment.firebaseOptions.projectId, 'shoutout-dev-46c81');
    expect(environment.appUrl, 'https://shoutout-dev-46c81.web.app');
    expect(() => environment.validateHost('localhost'), returnsNormally);
    expect(
      () => environment.validateHost('shoutout-dev-46c81.web.app'),
      returnsNormally,
    );
    expect(
      () => environment.validateHost('go.shoutout-app.eu'),
      throwsStateError,
    );
  });

  Map<String, dynamic> production() {
    final config = development();
    for (final key in config.keys.toList()) {
      if (key.startsWith('server') || key == 'localReadTracking') {
        config[key] = false;
      }
    }
    config['environment'] = 'prod';
    config['serverReadSynchronization'] = false;
    config['serverUnreadFeed'] = false;
    config['serverDeltaFeed'] = false;
    config['serverCompactFeed'] = false;
    config['serverFeedNews'] = false;
    config['serverFeedMovement'] = false;
    config['appUrl'] = 'https://go.shoutout-app.eu';
    config['hostingSite'] = 'example-shoutout-live';
    config['firebase']['projectId'] = 'shoutout-production-a1b34';
    config['firebase']['messagingSenderId'] = '123456789000';
    config['firebase']['appId'] = '1:123456789000:web:abc123';
    config['firebase']['authDomain'] =
        'shoutout-production-a1b34.firebaseapp.com';
    config['firebase']['storageBucket'] =
        'shoutout-production-a1b34.firebasestorage.app';
    return config;
  }

  test('production accepts the shared project with a separate app site', () {
    final environment = WebEnvironment.fromJson(production());
    expect(environment.firebaseOptions.projectId, 'shoutout-production-a1b34');
    expect(environment.hostingSite, 'example-shoutout-live');
  });

  test('server publishing requires a valid web App Check configuration', () {
    final withoutAppCheck = development()
      ..remove('appCheckSiteKey')
      ..['serverShoutSaves'] = false
      ..['serverCommentCreation'] = false
      ..['serverShoutReactions'] = false
      ..['serverCommentReactions'] = false
      ..['serverPrivateReplyCreation'] = false;
    final defaultConfig = gatewayFixture()..remove('serverShoutCreation');
    expect(WebEnvironment.fromJson(defaultConfig).serverShoutCreation, isFalse);
    for (final change in [
      {'serverShoutCreation': true},
      {'serverShoutCreation': 'true'},
      {'appCheckSiteKey': ''},
    ]) {
      expect(
        () => WebEnvironment.fromJson({...withoutAppCheck, ...change}),
        throwsStateError,
      );
    }
    final environment = WebEnvironment.fromJson({
      ...development(),
      'appCheckSiteKey': 'test-only-recaptcha-enterprise-key',
      'serverShoutCreation': true,
    });
    expect(environment.serverShoutCreation, isTrue);
  });

  test('server comments are independent and require App Check', () {
    final config = development()
      ..remove('serverCommentCreation')
      ..['serverFeedNews'] = false
      ..['serverFeedMovement'] = false
      ..['serverCompactFeed'] = false
      ..['serverDeltaFeed'] = false;
    expect(WebEnvironment.fromJson(config).serverCommentCreation, isFalse);
    expect(
      WebEnvironment.fromJson({
        ...config,
        'serverCommentCreation': true,
      }).serverCommentCreation,
      isTrue,
    );
    for (final invalid in [
      {...config, 'serverCommentCreation': 'true'},
      {
        ...config,
        'appCheckSiteKey': null,
        'serverContentReports': false,
        'serverPrivateReplyDeletion': false,
        'serverCommentDeletion': false,
        'serverShoutDeletion': false,
        'serverShoutSaves': false,
        'serverShoutCreation': false,
        'serverCommentCreation': true,
        'serverPrivateReplyCreation': false,
        'serverShoutReactions': false,
        'serverCommentReactions': false,
      },
    ]) {
      expect(() => WebEnvironment.fromJson(invalid), throwsStateError);
    }
  });

  test(
    'private reply gateway defaults off and requires independent App Check validation',
    () {
      final config = development()..remove('serverPrivateReplyCreation');
      expect(
        WebEnvironment.fromJson(config).serverPrivateReplyCreation,
        isFalse,
      );
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverPrivateReplyCreation': true,
        }).serverPrivateReplyCreation,
        isTrue,
      );
      for (final invalid in [
        {...config, 'serverPrivateReplyCreation': 'true'},
        {
          ...config,
          'appCheckSiteKey': null,
          'serverContentReports': false,
          'serverPrivateReplyDeletion': false,
          'serverCommentDeletion': false,
          'serverShoutDeletion': false,
          'serverShoutSaves': false,
          'serverShoutCreation': false,
          'serverCommentCreation': false,
          'serverPrivateReplyCreation': true,
          'serverShoutReactions': false,
          'serverCommentReactions': false,
        },
      ]) {
        expect(() => WebEnvironment.fromJson(invalid), throwsStateError);
      }
    },
  );

  test('production refuses development and unapproved projects', () {
    for (final project in ['shoutout-dev-46c81', 'unapproved-project']) {
      final config = production();
      config['firebase']['projectId'] = project;
      config['firebase']['authDomain'] = '$project.firebaseapp.com';
      config['firebase']['storageBucket'] = '$project.firebasestorage.app';
      expect(() => WebEnvironment.fromJson(config), throwsStateError);
    }
  });

  test(
    'production refuses the landing site, development site and missing site',
    () {
      for (final site in [
        'shoutout-production-a1b34',
        'shoutout-dev-46c81',
        '',
      ]) {
        final config = production();
        config['hostingSite'] = site;
        expect(() => WebEnvironment.fromJson(config), throwsStateError);
      }
    },
  );

  test('production uses the go domain and refuses other hosts', () {
    final environment = WebEnvironment.fromJson(production());
    expect(
      () => environment.validateHost('go.shoutout-app.eu'),
      returnsNormally,
    );
    for (final host in [
      'shoutout-dev-46c81.web.app',
      'shoutout-app.eu',
      'localhost',
    ]) {
      expect(() => environment.validateHost(host), throwsStateError);
    }
  });

  test('incomplete or inconsistent configuration is rejected', () {
    expect(() => WebEnvironment.fromJson({}), throwsStateError);
    for (final field in [
      'apiKey',
      'appId',
      'projectId',
      'authDomain',
      'storageBucket',
    ]) {
      final config = development();
      config['firebase'][field] = '';
      expect(() => WebEnvironment.fromJson(config), throwsStateError);
    }
    final config = development();
    config['firebase']['messagingSenderId'] = '0';
    expect(() => WebEnvironment.fromJson(config), throwsStateError);
  });
}
