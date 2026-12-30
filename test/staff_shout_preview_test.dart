import 'dart:async';

import 'package:cloud_firestore_platform_interface/cloud_firestore_platform_interface.dart'
    as db;
import 'package:firebase_auth_platform_interface/firebase_auth_platform_interface.dart'
    as auth;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/address_autocomplete.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/lifecycle_source_gateway.dart';
import 'package:shoutout/main.dart';

AddressSelection _place(
  String name, {
  String country = 'CZ',
  String? stateCode = 'CZ-42',
}) => AddressSelection(
  formatted: name,
  addressLine1: name,
  city: name,
  postalCode: '',
  countryCode: country,
  stateCode: stateCode,
  latitude: 50.1,
  longitude: 14.1,
  placeId: name,
  resultType: 'city',
);

List<AddressSelection> _mixedRegions() => [
  _place('Ústí'),
  _place('Brno', stateCode: 'CZ-64'),
  _place('No region', stateCode: null),
  _place('Conflicting country', stateCode: 'DE-BE'),
  _place('Berlin', country: 'DE', stateCode: 'DE-BE'),
];

final _input = find.byType(TextFormField);
final _clear = find.byIcon(Icons.my_location_outlined);
final _suggestions = find.byIcon(Icons.location_on_outlined);

Future<void> _type(WidgetTester tester, String value) async {
  await tester.pump();
  await tester.enterText(_input, value);
  await tester.pump(const Duration(milliseconds: 350));
  await tester.pump();
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

class _Preview {
  final queries = <(String, String)>[];
  AddressSelection? point;
  String? country, subdivision;

  Future<List<AddressSelection>> lookup(
    String text,
    String code,
    String? type,
  ) async {
    queries.add((text, code));
    return List.generate(5, (i) {
      final name = 'City ${i + 1}';
      return code == 'DE'
          ? _place(name, country: 'DE', stateCode: 'DE-BE')
          : _place(name);
    });
  }

  Widget app({
    List<String> countries = const ['CZ'],
    List<String> subdivisions = const ['CZ-42'],
    bool global = false,
    AddressLookup? search,
    LifecycleSourceGateway? results,
  }) => MaterialApp(
    locale: const Locale('cs'),
    localizationsDelegates: appLocalizationDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      appBar: AppBar(),
      body: StaffShoutPreview(
        countries: countries,
        subdivisions: subdivisions,
        global: global,
        lookup: search ?? lookup,
        buildResults: (country, subdivision, point, radius) {
          this.country = country;
          this.subdivision = subdivision;
          this.point = point;
          if (results != null) {
            return LifecycleSourceLibrary(
              gateway: results,
              emptyText: 'V tomto regionu nejsou aktivní shouty.',
              itemBuilder: (_, _, _) => const SizedBox.shrink(),
            );
          }
          return const Text('Results');
        },
      ),
    ),
  );
}

