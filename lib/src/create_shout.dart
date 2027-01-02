part of '../main.dart';

class CreateShoutSheet extends StatefulWidget {
  const CreateShoutSheet({super.key, this.onPublish});

  final Future<void> Function(Shout shout)? onPublish;

  @override
  State<CreateShoutSheet> createState() => _CreateShoutSheetState();
}

class _CreateShoutSheetState extends State<CreateShoutSheet> {
  final _title = TextEditingController();
  final _text = TextEditingController();
  final Set<String> _selected = {};
  int _hours = 2;
  int _minutes = 0;
  String? _businessLocationId;
  AccountRole? _accountRole;
  bool _publishing = false;
  bool _extendedBusinessDuration = false;
  bool _businessHighlighted = false;
  bool _businessSpotlight = false;
  bool _premiumLoaded = false,
      _premiumAvailable = false,
      _premiumFailed = false;
  int _premiumDays = 3;
  StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>?
  _premiumSubscription;
  BranchPremiumSelection? _branchPremiumSelection;
  late final String? _viewerUid = FirebaseAuth.instance.currentUser?.uid;
  final _publicationAttempt = PublicationAttempt();
  late final FixedExtentScrollController _hoursController;
  late final FixedExtentScrollController _minutesController;

  Duration get _duration => useBusinessPremium
      ? Duration(hours: _extendedBusinessDuration ? _premiumDays * 24 : 48)
      : Duration(hours: _hours, minutes: _minutes);
  List<int> get _hourOptions =>
      businessDurationHourOptions(_extendedBusinessDuration);

  @override
  void initState() {
    super.initState();
    _hoursController = FixedExtentScrollController(initialItem: _hours);
    _minutesController = FixedExtentScrollController(initialItem: 0);
    _loadAccountRole();
  }

