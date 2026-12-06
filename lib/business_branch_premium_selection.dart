import 'dart:async';
import 'package:flutter/foundation.dart';
import 'business_premium_client.dart';

/// Keeps late branch/account snapshots out of the selected branch's draft.
class BranchPremiumSelection extends ChangeNotifier {
  BranchPremiumSelection({
    required this.userId,
    required this.currentUserId,
    required this.watch,
  });
  final String userId;
  final String? Function() currentUserId;
  final Stream<BusinessPremiumState> Function(String locationId) watch;
  String? locationId;
  bool loaded = false, available = false, failed = false;
  StreamSubscription<BusinessPremiumState>? _subscription;
  int _revision = 0;
  bool _disposed = false;

  void select(String? next) {
    if (_disposed || currentUserId() != userId) return;
    final revision = ++_revision;
    unawaited(_subscription?.cancel());
    _subscription = null;
    locationId = next;
    loaded = false;
    available = false;
    failed = false;
    notifyListeners();
    if (next == null) return;
    bool current() =>
        !_disposed && revision == _revision && currentUserId() == userId;
    void failure() {
      if (!current()) return;
      loaded = true;
      failed = true;
      available = false;
      notifyListeners();
    }

    try {
      _subscription = watch(next).listen((state) {
        if (!current()) return;
        loaded = true;
        failed = false;
        available = state.active;
        notifyListeners();
      }, onError: (Object _) => failure());
    } catch (_) {
      failure();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _revision++;
    unawaited(_subscription?.cancel());
    super.dispose();
  }
}
