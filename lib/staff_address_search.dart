import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'address_autocomplete.dart';
import 'l10n/text.dart';

/// One editor per applied region. A new region gets a new, empty editor.
class StaffAddressSearch extends StatefulWidget {
  const StaffAddressSearch({
    super.key,
    required this.scope,
    required this.onEdited,
    required this.onSelected,
    this.lookup,
  });

  final StaffAddressScope scope;
  final VoidCallback onEdited;
  final ValueChanged<AddressSelection> onSelected;
  final AddressLookup? lookup;

  @override
  State<StaffAddressSearch> createState() => _StaffAddressSearchState();
}

class _StaffAddressSearchState extends State<StaffAddressSearch> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  final _menu = OverlayPortalController();
  final _highlight = GlobalKey();
  Timer? _timer;
  int _revision = 0;
  int _index = 0;
  bool _selected = false, _loading = false, _failed = false;
  List<AddressSelection> _items = const [];

  @override
  void initState() {
    super.initState();
    _focus.addListener(_focusChanged);
  }

  void _focusChanged() {
    if (!_focus.hasFocus) _dismiss();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _focus.dispose();
    _text.dispose();
    super.dispose();
  }

  void _dismiss() {
    _revision++;
    _timer?.cancel();
    if (_menu.isShowing) _menu.hide();
    setState(() {
      _loading = _failed = false;
      _index = 0;
      _items = const [];
    });
  }

  void _edit(String value) {
    _dismiss();
    _selected = false;
    widget.onEdited();
    final query = value.trim();
    if (query.length < 3 || !widget.scope.enabled) return;
    final revision = _revision;
    _timer = Timer(const Duration(milliseconds: 350), () async {
      final scope = widget.scope;
      setState(() => _loading = true);
      List<AddressSelection> matches = const [];
      var failed = false;
      try {
        final lookup = widget.lookup;
        matches = lookup == null
            ? await scope.lookup(query)
            : (await lookup(
                query,
                scope.countryCode,
                null,
              )).where(scope.accepts).take(5).toList();
      } catch (_) {
        failed = true;
      }
      if (!mounted || revision != _revision || !_focus.hasFocus) return;
      setState(() {
        _loading = false;
        _items = matches;
        _failed = failed;
      });
      _menu.show();
    });
  }

  void _choose(AddressSelection place) {
    if (!_menu.isShowing ||
        !_items.contains(place) ||
        !widget.scope.accepts(place)) {
      return;
    }
    _dismiss();
    _selected = true;
    _text.value = TextEditingValue(
      text: place.formatted,
      selection: TextSelection.collapsed(offset: place.formatted.length),
    );
    _focus.unfocus();
    widget.onSelected(place);
  }

  void _submit() {
    if (_items.isNotEmpty) _choose(_items[_index]);
  }

  void _move(int delta) {
    if (_items.isEmpty) return;
    setState(() => _index = (_index + delta) % _items.length);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final row = _highlight.currentContext;
      if (row != null) Scrollable.ensureVisible(row, alignment: .5);
    });
  }

  // The local overlay ends above the software keyboard. Keep room for the
  // result list below the floating suggestions, even with a small viewport.
  Widget _options(BuildContext context, OverlayChildLayoutInfo info) {
    final field = MatrixUtils.transformRect(
      info.childPaintTransform,
      Offset.zero & info.childSize,
    );
    final height = info.overlaySize.height;
    if (field.bottom <= 0 || field.top >= height) {
      return const SizedBox.shrink();
    }
    final below = height - field.bottom;
    final up = below < 160 && field.top > below;
    final space = up ? field.top : below;
    final available = up ? space : math.max(96.0, space * .48);
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: EdgeInsets.only(
        left: field.left,
        top: up ? 0 : field.bottom + 4,
        bottom: up ? height - field.top + 4 : 0,
      ),
      child: Align(
        alignment: up ? Alignment.bottomLeft : Alignment.topLeft,
        child: TextFieldTapRegion(
          groupId: _focus,
          child: Container(
            width: field.width,
            constraints: BoxConstraints(maxHeight: math.min(300, available)),
            child: Material(
              elevation: 2,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: colors.outlineVariant),
              ),
              clipBehavior: Clip.antiAlias,
              color: colors.surfaceContainerLow,
              child: SingleChildScrollView(
                primary: false,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_items.isEmpty)
                      Padding(
                        padding: const EdgeInsets.all(14),
                        child: Text(
                          _failed
                              ? tr(context, 'Vyhledávání se nepodařilo.')
                              : WidgetsLocalizations.of(context).noResultsFound,
                        ),
                      ),
                    for (final (index, item) in _items.indexed)
                      ListTile(
                        key: index == _index ? _highlight : null,
                        selected: index == _index,
                        selectedTileColor: colors.secondaryContainer,
                        selectedColor: colors.onSecondaryContainer,
                        leading: const Icon(Icons.location_on_outlined),
                        title: Text(
                          item.formatted,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        onTap: () => _choose(item),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => CallbackShortcuts(
    bindings: {
      if (_items.isNotEmpty) ...{
        const SingleActivator(LogicalKeyboardKey.arrowDown): () => _move(1),
        const SingleActivator(LogicalKeyboardKey.arrowUp): () => _move(-1),
        const SingleActivator(LogicalKeyboardKey.enter): _submit,
        const SingleActivator(LogicalKeyboardKey.numpadEnter): _submit,
      },
      if (_menu.isShowing || _loading || (_timer?.isActive ?? false))
        const SingleActivator(LogicalKeyboardKey.escape): _dismiss,
    },
    child: OverlayPortal.overlayChildLayoutBuilder(
      controller: _menu,
      overlayChildBuilder: _options,
      child: TextFormField(
        groupId: _focus,
        controller: _text,
        focusNode: _focus,
        enabled: widget.scope.enabled,
        maxLength: 200,
        textInputAction: TextInputAction.search,
        onChanged: _edit,
        onTapOutside: (_) => _focus.unfocus(),
        onEditingComplete: _submit,
        decoration: InputDecoration(
          labelText: tr(context, 'Ruční poloha pro náhled'),
          counterText: '',
          suffixIcon: SizedBox.square(
            dimension: 48,
            child: _loading
                ? const Padding(
                    padding: EdgeInsets.all(14),
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : _selected
                ? IconButton(
                    tooltip: tr(context, 'Zrušit ruční polohu'),
                    onPressed: () {
                      _text.clear();
                      _edit('');
                    },
                    icon: const Icon(Icons.my_location_outlined),
                  )
                : const Icon(Icons.location_searching_outlined),
          ),
        ),
      ),
    ),
  );
}
