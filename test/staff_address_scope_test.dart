import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shoutout/address_autocomplete.dart';

const _region = StaffAddressScope(global: false, subdivision: 'CZ-42');
const _country = StaffAddressScope(global: false, country: 'CZ');
const _world = StaffAddressScope(global: true);
const _ustiBoundary =
    '517d957cec2ea42b40596cedd8637d484940f00101f90154c0060000000000c0020a92030ec39a737465636bc3bd206b72616a';

// Geoapify returns this municipality without either regional code.
const _village = {
  'formatted': 'Siřejovice, Ústecký kraj, Česko',
  'address_line1': 'Siřejovice',
  'city': 'Siřejovice',
  'result_type': 'city',
  'country_code': 'cz',
  'state': 'Ústecký kraj',
  'county': 'okres Litoměřice',
  'lat': 50.47,
  'lon': 14.06,
  'place_id': 'village',
};

http.Response _response(List<Object> results) => http.Response(
  jsonEncode({'results': results}),
  200,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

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
  resultType: 'city',
  stateCode: state,
  isoSubdivisionCode: iso,
);

void main() {
  test(
    'one city query applies country and boundary before checking each result',
    () async {
      const city = {
        'result_type': 'city',
        'city': 'Litoměřice',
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
        'filter': 'countrycode:cz|place:$_ustiBoundary',
        'type': 'city',
        'lang': 'cs',
        'format': 'json',
        'limit': '20',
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

  test(
    'Siřejovice needs a boundary-bound response when both codes are absent',
    () async {
      const south = StaffAddressScope(global: true, subdivision: 'CZ-64');
      final filters = <String?>[];
      await http.runWithClient(
        () async {
          final result = await _region.lookup('Siřejovice', apiKey: 'local');
          expect(result.single.city, 'Siřejovice');
          expect(result.single.isoSubdivisionCode, isNull);
          expect(result.single.stateCode, isNull);
          expect(_region.accepts(result.single), isTrue);
          expect(south.accepts(result.single), isFalse);
          final national = await _country.lookup('Siřejovice', apiKey: 'local');
          expect(_region.accepts(national.single), isFalse);
          expect(await south.lookup('Siřejovice', apiKey: 'local'), isEmpty);
        },
        () => MockClient((req) async {
          final filter = req.url.queryParameters['filter'];
          filters.add(filter);
          if (filter != 'countrycode:cz|place:$_ustiBoundary' &&
              filter != 'countrycode:cz') {
            return _response([]);
          }
          return _response([
            _village,
            {..._village, 'result_type': 'street'},
            {..._village, 'result_type': 'suburb'},
            {..._village, 'country_code': 'de'},
            if (filter != 'countrycode:cz') ...[
              {..._village, 'state_code': 'CZ-64'},
              {..._village, 'iso3166_2': 'CZ-64'},
              {..._village, 'iso3166_2': 'CZ-423'},
              {..._village, 'iso3166_2': ''},
              {..._village, 'iso3166_2': 'CZ-64', 'state_code': 'CZ-42'},
            ],
          ]);
        }),
      );
      expect(filters, hasLength(3));
      expect(filters.first, 'countrycode:cz|place:$_ustiBoundary');
      expect(filters[1], 'countrycode:cz');
      expect(filters.last, startsWith('countrycode:cz|place:'));
      expect(filters.last, isNot(filters.first));
    },
  );

  test(
    'rank a settlement by its own name before its parent or similar names',
    () async {
      final result = await http.runWithClient(
        () => _region.lookup('  ÚŠTĚK ', apiKey: 'local'),
        () => MockClient(
          (req) async => _response([
            {..._village, 'address_line1': 'Lhota', 'city': 'Úštěk'},
            {..._village, 'address_line1': 'Ustek', 'city': 'Ustek'},
            {..._village, 'address_line1': 'Úštěk', 'city': 'Úštěk'},
          ]),
        ),
      );
      expect(result.map((x) => x.addressLine1), ['Úštěk', 'Ustek', 'Lhota']);
    },
  );

  test('missing address line still prioritizes the municipal name', () async {
    final noLine = {..._village}..remove('address_line1');
    final result = await http.runWithClient(
      () => _region.lookup('Siřejovice', apiKey: 'local'),
      () => MockClient(
        (req) async => _response([
          for (var i = 0; i < 5; i++)
            {..._village, 'address_line1': 'Other $i', 'city': 'Other $i'},
          noLine,
        ]),
      ),
    );
    expect(result, hasLength(5));
    expect(result.first.city, 'Siřejovice');
  });

  test(
    'all 14 Czech regions have distinct boundaries, no widening on errors',
    () async {
      final filters = <String>{};
      var calls = 0;
      await http.runWithClient(
        () async {
          for (final code in '10 20 31 32 41 42 51 52 53 63 64 71 72 80'.split(
            ' ',
          )) {
            final scope = StaffAddressScope(
              global: false,
              subdivision: 'CZ-$code',
            );
            await expectLater(
              scope.lookup('Test', apiKey: 'local'),
              throwsStateError,
            );
          }
        },
        () => MockClient((req) async {
          calls++;
          final filter = req.url.queryParameters['filter']!;
          expect(filter, matches(RegExp(r'^countrycode:cz\|place:[0-9a-f]+$')));
          filters.add(filter);
          return http.Response('', 400);
        }),
      );
      expect(calls, 14);
      expect(filters, hasLength(14));
    },
  );

  test('two-letter Czech municipality uses a qualified name', () async {
    const west = StaffAddressScope(global: false, subdivision: 'CZ-41');
    final requests = <Uri>[];
    await http.runWithClient(
      () async {
        await west.lookup(' Aš ', apiKey: 'local');
        await west.lookup('A', apiKey: 'local');
      },
      () => MockClient((req) async {
        requests.add(req.url);
        return _response([]);
      }),
    );
    expect(requests.single.queryParameters['text'], 'Aš, Česko');
    expect(
      requests.single.queryParameters['filter'],
      startsWith('countrycode:cz|place:'),
    );
  });

  test('outside Czechia regional evidence remains mandatory', () async {
    const de = StaffAddressScope(global: false, subdivision: 'DE-BY');
    final result = await http.runWithClient(
      () => de.lookup('Hof', apiKey: 'local'),
      () => MockClient((req) async {
        expect(req.url.queryParameters['filter'], 'countrycode:de');
        expect(req.url.queryParameters['type'], 'city');
        final town = {..._village, 'country_code': 'de', 'city': 'Hof'};
        return _response([
          town,
          {...town, 'iso3166_2': 'DE-BY'},
        ]);
      }),
    );
    expect(result.single.isoSubdivisionCode, 'DE-BY');
  });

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
        expect(await _region.lookup(' L ', apiKey: 'local'), isEmpty);
        expect(await _region.lookup('Lit', apiKey: ''), isEmpty);
      }, () => MockClient((_) async => fail('Unexpected HTTP request')));
    },
  );
}
