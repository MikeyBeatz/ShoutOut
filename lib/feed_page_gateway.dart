import 'feed_session.dart';

class SpatialFeedContext {
  const SpatialFeedContext({
    required this.latitude,
    required this.longitude,
    required this.radiusKm,
    required this.order,
    this.category,
  });

  final double latitude;
  final double longitude;
  final double radiusKm;
  final String order;
  final String? category;

  Map<String, Object?> toPayload() => {
    'point': {'latitude': latitude, 'longitude': longitude},
    'radiusKm': radiusKm,
    'order': order,
    'category': category,
  };

  @override
  bool operator ==(Object other) =>
      other is SpatialFeedContext &&
      latitude == other.latitude &&
      longitude == other.longitude &&
      radiusKm == other.radiusKm &&
      order == other.order &&
      category == other.category;

  @override
  int get hashCode =>
      Object.hash(latitude, longitude, radiusKm, order, category);
}

class FeedPageCursor {
  const FeedPageCursor._(
    this.token,
    this.uid,
    this.context,
    this.readGroupStarted,
  );
  final String token;
  final String uid;
  final SpatialFeedContext context;
  final bool readGroupStarted;

  @override
  bool operator ==(Object other) =>
      other is FeedPageCursor &&
      token == other.token &&
      uid == other.uid &&
      context == other.context &&
      readGroupStarted == other.readGroupStarted;
  @override
  int get hashCode => Object.hash(token, uid, context, readGroupStarted);
}

/// Bounded transport for the existing session controller. Preparing checkpoints
/// are internal work, never an empty completed page or a false end of feed.
class FeedPageGateway<T> {
  FeedPageGateway({
    required this.currentUserId,
    required this.send,
    required this.decodeItem,
    this.maxPreparationRequests = 32,
    this.unreadFirst = false,
    this.restartReadBoundary,
    this.confirmReadPage,
  }) {
    if (maxPreparationRequests < 1) {
      throw ArgumentError('Invalid feed work budget');
    }
  }

  final String? Function() currentUserId;
  final Future<Object?> Function(Map<String, Object?>) send;
  final T Function(Map<String, dynamic>) decodeItem;
  // Local integration safety budget. Live activation must validate costs and
  // latency for the whole preparation, not merely one callable request.
  final int maxPreparationRequests;
  final bool unreadFirst;
  final Future<void> Function(String uid)? restartReadBoundary;
  final Future<void> Function(
    String uid,
    List<T> items, {
    required bool retryAvailable,
  })?
  confirmReadPage;
  int _generation = 0;
  bool _disposed = false;

  void cancelPending() => ++_generation;
  void dispose() {
    _disposed = true;
    cancelPending();
  }

  Future<FeedBatch<T>> load(SpatialFeedContext context, Object? cursor) =>
      _load(context, cursor);

  /// Movement transport. Home applies the approved GPS/cooldown policy first.
  Future<FeedBatch<T>> recenter(
    SpatialFeedContext context,
    String proof, {
    required SpatialFeedContext previous,
  }) {
    if (proof.isEmpty || proof.length > 262144) {
      throw StateError('Invalid feed movement proof');
    }
    if (context.radiusKm != previous.radiusKm ||
        context.order != previous.order ||
        context.category != previous.category) {
      throw StateError('Movement cannot change feed filters');
    }
    return _load(context, null, movementProof: proof);
  }

  Future<FeedBatch<T>> _load(
    SpatialFeedContext context,
    Object? cursor, {
    String? movementProof,
  }) async {
    final uid = currentUserId();
    if (_disposed || uid == null) throw StateError('No active feed account');
    if (cursor != null &&
        (cursor is! FeedPageCursor ||
            cursor.uid != uid ||
            cursor.context != context)) {
      throw StateError('Feed cursor belongs to another context');
    }
    final generation = cursor == null ? ++_generation : _generation;
    void guard() {
      if (_disposed || generation != _generation || currentUserId() != uid) {
        throw StateError('Feed request is no longer active');
      }
    }

    var token = (cursor as FeedPageCursor?)?.token;
    var readGroupStarted = cursor?.readGroupStarted ?? false;
    var restarted = false;
    String? baseline;
    for (var work = 0; work < maxPreparationRequests; work++) {
      guard();
      final response = await send({
        'expectedUserId': uid,
        if (token == null && movementProof != null) ...{
          'mode': 'recenter',
          'token': movementProof,
          'point': {
            'latitude': context.latitude,
            'longitude': context.longitude,
          },
        } else if (token == null)
          'context': {
            ...context.toPayload(),
            if (unreadFirst && context.order == 'nearest')
              'readPolicy': 'confirmed-v1',
          }
        else
          'cursor': token,
      });
      guard();
      if (response is! Map) throw StateError('Invalid feed response');
      final value = Map<String, dynamic>.from(response);
      final grouped = unreadFirst && context.order == 'nearest';
      if (grouped &&
          (value['readOrdering'] != 'unread-first' ||
              value['items'] is! List ||
              (value['items'] as List).any(
                (item) => item is! Map || item['read'] is! bool,
              ))) {
        throw StateError('Unconfirmed feed reading order');
      }
      final items = value['items'],
          next = value['next'],
          state = value['state'];
      final newsCheckpoint = value['newsCheckpoint'];
      if (newsCheckpoint != null &&
          (newsCheckpoint is! String ||
              newsCheckpoint.isEmpty ||
              newsCheckpoint.length > 262144)) {
        throw StateError('Invalid feed news checkpoint');
      }
      if (value['version'] != 1 ||
          !['preparing', 'ready'].contains(state) ||
          value['baseline'] is! String ||
          (value['baseline'] as String).isEmpty ||
          value['expiresAt'] is! num ||
          items is! List ||
          items.length > 50 ||
          !(next == null ||
              next is String && next.isNotEmpty && next.length <= 262144) ||
          baseline != null && baseline != value['baseline'] ||
          next != null && next == token) {
        throw StateError('Invalid feed page');
      }
      baseline = value['baseline'] as String;
      if (state == 'preparing') {
        if (items.isNotEmpty || next == null) {
          throw StateError('Invalid feed preparation');
        }
        token = next as String;
        continue;
      }
      final decoded = items.map((item) {
        if (item is! Map) throw StateError('Invalid feed item');
        if (grouped) {
          if (readGroupStarted && item['read'] == false) {
            throw StateError('Feed reading groups changed across pages');
          }
          readGroupStarted |= item['read'] == true;
        }
        return decodeItem(Map<String, dynamic>.from(item));
      }).toList();
      if (grouped && confirmReadPage != null) {
        try {
          await confirmReadPage!(
            uid,
            List<T>.unmodifiable(decoded),
            retryAvailable: cursor == null && movementProof == null,
          );
          guard();
        } on FeedReadBoundaryChanged {
          guard();
          // A continuation/movement keeps its old cards and asks for refresh;
          // it must not silently replace the user's current scroll context.
          if (cursor != null ||
              movementProof != null ||
              restarted ||
              restartReadBoundary == null) {
            throw const FeedSessionExpired();
          }
          restarted = true;
          await restartReadBoundary!(uid);
          guard();
          token = null;
          baseline = null;
          readGroupStarted = false;
          continue;
        }
      }
      return FeedBatch(
        items: decoded,
        baseline: baseline,
        newsCheckpoint: value['newsCheckpoint'] is String
            ? value['newsCheckpoint'] as String
            : null,
        next: next == null
            ? null
            : FeedPageCursor._(next as String, uid, context, readGroupStarted),
      );
    }
    throw StateError('Feed preparation work budget exhausted');
  }
}
