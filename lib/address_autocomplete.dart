import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import 'l10n/business_text.dart';
import 'staff_region_boundaries.dart';

const _geoapifyApiKey = String.fromEnvironment('GEOAPIFY_API_KEY');

class AddressSelection {
  const AddressSelection({
    required this.formatted,
    required this.addressLine1,
    required this.city,
    required this.postalCode,
    required this.countryCode,
    required this.latitude,
    required this.longitude,
    required this.placeId,
    this.bounds,
    this.resultType,
    this.stateCode,
    this.isoSubdivisionCode,
  }) : _requestedBoundary = null;

  // Only an actual boundary-filtered request can provide this evidence.
  // Never deserialize it from a saved address or infer it from a region name.
  AddressSelection._geoapify(
    Map<String, dynamic> data,
    StaffAddressScope? scope,
  ) : _requestedBoundary = scope?._boundary,
      formatted = data['formatted'] as String? ?? '',
      addressLine1 =
          data['address_line1'] as String? ??
          (scope == null ? data['formatted'] as String? ?? '' : ''),
      city =
          data['city'] as String? ??
          data['town'] as String? ??
          data['village'] as String? ??
          '',
      postalCode = data['postcode'] as String? ?? '',
      countryCode = (data['country_code'] as String? ?? '').toUpperCase(),
      latitude = (data['lat'] as num).toDouble(),
      longitude = (data['lon'] as num).toDouble(),
      placeId = data['place_id'] as String? ?? '',
      bounds = parseBounds(data['bbox']),
      resultType = data['result_type'] as String?,
      stateCode = data['state_code']?.toString(),
      isoSubdivisionCode = data['iso3166_2']?.toString();

  final String formatted;
  final String addressLine1;
  final String city;
  final String postalCode;
  final String countryCode;
  final double latitude;
  final double longitude;
  final String placeId;
  final List<double>? bounds;
  final String? resultType, stateCode, isoSubdivisionCode;
  final String? _requestedBoundary;

  static List<double>? parseBounds(Object? value) {
    final values = value is Map
        ? [value['lon1'], value['lat1'], value['lon2'], value['lat2']]
        : value is List
        ? value
        : null;
    if (values == null ||
        values.length != 4 ||
        values.any((v) => v is! num || !v.isFinite)) {
      return null;
    }
    final result = values.map((v) => (v as num).toDouble()).toList();
    if (result[0].abs() > 180 ||
        result[2].abs() > 180 ||
        result[1] < -90 ||
        result[3] > 90 ||
        result[1] >= result[3] ||
        result[0] == result[2]) {
      return null;
    }
    return List.unmodifiable(result);
  }

  factory AddressSelection.fromMap(Map<Object?, Object?> data) =>
      AddressSelection(
        formatted: data['formatted'] as String? ?? '',
        addressLine1: data['addressLine1'] as String? ?? '',
        city: data['city'] as String? ?? '',
        postalCode: data['postalCode'] as String? ?? '',
        countryCode: data['countryCode'] as String? ?? '',
        latitude: (data['latitude'] as num).toDouble(),
        longitude: (data['longitude'] as num).toDouble(),
        placeId: data['placeId'] as String? ?? '',
        bounds: parseBounds(data['bounds']),
        resultType: data['resultType'] as String?,
        stateCode: data['stateCode'] as String?,
      );
}

/// Filters the staff preview's suggestions. Authority over Shouts is checked
/// separately by the server, using the selected region and the Shout's data.
class StaffAddressScope {
  const StaffAddressScope({
    required this.global,
    this.country,
    this.subdivision,
  });

  final bool global;
  final String? country, subdivision;

  static final _country = RegExp(r'^[A-Z]{2}$');
  static final _subdivision = RegExp(r'^[A-Z]{2}-[A-Z0-9]{1,8}$');

  String get countryCode => country ?? subdivision?.split('-').first ?? '';
  String? get _boundary => staffCzechBoundaries[subdivision];
  static const _candidateLimit = 20;

  bool get enabled {
    final region = subdivision;
    if (country == null && region == null) return global;
    if (!_country.hasMatch(countryCode)) return false;
    return region == null ||
        _subdivision.hasMatch(region) &&
            region.startsWith('$countryCode-') &&
            (countryCode != 'CZ' || _boundary != null);
  }

  bool canSearch(String text) =>
      enabled && text.trim().length >= (countryCode == 'CZ' ? 2 : 3);

