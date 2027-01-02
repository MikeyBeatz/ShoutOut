part of '../main.dart';

String _feedFailureMessage(Object error) {
  final cause = error is FeedReadSyncFailure ? error.cause : error;
  if (cause is FeedSessionExpired) return 'Pro další stránku obnov feed.';
  final code = cause is FirebaseException ? cause.code : null;
  // Web callables can report a failed connection as an internal error.
  if (code == 'network-request-failed' ||
      (const {'internal', 'unknown', 'unavailable'}.contains(code) &&
          browserReportsOffline)) {
    return 'Zkontroluj připojení k internetu.';
  }
  if (cause is TimeoutException || code == 'deadline-exceeded') {
    return 'Načítání trvá příliš dlouho. Zkus to znovu.';
  }
  if (cause is ReadSyncUnavailable || code == 'unavailable') {
    return 'Služba je dočasně nedostupná. Zkus to později.';
  }
  return 'Feed se nepodařilo načíst. Zkus to znovu.';
}

/// The point read and feed refresh race. A pre-publication centre must not
/// replace the fresh fix. Each confirmed refresh/move installs a new context.
double? publishedDistanceKm(
  GeoPoint point, {
  required SpatialFeedContext? centre,
  SpatialFeedContext? previous,
  Position? fix,
}) {
  final fresh = identical(centre, previous) ? null : centre;
  final latitude = fresh?.latitude ?? fix?.latitude;
  final longitude = fresh?.longitude ?? fix?.longitude;
  if (latitude == null || longitude == null) return null;
  return Geolocator.distanceBetween(
        latitude,
        longitude,
        point.latitude,
        point.longitude,
      ) /
      1000;
}

class ShoutOutHome extends StatefulWidget {
  const ShoutOutHome({super.key});

  @override
  State<ShoutOutHome> createState() => _ShoutOutHomeState();
}

class _ShoutOutHomeState extends State<ShoutOutHome> {
  final List<Shout> _shouts = [];
  late final _saveGateway = SaveGateway(
    currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
    send: (request) async {
      await _serverContentOperations.call(
        attempt: request.timedAttempt,
        userId: request.userId,
        operation: 'toggleShoutSave',
        payload: request.toPayload(),
      );
    },
  );
  late final _reactionGateway = ReactionGateway(
    currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
    send: (request) async {
      await _serverContentOperations.call(
        attempt: request.timedAttempt,
        userId: request.userId,
        operation: 'toggleShoutReaction',
        payload: request.toPayload(),
      );
    },
    isDefinitiveFailure: isDefinitiveReactionFailure,
  );
  FeedFilters _feedFilters = FeedFilters();
  late final bool _useSpatialFeed;
  late final FeedPageGateway<Shout> _spatialGateway;
  late final FeedSessionController<Shout, SpatialFeedContext> _spatialSession;
  final _spatialScroll = ScrollController();
  late final PublishedFeed<Shout> _publishedFeed;
  final _publishedLocations = Expando<GeoPoint>();
  FeedNewsRuntime? _newsRuntime;
  FeedNewsBinding? _newsBinding;
  late final FeedMovementController _movement;
  StreamSubscription<Position>? _movementPositions;
  bool _movementBusy = false;
  int _movementRevision = 0, _feedRefreshRevision = 0;
  int _positionEpoch = 0;
  bool? _movementRouteCurrent;
  bool get _useMovement =>
      _useSpatialFeed && WebEnvironment.current.serverFeedMovement;
  bool _newsForeground = true;
  late final VisiblePageActivity _pageActivity;
  final Map<String, double> _spatialHeights = {};
  FeedSubscriptions? _subscriptions;
  bool get _feedActive => mounted && _subscriptions?.active == true;
  String? _promoGeneration, _promoSignature;
  int _promoRequest = 0;
  List<QueryDocumentSnapshot<Map<String, dynamic>>> _promoDocuments = [];
  bool _lifecyclePromoFallback = false;
  final _lifecyclePromoRows = <String, Map<String, dynamic>>{};
  bool _promoHasReferencePoint = false;
  final _lifecyclePromoLocations = <String, GeoPoint>{};
  final _lifecyclePromoWatches =
      <String, StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>>{};
  bool _spatialLoading = false;
  bool _refreshAfterPause = false;
  String? _spatialFailure;
  bool get _spatialFailed => _spatialFailure != null;
  String? _spatialMessage;
  int _spatialRequest = 0;
  Set<String> _blockedUserIds = {};
  Set<String> _followedUserIds = {};
  Position? _currentPosition;
  late final _locationAcquisition = LocationAcquisition(
    currentScope: () => FirebaseAuth.instance.currentUser?.uid,
  );
  bool _isLoadingShouts = true;
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _shoutSubscription;

  List<QueryDocumentSnapshot<Map<String, dynamic>>>? _feedDocuments;
  KeyedLiveState<Shout, _ShoutInteraction>? _interactions;

  int _tab = 0;
  Map<String, dynamic>? _pendingServerShout;
  TimedOperationAttempt? _pendingServerShoutAttempt;
  late final Timer _expiryTimer;

