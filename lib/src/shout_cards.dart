part of '../main.dart';

/// Existing routes can outlive both a public deadline and an account.
/// Only an explicit owner history projection extends the reading window.
class ShoutContentGate extends StatefulWidget {
  const ShoutContentGate({
    super.key,
    required this.shout,
    required this.access,
    required this.builder,
    required this.unavailable,
  });

  final Shout shout;
  final FeedAccess access;
  final Widget Function(BuildContext, bool interactive) builder;
  final Widget Function(BuildContext, bool expired) unavailable;

  @override
  State<ShoutContentGate> createState() => _ShoutContentGateState();
}

class _ShoutContentGateState extends State<ShoutContentGate> {
  late final int _epoch;

  @override
  void initState() {
    super.initState();
    _epoch = widget.access.identityEpoch;
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.access,
    builder: (context, _) {
      final viewer = widget.access.value;
      final shout = widget.shout;
      final history = shout.readOnlyHistory;
      if (viewer == null ||
          _epoch != widget.access.identityEpoch ||
          (history &&
              (shout.authorId != viewer || shout.historyUntil == null))) {
        return widget.unavailable(context, false);
      }
      return ShoutInteractionGate(
        expiresAt: history ? shout.historyUntil! : shout.publicDeadline,
        enabled: history || shout.status == ShoutStatus.active,
        builder: (context, visible) => visible
            ? widget.builder(context, !history)
            : widget.unavailable(
                context,
                !history && shout.status != ShoutStatus.deleted,
              ),
      );
    },
  );
}

class RatedShoutCard extends StatefulWidget {
  const RatedShoutCard({
    super.key,
    required this.shout,
    required this.onSave,
    required this.onReaction,
    this.interactionReady = true,
  });

  final bool interactionReady;
  final Shout shout;
  final VoidCallback onSave;
  final Future<void> Function(bool like) onReaction;

  @override
  State<RatedShoutCard> createState() => _RatedShoutCardState();
}

class _RatedShoutCardState extends State<RatedShoutCard> {
  bool _revealed = false;

  @override
  Widget build(BuildContext context) {
    final isAuthor =
        widget.shout.authorId == FirebaseAuth.instance.currentUser?.uid;
    if (widget.shout.isHiddenByRating && !isAuthor && !_revealed) {
      return Card(
        child: ListTile(
          leading: const Icon(Icons.visibility_off_outlined),
          title: Text(tr(context, 'Shout s nízkým hodnocením')),
          subtitle: Text(
            tr(
              context,
              'Tento Shout byl sbalen kvůli výrazně negativnímu hodnocení.',
            ),
          ),
          trailing: TextButton(
            onPressed: () => setState(() => _revealed = true),
            child: Text(tr(context, 'Zobrazit')),
          ),
        ),
      );
    }
    return ShoutCard(
      shout: widget.shout,
      interactionReady: widget.interactionReady,
      onSave: widget.onSave,
      onReaction: widget.onReaction,
    );
  }
}

class ShoutCard extends StatelessWidget {
  const ShoutCard({
    super.key,
    required this.shout,
    required this.onSave,
    required this.onReaction,
    this.interactionReady = true,
    this.showSaveCount = false,
    this.showDeleteButton = false,
    this.onDelete,
    this.openOnTap = true,
    this.showFullContent = false,
    this.onPrivateReply,
    this.feedback,
  });

  final bool interactionReady;
  final Shout shout;
  final VoidCallback onSave;
  final Future<void> Function(bool like) onReaction;
  final bool showSaveCount;
  final bool showDeleteButton;
  final Future<void> Function()? onDelete;
  final bool openOnTap;
  final bool showFullContent;
  final VoidCallback? onPrivateReply;
  final InteractionFeedback? feedback;

  @override
  Widget build(BuildContext context) => ReadStatusBuilder(
    content: ReadContent(
      shoutId: shout.id,
      title: shout.title,
      text: shout.text,
      expiresAt: shout.expiresAt,
    ),
    confirmedRead: shout.feedRead == true,
    builder: (context, read) {
      Widget card(BuildContext context, bool open) =>
          InteractionFeedbackBuilder(
            id: shout.id,
            feedback:
                feedback ??
                (_useInteractionFeedback ? interactionFeedback : null),
            builder: (context, feedback) => _buildCard(
              context,
              open && interactionReady,
              read: read,
              feedback: feedback,
            ),
          );
      if (_useLifecycleSources) {
        return ShoutContentGate(
          shout: shout,
          access: feedAccess,
          builder: card,
          unavailable: (_, _) => const SizedBox.shrink(),
        );
      }
      return ShoutInteractionGate(
        expiresAt: shout.expiresAt,
        enabled: shout.status == ShoutStatus.active && !shout.readOnlyHistory,
        builder: card,
      );
    },
  );

