// Explicit Chrome suite. Only the isolated test origin is used.
import 'package:shoutout/app_check_bootstrap.dart';
import 'package:shoutout/app_check_bootstrap_web.dart';
import 'package:test/test.dart';
import 'package:web/web.dart' as web;

void main() {
  test(
    'a missing or stale provider is ready before the first lookup',
    () async {
      const type = 'FlutterFire-[DEFAULT]-recaptchaType';
      const key = 'FlutterFire-[DEFAULT]-recaptchaSiteKey';
      const current = 'synthetic-enterprise-site-key';
      final local = web.window.localStorage;
      final session = web.window.sessionStorage;
      for (final storage in [local, session]) {
        for (final name in [type, key]) {
          final previous = storage.getItem(name);
          addTearDown(() {
            if (previous == null) {
              storage.removeItem(name);
            } else {
              storage.setItem(name, previous);
            }
          });
        }
      }
      session.setItem(type, 'recaptcha-v3');
      session.setItem(key, 'legacy');
      for (final previous in [null, 'old', current]) {
        local.removeItem(type);
        local.removeItem(key);
        if (previous != null) {
          local.setItem(type, 'enterprise');
          local.setItem(key, previous);
        }
        final ok = await startWithAppCheck(
          protectedSiteKey: current,
          prepare: prepareWebAppCheck,
          initialize: () async {
            expect(local.getItem(type), 'enterprise');
            expect(local.getItem(key), current);
          },
        );
        expect(ok, isTrue);
        expect(session.getItem(type), 'recaptcha-v3');
        expect(session.getItem(key), 'legacy');
      }
    },
  );
}
