part of '../main.dart';

enum FeedOrder { nearest, popular, endingSoon, followed }

extension FeedOrderLabels on FeedOrder {
  String get label => switch (this) {
    FeedOrder.nearest => 'Nejblíž',
    FeedOrder.popular => 'Top',
    FeedOrder.endingSoon => 'Končící',
    FeedOrder.followed => 'Sledované',
  };
}

enum ShoutStatus { active, expired, deleted }

const _expiredShoutRetention = Duration(days: 7);

List<int> businessDurationHourOptions(bool extended) => [
  ...List.generate(25, (index) => index),
  if (extended) ...[48, 72, 96, 120, 144, 168],
];

List<T> shuffledPromotionCycle<T>(List<T> values, int cycle, int seed) {
  final result = List<T>.of(values);
  if (result.length < 2) return result;
  var state = (seed ^ (cycle * 0x45d9f3b)) & 0x7fffffff;
  for (var index = result.length - 1; index > 0; index--) {
    state = (1103515245 * state + 12345) & 0x7fffffff;
    final swapIndex = state % (index + 1);
    final value = result[index];
    result[index] = result[swapIndex];
    result[swapIndex] = value;
  }
  return result;
}

class Shout {
  Shout({
    required this.id,
    this.feedRead,
    this.authorId = '',
    required this.author,
    required this.title,
    required this.text,
    required this.categories,
    required this._distanceKm,
    required this.createdAt,
    num? feedCreatedAtMillis,
    required this.expiresAt,
    this.publicUntil,
    this.likes = 0,
    this.dislikes = 0,
    this.comments = 0,
    this.saves = 0,
    this.status = ShoutStatus.active,
    this.geography = const ShoutGeography(geohash: ''),
    this.authorAvatarStyle = AvatarStyle.fallback,
    this.businessLocationId,
    this.businessAuthorFormat,
    this.businessHighlighted = false,
    this.businessSpotlight = false,
    this.businessExtendedDuration = false,
    this.readOnlyHistory = false,
    this.historyUntil,
  }) : feedCreatedAtMillis =
           feedCreatedAtMillis ?? createdAt.microsecondsSinceEpoch / 1000;

  factory Shout.fromDocument(
    DocumentSnapshot<Map<String, dynamic>> document, {
    double? distanceKm,
  }) {
    return Shout.fromData(
      document.id,
      document.data()!,
      distanceKm: distanceKm,
    );
  }