  Widget _buildCard(
    BuildContext context,
    bool open, {
    required bool read,
    InteractionFeedback? feedback,
  }) {
    final theme = Theme.of(context);
    final reaction = open
        ? feedback?.preview(shout.id, InteractionKind.reaction)
        : null;
    final save = open
        ? feedback?.preview(shout.id, InteractionKind.save)
        : null;
    final liveReaction = feedback?.confirmed(
      shout.id,
      InteractionKind.reaction,
    );
    final liveSave = feedback?.confirmed(shout.id, InteractionKind.save);
    final reactionPending =
        feedback?.pending(shout.id, InteractionKind.reaction) ?? false;
    final savePending =
        feedback?.pending(shout.id, InteractionKind.save) ?? false;
    final reactionBusy =
        feedback?.busy(shout.id, InteractionKind.reaction) ?? false;
    final saveBusy = feedback?.busy(shout.id, InteractionKind.save) ?? false;
    final isLiked = reaction != null
        ? reaction.targetReaction == 'like'
        : liveReaction != null
        ? liveReaction.reaction == 'like'
        : shout.isLiked;
    final isDisliked = reaction != null
        ? reaction.targetReaction == 'dislike'
        : liveReaction != null
        ? liveReaction.reaction == 'dislike'
        : shout.isDisliked;
    final isSaved = save?.targetSaved ?? liveSave?.saved ?? shout.isSaved;
    final titleText = Text(
      shout.title,
      maxLines: showFullContent ? null : 2,
      overflow: showFullContent ? TextOverflow.clip : TextOverflow.ellipsis,
      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
    );
    final bodyText = Text(
      shout.text,
      key: const Key('shout-card-body'),
      maxLines: showFullContent ? null : 3,
      overflow: showFullContent ? TextOverflow.clip : TextOverflow.ellipsis,
      style: theme.textTheme.bodyLarge,
    );
    Future<void> openComments() async {
      completeInteractiveTutorialAction(1);
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => ShoutDetailPage(
            shout: shout,
            onSave: onSave,
            onReaction: onReaction,
          ),
        ),
      );
      completeInteractiveTutorialAction(2);
    }

    final highlighted = shout.businessHighlighted;
    final baseColor = highlighted
        ? theme.colorScheme.secondaryContainer.withValues(alpha: .55)
        : theme.cardTheme.color ?? theme.colorScheme.surfaceContainerLow;
    return Card(
      color: read
          ? Color.alphaBlend(
              theme.colorScheme.onSurface.withValues(alpha: .09),
              baseColor,
            )
          : highlighted
          ? baseColor
          : null,
      shape: highlighted
          ? RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(22),
              side: BorderSide(color: theme.colorScheme.secondary, width: 1.5),
            )
          : null,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: openOnTap ? () => unawaited(openComments()) : null,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (highlighted) ...[
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.auto_awesome,
                      size: 16,
                      color: theme.colorScheme.primary,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      businessTr(context, 'Zvýrazněný Shout'),
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: theme.colorScheme.primary,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
              ],
              Row(
                children: [
                  Expanded(
                    child: PublicIdentityBuilder(
                      userId: shout.authorId,
                      fallbackNickname: shout.author,
                      fallbackAvatarStyle: shout.authorAvatarStyle,
                      builder: (context, identity) => InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: shout.authorId.isEmpty
                            ? null
                            : () => showPublicProfileSheet(
                                context,
                                userId: shout.authorId,
                                fallbackNickname: identity.nickname,
                                fallbackAvatarStyle: identity.avatarStyle,
                                onSave: (_) => onSave(),
                                onReaction: (_, {required like}) async =>
                                    onReaction(like),
                              ),
                        child: Row(
                          children: [
                            PublicIdentityAvatar(
                              identity: identity,
                              radius: 20,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          shout.displayedAuthor(
                                            identity.nickname,
                                          ),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: theme.textTheme.titleMedium
                                              ?.copyWith(
                                                fontWeight: FontWeight.w800,
                                              ),
                                        ),
                                      ),
                                      if (identity.publicRole != null) ...[
                                        const SizedBox(width: 6),
                                        PublicRoleFlair(
                                          role: identity.publicRole,
                                        ),
                                      ],
                                    ],
                                  ),
                                  Text(
                                    [
                                      if (shout.distanceLabel case final label?)
                                        tr(context, label),
                                      shout.createdDateLabel(context),
                                      shout.expiryLabel(context),
                                    ].join(' · '),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: theme.colorScheme.onSurfaceVariant,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: open && !saveBusy ? onSave : null,
                    tooltip: isSaved
                        ? tr(context, 'Odebrat z uložených')
                        : tr(context, 'Uložit shout'),
                    icon: PendingActionIcon(
                      pending: savePending,
                      uncertain:
                          feedback?.uncertain(shout.id, InteractionKind.save) ??
                          false,
                      child: Icon(
                        isSaved ? Icons.bookmark : Icons.bookmark_outline,
                        color: isSaved && open
                            ? theme.colorScheme.primary
                            : null,
                      ),
                    ),
                  ),
                  if (showDeleteButton)
                    AsyncActionIconButton(
                      onPressed: () async {
                        final confirmed = await showDialog<bool>(
                          context: context,
                          builder: (context) => AlertDialog(
                            title: Text(tr(context, 'Smazat shout?')),
                            content: Text(
                              tr(context, 'Shout zmizí z veřejného feedu.'),
                            ),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(context, false),
                                child: Text(tr(context, 'Zrušit')),
                              ),
                              FilledButton(
                                onPressed: () => Navigator.pop(context, true),
                                child: Text(tr(context, 'Smazat')),
                              ),
                            ],
                          ),
                        );
                        if (confirmed == true) await onDelete?.call();
                      },
                      tooltip: tr(context, 'Smazat shout'),
                      icon: const Icon(Icons.delete_outline),
                    ),
                ],
              ),
              const SizedBox(height: 14),
              if (!shout.readOnlyHistory &&
                  ReadTrackingScope.maybeOf(context) != null)
                ReadTrackedContent(
                  content: ReadContent(
                    shoutId: shout.id,
                    title: shout.title,
                    text: shout.text,
                    expiresAt: shout.expiresAt,
                  ),
                  title: titleText,
                  body: bodyText,
                )
              else ...[
                titleText,
                const SizedBox(height: 6),
                bodyText,
              ],
              const SizedBox(height: 12),
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: shout.categories
                    .map(
                      (category) => Chip(
                        label: Text(shoutCategoryLabel(context, category)),
                        labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                        padding: const EdgeInsets.symmetric(horizontal: 6),
                        visualDensity: const VisualDensity(
                          horizontal: -3,
                          vertical: -3,
                        ),
                        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                    )
                    .toList(),
              ),
              const SizedBox(height: 8),
              // Wrap instead of scaling: touch targets retain their size on phones.
              Wrap(
                spacing: 4,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  ReactionButton(
                    icon: Icons.thumb_up_outlined,
                    label: tr(context, 'Líbí se mi'),
                    value:
                        reaction?.likes ?? liveReaction?.likes ?? shout.likes,
                    selected: isLiked,
                    pending: reactionPending,
                    uncertain:
                        feedback?.uncertain(
                          shout.id,
                          InteractionKind.reaction,
                        ) ??
                        false,
                    onPressed: open && !reactionBusy
                        ? () => unawaited(onReaction(true))
                        : null,
                  ),
                  ReactionButton(
                    icon: Icons.thumb_down_outlined,
                    label: tr(context, 'Nelíbí se mi'),
                    value:
                        reaction?.dislikes ??
                        liveReaction?.dislikes ??
                        shout.dislikes,
                    selected: isDisliked,
                    pending: reactionPending,
                    uncertain:
                        feedback?.uncertain(
                          shout.id,
                          InteractionKind.reaction,
                        ) ??
                        false,
                    onPressed: open && !reactionBusy
                        ? () => unawaited(onReaction(false))
                        : null,
                  ),
                  ReactionButton(
                    icon: Icons.chat_bubble_outline,
                    label: tr(context, 'Komentáře'),
                    toggleable: false,
                    value: shout.comments,
                    onPressed: () => unawaited(openComments()),
                  ),
                  if (onPrivateReply != null)
                    AvailableAccountAction(
                      userId: shout.authorId,
                      child: IconButton(
                        onPressed: open ? onPrivateReply : null,
                        tooltip: tr(context, 'Soukromě odpovědět'),
                        icon: const Icon(Icons.lock_outline, size: 18),
                        visualDensity: VisualDensity.standard,
                      ),
                    ),
                  if (showSaveCount)
                    Text(
                      '${save?.saves ?? liveSave?.saves ?? shout.saves} ${tr(context, 'Uložené')}',
                      style: theme.textTheme.bodySmall,
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class BusinessSpotlightCard extends StatelessWidget {
  const BusinessSpotlightCard({
    super.key,
    required this.shout,
    required this.onSave,
    required this.onReaction,
  });

  final Shout shout;
  final VoidCallback onSave;
  final Future<void> Function(bool like) onReaction;

  @override
  Widget build(BuildContext context) {
    if (!_useLifecycleSources) return _card(context);
    return ShoutContentGate(
      shout: shout,
      access: feedAccess,
      builder: (context, open) =>
          open ? _card(context) : const SizedBox.shrink(),
      unavailable: (_, _) => const SizedBox.shrink(),
    );
  }

  Widget _card(BuildContext context) {
    final theme = Theme.of(context);
    void openDetail() => Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ShoutDetailPage(
          shout: shout,
          onSave: onSave,
          onReaction: onReaction,
        ),
      ),
    );

    return Card(
      clipBehavior: Clip.antiAlias,
      color: theme.colorScheme.secondaryContainer.withValues(alpha: .7),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(22),
        side: BorderSide(color: theme.colorScheme.secondary, width: 1.5),
      ),
      child: InkWell(
        onTap: openDetail,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: PublicIdentityBuilder(
            userId: shout.authorId,
            fallbackNickname: shout.author,
            fallbackAvatarStyle: shout.authorAvatarStyle,
            builder: (context, identity) => Row(
              children: [
                PublicIdentityAvatar(identity: identity, radius: 25),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        businessTr(context, 'Propagováno'),
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        shout.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      if (shout.distanceLabel case final label?) ...[
                        const SizedBox(height: 3),
                        Text(
                          businessTr(
                            context,
                            'Vzdálenost od podniku: {distance}',
                          ).replaceFirst('{distance}', tr(context, label)),
                          style: theme.textTheme.bodySmall,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Icon(Icons.chevron_right, color: theme.colorScheme.primary),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class BusinessSpotlightCarousel extends StatefulWidget {
  const BusinessSpotlightCarousel({
    super.key,
    required this.shouts,
    required this.onSave,
    required this.onReaction,
  });

  final List<Shout> shouts;
  final ValueChanged<Shout> onSave;
  final Future<void> Function(Shout shout, {required bool like}) onReaction;

  @override
  State<BusinessSpotlightCarousel> createState() =>
      _BusinessSpotlightCarouselState();
}

class _BusinessSpotlightCarouselState extends State<BusinessSpotlightCarousel> {
  static const _rotationInterval = Duration(seconds: 6);
  late final PageController _controller;
  late final int _shuffleSeed;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _shuffleSeed = DateTime.now().microsecondsSinceEpoch;
    _controller = PageController(
      initialPage: widget.shouts.length > 1 ? 1000 : 0,
    );
    _restartTimer();
  }

  @override
  void didUpdateWidget(covariant BusinessSpotlightCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.shouts.length != widget.shouts.length) _restartTimer();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _restartTimer() {
    _timer?.cancel();
    if (widget.shouts.length < 2) return;
    _timer = Timer.periodic(_rotationInterval, (_) {
      if (!mounted || !_controller.hasClients) return;
      _controller.nextPage(
        duration: const Duration(milliseconds: 450),
        curve: Curves.easeInOut,
      );
    });
  }

  @override
  Widget build(BuildContext context) => PageView.builder(
    controller: _controller,
    onPageChanged: (_) => _restartTimer(),
    itemBuilder: (context, index) {
      final length = widget.shouts.length;
      final cycle = index ~/ length;
      final position = index % length;
      final shout = shuffledPromotionCycle(
        widget.shouts,
        cycle,
        _shuffleSeed,
      )[position];
      return Padding(
        padding: const EdgeInsets.fromLTRB(12, 6, 12, 8),
        child: BusinessSpotlightCard(
          shout: shout,
          onSave: () => widget.onSave(shout),
          onReaction: (like) => widget.onReaction(shout, like: like),
        ),
      );
    },
  );
}

class SpotlightHeaderDelegate extends SliverPersistentHeaderDelegate {
  const SpotlightHeaderDelegate({required this.child});

  final Widget child;

  @override
  double get minExtent => 140;

  @override
  double get maxExtent => 140;

  @override
  Widget build(
    BuildContext context,
    double shrinkOffset,
    bool overlapsContent,
  ) {
    return Material(
      color: Theme.of(context).scaffoldBackgroundColor,
      elevation: overlapsContent ? 3 : 0,
      child: child,
    );
  }

  @override
  bool shouldRebuild(covariant SpotlightHeaderDelegate oldDelegate) =>
      oldDelegate.child != child;
}