  bool accepts(AddressSelection place) {
    if (!enabled ||
        place.resultType != 'city' ||
        !place.latitude.isFinite ||
        !place.longitude.isFinite ||
        place.latitude.abs() > 90 ||
        place.longitude.abs() > 180 ||
        place.formatted.trim().isEmpty) {
      return false;
    }
    if (countryCode.isEmpty) return true;
    if (place.countryCode != countryCode) return false;
    // Geoapify can return a short state_code (e.g. UL) alongside iso3166_2.
    // Never infer an ISO code from an abbreviation or choose between two
    // contradictory full codes.
    final state = place.stateCode;
    final iso = place.isoSubdivisionCode;
    for (final code in [iso, state]) {
      if (code != null &&
          _subdivision.hasMatch(code) &&
          !code.startsWith('$countryCode-')) {
        return false;
      }
    }
    if (subdivision == null) return true;
    if (place._requestedBoundary != null &&
        place._requestedBoundary != _boundary) {
      return false;
    }
    // Geoapify omits both codes on some settlements, including Siřejovice.
    // The country AND boundary filters are sufficient only for that request.
    if (iso == null && state == null) {
      return _boundary != null && place._requestedBoundary == _boundary;
    }
    if (iso != null && state != null && state.contains('-') && state != iso) {
      return false;
    }
    return (iso ?? state) == subdivision;
  }

  Future<List<AddressSelection>> lookup(
    String text, {
    String apiKey = _geoapifyApiKey,
    AddressLookup? search,
  }) async {
    if (!canSearch(text)) return const [];
    final name = text.trim();
    // Geoapify returns no city for a bare two-letter name such as Aš.
    final query = name.length == 2 ? '$name, Česko' : name;
    final candidates = search == null
        ? await _lookupAddress(
            query,
            countryCode,
            'city',
            scope: this,
            apiKey: apiKey,
          )
        : await search(query, countryCode, 'city');
    final exact = <AddressSelection>[];
    final unaccented = <AddressSelection>[];
    final others = <AddressSelection>[];
    final key = name.toLowerCase();
    final folded = _foldCzech(key);
    for (final place in candidates.take(_candidateLimit).where(accepts)) {
      // The city field can name a parent municipality for a smaller village.
      final line = place.addressLine1.trim();
      final localName = (line.isEmpty ? place.city.trim() : line).toLowerCase();
      if (localName == key) {
        exact.add(place);
      } else if (countryCode == 'CZ' && _foldCzech(localName) == folded) {
        unaccented.add(place);
      } else {
        others.add(place);
      }
    }
    return exact.followedBy(unaccented).followedBy(others).take(5).toList();
  }

  // For ordering only. Region checks always use unmodified provider codes.
  static const _accents = 'áčďéěíňóřšťúůýž';
  static final _accentPattern = RegExp('[$_accents]');
  static String _foldCzech(String value) => value.replaceAllMapped(
    _accentPattern,
    (m) => 'acdeeinorstuuyz'[_accents.indexOf(m[0]!)],
  );
}

typedef AddressLookup =
    Future<List<AddressSelection>> Function(
      String text,
      String countryCode,
      String? searchType,
    );

Future<List<AddressSelection>> _lookupAddress(
  String text,
  String countryCode,
  String? searchType, {
  StaffAddressScope? scope,
  String apiKey = _geoapifyApiKey,
}) async {
  if (apiKey.isEmpty) return const [];
  final boundary = scope?._boundary;
  final query = <String, String>{
    'text': text,
    'limit': scope == null ? '5' : StaffAddressScope._candidateLimit.toString(),
    if (scope != null && countryCode == 'CZ') 'lang': 'cs',
    'format': 'json',
    'apiKey': apiKey,
    'type': ?searchType,
    if (RegExp(r'^[A-Za-z]{2}$').hasMatch(countryCode))
      'filter': [
        'countrycode:${countryCode.toLowerCase()}',
        if (boundary != null) 'place:$boundary',
      ].join('|'),
  };
  final request = http.get(
    Uri.https('api.geoapify.com', '/v1/geocode/autocomplete', query),
  );
  final response = await (scope == null
      ? request
      : request.timeout(const Duration(seconds: 10)));
  if (response.statusCode != 200) {
    if (scope != null) throw StateError('Address lookup failed');
    return const [];
  }
  final payload = jsonDecode(response.body) as Map<String, dynamic>;
  final results = <AddressSelection>[];
  for (final item in payload['results'] as List<dynamic>? ?? const []) {
    try {
      final data = item as Map<String, dynamic>;
      results.add(AddressSelection._geoapify(data, scope));
    } on TypeError {
      // One malformed suggestion must not hide a valid regional match.
      if (scope == null) rethrow;
    }
  }
  return results;
}