void main() {
  testWidgets('exact local municipality wins before the five-item cutoff', (
    tester,
  ) async {
    final preview = _Preview();
    final types = <String?>[];
    await tester.pumpWidget(
      preview.app(
        search: (text, country, type) async {
          types.add(type);
          return [
            _place('Sirejovice', stateCode: 'CZ-64'),
            for (var i = 1; i <= 18; i++) _place('Siřejovice $i'),
            _place('Siřejovice'),
          ];
        },
      ),
    );
    await _type(tester, 'sirejovice');
    expect(_suggestions, findsNWidgets(5));
    expect(find.text('Siřejovice 4'), findsOneWidget);
    expect(find.text('Siřejovice 5'), findsNothing);
    expect(find.text('Sirejovice'), findsNothing);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(preview.point?.city, 'Siřejovice');
    expect(preview.subdivision, 'CZ-42');
    expect(types, ['city']);
  });

  testWidgets(
    'short Czech place names are reachable without another character',
    (tester) async {
      final preview = _Preview();
      await tester.pumpWidget(
        preview.app(
          subdivisions: ['CZ-41'],
          search: (_, _, _) async => [_place('Aš', stateCode: 'CZ-41')],
        ),
      );
      await _type(tester, 'A');
      expect(_suggestions, findsNothing);
      await _type(tester, 'Aš');
      expect(_suggestions, findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(preview.point?.city, 'Aš');
    },
  );

  testWidgets('selection never consumes the first edit or paste after clear', (
    tester,
  ) async {
    final preview = _Preview();
    await tester.pumpWidget(preview.app());
    await _type(tester, 'Cit');
    await _tap(tester, find.text('City 1'));
    expect(preview.queries, [('Cit', 'CZ')]);
    expect(preview.point?.latitude, 50.1);
    await _type(tester, 'City 1x');
    expect(preview.queries.last, ('City 1x', 'CZ'));
    expect(preview.point, isNull);
    expect(_clear, findsNothing);
    await _tap(tester, find.text('City 2'));
    await _type(tester, '');
    expect(preview.point, isNull);
    await _type(tester, 'Cit');
    await _tap(tester, find.text('City 3'));
    await _tap(tester, _clear);
    expect(preview.point, isNull);
    await _type(tester, 'Pasted');
    expect(preview.queries.last, ('Pasted', 'CZ'));
    expect(find.text('City 5'), findsOneWidget);
  });

  testWidgets(
    'an older response cannot win even after retyping the same text',
    (tester) async {
      final first = Completer<List<AddressSelection>>();
      var calls = 0;
      await tester.pumpWidget(
        _Preview().app(
          search: (_, _, _) async =>
              ++calls == 1 ? first.future : [_place('New')],
        ),
      );
      await _type(tester, 'City');
      await _type(tester, '');
      await _type(tester, 'City');
      expect(calls, 2);
      first.complete([_place('Old')]);
      await tester.pump();
      expect(find.text('Old'), findsNothing);
      expect(find.text('New'), findsOneWidget);
    },
  );

  testWidgets(
    'changing region clears the point, open suggestions and pending lookup',
    (tester) async {
      final preview = _Preview();
      final pending = Completer<List<AddressSelection>>();
      await tester.pumpWidget(
        preview.app(
          search: (text, code, type) => text == 'Pending'
              ? pending.future
              : preview.lookup(text, code, type),
        ),
      );
      await tester.pumpAndSettle();
      expect(preview.subdivision, 'CZ-42');
      await _type(tester, 'Cit');
      await _tap(tester, find.text('CZ'));
      expect(preview.country, 'CZ');
      expect(find.text('City 1'), findsNothing);
      expect(find.text('Cit'), findsNothing);
      await _type(tester, 'Cit');
      await _tap(tester, find.text('City 1'));
      await _tap(tester, find.text('CZ-42'));
      expect(preview.point, isNull);
      await _type(tester, 'Pending');
      await tester.tap(find.text('CZ'));
      await tester.pump();
      pending.complete([_place('Late')]);
      await tester.pumpAndSettle();
      expect(find.text('Late'), findsNothing);
      expect(preview.point, isNull);
    },
  );

  testWidgets('only matches for the active region are offered', (tester) async {
    final preview = _Preview();
    await tester.pumpWidget(
      preview.app(search: (_, _, _) async => _mixedRegions()),
    );
    await _type(tester, 'City');
    expect(preview.subdivision, 'CZ-42');
    expect(_suggestions, findsOneWidget);
    expect(find.text('Ústí'), findsOneWidget);
    for (final name in ['Brno', 'No region', 'Conflicting country', 'Berlin']) {
      expect(find.text(name), findsNothing);
    }

    await _tap(tester, find.text('CZ'));
    expect(preview.country, 'CZ');
    expect(preview.subdivision, isNull);
    expect(_suggestions, findsNothing);
    await _type(tester, 'City');
    expect(find.text('Ústí'), findsOneWidget);
    expect(find.text('No region'), findsOneWidget);
    expect(find.text('Conflicting country'), findsNothing);
    expect(find.text('Berlin'), findsNothing);
    await _tap(tester, find.text('Brno'));
    expect(preview.point?.stateCode, 'CZ-64');
    expect(preview.country, 'CZ');
  });

  testWidgets('changing regions in one country retires an identical query', (
    tester,
  ) async {
    final preview = _Preview();
    final pending = Completer<List<AddressSelection>>();
    final queries = <(String, String)>[];
    await tester.pumpWidget(
      preview.app(
        subdivisions: const ['CZ-42', 'CZ-64'],
        search: (text, country, _) async {
          queries.add((text, country));
          return queries.length == 2 ? pending.future : _mixedRegions();
        },
      ),
    );
    await _type(tester, 'Cit');
    await _tap(tester, find.text('Ústí'));
    expect(preview.point?.stateCode, 'CZ-42');
    await _type(tester, 'City');
    expect(preview.point, isNull);
    await tester.tap(find.text('CZ-64'));
    await tester.pump();
    expect(preview.subdivision, 'CZ-64');
    expect(find.text('City'), findsNothing);
    await _type(tester, 'City');
    expect(queries, [('Cit', 'CZ'), ('City', 'CZ'), ('City', 'CZ')]);
    expect(find.text('Brno'), findsOneWidget);
    pending.complete([_place('Stale match', stateCode: 'CZ-64')]);
    await tester.pumpAndSettle();
    expect(find.text('Stale match'), findsNothing);
    expect(find.text('Ústí'), findsNothing);
    await _tap(tester, find.text('Brno'));
    expect(preview.point?.stateCode, 'CZ-64');
    await _tap(tester, find.text('CZ-42'));
    expect(preview.point, isNull);
    expect(_clear, findsNothing);
    expect(find.text('Brno'), findsNothing);
  });

  testWidgets('losing all assigned regions disables address lookup', (
    tester,
  ) async {
    final preview = _Preview();
    await tester.pumpWidget(preview.app());
    await _type(tester, 'City');
    expect(_suggestions, findsNWidgets(5));
    await tester.pumpWidget(
      preview.app(countries: const [], subdivisions: const []),
    );
    await tester.pumpAndSettle();
    expect(tester.widget<TextFormField>(_input).enabled, isFalse);
    expect(_suggestions, findsNothing);
    expect(find.text('City'), findsNothing);
    expect(preview.point, isNull);
    expect(preview.queries, [('City', 'CZ')]);
  });

  testWidgets('a global viewer can apply and clear a manual region', (
    tester,
  ) async {
    final preview = _Preview();
    final countries = <String>[];
    await tester.pumpWidget(
      preview.app(
        global: true,
        search: (_, country, _) async {
          countries.add(country);
          return _mixedRegions();
        },
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byWidgetPredicate(
        (w) =>
            w is TextField && w.decoration?.labelText == 'Oblast (ISO 3166-2)',
      ),
      'cz-64',
    );
    await _tap(tester, find.text('Použít'));
    expect(preview.subdivision, 'CZ-64');
    await _type(tester, 'City');
    expect(_suggestions, findsOneWidget);
    await _tap(tester, find.text('Brno'));
    expect(preview.point?.stateCode, 'CZ-64');
    await _tap(tester, find.text('Celý svět'));
    expect(preview.point, isNull);
    expect(preview.subdivision, isNull);
    expect(preview.country, isNull);
    await _type(tester, 'City');
    expect(countries, ['CZ', '']);
    await _tap(tester, find.text('Berlin'));
    expect(preview.point?.countryCode, 'DE');
  });

  testWidgets('arrows select an address, Escape and outside taps dismiss', (
    tester,
  ) async {
    final preview = _Preview();
    await tester.pumpWidget(preview.app());
    await _type(tester, 'Cit');
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(preview.point?.formatted, 'City 2');
    expect(_suggestions, findsNothing);
    await _type(tester, 'City');
    expect(_suggestions, findsNWidgets(5));
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(_suggestions, findsNothing);
    expect(preview.point, isNull);
    await _type(tester, 'City X');
    expect(_suggestions, findsNWidgets(5));
    await tester.tapAt(tester.getCenter(find.byType(AppBar)));
    await tester.pumpAndSettle();
    expect(_suggestions, findsNothing);
    expect(preview.point, isNull);
    expect(preview.queries, [('Cit', 'CZ'), ('City', 'CZ'), ('City X', 'CZ')]);
  });

  testWidgets('conflicting ISO codes leave the applied region untouched', (
    tester,
  ) async {
    final preview = _Preview();
    await tester.pumpWidget(preview.app(global: true));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'CZ');
    await _tap(tester, find.text('Použít'));
    await _type(tester, 'City');
    await _tap(tester, find.text('City 1'));
    await tester.enterText(find.byType(TextField).at(1), 'DE-BE');
    await _tap(tester, find.text('Použít'));
    expect(find.text('Zkontroluj kód země a oblasti.'), findsOneWidget);
    expect(preview.country, 'CZ');
    expect(preview.subdivision, isNull);
    expect(preview.point?.formatted, 'City 1');
  });

  testWidgets('no match, failure and a dismissed lookup cannot set a point', (
    tester,
  ) async {
    final preview = _Preview();
    final pending = Completer<List<AddressSelection>>();
    await tester.pumpWidget(
      preview.app(
        search: (text, _, _) async {
          if (text == 'Brno') return [_place('Brno', stateCode: 'CZ-64')];
          if (text == 'Error') throw StateError('Offline');
          return pending.future;
        },
      ),
    );
    await _type(tester, 'Brno');
    final empty = WidgetsLocalizations.of(
      tester.element(_input),
    ).noResultsFound;
    expect(find.text(empty), findsOneWidget);
    expect(_suggestions, findsNothing);
    await _type(tester, 'Error');
    expect(find.text('Vyhledávání se nepodařilo.'), findsOneWidget);
    expect(find.text(empty), findsNothing);
    await _type(tester, 'Pending');
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    pending.complete([_place('Late')]);
    await tester.pumpAndSettle();
    expect(_suggestions, findsNothing);
    expect(preview.point, isNull);
  });

  testWidgets(
    'a narrow screen keeps keyboard selection and the point across rotation',
    (tester) async {
      tester.view.physicalSize = const Size(320, 675);
      tester.view.devicePixelRatio = 1;
      tester.view.viewInsets = const FakeViewPadding(bottom: 264);
      addTearDown(tester.view.reset);
      final preview = _Preview();
      await tester.pumpWidget(preview.app());
      await tester.pumpAndSettle();
      await tester.ensureVisible(_input);
      await _type(tester, 'Cit');
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowUp);
      await tester.pumpAndSettle();
      expect(find.text('City 5').hitTestable(), findsOneWidget);
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(preview.point?.formatted, 'City 5');
      expect(_suggestions, findsNothing);
      tester.view.viewInsets = const FakeViewPadding();
      tester.view.physicalSize = const Size(820, 390);
      await tester.pumpAndSettle();
      expect(find.text('City 5'), findsOneWidget);
      await _tap(tester, _clear);
      expect(preview.point, isNull);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('a late failure cannot clear the new scope’s results', (
    tester,
  ) async {
    final old = Completer<List<AddressSelection>>();
    final preview = _Preview();
    Future<List<AddressSelection>> lookup(
      String text,
      String country,
      String? type,
    ) => country == 'CZ' ? old.future : preview.lookup(text, country, type);
    await tester.pumpWidget(preview.app(search: lookup));
    await _type(tester, 'City');
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.pumpWidget(
      preview.app(
        countries: const ['DE'],
        subdivisions: const [],
        search: lookup,
      ),
    );
    await _type(tester, 'City');
    old.completeError(StateError('Previous scope'));
    await tester.pumpAndSettle();
    expect(preview.queries, [('City', 'DE')]);
    expect(find.text('City 1'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('replacing a controller retires its pending search', (
    tester,
  ) async {
    final first = TextEditingController();
    final next = TextEditingController(text: 'City');
    addTearDown(first.dispose);
    addTearDown(next.dispose);
    final pending = Completer<List<AddressSelection>>();
    Future<List<AddressSelection>> lookup(
      String text,
      String country,
      String? type,
    ) => pending.future;
    Widget field(TextEditingController controller) => MaterialApp(
      home: Scaffold(
        body: AddressAutocompleteField(
          controller: controller,
          countryCode: 'CZ',
          lookup: lookup,
          onSelected: (_) => fail('Unexpected selection'),
        ),
      ),
    );
    await tester.pumpWidget(field(first));
    await _type(tester, 'City');
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.pumpWidget(field(next));
    pending.complete([_place('Previous')]);
    await tester.pumpAndSettle();
    expect(find.text('Previous'), findsNothing);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(next.text, 'City');
  });

  testWidgets('new scope resets the selection, equal snapshots preserve it', (
    tester,
  ) async {
    final preview = _Preview();
    await tester.pumpWidget(preview.app());
    await _type(tester, 'Cit');
    await _tap(tester, find.text('City 2'));
    await tester.pumpWidget(preview.app(countries: ['CZ']));
    expect(preview.point?.formatted, 'City 2');
    await tester.pumpWidget(
      preview.app(countries: const ['DE'], subdivisions: const ['DE-BE']),
    );
    await tester.pumpAndSettle();
    expect(preview.point, isNull);
    expect(preview.subdivision, 'DE-BE');
    expect(find.text('City 2'), findsNothing);
    await _type(tester, 'Berlin');
    expect(preview.queries.last, ('Berlin', 'DE'));
    await _tap(tester, find.text('City 1'));
    expect(preview.point?.stateCode, 'DE-BE');
  });

  for (final mobile in [false, true]) {
    testWidgets(
      'region, address and radius stay in place during lookup (mobile: $mobile)',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        // Desktop uses the same maximum content width as ShoutOutView.
        tester.view.physicalSize = mobile
            ? const Size(390, 844)
            : const Size(840, 900);
        if (mobile) {
          tester.view.viewInsets = const FakeViewPadding(bottom: 300);
        }
        addTearDown(tester.view.reset);
        final preview = _Preview();
        final pending = Completer<List<AddressSelection>>();
        await tester.pumpWidget(
          preview.app(search: (_, _, _) => pending.future),
        );
        await tester.pumpAndSettle();
        await tester.tap(_input);
        await tester.pumpAndSettle();
        List<Rect> controls() => [
          tester.getRect(find.widgetWithText(FilterChip, 'CZ-42')),
          tester.getRect(_input),
          tester.getRect(find.byType(DropdownButton<double>)),
        ];
        final initial = controls();
        await _type(tester, 'Cit');
        expect(find.byType(CircularProgressIndicator), findsOneWidget);
        expect(controls(), initial, reason: 'Loading');
        pending.complete(await preview.lookup('Cit', 'CZ', null));
        await tester.pumpAndSettle();
        expect(_suggestions, findsNWidgets(5));
        expect(controls(), initial, reason: 'Open suggestions');
        expect(
          find.byType(DropdownButton<double>).hitTestable(),
          findsOneWidget,
        );
        await tester.tap(find.text('City 1'));
        await tester.pumpAndSettle();
        expect(preview.point?.formatted, 'City 1');
        expect(controls(), initial, reason: 'Selected');
        await tester.tap(_clear);
        await tester.pumpAndSettle();
        expect(preview.point, isNull);
        expect(_clear, findsNothing);
        expect(controls(), initial, reason: 'Cleared');
        expect(tester.takeException(), isNull);
      },
    );
  }

  for (final global in [false, true]) {
    testWidgets('five results fit above a mobile keyboard (global: $global)', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      addTearDown(tester.view.reset);
      final preview = _Preview();
      late final LifecycleSourceGateway results;
      results = LifecycleSourceGateway(
        currentUserId: () => 'staff',
        view: 'staff',
        send: (_) async => {
          'version': 1,
          'userId': 'staff',
          'view': 'staff',
          'selection': results.selection,
          'items': <Map<String, dynamic>>[],
          'next': null,
        },
      );
      await tester.pumpWidget(preview.app(global: global, results: results));
      await _type(tester, 'Cit');
      expect(tester.takeException(), isNull);
      expect(find.byIcon(Icons.location_on_outlined), findsNWidgets(5));
      final empty = find.text('V tomto regionu nejsou aktivní shouty.');
      await tester.ensureVisible(empty);
      await tester.pumpAndSettle();
      expect(empty.hitTestable(), findsOneWidget);
      await _tap(tester, find.text('City 5'));
      expect(preview.point?.formatted, 'City 5');
      expect(
        find.byKey(const ValueKey('lifecycle-refresh')).hitTestable(),
        findsOneWidget,
      );
      await _tap(tester, _clear);
      expect(preview.point, isNull);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('the editor never inherits a place from the open staff preview', (
    tester,
  ) async {
    TestFirebaseCoreHostApi.setUp(MockFirebaseApp());
    await Firebase.initializeApp();
    auth.FirebaseAuthPlatform.instance = _Auth();
    db.FirebaseFirestorePlatform.instance = _Roles();
    final preview = _Preview();
    await tester.pumpWidget(preview.app());
    await _type(tester, 'Cit');
    await _tap(tester, find.text('City 3'));
    expect(preview.point, isNotNull);
    final nav = tester.state<NavigatorState>(find.byType(Navigator));
    final result = nav.push<Shout>(
      MaterialPageRoute(
        builder: (_) => const Scaffold(body: CreateShoutSheet()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('City 3'), findsNothing);
    await tester.enterText(find.byType(TextField).first, 'Title');
    await tester.enterText(find.byType(TextField).last, 'Body');
    await _tap(tester, find.byType(FilterChip).first);
    await _tap(tester, find.byIcon(Icons.send_outlined));
    expect(find.byType(CreateShoutSheet), findsNothing);
    final draft = (await result)!;
    expect(draft.businessLocationId, isNull);
    expect(draft.geography.geohash, isEmpty);
    expect(draft.geography.regionLabel, isEmpty);
    expect(draft.geography.providerPlaceId, isNull);
    expect(preview.point?.formatted, 'City 3');
  });
}

// Only the editor needs Firebase. Expose one local role and no write methods.
class _Factor extends auth.MultiFactorPlatform {
  _Factor(super.auth);
}

class _User extends auth.UserPlatform {
  _User(auth.FirebaseAuthPlatform instance)
    : super(
        instance,
        _Factor(instance),
        auth.InternalUserDetails(
          userInfo: auth.InternalUserInfo(
            uid: 'local-staff',
            isAnonymous: false,
            isEmailVerified: true,
          ),
          providerData: [],
        ),
      );
}

class _Auth extends auth.FirebaseAuthPlatform {
  @override
  late final auth.UserPlatform currentUser = _User(this);
  @override
  _Auth delegateFor({required FirebaseApp app}) => this;
  @override
  _Auth setInitialValues({
    auth.InternalUserDetails? currentUser,
    String? languageCode,
  }) => this;
}

class _Roles extends db.FirebaseFirestorePlatform {
  @override
  _Roles delegateFor({required FirebaseApp app, required String databaseId}) =>
      this;
  @override
  db.CollectionReferencePlatform collection(String path) =>
      _RoleCollection(this, path);
}

class _RoleCollection extends db.CollectionReferencePlatform {
  _RoleCollection(_Roles super.firestore, super.path);
  @override
  db.DocumentReferencePlatform doc([String? id]) =>
      _RoleDocument(firestore, '$path/$id');
}

class _RoleDocument extends db.DocumentReferencePlatform {
  _RoleDocument(super.firestore, super.path);
  @override
  Stream<db.DocumentSnapshotPlatform> snapshots({
    bool includeMetadataChanges = false,
    required db.ListenSource listenSource,
  }) {
    expect(path, 'accountRoles/local-staff');
    return Stream.value(
      db.DocumentSnapshotPlatform(
        firestore,
        path,
        {'role': 'moderator', 'level': 3},
        db.InternalSnapshotMetadata(
          hasPendingWrites: false,
          isFromCache: false,
        ),
      ),
    );
  }
}