  @override
  void dispose() {
    unawaited(_premiumSubscription?.cancel());
    _branchPremiumSelection?.dispose();
    _title.dispose();
    _text.dispose();
    _hoursController.dispose();
    _minutesController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(
      20,
      20,
      20,
      MediaQuery.viewInsetsOf(context).bottom + 20,
    ),
    child: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  tr(context, 'Nový shout'),
                  style: Theme.of(
                    context,
                  ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(
                tooltip: tr(context, 'Zavřít'),
                onPressed: _publishing ? null : () => Navigator.pop(context),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _title,
            textCapitalization: TextCapitalization.sentences,
            maxLength: 60,
            decoration: InputDecoration(
              labelText: tr(context, 'Nadpis'),
              hintText: tr(context, 'Stručně, co se děje?'),
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _text,
            textCapitalization: TextCapitalization.sentences,
            maxLength: 220,
            maxLines: 4,
            decoration: InputDecoration(
              labelText: tr(context, 'Text'),
              hintText: tr(context, 'Doplň podrobnosti…'),
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            tr(context, 'Kategorie (vyber nejvýše dvě)'),
            style: Theme.of(context).textTheme.labelLarge,
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: shoutCategories
                .map(
                  (category) => FilterChip(
                    label: Text(shoutCategoryLabel(context, category)),
                    selected: _selected.contains(category),
                    onSelected: (selected) => setState(() {
                      if (selected && _selected.length < 2) {
                        _selected.add(category);
                      }
                      if (!selected) {
                        _selected.remove(category);
                      }
                    }),
                  ),
                )
                .toList(),
          ),
          const SizedBox(height: 16),
          StreamBuilder<AccountRole>(
            stream: _watchAccountRole(FirebaseAuth.instance.currentUser!.uid),
            builder: (context, roleSnapshot) {
              if (roleSnapshot.data != AccountRole.business) {
                return const SizedBox.shrink();
              }
              final uid = FirebaseAuth.instance.currentUser!.uid;
              return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                stream: FirebaseFirestore.instance
                    .collection('businessProfiles')
                    .doc(uid)
                    .collection('locations')
                    .where('active', isEqualTo: true)
                    .liveSnapshots(),
                builder: (context, locationSnapshot) {
                  final locations =
                      locationSnapshot.data?.docs
                          .where(
                            (document) =>
                                document.data()['deleted'] != true &&
                                document.data()['geocodingStatus'] ==
                                    'verified',
                          )
                          .toList() ??
                      const [];
                  if (locations.length == 1 && _businessLocationId == null) {
                    WidgetsBinding.instance.addPostFrameCallback((_) {
                      if (mounted && _businessLocationId == null) {
                        _selectBusinessLocation(locations.first.id);
                      }
                    });
                  }
                  if (useBusinessBranchPremium &&
                      locationSnapshot.hasData &&
                      !locationSnapshot.hasError &&
                      _businessLocationId != null &&
                      !locations.any((d) => d.id == _businessLocationId)) {
                    WidgetsBinding.instance.addPostFrameCallback(
                      (_) => _selectBusinessLocation(null),
                    );
                  }
                  return DropdownButtonFormField<String>(
                    isExpanded: true,
                    isDense: false,
                    itemHeight: null,
                    initialValue:
                        locations.any(
                          (document) => document.id == _businessLocationId,
                        )
                        ? _businessLocationId
                        : null,
                    decoration: InputDecoration(
                      labelText: tr(context, 'Vybrat pobočku'),
                      border: OutlineInputBorder(),
                    ),
                    items: locations
                        .map(
                          (document) => DropdownMenuItem(
                            value: document.id,
                            child: Text(
                              document.data()['displayName'] as String,
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: locations.isEmpty || _publishing
                        ? null
                        : _selectBusinessLocation,
                    hint: Text(
                      locations.isEmpty
                          ? tr(context, 'Nejdříve přidejte aktivní pobočku')
                          : tr(context, 'Zvolte pobočku'),
                    ),
                  );
                },
              );
            },
          ),
          if (_accountRole == AccountRole.business && useBusinessPremium)
            BusinessPremiumControls(
              key: useBusinessBranchPremium
                  ? ValueKey(_businessLocationId)
                  : null,
              branchScoped: useBusinessBranchPremium,
              locationSelected:
                  !useBusinessBranchPremium || _businessLocationId != null,
              available: _premiumAvailable,
              loaded: _premiumLoaded,
              failed: _premiumFailed,
              busy: _publishing,
              extended: _extendedBusinessDuration,
              days: _premiumDays,
              promoted: _businessHighlighted,
              durationLabel: (days) =>
                  localizedDurationLabel(context, Duration(days: days)),
              onExtended: (value) =>
                  setState(() => _extendedBusinessDuration = value),
              onDays: (value) => setState(() => _premiumDays = value),
              onPromoted: (value) => setState(() {
                _businessHighlighted = value;
                _businessSpotlight = value;
              }),
            ),
          if (_accountRole == AccountRole.business && !useBusinessPremium) ...[
            Text(
              businessTr(context, 'Propagace'),
              style: Theme.of(context).textTheme.labelLarge,
            ),
            const SizedBox(height: 6),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(businessTr(context, 'Zvýraznit Shout')),
              subtitle: Text(
                businessTr(
                  context,
                  'Celá karta bude ve feedu vizuálně zvýrazněná.',
                ),
              ),
              value: _businessHighlighted,
              onChanged: _publishing
                  ? null
                  : (value) =>
                        setState(() => _businessHighlighted = value ?? false),
            ),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(businessTr(context, 'Propagační okénko')),
              subtitle: Text(
                businessTr(
                  context,
                  'Ve feedu se zobrazí kompaktní okénko; celý Shout se otevře po kliknutí.',
                ),
              ),
              value: _businessSpotlight,
              onChanged: _publishing
                  ? null
                  : (value) =>
                        setState(() => _businessSpotlight = value ?? false),
            ),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(businessTr(context, 'Na více než 24 hodin')),
              subtitle: Text(
                businessTr(
                  context,
                  'Po 24 hodinách pokračuje výběr po celých dnech až na 7 dní.',
                ),
              ),
              value: _extendedBusinessDuration,
              onChanged: _publishing
                  ? null
                  : (value) => _setExtendedBusinessDuration(value ?? false),
            ),
            const SizedBox(height: 4),
          ],
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                tr(context, 'Platnost'),
                style: Theme.of(context).textTheme.labelLarge,
              ),
              Text(
                useBusinessPremium && !_extendedBusinessDuration
                    ? premiumTr(context, 'hours48')
                    : localizedDurationLabel(context, _duration),
                style: Theme.of(
                  context,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
            ],
          ),
          if (!useBusinessPremium)
            Container(
              height: 140,
              decoration: BoxDecoration(
                border: Border.all(
                  color: Theme.of(context).colorScheme.outlineVariant,
                ),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: _DurationWheel(
                      controller: _hoursController,
                      values: _hourOptions,
                      suffix: 'h',
                      formatWholeDays: true,
                      onChanged: (hours) => _setDuration(hours, _minutes),
                    ),
                  ),
                  Expanded(
                    child: _DurationWheel(
                      controller: _minutesController,
                      values: const [0, 15, 30, 45],
                      suffix: 'min',
                      twoDigits: true,
                      onChanged: (minutes) => _setDuration(_hours, minutes),
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 16),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _publishing ? null : _publish,
            icon: _publishing
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.send_outlined),
            label: Text(tr(context, _publishing ? 'Publikuji…' : 'Publikovat')),
          ),
        ],
      ),
    ),
  );

  Future<void> _publish() async {
    if (FirebaseAuth.instance.currentUser?.uid != _viewerUid) {
      _showMessage(tr(context, 'Počkejte prosím na načtení účtu.'));
      return;
    }
    if (_accountRole == null) {
      _showMessage(tr(context, 'Počkejte prosím na načtení účtu.'));
      return;
    }
    if (_accountRole == AccountRole.business && _businessLocationId == null) {
      _showMessage(tr(context, 'Pro publikování vyberte aktivní pobočku.'));
      return;
    }
    if (_title.text.trim().isEmpty ||
        _text.text.trim().isEmpty ||
        _selected.isEmpty) {
      _showMessage(
        tr(context, 'Doplň nadpis, text a alespoň jednu kategorii.'),
      );
      return;
    }
    final now = DateTime.now();
    final publicationId = _publicationAttempt.keyFor([
      _title.text,
      _text.text,
      _selected.toList(),
      _duration.inMinutes,
      _businessLocationId,
      _businessHighlighted,
      _businessSpotlight,
      _extendedBusinessDuration,
    ]);
    final shout = Shout(
      id: publicationId,
      author: 'Nový_soused',
      title: titleWithInitialCapital(_title.text),
      text: _text.text.trim(),
      categories: _selected.toList(),
      distanceKm: null,
      createdAt: now,
      expiresAt: now.add(_duration),
      businessLocationId: _businessLocationId,
      businessHighlighted: _businessHighlighted,
      businessSpotlight: _businessSpotlight,
      businessExtendedDuration:
          _extendedBusinessDuration && _duration > const Duration(hours: 24),
    );
    if (widget.onPublish == null) {
      Navigator.pop(context, shout);
      return;
    }
    setState(() => _publishing = true);
    try {
      await widget.onPublish!(shout);
      if (mounted) Navigator.pop(context);
    } on StateError catch (error) {
      await _recordClientError(
        expectedUserId: _viewerUid,
        action: 'publish_shout',
        error: error,
      );
      if (!mounted) return;
      final message = switch (error.message) {
        'rate-shout-branch-cooldown' => premiumTr(context, 'branchCooldown'),
        'rate-shout-branch-daily-limit' => premiumTr(
          context,
          'branchDailyLimit',
        ),
        'rate-shout-cooldown' =>
          _accountRole == AccountRole.business && !useBusinessBranchPremium
              ? 'Před dalším Shoutem počkejte jednu sekundu.'
              : 'Mezi dvěma Shouty je potřeba počkat alespoň 2 minuty.',
        'rate-shout-daily-limit' =>
          _accountRole == AccountRole.business && !useBusinessBranchPremium
              ? 'Byl dosažen denní limit Business účtu.'
              : 'Byl dosažen denní limit 50 Shoutů.',
        'business-location-unavailable' =>
          'Vybraná pobočka není dostupná. Zkontrolujte její adresu a aktivní stav.',
        'location-servicesDisabled' =>
          'Zapněte polohové služby a zkuste to znovu.',
        'location-permissionDenied' || 'location-permissionDeniedForever' =>
          'Pro publikování Shoutu povolte přístup k poloze.',
        _ => 'Shout se nepodařilo publikovat. Zkuste to znovu.',
      };
      _showMessage(tr(context, message));
    } on FirebaseException catch (error) {
      await _recordClientError(
        expectedUserId: _viewerUid,
        action: 'publish_shout',
        error: error,
      );
      if (!mounted) return;
      final languageCode = Localizations.localeOf(context).languageCode;
      _showMessage(
        contentCreationRestrictionText(error, languageCode) ??
            publicationRateLimitText(
              error,
              languageCode,
              legacyBusiness:
                  _accountRole == AccountRole.business &&
                  !useBusinessBranchPremium,
            ) ??
            businessPremiumFailureText(error, languageCode) ??
            businessPromoLimitText(error, languageCode) ??
            tr(
              context,
              error.code == 'permission-denied'
                  ? 'Shout se nepodařilo publikovat kvůli oprávnění účtu.'
                  : 'Shout se nepodařilo publikovat. Zkuste to znovu.',
            ),
      );
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _loadAccountRole() async {
    final uid = _viewerUid;
    if (uid == null) return;
    final role = await _watchAccountRole(uid).first;
    if (!mounted || FirebaseAuth.instance.currentUser?.uid != uid) return;
    setState(() => _accountRole = role);
    if (useBusinessPremium && role == AccountRole.business) {
      if (useBusinessBranchPremium) {
        _branchPremiumSelection =
            BranchPremiumSelection(
              userId: uid,
              currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
              watch: (locationId) => FirebaseFirestore.instance
                  .doc(businessPremiumDocument(uid, locationId: locationId))
                  .snapshots(includeMetadataChanges: true)
                  .where(
                    (s) =>
                        !s.metadata.isFromCache && !s.metadata.hasPendingWrites,
                  )
                  .map(
                    (s) => BusinessPremiumState.parse(
                      s.data(),
                      uid,
                      locationId: locationId,
                    ),
                  ),
            )..addListener(() {
              if (!mounted || FirebaseAuth.instance.currentUser?.uid != uid) {
                return;
              }
              final selection = _branchPremiumSelection!;
              setState(() {
                _premiumLoaded = selection.loaded;
                _premiumFailed = selection.failed;
                _premiumAvailable = selection.available;
              });
            });
        _branchPremiumSelection!.select(_businessLocationId);
        return;
      }
      _premiumSubscription = FirebaseFirestore.instance
          .doc(businessPremiumDocument(uid))
          .snapshots()
          .listen(
            (snapshot) {
              if (!mounted || FirebaseAuth.instance.currentUser?.uid != uid) {
                return;
              }
              try {
                final state = BusinessPremiumState.parse(snapshot.data(), uid);
                setState(() {
                  _premiumLoaded = true;
                  _premiumFailed = false;
                  _premiumAvailable = state.active;
                });
              } catch (_) {
                setState(() {
                  _premiumLoaded = true;
                  _premiumFailed = true;
                  _premiumAvailable = false;
                });
              }
            },
            onError: (Object _) {
              if (mounted) {
                setState(() {
                  _premiumLoaded = true;
                  _premiumFailed = true;
                  _premiumAvailable = false;
                });
              }
            },
          );
    }
  }

  void _selectBusinessLocation(String? value) {
    if (!mounted ||
        _publishing ||
        FirebaseAuth.instance.currentUser?.uid != _viewerUid ||
        value == _businessLocationId) {
      return;
    }
    setState(() {
      _businessLocationId = value;
      if (useBusinessBranchPremium) {
        _extendedBusinessDuration = false;
        _businessHighlighted = false;
        _businessSpotlight = false;
        _premiumDays = 3;
      }
    });
    if (useBusinessBranchPremium) _branchPremiumSelection?.select(value);
  }

  void _setDuration(int hours, int minutes) {
    var validMinutes = minutes;
    if (hours >= 24) validMinutes = 0;
    if (hours == 0 && validMinutes == 0) {
      validMinutes = 15;
      _showMessage(tr(context, 'Shout může mít platnost minimálně 15 minut.'));
    }
    setState(() {
      _hours = hours;
      _minutes = validMinutes;
    });
    final minuteIndex = [0, 15, 30, 45].indexOf(validMinutes);
    if (_minutesController.selectedItem != minuteIndex) {
      _minutesController.jumpToItem(minuteIndex);
    }
  }

  void _setExtendedBusinessDuration(bool enabled) {
    setState(() {
      _extendedBusinessDuration = enabled;
      if (!enabled && _hours > 24) {
        _hours = 24;
        _minutes = 0;
      }
    });
    if (!enabled && _hours > 24) {
      _hoursController.jumpToItem(24);
    }
  }

  void _showMessage(String message) {
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        content: Text(message),
        actions: [
          FilledButton(
            onPressed: () => Navigator.pop(context),
            child: Text(tr(context, 'Rozumím')),
          ),
        ],
      ),
    );
  }
}

