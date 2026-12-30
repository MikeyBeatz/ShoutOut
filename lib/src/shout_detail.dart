part of '../main.dart';

class ShoutDetailPage extends StatefulWidget {
  const ShoutDetailPage({
    super.key,
    required this.shout,
    required this.onSave,
    required this.onReaction,
    this.focusCommentId,
    this.focusCommentCreatedAt,
  });

  final Shout shout;
  final VoidCallback onSave;
  final Future<void> Function(bool like) onReaction;
  final String? focusCommentId;
  final Timestamp? focusCommentCreatedAt;

  @override
  State<ShoutDetailPage> createState() => _ShoutDetailPageState();
}

class _ShoutDetailPageState extends State<ShoutDetailPage> {
  late final _reportGateway = ReportGateway(
    currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
    send: (request) async {
      await _serverContentOperations.call(
        attempt: request.timedAttempt,
        userId: request.userId,
        operation: 'createContentReport',
        payload: request.toPayload(),
      );
    },
  );
  final _commentController = TextEditingController();
  final _commentFocusNode = FocusNode();
  final _commentsScrollController = ScrollController();
  final Map<String, GlobalKey<_CommentTileState>> _commentKeys = {};
  List<String> _commentIds = const [];
  String? _replyToCommentId;
  String? _replyToNickname;
  String? _privateRecipientId;
  String? _privateRecipientNickname;
  String? _privateTargetType;
  String? _parentPrivateReplyId;
  bool _initialFocusScheduled = false;
  bool _sendingComment = false;
  PublicationAttempt _commentAttempt = PublicationAttempt();
  Stream<LiveShoutState>? _liveShout;
  late final _comments = _commentsQuery().liveSnapshots();
  late final _role = _watchAccountRole(FirebaseAuth.instance.currentUser!.uid);
  final _privateListKey = GlobalKey();
  bool _contentPurged = false;
  bool _interactionReady = feedDeltaRuntime == null;

