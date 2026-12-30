import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import 'l10n/text.dart';
import 'loading_logo.dart';

const _retentionMs = 60 * Duration.millisecondsPerDay;
const _codes = {
  'unknown',
  'permission-denied',
  'unauthenticated',
  'invalid-argument',
  'failed-precondition',
  'resource-exhausted',
  'already-exists',
  'not-found',
  'aborted',
  'unavailable',
  'deadline-exceeded',
  'internal',
  'cancelled',
  'data-loss',
  'business-location-required',
  'business-location-unavailable',
  'rate-shout-cooldown',
  'rate-shout-daily-limit',
  'rate-shout-branch-cooldown',
  'rate-shout-branch-daily-limit',
  'location-servicesDisabled',
  'location-permissionDenied',
  'location-permissionDeniedForever',
  'location-timedOut',
  'location-unavailable',
};

typedef _Row = ({int createdAtMs, int expiresAtMs, String action, String code});
typedef _Page = ({List<_Row> rows, int now, String? cursor});

// Never render arbitrary values from error reports or unexpected envelopes.
_Page _parse(Object? value, int? previous) {
  if (value is! Map || value.length != 3 || !value.containsKey('nextCursor')) {
    throw const FormatException();
  }
  final rows = value['rows'];
  final now = value['serverNowMs'];
  final cursor = value['nextCursor'];
  if (now is! int ||
      now <= 0 ||
      now > 253402300799999 ||
      rows is! List ||
      rows.length > 25 ||
      (cursor != null &&
          (cursor is! String ||
              !RegExp(r'^[A-Za-z0-9_-]{55,2054}$').hasMatch(cursor)))) {
    throw const FormatException();
  }
  var upper = min(previous ?? now, now);
  final parsed = <_Row>[];
  for (final item in rows) {
    if (item is! Map || item.length != 4) throw const FormatException();
    final created = item['createdAtMs'];
    final expires = item['expiresAtMs'];
    final action = item['action'];
    final code = item['code'];
    if (created is! int ||
        created > upper ||
        created <= now - _retentionMs ||
        expires is! int ||
        expires <= now ||
        expires > created + _retentionMs ||
        action is! String ||
        (action != 'publish_shout' && action != 'unknown') ||
        code is! String ||
        !_codes.contains(code)) {
      throw const FormatException();
    }
    upper = created;
    parsed.add((
      createdAtMs: created,
      expiresAtMs: expires,
      action: action,
      code: code,
    ));
  }
  return (rows: parsed, now: now, cursor: cursor as String?);
}

