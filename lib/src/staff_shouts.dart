part of '../main.dart';

class _StaffShouts extends StatelessWidget {
  const _StaffShouts({required this.role});
  final AccountRole role;

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return const SizedBox.shrink();
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      key: ValueKey((uid, role)),
      stream: FirebaseFirestore.instance
          .collection('accountRoles')
          .doc(uid)
          .liveSnapshots(),
      builder: (context, roleSnapshot) {
        if (roleSnapshot.hasError) {
          return Center(
            child: Text(
              tr(context, 'Regionální oprávnění se nepodařilo načíst.'),
            ),
          );
        }
        if (!roleSnapshot.hasData) return const ContentLoading();
        final rawScope = roleSnapshot.data!.data()?['moderationScope'];
        final scope = rawScope is Map<String, dynamic>
            ? rawScope
            : const <String, dynamic>{};
        final countries = _stringList(scope['countries']);
        final subdivisions = _stringList(scope['subdivisions']);
        final global =
            role.isAtLeast(AccountRole.administrator) ||
            scope['global'] == true;
        return StaffShoutPreview(
          global: global,
          countries: countries,
          subdivisions: subdivisions,
          buildResults: (country, subdivision, point, radius) =>
              _RegionalShoutList(
                countryCode: country,
                subdivisionCode: subdivision,
                global: global,
                allowedCountries: countries,
                allowedSubdivisions: subdivisions,
                previewLocation: point,
                previewRadiusKm: radius,
              ),
        );
      },
    );
  }
}

/// Manual coordinates belong only to the scoped staff list. Feed and
/// publication location state are independent of this widget.
class StaffShoutPreview extends StatefulWidget {
  const StaffShoutPreview({
    super.key,
    required this.global,
    required this.countries,
    required this.subdivisions,
    required this.buildResults,
    this.lookup,
  });
  final bool global;
  final List<String> countries;
  final List<String> subdivisions;
  final AddressLookup? lookup;
  final Widget Function(String?, String?, AddressSelection?, double)
  buildResults;

  @override
  State<StaffShoutPreview> createState() => _StaffShoutPreviewState();
}

class _StaffShoutPreviewState extends State<StaffShoutPreview> {
  final _countryController = TextEditingController();
  final _subdivisionController = TextEditingController();
  String? _countryCode;
  String? _subdivisionCode;
  AddressSelection? _previewLocation;
  double _previewRadiusKm = 10;
  int _scopeRevision = 0;
  int _searchRevision = 0;

  @override
  void initState() {
    super.initState();
    _useAssignedRegion();
  }

  void _useAssignedRegion() {
    _subdivisionCode = widget.global ? null : widget.subdivisions.firstOrNull;
    _countryCode = widget.global || _subdivisionCode != null
        ? null
        : widget.countries.firstOrNull;
  }

  @override
  void didUpdateWidget(StaffShoutPreview oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.global != widget.global ||
        !listEquals(oldWidget.countries, widget.countries) ||
        !listEquals(oldWidget.subdivisions, widget.subdivisions)) {
      // Scope can change without a new account or a lower role. Drop the
      // previous list, pending lookups and manual text together.
      _scopeRevision++;
      _countryController.clear();
      _subdivisionController.clear();
      _previewLocation = null;
      _previewRadiusKm = 10;
      _useAssignedRegion();
    }
  }

  @override
  void dispose() {
    _countryController.dispose();
    _subdivisionController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Overlay.wrap(
    child: LayoutBuilder(
      key: ValueKey(_scopeRevision),
      builder: (context, constraints) => Column(
        children: [
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: constraints.maxHeight * .65),
            child: SingleChildScrollView(
              child: _RegionFilter(
                global: widget.global,
                countries: widget.countries,
                subdivisions: widget.subdivisions,
                countryController: _countryController,
                subdivisionController: _subdivisionController,
                selectedCountry: _countryCode,
                selectedSubdivision: _subdivisionCode,
                searchRevision: _searchRevision,
                onApply: (country, subdivision) => setState(() {
                  _searchRevision++;
                  _countryCode = country;
                  _subdivisionCode = subdivision;
                  _previewLocation = null;
                }),
                previewRadiusKm: _previewRadiusKm,
                lookup: widget.lookup,
                onPreviewEdited: () {
                  if (_previewLocation != null) {
                    setState(() => _previewLocation = null);
                  }
                },
                onPreviewSelected: (selection) =>
                    setState(() => _previewLocation = selection),
                onPreviewRadiusChanged: (radius) =>
                    setState(() => _previewRadiusKm = radius),
              ),
            ),
          ),
          Expanded(
            child: widget.buildResults(
              _countryCode,
              _subdivisionCode,
              _previewLocation,
              _previewRadiusKm,
            ),
          ),
        ],
      ),
    ),
  );
}

