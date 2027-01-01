// firebase_core_web initializes App Check before Auth, but only a saved
// provider can run that early. The explicit activate() in main is too late
// for the first lookup of a user already persisted in IndexedDB.
//
// Mirror only firebase_app_check_web's two public configuration values for
// the default app. The plugin contract is checked in app_check_bootstrap_test.
bool prepareAppCheckProvider(
  String siteKey, {
  required String? Function(String) read,
  required void Function(String, String) write,
}) {
  const type = 'FlutterFire-[DEFAULT]-recaptchaType';
  const key = 'FlutterFire-[DEFAULT]-recaptchaSiteKey';
  try {
    if (read(type) != 'enterprise') write(type, 'enterprise');
    if (read(key) != siteKey) write(key, siteKey);
    // Some browsers discard writes silently. Do not initialize Auth with
    // a missing or stale provider, even if a legacy sessionStorage pair exists.
    return read(type) == 'enterprise' && read(key) == siteKey;
  } catch (_) {
    return false;
  }
}

Future<bool> startWithAppCheck({
  required String? protectedSiteKey,
  required bool Function(String) prepare,
  required Future<void> Function() initialize,
}) async {
  if (protectedSiteKey == null) {
    await initialize();
    return true;
  }
  if (!prepare(protectedSiteKey)) return false;
  try {
    // Both FlutterFire initializers write the pair again, even if it already
    // matched. A later storage failure must still lead to a usable retry.
    await initialize();
    return true;
  } catch (_) {
    return false;
  }
}
