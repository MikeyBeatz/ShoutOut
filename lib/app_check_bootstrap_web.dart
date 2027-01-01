import 'package:web/web.dart' as web;

import 'app_check_bootstrap.dart';

bool prepareWebAppCheck(String siteKey) => prepareAppCheckProvider(
  siteKey,
  read: (key) => web.window.localStorage.getItem(key),
  write: (key, value) => web.window.localStorage.setItem(key, value),
);

void retryWebStartup() => web.window.location.reload();