class _DurationWheel extends StatelessWidget {
  const _DurationWheel({
    required this.controller,
    required this.values,
    required this.suffix,
    required this.onChanged,
    this.twoDigits = false,
    this.formatWholeDays = false,
  });

  final FixedExtentScrollController controller;
  final List<int> values;
  final String suffix;
  final ValueChanged<int> onChanged;
  final bool twoDigits;
  final bool formatWholeDays;

  @override
  Widget build(BuildContext context) => CupertinoTheme(
    data: CupertinoThemeData(
      brightness: Theme.of(context).brightness,
      textTheme: CupertinoTextThemeData(
        pickerTextStyle: Theme.of(context).textTheme.titleMedium!,
      ),
    ),
    child: ScrollConfiguration(
      behavior: const MaterialScrollBehavior().copyWith(
        dragDevices: {
          PointerDeviceKind.touch,
          PointerDeviceKind.mouse,
          PointerDeviceKind.stylus,
          PointerDeviceKind.trackpad,
        },
      ),
      child: CupertinoPicker(
        scrollController: controller,
        itemExtent: 36,
        useMagnifier: true,
        magnification: 1.08,
        selectionOverlay: Container(
          margin: const EdgeInsets.symmetric(horizontal: 6),
          decoration: BoxDecoration(
            color: Theme.of(
              context,
            ).colorScheme.primaryContainer.withValues(alpha: .7),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: Theme.of(context).colorScheme.primary),
          ),
        ),
        onSelectedItemChanged: (index) => onChanged(values[index]),
        children: values.map((value) {
          final label = durationWheelValueLabel(
            context,
            value: value,
            suffix: suffix,
            twoDigits: twoDigits,
            formatWholeDays: formatWholeDays,
          );
          return Center(child: Text(label));
        }).toList(),
      ),
    ),
  );
}

