import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/production_profile.dart';
import 'package:shoutout/web_environment.dart';
import 'package:shoutout/deletion_write_policy.dart';

Map<String, dynamic> candidate(String phase) => {
  ...jsonDecode(File('config/prod.json').readAsStringSync())
      as Map<String, dynamic>,
  for (final key in productionFeatures)
    key:
        !(phase == 'rollback' &&
            productionRollbackDisabledFeatures.contains(key)),
  'runtimeProfile': 'managed-v1',
  'productionReleasePhase': phase,
  'productionPlanDigest': 'a' * 64,
  'appCheckSiteKey': 'synthetic_production_site_key_1234567890',
  'legalVersion': '2026-11-27',
};
void main() {
  test('client/server share the exact production dependency contract', () {
    final contract = jsonDecode(
      File('functions/production_profile_contract.js')
          .readAsStringSync()
          .replaceFirst(RegExp(r'^export default\s+'), '')
          .replaceFirst(RegExp(r';\s*$'), ''),
    );
    expect(productionFeatures, contract['features']);
    expect(
      productionRollbackDisabledFeatures,
      contract['rollbackDisabledFeatures'],
    );
  });
  test(
    'production defaults off; a complete explicit profile accepts only its exact host and project',
    () {
      final defaults =
          jsonDecode(File('config/prod.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(defaults['runtimeProfile'], 'off');
      expect(validateProductionWebProfile(defaults), false);
      expect(WebEnvironment.fromJson(defaults).serverContentLifecycle, false);
      for (final phase in ['active', 'rollback']) {
        final config = candidate(phase);
        expect(validateProductionWebProfile(config), true);
        final env = WebEnvironment.fromJson(config);
        env.validateHost('go.shoutout-app.eu');
        expect(
          () => env.validateHost('shoutout-dev-46c81.web.app'),
          throwsStateError,
        );
        expect(
          env.serverContentLifecycle &&
              env.serverArchiveIdentity &&
              env.serverBusinessBranchPremium,
          true,
        );
        expect(env.serverCompactFeed, phase == 'active');
        expect(env.serverBusinessIdentityCorrections, phase == 'active');
        expect(
          env.serverBusinessIdentityClaims && env.serverModerationQueue,
          true,
        );
        expect(env.legalPolicy.version, '2026-11-27');
        final deletion = DeletionWritePolicy.forClient(
          projectId: env.firebaseOptions.projectId,
          web: env,
        );
        expect(
          deletion.preparation &&
              deletion.finalization &&
              deletion.shoutDeletion,
          true,
        );
      }
    },
  );
  test(
    'each absent or changed dependency is rejected instead of activating a partial path',
    () {
      for (final phase in ['active', 'rollback']) {
        for (final key in productionFeatures) {
          for (final replacement in [null, 'true', !candidate(phase)[key]]) {
            expect(
              () => WebEnvironment.fromJson({
                ...candidate(phase),
                key: replacement,
              }),
              throwsStateError,
              reason: '$phase/$key',
            );
          }
          final missing = candidate(phase)..remove(key);
          expect(
            () => WebEnvironment.fromJson(missing),
            throwsStateError,
            reason: '$phase/$key missing',
          );
        }
      }
      for (final patch in [
        {'runtimeProfile': 'off'},
        {'runtimeProfile': null},
        {'serverUnknownFeature': true},
        {'runtimeProfile': 'typo'},
        {'productionReleasePhase': 'off'},
        {'productionPlanDigest': ''},
        {'productionPlanDigest': 'x' * 64},
        {'appCheckSiteKey': null},
        {'hostingSite': 'shoutout-production-a1b34'},
        {'appUrl': 'https://shoutout-dev-46c81.web.app'},
        {'environment': 'dev'},
        {'legalVersion': '2026-07-25'},
        {
          'firebase': jsonDecode(
            File('config/dev.json').readAsStringSync(),
          )['firebase'],
        },
      ]) {
        expect(
          () => WebEnvironment.fromJson({...candidate('active'), ...patch}),
          throwsStateError,
        );
      }
    },
  );
}
