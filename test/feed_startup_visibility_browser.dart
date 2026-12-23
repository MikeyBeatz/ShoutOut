// Explicit local Chrome widget suite; no Firebase, credentials or live data.
import 'dart:async';
import 'dart:js_interop';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:web/web.dart' as web;
import 'package:geolocator/geolocator.dart';
import 'package:shoutout/location_acquisition.dart';
import 'support/location_platform_probe.dart';
import 'package:shoutout/read_state_platform.dart';
import 'package:shoutout/read_state_store.dart';
import 'package:shoutout/read_sync_controller.dart';
import 'package:shoutout/read_tracking_controller.dart';
import 'package:shoutout/read_tracking_widgets.dart';
import 'package:shoutout/visible_page_activity.dart';

@JS('Object.defineProperty')
external void defineProperty(
  JSObject target,
  JSString key,
  JSObject descriptor,
);
@JS('Reflect.deleteProperty')
external JSBoolean deleteProperty(JSObject target, JSString key);

class BrowserState {
  BrowserState() {
    defineProperty(
      web.document,
      'visibilityState'.toJS,
      {
            'configurable': true,
            'get': (() => (visible ? 'visible' : 'hidden').toJS).toJS,
          }.jsify()!
          as JSObject,
    );
    defineProperty(
      web.document,
      'hasFocus'.toJS,
      {'configurable': true, 'value': (() => focused.toJS).toJS}.jsify()!
          as JSObject,
    );
    emit();
  }
  bool visible = true, focused = true;
  void emit() {
    web.document.dispatchEvent(web.Event('visibilitychange'));
    web.window.dispatchEvent(web.Event(focused ? 'focus' : 'blur'));
  }

  void dispose() {
    deleteProperty(web.document, 'visibilityState'.toJS);
    deleteProperty(web.document, 'hasFocus'.toJS);
    emit();
  }
}

class ReadingFixture {
  ReadingFixture() {
    sessions = ReadSessions(
      storeFactory: MemoryReadStateStore.new,
      syncFactory: (scope, store, accept) => ReadSyncController(
        scope: scope,
        store: store,
        currentScope: () => sessions.value?.scope,
        upload: (_) async => {'version': 1, 'revision': 0, 'items': []},
        download: (request) async {
          downloads++;
          return await nextDownload?.call(request) ?? empty;
        },
        onMerged: accept,
      ),
    )..configure('local-browser-test');
  }
  static const empty = {'version': 1, 'revision': 0, 'items': [], 'next': null};
  late final ReadSessions sessions;
  int downloads = 0;
  Future<Object?> Function(Map<String, Object?>)? nextDownload;
  Widget root({Widget child = const SizedBox.shrink()}) => MaterialApp(
    builder: (_, body) => ReadTrackingRoot(sessions: sessions, child: body!),
    home: Scaffold(body: child),
  );
}

