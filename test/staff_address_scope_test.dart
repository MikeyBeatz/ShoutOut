import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shoutout/address_autocomplete.dart';

const _region = StaffAddressScope(global: false, subdivision: 'CZ-42');
const _country = StaffAddressScope(global: false, country: 'CZ');
const _world = StaffAddressScope(global: true);

AddressSelection _place({
  String country = 'CZ',
  String? iso,
  String? state,
  double lat = 50.53,
  double lon = 14.13,
}) => AddressSelection(
  formatted: 'Litoměřice, Ústecký kraj',
  addressLine1: 'Litoměřice',
  city: 'Litoměřice',
  postalCode: '',
  countryCode: country,
  latitude: lat,
  longitude: lon,
  placeId: 'local',
  stateCode: state,
  isoSubdivisionCode: iso,
);

void main() {
  test(
    'a regional search uses one country query and filters each suggestion',
    () async {
      const city = {
        'formatted': 'Litoměřice, Ústecký kraj',
        'country_code': 'cz',
        'lat': 50.53,
        'lon': 14.13,
        'state_code': 'UL',
      };
      final requests = <Uri>[];
      final places = await http.runWithClient(
        () => _region.lookup('  Lit  ', apiKey: 'local'),
        () => MockClient((request) async {
          requests.add(request.url);
          final payload = {
            'results': [
              {...city, 'iso3166_2': 'CZ-41'},
              city,
              {...city, 'iso3166_2': 'CZ-42', 'lat': null},
              {...city, 'iso3166_2': 'CZ-42'},
              {...city, 'state_code': 'CZ-42', 'formatted': 'Litoměřice'},
            ],
          };
          return http.Response(
            jsonEncode(payload),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );
      expect(requests, hasLength(1));
      expect(requests.single.host, 'api.geoapify.com');
      expect(requests.single.path, '/v1/geocode/autocomplete');
      expect(requests.single.queryParameters, {
        'text': 'Lit',
        'filter': 'countrycode:cz',
        'format': 'json',
        'limit': '5',
        'apiKey': 'local',
      });
      expect(places.map((place) => place.formatted), [
        'Litoměřice, Ústecký kraj',
        'Litoměřice',
      ]);
      expect(places.first.countryCode, 'CZ');
      expect(places.first.stateCode, 'UL');
      expect(places.first.isoSubdivisionCode, 'CZ-42');
      expect(places.every(_region.accepts), isTrue);
    },
  );

  test('a Czech region requires explicit matching evidence at selection', () {
    expect(_region.countryCode, 'CZ');
    expect(_region.accepts(_place(iso: 'CZ-42')), isTrue);
    expect(_region.accepts(_place(iso: 'CZ-42', state: 'CZ-42')), isTrue);
    for (final candidate in [
      _place(),
      _place(state: 'UL'),
      _place(state: '42'),
      _place(state: 'CZ-423'),
      _place(iso: 'CZ-41'),
      _place(iso: 'CZ-42', state: 'CZ-41'),
      _place(iso: 'CZ-42', state: 'SK-42'),
      _place(iso: 'CZ-41', state: 'CZ-42'),
      _place(iso: '', state: 'CZ-42'),
      _place(iso: 'cz-42'),
      _place(iso: 'CZ-42 '),
      _place(iso: 'CZ-42', country: 'DE'),
      _place(iso: 'CZ-42', country: ''),
    ]) {
      expect(_region.accepts(candidate), isFalse);
    }
  });

  test('explicit country and region filters also constrain global staff', () {
    const bavaria = StaffAddressScope(
      global: true,
      country: 'DE',
      subdivision: 'DE-BY',
    );
    final berlin = _place(country: 'DE', iso: 'DE-BE');
    expect(
      bavaria.accepts(_place(country: 'DE', iso: 'DE-BY', state: 'BY')),
      isTrue,
    );
    expect(bavaria.accepts(_place(country: 'DE', state: 'BY')), isFalse);
    expect(bavaria.accepts(berlin), isFalse);
    expect(_country.accepts(_place(state: 'UL')), isTrue);
    expect(_country.accepts(_place(iso: 'CZ-41')), isTrue);
    expect(_country.accepts(_place(state: 'DE-BE')), isFalse);
    expect(_country.accepts(_place(iso: 'DE-BE')), isFalse);
    expect(_country.accepts(berlin), isFalse);
    expect(_world.countryCode, isEmpty);
    expect(_world.accepts(berlin), isTrue);
    expect(_world.accepts(_place()), isTrue);
    expect(_world.accepts(_place(lat: double.nan)), isFalse);
    expect(_world.accepts(_place(lon: double.infinity)), isFalse);
    expect(_world.accepts(_place(lat: -91)), isFalse);
    expect(_world.accepts(_place(lon: 181)), isFalse);
  });

  test(
    'missing or inconsistent scope never becomes a worldwide lookup',
    () async {
      await http.runWithClient(() async {
        for (final scope in const [
          StaffAddressScope(global: false),
          StaffAddressScope(global: true, country: ''),
          StaffAddressScope(global: true, country: 'CZE'),
          StaffAddressScope(global: true, country: 'DE', subdivision: 'CZ-42'),
          StaffAddressScope(global: false, subdivision: 'CZ-423'),
          StaffAddressScope(global: false, subdivision: 'CZ-UL'),
          StaffAddressScope(global: false, subdivision: 'DE-'),
        ]) {
          expect(scope.enabled, isFalse);
          expect(scope.accepts(_place(iso: 'CZ-42')), isFalse);
          expect(await scope.lookup('Lit', apiKey: 'local'), isEmpty);
        }
        expect(await _region.lookup(' Li ', apiKey: 'local'), isEmpty);
        expect(await _region.lookup('Lit', apiKey: ''), isEmpty);
      }, () => MockClient((_) async => fail('Unexpected HTTP request')));
    },
  );
}