  @override
  void initState() {
    super.initState();
    _feedFilters.radius = FeedDistanceScope.read(context).toDouble();
    _tab = FeedDistanceScope.tab(context);
    final choice = FeedDistanceScope.choice(context);
    if (choice != null) {
      _feedFilters.order = FeedOrder.values.firstWhere(
        (v) => v.name == choice.order,
        orElse: () => FeedOrder.nearest,
      );
      _feedFilters.selectedCategory = choice.category;
    }
    _spatialLoading = !FeedDistanceScope.isReady(context);
    _pageActivity = VisiblePageActivity()..addListener(_pageVisibilityChanged);
    _newsForeground = _pageActivity.value;
    _useSpatialFeed = kIsWeb && WebEnvironment.current.serverSpatialFeed;
    if (_useSpatialFeed) feedDeltaRuntime?.client.retireSelection();
    _publishedFeed = PublishedFeed<Shout>(
      currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
      active: () => mounted && _newsForeground && _tab == 0,
      load: (uid, id) async {
        final fix = _currentPosition;
        final previous = _spatialSession.context;
        // One authoritative point read, no scan of the author's history and no
        // trusting the local draft's author, timestamps or public location.
        final document = await FirebaseFirestore.instance
            .doc('shouts/$id')
            .get(const GetOptions(source: Source.server));
        final data = document.data();
        if (document.metadata.isFromCache ||
            document.metadata.hasPendingWrites ||
            data == null ||
            data['authorId'] != uid ||
            data['status'] != 'active' ||
            data['contentPurged'] == true ||
            data['publicUntil'] is Timestamp &&
                !(data['publicUntil'] as Timestamp).toDate().isAfter(
                  DateTime.now(),
                )) {
          return null;
        }
        final location = data['location'];
        final distance = location is GeoPoint
            ? publishedDistanceKm(
                location,
                centre: _spatialSession.context,
                previous: previous,
                fix: fix,
              )
            : null;
        final shout = Shout.fromDocument(document, distanceKm: distance);
        if (location is GeoPoint) _publishedLocations[shout] = location;
        return shout;
      },
      refresh: () async {
        if (_useSpatialFeed) await _loadSpatialFeed(_feedFilters);
        if (mounted && (!_newsForeground || _tab != 0)) {
          _publishedFeed.deferRefresh();
        }
      },
      available: (shout, uid, id) =>
          shout.id == id &&
          shout.authorId == uid &&
          shout.isActive &&
          !_blockedUserIds.contains(shout.authorId) &&
          !interactionFeedback.deleted.contains(id),
      expiresAt: (shout) => shout.expiresAt,
      onError: (stage, error) => debugPrint(
        'Publication view failed: code=${liveDataFailureCode(error)} stage=$stage',
      ),
    )..addListener(_publishedFeedChanged);
    _movement = FeedMovementController(
      clock: () => DateTime.now().millisecondsSinceEpoch,
      move: _moveSpatialFeed,
    );
    _spatialGateway = FeedPageGateway(
      unreadFirst: kIsWeb && WebEnvironment.current.serverUnreadFeed,
      restartReadBoundary: (uid) => readSessions.synchronizeForFeed(uid),
      confirmReadPage: (uid, shouts, {required retryAvailable}) =>
          readSessions.confirmFeedPage(uid, [
            for (final shout in shouts.where((shout) => shout.feedRead != true))
              ReadContent(
                shoutId: shout.id,
                title: shout.title,
                text: shout.text,
                expiresAt: shout.expiresAt,
              ),
          ], retryAvailable: retryAvailable),
      currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
      decodeItem: decodeSpatialFeedItem,
      send: (payload) async {
        try {
          final delta = feedDeltaRuntime;
          if (delta != null) return await delta.client.load(payload);
          final reply = await FirebaseFunctions.instanceFor(
            region: 'europe-west3',
          ).httpsCallable('getFeedPage').call<Map<String, dynamic>>(payload);
          return reply.data;
        } on FirebaseFunctionsException catch (error) {
          final details = error.details;
          if (error.code == 'failed-precondition' &&
              details is Map &&
              details['reason'] == 'feed-session-expired') {
            throw const FeedSessionExpired();
          }
          rethrow;
        }
      },
    );
    _spatialSession = FeedSessionController(
      load: _spatialGateway.load,
      compareFor: (context) =>
          _useMovement && context.order == FeedOrder.nearest.name
          ? compareNearestSpatialShouts
          : null,
      onNewsExpired: () => _newsRuntime?.pulse(immediate: true),
      loadNews: _useSpatialFeed && WebEnvironment.current.serverFeedNews
          ? (_, checkpoint) async {
              try {
                return await feedDeltaRuntime!.client.news(checkpoint);
              } on FirebaseFunctionsException catch (error) {
                final details = error.details;
                if (error.code == 'failed-precondition' &&
                    details is Map &&
                    details['reason'] == 'feed-session-expired') {
                  throw const FeedSessionExpired();
                }
                rethrow;
              }
            }
          : null,
      idOf: (shout) => shout.id,
      onChanged: () {
        _syncSpatialNews();
        if (mounted) setState(() {});
      },
    );
    if (_useInteractionFeedback) {
      interactionFeedback.addListener(_confirmedDeletions);
    }
    if (_useSpatialFeed && WebEnvironment.current.serverFeedNews) {
      _newsRuntime = FeedNewsRuntime(
        check: () => _checkSpatialNews(propagate: true),
        readHeads: () =>
            feedDeltaRuntime!.client.signals(_spatialSession.checkpoint!),
        watch: (generation, cell) =>
            feedDeltaRuntime!.newsSignal(generation, cell),
        pendingCount: () => _spatialSession.newsCount,
        invalidate: _spatialSession.invalidateNews,
        retryAfter: (error) {
          if (error is FirebaseFunctionsException && error.details is Map) {
            final delay = (error.details as Map)['retryAfterMs'];
            if (delay is num && delay.isFinite && delay >= 0) {
              return Duration(milliseconds: delay.ceil());
            }
          }
          return null;
        },
        onError: (error) => debugPrint(
          'Feed news detection failed: code=${liveDataFailureCode(error)}',
        ),
      );
      _newsBinding = FeedNewsBinding(
        runtime: _newsRuntime!,
        signalsFor: (baseline) =>
            feedDeltaRuntime?.client.newsSignalsFor(baseline),
        onMissingContext: () =>
            debugPrint('Feed news detection unavailable: code=missing-context'),
      );
    }
    RegistrationTiming.finish('first-app-screen');
    if (Firebase.apps.isNotEmpty && FeedDistanceScope.isReady(context)) {
      if (feedDeltaRuntime == null) {
        _interactions = _shoutInteractions(
          onChanged: () {
            if (mounted) setState(() {});
          },
          onError: (error, stack) {
            // Transient disconnects are retried by the Firestore SDK.
            debugPrint(
              'Feed interaction subscription failed: code=${liveDataFailureCode(error)}',
            );
          },
        );
      }
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        _subscriptions = FeedSubscriptions(
          uid: uid,
          access: feedAccess,
          currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
          onStart: () => unawaited(_initializeFeed()),
          onStop: _stopFeedListeners,
        );
        _subscriptions!.attach();
      }
    }
    _expiryTimer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted) {
        setState(() {});
        _syncMovement();
      }
    });
  }

  Future<void> _initializeFeed() async {
    _startFeedListeners();
    if (_useSpatialFeed) {
      _spatialSession.setActive(_newsForeground && _tab == 0);
      await _refreshSpatialFeed();
      return;
    }
    // Location improves distance sorting but must never hold up the feed.
    unawaited(
      _refreshLocation().then((_) {
        if (_feedActive && _feedDocuments != null) {
          _applyShoutDocuments(_feedDocuments!);
        }
      }),
    );
  }

  void _startFeedListeners() {
    final firestore = FirebaseFirestore.instance;
    final subscriptions = _subscriptions!;
    final uid = subscriptions.uid;
    if (feedDeltaRuntime != null) {
      subscriptions.listen(
        feedDeltaRuntime!.live.changes,
        (_) => unawaited(_startDeltaPromotions()),
      );
      unawaited(_startDeltaPromotions());
    } else if (_useLifecycleSources) {
      _lifecyclePromoFallback = true;
      _promoGeneration = 'source-only:$uid';
      unawaited(_loadLifecyclePromotions(_promoGeneration!));
    } else {
      subscriptions.listen(
        firestore
            .collection('shouts')
            .where('status', isEqualTo: 'active')
            .orderBy('createdAt', descending: true)
            .limit(_feedPageSize)
            .liveSnapshots(),
        (snapshot) => _applyShoutDocuments(snapshot.docs),
        onError: (_, _) {
          if (mounted) setState(() => _isLoadingShouts = false);
        },
      );
    }
    subscriptions.listen(
      firestore
          .collection('users')
          .doc(uid)
          .collection('blocked')
          .limit(_blockedUsersPageSize)
          .liveSnapshots(),
      (snapshot) {
        if (mounted) {
          setState(() {
            _blockedUserIds = snapshot.docs.map((doc) => doc.id).toSet();
          });
          if (feedDeltaRuntime != null) unawaited(_updateDeltaPromotions());
        }
      },
      onError: (Object error, StackTrace stack) => debugPrint(
        'Feed blocked subscription failed: code=${liveDataFailureCode(error)}',
      ),
    );
    subscriptions.listen(
      firestore
          .collection('users')
          .doc(uid)
          .collection('following')
          .limit(_followedProfilesPageSize)
          .liveSnapshots(),
      (snapshot) {
        if (mounted) {
          setState(() {
            _followedUserIds = snapshot.docs.map((doc) => doc.id).toSet();
          });
        }
      },
      onError: (Object error, StackTrace stack) => debugPrint(
        'Feed following subscription failed: code=${liveDataFailureCode(error)}',
      ),
    );
  }

  void _stopFeedListeners() {
    _promoRequest++;
    _promoSignature = null;
    _promoGeneration = null;
    _lifecyclePromoFallback = false;
    _promoDocuments = [];
    _feedDocuments = null;
    unawaited(_shoutSubscription?.cancel());
    _shoutSubscription = null;
    unawaited(_stopLifecyclePromotionWatches());
    _interactions?.update(const []);
    _newsRuntime?.setActive(false);
    // Pausing retires the delta client's news and movement proofs. A failed
    // deletion normally resumes on Profile, so refresh when Feed is visible.
    _refreshAfterPause = true;
    _spatialSession.setActive(false);
    _cancelSpatialRequests();
    _syncMovement();
  }

  Future<void> _startDeltaPromotions({String? retired}) async {
    final subscriptions = _subscriptions!;
    final generation = subscriptions.generation;
    bool current() => mounted && subscriptions.accepts(generation);
    if (!current()) return;
    try {
      final runtime = feedDeltaRuntime!;
      final context = await runtime.live.context(retired: retired);
      if (!current()) return;
      final stamp = runtime.live.stamp(context);
      if (_promoGeneration == stamp) return;
      _promoGeneration = stamp;
      _promoSignature = null;
      _promoRequest++;
      await _shoutSubscription?.cancel();
      if (!current() || _promoGeneration != stamp) return;
      final legacy = context['mode'] == 'source-v1';
      _lifecyclePromoFallback = legacy && _useLifecycleSources;
      await _stopLifecyclePromotionWatches();
      if (!current() || _promoGeneration != stamp) return;
      if (_lifecyclePromoFallback) {
        runtime.publicStates.publish(null, {});
        _promoDocuments = [];
        _feedDocuments = null;
        await _loadLifecyclePromotions(stamp);
        return;
      }
      final candidates = legacy
          ? FirebaseFirestore.instance.collection('shouts')
          : FirebaseFirestore.instance
                .collection('feedIndexGenerations')
                .doc(context['generation'] as String)
                .collection('publicStates');
      _shoutSubscription = candidates
          .where('status', isEqualTo: 'active')
          .orderBy('createdAt', descending: true)
          .limit(_feedPageSize)
          .liveSnapshots(includeMetadataChanges: true)
          .where(
            (snapshot) =>
                !snapshot.metadata.isFromCache &&
                !snapshot.metadata.hasPendingWrites,
          )
          .listen(
            (snapshot) {
              if (!current() || _promoGeneration != stamp) return;
              if (legacy) {
                runtime.publicStates.publish(null, {});
                _promoDocuments = [];
                _applyShoutDocuments(snapshot.docs);
                return;
              }
              _feedDocuments = null;
              _promoDocuments = snapshot.docs;
              runtime.publicStates.publish(stamp, {
                for (final doc in snapshot.docs) doc.id: doc.data(),
              });
              unawaited(_updateDeltaPromotions());
            },
            onError: (Object error, StackTrace stack) {
              if (!current() || _promoGeneration != stamp) return;
              setState(() => _isLoadingShouts = false);
              debugPrint(
                'Promo subscription failed: code=${liveDataFailureCode(error)}',
              );
              if (error is FirebaseException &&
                  error.code == 'permission-denied') {
                unawaited(_startDeltaPromotions(retired: stamp));
              }
            },
          );
    } catch (error) {
      if (!current() || retired != null && _promoGeneration != retired) return;
      setState(() => _isLoadingShouts = false);
      debugPrint('Promo context failed: code=${liveDataFailureCode(error)}');
    }
  }

  Future<void> _updateDeltaPromotions() async {
    if (!_feedActive) return;
    if (_lifecyclePromoFallback && _promoGeneration != null) {
      _presentLifecyclePromotions();
      return;
    }
    final position = _currentPosition;
    if (feedDeltaRuntime?.live.isLegacy == true) return;
    if (!mounted || position == null || feedDeltaRuntime == null) return;
    final candidates = _promoDocuments
        .where(
          (doc) =>
              doc.data()['businessSpotlight'] == true &&
              doc.data()['geohash'] is String &&
              promotionCellMayIntersect(
                doc.data()['geohash'] as String,
                position.latitude,
                position.longitude,
                _feedFilters.radius,
              ) &&
              !_blockedUserIds.contains(doc.data()['authorId']),
        )
        .toList();
    final signature =
        '${position.latitude}:${position.longitude}:${_feedFilters.radius}:$_promoGeneration:${candidates.map((doc) => '${doc.id}:${doc.data()['bodyVersion']}:${doc.data()['selectionVersion']}').join(',')}';
    void counts() {
      final byId = {for (final doc in candidates) doc.id: doc.data()};
      _shouts.removeWhere((shout) => !byId.containsKey(shout.id));
      for (final shout in _shouts) {
        final data = byId[shout.id]!;
        shout
          ..likes = data['likesCount'] as int
          ..dislikes = data['dislikesCount'] as int
          ..comments = data['commentsCount'] as int
          ..saves = data['savesCount'] as int;
      }
    }

    counts();
    if (signature == _promoSignature) {
      setState(() {});
      return;
    }
    final attempt = ++_promoRequest;
    try {
      final cards = await feedDeltaRuntime!.client.presentation(
        [
          for (final doc in candidates)
            {'id': doc.id, 'geohash': doc.data()['geohash'] as String},
        ],
        {'latitude': position.latitude, 'longitude': position.longitude},
      );
      if (!mounted || attempt != _promoRequest) return;
      setState(() {
        _promoSignature = signature;
        _shouts
          ..clear()
          ..addAll(
            cards.map(
              (card) => decodeSpatialFeedItem({
                'id': card.descriptor.id,
                'distanceKm': card.descriptor.distanceKm,
                'read': card.descriptor.read,
                'data': {...card.payload.body, ...card.descriptor.stateData},
              }),
            ),
          );
        counts();
        _isLoadingShouts = false;
      });
    } catch (error) {
      if (!_feedActive || attempt != _promoRequest) return;
      setState(() => _isLoadingShouts = false);
      debugPrint(
        'Promo presentation failed: code=${liveDataFailureCode(error)}',
      );
    }
  }

  Future<void> _stopLifecyclePromotionWatches() async {
    final subscriptions = _lifecyclePromoWatches.values.toList();
    _lifecyclePromoWatches.clear();
    _lifecyclePromoRows.clear();
    _lifecyclePromoLocations.clear();
    await Future.wait(
      subscriptions.map((subscription) => subscription.cancel()),
    );
  }

  void _presentLifecyclePromotions() {
    if (!mounted) return;
    final old = {for (final shout in _shouts) shout.id: shout};
    final shouts = _lifecyclePromoRows.values
        .map(
          (row) => decodeSpatialFeedItem(
            row,
            zeroIsMeasured: _promoHasReferencePoint,
          ),
        )
        .toList();
    for (final shout in shouts) {
      final point = _lifecyclePromoLocations[shout.id],
          position = _currentPosition;
      if (point != null && position != null) {
        shout.distanceKm =
            Geolocator.distanceBetween(
              position.latitude,
              position.longitude,
              point.latitude,
              point.longitude,
            ) /
            1000;
      }
      final previous = old[shout.id];
      if (previous != null) {
        shout
          ..isLiked = previous.isLiked
          ..isDisliked = previous.isDisliked
          ..isSaved = previous.isSaved;
      }
    }
    _interactions?.update(shouts);
    setState(() {
      _shouts
        ..clear()
        ..addAll(shouts);
      _isLoadingShouts = false;
    });
  }

  Future<void> _loadLifecyclePromotions(String stamp) async {
    if (!_feedActive) return;
    final attempt = ++_promoRequest,
        uid = FirebaseAuth.instance.currentUser?.uid;
    final gateway = _lifecycleGateway('home');
    bool current() =>
        mounted &&
        _lifecyclePromoFallback &&
        _promoGeneration == stamp &&
        attempt == _promoRequest &&
        FirebaseAuth.instance.currentUser?.uid == uid;
    try {
      final position = _currentPosition;
      final batch = await gateway.load(
        point: position == null
            ? null
            : {'latitude': position.latitude, 'longitude': position.longitude},
      );
      if (!current()) return;
      final ids = batch.items.map((row) => row['id'] as String).toSet();
      // Rebind point listeners after a successful refresh so an event received
      // during the request cannot be overwritten by an older page response.
      await _stopLifecyclePromotionWatches();
      if (!current()) return;
      _promoHasReferencePoint = position != null;
      _lifecyclePromoRows
        ..clear()
        ..addEntries(
          batch.items.map((row) => MapEntry(row['id'] as String, row)),
        );
      for (final id in ids) {
        if (_lifecyclePromoWatches.containsKey(id)) continue;
        _lifecyclePromoWatches[id] = FirebaseFirestore.instance
            .doc('shouts/$id')
            .liveSnapshots(includeMetadataChanges: true)
            .where(
              (doc) =>
                  !doc.metadata.isFromCache && !doc.metadata.hasPendingWrites,
            )
            .listen(
              (doc) {
                if (!mounted ||
                    !_lifecyclePromoFallback ||
                    _promoGeneration != stamp ||
                    FirebaseAuth.instance.currentUser?.uid != uid) {
                  return;
                }
                final row = _lifecyclePromoRows[id];
                if (row == null) return;
                final data = doc.data();
                if (data?['location'] case final GeoPoint point) {
                  _lifecyclePromoLocations[id] = point;
                }
                final signal = data == null
                    ? null
                    : <String, dynamic>{
                        ...data,
                        for (final key in [
                          'createdAt',
                          'expiresAt',
                          'publicUntil',
                          'historyUntil',
                        ])
                          if (data[key] is Timestamp)
                            key:
                                (data[key] as Timestamp).millisecondsSinceEpoch,
                      };
                final next = mergeLifecycleSourceSignal(
                  row,
                  signal,
                  view: 'home',
                  viewer: uid!,
                  nowMillis: DateTime.now().millisecondsSinceEpoch,
                );
                if (next == null) {
                  _lifecyclePromoRows.remove(id);
                } else {
                  _lifecyclePromoRows[id] = next;
                }
                _presentLifecyclePromotions();
              },
              onError: (Object error) {
                if (!mounted ||
                    !_lifecyclePromoFallback ||
                    _promoGeneration != stamp ||
                    FirebaseAuth.instance.currentUser?.uid != uid) {
                  return;
                }
                if ([
                  'permission-denied',
                  'not-found',
                  'unauthenticated',
                ].contains(liveDataFailureCode(error))) {
                  _lifecyclePromoRows.remove(id);
                  _presentLifecyclePromotions();
                }
                debugPrint(
                  'Promo source subscription failed: code=${liveDataFailureCode(error)}',
                );
              },
            );
      }
      _presentLifecyclePromotions();
    } catch (error) {
      if (!current()) return;
      setState(() => _isLoadingShouts = false);
      debugPrint(
        'Promo source page failed: code=${liveDataFailureCode(error)}',
      );
    } finally {
      gateway.dispose();
    }
  }

  Future<LocationRefreshResult> _refreshLocation({
    Duration timeout = const Duration(seconds: 8),
    LocationAccuracy accuracy = LocationAccuracy.medium,
  }) async {
    final viewer = FirebaseAuth.instance.currentUser?.uid;
    final resolution = await _locationAcquisition.acquire(
      timeout: timeout,
      accuracy: accuracy,
    );
    if (!mounted || FirebaseAuth.instance.currentUser?.uid != viewer) {
      return LocationRefreshResult.unavailable;
    }
    if (resolution.position case final Position position) {
      _currentPosition = position;
    }
    return resolution.result;
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final current = ModalRoute.of(context)?.isCurrent ?? true;
    if (_movementRouteCurrent == current) return;
    final returning = _movementRouteCurrent == false && current;
    _movementRouteCurrent = current;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _syncMovement();
      if (returning && _useMovement && _tab == 0 && _newsForeground) {
        unawaited(_noticeSpatialMovement());
      }
    });
  }

  @override
  void dispose() {
    _subscriptions?.dispose();
    _locationAcquisition.dispose();
    _publishedFeed.dispose();
    _movement.dispose();
    unawaited(_movementPositions?.cancel());
    _newsRuntime?.dispose();
    interactionFeedback.removeListener(_confirmedDeletions);
    _pageActivity.dispose();
    _spatialGateway.dispose();
    _spatialSession.dispose();
    _spatialScroll.dispose();
    _expiryTimer.cancel();
    feedDeltaRuntime?.publicStates.publish(null, {});
    unawaited(_interactions?.dispose());
    super.dispose();
  }

  void _applyShoutDocuments(
    List<QueryDocumentSnapshot<Map<String, dynamic>>> documents,
  ) {
    if (!mounted) return;
    _feedDocuments = documents;
    final shouts = documents.map((doc) {
      final data = doc.data();
      final location = data['location'] as GeoPoint?;
      final distanceKm = location == null || _currentPosition == null
          ? null
          : Geolocator.distanceBetween(
                  _currentPosition!.latitude,
                  _currentPosition!.longitude,
                  location.latitude,
                  location.longitude,
                ) /
                1000;
      return Shout.fromDocument(doc, distanceKm: distanceKm);
    }).toList();
    _interactions?.update(shouts);
    if (mounted) {
      setState(() {
        _shouts
          ..clear()
          ..addAll(shouts);
        _isLoadingShouts = false;
      });
    }
  }

  Future<void> _refreshSpatialFeed([FeedFilters? requested]) async {
    _publishedFeed.clear();
    await _loadSpatialFeed(requested);
  }

  void _cancelSpatialRequests() {
    ++_spatialRequest;
    _spatialGateway.cancelPending();
    _spatialSession.cancelPending();
    _spatialLoading = false;
  }

  Future<void> _loadSpatialFeed([FeedFilters? requested]) async {
    if (!_feedActive || !FeedDistanceScope.isReady(context)) return;
    // Hidden startup resumes from the visibility listener, without showing a
    // transport failure or starting a request that cannot commit.
    if (!_newsForeground || _tab != 0) return;
    _refreshAfterPause = false;
    _movement.setActive(false);
    _newsRuntime?.setActive(false);
    // A previous page could otherwise append while we wait for read sync or
    // location, even when the new refresh never reaches the page request.
    _cancelSpatialRequests();
    final attempt = _spatialRequest;
    final unreadFirst =
        WebEnvironment.current.serverUnreadFeed &&
        (requested ?? _feedFilters).order == FeedOrder.nearest;
    if (!unreadFirst) unawaited(readSessions.synchronize());
    final viewer = FirebaseAuth.instance.currentUser?.uid;
    final nextFilters = requested ?? _feedFilters;
    setState(() {
      _spatialLoading = true;
      _spatialFailure = null;
      _spatialMessage = null;
    });
    var stage = 'read-sync';
    try {
      if (unreadFirst) {
        final uid = FirebaseAuth.instance.currentUser?.uid;
        if (uid == null) throw StateError('No active feed account');
        await readSessions.synchronizeForFeed(uid);
      }
      if (!_currentSpatialRequest(attempt, viewer)) return;
      stage = 'location';
      LocationRefreshResult? result;
      if (requested == null || _currentPosition == null) {
        result = await _refreshLocation();
      }
      if (!_currentSpatialRequest(attempt, viewer)) return;
      final position = _currentPosition;
      if (position == null) {
        setState(
          () => _spatialMessage = locationFeedFailureMessage(
            result ?? LocationRefreshResult.unavailable,
          ),
        );
        return;
      }
      if (_feedDocuments != null) _applyShoutDocuments(_feedDocuments!);
      if (_lifecyclePromoFallback && _promoGeneration != null) {
        unawaited(_loadLifecyclePromotions(_promoGeneration!));
      }
      if (feedDeltaRuntime != null) unawaited(_updateDeltaPromotions());
      final context = SpatialFeedContext(
        latitude: position.latitude,
        longitude: position.longitude,
        radiusKm: nextFilters.searchRadius,
        order: nextFilters.order.name,
        category: nextFilters.selectedCategory,
      );
      stage = 'page';
      await _spatialSession.refresh(context);
      if (!_currentSpatialRequest(attempt, viewer)) return;
      stage = 'commit';
      if (_useMovement) {
        _movement.seed(_movementFix(position));
        feedDeltaRuntime?.client.adoptMovementBaseline(
          _spatialSession.baseline!,
        );
      }
      setState(() {
        _updatePublishedDistance(context);
        _feedRefreshRevision++;
        _feedFilters = nextFilters;
        FeedDistanceScope.rememberChoice(
          this.context,
          FeedDistanceViewChoice(
            nextFilters.order.name,
            nextFilters.selectedCategory,
          ),
        );
        _spatialHeights.clear();
        _spatialMessage =
            result != null && result != LocationRefreshResult.available
            ? 'Používáme poslední známou polohu.'
            : null;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_currentSpatialRequest(attempt, viewer) &&
            _spatialScroll.hasClients) {
          _spatialScroll.jumpTo(0);
        }
      });
    } catch (error) {
      if (!_currentSpatialRequest(attempt, viewer)) return;
      setState(() {
        _spatialFailure = _feedFailureMessage(error);
      });
      debugPrint(
        'Feed request failed: code=${liveDataFailureCode(error)} stage=$stage',
      );
    } finally {
      if (_currentSpatialRequest(attempt, viewer)) {
        setState(() => _spatialLoading = false);
        _syncSpatialNews(freshBaseline: !_spatialFailed);
        _syncMovement();
      }
    }
  }

  bool _currentSpatialRequest(int attempt, String? viewer) =>
      mounted &&
      _newsForeground &&
      _tab == 0 &&
      attempt == _spatialRequest &&
      FirebaseAuth.instance.currentUser?.uid == viewer;

  Future<void> _checkSpatialNews({bool propagate = false}) async {
    if (!_useSpatialFeed ||
        !WebEnvironment.current.serverFeedNews ||
        _tab != 0 ||
        _spatialLoading ||
        !_feedActive) {
      return;
    }
    try {
      await _spatialSession.checkNews();
      _newsRuntime?.observedCountReads(
        feedDeltaRuntime?.client.lastNewsReadUnits ?? 0,
      );
    } catch (error) {
      // Preserve feed/order and the last confirmed number. Unverified counts
      // have a separate visual state; no body refresh or B2 sync is triggered.
      debugPrint('Feed news failed: code=${liveDataFailureCode(error)}');
      // The expired check may belong to a page replaced during refresh.
      if (mounted && error is FeedSessionExpired) _syncSpatialNews();
      if (propagate) rethrow;
    }
    if (mounted) setState(() {});
  }

  void _syncSpatialNews({bool freshBaseline = false}) {
    if (!_feedActive || _refreshAfterPause) return;
    _newsBinding?.update(
      baseline: _spatialSession.baseline,
      active: _tab == 0 && _newsForeground,
      loading: _spatialLoading || _movementBusy || _spatialSession.isRefreshing,
      expired: _spatialSession.needsRefresh,
      freshBaseline: freshBaseline,
    );
  }

  Future<void> _spatialMore({bool prefetchOnly = false}) async {
    if (!_useSpatialFeed ||
        !_feedActive ||
        _refreshAfterPause ||
        !_newsForeground ||
        _movementBusy ||
        _tab != 0 ||
        _spatialFailed ||
        _spatialLoading ||
        _spatialSession.isLoadingMore) {
      return;
    }
    final attempt = _spatialRequest;
    try {
      if (prefetchOnly) {
        await _spatialSession.prefetch();
      } else {
        await _spatialSession.loadMore();
      }
    } catch (error) {
      if (!mounted || attempt != _spatialRequest) return;
      setState(() {
        _spatialFailure = _feedFailureMessage(error);
      });
    }
  }

  void _selectTab(int index) {
    if (_useSpatialFeed) {
      _spatialSession.setActive(_feedActive && index == 0 && _newsForeground);
      if (index != 0) {
        _cancelSpatialRequests();
      }
    }
    setState(() => _tab = index);
    FeedDistanceScope.rememberTab(context, index);
    _syncSpatialNews();
    _syncMovement();
    if (index == 0 && _publishedFeed.needsRefresh) {
      unawaited(_publishedFeed.resume());
    } else if (_useSpatialFeed &&
        index == 0 &&
        (_refreshAfterPause || _spatialSession.context == null)) {
      unawaited(_refreshSpatialFeed());
    } else if (_useSpatialFeed && index == 0) {
      _newsRuntime?.pulse(immediate: true);
    }
  }

  void _pageVisibilityChanged() {
    if (!_useSpatialFeed) return;
    _newsForeground = _pageActivity.value;
    if (!_feedActive) return;
    final active = _newsForeground && _tab == 0;
    _syncMovement();
    _spatialSession.setActive(active);
    if (!active) {
      setState(_cancelSpatialRequests);
      _syncSpatialNews();
    } else if (_publishedFeed.needsRefresh) {
      unawaited(_publishedFeed.resume());
    } else if (_refreshAfterPause || _spatialSession.context == null) {
      unawaited(_refreshSpatialFeed());
    } else {
      _syncSpatialNews();
      unawaited(_noticeSpatialMovement());
      _newsRuntime?.pulse(immediate: true);
    }
  }

  FeedLocationFix _movementFix(Position position) => FeedLocationFix(
    position.latitude,
    position.longitude,
    position.accuracy,
    position.timestamp.millisecondsSinceEpoch,
  );

  void _syncMovement() {
    final active =
        _useMovement &&
        _feedActive &&
        !_refreshAfterPause &&
        _movementRouteCurrent != false &&
        _tab == 0 &&
        _newsForeground &&
        !_spatialLoading &&
        _spatialSession.context != null &&
        !_spatialSession.needsRefresh;
    _movement.setActive(active);
    if (!active) {
      ++_positionEpoch;
      final old = _movementPositions;
      _movementPositions = null;
      unawaited(old?.cancel());
      return;
    }
    if (_movementPositions != null) return;
    final epoch = ++_positionEpoch;
    _movementPositions =
        Geolocator.getPositionStream(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.medium,
          ),
        ).listen(
          (position) {
            if (!mounted ||
                epoch != _positionEpoch ||
                _tab != 0 ||
                !_newsForeground ||
                ModalRoute.of(context)?.isCurrent != true) {
              return;
            }
            _currentPosition = position;
            _movement.accept(_movementFix(position));
          },
          onError: (Object error) {
            if (!mounted || epoch != _positionEpoch) return;
            const message =
                'Poloha není dostupná. Používáme poslední potvrzené okolí.';
            if (_spatialMessage != message) {
              setState(() => _spatialMessage = message);
            }
          },
        );
  }

  Future<bool> _moveSpatialFeed(FeedLocationFix fix) async {
    final previous = _spatialSession.context,
        baseline = _spatialSession.baseline;
    final client = feedDeltaRuntime?.client;
    if (!_useMovement ||
        !mounted ||
        !_newsForeground ||
        _tab != 0 ||
        _spatialLoading ||
        _spatialSession.isLoadingMore ||
        ModalRoute.of(context)?.isCurrent != true ||
        _spatialSession.isRefreshing ||
        _spatialSession.needsRefresh ||
        previous == null ||
        baseline == null ||
        client == null) {
      return false;
    }
    final proof = client.movementProofFor(baseline);
    if (proof == null) return false; // Compatible older server; keep its cards.
    final viewer = FirebaseAuth.instance.currentUser?.uid,
        attempt = ++_spatialRequest;
    final next = SpatialFeedContext(
      latitude: fix.latitude,
      longitude: fix.longitude,
      radiusKm: previous.radiusKm,
      order: previous.order,
      category: previous.category,
    );
    final oldIds = _spatialSession.items.map((item) => item.id).toSet();
    final distances = <String, double>{};
    final selected = <String>{};
    bool current() =>
        mounted &&
        attempt == _spatialRequest &&
        FirebaseAuth.instance.currentUser?.uid == viewer &&
        _newsForeground &&
        _tab == 0;
    _movementBusy = true;
    _syncSpatialNews();
    try {
      await _spatialSession.recenter(
        next,
        loadMoved: (context) async {
          final batch = await _spatialGateway.recenter(
            context,
            proof,
            previous: previous,
          );
          if (!current()) throw StateError('Stale movement');
          final fresh = batch.items.map((item) => item.id).toSet();
          selected.addAll(fresh);
          distances.addAll(
            await client.relocateLoaded(
              previousBaseline: baseline,
              baseline: batch.baseline,
              ids: oldIds.difference(fresh),
            ),
          );
          if (!current()) throw StateError('Stale movement');
          return batch;
        },
        retain: (item, _) =>
            item.isActive &&
            (distances.containsKey(item.id) || selected.contains(item.id)),
        isRead: (item) => item.feedRead == true,
        relocate: (item, _) => item..distanceKm = distances[item.id]!,
      );
      if (!current() || _spatialSession.context != next) return false;
      client.adoptMovementBaseline(_spatialSession.baseline!);
      setState(() {
        _updatePublishedDistance(next);
        _movementRevision++;
        _spatialMessage = null;
      });
      unawaited(_updateDeltaPromotions());
      return true;
    } catch (error) {
      if (current()) {
        const message =
            'Okolí se nepodařilo aktualizovat. Používáme poslední potvrzené okolí.';
        if (_spatialMessage != message) {
          setState(() => _spatialMessage = message);
        }
        debugPrint('Feed movement failed: code=${liveDataFailureCode(error)}');
      }
      return false;
    } finally {
      _movementBusy = false;
      if (mounted) _syncSpatialNews();
    }
  }

  Future<void> _noticeSpatialMovement() async {
    final attempt = _spatialRequest;
    final result = await _refreshLocation();
    if (!mounted ||
        attempt != _spatialRequest ||
        result != LocationRefreshResult.available) {
      return;
    }
    final previous = _spatialSession.context, position = _currentPosition;
    if (_useMovement) {
      if (position != null) _movement.accept(_movementFix(position));
      return;
    }
    if (previous != null &&
        position != null &&
        (previous.latitude != position.latitude ||
            previous.longitude != position.longitude)) {
      setState(
        () => _spatialMessage = 'Poloha se změnila. Pro nové okolí obnov feed.',
      );
    }
  }

  SpatialFeedPresentation _spatialPresentation() => SpatialFeedPresentation(
    ensureCoverage: (id) {
      if (id != null &&
          !_movementBusy &&
          _spatialSession.needsCoverageFor(id)) {
        unawaited(_spatialMore());
      }
    },
    movementEnabled: _useMovement,
    movementRevision: _movementRevision,
    refreshRevision: _feedRefreshRevision,
    scrollController: _spatialScroll,
    refresh: () => unawaited(_refreshSpatialFeed()),
    changeFilters: (filters) => unawaited(_refreshSpatialFeed(filters)),
    prefetch: () => unawaited(_spatialMore(prefetchOnly: true)),
    loadMore: () => unawaited(_spatialMore()),
    hasMore: _spatialSession.hasMore && !_spatialFailed,
    loadingMore: _spatialSession.isLoadingMore,
    refreshing: _spatialLoading,
    refreshFailed: _spatialFailed,
    message: _spatialSession.needsRefresh
        ? 'Pro další stránku obnov feed.'
        : _spatialFailure ?? _spatialMessage,
    card: (shout) => _SpatialShoutCard(
      key: ValueKey(shout.id),
      shout: shout,
      blocked: _blockedUserIds.contains(shout.authorId),
      onUnavailable: () => _publishedFeed.remove(shout.id),
      onSave: () => _toggleSaved(shout),
      onReaction: (like) => _toggleReaction(shout, like: like),
      heightOf: () => _spatialHeights[shout.id],
      recordHeight: (height) => _spatialHeights[shout.id] = height,
    ),
  );

  Future<void> _addShout(Shout shout) async {
    final user = FirebaseAuth.instance.currentUser!;
    final firestore = FirebaseFirestore.instance;
    final roleSnapshot = await firestore
        .collection('accountRoles')
        .doc(user.uid)
        .get();
    final role = AccountRole.fromData(roleSnapshot.data());
    final isBusiness = role == AccountRole.business;
    final useServer = kIsWeb && WebEnvironment.current.serverShoutCreation;
    if (useServer && _pendingServerShout?['idempotencyKey'] == shout.id) {
      await _publishServerShout(_pendingServerShout!);
      return;
    }
    Position? position;
    if (!isBusiness) {
      // Personal Shouts always use a fresh device position.
      final locationResult = await _refreshLocation(
        timeout: const Duration(seconds: 15),
        accuracy: LocationAccuracy.high,
      );
      position = _currentPosition;
      if (locationResult != LocationRefreshResult.available ||
          position == null) {
        throw StateError('location-${locationResult.name}');
      }
    } else if (shout.businessLocationId == null) {
      throw StateError('business-location-required');
    }
    if (useServer) {
      final payload = <String, dynamic>{
        'idempotencyKey': shout.id,
        'expectedUserId': user.uid,
        if (useBusinessPremium)
          'publicationPolicyVersion': useBusinessBranchPremium ? 3 : 2,
        'title': shout.title,
        'text': shout.text,
        'categories': shout.categories,
        'durationMinutes': shout.expiresAt
            .difference(shout.createdAt)
            .inMinutes,
        if (isBusiness) ...{
          'businessLocationId': shout.businessLocationId,
          'businessHighlighted': shout.businessHighlighted,
          'businessSpotlight': shout.businessSpotlight,
          'businessExtendedDuration': shout.businessExtendedDuration,
        } else
          'location': {
            'latitude': position!.latitude,
            'longitude': position.longitude,
          },
      };
      _pendingServerShout = payload;
      _pendingServerShoutAttempt = TimedOperationAttempt();
      await _publishServerShout(payload);
      return;
    }
    final shoutReference = firestore.collection('shouts').doc(shout.id);
    final profileReference = firestore.collection('users').doc(user.uid);
    final rateReference = _rateLimitReference('shout');
    final duration = shout.expiresAt.difference(shout.createdAt);
    await firestore.runTransaction((transaction) async {
      final profile = await transaction.get(profileReference);
      final rateSnapshot = await transaction.get(rateReference);
      final rateData = rateSnapshot.data();
      final lastShoutAt = rateData?['lastAt'] as Timestamp?;
      final windowStartedAt = rateData?['windowStartedAt'] as Timestamp?;
      final rateCount = rateData?['count'] as int? ?? 0;
      final now = DateTime.now().toUtc();
      final shoutCooldown = isBusiness
          ? _businessShoutCooldown
          : _shoutCooldown;
      final shoutDailyMaximum = isBusiness
          ? _businessShoutDailyMaximum
          : _shoutDailyMaximum;
      if (lastShoutAt != null &&
          now.isBefore(lastShoutAt.toDate().toUtc().add(shoutCooldown))) {
        throw StateError('rate-shout-cooldown');
      }
      if (windowStartedAt != null &&
          now.isBefore(
            windowStartedAt.toDate().toUtc().add(_shoutRateWindow),
          ) &&
          rateCount >= shoutDailyMaximum) {
        throw StateError('rate-shout-daily-limit');
      }
      var nickname = profile.data()!['nickname'] as String;
      GeoPoint publicationLocation;
      String publicationGeohash;
      final data = <String, dynamic>{};
      if (isBusiness) {
        final businessReference = firestore
            .collection('businessProfiles')
            .doc(user.uid);
        final locationReference = businessReference
            .collection('locations')
            .doc(shout.businessLocationId);
        final business = await transaction.get(businessReference);
        final location = await transaction.get(locationReference);
        final businessData = business.data();
        final locationData = location.data();
        if (businessData == null ||
            locationData == null ||
            locationData['active'] != true ||
            locationData['deleted'] == true ||
            locationData['geocodingStatus'] != 'verified' ||
            locationData['location'] is! GeoPoint ||
            locationData['geohash'] is! String) {
          throw StateError('business-location-unavailable');
        }
        nickname = locationData['displayName'] as String;
        publicationLocation = locationData['location'] as GeoPoint;
        publicationGeohash = locationData['geohash'] as String;
        data['businessLocationId'] = shout.businessLocationId;
        data['businessAuthorFormat'] = 'branch';
        if (shout.businessHighlighted) data['businessHighlighted'] = true;
        if (shout.businessSpotlight) data['businessSpotlight'] = true;
        if (shout.businessExtendedDuration) {
          data['businessExtendedDuration'] = true;
        }
      } else {
        publicationLocation = GeoPoint(
          publicLocationCoordinate(position!.latitude),
          publicLocationCoordinate(position.longitude),
        );
        publicationGeohash = encodeGeohash(
          publicationLocation.latitude,
          publicationLocation.longitude,
        );
      }
      transaction
        ..set(shoutReference, {
          ...data,
          'authorId': user.uid,
          'authorNickname': nickname,
          'avatarId': profile.data()!['avatarId'],
          'avatarBackgroundStart': profile.data()!['avatarBackgroundStart'],
          'avatarBackgroundEnd': profile.data()!['avatarBackgroundEnd'],
          'avatarGradientDirection': profile.data()!['avatarGradientDirection'],
          'title': shout.title,
          'text': shout.text,
          'categories': shout.categories,
          'location': publicationLocation,
          'geohash': publicationGeohash,
          'createdAt': FieldValue.serverTimestamp(),
          'expiresAt': Timestamp.fromDate(DateTime.now().add(duration)),
          'status': 'active',
          'likesCount': 0,
          'dislikesCount': 0,
          'commentsCount': 0,
          'savesCount': 0,
        })
        ..set(
          rateReference,
          _nextRateLimitData(
            snapshot: rateSnapshot,
            eventId: shout.id,
            window: _shoutRateWindow,
          ),
        );
    });
    _showPublishedShout(user.uid, shout.id);
  }

  Future<void> _deleteShout(Shout shout) async {
    try {
      await _deleteShoutContent(shout.id, ownAuthor: shout.authorId);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(_serverWriteFailureText(context, error))),
        );
      }
    }
  }

  void _publishedFeedChanged() {
    if (mounted) setState(() {});
  }

  void _showPublishedShout(String uid, String id) {
    if (!mounted || FirebaseAuth.instance.currentUser?.uid != uid) return;
    unawaited(_publishedFeed.confirmed(uid, id));
  }

  void _confirmedDeletions() {
    if (!mounted ||
        interactionFeedback.viewer != FirebaseAuth.instance.currentUser?.uid) {
      return;
    }
    for (final id in interactionFeedback.deleted) {
      _spatialSession.removeConfirmed(id);
      _publishedFeed.remove(id);
    }
  }

  Future<void> _publishServerShout(Map<String, dynamic> payload) async {
    final attempt = _pendingServerShoutAttempt!;
    try {
      await _serverContentOperations.call(
        attempt: attempt,
        userId: payload['expectedUserId'] as String,
        operation: 'createShout',
        payload: payload,
      );
      _pendingServerShout = null;
      _pendingServerShoutAttempt = null;
      // The write is complete. A failed view update must never enter the
      // publication form's retry/error path or mint another operation.
      try {
        final uid = payload['expectedUserId'] as String;
        _showPublishedShout(
          uid,
          publishedShoutId(uid, attempt.exportBinding()),
        );
      } catch (error) {
        debugPrint(
          'Publication view failed: code=${liveDataFailureCode(error)} stage=binding',
        );
      }
    } on FirebaseFunctionsException catch (error) {
      final rateFailure = publicationRateFailureCode(error);
      if (rateFailure != null) throw StateError(rateFailure);
      if (error.code == 'failed-precondition' &&
          error.message == 'business-location-unavailable') {
        throw StateError('business-location-unavailable');
      }
      rethrow;
    }
  }

  Future<void> _toggleSaved(Shout shout) async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    if (kIsWeb && WebEnvironment.current.serverShoutSaves) {
      try {
        if (_useInteractionFeedback) {
          await interactionFeedback.run(
            viewer: uid,
            id: shout.id,
            kind: InteractionKind.save,
            base: _interactionState(shout),
            send: () => _saveGateway.toggle(userId: uid, shoutId: shout.id),
            definitive: isDefinitiveReactionFailure,
            reconcile: () =>
                _reconcileInteraction(uid, shout.id, InteractionKind.save),
          );
        } else {
          await _saveGateway.toggle(userId: uid, shoutId: shout.id);
        }
      } on SaveAccountChanged {
        return;
      } on FirebaseException catch (error) {
        if (mounted && FirebaseAuth.instance.currentUser?.uid == uid) {
          _showWriteFailure(error);
        }
      }
      return;
    }
    final firestore = FirebaseFirestore.instance;
    final shoutRef = firestore.collection('shouts').doc(shout.id);
    final actualSaveRef = shoutRef.collection('saves').doc(uid);
    final rateRef = _rateLimitReference('interaction');
    final eventId = _saveEventId(shout.id);
    late ({bool saved, int count}) result;
    try {
      result = await firestore.runTransaction((transaction) async {
        final rateSnapshot = await transaction.get(rateRef);
        final shoutSnapshot = await transaction.get(shoutRef);
        final saveSnapshot = await transaction.get(actualSaveRef);
        final currentSaves = shoutSnapshot.data()?['savesCount'] as int? ?? 0;
        if (saveSnapshot.exists) {
          transaction
            ..delete(actualSaveRef)
            ..update(shoutRef, {
              'savesCount': currentSaves > 0 ? currentSaves - 1 : 0,
            });
        } else {
          transaction
            ..set(actualSaveRef, {
              'createdAt': FieldValue.serverTimestamp(),
              'userId': uid,
            })
            ..update(shoutRef, {'savesCount': currentSaves + 1});
        }
        transaction.set(
          rateRef,
          _nextRateLimitData(
            snapshot: rateSnapshot,
            eventId: eventId,
            window: _interactionRateWindow,
          ),
        );
        return (
          saved: !saveSnapshot.exists,
          count: saveSnapshot.exists
              ? (currentSaves > 0 ? currentSaves - 1 : 0)
              : currentSaves + 1,
        );
      });
    } on FirebaseException {
      _showWriteFailure();
      return;
    }
    if (!mounted) return;
    setState(() {
      for (final target in {
        shout,
        ..._shouts.where((item) => item.id == shout.id),
      }) {
        target
          ..isSaved = result.saved
          ..saves = result.count;
      }
    });
  }

  Future<void> _toggleReaction(Shout shout, {required bool like}) async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    if (kIsWeb && WebEnvironment.current.serverShoutReactions) {
      try {
        Future<void> send() =>
            _reactionGateway.toggle(userId: uid, shoutId: shout.id, like: like);
        if (_useInteractionFeedback) {
          await interactionFeedback.run(
            viewer: uid,
            id: shout.id,
            kind: InteractionKind.reaction,
            like: like,
            base: _interactionState(shout),
            send: send,
            definitive: isDefinitiveReactionFailure,
            reconcile: () =>
                _reconcileInteraction(uid, shout.id, InteractionKind.reaction),
          );
        } else {
          await send();
        }
      } on ReactionAccountChanged {
        return;
      } on FirebaseException catch (error) {
        if (mounted && FirebaseAuth.instance.currentUser?.uid == uid) {
          _showWriteFailure(error);
        }
      }
      return;
    }
    final firestore = FirebaseFirestore.instance;
    final shoutRef = firestore.collection('shouts').doc(shout.id);
    final reactionRef = shoutRef.collection('reactions').doc(uid);
    final actorProfileRef = firestore.collection('publicProfiles').doc(uid);
    final notificationSettingsRef = firestore
        .collection('users')
        .doc(shout.authorId)
        .collection('settings')
        .doc('notifications');
    final nextType = like ? 'like' : 'dislike';
    final notificationRef = firestore
        .collection('users')
        .doc(shout.authorId)
        .collection('notifications')
        .doc('reaction_${nextType}_${shout.id}');
    final rateRef = _rateLimitReference('interaction');
    final eventId = _shoutReactionEventId(shout.id);
    late ({String? type, int likes, int dislikes}) result;
    try {
      result = await firestore.runTransaction((transaction) async {
        final rateSnapshot = await transaction.get(rateRef);
        final shoutSnapshot = await transaction.get(shoutRef);
        final reactionSnapshot = await transaction.get(reactionRef);
        final shouldNotify =
            shout.authorId != uid &&
            reactionSnapshot.data()?['type'] != nextType;
        final notificationSettingsSnapshot = !shouldNotify
            ? null
            : await transaction.get(notificationSettingsRef);
        final notificationsEnabled =
            shouldNotify &&
            (notificationSettingsSnapshot?.data()?['reactions'] as bool? ??
                true);
        final actorProfileSnapshot = !notificationsEnabled
            ? null
            : await transaction.get(actorProfileRef);
        final storedType = reactionSnapshot.data()?['type'] as String?;
        var likes = shoutSnapshot.data()?['likesCount'] as int? ?? 0;
        var dislikes = shoutSnapshot.data()?['dislikesCount'] as int? ?? 0;
        if (storedType == nextType) {
          if (storedType == 'like' && likes > 0) likes--;
          if (storedType == 'dislike' && dislikes > 0) dislikes--;
          transaction.delete(reactionRef);
        } else {
          if (storedType == 'like' && likes > 0) likes--;
          if (storedType == 'dislike' && dislikes > 0) dislikes--;
          if (nextType == 'like') likes++;
          if (nextType == 'dislike') dislikes++;
          transaction.set(reactionRef, {
            'type': nextType,
            'updatedAt': FieldValue.serverTimestamp(),
            'userId': uid,
          });
          if (shout.authorId != uid &&
              actorProfileSnapshot?.exists == true &&
              (notificationSettingsSnapshot?.data()?['reactions'] as bool? ??
                  true)) {
            transaction.set(notificationRef, {
              'kind': 'reaction',
              'actorId': uid,
              'actorNickname': actorProfileSnapshot!.data()!['nickname'],
              'targetShoutId': shout.id,
              'targetTitle': FieldValue.delete(),
              'reactionType': nextType,
              'eventCount': FieldValue.increment(1),
              'createdAt': FieldValue.serverTimestamp(),
              'readAt': null,
            }, SetOptions(merge: true));
          }
        }
        transaction
          ..update(shoutRef, {'likesCount': likes, 'dislikesCount': dislikes})
          ..set(
            rateRef,
            _nextRateLimitData(
              snapshot: rateSnapshot,
              eventId: eventId,
              window: _interactionRateWindow,
            ),
          );
        return (
          type: storedType == nextType ? null : nextType,
          likes: likes,
          dislikes: dislikes,
        );
      });
    } on FirebaseException {
      _showWriteFailure();
      return;
    }
    if (!mounted) return;
    setState(() {
      for (final target in {
        shout,
        ..._shouts.where((item) => item.id == shout.id),
      }) {
        target
          ..isLiked = result.type == 'like'
          ..isDisliked = result.type == 'dislike'
          ..likes = result.likes
          ..dislikes = result.dislikes;
      }
    });
  }

  void _showWriteFailure([Object? error]) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(_serverWriteFailureText(context, error))),
    );
  }

  void _openNotifications() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => NotificationsPage(
          onSave: _toggleSaved,
          onReaction: _toggleReaction,
        ),
      ),
    );
  }

  void _updatePublishedDistance(SpatialFeedContext centre) {
    final published = _publishedFeed.item;
    if (published == null) return;
    final point = _publishedLocations[published];
    if (point == null) return;
    published.distanceKm = publishedDistanceKm(point, centre: centre)!;
  }

  @override
  Widget build(BuildContext context) {
    final published = _publishedFeed.item;
    final activeShouts = _shouts
        .where(
          (shout) =>
              shout.isActive && !_blockedUserIds.contains(shout.authorId),
        )
        .toList();
    final initialFeedLoading = _useSpatialFeed
        ? _spatialLoading && _spatialSession.context == null
        : _isLoadingShouts;

    return Scaffold(
      extendBodyBehindAppBar: _tab == 0,
      body: _BrandedTabBackground(
        child: switch (_tab) {
          0 => FeedRefreshOverlay(
            newsCount: _spatialSession.newsCount,
            newsCurrent: _spatialSession.newsIsCurrent,
            onRefresh: _useSpatialFeed
                ? () => unawaited(_refreshSpatialFeed())
                : null,
            refreshing: _spatialLoading,
            initialLoading: initialFeedLoading,
            onNotifications: _useSpatialFeed ? _openNotifications : null,
            child: FeedPage(
              publishedShout: published,
              onPublishedUnavailable: _publishedFeed.remove,
              shouts: _useSpatialFeed ? _spatialSession.items : activeShouts,
              promotionShouts: _useSpatialFeed ? activeShouts : null,
              spatial: _useSpatialFeed ? _spatialPresentation() : null,
              isLoading: initialFeedLoading,
              onSave: _toggleSaved,
              onReaction: _toggleReaction,
              onNotifications: _openNotifications,
              showNotifications: !_useSpatialFeed,
              filters: _feedFilters,
              followedUserIds: _followedUserIds,
            ),
          ),
          1 => FollowedPage(
            pagedSavedShouts: _useSpatialFeed,
            savedPosition: _currentPosition,
            blockedUserIds: _blockedUserIds,
            shouts: activeShouts.where((shout) => shout.isSaved).toList(),
            onSave: _toggleSaved,
            onReaction: _toggleReaction,
            followedUserIds: _followedUserIds,
          ),
          2 => MyShoutsPage(
            serverPages: _useSpatialFeed || _useLifecycleSources,
            position: _currentPosition,
            shouts: _shouts
                .where(
                  (shout) =>
                      shout.authorId == FirebaseAuth.instance.currentUser?.uid,
                )
                .toList(),
            onSave: _toggleSaved,
            onReaction: _toggleReaction,
            onDelete: _useSpatialFeed
                ? (shout) =>
                      _deleteShoutContent(shout.id, ownAuthor: shout.authorId)
                : _deleteShout,
          ),
          _ => const ProfilePage(),
        },
      ),
      floatingActionButton: _tab == 0
          ? ReadOccluder(
              child: FloatingActionButton.extended(
                heroTag: 'create-shout',
                onPressed: () async {
                  if (showBusinessPublishingRestriction(context)) return;
                  completeInteractiveTutorialAction(3);
                  final viewer = FirebaseAuth.instance.currentUser?.uid;
                  final shout = await showDialog<Shout>(
                    context: context,
                    builder: (_) => Dialog(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 520),
                        child: CreateShoutSheet(onPublish: _addShout),
                      ),
                    ),
                  );
                  if (shout != null &&
                      viewer != null &&
                      FirebaseAuth.instance.currentUser?.uid == viewer) {
                    try {
                      await _addShout(shout);
                    } on StateError catch (error) {
                      await _recordClientError(
                        expectedUserId: viewer,
                        action: 'publish_shout',
                        error: error,
                      );
                      if (context.mounted &&
                          error.message.toString().startsWith('location-')) {
                        final offerSettings =
                            error.message == 'location-permissionDeniedForever';
                        final message = switch (error.message) {
                          'location-servicesDisabled' =>
                            'Zapni polohové služby a zkus Shout publikovat znovu.',
                          'location-permissionDeniedForever' =>
                            'Povol aplikaci přístup k poloze v nastavení zařízení.',
                          'location-permissionDenied' =>
                            'Pro publikování Shoutu povol přístup k poloze.',
                          'location-timedOut' =>
                            'Polohu se nepodařilo zjistit včas. Přejdi na otevřené místo a zkus to znovu.',
                          _ =>
                            'Polohu se nepodařilo zjistit. Zkontroluj připojení a polohové služby.',
                        };
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(tr(context, message)),
                            showCloseIcon: offerSettings,
                            action: offerSettings
                                ? SnackBarAction(
                                    label: tr(context, 'Otevřít nastavení'),
                                    onPressed: Geolocator.openAppSettings,
                                  )
                                : null,
                          ),
                        );
                      } else if (context.mounted &&
                          error.message == 'business-location-unavailable') {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              tr(
                                context,
                                'Vybraná pobočka není dostupná. Zkontrolujte její adresu a aktivní stav.',
                              ),
                            ),
                          ),
                        );
                      } else if (context.mounted &&
                          publicationRateFailureCode(error) != null) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              publicationRateLimitText(
                                error,
                                Localizations.localeOf(context).languageCode,
                              )!,
                            ),
                          ),
                        );
                      }
                    } on FirebaseException catch (error) {
                      await _recordClientError(
                        expectedUserId: viewer,
                        action: 'publish_shout',
                        error: error,
                      );
                      if (context.mounted) {
                        final restriction = contentCreationRestrictionText(
                          error,
                          Localizations.localeOf(context).languageCode,
                        );
                        final message = switch (error.code) {
                          'permission-denied' =>
                            'Shout se nepodařilo publikovat kvůli oprávnění účtu. Zkontroluj ověření e-mailu a stav účtu.',
                          'unavailable' || 'deadline-exceeded' =>
                            'Služba je dočasně nedostupná. Zkontroluj připojení a zkus to znovu.',
                          _ => 'Akci se nepodařilo dokončit. Zkus to znovu.',
                        };
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              restriction ??
                                  _serverWriteFailureText(
                                    context,
                                    error,
                                    fallback: message,
                                  ),
                            ),
                          ),
                        );
                      }
                    }
                  }
                },
                icon: const Icon(Icons.campaign_outlined),
                label: Text(tr(context, 'Přidat shout')),
              ),
            )
          : null,
      bottomNavigationBar: Stack(
        clipBehavior: Clip.none,
        children: [
          const Positioned(
            left: 0,
            right: 0,
            top: -10,
            child: IgnorePointer(
              child: SizedBox(
                height: 10,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.transparent,
                        Color(0x18074B57),
                        Color(0x38074B57),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          Material(
            color: Theme.of(context).colorScheme.surface,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const DecoratedBox(
                  decoration: BoxDecoration(color: _shoutAccent),
                  child: SizedBox(height: 1),
                ),
                NavigationBar(
                  height: 64,
                  selectedIndex: _tab,
                  onDestinationSelected: (index) {
                    _selectTab(index);
                    if (index == 3) completeInteractiveTutorialAction(4);
                  },
                  destinations: [
                    NavigationDestination(
                      icon: Transform.rotate(
                        angle: -.14,
                        child: const Icon(Icons.campaign_outlined),
                      ),
                      selectedIcon: Transform.rotate(
                        angle: -.14,
                        child: const Icon(Icons.campaign_rounded),
                      ),
                      label: tr(context, 'Shouty'),
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.bookmark_outline),
                      selectedIcon: Icon(Icons.bookmark),
                      label: tr(context, 'Sledované'),
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.campaign_outlined),
                      selectedIcon: Icon(Icons.campaign),
                      label: tr(context, 'Mé shouty'),
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.person_outline),
                      selectedIcon: Icon(Icons.person),
                      label: tr(context, 'Profil'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _BrandedTabBackground extends StatelessWidget {
  const _BrandedTabBackground({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      ColoredBox(color: Theme.of(context).scaffoldBackgroundColor),
      IgnorePointer(
        child: ExcludeSemantics(
          child: Align(
            alignment: const Alignment(2.2, .35),
            child: FractionallySizedBox(
              widthFactor: .75,
              child: Opacity(
                opacity: .03,
                child: ColorFiltered(
                  colorFilter: const ColorFilter.mode(
                    _shoutPrimary,
                    BlendMode.srcIn,
                  ),
                  child: Image.asset(
                    'assets/branding/feed_mark.png',
                    fit: BoxFit.contain,
                    filterQuality: FilterQuality.high,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
      child,
    ],
  );
}