String _openingId() {
  final random = Random.secure();
  return List.generate(
    16,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
}

class TechnicalLogPage extends StatefulWidget {
  const TechnicalLogPage({
    super.key,
    required this.sessionChanges,
    required this.currentUserId,
    required this.send,
  });

  final Listenable sessionChanges;
  final String? Function() currentUserId;
  final Future<Object?> Function(Map<String, dynamic>) send;

  @override
  State<TechnicalLogPage> createState() => _TechnicalLogPageState();
}

class _TechnicalLogPageState extends State<TechnicalLogPage>
    with WidgetsBindingObserver {
  final _filter = TextEditingController();
  final _rows = <_Row>[];
  final _elapsed = Stopwatch();
  late final _identity = widget.currentUserId;
  late final _actor = _identity();
  int _generation = 0;
  bool _busy = false, _failed = false, _closed = false;
  String? _opening, _cursor;
  Timer? _timer;
  int _anchor = 0;
  ModalRoute<dynamic>? _route;
  bool _started = false;

  bool get _current => _route?.isCurrent ?? true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.sessionChanges.addListener(_checkSession);
    _closed = _actor == null;
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _route = ModalRoute.of(context);
    if (!_current) {
      _discard();
    } else if (!_started && !_closed) {
      _started = true;
      unawaited(_load());
    }
  }

  void _discard() {
    _generation++;
    _timer?.cancel();
    _rows.clear();
    _filter.clear();
    _cursor = _opening = null;
    _failed = _busy = false;
  }

  void _checkSession() {
    if (!_closed && _identity() != _actor) {
      setState(() {
        _closed = true;
        _discard();
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Background tabs can suspend timers. Require a fresh audited opening.
    if (state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused) {
      setState(_discard);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.sessionChanges.removeListener(_checkSession);
    _timer?.cancel();
    _filter.dispose();
    super.dispose();
  }

  // Use elapsed time since the server response, never the device wall clock.
  // Limit each timer to a day to avoid browser timer overflow.
  void _expire(int now) {
    _timer?.cancel();
    _anchor = max(_anchor + _elapsed.elapsedMilliseconds, now);
    _elapsed
      ..reset()
      ..start();
    _rows.removeWhere((row) => row.expiresAtMs <= _anchor);
    if (_rows.isEmpty) return;
    final firstExpiry = _rows.map((row) => row.expiresAtMs).reduce(min);
    final delay = min(Duration.millisecondsPerDay, firstExpiry - _anchor);
    final target = _anchor + delay;
    _timer = Timer(
      Duration(milliseconds: delay),
      () => setState(() => _expire(target)),
    );
  }

  Future<void> _load({bool refresh = false}) async {
    _checkSession();
    if (_closed || _busy || !_current) return;
    setState(() {
      if (refresh) _discard();
      _busy = true;
      _failed = false;
    });
    final generation = _generation;
    final elapsed = Stopwatch()..start();
    try {
      _opening ??= _openingId();
      final response = await widget.send({
        'expectedUserId': _actor,
        'requestId': _opening,
        if (_cursor != null) 'cursor': _cursor,
      });
      if (!mounted || generation != _generation) return;
      _checkSession();
      if (_closed || !_current) return;
      final page = _parse(response, _rows.lastOrNull?.createdAtMs);
      _rows.addAll(page.rows);
      _cursor = page.cursor;
      // Include the full round trip so slow delivery never extends the window.
      _expire(page.now + elapsed.elapsedMilliseconds);
    } catch (_) {
      if (!mounted || generation != _generation) return;
      // Fail closed even on a later page. Retain only the opening ID so
      // retrying a lost response does not imply a second audit entry.
      _timer?.cancel();
      _rows.clear();
      _cursor = null;
      _failed = true;
    } finally {
      if (mounted && generation == _generation) setState(() => _busy = false);
    }
  }

  String _timestamp(int ms) {
    final date = DateTime.fromMillisecondsSinceEpoch(ms);
    final day = MaterialLocalizations.of(context).formatMediumDate(date);
    String two(int value) => value.toString().padLeft(2, '0');
    return '$day ${two(date.hour)}:${two(date.minute)}:${two(date.second)}';
  }

  @override
  Widget build(BuildContext context) {
    if (_closed || !_current || _identity() != _actor) {
      return const SizedBox.shrink();
    }
    final query = _filter.text.trim().toLowerCase();
    final visible = _rows
        .where(
          (row) =>
              row.action.toLowerCase().contains(query) ||
              row.code.toLowerCase().contains(query),
        )
        .toList();
    return PopScope<Object?>(
      onPopInvokedWithResult: (didPop, _) {
        // A popped route remains mounted throughout its reverse animation.
        if (didPop && mounted) setState(_discard);
      },
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: visible.length + 2,
        itemBuilder: (context, index) {
          if (index == 0) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        tr(context, 'Poslední technické chyby'),
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    IconButton(
                      tooltip: tr(context, 'Obnovit'),
                      icon: const Icon(Icons.refresh),
                      onPressed: _busy ? null : () => _load(refresh: true),
                    ),
                  ],
                ),
                Text(
                  tr(
                    context,
                    'Každé otevření se zaznamená. Chyby jsou viditelné nejvýše 60 dní.',
                  ),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _filter,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    labelText: tr(context, 'Filtrovat načtené záznamy'),
                    hintText: tr(context, 'Akce nebo kód'),
                    suffixIcon: IconButton(
                      tooltip: tr(context, 'Vymazat filtr'),
                      onPressed: () => setState(_filter.clear),
                      icon: const Icon(Icons.clear),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
              ],
            );
          }
          if (index <= visible.length) {
            final row = visible[index - 1];
            return ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${row.action} · ${row.code}'),
              subtitle: Text(_timestamp(row.createdAtMs)),
            );
          }
          if (_busy) return const ContentLoading();
          if (_failed) {
            return Column(
              children: [
                Text(tr(context, 'Technické chyby se nepodařilo načíst.')),
                FilledButton(
                  onPressed: _load,
                  child: Text(tr(context, 'Zkusit znovu')),
                ),
              ],
            );
          }
          return Column(
            children: [
              if (_opening == null)
                FilledButton(
                  onPressed: _load,
                  child: Text(tr(context, 'Obnovit')),
                ),
              if (_opening != null &&
                  visible.isEmpty &&
                  (_rows.isNotEmpty || _cursor == null))
                Text(
                  tr(
                    context,
                    _rows.isEmpty
                        ? 'Žádné zaznamenané technické chyby.'
                        : 'Filtru neodpovídá žádný načtený záznam.',
                  ),
                ),
              if (_cursor != null)
                OutlinedButton(
                  onPressed: _load,
                  child: Text(tr(context, 'Načíst dalších 25')),
                ),
            ],
          );
        },
      ),
    );
  }
}
