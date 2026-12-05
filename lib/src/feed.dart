part of '../main.dart';

class FeedFilters {
  String? selectedCategory;
  double radius = 50;
  FeedOrder order = FeedOrder.nearest;

  double get searchRadius => radius;

  FeedFilters copy() => FeedFilters()
    ..radius = radius
    ..order = order
    ..selectedCategory = selectedCategory;
}

const feedRadiusOptions = [1, 3, 5, 10, 20, 50];

/// Apply at a new feed snapshot, not when personal read state changes mid-scroll.
List<Shout> orderedFeedShouts(
  Iterable<Shout> input,
  FeedOrder order, {
  Set<String> followedUserIds = const {},
  Set<String> readIds = const {},
}) {
  final result = input.toList();
  result.sort((a, b) {
    if (order == FeedOrder.popular) {
      final ratingGroup = (a.isLowRated ? 1 : 0).compareTo(
        b.isLowRated ? 1 : 0,
      );
      if (ratingGroup != 0) return ratingGroup;
    }
    if (order == FeedOrder.nearest) {
      final readGroup = (readIds.contains(a.id) ? 1 : 0).compareTo(
        readIds.contains(b.id) ? 1 : 0,
      );
      if (readGroup != 0) return readGroup;
    }
    final primary = switch (order) {
      FeedOrder.nearest => a.distanceKm.compareTo(b.distanceKm),
      FeedOrder.popular => b.likes.compareTo(a.likes),
      FeedOrder.endingSoon => a.expiresAt.compareTo(b.expiresAt),
      FeedOrder.followed => () {
        final followed = (followedUserIds.contains(b.authorId) ? 1 : 0)
            .compareTo(followedUserIds.contains(a.authorId) ? 1 : 0);
        return followed != 0 ? followed : a.distanceKm.compareTo(b.distanceKm);
      }(),
    };
    if (primary != 0) return primary;
    final created = b.createdAt.compareTo(a.createdAt);
    return created != 0 ? created : a.id.compareTo(b.id);
  });
  return result;
}

class FeedPage extends StatefulWidget {
  const FeedPage({
    super.key,
    required this.shouts,
    required this.isLoading,
    required this.onSave,
    required this.onReaction,
    required this.onNotifications,
    required this.filters,
    required this.followedUserIds,
    this.spatial,
    this.promotionShouts,
    this.showNotifications = true,
    this.publishedShout,
    this.onPublishedUnavailable,
  });

  final List<Shout> shouts;
  final bool isLoading;
  final ValueChanged<Shout> onSave;
  final Future<void> Function(Shout shout, {required bool like}) onReaction;
  final VoidCallback onNotifications;
  final FeedFilters filters;
  final Set<String> followedUserIds;
  final SpatialFeedPresentation? spatial;
  final List<Shout>? promotionShouts;
  final bool showNotifications;
  final Shout? publishedShout;
  final ValueChanged<String>? onPublishedUnavailable;

  @override
  State<FeedPage> createState() => _FeedPageState();
}

class _CompactFilterDropdown<T> extends StatelessWidget {
  const _CompactFilterDropdown({
    required this.value,
    required this.items,
    required this.onChanged,
    required this.hint,
    required this.prefixIcon,
    required this.style,
    required this.hintStyle,
    required this.menuWidth,
    this.selectedItemBuilder,
  });

  final T value;
  final List<DropdownMenuItem<T>> items;
  final ValueChanged<T?> onChanged;
  final String hint;
  final IconData prefixIcon;
  final TextStyle style;
  final TextStyle hintStyle;
  final double menuWidth;
  final DropdownButtonBuilder? selectedItemBuilder;

