import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';

import 'account_role.dart';
import 'l10n/text.dart';
import 'loading_logo.dart';

const _retentionMs = 60 * Duration.millisecondsPerDay;
const _maxBytes = 2 * 1024 * 1024;
final _id = RegExp(r'^[A-Za-z0-9_-]{1,128}$');

typedef _Report = ({
  String id,
  String userId,
  String description,
  int created,
  int expires,
  bool hasScreenshot,
});

int _serverTime(Map data) {
  final now = data['serverTimeMs'];
  if (now is! int || now <= 0 || now > 253402300799999) {
    throw const FormatException();
  }
  return now;
}

_Report _report(Object? row, int now, int upper) {
  if (row is! Map) throw const FormatException();
  final id = row['id'];
  final user = row['userId'];
  final description = row['description'];
  final created = row['createdAtMs'];
  final expires = row['expiresAtMs'];
  final hasScreenshot = row['hasScreenshot'];
  if (id is! String ||
      !_id.hasMatch(id) ||
      user is! String ||
      !_id.hasMatch(user) ||
      description is! String ||
      description.isEmpty ||
      description.runes.length > 1000 ||
      created is! int ||
      created <= 0 ||
      created > upper ||
      expires is! int ||
      expires <= now ||
      expires > created + _retentionMs ||
      hasScreenshot is! bool) {
    throw const FormatException();
  }
  return (
    id: id,
    userId: user,
    description: description,
    created: created,
    expires: expires,
    hasScreenshot: hasScreenshot,
  );
}

Map<String, dynamic>? _cursor(Object? raw) {
  if (raw == null) return null;
  if (raw is! Map || raw.length != 3) throw const FormatException();
  final seconds = raw['createdAtSeconds'];
  final nanos = raw['createdAtNanoseconds'];
  final id = raw['id'];
  if (seconds is! int ||
      seconds < 0 ||
      seconds > 253402300799 ||
      nanos is! int ||
      nanos < 0 ||
      nanos >= 1000000000 ||
      id is! String ||
      !_id.hasMatch(id)) {
    throw const FormatException();
  }
  return Map<String, dynamic>.from(raw);
}

/// Support data is read on demand and never saved to the Firestore cache.
class BugReportInbox extends StatefulWidget {
  const BugReportInbox({
    super.key,
    required this.role,
    required this.sessionChanges,
    required this.currentUserId,
    required this.send,
  });

  final AccountRole role;
  final Listenable sessionChanges;
  final String? Function() currentUserId;
  final Future<Object?> Function(Map<String, dynamic>) send;

  @override
  State<BugReportInbox> createState() => _BugReportInboxState();
}