  factory Shout.fromData(
    String id,
    Map<String, dynamic> data, {
    double? distanceKm,
    bool? feedRead,
    num? feedCreatedAtMillis,
  }) {
    if (data['schemaVersion'] == 1 &&
        data['contentPurged'] == true &&
        data['status'] == 'deleted') {
      final epoch = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
      return Shout(
        id: id,
        author: '',
        title: '',
        text: '',
        categories: const [],
        distanceKm: null,
        createdAt: epoch,
        expiresAt: epoch,
        status: ShoutStatus.deleted,
      );
    }
    return Shout(
      id: id,
      feedRead: feedRead,
      feedCreatedAtMillis: feedCreatedAtMillis,
      authorId: data['authorId'] as String,
      author: data['authorNickname'] as String,
      title: data['title'] as String,
      text: data['text'] as String,
      categories: List<String>.from(data['categories'] as List),
      distanceKm: distanceKm,
      createdAt: (data['createdAt'] as Timestamp).toDate(),
      expiresAt: (data['expiresAt'] as Timestamp).toDate(),
      publicUntil: (data['publicUntil'] as Timestamp?)?.toDate(),
      likes: data['likesCount'] as int? ?? 0,
      dislikes: data['dislikesCount'] as int? ?? 0,
      comments: data['commentsCount'] as int? ?? 0,
      saves: data['savesCount'] as int? ?? 0,
      status: switch (data['status']) {
        'deleted' => ShoutStatus.deleted,
        'expired' => ShoutStatus.expired,
        _ => ShoutStatus.active,
      },
      geography: ShoutGeography.fromData({
        ...?data['geography'] as Map<String, dynamic>?,
        'geohash': data['geohash'],
      }),
      authorAvatarStyle: AvatarStyle.fromProfile(data),
      businessLocationId: data['businessLocationId'] as String?,
      businessAuthorFormat: data['businessAuthorFormat'] as String?,
      businessHighlighted:
          data['businessHighlighted'] == true ||
          data['businessPromotion'] == 'highlighted',
      businessSpotlight:
          data['businessSpotlight'] == true ||
          data['businessPromotion'] == 'spotlight',
      businessExtendedDuration: data['businessExtendedDuration'] == true,
      readOnlyHistory: data['readOnlyHistory'] == true,
      historyUntil: data['historyUntil'] is Timestamp
          ? (data['historyUntil'] as Timestamp).toDate()
          : null,
    );
  }
  final String id;
  // Frozen server selection group, independent of live reading.
  final bool? feedRead;
  final String authorId;
  final String author;
  final String title;
  final String text;
  final List<String> categories;
  // Keep the existing sort/filter fallback separate from a measured zero.
  double? _distanceKm;
  double get distanceKm => _distanceKm ?? 0;
  set distanceKm(double value) => _distanceKm = value;
  final DateTime createdAt;
  // Preserve the server's sub-millisecond tie-break key through display decode.
  final num feedCreatedAtMillis;
  final DateTime expiresAt;
  final DateTime? publicUntil;
  DateTime get publicDeadline =>
      publicUntil?.isBefore(expiresAt) == true ? publicUntil! : expiresAt;
  int likes;
  int dislikes;
  int comments;
  int saves;
  bool isSaved = false;
  bool isLiked = false;
  bool isDisliked = false;
  ShoutStatus status;
  final ShoutGeography geography;
  final AvatarStyle authorAvatarStyle;
  final String? businessLocationId;
  final String? businessAuthorFormat;
  final bool businessHighlighted;
  final bool businessSpotlight;
  final bool businessExtendedDuration;
  final bool readOnlyHistory;
  final DateTime? historyUntil;
  String displayedAuthor(String currentProfileNickname) {
    if (businessLocationId == null) return currentProfileNickname;
    if (businessAuthorFormat == 'branch') return author;
    final legacySeparator = author.indexOf(' – ');
    return legacySeparator < 0 ? author : author.substring(legacySeparator + 3);
  }

  ShoutStatus get effectiveStatus {
    if (status != ShoutStatus.active) return status;
    return publicDeadline.isAfter(DateTime.now())
        ? ShoutStatus.active
        : ShoutStatus.expired;
  }

  bool get isActive =>
      !readOnlyHistory && effectiveStatus == ShoutStatus.active;

  bool get isActiveSpotlightWithinRange =>
      businessSpotlight && isActive && distanceKm <= 20;

  bool get isExpiredBeyondRetention => readOnlyHistory
      ? historyUntil?.isAfter(DateTime.now()) != true
      : effectiveStatus == ShoutStatus.expired &&
            DateTime.now().isAfter(expiresAt.add(_expiredShoutRetention));

  bool get isRetainedExpired => readOnlyHistory
      ? historyUntil?.isAfter(DateTime.now()) == true
      : effectiveStatus == ShoutStatus.expired && !isExpiredBeyondRetention;

  int get reactionCount => likes + dislikes;
  double get dislikeRatio => reactionCount == 0 ? 0 : dislikes / reactionCount;
  bool get isLowRated => reactionCount >= 10 && dislikeRatio >= .7;
  bool get isHiddenByRating => reactionCount >= 50 && dislikeRatio >= .8;
  String? get distanceLabel {
    final km = _distanceKm;
    if (km == null) return null;
    if (km < .1) return 'V okolí';
    return km < 1
        ? '${(km * 1000).round()} m'
        : '${km.toStringAsFixed(1).replaceAll('.0', '')} km';
  }