  @override
  Widget build(BuildContext context) {
    return InputDecorator(
      isEmpty: false,
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: hintStyle,
        prefixIcon: Icon(prefixIcon, color: _shoutPrimary, size: 18),
        prefixIconConstraints: const BoxConstraints(minWidth: 26),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide.none,
        ),
        filled: true,
        fillColor: Theme.of(context).colorScheme.surface,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 5, vertical: 8),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<T>(
          value: value,
          items: items,
          selectedItemBuilder: selectedItemBuilder,
          onChanged: onChanged,
          isExpanded: true,
          isDense: true,
          itemHeight: 48,
          menuWidth: menuWidth,
          borderRadius: BorderRadius.circular(14),
          dropdownColor: Theme.of(context).colorScheme.surface,
          iconSize: 20,
          alignment: AlignmentDirectional.center,
          style: style,
        ),
      ),
    );
  }
}

class _FeedPageState extends State<FeedPage> {
  final _localScroll = ScrollController();
  @override
  void dispose() {
    _localScroll.dispose();
    super.dispose();
  }

  final _cardAnchors = <String, GlobalKey>{};
  int _anchorRevision = 0;
  int _publicationLayoutRevision = 0;

  Widget _feedScroll(List<Widget> slivers, List<Shout> shouts) {
    final spatial = widget.spatial;
    if (spatial == null || !spatial.movementEnabled) {
      return CustomScrollView(
        controller: spatial?.scrollController ?? _localScroll,
        clipBehavior: Clip.none,
        slivers: slivers,
      );
    }
    final index = slivers.indexWhere(
      (sliver) => sliver.key == const ValueKey('feed-main-cards'),
    );
    final positions = {for (var i = 0; i < shouts.length; i++) shouts[i].id: i};
    return FeedMovementView<Shout>(
      onVisibleItem: spatial.ensureCoverage,
      items: shouts,
      idOf: (shout) => shout.id,
      revision: spatial.movementRevision,
      refreshRevision: spatial.refreshRevision + _publicationLayoutRevision,
      controller: spatial.scrollController,
      clipBehavior: Clip.none,
      leadingSlivers: index < 0 ? slivers : slivers.take(index).toList(),
      trailingSlivers: index < 0 ? const [] : slivers.skip(index + 1).toList(),
      card: (shout) {
        final i = positions[shout.id]!;
        return Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (shout.feedRead == true &&
                  (i == 0 || shouts[i - 1].feedRead != true))
                Padding(
                  key: const ValueKey('feed-read-separator'),
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  child: Row(
                    children: [
                      const Expanded(child: Divider()),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: Text(tr(context, 'Přečtené')),
                      ),
                      const Expanded(child: Divider()),
                    ],
                  ),
                ),
              spatial.card(shout),
            ],
          ),
        );
      },
    );
  }

  @override
  void didUpdateWidget(covariant FeedPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.publishedShout != null &&
        oldWidget.publishedShout?.id != widget.publishedShout?.id) {
      ++_publicationLayoutRevision;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        final scroll = widget.spatial?.scrollController ?? _localScroll;
        if (scroll.hasClients) scroll.jumpTo(0);
      });
    }
    final spatial = widget.spatial;
    if (spatial == null || spatial.refreshing || spatial.movementEnabled) {
      return;
    }
    final remaining = widget.shouts.map((shout) => shout.id).toSet();
    if (!oldWidget.shouts.any((shout) => !remaining.contains(shout.id))) return;
    final scroll = spatial.scrollController;
    if (!scroll.hasClients) return;
    final viewport = context.findRenderObject();
    final top = viewport is RenderBox
        ? viewport.localToGlobal(Offset.zero).dy
        : 0.0;
    GlobalKey? anchor;
    double? before;
    for (final shout in oldWidget.shouts) {
      if (!remaining.contains(shout.id)) continue;
      final key = _cardAnchors[shout.id];
      final box = key?.currentContext?.findRenderObject();
      if (box is! RenderBox || !box.attached || !box.hasSize) continue;
      final y = box.localToGlobal(Offset.zero).dy;
      if (y + box.size.height > top) {
        anchor = key;
        before = y;
        break;
      }
    }
    final revision = ++_anchorRevision;
    final oldOffset = scroll.offset;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted ||
          revision != _anchorRevision ||
          !scroll.hasClients ||
          spatial.refreshing) {
        return;
      }
      final box = anchor?.currentContext?.findRenderObject();
      if (before != null && box is RenderBox && box.attached) {
        // Respect a user's concurrent scroll instead of dragging it back.
        if ((scroll.offset - oldOffset).abs() < 1) {
          final delta = box.localToGlobal(Offset.zero).dy - before;
          final target = (scroll.offset + delta).clamp(
            scroll.position.minScrollExtent,
            scroll.position.maxScrollExtent,
          );
          if ((target - scroll.offset).abs() > .5) scroll.jumpTo(target);
        }
      }
      _cardAnchors.removeWhere((id, _) => !remaining.contains(id));
    });
  }

  void _changeFilters(void Function(FeedFilters) change) {
    final spatial = widget.spatial;
    if (spatial == null) {
      setState(() => change(widget.filters));
      return;
    }
    final next = widget.filters.copy();
    change(next);
    spatial.changeFilters(next);
  }

  double _categoryMenuWidth(BuildContext context, TextStyle style) {
    var widest = 0.0;
    for (final category in ['Vše', ...shoutCategories]) {
      final painter = TextPainter(
        text: TextSpan(
          text: category == 'Vše'
              ? tr(context, category)
              : shoutCategoryLabel(context, category),
          style: style,
        ),
        textDirection: Directionality.of(context),
        maxLines: 1,
      )..layout();
      if (painter.width > widest) widest = painter.width;
    }
    return (widest + 32).clamp(112.0, 168.0);
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final filterValueStyle = TextStyle(
      fontSize: 12,
      fontWeight: FontWeight.w600,
      color: colors.onSurface,
    );
    final filterLabelStyle = TextStyle(
      fontSize: 10,
      color: colors.onSurfaceVariant,
    );
    final filteredShouts = widget.spatial != null
        ? widget.shouts
        : orderedFeedShouts(
            widget.shouts.where((shout) {
              return shout.distanceKm <= widget.filters.radius &&
                  (widget.filters.selectedCategory == null ||
                      shout.categories.contains(
                        widget.filters.selectedCategory,
                      ));
            }),
            widget.filters.order,
            followedUserIds: widget.followedUserIds,
          );
    final published = widget.publishedShout;
    final spotlightShouts = (widget.promotionShouts ?? widget.shouts)
        .where(
          (shout) =>
              shout.id != published?.id && shout.isActiveSpotlightWithinRange,
        )
        .toList();
    final visibleFeedShouts = filteredShouts
        .where(
          (shout) =>
              shout.id != published?.id &&
              (!shout.businessSpotlight || shout.businessHighlighted),
        )
        .toList();
    final shouts = visibleFeedShouts;
    final childIndices = {
      for (var i = 0; i < shouts.length; i++) shouts[i].id: i * 2,
    };
    _cardAnchors.removeWhere((id, _) => !childIndices.containsKey(id));

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value:
          (Theme.of(context).brightness == Brightness.dark
                  ? SystemUiOverlayStyle.light
                  : SystemUiOverlayStyle.dark)
              .copyWith(
                statusBarColor: Colors.transparent,
                systemNavigationBarColor: Theme.of(context).colorScheme.surface,
              ),
      child: NotificationListener<ScrollNotification>(
        onNotification: (notification) {
          final spatial = widget.spatial;
          if (spatial != null &&
              spatial.hasMore &&
              !spatial.refreshing &&
              !spatial.loadingMore &&
              notification.depth == 0 &&
              notification.metrics.axis == Axis.vertical) {
            final metrics = notification.metrics;
            if (metrics.extentAfter <= metrics.viewportDimension * 2) {
              spatial.prefetch();
            }
            if (metrics.extentAfter <= metrics.viewportDimension / 2) {
              spatial.loadMore();
            }
          }
          return false;
        },
        child: _feedScroll([
          SliverToBoxAdapter(
            child: Stack(
              children: [
                Padding(
                  padding: const EdgeInsets.only(bottom: 18),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Color(0xFF1496A8),
                          _shoutPrimary,
                          _shoutPrimaryDark,
                        ],
                        stops: [0, .4, 1],
                      ),
                    ),
                    child: SafeArea(
                      bottom: false,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(20, 6, 20, 28),
                        child: Column(
                          children: [
                            Stack(
                              alignment: Alignment.center,
                              children: [
                                Align(
                                  alignment: Alignment.centerLeft,
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Image.asset(
                                        'assets/branding/feed_mark.png',
                                        width: 44,
                                        height: 44,
                                        fit: BoxFit.contain,
                                        cacheWidth: 160,
                                        filterQuality: FilterQuality.high,
                                        semanticLabel: 'ShoutOut',
                                      ),
                                      SizedBox(width: 7),
                                      Text(
                                        'ShoutOut',
                                        style: TextStyle(
                                          fontFamily: 'Urbanist',
                                          fontWeight: FontWeight.w500,
                                          fontSize: 28,
                                          letterSpacing: -.8,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                if (widget.showNotifications)
                                  Align(
                                    alignment: Alignment.centerRight,
                                    child: NotificationBellButton(
                                      onPressed: widget.onNotifications,
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Divider(
                              height: 1,
                              color: Colors.white.withValues(alpha: .2),
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  flex: 4,
                                  child: _CompactFilterDropdown<double>(
                                    value: widget.filters.radius,
                                    menuWidth: 200,
                                    hint: tr(context, 'Vzdálenost'),
                                    prefixIcon: Icons.location_on_outlined,
                                    style: filterValueStyle,
                                    hintStyle: filterLabelStyle,
                                    items: [
                                      ...feedRadiusOptions.map(
                                        (value) => DropdownMenuItem(
                                          value: value.toDouble(),
                                          child: Center(
                                            child: Text(
                                              trArgs(context, '{value0} km', {
                                                'value0': value,
                                              }),
                                              style: filterValueStyle,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                    selectedItemBuilder: (context) => [
                                      for (final radius in feedRadiusOptions)
                                        Center(
                                          child: Text(
                                            trArgs(context, '{value0} km', {
                                              'value0': radius,
                                            }),
                                            style: filterValueStyle,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                    ],
                                    onChanged: (value) {
                                      if (value != null) {
                                        _changeFilters((filters) {
                                          filters.radius = value;
                                        });
                                      }
                                    },
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  flex: 4,
                                  child: _CompactFilterDropdown<FeedOrder>(
                                    value: widget.filters.order,
                                    menuWidth: 112,
                                    hint: tr(context, 'Řazení'),
                                    prefixIcon: Icons.schedule_outlined,
                                    style: filterValueStyle,
                                    hintStyle: filterLabelStyle,
                                    selectedItemBuilder: (context) => FeedOrder
                                        .values
                                        .map(
                                          (value) => Center(
                                            child: Text(
                                              tr(context, value.label),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: filterValueStyle,
                                            ),
                                          ),
                                        )
                                        .toList(),
                                    items: FeedOrder.values
                                        .map(
                                          (value) => DropdownMenuItem(
                                            value: value,
                                            child: Center(
                                              child: Text(
                                                tr(context, value.label),
                                                style: filterValueStyle,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                          ),
                                        )
                                        .toList(),
                                    onChanged: (value) {
                                      if (value != null) {
                                        _changeFilters(
                                          (filters) => filters.order = value,
                                        );
                                      }
                                    },
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  flex: 5,
                                  child: _CompactFilterDropdown<String?>(
                                    value: widget.filters.selectedCategory,
                                    menuWidth: _categoryMenuWidth(
                                      context,
                                      filterValueStyle,
                                    ),
                                    hint: tr(context, 'Kategorie'),
                                    prefixIcon: Icons.grid_view_rounded,
                                    style: filterValueStyle,
                                    hintStyle: filterLabelStyle,
                                    items: [
                                      DropdownMenuItem<String?>(
                                        value: null,
                                        child: Center(
                                          child: Text(
                                            tr(context, 'Vše'),
                                            style: filterValueStyle,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                      ),
                                      ...shoutCategories.map(
                                        (category) => DropdownMenuItem<String?>(
                                          value: category,
                                          child: Center(
                                            child: Text(
                                              shoutCategoryLabel(
                                                context,
                                                category,
                                              ),
                                              style: filterValueStyle,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                    onChanged: (value) {
                                      _changeFilters(
                                        (filters) =>
                                            filters.selectedCategory = value,
                                      );
                                      if (value != null) {
                                        completeInteractiveTutorialAction(0);
                                      }
                                    },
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
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: SizedBox(
                    height: 36,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: Theme.of(context).scaffoldBackgroundColor,
                        borderRadius: BorderRadius.vertical(
                          top: Radius.circular(28),
                        ),
                      ),
                    ),
                  ),
                ),
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 24,
                  child: IgnorePointer(
                    child: Container(
                      height: 12,
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [Color(0x40074B57), Colors.transparent],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          if (published != null)
            SliverToBoxAdapter(
              key: const ValueKey('feed-published'),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(
                        publishedFeedLabel(context),
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                    ),
                    widget.spatial?.card(published) ??
                        _SpatialShoutCard(
                          key: ValueKey('published-${published.id}'),
                          shout: published,
                          blocked: false,
                          heightOf: () => null,
                          recordHeight: (_) {},
                          onUnavailable: () =>
                              widget.onPublishedUnavailable?.call(published.id),
                          onSave: () => widget.onSave(published),
                          onReaction: (like) =>
                              widget.onReaction(published, like: like),
                        ),
                  ],
                ),
              ),
            ),
          if (spotlightShouts.isNotEmpty)
            SliverPersistentHeader(
              pinned: true,
              delegate: SpotlightHeaderDelegate(
                child: BusinessSpotlightCarousel(
                  shouts: spotlightShouts,
                  onSave: widget.onSave,
                  onReaction: widget.onReaction,
                ),
              ),
            ),

          if (widget.spatial?.message case final message?)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: Text(
                  tr(context, message),
                  key: const ValueKey('spatial-feed-message'),
                ),
              ),
            ),
          if (!widget.isLoading &&
              widget.spatial != null &&
              widget.filters.order == FeedOrder.nearest &&
              shouts.isNotEmpty &&
              shouts.first.feedRead == true)
            SliverToBoxAdapter(
              child: Padding(
                key: const ValueKey('feed-no-unread'),
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 12,
                ),
                child: Text(tr(context, 'Žádné nepřečtené Shouty')),
              ),
            ),
          if (widget.isLoading)
            const SliverFillRemaining(
              hasScrollBody: false,
              child: Center(child: CircularProgressIndicator()),
            )
          else if (shouts.isEmpty && widget.spatial?.hasMore == true)
            const SliverToBoxAdapter(child: SizedBox(height: 24))
          else if (shouts.isEmpty && widget.spatial?.message != null)
            const SliverToBoxAdapter(child: SizedBox(height: 24))
          else if (shouts.isEmpty && published != null)
            const SliverToBoxAdapter(child: SizedBox(height: 24))
          else if (shouts.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  EmptyState(
                    icon: Icons.location_off_outlined,
                    title: tr(
                      context,
                      'V tomto okolí zatím nejsou žádné shouty.',
                    ),
                  ),
                  if (widget.spatial != null && widget.filters.radius < 50) ...[
                    Text(tr(context, 'Hledat ve větším okolí?')),
                    const SizedBox(height: 12),
                    FilledButton.tonal(
                      key: const ValueKey('feed-expand-radius'),
                      onPressed: widget.spatial!.refreshing
                          ? null
                          : () => _changeFilters((filters) {
                              filters.radius = 50;
                            }),
                      child: Text(tr(context, 'Hledat až do 50 km')),
                    ),
                  ],
                ],
              ),
            )
          else
            SliverPadding(
              key: const ValueKey('feed-main-cards'),
              padding: EdgeInsets.fromLTRB(
                16,
                0,
                16,
                widget.spatial == null ? 180 : 12,
              ),
              sliver: SliverList(
                delegate: SliverChildBuilderDelegate(
                  (context, index) {
                    if (index.isOdd) return const SizedBox(height: 12);
                    final shout = shouts[index ~/ 2];
                    if (widget.spatial case final spatial?) {
                      return KeyedSubtree(
                        key: ValueKey(shout.id),
                        child: Column(
                          key: _cardAnchors.putIfAbsent(
                            shout.id,
                            GlobalKey.new,
                          ),
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (shout.feedRead == true &&
                                (index == 0 ||
                                    shouts[index ~/ 2 - 1].feedRead != true))
                              Padding(
                                key: const ValueKey('feed-read-separator'),
                                padding: const EdgeInsets.symmetric(
                                  vertical: 16,
                                ),
                                child: Row(
                                  children: [
                                    const Expanded(child: Divider()),
                                    Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 12,
                                      ),
                                      child: Text(tr(context, 'Přečtené')),
                                    ),
                                    const Expanded(child: Divider()),
                                  ],
                                ),
                              ),
                            spatial.card(shout),
                          ],
                        ),
                      );
                    }
                    return RatedShoutCard(
                      key: ValueKey(shout.id),
                      shout: shout,
                      onSave: () => widget.onSave(shout),
                      onReaction: (like) =>
                          widget.onReaction(shout, like: like),
                    );
                  },
                  childCount: shouts.length * 2 - 1,
                  findChildIndexCallback: (key) {
                    if (key is! ValueKey<String>) return null;
                    return childIndices[key.value];
                  },
                ),
              ),
            ),
          if (widget.spatial case final spatial?)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 180),
                child: Center(
                  child: spatial.loadingMore
                      ? const CircularProgressIndicator()
                      : spatial.hasMore
                      ? TextButton(
                          key: const ValueKey('spatial-feed-more'),
                          onPressed: spatial.loadMore,
                          child: Text(tr(context, 'Načíst další')),
                        )
                      : const SizedBox.shrink(),
                ),
              ),
            ),
        ], shouts),
      ),
    );
  }
}

class TealSectionHeader extends StatelessWidget {
  const TealSectionHeader({
    super.key,
    required this.title,
    required this.icon,
    required this.onSave,
    required this.onReaction,
    this.controls,
  });

  final String title;
  final IconData icon;
  final ValueChanged<Shout> onSave;
  final Future<void> Function(Shout shout, {required bool like}) onReaction;
  final Widget? controls;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      Padding(
        padding: const EdgeInsets.only(bottom: 18),
        child: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF1496A8), _shoutPrimary, _shoutPrimaryDark],
              stops: [0, .4, 1],
            ),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                6,
                20,
                controls == null ? 20 : 28,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Stack(
                    alignment: Alignment.center,
                    children: [
                      Align(
                        alignment: Alignment.centerLeft,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Transform.rotate(
                              angle: -.14,
                              child: Icon(icon, color: Colors.white, size: 25),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              title,
                              style: const TextStyle(
                                fontFamily: 'Urbanist',
                                color: Colors.white,
                                fontWeight: FontWeight.w500,
                                fontSize: 24,
                                letterSpacing: -.2,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Align(
                        alignment: Alignment.centerRight,
                        child: NotificationBellButton(
                          onPressed: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => NotificationsPage(
                                onSave: onSave,
                                onReaction: onReaction,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Divider(height: 1, color: Colors.white.withValues(alpha: .2)),
                  if (controls != null) ...[
                    const SizedBox(height: 10),
                    controls!,
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
      Positioned(
        left: 0,
        right: 0,
        bottom: 0,
        child: SizedBox(
          height: 36,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: Theme.of(context).scaffoldBackgroundColor,
              borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
            ),
          ),
        ),
      ),
      Positioned(
        left: 0,
        right: 0,
        bottom: 24,
        child: IgnorePointer(
          child: Container(
            height: 12,
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x40074B57), Colors.transparent],
              ),
            ),
          ),
        ),
      ),
    ],
  );
}