class _BugReportInboxState extends State<BugReportInbox>
    with WidgetsBindingObserver {
  final _rows = <_Report>[];
  final _elapsed = Stopwatch();
  late final _identity = widget.currentUserId;
  late final _actor = _identity();
  ModalRoute<dynamic>? _route;
  Timer? _timer;
  int _anchor = 0, _generation = 0;
  bool _closed = false,
      _hidden = false,
      _started = false,
      _busy = false,
      _failed = false;
  Map<String, dynamic>? _next;
  // Only keep the currently viewed image, outside the paginated results.
  int _imageRequest = 0;
  String? _preview;
  MemoryImage? _image;
  bool _loadingImage = false;

  bool get _visible => !_hidden && (_route?.isCurrent ?? true);
  bool get _allowed =>
      !_closed &&
      _actor != null &&
      _identity() == _actor &&
      widget.currentUserId() == _actor &&
      widget.role.isAtLeast(AccountRole.moderator);

  @override
  void initState() {
    super.initState();
    final state = WidgetsBinding.instance.lifecycleState;
    _hidden =
        state == AppLifecycleState.hidden || state == AppLifecycleState.paused;
    WidgetsBinding.instance.addObserver(this);
    widget.sessionChanges.addListener(_checkSession);
  }

  @override
  void didUpdateWidget(BugReportInbox oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.sessionChanges != oldWidget.sessionChanges) {
      oldWidget.sessionChanges.removeListener(_checkSession);
      widget.sessionChanges.addListener(_checkSession);
    }
    if (widget.role != oldWidget.role || widget.currentUserId() != _actor) {
      _discard();
      _sync();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _route = ModalRoute.of(context);
    _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Suspended web timers cannot enforce a deadline. Start fresh on return.
    if (state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused) {
      setState(() {
        _hidden = true;
        _discard();
      });
    } else if (_hidden && state == AppLifecycleState.resumed) {
      setState(() => _hidden = false);
      _sync();
    }
  }

  void _sync() {
    if (!_visible || !_allowed) {
      _discard();
    } else if (!_started) {
      unawaited(_load());
    }
  }

  void _checkSession() {
    if (!_closed && _identity() != _actor) {
      setState(() {
        _closed = true;
        _discard();
      });
    }
  }

  void _dropPreview() {
    _imageRequest++;
    _preview = null;
    _loadingImage = false;
    unawaited(_image?.evict());
    _image = null;
  }

  void _discard() {
    _generation++;
    _timer?.cancel();
    _dropPreview();
    _rows.clear();
    _next = null;
    _started = _busy = _failed = false;
  }

  void _failClosed() {
    setState(() {
      _discard();
      _started = _failed = true;
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.sessionChanges.removeListener(_checkSession);
    _discard();
    super.dispose();
  }

  // Never move server time backwards. Include the whole request duration and
  // cap individual timers to one day to avoid browser timer overflow.
  void _expire(int now) {
    _timer?.cancel();
    _anchor = max(_anchor + _elapsed.elapsedMilliseconds, now);
    _elapsed
      ..reset()
      ..start();
    _rows.removeWhere((r) => r.expires <= _anchor);
    if (_preview != null && !_rows.any((r) => r.id == _preview)) _dropPreview();
    if (_rows.isEmpty) return;
    final deadline = min(
      _anchor + Duration.millisecondsPerDay,
      _rows.map((r) => r.expires).reduce(min),
    );
    _timer = Timer(
      Duration(milliseconds: deadline - _anchor),
      () => setState(() => _expire(deadline)),
    );
  }

  Future<void> _load({bool refresh = false}) async {
    if (!_allowed || !_visible || _busy) return;
    setState(() {
      if (refresh) _discard();
      _started = _busy = true;
      _failed = false;
    });
    final generation = _generation;
    final elapsed = Stopwatch()..start();
    try {
      final result = await widget.send({
        'expectedUserId': _actor,
        if (_next != null) 'cursor': _next,
      });
      if (!mounted || generation != _generation || !_allowed || !_visible) {
        return;
      }
      if (result is! Map || !result.containsKey('next')) {
        throw const FormatException();
      }
      final now = _serverTime(result);
      final raw = result['reports'];
      if (raw is! List || raw.length > 50) throw const FormatException();
      final ids = _rows.map((r) => r.id).toSet();
      for (final row in raw) {
        final parsed = _report(
          row,
          now,
          min(now, _rows.lastOrNull?.created ?? now),
        );
        if (!ids.add(parsed.id)) throw const FormatException();
        _rows.add(parsed);
      }
      final next = _cursor(result['next']);
      if (next != null && next['id'] == _next?['id']) {
        throw const FormatException();
      }
      _next = next;
      _expire(now + elapsed.elapsedMilliseconds);
    } catch (_) {
      if (!mounted || generation != _generation) return;
      // A refused continuation must not leave the previous page visible.
      _failClosed();
    } finally {
      if (mounted && generation == _generation) setState(() => _busy = false);
    }
  }

  Future<void> _loadImage(_Report row) async {
    if (!_allowed ||
        !_visible ||
        !widget.role.isAtLeast(AccountRole.administrator) ||
        !row.hasScreenshot ||
        !_rows.contains(row) ||
        (_preview == row.id && _loadingImage)) {
      return;
    }
    setState(() {
      _dropPreview();
      _preview = row.id;
      _loadingImage = true;
    });
    final request = _imageRequest;
    final elapsed = Stopwatch()..start();
    try {
      final result = await widget.send({
        'expectedUserId': _actor,
        'screenshotId': row.id,
      });
      if (!mounted || request != _imageRequest || !_allowed || !_visible) {
        return;
      }
      if (result is! Map || result['expiresAtMs'] != row.expires) {
        throw const FormatException();
      }
      final now = _serverTime(result) + elapsed.elapsedMilliseconds;
      setState(() => _expire(now));
      if (request != _imageRequest) return;
      final data = result['imageBase64'];
      if (data is! String ||
          data.isEmpty ||
          data.length > ((_maxBytes + 2) ~/ 3) * 4) {
        throw const FormatException();
      }
      final bytes = base64Decode(data);
      if (bytes.isEmpty || bytes.length > _maxBytes) {
        throw const FormatException();
      }
      _image = MemoryImage(bytes);
    } catch (error) {
      // The server can learn of a revocation before the role listener.
      // A transport failure instead leaves a local retry for the image.
      if (mounted &&
          request == _imageRequest &&
          error is FirebaseFunctionsException &&
          (error.code == 'permission-denied' ||
              error.code == 'unauthenticated')) {
        _failClosed();
      }
    } finally {
      if (mounted && request == _imageRequest) {
        setState(() => _loadingImage = false);
      }
    }
  }

  Widget _attachment(_Report row) {
    if (!widget.role.isAtLeast(AccountRole.administrator)) {
      return Text(
        tr(context, 'Obrázek mohou zobrazit pouze administrátor a owner.'),
      );
    }
    final selected = _preview == row.id;
    if (selected && _loadingImage) return const ContentLoading();
    if (selected && _image != null) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Image(
          image: _image!,
          width: 640,
          height: 360,
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) =>
              Text(tr(context, 'Obrázek nelze zobrazit.')),
        ),
      );
    }
    return OutlinedButton.icon(
      onPressed: () => _loadImage(row),
      icon: const Icon(Icons.image_outlined),
      label: Text(
        selected
            ? tr(context, 'Zkusit načíst obrázek znovu')
            : tr(context, 'Načíst obrázek'),
      ),
    );
  }

  Widget _card(_Report row) {
    final date = MaterialLocalizations.of(
      context,
    ).formatMediumDate(DateTime.fromMillisecondsSinceEpoch(row.created));
    return Card(
      key: ValueKey((_generation, row.id)),
      child: ExpansionTile(
        leading: const Icon(Icons.bug_report_outlined),
        title: Text(
          row.description,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
        subtitle: Text(
          trArgs(context, '{value0} • UID: {value1}', {
            'value0': date,
            'value1': row.userId,
          }),
        ),
        onExpansionChanged: (open) {
          if (!open && _preview == row.id) setState(_dropPreview);
        },
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: SelectableText(row.description),
          ),
          if (row.hasScreenshot) ...[
            const SizedBox(height: 8),
            _attachment(row),
          ],
        ],
      ),
    );
  }

  Widget _footer() {
    if (_busy) return const ContentLoading();
    if (_failed) {
      return Column(
        children: [
          Text(tr(context, 'Hlášení chyb se nepodařilo načíst.')),
          FilledButton(
            onPressed: _load,
            child: Text(tr(context, 'Zkusit znovu')),
          ),
        ],
      );
    }
    if (_next != null) {
      return Center(
        child: OutlinedButton(
          onPressed: _load,
          child: Text(tr(context, 'Načíst další')),
        ),
      );
    }
    if (_rows.isEmpty) {
      return Center(child: Text(tr(context, 'Žádná otevřená hlášení chyb.')));
    }
    return const SizedBox.shrink();
  }

  @override
  Widget build(BuildContext context) {
    if (!_allowed || !_visible) return const SizedBox.shrink();
    return PopScope<Object?>(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop && mounted) setState(_discard);
      },
      child: Column(
        children: [
          Align(
            alignment: Alignment.centerRight,
            child: IconButton(
              tooltip: tr(context, 'Obnovit'),
              icon: const Icon(Icons.refresh),
              onPressed: _busy ? null : () => _load(refresh: true),
            ),
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              itemCount: _rows.length + 1,
              itemBuilder: (context, index) =>
                  index < _rows.length ? _card(_rows[index]) : _footer(),
            ),
          ),
        ],
      ),
    );
  }
}