List<String> _stringList(Object? value) => value is List
    ? value.whereType<String>().where((item) => item.isNotEmpty).toList()
    : const [];

class _RegionFilter extends StatelessWidget {
  const _RegionFilter({
    required this.global,
    required this.countries,
    required this.subdivisions,
    required this.countryController,
    required this.subdivisionController,
    required this.selectedCountry,
    required this.selectedSubdivision,
    required this.searchRevision,
    required this.onApply,
    required this.previewRadiusKm,
    required this.lookup,
    required this.onPreviewEdited,
    required this.onPreviewSelected,
    required this.onPreviewRadiusChanged,
  });

  final bool global;
  final List<String> countries;
  final List<String> subdivisions;
  final TextEditingController countryController;
  final TextEditingController subdivisionController;
  final String? selectedCountry;
  final String? selectedSubdivision;
  final int searchRevision;
  final void Function(String? country, String? subdivision) onApply;
  final double previewRadiusKm;
  final AddressLookup? lookup;
  final VoidCallback onPreviewEdited;
  final ValueChanged<AddressSelection> onPreviewSelected;
  final ValueChanged<double> onPreviewRadiusChanged;

  Widget _radius(BuildContext context) => IntrinsicWidth(
    child: InputDecorator(
      decoration: InputDecoration(
        labelText: tr(context, 'Vzdálenost'),
        floatingLabelBehavior: FloatingLabelBehavior.always,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<double>(
          value: previewRadiusKm,
          items: const [5.0, 10.0, 25.0, 50.0]
              .map(
                (radius) => DropdownMenuItem(
                  value: radius,
                  child: Text(
                    trArgs(context, '{value0} km', {'value0': radius.toInt()}),
                  ),
                ),
              )
              .toList(),
          onChanged: (radius) {
            if (radius != null) onPreviewRadiusChanged(radius);
          },
        ),
      ),
    ),
  );

  List<Widget> _worldFilters(BuildContext context) => [
    SizedBox(
      width: 150,
      child: TextField(
        controller: countryController,
        textCapitalization: TextCapitalization.characters,
        maxLength: 2,
        decoration: InputDecoration(
          labelText: tr(context, 'Země (ISO)'),
          counterText: '',
        ),
      ),
    ),
    SizedBox(
      width: 190,
      child: TextField(
        controller: subdivisionController,
        textCapitalization: TextCapitalization.characters,
        decoration: InputDecoration(
          labelText: tr(context, 'Oblast (ISO 3166-2)'),
        ),
      ),
    ),
    FilledButton.icon(
      onPressed: () {
        final country = _normalizedCode(countryController.text);
        final region = _normalizedCode(subdivisionController.text);
        final filter = StaffAddressScope(
          global: global,
          country: country,
          subdivision: region,
        );
        if (!filter.enabled) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(tr(context, 'Zkontroluj kód země a oblasti.')),
            ),
          );
          return;
        }
        onApply(country, region);
      },
      icon: const Icon(Icons.filter_alt_outlined),
      label: Text(tr(context, 'Použít')),
    ),
    TextButton(
      onPressed: () {
        countryController.clear();
        subdivisionController.clear();
        onApply(null, null);
      },
      child: Text(tr(context, 'Celý svět')),
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final scope = StaffAddressScope(
      global: global,
      country: selectedCountry,
      subdivision: selectedSubdivision,
    );
    return Material(
      color: Theme.of(context).colorScheme.surfaceContainerLowest,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final compact =
                constraints.maxWidth <
                400 + MediaQuery.textScalerOf(context).scale(160);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (compact && !global)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(tr(context, 'Přidělené regiony:')),
                  ),
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    if (global)
                      ..._worldFilters(context)
                    else ...[
                      if (!compact) Text(tr(context, 'Přidělené regiony:')),
                      for (final code in countries)
                        FilterChip(
                          label: Text(code),
                          selected: selectedCountry == code,
                          onSelected: (_) => onApply(code, null),
                        ),
                      for (final code in subdivisions)
                        FilterChip(
                          label: Text(code),
                          selected: selectedSubdivision == code,
                          onSelected: (_) => onApply(null, code),
                        ),
                    ],
                    if (compact) _radius(context),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Flexible(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 480),
                        child: StaffAddressSearch(
                          key: ValueKey(searchRevision),
                          scope: scope,
                          lookup: lookup,
                          onEdited: onPreviewEdited,
                          onSelected: onPreviewSelected,
                        ),
                      ),
                    ),
                    if (!compact) ...[
                      const SizedBox(width: 12),
                      _radius(context),
                    ],
                  ],
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

String? _normalizedCode(String value) {
  final normalized = value.trim().toUpperCase();
  return normalized.isEmpty ? null : normalized;
}

class _MissingRegionAssignment extends StatelessWidget {
  const _MissingRegionAssignment();
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: EdgeInsets.all(24),
      child: Text(
        tr(
          context,
          'Nemáte přidělený žádný moderátorský region. Obraťte se na administrátora.',
        ),
        textAlign: TextAlign.center,
      ),
    ),
  );
}

