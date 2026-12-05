import 'dart:async';
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';

/// Same source ID as create_shout.js. The binding is read only after the
/// callable acknowledges; an unfinished/foreign attempt cannot create a card.
String publishedShoutId(String viewer, Map<String, dynamic> binding) {
  final scope = binding['scope'], key = binding['timedKey'];
  if (scope is! List ||
      scope.length != 3 ||
      scope[0] != viewer ||
      scope[1] != 'createShout' ||
      key is! String ||
      !RegExp(r'^op1_[1-9][0-9]{0,12}_[a-f0-9]{32}$').hasMatch(key)) {
    throw StateError('Invalid confirmed publication binding');
  }
  return sha256.convert(utf8.encode('$viewer\n$key')).toString();
}

/// Acknowledged writes and their read-only presentation are separate actions.
/// This object never sends a publication, retries it or persists its body.
class PublishedFeed<T> extends ChangeNotifier {
  PublishedFeed({
    required this.currentUserId,
    required this.active,
    required this.load,
    required this.refresh,
    required this.available,
    required this.expiresAt,
    this.onError,
  });
  final String? Function() currentUserId;
  final bool Function() active;
  final Future<T?> Function(String viewer, String id) load;
  final Future<void> Function() refresh;
  final bool Function(T item, String viewer, String id) available;
  final DateTime Function(T item) expiresAt;
  final void Function(String stage, Object error)? onError;
  String? _viewer, _id;
  T? _item;
  int _revision = 0;
  bool _disposed = false, _refreshPending = false, _refreshing = false;
  Timer? _expiry;
  bool get needsRefresh => _refreshPending && currentUserId() == _viewer;
  void deferRefresh() {
    if (!_disposed && _viewer != null) _refreshPending = true;
  }

  T? get item {
    final value = _item, uid = _viewer, id = _id;
    return !_disposed &&
            uid != null &&
            id != null &&
            value != null &&
            currentUserId() == uid &&
            available(value, uid, id) &&
            expiresAt(value).isAfter(DateTime.now())
        ? value
        : null;
  }

  bool _current(int revision, String viewer) =>
      !_disposed && _revision == revision && currentUserId() == viewer;

  Future<void> confirmed(String viewer, String id) async {
    if (_disposed || currentUserId() != viewer) return;
    final revision = ++_revision;
    _expiry?.cancel();
    _viewer = viewer;
    _id = id;
    _item = null;
    _refreshPending = true;
    notifyListeners();
    // The small point read can finish before the page; neither read can turn
    // a completed write into a failed publication in the form.
    await Future.wait([_load(revision, viewer, id), resume()]);
  }

  Future<void> _load(int revision, String viewer, String id) async {
    try {
      final value = await load(viewer, id);
      if (!_current(revision, viewer) ||
          value == null ||
          !available(value, viewer, id) ||
          !expiresAt(value).isAfter(DateTime.now())) {
        return;
      }
      _item = value;
      _expiry = Timer(expiresAt(value).difference(DateTime.now()), () {
        if (_current(revision, viewer)) clear();
      });
      notifyListeners();
    } catch (error) {
      if (_current(revision, viewer)) onError?.call('preview', error);
    }
  }

  /// Resume only the one deferred refresh when a visible feed becomes active.
  /// No focus polling and no automatic retry after a transport failure.
  Future<void> resume() async {
    if (_disposed ||
        !_refreshPending ||
        _refreshing ||
        !active() ||
        currentUserId() != _viewer) {
      return;
    }
    final revision = _revision, viewer = _viewer!;
    _refreshPending = false;
    _refreshing = true;
    try {
      await refresh();
    } catch (error) {
      if (_current(revision, viewer)) onError?.call('refresh', error);
    } finally {
      _refreshing = false;
      // Another confirmed publication can supersede an in-flight refresh.
      if (!_disposed && _refreshPending) unawaited(resume());
    }
  }

  void remove(String id) {
    if (_id == id) clear();
  }

  /// A deliberate refresh/filter change returns to the ordinary server order.
  void clear() {
    if (_disposed) return;
    ++_revision;
    _expiry?.cancel();
    _item = null;
    _id = null;
    _viewer = null;
    _refreshPending = false;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    ++_revision;
    _expiry?.cancel();
    super.dispose();
  }
}