class AddressAutocompleteField extends StatefulWidget {
  const AddressAutocompleteField({
    super.key,
    required this.controller,
    required this.countryCode,
    required this.onSelected,
    this.onEdited,
    this.lookup,
    this.label = 'Adresa',
    this.enabled = true,
    this.searchType,
  });

  final TextEditingController controller;
  final String countryCode;
  final ValueChanged<AddressSelection> onSelected;
  final VoidCallback? onEdited;
  final AddressLookup? lookup;
  final String label;
  final bool enabled;
  final String? searchType;

  @override
  State<AddressAutocompleteField> createState() =>
      _AddressAutocompleteFieldState();
}

class _AddressAutocompleteFieldState extends State<AddressAutocompleteField> {
  Timer? _debounce;
  List<AddressSelection> _suggestions = const [];
  bool _loading = false;
  int _revision = 0;
  late String _text;

  @override
  void initState() {
    super.initState();
    _text = widget.controller.text;
    widget.controller.addListener(_textChanged);
  }

  @override
  void didUpdateWidget(AddressAutocompleteField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.controller != oldWidget.controller) {
      oldWidget.controller.removeListener(_textChanged);
      widget.controller.addListener(_textChanged);
    }
    if (widget.controller != oldWidget.controller ||
        widget.countryCode != oldWidget.countryCode ||
        widget.searchType != oldWidget.searchType ||
        widget.enabled != oldWidget.enabled ||
        widget.lookup != oldWidget.lookup) {
      _invalidate();
    }
  }

  // Controller changes include programmatic clears. Only TextFormField's
  // onChanged starts a search, so selecting a result never looks it up again.
  void _textChanged() {
    if (_text != widget.controller.text) setState(_invalidate);
  }

  void _invalidate() {
    _text = widget.controller.text;
    _revision++;
    _debounce?.cancel();
    _loading = false;
    _suggestions = const [];
  }

  @override
  void dispose() {
    widget.controller.removeListener(_textChanged);
    _debounce?.cancel();
    super.dispose();
  }

  void _search(String value) {
    widget.onEdited?.call();
    final text = value.trim();
    if (text.length < 3 || !widget.enabled) return;
    final revision = _revision;
    _debounce = Timer(const Duration(milliseconds: 350), () async {
      if (!mounted || revision != _revision) return;
      setState(() => _loading = true);
      List<AddressSelection> items = const [];
      try {
        items = await (widget.lookup ?? _lookupAddress)(
          text,
          widget.countryCode,
          widget.searchType,
        );
      } catch (_) {
        // A failed search leaves the input editable with no suggestions.
      }
      if (!mounted || revision != _revision) return;
      setState(() {
        _loading = false;
        _suggestions = items;
      });
    });
  }

  void _select(AddressSelection selection) {
    if (!widget.enabled || !_suggestions.contains(selection)) return;
    setState(_invalidate);
    widget.controller.value = TextEditingValue(
      text: selection.formatted,
      selection: TextSelection.collapsed(offset: selection.formatted.length),
    );
    widget.onSelected(selection);
  }

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      TextFormField(
        controller: widget.controller,
        enabled: widget.enabled,
        maxLength: 200,
        keyboardType: TextInputType.streetAddress,
        autofillHints: const [AutofillHints.fullStreetAddress],
        onChanged: _search,
        validator: (value) => (value ?? '').trim().isEmpty
            ? businessTr(context, 'Toto pole je povinné.')
            : null,
        decoration: InputDecoration(
          labelText: widget.label,
          suffixIcon: _loading
              ? const Padding(
                  padding: EdgeInsets.all(14),
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.location_searching_outlined),
        ),
      ),
      if (_suggestions.isNotEmpty)
        Card(
          margin: const EdgeInsets.only(top: 2),
          child: Column(
            children: _suggestions
                .map(
                  (item) => ListTile(
                    dense: true,
                    leading: const Icon(Icons.location_on_outlined),
                    title: Text(
                      item.formatted,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    onTap: () => _select(item),
                  ),
                )
                .toList(),
          ),
        ),
    ],
  );
}