class _RegionalShoutList extends StatelessWidget {
  const _RegionalShoutList({
    required this.countryCode,
    required this.subdivisionCode,
    required this.global,
    required this.allowedCountries,
    required this.allowedSubdivisions,
    required this.previewLocation,
    required this.previewRadiusKm,
  });

  final String? countryCode;
  final String? subdivisionCode;
  final bool global;
  final List<String> allowedCountries;
  final List<String> allowedSubdivisions;
  final AddressSelection? previewLocation;
  final double previewRadiusKm;

  @override
  Widget build(BuildContext context) {
    final effectiveCountry = countryCode;
    final effectiveSubdivision = subdivisionCode;
    if (!global) {
      if (effectiveSubdivision == null && effectiveCountry == null) {
        return const _MissingRegionAssignment();
      }
      if (effectiveCountry != null &&
          !allowedCountries.contains(effectiveCountry)) {
        return const _MissingRegionAssignment();
      }
      if (effectiveSubdivision != null &&
          !allowedSubdivisions.contains(effectiveSubdivision)) {
        return const _MissingRegionAssignment();
      }
    }

    if (_useLifecycleSources) {
      return _LifecycleSources(
        view: 'staff',
        countryCode: effectiveSubdivision == null ? effectiveCountry : null,
        subdivisionCode: effectiveSubdivision,
        point: previewLocation == null
            ? null
            : {
                'latitude': previewLocation!.latitude,
                'longitude': previewLocation!.longitude,
              },
        retain: (row) {
          final geography = (row['data'] as Map)['geography'];
          return (effectiveSubdivision == null ||
                  geography is Map &&
                      geography['subdivisionCode'] == effectiveSubdivision) &&
              (effectiveSubdivision != null ||
                  effectiveCountry == null ||
                  geography is Map &&
                      geography['countryCode'] == effectiveCountry) &&
              (previewLocation == null ||
                  (row['distanceKm'] as num) <= previewRadiusKm);
        },
        emptyText: 'V tomto regionu nejsou aktivní shouty.',
        itemBuilder: (context, row) {
          final shout = decodeSpatialFeedItem(
            row,
            zeroIsMeasured: previewLocation != null,
          );
          return Card(
            child: ListTile(
              leading: const Icon(Icons.campaign_outlined),
              title: Text(shout.title),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${shout.author} · ${shout.geography.regionLabel}\n${shout.text}',
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                  ),
                  GeographyAttribution(geography: shout.geography),
                ],
              ),
              isThreeLine: true,
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.push(
                context,
                MaterialPageRoute<void>(
                  builder: (_) => ShoutDetailPage(
                    shout: shout,
                    onSave: () {},
                    onReaction: (_) async {},
                  ),
                ),
              ),
            ),
          );
        },
      );
    }

    Query<Map<String, dynamic>> query = FirebaseFirestore.instance
        .collection('shouts')
        .where('status', isEqualTo: 'active');
    if (effectiveSubdivision != null) {
      query = query.where(
        'geography.subdivisionCode',
        isEqualTo: effectiveSubdivision,
      );
    } else if (effectiveCountry != null) {
      query = query.where('geography.countryCode', isEqualTo: effectiveCountry);
    }
    query = query.orderBy('createdAt', descending: true).limit(50);
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: query.liveSnapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Center(
            child: Text(
              tr(context, 'Shouty se nepodařilo načíst. Zkontrolujte indexy.'),
            ),
          );
        }
        if (!snapshot.hasData) {
          return const ContentLoading();
        }
        final documents = snapshot.data!.docs.where((document) {
          final preview = previewLocation;
          if (preview == null) return true;
          final point = document.data()['location'];
          if (point is! GeoPoint) return false;
          final distanceMeters = Geolocator.distanceBetween(
            preview.latitude,
            preview.longitude,
            point.latitude,
            point.longitude,
          );
          return distanceMeters <= previewRadiusKm * 1000;
        }).toList();
        if (documents.isEmpty) {
          return Center(
            child: Text(tr(context, 'V tomto regionu nejsou aktivní shouty.')),
          );
        }
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: documents.length,
          itemBuilder: (context, index) {
            final shout = Shout.fromDocument(documents[index]);
            final region = shout.geography.regionLabel;
            return Card(
              child: ListTile(
                leading: const Icon(Icons.campaign_outlined),
                title: Text(shout.title),
                subtitle: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${shout.author} · ${region.isEmpty ? tr(context, 'region se zpracovává') : region}\n${shout.text}',
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                    GeographyAttribution(geography: shout.geography),
                  ],
                ),
                isThreeLine: true,
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) => ShoutDetailPage(
                      shout: shout,
                      onSave: () {},
                      onReaction: (_) async {},
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}
