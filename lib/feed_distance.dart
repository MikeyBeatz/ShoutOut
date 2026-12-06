import 'dart:math' as math;
import 'package:flutter/material.dart';

const feedDistanceOptions = [1, 3, 5, 10, 20, 50];
const feedDistanceField = 'feedMaximumDistanceKm';

class FeedDistanceViewChoice {
  const FeedDistanceViewChoice(this.order, this.category);
  final String order;
  final String? category;
}

int feedMaximumDistance(Object? value) =>
    value is int && feedDistanceOptions.contains(value) ? value : 50;

double promotionMaximumDistance(num maximum) =>
    math.min(20.0, maximum.toDouble());

/// Conservative cell intersection, before requesting a promotion's full body.
/// Boundary cells still need the authoritative distance returned by the server.
bool promotionCellMayIntersect(
  String hash,
  double latitude,
  double longitude,
  num maximum,
) {
  if (!latitude.isFinite ||
      !longitude.isFinite ||
      latitude.abs() > 90 ||
      longitude.abs() > 180) {
    return false;
  }
  if (hash.isEmpty || hash.length > 12) return false;
  const alphabet = '0123456789bcdefghjkmnpqrstuvwxyz';
  var south = -90.0, north = 90.0, west = -180.0, east = 180.0, even = true;
  for (final char in hash.split('')) {
    final value = alphabet.indexOf(char);
    if (value < 0) return false;
    for (var mask = 16; mask > 0; mask >>= 1) {
      if (even) {
        final mid = (west + east) / 2;
        if (value & mask != 0) {
          west = mid;
        } else {
          east = mid;
        }
      } else {
        final mid = (south + north) / 2;
        if (value & mask != 0) {
          south = mid;
        } else {
          north = mid;
        }
      }
      even = !even;
    }
  }
  const radians = math.pi / 180, earth = 6371.01;
  final lat = (south + north) / 2, lon = (west + east) / 2;
  final a =
      math.pow(math.sin((lat - latitude) * radians / 2), 2) +
      math.cos(latitude * radians) *
          math.cos(lat * radians) *
          math.pow(math.sin((lon - longitude) * radians / 2), 2);
  final distance = 2 * earth * math.asin(math.sqrt(a.clamp(0, 1)));
  // A meridian + parallel path is an upper bound, including polar cells.
  final cover = earth * radians * ((north - south) + (east - west)) / 2;
  // Keep the coarse filter conservative across spherical/WGS84 calculations.
  return distance <=
      promotionMaximumDistance(maximum) * 1.01 + cover + 0.000001;
}

class FeedDistanceScope extends InheritedWidget {
  const FeedDistanceScope({
    super.key,
    required this.maximumKm,
    this.ready = true,
    this.initialTab = 0,
    this.onTabChanged,
    this.initialFilters,
    this.onFiltersChanged,
    required super.child,
  });
  final int maximumKm;
  final bool ready;
  final int initialTab;
  final ValueChanged<int>? onTabChanged;
  final FeedDistanceViewChoice? initialFilters;
  final ValueChanged<FeedDistanceViewChoice>? onFiltersChanged;
  static FeedDistanceViewChoice? choice(BuildContext context) => context
      .getInheritedWidgetOfExactType<FeedDistanceScope>()
      ?.initialFilters;
  static void rememberChoice(
    BuildContext context,
    FeedDistanceViewChoice choice,
  ) => context
      .getInheritedWidgetOfExactType<FeedDistanceScope>()
      ?.onFiltersChanged
      ?.call(choice);
  static int tab(BuildContext context) =>
      context.getInheritedWidgetOfExactType<FeedDistanceScope>()?.initialTab ??
      0;
  static void rememberTab(BuildContext context, int tab) => context
      .getInheritedWidgetOfExactType<FeedDistanceScope>()
      ?.onTabChanged
      ?.call(tab);
  static bool isReady(BuildContext context) =>
      context.getInheritedWidgetOfExactType<FeedDistanceScope>()?.ready ?? true;
  static int read(BuildContext context) =>
      context.getInheritedWidgetOfExactType<FeedDistanceScope>()?.maximumKm ??
      50;
  @override
  bool updateShouldNotify(FeedDistanceScope oldWidget) =>
      maximumKm != oldWidget.maximumKm || ready != oldWidget.ready;
}

/// Do not start a feed from an old disk-cached preference. A confirmed change
/// retires the entire old feed session, cursors, requests and news subscription.
class FeedDistanceBoundary extends StatefulWidget {
  const FeedDistanceBoundary({
    super.key,
    required this.userId,
    required this.maximumKm,
    required this.confirmed,
    required this.child,
  });
  final String userId;
  final int maximumKm;
  final bool confirmed;
  final Widget child;
  @override
  State<FeedDistanceBoundary> createState() => _FeedDistanceBoundaryState();
}

class _FeedDistanceBoundaryState extends State<FeedDistanceBoundary> {
  int? _maximum;
  int _tab = 0;
  FeedDistanceViewChoice? _filters;
  @override
  void initState() {
    super.initState();
    if (widget.confirmed) _maximum = widget.maximumKm;
  }

  @override
  void didUpdateWidget(FeedDistanceBoundary oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.userId != widget.userId) {
      _maximum = null;
      _tab = 0;
      _filters = null;
    }
    if (widget.confirmed) {
      _maximum = widget.maximumKm;
    }
  }

  @override
  Widget build(BuildContext context) {
    final viewer = widget.userId;
    return FeedDistanceScope(
      maximumKm: _maximum ?? 50,
      ready: _maximum != null,
      initialTab: _tab,
      initialFilters: _filters,
      onFiltersChanged: (choice) {
        if (mounted && widget.userId == viewer) _filters = choice;
      },
      onTabChanged: (value) {
        if (mounted && widget.userId == viewer && value >= 0 && value <= 3) {
          _tab = value;
        }
      },
      child: KeyedSubtree(
        key: ValueKey((widget.userId, _maximum)),
        child: widget.child,
      ),
    );
  }
}
