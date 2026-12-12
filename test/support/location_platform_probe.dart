import 'package:geolocator/geolocator.dart';

Position probePosition([double latitude = 50]) => Position(
  latitude: latitude,
  longitude: 14,
  timestamp: DateTime.utc(2026),
  accuracy: 25,
  altitude: 0,
  altitudeAccuracy: 0,
  heading: 0,
  headingAccuracy: 0,
  speed: 0,
  speedAccuracy: 0,
);

class LocationPlatformProbe extends GeolocatorPlatform {
  bool enabled = true;
  LocationPermission permission = LocationPermission.whileInUse;
  LocationPermission requestedPermission = LocationPermission.whileInUse;
  Future<LocationPermission> Function()? permissionAnswer;
  Future<Position> Function()? positionAnswer;
  int serviceCalls = 0, checkCalls = 0, permissionCalls = 0;
  final settings = <LocationSettings>[];

  @override
  Future<bool> isLocationServiceEnabled() async {
    serviceCalls++;
    return enabled;
  }

  @override
  Future<LocationPermission> checkPermission() async {
    checkCalls++;
    return permission;
  }

  @override
  Future<LocationPermission> requestPermission() async {
    permissionCalls++;
    return await permissionAnswer?.call() ?? requestedPermission;
  }

  @override
  Future<Position> getCurrentPosition({LocationSettings? locationSettings}) {
    settings.add(locationSettings!);
    return positionAnswer?.call() ?? Future.value(probePosition());
  }
}