String durationWheelValueLabel(
  BuildContext context, {
  required int value,
  required String suffix,
  bool twoDigits = false,
  bool formatWholeDays = false,
}) {
  if (formatWholeDays && value > 24) {
    return localizedDurationLabel(context, Duration(hours: value));
  }
  final number = twoDigits ? value.toString().padLeft(2, '0') : '$value';
  return '$number $suffix';
}

class ReactionButton extends StatelessWidget {
  const ReactionButton({
    super.key,
    required this.icon,
    required this.label,
    required this.value,
    required this.onPressed,
    this.selected = false,
    this.pending = false,
    this.uncertain = false,
    this.toggleable = true,
  });
  final IconData icon;
  final String label;
  final int value;
  final VoidCallback? onPressed;
  final bool selected;
  final bool pending;
  final bool uncertain;
  final bool toggleable;
  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    enabled: onPressed != null,
    selected: toggleable ? selected : null,
    label: label,
    value: pending
        ? '$value, ${tr(context, uncertain ? 'Čeká na potvrzení' : 'Odesílání…')}'
        : '$value',
    onTap: onPressed,
    child: ExcludeSemantics(
      child: Tooltip(
        message: label,
        child: TextButton(
          onPressed: onPressed,
          style: TextButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: const EdgeInsets.symmetric(horizontal: 6),
            visualDensity: VisualDensity.standard,
            foregroundColor: selected
                ? Theme.of(context).colorScheme.primary
                : Theme.of(context).colorScheme.onSurface,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              PendingActionIcon(
                pending: pending,
                uncertain: uncertain,
                child: Icon(
                  icon,
                  size: 19,
                  color: onPressed == null && !pending
                      ? Theme.of(context).disabledColor
                      : selected
                      ? Theme.of(context).colorScheme.primary
                      : null,
                ),
              ),
              const SizedBox(width: 5),
              Text('$value'),
            ],
          ),
        ),
      ),
    ),
  );
}

