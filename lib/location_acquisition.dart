import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import 'location_fix_stub.dart'
    if (dart.library.js_interop) 'location_fix_web.dart';

enum LocationRefreshResult {
  available,
  servicesDisabled,
  permissionDenied,
  permissionDeniedForever,
  timedOut,
  unavailable,
}

class LocationResolution {
  const LocationResolution.available(Position value)
    : position = value,
      result = LocationRefreshResult.available;
  const LocationResolution.failure(this.result)
    : assert(result != LocationRefreshResult.available),
      position = null;

  final Position? position;
  final LocationRefreshResult result;
}

/// Shares only in-flight fixes with the same account, accuracy and deadline.
/// Successful results are not cached: publishing still obtains a fresh fix.
class LocationAcquisition {
  LocationAcquisition({
    this.isWeb = kIsWeb,
    GeolocatorPlatform? platform,
    Object? Function()? currentScope,
  }) : _platform =
           platform ?? (isWeb && kIsWeb ? null : GeolocatorPlatform.instance),
       _currentScope = currentScope ?? (() => null);

  final bool isWeb;
  final GeolocatorPlatform? _platform;
  final Object? Function() _currentScope;
  final _pending =
      <(Object?, LocationAccuracy, Duration), Future<LocationResolution>>{};
  bool _disposed = false;

  Future<LocationResolution> acquire({
    Duration timeout = const Duration(seconds: 8),
    LocationAccuracy accuracy = LocationAccuracy.medium,
  }) {
    if (_disposed) {
      return Future.value(
        const LocationResolution.failure(LocationRefreshResult.unavailable),
      );
    }
    final scope = _currentScope(), key = (scope, accuracy, timeout);
    return _pending.putIfAbsent(
      key,
      () => _resolve(timeout, accuracy)
          .then(
            (value) => !_disposed && _currentScope() == scope
                ? value
                : const LocationResolution.failure(
                    LocationRefreshResult.unavailable,
                  ),
          )
          .whenComplete(() {
            _pending.remove(key);
          }),
    );
  }

  Future<LocationResolution> _resolve(
    Duration timeout,
    LocationAccuracy accuracy,
  ) async {
    try {
      final platform = _platform;
      if (platform == null) {
        return LocationResolution.available(
          await browserLocationFix(accuracy, timeout),
        );
      }
      if (!isWeb) {
        if (!await platform.isLocationServiceEnabled()) {
          return const LocationResolution.failure(
            LocationRefreshResult.servicesDisabled,
          );
        }
        var permission = await platform.checkPermission();
        if (permission == LocationPermission.denied) {
          permission = await platform.requestPermission();
        }
        if (permission == LocationPermission.deniedForever) {
          return const LocationResolution.failure(
            LocationRefreshResult.permissionDeniedForever,
          );
        }
        if (permission == LocationPermission.denied) {
          return const LocationResolution.failure(
            LocationRefreshResult.permissionDenied,
          );
        }
      }
      // Injected web platforms also own their permission and fix deadline.
      final pending = platform.getCurrentPosition(
        locationSettings: LocationSettings(
          accuracy: accuracy,
          timeLimit: isWeb ? timeout : null,
        ),
      );
      final position = await (isWeb ? pending : pending.timeout(timeout));
      return LocationResolution.available(position);
    } on PermissionDeniedException {
      return const LocationResolution.failure(
        LocationRefreshResult.permissionDenied,
      );
    } on TimeoutException {
      return const LocationResolution.failure(LocationRefreshResult.timedOut);
    } catch (_) {
      return const LocationResolution.failure(
        LocationRefreshResult.unavailable,
      );
    }
  }

  void dispose() {
    _disposed = true;
    _pending.clear();
  }
}

String locationFeedFailureMessage(
  LocationRefreshResult result,
) => switch (result) {
  LocationRefreshResult.permissionDenied ||
  LocationRefreshResult.permissionDeniedForever =>
    'Pro zobrazení okolí povol polohu.',
  LocationRefreshResult.timedOut =>
    'Polohu se nepodařilo zjistit včas. Přejdi na otevřené místo a zkus to znovu.',
  _ => 'Polohu se nepodařilo zjistit. Zkontroluj připojení a polohové služby.',
};
