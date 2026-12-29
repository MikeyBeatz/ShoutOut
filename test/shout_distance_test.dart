import 'package:cloud_firestore/cloud_firestore.dart' show GeoPoint;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shoutout/feed_page_gateway.dart';
import 'package:shoutout/geography.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart';

import 'support/location_platform_probe.dart';

Map<String, dynamic> _row(double km) {
  final now = DateTime.now();
  return {
    'id': 'distance',
    'distanceKm': km,
    'data': {
      'authorId': '',
      'authorNickname': 'Soused',
      'title': 'Dotaz',
      'text': 'Test',
      'categories': ['Dotaz'],
      'createdAt': now.millisecondsSinceEpoch,
      'expiresAt': now.add(const Duration(hours: 48)).millisecondsSinceEpoch,
    },
  };
}

Widget _cards(Shout shout, Locale locale, Brightness brightness) => MaterialApp(
  locale: locale,
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: appLocalizationDelegates,
  theme: ThemeData(brightness: brightness),
  home: Scaffold(
    body: SizedBox(
      width: 360,
      child: ListView(
        children: [
          ShoutCard(shout: shout, onSave: () {}, onReaction: (_) async {}),
          BusinessSpotlightCard(
            shout: shout,
            onSave: () {},
            onReaction: (_) async {},
          ),
        ],
      ),
    ),
  ),
);

void main() {
  test('the previous centre cannot overwrite a fresh publication fix', () {
    const point = GeoPoint(50, 14);
    const old = SpatialFeedContext(
      latitude: 50.004,
      longitude: 14,
      radiusKm: 50,
      order: 'nearest',
    );
    const moved = SpatialFeedContext(
      latitude: 50.002,
      longitude: 14,
      radiusKm: 50,
      order: 'nearest',
    );
    final fix = probePosition(50.0002);
    final first = publishedDistanceKm(
      point,
      centre: old,
      previous: old,
      fix: fix,
    );
    expect(first, closeTo(.022, .001));
    final after = publishedDistanceKm(point, centre: moved);
    expect(after, closeTo(.222, .001));
    expect(
      publishedDistanceKm(point, centre: moved, previous: old, fix: fix),
      after,
    );
    expect(publishedDistanceKm(point, centre: null), isNull);
  });

  test('a personal publication stays nearby without losing distance order', () {
    const lat = 50.6607, lon = 14.0323;
    final km =
        Geolocator.distanceBetween(
          lat,
          lon,
          publicLocationCoordinate(lat),
          publicLocationCoordinate(lon),
        ) /
        1000;
    final own = decodeSpatialFeedItem(_row(km));
    final farther = decodeSpatialFeedItem(_row(.08));
    expect(own.distanceKm, closeTo(.0395, .001));
    expect(own.distanceLabel, 'V okolí');
    expect(farther.distanceLabel, 'V okolí');
    expect(compareNearestSpatialShouts(own, farther), lessThan(0));
    own.distanceKm = .1;
    expect(own.distanceLabel, '100 m');
    // An older Shout retains its original public location and distance.
    expect(decodeSpatialFeedItem(_row(.407)).distanceLabel, '407 m');
  });

  test('zero from a list without a fix is distinct from measured zero', () {
    final row = _row(0);
    expect(decodeSpatialFeedItem(row).distanceLabel, 'V okolí');
    final unknown = decodeListingShout(row);
    expect(unknown.distanceLabel, isNull);
    expect(decodeListingShout(_row(.02)).distanceLabel, 'V okolí');
    unknown.distanceKm = 0;
    expect(unknown.distanceLabel, 'V okolí');
    expect(() => decodeListingShout(_row(-1)), throwsStateError);
  });

  const nearby = {
    'cs': 'V okolí',
    'en': 'Nearby',
    'de': 'In der Nähe',
    'pl': 'W pobliżu',
    'sk': 'V okolí',
    'uk': 'Поруч',
    'vi': 'Gần đây',
    'it': 'Nelle vicinanze',
    'fr': 'À proximité',
    'eo': 'Proksime',
  };
  for (final locale in AppLocalizations.supportedLocales) {
    testWidgets('nearby on both mobile cards in ${locale.languageCode}', (
      tester,
    ) async {
      final label = nearby[locale.languageCode]!;
      final shout = decodeSpatialFeedItem(_row(.09999));
      for (final brightness in Brightness.values) {
        await tester.pumpWidget(_cards(shout, locale, brightness));
        await tester.pumpAndSettle();
        expect(find.textContaining(label), findsNWidgets(2));
        expect(find.textContaining('100 m'), findsNothing);
        expect(tester.takeException(), isNull);
      }
    });
  }

  testWidgets('omit unknown distance and restore the numeric boundary', (
    tester,
  ) async {
    final shout = decodeListingShout(_row(0));
    Future<void> render() async {
      await tester.pumpWidget(
        _cards(shout, const Locale('cs'), Brightness.light),
      );
      await tester.pumpAndSettle();
    }

    await render();
    expect(find.textContaining('V okolí'), findsNothing);
    expect(find.textContaining('Vzdálenost od podniku'), findsNothing);
    expect(find.textContaining(RegExp(r'^(null|0 m)? · ')), findsNothing);
    shout.distanceKm = .1;
    await render();
    expect(find.textContaining('100 m · '), findsOneWidget);
    expect(find.text('Vzdálenost od podniku: 100 m'), findsOneWidget);
  });
}
