import 'package:intl/intl.dart';

/// Display-only inflection; durations and all server limits stay unchanged.
String durationDayUnit(String language, int days) => switch (language) {
  'cs' => Intl.plural(days, one: 'den', few: 'dny', other: 'dní', locale: 'cs'),
  'sk' => Intl.plural(days, one: 'deň', few: 'dni', other: 'dní', locale: 'sk'),
  'pl' => Intl.plural(days, one: 'dzień', other: 'dni', locale: 'pl'),
  'en' => days == 1 ? 'day' : 'days',
  'de' => days == 1 ? 'Tag' : 'Tagen',
  'it' => days == 1 ? 'giorno' : 'giorni',
  'fr' => days == 1 ? 'jour' : 'jours',
  'eo' => days == 1 ? 'tago' : 'tagoj',
  'uk' => 'дн.',
  'vi' => 'ngày',
  _ => 'days',
};

/// Inflect only the fixed notification template, never actor names or content.
/// The caller handles a single named actor; larger counts may still be `one`
/// (e.g. 21 in Ukrainian) or `few` (e.g. 22 in Polish).
String notificationCountText(
  String language,
  int count,
  String kind, {
  required String many,
  bool dislike = false,
}) {
  final action = dislike ? 'dislike' : 'like';
  final phrases = switch (language) {
    'cs' => <String, String>{
      'reaction': 'uživatelé dali $action tvému Shoutu',
      'commentReaction': 'uživatelé dali $action tvému komentáři',
      'comment': 'uživatelé komentovali tvůj Shout',
      'reply': 'uživatelé odpověděli na tvůj komentář',
      'privateReply': 'uživatelé ti poslali soukromou odpověď',
    },
    'sk' => <String, String>{
      'reaction': 'používatelia dali $action tvojmu Shoutu',
      'commentReaction': 'používatelia dali $action tvojmu komentáru',
      'comment': 'používatelia komentovali tvoj Shout',
      'reply': 'používatelia odpovedali na tvoj komentár',
      'privateReply': 'používatelia ti poslali súkromnú odpoveď',
    },
    'pl' => <String, String>{
      'reaction': dislike
          ? 'użytkownicy nie polubili Twojego Shouta'
          : 'użytkownicy polubili Twojego Shouta',
      'commentReaction': dislike
          ? 'użytkownicy nie polubili Twojego komentarza'
          : 'użytkownicy polubili Twojego komentarza',
      'comment': 'użytkownicy skomentowali Twojego Shouta',
      'reply': 'użytkownicy odpowiedzieli na Twój komentarz',
      'privateReply': 'użytkownicy wysłali Ci prywatną odpowiedź',
    },
    'uk' => <String, String>{
      'reaction': dislike
          ? 'користувачі поставили дизлайк вашому Shout'
          : 'користувачі вподобали ваш Shout',
      'commentReaction': dislike
          ? 'користувачі поставили дизлайк вашому коментарю'
          : 'користувачі вподобали ваш коментар',
      'comment': 'користувачі прокоментували ваш Shout',
      'reply': 'користувачі відповіли на ваш коментар',
      'privateReply': 'користувачі надіслали вам приватну відповідь',
    },
    _ => const <String, String>{},
  };
  final single = language == 'uk'
      ? <String, String>{
          'reaction': dislike
              ? 'користувач поставив дизлайк вашому Shout'
              : 'користувач вподобав ваш Shout',
          'commentReaction': dislike
              ? 'користувач поставив дизлайк вашому коментарю'
              : 'користувач вподобав ваш коментар',
          'comment': 'користувач прокоментував ваш Shout',
          'reply': 'користувач відповів на ваш коментар',
          'privateReply': 'користувач надіслав вам приватну відповідь',
        }
      : const <String, String>{};
  final text = Intl.plural(
    count,
    locale: language,
    one: single[kind] ?? many,
    few: phrases[kind] ?? many,
    other: many,
  );
  return '$count $text';
}
