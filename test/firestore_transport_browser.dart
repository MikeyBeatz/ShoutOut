// Run with flutter test --platform chrome test/firestore_transport_browser.dart.
import 'dart:ui_web' as ui_web;

import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/firestore_transport_web.dart';

void main() {
  final browser = ui_web.browser;
  final originalEngine = browser.debugBrowserEngineOverride;
  final originalSystem = browser.debugOperatingSystemOverride;
  tearDown(() {
    browser.debugBrowserEngineOverride = originalEngine;
    browser.debugOperatingSystemOverride = originalSystem;
  });

  test('ordinary Chrome keeps the SDK defaults', () {
    expect(webFirestoreSettings, isNull);
  });

  for (final (engine, system) in [
    (ui_web.BrowserEngine.webkit, ui_web.OperatingSystem.macOs),
    (ui_web.BrowserEngine.webkit, ui_web.OperatingSystem.iOs),
    (ui_web.BrowserEngine.blink, ui_web.OperatingSystem.iOs),
    (ui_web.BrowserEngine.firefox, ui_web.OperatingSystem.iOs),
  ]) {
    test('$engine on $system forces only long polling', () {
      browser.debugBrowserEngineOverride = engine;
      browser.debugOperatingSystemOverride = system;
      final settings = webFirestoreSettings!;
      expect(settings.webExperimentalForceLongPolling, isTrue);
      expect(settings.webExperimentalAutoDetectLongPolling, isNull);
      expect(settings.host, isNull);
      expect(settings.persistenceEnabled, isNull);
    });
  }

  for (final system in [
    ui_web.OperatingSystem.android,
    ui_web.OperatingSystem.windows,
    ui_web.OperatingSystem.macOs,
    ui_web.OperatingSystem.linux,
  ]) {
    test('Chrome and Firefox on $system leave Firestore unchanged', () {
      browser.debugOperatingSystemOverride = system;
      for (final engine in [
        ui_web.BrowserEngine.blink,
        ui_web.BrowserEngine.firefox,
      ]) {
        browser.debugBrowserEngineOverride = engine;
        expect(webFirestoreSettings, isNull);
      }
    });
  }
}