  @override
  void initState() {
    super.initState();
    if (kIsWeb &&
        (WebEnvironment.current.serverShoutReactions ||
            WebEnvironment.current.serverShoutSaves ||
            WebEnvironment.current.serverCommentCreation ||
            WebEnvironment.current.serverCommentReactions ||
            WebEnvironment.current.serverCommentDeletion)) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        final ref = FirebaseFirestore.instance
            .collection('shouts')
            .doc(widget.shout.id);
        _liveShout =
            ((widget.shout.readOnlyHistory
                        ? null
                        : feedDeltaRuntime?.live.watch(widget.shout.id)) ??
                    watchLiveShoutState(
                      ref
                          .liveSnapshots(includeMetadataChanges: true)
                          .where(
                            (shout) =>
                                shout.exists || !shout.metadata.isFromCache,
                          )
                          .map((shout) {
                            final data = shout.data();
                            if (!widget.shout.readOnlyHistory) return data;
                            if (data == null ||
                                data['contentPurged'] == true ||
                                data['authorId'] != uid ||
                                data['historyUntil'] is! Timestamp ||
                                !(data['historyUntil'] as Timestamp)
                                    .toDate()
                                    .isAfter(DateTime.now())) {
                              return null;
                            }
                            return {...data, 'status': 'expired'};
                          }),
                      ref
                          .collection('reactions')
                          .doc(uid)
                          .liveSnapshots()
                          .map((reaction) => reaction.data()),
                      ownSave: WebEnvironment.current.serverShoutSaves
                          ? ref
                                .collection('saves')
                                .doc(uid)
                                .liveSnapshots()
                                .map((save) => save.exists)
                          : null,
                      synchronized: _useInteractionFeedback
                          ? _interactionSnapshotBarrier
                          : null,
                    ))
                .map((value) {
                  if (_useInteractionFeedback) {
                    interactionFeedback.observe(uid, widget.shout.id, value);
                  }
                  return value;
                });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_useLifecycleSources) {
      return ShoutContentGate(
        shout: widget.shout,
        access: feedAccess,
        builder: _page,
        unavailable: _unavailable,
      );
    }
    return widget.shout.readOnlyHistory
        ? ShoutInteractionGate(
            expiresAt:
                widget.shout.historyUntil ??
                DateTime.fromMillisecondsSinceEpoch(0),
            enabled: true,
            builder: (context, retained) => retained
                ? _page(context, false)
                : Scaffold(
                    appBar: AppBar(title: Text(tr(context, 'Shout'))),
                    body: _purgedCard(),
                  ),
          )
        : ShoutInteractionGate(
            expiresAt: widget.shout.expiresAt,
            enabled: widget.shout.status == ShoutStatus.active,
            builder: (context, open) => _page(context, open && !_contentPurged),
          );
  }

  bool get _canInteract =>
      !_contentPurged &&
      !widget.shout.readOnlyHistory &&
      widget.shout.status == ShoutStatus.active &&
      widget.shout.publicDeadline.isAfter(DateTime.now());

  Widget _purgedCard() => Card(
    child: ListTile(
      leading: const Icon(Icons.visibility_off_outlined),
      title: Text(tr(context, 'Tento Shout už není dostupný.')),
    ),
  );

  Widget _privateReplies(bool interactionsOpen) => PrivateReplyList(
    key: _privateListKey,
    interactionsOpen: interactionsOpen,
    shoutId: widget.shout.id,
    onReply: _replyPrivately,
    onReport: _reportPrivateReply,
    onJumpToComment: _jumpToComment,
  );

  Widget _unavailable(BuildContext context, bool expired) => Scaffold(
    appBar: AppBar(title: Text(tr(context, 'Shout'))),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _purgedCard(),
        // Participant queries have their own permission and history deadline.
        // Never start them just because an unopened public body expired.
        if (expired &&
            !_contentPurged &&
            _privateListKey.currentContext != null)
          ShoutInteractionGate(
            expiresAt:
                widget.shout.historyUntil ??
                widget.shout.publicDeadline.add(_expiredShoutRetention),
            enabled: true,
            builder: (_, retained) =>
                retained ? _privateReplies(false) : const SizedBox.shrink(),
          ),
      ],
    ),
  );

  bool _accessLost(Object? error) =>
      _useLifecycleSources &&
      error != null &&
      const {
        'permission-denied',
        'unauthenticated',
        'not-found',
      }.contains(liveDataFailureCode(error));

  Widget _page(BuildContext context, bool interactionsOpen) {
    if (_liveShout == null) {
      return _scaffold(context, interactionsOpen);
    }
    return StreamBuilder<LiveShoutState>(
      stream: _liveShout,
      builder: (context, snapshot) {
        if (_accessLost(snapshot.error)) _contentPurged = true;
        final value = snapshot.data;
        if (value != null) {
          _interactionReady = true;
          if (value.status != null && !widget.shout.readOnlyHistory) {
            widget.shout.status = switch (value.status) {
              'deleted' => ShoutStatus.deleted,
              'expired' => ShoutStatus.expired,
              _ => ShoutStatus.active,
            };
          }
          if (value.contentPurged) _contentPurged = true;
          widget.shout
            ..likes = value.likes
            ..dislikes = value.dislikes
            ..comments = value.comments
            ..isLiked = value.reaction == 'like'
            ..isDisliked = value.reaction == 'dislike';
          if (kIsWeb && WebEnvironment.current.serverShoutSaves) {
            widget.shout
              ..saves = value.saves
              ..isSaved = value.saved;
          }
        }
        if (_contentPurged) return _unavailable(context, false);
        if (_useLifecycleSources &&
            !widget.shout.readOnlyHistory &&
            !widget.shout.isActive) {
          return _unavailable(
            context,
            widget.shout.effectiveStatus == ShoutStatus.expired,
          );
        }
        return _scaffold(context, interactionsOpen);
      },
    );
  }

  Widget _shoutCard() => ShoutCard(
    shout: widget.shout,
    interactionReady: _interactionReady,
    onSave: () {
      widget.onSave();
      setState(() {});
    },
    onReaction: (like) async {
      await widget.onReaction(like);
      if (mounted) setState(() {});
    },
    openOnTap: false,
    showFullContent: true,
    onPrivateReply:
        widget.shout.authorId != FirebaseAuth.instance.currentUser?.uid
        ? () => _replyPrivately(
            recipientId: widget.shout.authorId,
            recipientNickname: widget.shout.author,
            targetType: 'shout',
          )
        : null,
  );

  @override
  void dispose() {
    _commentController.dispose();
    _commentFocusNode.dispose();
    _commentsScrollController.dispose();
    super.dispose();
  }

  Widget _scaffold(BuildContext context, bool interactionsOpen) => Scaffold(
    resizeToAvoidBottomInset: true,
    appBar: AppBar(
      title: Text(tr(context, 'Shout')),
      actions: [
        if (!_contentPurged &&
            widget.shout.authorId != FirebaseAuth.instance.currentUser?.uid)
          StreamBuilder<AccountRole>(
            stream: _role,
            builder: (context, snapshot) {
              final role = snapshot.data ?? AccountRole.user;
              if (!role.isAtLeast(AccountRole.moderator)) {
                return const SizedBox.shrink();
              }
              return IconButton(
                onPressed: () => _showDirectModerationDialog(
                  context,
                  role: role,
                  userId: widget.shout.authorId,
                  sourceContentType: 'shout',
                  sourceContentId: widget.shout.id,
                  contentSnapshot: {
                    'authorId': widget.shout.authorId,
                    'authorNickname': widget.shout.author,
                    'title': widget.shout.title,
                    'text': widget.shout.text,
                    'categories': widget.shout.categories,
                    'createdAt': Timestamp.fromDate(widget.shout.createdAt),
                    'geography': {
                      'countryCode': widget.shout.geography.countryCode,
                      'subdivisionCode': widget.shout.geography.subdivisionCode,
                      'localityName': widget.shout.geography.localityName,
                    },
                  },
                ),
                tooltip: tr(context, 'Moderovat'),
                icon: const Icon(Icons.security_outlined),
              );
            },
          ),
        if (!_contentPurged &&
            widget.shout.authorId != FirebaseAuth.instance.currentUser?.uid)
          IconButton(
            onPressed: _blockAuthor,
            tooltip: tr(context, 'Blokovat autora'),
            icon: const Icon(Icons.person_off_outlined),
          ),
        if (!_contentPurged &&
            !widget.shout.readOnlyHistory &&
            widget.shout.authorId == FirebaseAuth.instance.currentUser?.uid)
          AsyncActionIconButton(
            onPressed: _deleteShout,
            tooltip: tr(context, 'Smazat shout'),
            icon: const Icon(Icons.delete_outline),
          ),
        if (!_contentPurged &&
            widget.shout.authorId != FirebaseAuth.instance.currentUser?.uid)
          IconButton(
            onPressed: _reportShout,
            tooltip: tr(context, 'Nahlásit'),
            icon: const Icon(Icons.flag_outlined),
          ),
      ],
    ),
    body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _comments,
      builder: (context, snapshot) {
        if (_accessLost(snapshot.error)) return _purgedCard();
        final comments = snapshot.data?.docs ?? [];
        _commentIds = comments.map((comment) => comment.id).toList();
        if (!_initialFocusScheduled &&
            widget.focusCommentId != null &&
            comments.any((comment) => comment.id == widget.focusCommentId)) {
          _initialFocusScheduled = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _jumpToComment(widget.focusCommentId!);
          });
        }
        return ListView(
          controller: _commentsScrollController,
          padding: const EdgeInsets.all(16),
          children: [
            _shoutCard(),
            const SizedBox(height: 16),
            Text(
              '${tr(context, 'Komentáře')} (${comments.length})',
              style: Theme.of(
                context,
              ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            ...comments.map((comment) {
              return CommentTile(
                interactionsOpen: interactionsOpen,
                key: _commentKey(comment.id),
                comment: comment,
                shoutAuthorId: widget.shout.authorId,
                onReply: _replyTo,
                onPrivateReply: (recipientId, nickname, commentId) =>
                    _replyPrivately(
                      recipientId: recipientId,
                      recipientNickname: nickname,
                      targetType: 'comment',
                      parentCommentId: commentId,
                    ),
                onReport: () => _reportComment(comment),
                onJumpToReply: _jumpToComment,
                onSave: (_) => widget.onSave(),
                onReaction: (_, {required like}) => widget.onReaction(like),
                onDeleted: (remainingComments) {
                  if (!mounted ||
                      _liveShout != null ||
                      remainingComments == null) {
                    return;
                  }
                  setState(() => widget.shout.comments = remainingComments);
                },
              );
            }),
            _privateReplies(interactionsOpen),
          ],
        );
      },
    ),
    bottomNavigationBar: Builder(
      builder: (context) => AnimatedPadding(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOut,
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_privateRecipientNickname != null ||
                    _replyToNickname != null)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: InputChip(
                      label: PublicIdentityBuilder(
                        userId: _privateRecipientId ?? '',
                        fallbackNickname:
                            _privateRecipientNickname ?? _replyToNickname ?? '',
                        fallbackAvatarStyle: AvatarStyle.fallback,
                        builder: (context, identity) => Text(
                          _privateRecipientNickname != null
                              ? '${tr(context, 'Soukromá odpověď')} · @${identity.nickname}'
                              : '${tr(context, 'Odpovídáš')} @$_replyToNickname',
                        ),
                      ),
                      onDeleted: _sendingComment
                          ? null
                          : () => setState(() {
                              _replyToCommentId = null;
                              _replyToNickname = null;
                              _privateRecipientId = null;
                              _privateRecipientNickname = null;
                              _privateTargetType = null;
                              _parentPrivateReplyId = null;
                              _commentController.clear();
                            }),
                    ),
                  ),
                Row(
                  children: [
                    Expanded(
                      child: AvailableAccountAction(
                        userId: _privateRecipientId ?? '',
                        child: TextField(
                          enabled: interactionsOpen && !_sendingComment,
                          controller: _commentController,
                          focusNode: _commentFocusNode,
                          keyboardType: TextInputType.text,
                          textInputAction: TextInputAction.send,
                          onTap: _openCommentKeyboard,
                          onSubmitted: (_) => _sendComment(),
                          maxLines: 1,
                          maxLength: 220,
                          decoration: InputDecoration(
                            hintText: _privateRecipientId == null
                                ? tr(context, 'Napiš veřejný komentář')
                                : tr(context, 'Napiš soukromou odpověď'),
                            border: const OutlineInputBorder(),
                            counterText: '',
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );

  Query<Map<String, dynamic>> _commentsQuery() {
    Query<Map<String, dynamic>> query = FirebaseFirestore.instance
        .collection('shouts')
        .doc(widget.shout.id)
        .collection('comments')
        .orderBy('createdAt');
    final focusedAt = widget.focusCommentCreatedAt;
    if (focusedAt != null) {
      return query.startAt([focusedAt]).limit(_commentPageSize);
    }
    return query.limitToLast(_commentPageSize);
  }

  GlobalKey<_CommentTileState> _commentKey(String commentId) =>
      _commentKeys.putIfAbsent(commentId, GlobalKey<_CommentTileState>.new);

  void _replyTo(String commentId, String nickname) {
    if (_sendingComment || !_canInteract) return;
    setState(() {
      _privateRecipientId = null;
      _privateRecipientNickname = null;
      _privateTargetType = null;
      _parentPrivateReplyId = null;
      _replyToCommentId = commentId;
      _replyToNickname = nickname;
    });
    _commentController
      ..text = '@$nickname '
      ..selection = TextSelection.collapsed(offset: nickname.length + 2);
    FocusScope.of(context).requestFocus(_commentFocusNode);
  }

  void _replyPrivately({
    required String recipientId,
    required String recipientNickname,
    required String targetType,
    String? parentCommentId,
    String? parentPrivateReplyId,
  }) {
    if (_sendingComment || !_canInteract) return;
    setState(() {
      _privateRecipientId = recipientId;
      _privateRecipientNickname = recipientNickname;
      _privateTargetType = targetType;
      _parentPrivateReplyId = parentPrivateReplyId;
      _replyToCommentId = parentCommentId;
      _replyToNickname = null;
      _commentController.clear();
    });
    FocusScope.of(context).requestFocus(_commentFocusNode);
  }

  void _openCommentKeyboard() {
    FocusScope.of(context).requestFocus(_commentFocusNode);
    Future<void>.delayed(const Duration(milliseconds: 80), () {
      if (mounted && _commentFocusNode.hasFocus) {
        SystemChannels.textInput.invokeMethod<void>('TextInput.show');
      }
    });
  }

  Future<void> _jumpToComment(String commentId) async {
    final visibleTarget = _commentKeys[commentId]?.currentContext;
    if (visibleTarget != null) {
      await Scrollable.ensureVisible(
        visibleTarget,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeInOut,
        alignment: .25,
      );
      if (mounted) {
        _commentKeys[commentId]?.currentState?.highlight();
      }
      return;
    }

    if (_commentsScrollController.hasClients) {
      final commentIndex = _commentIds.indexOf(commentId);
      if (commentIndex >= 0) {
        // The target may be outside ListView's currently built area. Move to
        // its estimated position first; then ensureVisible provides the exact
        // final placement once its widget exists.
        final estimate = 360.0 + (commentIndex * 190.0);
        final maxExtent = _commentsScrollController.position.maxScrollExtent;
        await _commentsScrollController.animateTo(
          estimate.clamp(0.0, maxExtent),
          duration: const Duration(milliseconds: 360),
          curve: Curves.easeInOut,
        );
        if (!mounted) return;
        await Future<void>.delayed(const Duration(milliseconds: 80));
        if (!mounted) return;
      }
    }

    if (!mounted) return;
    final target = _commentKeys[commentId]?.currentContext;
    if (target == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(tr(context, 'Odkazovaný komentář už není dostupný.')),
        ),
      );
      return;
    }
    if (!target.mounted) return;
    await Scrollable.ensureVisible(
      target,
      duration: const Duration(milliseconds: 350),
      curve: Curves.easeInOut,
      alignment: .25,
    );
    _commentKeys[commentId]?.currentState?.highlight();
  }

  Future<void> _sendComment() async {
    if (_sendingComment || !_canInteract) return;
    final comment = _commentController.text.trim();
    if (comment.isEmpty) return;
    final user = FirebaseAuth.instance.currentUser!;
    final firestore = FirebaseFirestore.instance;
    final profileRef = firestore.collection('users').doc(user.uid);
    final shoutRef = firestore.collection('shouts').doc(widget.shout.id);
    setState(() => _sendingComment = true);
    try {
      if (_privateRecipientId != null &&
          kIsWeb &&
          WebEnvironment.current.serverPrivateReplyCreation) {
        final key = _commentAttempt.keyFor([
          'privateReply',
          user.uid,
          widget.shout.id,
          comment,
          _privateTargetType,
          _replyToCommentId,
          _parentPrivateReplyId,
        ]);
        await _serverContentOperations.call(
          attempt: _commentAttempt.timedAttempt,
          userId: user.uid,
          operation: 'createPrivateReply',
          payload: {
            'idempotencyKey': key,
            'shoutId': widget.shout.id,
            'text': comment,
            'targetType': _privateTargetType,
            if (_privateTargetType == 'comment')
              'parentCommentId': _replyToCommentId,
            if (_privateTargetType == 'privateReply')
              'parentPrivateReplyId': _parentPrivateReplyId,
          },
        );
      } else if (_privateRecipientId != null) {
        final recipientId = _privateRecipientId!;
        final recipientNickname = _privateRecipientNickname!;
        final targetType = _privateTargetType!;
        final replyRef = shoutRef.collection('privateReplies').doc();
        final rateRef = _rateLimitReference('privateReply');
        final notificationRef = firestore
            .collection('users')
            .doc(recipientId)
            .collection('notifications')
            .doc('privateReply_${widget.shout.id}');
        final notificationSettingsRef = firestore
            .collection('users')
            .doc(recipientId)
            .collection('settings')
            .doc('notifications');
        await firestore.runTransaction((transaction) async {
          final profile = await transaction.get(profileRef);
          final rateSnapshot = await transaction.get(rateRef);
          if (!(await transaction.get(shoutRef)).exists) {
            throw FirebaseException(
              plugin: 'cloud_firestore',
              code: 'not-found',
            );
          }
          final notificationSettings = await transaction.get(
            notificationSettingsRef,
          );
          final authorNickname = profile.data()!['nickname'] as String;
          transaction
            ..set(replyRef, {
              'authorId': user.uid,
              'authorNickname': authorNickname,
              'recipientId': recipientId,
              'recipientNickname': recipientNickname,
              'participants': [user.uid, recipientId],
              'text': comment,
              'createdAt': FieldValue.serverTimestamp(),
              'targetType': targetType,
              if (_replyToCommentId != null)
                'parentCommentId': _replyToCommentId,
            })
            ..set(
              rateRef,
              _nextRateLimitData(
                snapshot: rateSnapshot,
                eventId: replyRef.id,
                window: _privateReplyRateWindow,
              ),
            );
          if (notificationSettings.data()?['privateReplies'] as bool? ?? true) {
            transaction.set(notificationRef, {
              'kind': 'privateReply',
              'actorId': user.uid,
              'actorNickname': authorNickname,
              'targetShoutId': widget.shout.id,
              'targetTitle': FieldValue.delete(),
              'targetPrivateReplyId': replyRef.id,
              'eventCount': FieldValue.increment(1),
              'createdAt': FieldValue.serverTimestamp(),
              'readAt': null,
            }, SetOptions(merge: true));
          }
        });
      } else if (kIsWeb && WebEnvironment.current.serverCommentCreation) {
        final key = _commentAttempt.keyFor([
          user.uid,
          widget.shout.id,
          comment,
          _replyToCommentId,
        ]);
        await _serverContentOperations.call(
          attempt: _commentAttempt.timedAttempt,
          userId: user.uid,
          operation: 'createComment',
          payload: {
            'idempotencyKey': key,
            'shoutId': widget.shout.id,
            'text': comment,
            if (_replyToCommentId != null)
              'replyToCommentId': _replyToCommentId,
          },
        );
        if (_liveShout == null) widget.shout.comments++;
      } else {
        final commentRef = shoutRef.collection('comments').doc();
        final rateRef = _rateLimitReference('comment');
        await firestore.runTransaction((transaction) async {
          final profile = await transaction.get(profileRef);
          final rateSnapshot = await transaction.get(rateRef);
          final shoutSnapshot = await transaction.get(shoutRef);
          final authorNickname = profile.data()!['nickname'] as String;
          final shoutAuthorId = shoutSnapshot.data()!['authorId'] as String;
          final shoutAuthorSettings = shoutAuthorId == user.uid
              ? null
              : await transaction.get(
                  firestore
                      .collection('users')
                      .doc(shoutAuthorId)
                      .collection('settings')
                      .doc('notifications'),
                );
          DocumentSnapshot<Map<String, dynamic>>? parentComment;
          DocumentSnapshot<Map<String, dynamic>>? replyRecipientSettings;
          if (_replyToCommentId != null) {
            parentComment = await transaction.get(
              shoutRef.collection('comments').doc(_replyToCommentId),
            );
            final replyRecipientId =
                parentComment.data()?['authorId'] as String?;
            if (replyRecipientId != null &&
                replyRecipientId != user.uid &&
                replyRecipientId != shoutAuthorId) {
              replyRecipientSettings = await transaction.get(
                firestore
                    .collection('users')
                    .doc(replyRecipientId)
                    .collection('settings')
                    .doc('notifications'),
              );
            }
          }
          final commentsCount =
              shoutSnapshot.data()?['commentsCount'] as int? ?? 0;
          transaction
            ..set(commentRef, {
              'authorId': user.uid,
              'authorNickname': authorNickname,
              'text': comment,
              'createdAt': FieldValue.serverTimestamp(),
              'likesCount': 0,
              'dislikesCount': 0,
              if (_replyToCommentId != null)
                'replyToCommentId': _replyToCommentId,
              if (_replyToNickname != null) 'replyToNickname': _replyToNickname,
            })
            ..update(shoutRef, {'commentsCount': commentsCount + 1})
            ..set(
              rateRef,
              _nextRateLimitData(
                snapshot: rateSnapshot,
                eventId: commentRef.id,
                window: _commentRateWindow,
              ),
            );
          if (shoutAuthorId != user.uid &&
              (shoutAuthorSettings?.data()?['replies'] as bool? ?? true)) {
            transaction.set(
              firestore
                  .collection('users')
                  .doc(shoutAuthorId)
                  .collection('notifications')
                  .doc('comment_${widget.shout.id}'),
              {
                'kind': 'comment',
                'actorId': user.uid,
                'actorNickname': authorNickname,
                'targetShoutId': widget.shout.id,
                'targetTitle': FieldValue.delete(),
                'targetCommentId': commentRef.id,
                'eventCount': FieldValue.increment(1),
                'createdAt': FieldValue.serverTimestamp(),
                'readAt': null,
              },
              SetOptions(merge: true),
            );
          }
          final replyRecipientId =
              parentComment?.data()?['authorId'] as String?;
          if (replyRecipientId != null &&
              replyRecipientId != user.uid &&
              replyRecipientId != shoutAuthorId &&
              (replyRecipientSettings?.data()?['replies'] as bool? ?? true)) {
            transaction.set(
              firestore
                  .collection('users')
                  .doc(replyRecipientId)
                  .collection('notifications')
                  .doc('reply_${widget.shout.id}'),
              {
                'kind': 'reply',
                'actorId': user.uid,
                'actorNickname': authorNickname,
                'targetShoutId': widget.shout.id,
                'targetTitle': FieldValue.delete(),
                'targetCommentId': commentRef.id,
                'parentCommentId': _replyToCommentId,
                'eventCount': FieldValue.increment(1),
                'createdAt': FieldValue.serverTimestamp(),
                'readAt': null,
              },
              SetOptions(merge: true),
            );
          }
        });
        if (_liveShout == null) widget.shout.comments++;
      }
    } on FirebaseException catch (error) {
      if (mounted) {
        final restriction = contentCreationRestrictionText(
          error,
          Localizations.localeOf(context).languageCode,
        );
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              restriction ?? _serverWriteFailureText(context, error),
            ),
          ),
        );
      }
      return;
    } finally {
      if (mounted) setState(() => _sendingComment = false);
    }
    if (!mounted) return;
    setState(() {
      _commentAttempt = PublicationAttempt();
      _commentController.clear();
      _replyToCommentId = null;
      _replyToNickname = null;
      _privateRecipientId = null;
      _privateRecipientNickname = null;
      _privateTargetType = null;
      _parentPrivateReplyId = null;
    });
  }

  Future<void> _deleteShout() async {
    final viewer = FirebaseAuth.instance.currentUser?.uid;
    try {
      await _deleteShoutContent(
        widget.shout.id,
        ownAuthor: widget.shout.authorId,
      );
    } catch (error) {
      if (mounted && FirebaseAuth.instance.currentUser?.uid == viewer) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(_serverWriteFailureText(context, error))),
        );
      }
      return;
    }
    if (FirebaseAuth.instance.currentUser?.uid != viewer) return;
    widget.shout.status = ShoutStatus.deleted;
    if (mounted) Navigator.pop(context, true);
  }

  Future<void> _blockAuthor() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr(context, 'Blokovat autora?')),
        content: Text(
          tr(context, 'Jeho Shouty se přestanou zobrazovat ve tvém feedu.'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(tr(context, 'Zrušit')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(tr(context, 'Blokovat')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final batch = FirebaseFirestore.instance.batch();
    batch.set(
      FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('blocked')
          .doc(widget.shout.authorId),
      {
        'createdAt': FieldValue.serverTimestamp(),
        'targetUserId': widget.shout.authorId,
      },
    );
    batch.delete(_followingReference(widget.shout.authorId));
    await batch.commit();
    if (mounted) Navigator.pop(context, true);
  }

  Future<void> _reportShout() async {
    final reason = await _askReportReason('Nahlásit Shout');
    if (reason == null) return;
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final reportId = '${uid}_${widget.shout.id}';
    if (!await _createReport('reports', reportId, {
      'reporterId': FirebaseAuth.instance.currentUser!.uid,
      'shoutId': widget.shout.id,
      'reason': reason,
      'status': 'open',
    })) {
      return;
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tr(context, 'Hlášení bylo odesláno.'))),
      );
    }
  }

  Future<void> _reportComment(
    QueryDocumentSnapshot<Map<String, dynamic>> comment,
  ) async {
    final reason = await _askReportReason('Nahlásit komentář');
    if (reason == null) return;
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final reportId = '${uid}_${widget.shout.id}_${comment.id}';
    if (!await _createReport('commentReports', reportId, {
      'reporterId': FirebaseAuth.instance.currentUser!.uid,
      'shoutId': widget.shout.id,
      'commentId': comment.id,
      'reason': reason,
      'status': 'open',
    })) {
      return;
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tr(context, 'Hlášení bylo odesláno.'))),
      );
    }
  }

  Future<void> _reportPrivateReply(
    QueryDocumentSnapshot<Map<String, dynamic>> reply,
  ) async {
    final reason = await _askReportReason('Nahlásit soukromou odpověď');
    if (reason == null) return;
    final data = reply.data();
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final reportId = '${uid}_${widget.shout.id}_${reply.id}';
    if (!await _createReport('privateReplyReports', reportId, {
      'reporterId': FirebaseAuth.instance.currentUser!.uid,
      'shoutId': widget.shout.id,
      'privateReplyId': reply.id,
      'authorId': data['authorId'],
      'text': data['text'],
      'reason': reason,
      'status': 'open',
      'priority': 'high',
    })) {
      return;
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tr(context, 'Hlášení bylo odesláno.'))),
      );
    }
  }

  Future<bool> _createReport(
    String collection,
    String reportId,
    Map<String, Object?> data,
  ) async {
    if (kIsWeb && WebEnvironment.current.serverContentReports) {
      final targetType = switch (collection) {
        'reports' => 'shout',
        'commentReports' => 'comment',
        'privateReplyReports' => 'privateReply',
        _ => throw StateError('Unsupported report collection.'),
      };
      try {
        await _reportGateway.submit(
          userId: data['reporterId'] as String,
          shoutId: data['shoutId'] as String,
          targetType: targetType,
          targetId:
              (targetType == 'comment'
                      ? data['commentId']
                      : data['privateReplyId'])
                  as String?,
          reason: data['reason'] as String,
        );
        return true;
      } on ReportAccountChanged {
        return false;
      } on FirebaseException catch (error) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(_serverWriteFailureText(context, error))),
          );
        }
        return false;
      }
    }
    final firestore = FirebaseFirestore.instance;
    final reportRef = firestore.collection(collection).doc(reportId);
    final rateRef = _rateLimitReference('report');
    try {
      await firestore.runTransaction((transaction) async {
        final rateSnapshot = await transaction.get(rateRef);
        transaction
          ..set(reportRef, {...data, 'createdAt': FieldValue.serverTimestamp()})
          ..set(
            rateRef,
            _nextRateLimitData(
              snapshot: rateSnapshot,
              eventId: reportId,
              window: _reportRateWindow,
            ),
          );
      });
      return true;
    } on FirebaseException {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr(context, 'Akci se nepodařilo dokončit. Zkus to znovu.'),
            ),
          ),
        );
      }
      return false;
    }
  }

  Future<String?> _askReportReason(String title) async {
    const reasons = [
      'Nelegální obsah nebo drogy',
      'Obtěžování, nenávist nebo vyhrožování',
      'Osobní údaje nebo soukromí',
      'Spam, podvod nebo manipulace',
      'Explicitní nebo nevhodný obsah',
      'Jiné',
    ];
    final detail = TextEditingController();
    var selected = reasons.first;
    final result = await showDialog<String>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(tr(context, title)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                isExpanded: true,
                isDense: false,
                itemHeight: null,
                initialValue: selected,
                items: reasons
                    .map(
                      (reason) => DropdownMenuItem(
                        value: reason,
                        child: Text(tr(context, reason)),
                      ),
                    )
                    .toList(),
                onChanged: (value) => setDialogState(() => selected = value!),
                decoration: InputDecoration(
                  labelText: tr(context, 'Důvod hlášení'),
                ),
              ),
              TextField(
                controller: detail,
                maxLength: 400,
                maxLines: 3,
                decoration: InputDecoration(
                  hintText: tr(context, 'Volitelně doplň podrobnosti'),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(tr(context, 'Zrušit')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(
                context,
                detail.text.trim().isEmpty
                    ? selected
                    : '$selected: ${detail.text.trim()}',
              ),
              child: Text(tr(context, 'Odeslat')),
            ),
          ],
        ),
      ),
    );
    detail.dispose();
    return result;
  }
}

// Comment and private-reply widgets are organized in their own part files.
