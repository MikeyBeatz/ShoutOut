import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/geography.dart';
import 'package:shoutout/geography_attribution.dart';

void main() {
  for (final brightness in Brightness.values) {
    testWidgets(
      'Geoapify sources are visible and individually linked in $brightness',
      (tester) async {
        final opened = <String>[];
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(brightness: brightness),
            home: Scaffold(
              body: GeographyAttribution(
                geography: ShoutGeography.fromData({
                  'provider': 'geoapify',
                  'countryCode': 'CZ',
                }),
                onOpen: opened.add,
              ),
            ),
          ),
        );
        expect(find.text('Geoapify'), findsOneWidget);
        expect(find.text('© OpenStreetMap'), findsOneWidget);
        await tester.tap(
          find.byKey(const ValueKey('geography-source-geoapify')),
        );
        await tester.tap(
          find.byKey(const ValueKey('geography-source-openstreetmap')),
        );
        expect(opened, ['geoapify', 'openstreetmap']);
        expect(tester.takeException(), isNull);
      },
    );
  }
  testWidgets('legacy geography adds no source buttons', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: GeographyAttribution(geography: ShoutGeography(geohash: '')),
      ),
    );
    expect(find.byType(TextButton), findsNothing);
  });
}
