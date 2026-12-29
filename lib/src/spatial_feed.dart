part of '../main.dart';

class FeedActionBadge extends StatelessWidget {
  const FeedActionBadge({
    super.key,
    required this.count,
    required this.child,
    this.current = true,
  });
  final int count;
  final bool current;
  final Widget child;

  @override
  Widget build(BuildContext context) => Badge(
    alignment: AlignmentDirectional.topEnd,
    offset: const Offset(-4, -4),
    isLabelVisible: count > 0,
    label: Text(
      !current
          ? '…'
          : count > 99
          ? '99+'
          : '$count',
    ),
    child: child,
  );
}

class FeedRefreshOverlay extends StatelessWidget {
  const FeedRefreshOverlay({
    super.key,
    required this.child,
    this.onRefresh,
    this.onNotifications,
    this.refreshing = false,
    this.initialLoading = false,
    this.newsCount = 0,
    this.newsCurrent = true,
  });

  final Widget child;
  final VoidCallback? onRefresh;
  final VoidCallback? onNotifications;
  final bool refreshing;
  final bool initialLoading;
  final int newsCount;
  final bool newsCurrent;

  @override
  Widget build(BuildContext context) =>
      onRefresh == null && onNotifications == null
      ? child
      : Stack(
          fit: StackFit.expand,
          children: [
            child,
            Positioned(
              top: 6,
              right: 20,
              child: SafeArea(
                bottom: false,
                child: ReadOccluder(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (onNotifications case final openNotifications?) ...[
                        NotificationBellButton(
                          floating: true,
                          onPressed: openNotifications,
                        ),
                        if (onRefresh != null) const SizedBox(width: 8),
                      ],
                      if (onRefresh != null)
                        FeedActionBadge(
                          count: newsCount,
                          current: newsCurrent,
                          child: FloatingActionButton.small(
                            key: const ValueKey('spatial-feed-refresh'),
                            heroTag: 'refresh-feed',
                            tooltip: MaterialLocalizations.of(
                              context,
                            ).refreshIndicatorSemanticLabel,
                            onPressed: refreshing || initialLoading
                                ? null
                                : onRefresh,
                            child: refreshing && !initialLoading
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  )
                                : const Icon(Icons.refresh),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        );
}

/// Keep the failure above the create button without moving the retained cards.
/// Covered text must not count as read while the notice is visible.
class _FeedRefreshFailure extends StatelessWidget {
  const _FeedRefreshFailure(this.message);

  final String message;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return IgnorePointer(
      child: SafeArea(
        minimum: const EdgeInsets.fromLTRB(12, 64, 12, 88),
        child: Align(
          alignment: Alignment.bottomCenter,
          child: ReadOccluder(
            child: Semantics(
              container: true,
              liveRegion: true,
              child: Container(
                constraints: const BoxConstraints(maxWidth: 440),
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: colors.errorContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  tr(context, message),
                  key: const ValueKey('spatial-feed-message'),
                  textAlign: TextAlign.center,
                  style: TextStyle(color: colors.onErrorContainer),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// One view over the shared managed session. Counters/private interactions do
/// not change selection order; confirmed movement can merge a new ordered page.
class SpatialFeedPresentation {
  const SpatialFeedPresentation({
    required this.scrollController,
    required this.refresh,
    required this.changeFilters,
    required this.prefetch,
    required this.loadMore,
    required this.card,
    required this.hasMore,
    required this.loadingMore,
    required this.refreshing,
    this.message,
    this.refreshFailed = false,
    this.movementEnabled = false,
    this.movementRevision = 0,
    this.refreshRevision = 0,
    this.ensureCoverage,
  });
  final ScrollController scrollController;
  final VoidCallback refresh;
  final ValueChanged<FeedFilters> changeFilters;
  final VoidCallback prefetch;
  final VoidCallback loadMore;
  final Widget Function(Shout) card;
  final bool hasMore;
  final bool loadingMore;
  final bool refreshing;
  final String? message;
  final bool refreshFailed;
  final bool movementEnabled;
  final int movementRevision, refreshRevision;
  final ValueChanged<String?>? ensureCoverage;
}

/// The managed server nearest key is unread/read, distance, -createdAt, ID.
/// IDs use the same binary comparison as the server tuple, not locale sorting.
int compareNearestSpatialShouts(Shout a, Shout b) {
  final read = (a.feedRead == true ? 1 : 0).compareTo(
    b.feedRead == true ? 1 : 0,
  );
  if (read != 0) return read;
  final distance = a.distanceKm.compareTo(b.distanceKm);
  if (distance != 0) return distance;
  final time = b.feedCreatedAtMillis.compareTo(a.feedCreatedAtMillis);
  return time != 0 ? time : a.id.compareTo(b.id);
}

// Non-spatial lists also use zero when a reference point is missing.
// Only spatial sources guarantee that a zero is a measured distance.
Shout decodeListingShout(Map<String, dynamic> item) =>
    decodeSpatialFeedItem(item, zeroIsMeasured: false);

Shout decodeSpatialFeedItem(
  Map<String, dynamic> item, {
  bool zeroIsMeasured = true,
}) {
  final id = item['id'], distance = item['distanceKm'], body = item['data'];
  if (id is! String ||
      id.isEmpty ||
      distance is! num ||
      !distance.isFinite ||
      distance < 0 ||
      body is! Map) {
    throw StateError('Invalid spatial feed item');
  }
  final data = Map<String, dynamic>.from(body);
  final createdAtMillis = data['createdAt'];
  for (final field in [
    'createdAt',
    'expiresAt',
    if (data.containsKey('publicUntil')) 'publicUntil',
  ]) {
    final millis = data[field];
    if (millis is! num || !millis.isFinite || millis < 0) {
      throw StateError('Invalid feed timestamp');
    }
    data[field] = Timestamp.fromMillisecondsSinceEpoch(millis.toInt());
  }
  if (data['readOnlyHistory'] == true || data.containsKey('historyUntil')) {
    final end = data['historyUntil'];
    if (end is! num || !end.isFinite || end < 0 || end > 253402300799999) {
      throw StateError('Invalid history deadline');
    }
    data['historyUntil'] = Timestamp.fromMillisecondsSinceEpoch(end.toInt());
  }
  if (item.containsKey('read') && item['read'] is! bool) {
    throw StateError('Invalid feed read group');
  }
  return Shout.fromData(
    id,
    data,
    distanceKm: !zeroIsMeasured && distance == 0 ? null : distance.toDouble(),
    feedRead: item['read'] as bool?,
    feedCreatedAtMillis: createdAtMillis as num,
  );
}

class _SpatialShoutCard extends StatefulWidget {
  const _SpatialShoutCard({
    super.key,
    required this.shout,
    required this.blocked,
    required this.onSave,
    required this.onReaction,
    required this.heightOf,
    required this.recordHeight,
    this.ownSection,
    this.onDelete,
    this.onUnavailable,
    this.requireSaved = false,
  });
  final Shout shout;
  final bool blocked;
  final VoidCallback onSave;
  final Future<void> Function(bool) onReaction;
  final double? Function() heightOf;
  final ValueChanged<double> recordHeight;
  final OwnShoutsSection? ownSection;
  final Future<void> Function()? onDelete;
  final VoidCallback? onUnavailable;
  final bool requireSaved;
  @override
  State<_SpatialShoutCard> createState() => _SpatialShoutCardState();
}

class _SpatialShoutCardState extends State<_SpatialShoutCard> {
  final _measure = GlobalKey();
  StreamSubscription<LiveShoutState>? _subscription;
  bool _unavailable = false;
  bool _interactionReady = feedDeltaRuntime == null;

  bool get _visible => switch (widget.ownSection) {
    OwnShoutsSection.expired => widget.shout.isRetainedExpired,
    _ => widget.shout.isActive,
  };

  bool _accepts(Map<String, dynamic> data) {
    if (data['contentPurged'] == true) return false;
    if (widget.shout.readOnlyHistory) {
      return data['authorId'] == FirebaseAuth.instance.currentUser?.uid &&
          data['historyUntil'] is Timestamp &&
          (data['historyUntil'] as Timestamp).toDate().isAfter(DateTime.now());
    }
    if (widget.ownSection == null) return data['status'] == 'active';
    if (!['active', 'expired'].contains(data['status']) ||
        data['expiresAt'] is! Timestamp) {
      return false;
    }
    final expiry = (data['expiresAt'] as Timestamp).toDate(),
        now = DateTime.now();
    return widget.ownSection == OwnShoutsSection.active
        ? expiry.isAfter(now)
        : !expiry.isAfter(now) &&
              !now.isAfter(expiry.add(_expiredShoutRetention));
  }

  void _notifyUnavailable() {
    if (widget.onUnavailable == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onUnavailable?.call();
    });
  }

  @override
  void initState() {
    super.initState();
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final ref = FirebaseFirestore.instance
        .collection('shouts')
        .doc(widget.shout.id);
    _subscription =
        ((widget.shout.readOnlyHistory
                    ? null
                    : feedDeltaRuntime?.live.watch(widget.shout.id)) ??
                watchLiveShoutState(
                  ref
                      .liveSnapshots(includeMetadataChanges: true)
                      .where(
                        (doc) =>
                            (doc.exists || !doc.metadata.isFromCache) &&
                            (!widget.requireSaved ||
                                (!doc.metadata.isFromCache &&
                                    !doc.metadata.hasPendingWrites)),
                      )
                      .map((doc) {
                        final data = doc.data();
                        if (data == null || !_accepts(data)) {
                          return null;
                        }
                        return widget.shout.readOnlyHistory
                            ? {...data, 'status': 'expired'}
                            : data;
                      }),
                  ref
                      .collection('reactions')
                      .doc(uid)
                      .liveSnapshots()
                      .map((doc) => doc.data()),
                  ownSave: ref
                      .collection('saves')
                      .doc(uid)
                      .liveSnapshots(
                        includeMetadataChanges: widget.requireSaved,
                      )
                      .where(
                        (doc) =>
                            !widget.requireSaved ||
                            (!doc.metadata.isFromCache &&
                                !doc.metadata.hasPendingWrites),
                      )
                      .map((doc) => doc.exists),
                  synchronized: _useInteractionFeedback
                      ? _interactionSnapshotBarrier
                      : null,
                ))
            .listen(
              (value) {
                if (!mounted) return;
                setState(() {
                  _interactionReady = true;
                  if (value.status != null && !widget.shout.readOnlyHistory) {
                    widget.shout.status = switch (value.status) {
                      'deleted' => ShoutStatus.deleted,
                      'expired' => ShoutStatus.expired,
                      _ => ShoutStatus.active,
                    };
                  }
                  _unavailable =
                      value.contentPurged ||
                      (widget.requireSaved && !value.saved);
                  widget.shout
                    ..likes = value.likes
                    ..dislikes = value.dislikes
                    ..comments = value.comments
                    ..saves = value.saves
                    ..isLiked = value.reaction == 'like'
                    ..isDisliked = value.reaction == 'dislike'
                    ..isSaved = value.saved;
                });
                if (_useInteractionFeedback) {
                  interactionFeedback.observe(uid, widget.shout.id, value);
                }
                if (_unavailable) _notifyUnavailable();
              },
              onError: (Object error, StackTrace stack) {
                if (!mounted) return;
                if (error is FirebaseException &&
                    [
                      'permission-denied',
                      'not-found',
                      'unauthenticated',
                    ].contains(error.code)) {
                  setState(() => _unavailable = true);
                  _notifyUnavailable();
                }
                debugPrint(
                  'Feed card subscription failed: code=${liveDataFailureCode(error)}',
                );
              },
            );
  }

  @override
  void dispose() {
    unawaited(_subscription?.cancel());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.shout.readOnlyHistory) {
      return ShoutInteractionGate(
        expiresAt:
            widget.shout.historyUntil ?? DateTime.fromMillisecondsSinceEpoch(0),
        enabled: true,
        builder: (context, retained) =>
            retained ? _buildCard(context) : const SizedBox.shrink(),
      );
    }
    if (widget.requireSaved) {
      return ShoutInteractionGate(
        expiresAt: widget.shout.publicDeadline,
        enabled: widget.shout.status == ShoutStatus.active,
        builder: (context, open) {
          if (!open || widget.blocked) {
            _notifyUnavailable();
            return const SizedBox.shrink();
          }
          return _buildCard(context);
        },
      );
    }
    return _buildCard(context);
  }

  Widget _buildCard(BuildContext context) {
    if (_unavailable || widget.blocked || !_visible) {
      return SizedBox(
        height: widget.heightOf(),
        child: Card(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(tr(context, 'Tento Shout už není dostupný.')),
            ),
          ),
        ),
      );
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final size = _measure.currentContext?.size;
      if (mounted && size != null) widget.recordHeight(size.height);
    });
    return SizedBox(
      key: _measure,
      child: widget.ownSection == null
          ? RatedShoutCard(
              shout: widget.shout,
              interactionReady: _interactionReady,
              onSave: widget.onSave,
              onReaction: widget.onReaction,
            )
          : ShoutCard(
              shout: widget.shout,
              interactionReady: _interactionReady,
              onSave: widget.onSave,
              onReaction: widget.onReaction,
              showSaveCount: true,
              showDeleteButton:
                  widget.onDelete != null && !widget.shout.readOnlyHistory,
              onDelete: widget.onDelete,
            ),
    );
  }
}