/// Fixed-size overlay: feedback must not move text or disturb read exposure.
class PendingActionIcon extends StatelessWidget {
  const PendingActionIcon({
    super.key,
    required this.child,
    this.pending = false,
    this.uncertain = false,
  });
  final Widget child;
  final bool pending, uncertain;
  @override
  Widget build(BuildContext context) => Stack(
    clipBehavior: Clip.none,
    children: [
      child,
      if (pending)
        Positioned(
          right: -4,
          bottom: -4,
          child: SizedBox(
            width: 10,
            height: 10,
            child: uncertain
                ? Icon(
                    Icons.refresh,
                    size: 10,
                    color: Theme.of(context).colorScheme.primary,
                  )
                : const CircularProgressIndicator(strokeWidth: 1.5),
          ),
        ),
    ],
  );
}

class AsyncActionIconButton extends StatefulWidget {
  const AsyncActionIconButton({
    super.key,
    required this.onPressed,
    required this.icon,
    this.tooltip,
    this.feedbackEnabled,
  });
  final Future<void> Function()? onPressed;
  final Widget icon;
  final String? tooltip;
  final bool? feedbackEnabled;
  @override
  State<AsyncActionIconButton> createState() => _AsyncActionIconButtonState();
}

class _AsyncActionIconButtonState extends State<AsyncActionIconButton> {
  bool _running = false;
  @override
  Widget build(BuildContext context) {
    if (!(widget.feedbackEnabled ?? _useInteractionFeedback)) {
      return IconButton(
        tooltip: widget.tooltip,
        icon: widget.icon,
        onPressed: widget.onPressed,
      );
    }
    return IconButton(
      tooltip: widget.tooltip,
      icon: _running
          ? const SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : widget.icon,
      onPressed: _running || widget.onPressed == null
          ? null
          : () async {
              setState(() => _running = true);
              try {
                await widget.onPressed!();
              } catch (error) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(_serverWriteFailureText(context, error)),
                    ),
                  );
                }
              } finally {
                if (mounted) setState(() => _running = false);
              }
            },
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title});
  final IconData icon;
  final String title;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 44),
          const SizedBox(height: 12),
          Text(title, textAlign: TextAlign.center),
        ],
      ),
    ),
  );
}

// Shout model declarations are in shout_model.dart.
