import 'limited_writes.dart';

const accountReportLanguages = [
  'cs',
  'de',
  'en',
  'eo',
  'fr',
  'it',
  'pl',
  'sk',
  'uk',
  'vi',
];
const accountReportMessages = <String, List<String>>{
  'invalid': [
    'Napiš důvod o délce 3 až 300 znaků.',
    'Gib einen Grund mit 3 bis 300 Zeichen ein.',
    'Enter a reason between 3 and 300 characters.',
    'Skribu kialon kun 3 ĝis 300 signoj.',
    'Saisissez un motif de 3 à 300 caractères.',
    'Inserisci un motivo da 3 a 300 caratteri.',
    'Podaj powód o długości od 3 do 300 znaków.',
    'Napíš dôvod s dĺžkou 3 až 300 znakov.',
    'Укажіть причину довжиною від 3 до 300 символів.',
    'Nhập lý do từ 3 đến 300 ký tự.',
  ],
  'target': [
    'Tento účet už není dostupný pro nahlášení.',
    'Dieses Konto kann nicht mehr gemeldet werden.',
    'This account is no longer available to report.',
    'Ĉi tiu konto ne plu estas raportebla.',
    'Ce compte ne peut plus être signalé.',
    'Questo account non è più disponibile per la segnalazione.',
    'Tego konta nie można już zgłosić.',
    'Tento účet už nie je dostupný na nahlásenie.',
    'На цей обліковий запис більше не можна поскаржитися.',
    'Tài khoản này không còn khả dụng để báo cáo.',
  ],
  'cooldown': [
    'Mezi dvěma hlášeními počkej alespoň 1 minutu.',
    'Warte zwischen zwei Meldungen mindestens 1 Minute.',
    'Wait at least 1 minute between reports.',
    'Atendu almenaŭ 1 minuton inter raportoj.',
    'Attendez au moins 1 minute entre deux signalements.',
    'Attendi almeno 1 minuto tra due segnalazioni.',
    'Odczekaj co najmniej 1 minutę między zgłoszeniami.',
    'Medzi dvoma hláseniami počkaj aspoň 1 minútu.',
    'Зачекайте щонайменше 1 хвилину між скаргами.',
    'Chờ ít nhất 1 phút giữa các báo cáo.',
  ],
  'daily': [
    'Dosáhl jsi společného limitu 20 hlášení za 24 hodin.',
    'Du hast das gemeinsame Limit von 20 Meldungen in 24 Stunden erreicht.',
    'You have reached the shared limit of 20 reports in 24 hours.',
    'Vi atingis la komunan limon de 20 raportoj en 24 horoj.',
    'Vous avez atteint la limite commune de 20 signalements en 24 heures.',
    'Hai raggiunto il limite condiviso di 20 segnalazioni in 24 ore.',
    'Osiągnięto wspólny limit 20 zgłoszeń w ciągu 24 godzin.',
    'Dosiahol si spoločný limit 20 hlásení za 24 hodín.',
    'Ви досягли спільного ліміту 20 скарг за 24 години.',
    'Bạn đã đạt giới hạn chung 20 báo cáo trong 24 giờ.',
  ],
  'account': [
    'Přihlášený účet se změnil. Zavři hlášení a otevři ho znovu.',
    'Das angemeldete Konto hat sich geändert. Schließe die Meldung und öffne sie erneut.',
    'The signed-in account changed. Close the report and open it again.',
    'La ensalutinta konto ŝanĝiĝis. Fermu la raporton kaj remalfermu ĝin.',
    'Le compte connecté a changé. Fermez le signalement et ouvrez-le à nouveau.',
    'L’account connesso è cambiato. Chiudi la segnalazione e riaprila.',
    'Zalogowane konto uległo zmianie. Zamknij zgłoszenie i otwórz je ponownie.',
    'Prihlásený účet sa zmenil. Zavri hlásenie a otvor ho znova.',
    'Обліковий запис змінився. Закрийте скаргу та відкрийте її знову.',
    'Tài khoản đăng nhập đã thay đổi. Đóng báo cáo rồi mở lại.',
  ],
  'failed': [
    'Odeslání hlášení se nepodařilo potvrdit. Důvod zůstal vyplněný; můžeš to zkusit znovu.',
    'Das Senden der Meldung konnte nicht bestätigt werden. Dein Text bleibt erhalten; du kannst es erneut versuchen.',
    'The report could not be confirmed. Your reason is kept; you can try again.',
    'Ne eblis konfirmi la sendon de la raporto. La kialo restas; vi povas reprovi.',
    'L’envoi du signalement n’a pas pu être confirmé. Le motif est conservé ; vous pouvez réessayer.',
    'Non è stato possibile confermare l’invio. Il motivo è conservato; puoi riprovare.',
    'Nie udało się potwierdzić wysłania zgłoszenia. Powód został zachowany; możesz spróbować ponownie.',
    'Odoslanie hlásenia sa nepodarilo potvrdiť. Dôvod zostal vyplnený; môžeš to skúsiť znova.',
    'Не вдалося підтвердити надсилання скарги. Причину збережено; можна спробувати ще раз.',
    'Không thể xác nhận báo cáo đã gửi. Lý do được giữ lại; bạn có thể thử lại.',
  ],
};

String accountReportText(String key, String language) {
  final index = accountReportLanguages.indexOf(language);
  return accountReportMessages[key]![index < 0 ? 2 : index];
}

String accountReportFailureText(Object error, String language) {
  final issue = error is LimitedWriteFailure ? error.issue : null;
  final key = switch (issue) {
    LimitedWriteIssue.invalidReport => 'invalid',
    LimitedWriteIssue.targetUnavailable => 'target',
    LimitedWriteIssue.reportCooldown => 'cooldown',
    LimitedWriteIssue.reportDailyLimit => 'daily',
    LimitedWriteIssue.accountChanged => 'account',
    _ => 'failed',
  };
  return accountReportText(key, language);
}