  String createdDateLabel(BuildContext context) =>
      MaterialLocalizations.of(context).formatMediumDate(createdAt.toLocal());

  String expiryLabel(BuildContext context) {
    final difference = expiresAt.difference(DateTime.now());
    if (!difference.isNegative) {
      return switch (Localizations.localeOf(context).languageCode) {
        'it' => 'scade tra ${localizedDurationLabel(context, difference)}',
        'fr' => 'expire dans ${localizedDurationLabel(context, difference)}',
        'eo' => 'finiĝos post ${localizedDurationLabel(context, difference)}',
        'en' => 'ending in ${localizedDurationLabel(context, difference)}',
        'de' => 'endet in ${localizedDurationLabel(context, difference)}',
        'pl' => 'wygasa za ${localizedDurationLabel(context, difference)}',
        'sk' => 'končí o ${localizedDurationLabel(context, difference)}',
        'uk' =>
          'завершується через ${localizedDurationLabel(context, difference)}',
        'vi' => 'kết thúc sau ${localizedDurationLabel(context, difference)}',
        _ => 'končí za ${localizedDurationLabel(context, difference)}',
      };
    }
    final past = localizedDurationLabel(context, difference.abs());
    return switch (Localizations.localeOf(context).languageCode) {
      'it' => 'scaduto da $past',
      'fr' => 'expiré depuis $past',
      'eo' => 'eksvalidiĝis antaŭ $past',
      'en' => 'expired $past ago',
      'de' => 'vor $past abgelaufen',
      'pl' => 'wygasł $past temu',
      'sk' => 'platnosť vypršala pred $past',
      'uk' => 'термін дії минув $past тому',
      'vi' => 'đã hết hạn $past trước',
      _ => 'expiroval před $past',
    };
  }
}

String titleWithInitialCapital(String value) {
  final title = value.trim();
  if (title.isEmpty) return title;
  final firstRune = title.runes.first;
  final firstCharacter = String.fromCharCode(firstRune);
  final uppercase = firstCharacter.toUpperCase();
  if (uppercase == firstCharacter) return title;
  return '$uppercase${title.substring(firstCharacter.length)}';
}

String localizedDurationLabel(BuildContext context, Duration duration) {
  final language = Localizations.localeOf(context).languageCode;
  final (hours, minutes) = switch (language) {
    'de' => ('Std.', 'Min.'),
    'pl' => ('godz.', 'min'),
    'uk' => ('год', 'хв'),
    'vi' => ('giờ', 'phút'),
    _ => ('h', 'min'),
  };
  final days = durationDayUnit(language, duration.inDays);
  if (duration.inDays >= 1) {
    final remainingHours = duration.inHours.remainder(24);
    return remainingHours == 0
        ? '${duration.inDays} $days'
        : '${duration.inDays} $days $remainingHours $hours';
  }
  if (duration.inHours >= 1 && duration.inMinutes.remainder(60) > 0) {
    return '${duration.inHours} $hours ${duration.inMinutes.remainder(60)} $minutes';
  }
  if (duration.inHours >= 1) return '${duration.inHours} $hours';
  return '${duration.inMinutes} $minutes';
}

const shoutCategories = <String>[
  'Událost',
  'Dotaz',
  'Nabídka',
  'Pomoc',
  'Ztráty a nálezy',
  'Tip',
  'Doprava',
  'Diskuze',
  'Varování!',
  'Ostatní',
];

const shoutCategoryEmoji = <String, String>{
  'Událost': '🎉',
  'Dotaz': '❓',
  'Nabídka': '🏷',
  'Pomoc': '🤝',
  'Ztráty a nálezy': '🔑',
  'Tip': '💡',
  'Doprava': '🚗',
  'Diskuze': '💬',
  'Varování!': '⚠',
  'Ostatní': '•••',
};

String shoutCategoryLabel(BuildContext context, String category) {
  final emoji = shoutCategoryEmoji[category];
  final label = tr(context, category);
  return emoji == null ? label : '$emoji $label';
}