void main() {
  late BrowserState browser;
  late ReadingFixture fixture;
  setUp(() {
    browser = BrowserState();
    fixture = ReadingFixture();
  });
  Future<void> clean(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox.shrink());
    fixture.sessions.dispose();
    browser.dispose();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
  }

  testWidgets(
    'web one-shot fixes pass millisecond deadlines to navigator and preserve browser errors',
    (tester) async {
      addTearDown(() => clean(tester));
      final requests =
          <
            ({
              JSFunction success,
              JSFunction error,
              web.PositionOptions options,
            })
          >[];
      void capture(
        JSFunction success,
        JSFunction error,
        web.PositionOptions options,
      ) {
        requests.add((success: success, error: error, options: options));
      }

      // Shadow the browser API before constructing the real acquisition path.
      // No device location or permission prompt is involved.
      final navigator = web.window.navigator;
      defineProperty(
        navigator,
        'geolocation'.toJS,
        {
              'configurable': true,
              'value': {'getCurrentPosition': capture.toJS},
            }.jsify()!
            as JSObject,
      );
      addTearDown(() {
        deleteProperty(navigator, 'geolocation'.toJS);
      });
      final acquisition = LocationAcquisition();
      addTearDown(acquisition.dispose);
      final feed = acquisition.acquire();
      expect(identical(feed, acquisition.acquire()), isTrue);
      final publish = acquisition.acquire(
        accuracy: LocationAccuracy.high,
        timeout: const Duration(seconds: 15),
      );
      expect(requests, hasLength(2));
      expect(requests.first.options.timeout, 8000);
      expect(requests.first.options.enableHighAccuracy, isFalse);
      expect(requests.last.options.timeout, 15000);
      expect(requests.last.options.enableHighAccuracy, isTrue);
      expect(
        requests.map((request) => request.options.maximumAge),
        everyElement(0),
      );
      await tester.pump(const Duration(seconds: 16));
      requests.first.error.callAsFunction(null, {'code': 3}.jsify());
      requests.last.success.callAsFunction(
        null,
        {
          'timestamp': 1700000000000,
          'coords': {
            'latitude': 50.25,
            'longitude': 14.5,
            'accuracy': 12.5,
            'altitude': null,
            'altitudeAccuracy': null,
            'heading': null,
            'speed': null,
          },
        }.jsify(),
      );
      expect((await feed).result, LocationRefreshResult.timedOut);
      final position = (await publish).position!;
      expect(position.latitude, 50.25);
      expect(position.longitude, 14.5);
      expect(position.accuracy, 12.5);
      expect(position.timestamp.millisecondsSinceEpoch, 1700000000000);
      expect(position.altitude, 0);

      for (final (code, result) in [
        (1, LocationRefreshResult.permissionDenied),
        (2, LocationRefreshResult.unavailable),
      ]) {
        final retry = acquisition.acquire();
        requests.last.error.callAsFunction(null, {'code': code}.jsify());
        expect((await retry).result, result);
      }
      expect(requests, hasLength(4));
    },
  );

  testWidgets(
    'permission focus changes retain one browser fix and continue the visible read barrier',
    (tester) async {
      addTearDown(() => clean(tester));
      await tester.pumpWidget(fixture.root());
      fixture.sessions.retainViewer('viewer');
      final position = Completer<Position>();
      final platform = LocationPlatformProbe()
        ..positionAnswer = () => position.future;
      final acquisition = LocationAcquisition(platform: platform);
      final activity = VisiblePageActivity();
      addTearDown(acquisition.dispose);
      addTearDown(activity.dispose);
      browser.focused = false;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pump();
      expect(activity.value, isTrue);
      await fixture.sessions.synchronizeForFeed('viewer');
      final pending = acquisition.acquire();
      expect(identical(pending, acquisition.acquire()), isTrue);
      var received = false;
      pending.then((_) => received = true);
      await tester.pump(const Duration(seconds: 9));
      expect(received, isFalse);
      position.complete(probePosition());
      expect((await pending).result, LocationRefreshResult.available);
      expect(platform.settings.length, 1);
      expect(platform.settings.single.timeLimit, const Duration(seconds: 8));
      expect(platform.permissionCalls + platform.checkCalls, 0);
    },
  );

  testWidgets(
    'hidden and visible transitions do not duplicate a pending fix; a changed account cannot consume it',
    (tester) async {
      addTearDown(() => clean(tester));
      await tester.pumpWidget(fixture.root());
      var scope = 'viewer';
      final position = Completer<Position>();
      final platform = LocationPlatformProbe()
        ..positionAnswer = () => position.future;
      final acquisition = LocationAcquisition(
        platform: platform,
        currentScope: () => scope,
      );
      addTearDown(acquisition.dispose);
      final first = acquisition.acquire();
      browser.visible = false;
      browser.emit();
      await tester.pump();
      browser.visible = true;
      browser.emit();
      await tester.pump();
      expect(identical(first, acquisition.acquire()), isTrue);
      scope = 'another-viewer';
      position.complete(probePosition());
      expect((await first).position, isNull);
      expect(platform.settings.length, 1);
    },
  );

  testWidgets('visible inactive startup passes the real read barrier', (
    tester,
  ) async {
    addTearDown(() => clean(tester));
    browser.focused = false;
    browser.emit();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await tester.pumpWidget(fixture.root());
    fixture.sessions.retainViewer('viewer');
    await fixture.sessions.synchronizeForFeed('viewer');
    expect(fixture.sessions.value!.sync!.feedSnapshotReady, isTrue);
    expect(fixture.downloads, 2); // Startup plus one captured feed boundary.
    expect(browserPageVisibility.value, isTrue);
    expect(browserReadActivity.value, isFalse);
    final count = fixture.downloads;
    for (var i = 0; i < 5; i++) {
      browser.focused = true;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      browser.focused = false;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    }
    await tester.pump();
    expect(fixture.downloads, count);
  });

  testWidgets('hidden startup performs no download until visibility returns', (
    tester,
  ) async {
    addTearDown(() => clean(tester));
    browser.visible = false;
    browser.focused = false;
    browser.emit();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    await tester.pumpWidget(fixture.root());
    fixture.sessions.retainViewer('viewer');
    await expectLater(
      fixture.sessions.synchronizeForFeed('viewer'),
      throwsStateError,
    );
    expect(fixture.downloads, 0);
    browser.visible = true;
    browser.emit();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await tester.pump();
    await fixture.sessions.synchronizeForFeed('viewer');
    expect(fixture.sessions.value!.sync!.feedSnapshotReady, isTrue);
    expect(fixture.downloads, 2);
  });

  testWidgets(
    'hiding in flight rejects the old feed boundary and resumes safely',
    (tester) async {
      addTearDown(() => clean(tester));
      final response = Completer<Object?>();
      fixture.nextDownload = (_) => response.future;
      await tester.pumpWidget(fixture.root());
      fixture.sessions.retainViewer('viewer');
      final pending = fixture.sessions.synchronizeForFeed('viewer');
      final rejected = expectLater(pending, throwsStateError);
      await tester.pump();
      expect(fixture.downloads, 1);
      browser.visible = false;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      response.complete(ReadingFixture.empty);
      await rejected;
      expect(fixture.sessions.value!.sync!.feedSnapshotReady, isFalse);
      expect(fixture.downloads, 1);
      fixture.nextDownload = null;
      browser.visible = true;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await fixture.sessions.synchronizeForFeed('viewer');
      expect(fixture.sessions.value!.sync!.feedSnapshotReady, isTrue);
    },
  );

  testWidgets(
    'an old account response cannot complete the new account startup',
    (tester) async {
      addTearDown(() => clean(tester));
      final response = Completer<Object?>();
      fixture.nextDownload = (_) => response.future;
      await tester.pumpWidget(fixture.root());
      fixture.sessions.retainViewer('old-viewer');
      final rejected = expectLater(
        fixture.sessions.synchronizeForFeed('old-viewer'),
        throwsStateError,
      );
      await tester.pump();
      fixture.nextDownload = null;
      fixture.sessions.retainViewer('new-viewer');
      response.complete(ReadingFixture.empty);
      await rejected;
      await fixture.sessions.synchronizeForFeed('new-viewer');
      expect(fixture.sessions.value!.scope.userId, 'new-viewer');
      expect(fixture.sessions.value!.sync!.feedSnapshotReady, isTrue);
    },
  );

  for (final malformed in [false, true]) {
    testWidgets(
      'a ${malformed ? 'malformed' : 'failed'} download still fails',
      (tester) async {
        addTearDown(() => clean(tester));
        fixture.nextDownload = (_) async {
          if (!malformed) throw StateError('Synthetic offline failure');
          return {'version': 1, 'revision': 0, 'items': 'invalid'};
        };
        await tester.pumpWidget(fixture.root());
        fixture.sessions.retainViewer('viewer');
        await expectLater(
          fixture.sessions.synchronizeForFeed('viewer'),
          throwsStateError,
        );
        expect(fixture.sessions.value!.sync!.feedSnapshotReady, isFalse);
        expect(fixture.sessions.value!.sync!.lastError, isNotNull);
        final beforeFocus = fixture.downloads;
        browser.focused = false;
        browser.emit();
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.inactive,
        );
        browser.focused = true;
        browser.emit();
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pump();
        expect(fixture.downloads, beforeFocus);
      },
    );
  }

  testWidgets(
    'unfocused loading never qualifies reading before a focused second',
    (tester) async {
      addTearDown(() => clean(tester));
      browser.focused = false;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      final content = ReadContent(
        shoutId: 'local-content',
        title: 'Title',
        text: 'Body',
        expiresAt: DateTime.now().add(const Duration(days: 1)),
      );
      final epoch = tester.binding.clock.now();
      await tester.pumpWidget(
        fixture.root(
          child: Center(
            child: ReadTrackedContent(
              content: content,
              title: const Text('Title'),
              body: const Text('Body'),
              clock: () => tester.binding.clock.now().difference(epoch),
            ),
          ),
        ),
      );
      fixture.sessions.retainViewer('viewer');
      await tester.pump();
      await fixture.sessions.synchronizeForFeed('viewer');
      await tester.pump(const Duration(seconds: 2));
      expect(fixture.sessions.value!.contains(content), isFalse);
      browser.focused = true;
      browser.emit();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 999));
      expect(fixture.sessions.value!.contains(content), isFalse);
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump();
      expect(fixture.sessions.value!.contains(content), isTrue);
      final activity = VisiblePageActivity();
      expect(activity.value, isTrue);
      activity.dispose();
    },
  );
}
