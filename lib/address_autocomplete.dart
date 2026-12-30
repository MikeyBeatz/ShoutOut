import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import 'l10n/business_text.dart';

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
  });

  final String formatted;
  final String addressLine1;
  final String city;
  final String postalCode;
  final String countryCode;
  final double latitude;
  final double longitude;
  final String placeId;
  final List<double>? bounds;
  final String? resultType, stateCode;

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

typedef AddressLookup =
    Future<List<AddressSelection>> Function(
      String text,
      String countryCode,
      String? searchType,
    );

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

  static Future<List<AddressSelection>> _lookupAddress(
    String text,
    String countryCode,
    String? searchType,
  ) async {
    if (_geoapifyApiKey.isEmpty) return const [];
    final query = <String, String>{
      'text': text,
      'limit': '5',
      'format': 'json',
      'apiKey': _geoapifyApiKey,
      'type': ?searchType,
      if (RegExp(r'^[A-Za-z]{2}$').hasMatch(countryCode))
        'filter': 'countrycode:${countryCode.toLowerCase()}',
    };
    final response = await http.get(
      Uri.https('api.geoapify.com', '/v1/geocode/autocomplete', query),
    );
    if (response.statusCode != 200) return const [];
    final payload = jsonDecode(response.body) as Map<String, dynamic>;
    return (payload['results'] as List<dynamic>? ?? const []).map((item) {
      final data = item as Map<String, dynamic>;
      return AddressSelection(
        formatted: data['formatted'] as String? ?? '',
        addressLine1:
            data['address_line1'] as String? ??
            data['formatted'] as String? ??
            '',
        city:
            data['city'] as String? ??
            data['town'] as String? ??
            data['village'] as String? ??
            '',
        postalCode: data['postcode'] as String? ?? '',
        countryCode: (data['country_code'] as String? ?? '').toUpperCase(),
        latitude: (data['lat'] as num).toDouble(),
        longitude: (data['lon'] as num).toDouble(),
        placeId: data['place_id'] as String? ?? '',
        bounds: AddressSelection.parseBounds(data['bbox']),
        resultType: data['result_type'] as String?,
        stateCode: data['state_code']?.toString(),
      );
    }).toList();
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
