import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import 'read_tracking_controller.dart';

final feedAccess = FeedAccess(readSessions);

/// Auth may announce the UID well before the application can use the feed.
/// A mounted, admitted subtree owns the session. A later auth event or
/// deletion always wins over a callback from an older subtree.
class FeedAccess extends ChangeNotifier implements ValueListenable<String?> {
  FeedAccess(this._reads);

  final ReadSessions _reads;
  String? _identity;
  int _epoch = 0;
  int get identityEpoch => _epoch;
  // Home stays mounted when another guarded route (e.g. /admin) is pushed.
  final _owners = Set<Object>.identity();
  Object? _deletion;
  static const _committed = Object();
  bool get deletionConfirmed => identical(_deletion, _committed);
  Future<void> Function()? _retry;
  Future<void> Function()? retryFor(String uid) =>
      _identity == uid ? _retry : null;
  String? _viewer;

  @override
  String? get value => _viewer;

  void retainIdentity(String? uid) {
    if (_identity == uid) return;
    _epoch++;
    _identity = uid;
    _owners.clear();
    _deletion = null;
    final recovering = _retry != null;
    _retry = null;
    _update(recoveryChanged: recovering);
  }

  void _update({bool recoveryChanged = false}) {
    final attached = _owners.isEmpty ? null : _identity;
    final allowed = _deletion == null ? attached : null;
    final changed = _viewer != allowed;
    _viewer = allowed;
    // Keep unsent local marks during password confirmation and failed attempts.
    if (attached == null) _reads.retainViewer(null);
    _reads.setAccessPaused(_deletion != null);
    if (allowed != null) _reads.retainViewer(allowed);
    // The verification screen can replace the last mounted feed. Its retry
    // must rebuild the gate even while both viewer values are null.
    if (changed || recoveryChanged) notifyListeners();
  }

  bool enter(String uid, Object owner) {
    if (uid != _identity) return false;
    _owners.add(owner);
    _update();
    return true;
  }

  void leave(Object owner) {
    if (!_owners.remove(owner)) return;
    _update();
  }

  /// Only the attempt that paused this session may reopen it. A committed
  /// request invalidates that attempt, even before Auth signs the user out.
  void Function() pauseForDeletion(String uid) {
    if (_identity != uid || _deletion != null) return () {};
    late final VoidCallback resume;
    resume = () {
      if (!identical(_deletion, resume)) return;
      _deletion = null;
      final recovering = _retry != null;
      _retry = null;
      _update(recoveryChanged: recovering);
    };
    _deletion = resume;
    _update();
    return resume;
  }

  void confirmDeletion(String uid) {
    if (_identity != uid) return;
    _deletion = _committed;
    final recovering = _retry != null;
    _retry = null;
    _update(recoveryChanged: recovering);
  }

  /// Only retry the read, never the delete. A failed check must be recoverable
  /// even if the request stream has no further state to deliver.
  Future<void> checkDeletion(
    VoidCallback resume,
    Future<bool> Function() confirmAbsent,
  ) async {
    if (!identical(_deletion, resume)) return;
    if (await confirmAbsent()) {
      resume();
      return;
    }
    if (!identical(_deletion, resume)) return;
    var checking = false;
    late final Future<void> Function() retry;
    retry = () async {
      if (checking || !identical(_retry, retry)) return;
      checking = true;
      try {
        await checkDeletion(resume, confirmAbsent);
      } finally {
        checking = false;
      }
    };
    _retry = retry;
    notifyListeners();
  }

  void confirmAbsence(String uid) {
    if (retryFor(uid) == null) return;
    if (_deletion case final VoidCallback resume) resume();
  }
}

/// Mounted only below the profile, legal, access and account-deletion gates.
class FeedAccessBoundary extends StatefulWidget {
  const FeedAccessBoundary({
    super.key,
    required this.access,
    required this.uid,
    this.profileConfirmed = true,
    this.waiting = const SizedBox.shrink(),
    required this.child,
  });
  final FeedAccess access;
  final String uid;
  final bool profileConfirmed;
  final Widget waiting;
  final Widget child;

  @override
  State<FeedAccessBoundary> createState() => _FeedAccessBoundaryState();
}

class _FeedAccessBoundaryState extends State<FeedAccessBoundary> {
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    if (widget.profileConfirmed) _scheduleEntry();
  }

  @override
  void didUpdateWidget(FeedAccessBoundary oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_ready && !oldWidget.profileConfirmed && widget.profileConfirmed) {
      _scheduleEntry();
    }
  }

  void _scheduleEntry() {
    final epoch = widget.access.identityEpoch;
    // ReadTrackingRoot is an ancestor. Never notify it during build.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted ||
          !widget.profileConfirmed ||
          _ready ||
          epoch != widget.access.identityEpoch) {
        return;
      }
      if (widget.access.enter(widget.uid, this) && mounted) {
        setState(() => _ready = true);
      }
    });
  }

  @override
  void dispose() {
    final access = widget.access;
    scheduleMicrotask(() => access.leave(this));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _ready ? widget.child : widget.waiting;
}
