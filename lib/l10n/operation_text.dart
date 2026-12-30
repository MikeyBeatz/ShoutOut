import 'package:cloud_functions/cloud_functions.dart';
import 'additional_translations.dart';
import '../business_premium_text.dart';

/// Only the content creation refusal from requireActor, with or without the
/// callable's HTTP status suffix. Other denials keep their existing messages.
String? contentCreationRestrictionText(Object? error, String languageCode) {
  const reason = 'Content creation is temporarily restricted.';
  if (error is! FirebaseFunctionsException ||
      error.code != 'permission-denied' ||
      (error.message != reason && error.message != '$reason [403]')) {
    return null;
  }
  return _contentCreationRestriction[languageCode] ??
      _contentCreationRestriction['cs']!;
}

const _contentCreationRestriction = {
  'cs': 'Tvorba Shoutů, komentářů a soukromých odpovědí je dočasně omezená.',
  'en':
      'Creating Shouts, comments and private replies is temporarily restricted.',
  'de':
      'Das Erstellen von Shouts, Kommentaren und privaten Antworten ist vorübergehend eingeschränkt.',
  'pl':
      'Tworzenie Shoutów, komentarzy i prywatnych odpowiedzi jest tymczasowo ograniczone.',
  'sk':
      'Tvorba Shoutov, komentárov a súkromných odpovedí je dočasne obmedzená.',
  'uk':
      'Створення Shout, коментарів і приватних відповідей тимчасово обмежено.',
  'vi': 'Việc tạo Shout, bình luận và phản hồi riêng tư tạm thời bị hạn chế.',
  'it':
      'La creazione di Shout, commenti e risposte private è temporaneamente limitata.',
  'fr':
      'La création de Shouts, de commentaires et de réponses privées est temporairement limitée.',
  'eo':
      'Kreado de Shout, komentoj kaj privataj respondoj estas provizore limigita.',
};

/// Accept only the known callable reasons and its observed HTTP 429 wrapper.
String? publicationRateFailureCode(Object? error) {
  const reasons = {
    'rate-shout-cooldown',
    'rate-shout-branch-cooldown',
    'rate-shout-branch-daily-limit',
    'rate-shout-daily-limit',
  };
  if (error is StateError) {
    return reasons.contains(error.message) ? error.message.toString() : null;
  }
  if (error is! FirebaseFunctionsException ||
      error.code != 'resource-exhausted') {
    return null;
  }
  for (final reason in reasons) {
    if (error.message == reason || error.message == '$reason [429]') {
      return reason;
    }
  }
  return null;
}

String? publicationRateLimitText(
  Object? error,
  String languageCode, {
  bool legacyBusiness = false,
}) {
  final reason = publicationRateFailureCode(error);
  if (reason == 'rate-shout-branch-cooldown') {
    return premiumText('branchCooldown', languageCode);
  }
  if (reason == 'rate-shout-branch-daily-limit') {
    return premiumText('branchDailyLimit', languageCode);
  }
  final message = switch (reason) {
    'rate-shout-cooldown' =>
      legacyBusiness
          ? 'Před dalším Shoutem počkejte jednu sekundu.'
          : 'Mezi dvěma Shouty je potřeba počkat alespoň 2 minuty.',
    'rate-shout-daily-limit' =>
      legacyBusiness
          ? 'Byl dosažen denní limit Business účtu.'
          : 'Byl dosažen denní limit 50 Shoutů.',
    _ => null,
  };
  return message == null
      ? null
      : additionalTranslation(languageCode, message) ?? message;
}

/// A definitive Business promotion refusal, distinct from other quota errors.
/// Presenting it never replaces the caller's draft or immutable request.
String? businessPromoLimitText(Object? error, String languageCode) {
  if (error is! FirebaseFunctionsException ||
      error.code != 'resource-exhausted' ||
      !{
        'business-promo-active-limit',
        'business-promo-active-limit [429]',
      }.contains(error.message)) {
    return null;
  }
  const message =
      'Firma může současně propagovat nejvýše 2 Shouty napříč všemi pobočkami. Počkejte, až některý skončí, nebo ho odstraňte.';
  return additionalTranslation(languageCode, message) ?? message;
}

/// Recovery instruction for an expired immutable request; never suggest an
/// automatic replacement operation when the original outcome is uncertain.
String? expiredOperationText(Object? error, String languageCode) {
  if (error is! FirebaseFunctionsException ||
      error.code != 'failed-precondition' ||
      !{
        'operation-expired',
        'operation-key-upgrade-required',
      }.contains(error.message)) {
    return null;
  }
  return additionalTranslation(languageCode, _expired['cs']!) ??
      _expired[languageCode] ??
      _expired['cs']!;
}

const _expired = {
  'cs':
      'Tento pokus vypršel. Obnov aplikaci a zkontroluj, zda se akce provedla.',
  'en':
      'This attempt has expired. Reload the app and check whether the action completed.',
  'de':
      'Dieser Versuch ist abgelaufen. Lade die App neu und prüfe, ob die Aktion ausgeführt wurde.',
  'pl':
      'Ta próba wygasła. Odśwież aplikację i sprawdź, czy działanie zostało wykonane.',
  'sk':
      'Tento pokus vypršal. Obnov aplikáciu a skontroluj, či sa akcia vykonala.',
  'uk':
      'Термін цієї спроби минув. Перезавантаж застосунок і перевір, чи дію виконано.',
  'vi':
      'Lần thử này đã hết hạn. Hãy tải lại ứng dụng và kiểm tra xem thao tác đã hoàn tất chưa.',
};
