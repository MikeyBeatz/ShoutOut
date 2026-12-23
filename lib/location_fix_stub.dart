import 'package:geolocator/geolocator.dart';

Future<Position> browserLocationFix(
  LocationAccuracy accuracy,
  Duration timeout,
) => throw UnsupportedError('Browser geolocation requires a web target');
