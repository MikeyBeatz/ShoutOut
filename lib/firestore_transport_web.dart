import 'dart:ui_web' as ui_web;

import 'package:cloud_firestore/cloud_firestore.dart';

Settings? get webFirestoreSettings {
  final browser = ui_web.browser;
  if (!browser.isSafari &&
      browser.operatingSystem != ui_web.OperatingSystem.iOs) {
    return null;
  }
  // WebKit #322545 can stall a streamed watch until the next network chunk.
  // Finish each response with its data. Leave auto-detection unset when forced.
  return const Settings(webExperimentalForceLongPolling: true);
}
