import 'dart:async';
import 'dart:js_interop';

import 'package:geolocator/geolocator.dart';
import 'package:web/web.dart' as web;

/// geolocator_web 4.1.4 passes microseconds to a millisecond API. Keep the
/// browser's own deadline so permission and visibility waits do not consume it.
Future<Position> browserLocationFix(
  LocationAccuracy accuracy,
  Duration timeout,
) async {
  final fix = Completer<web.GeolocationPosition>();
  web.window.navigator.geolocation.getCurrentPosition(
    (web.GeolocationPosition value) {
      if (!fix.isCompleted) fix.complete(value);
    }.toJS,
    (web.GeolocationPositionError error) {
      if (fix.isCompleted) return;
      fix.completeError(switch (error.code) {
        web.GeolocationPositionError.PERMISSION_DENIED =>
          const PermissionDeniedException('Location permission denied'),
        web.GeolocationPositionError.TIMEOUT => TimeoutException(
          'Location fix timed out',
        ),
        _ => const PositionUpdateException('Location unavailable'),
      });
    }.toJS,
    web.PositionOptions(
      enableHighAccuracy: switch (accuracy) {
        LocationAccuracy.high ||
        LocationAccuracy.best ||
        LocationAccuracy.bestForNavigation => true,
        _ => false,
      },
      timeout: timeout.inMilliseconds,
      maximumAge: 0,
    ),
  );
  final position = await fix.future;
  final coords = position.coords;
  return Position(
    latitude: coords.latitude,
    longitude: coords.longitude,
    timestamp: DateTime.fromMillisecondsSinceEpoch(position.timestamp),
    accuracy: coords.accuracy,
    altitude: coords.altitude ?? 0,
    altitudeAccuracy: coords.altitudeAccuracy ?? 0,
    heading: coords.heading ?? 0,
    headingAccuracy: 0,
    speed: coords.speed ?? 0,
    speedAccuracy: 0,
  );
}
