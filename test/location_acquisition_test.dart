import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shoutout/location_acquisition.dart';
import 'support/location_platform_probe.dart';

void main() {
  testWidgets(
    'web waits for the permission/fix result past eight seconds and shares overlapping requests',
    (tester) async {
      final position = Completer<Position>();
      final platform = LocationPlatformProbe()
        ..positionAnswer = () => position.future;
      final loader = LocationAcquisition(isWeb: true, platform: platform);
      addTearDown(loader.dispose);
      var completed = false;
      final first = loader.acquire()..then((_) => completed = true);
      expect(identical(first, loader.acquire()), isTrue);
      await tester.pump(const Duration(seconds: 9));
      expect(completed, isFalse);
      expect(platform.settings.length, 1);
      expect(platform.settings.single.timeLimit, const Duration(seconds: 8));
      expect(
        platform.serviceCalls + platform.checkCalls + platform.permissionCalls,
        0,
      );
      position.complete(probePosition());
      expect((await first).result, LocationRefreshResult.available);
      expect((await first).position!.latitude, 50);
      expect(platform.settings.length, 1);
    },
  );

  test(
    'injected web fixes share only identical deadlines and keep subsecond precision',
    () async {
      final platform = LocationPlatformProbe();
      final loader = LocationAcquisition(isWeb: true, platform: platform);
      addTearDown(loader.dispose);
      const short = Duration(milliseconds: 1250);
      final normal = loader.acquire();
      final custom = loader.acquire(timeout: short);
      expect(identical(custom, loader.acquire(timeout: short)), isTrue);
      expect(platform.settings.map((setting) => setting.timeLimit), [
        const Duration(seconds: 8),
        short,
      ]);
      expect((await normal).result, LocationRefreshResult.available);
      expect((await custom).result, LocationRefreshResult.available);
    },
  );

  test(
    'completed fixes are not cached and a high-accuracy publication does not join a feed request',
    () async {
      final feed = Completer<Position>(), publication = Completer<Position>();
      final platform = LocationPlatformProbe();
      platform.positionAnswer = () =>
          platform.settings.last.accuracy == LocationAccuracy.high
          ? publication.future
          : feed.future;
      final loader = LocationAcquisition(isWeb: true, platform: platform);
      addTearDown(loader.dispose);
      final normal = loader.acquire();
      final fresh = loader.acquire(
        accuracy: LocationAccuracy.high,
        timeout: const Duration(seconds: 15),
      );
      expect(platform.settings.length, 2);
      expect(platform.settings.last.timeLimit, const Duration(seconds: 15));
      feed.complete(probePosition());
      publication.complete(probePosition(51));
      expect((await normal).position!.latitude, 50);
      expect((await fresh).position!.latitude, 51);
      platform.positionAnswer = () async => probePosition(52);
      expect((await loader.acquire()).position!.latitude, 52);
      expect(platform.settings.length, 3);
    },
  );

  test(
    'a position timeout is not permission denial and a new attempt can succeed',
    () async {
      final platform = LocationPlatformProbe()
        ..positionAnswer = () async => throw TimeoutException('synthetic');
      final loader = LocationAcquisition(isWeb: true, platform: platform);
      addTearDown(loader.dispose);
      final failed = await loader.acquire();
      expect(failed.result, LocationRefreshResult.timedOut);
      expect(failed.position, isNull);
      expect(
        locationFeedFailureMessage(failed.result),
        isNot(contains('povol')),
      );
      platform.positionAnswer = () async => probePosition();
      expect((await loader.acquire()).result, LocationRefreshResult.available);
      expect(platform.settings.length, 2);
    },
  );

  test(
    'provider unavailability and genuine denial have different messages',
    () async {
      final platform = LocationPlatformProbe()
        ..positionAnswer = () async =>
            throw StateError('synthetic unavailable');
      final loader = LocationAcquisition(isWeb: true, platform: platform);
      addTearDown(loader.dispose);
      final unavailable = await loader.acquire();
      expect(unavailable.result, LocationRefreshResult.unavailable);
      expect(
        locationFeedFailureMessage(unavailable.result),
        isNot(contains('povol')),
      );
      platform.positionAnswer = () async =>
          throw const PermissionDeniedException('synthetic denial');
      final denied = await loader.acquire();
      expect(denied.result, LocationRefreshResult.permissionDenied);
      expect(locationFeedFailureMessage(denied.result), contains('povol'));
      expect(platform.permissionCalls, 0);
    },
  );

  test(
    'account changes discard late fixes and do not share requests across accounts',
    () async {
      var scope = 'first';
      final one = Completer<Position>(), two = Completer<Position>();
      final platform = LocationPlatformProbe()
        ..positionAnswer = () => scope == 'first' ? one.future : two.future;
      final loader = LocationAcquisition(
        isWeb: true,
        platform: platform,
        currentScope: () => scope,
      );
      addTearDown(loader.dispose);
      final old = loader.acquire();
      scope = 'second';
      final current = loader.acquire();
      expect(platform.settings.length, 2);
      two.complete(probePosition(51));
      one.complete(probePosition());
      expect((await current).position!.latitude, 51);
      expect((await old).result, LocationRefreshResult.unavailable);
      expect((await old).position, isNull);
    },
  );

  test('disposal prevents late results and new SDK requests', () async {
    final pending = Completer<Position>();
    final platform = LocationPlatformProbe()
      ..positionAnswer = () => pending.future;
    final loader = LocationAcquisition(isWeb: true, platform: platform);
    final old = loader.acquire();
    loader.dispose();
    pending.complete(probePosition());
    expect((await old).position, isNull);
    expect((await loader.acquire()).position, isNull);
    expect(platform.settings.length, 1);
  });

  test(
    'native disabled services and declined permissions do not acquire a position',
    () async {
      final platform = LocationPlatformProbe()..enabled = false;
      final loader = LocationAcquisition(isWeb: false, platform: platform);
      addTearDown(loader.dispose);
      expect(
        (await loader.acquire()).result,
        LocationRefreshResult.servicesDisabled,
      );
      expect(platform.checkCalls, 0);
      platform.enabled = true;
      platform.permission = LocationPermission.deniedForever;
      expect(
        (await loader.acquire()).result,
        LocationRefreshResult.permissionDeniedForever,
      );
      expect(platform.permissionCalls, 0);
      platform.permission = LocationPermission.denied;
      platform.requestedPermission = LocationPermission.denied;
      expect(
        (await loader.acquire()).result,
        LocationRefreshResult.permissionDenied,
      );
      expect(platform.permissionCalls, 1);
      expect(platform.settings, isEmpty);
    },
  );

  testWidgets(
    'native permission wait is preserved and its position timeout remains bounded',
    (tester) async {
      final permission = Completer<LocationPermission>(),
          position = Completer<Position>();
      final platform = LocationPlatformProbe()
        ..permission = LocationPermission.denied;
      platform.permissionAnswer = () => permission.future;
      platform.positionAnswer = () => position.future;
      final loader = LocationAcquisition(isWeb: false, platform: platform);
      addTearDown(loader.dispose);
      final pending = loader.acquire();
      await tester.pump(const Duration(seconds: 9));
      expect(platform.settings, isEmpty);
      permission.complete(LocationPermission.whileInUse);
      await tester.pump();
      expect(platform.settings.single.timeLimit, isNull);
      await tester.pump(const Duration(seconds: 9));
      expect((await pending).result, LocationRefreshResult.timedOut);
      position.complete(probePosition());
      await tester.pump();
    },
  );
}
