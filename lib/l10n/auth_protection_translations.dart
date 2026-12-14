// en, de, pl, sk, uk, vi, it, fr, eo. Never substitute credentials into errors.
const authProtectionTranslations = <String, List<String>>{
  'Příliš mnoho pokusů. Počkej chvíli a zkus to znovu.': [
    'Too many attempts. Wait a moment and try again.',
    'Zu viele Versuche. Warte kurz und versuche es erneut.',
    'Zbyt wiele prób. Poczekaj chwilę i spróbuj ponownie.',
    'Príliš veľa pokusov. Chvíľu počkaj a skús to znova.',
    'Забагато спроб. Трохи зачекай і спробуй знову.',
    'Quá nhiều lần thử. Hãy đợi một lát rồi thử lại.',
    'Troppi tentativi. Attendi un momento e riprova.',
    'Trop de tentatives. Patiente un instant puis réessaie.',
    'Tro da provoj. Atendu iom kaj reprovu.',
  ],
  'Bezpečnostní ověření se nepodařilo. Zkus to později.': [
    'Security verification failed. Try again later.',
    'Die Sicherheitsprüfung ist fehlgeschlagen. Versuche es später erneut.',
    'Weryfikacja bezpieczeństwa nie powiodła się. Spróbuj później.',
    'Bezpečnostné overenie sa nepodarilo. Skús to neskôr.',
    'Перевірка безпеки не вдалася. Спробуй пізніше.',
    'Xác minh bảo mật không thành công. Hãy thử lại sau.',
    'Verifica di sicurezza non riuscita. Riprova più tardi.',
    'La vérification de sécurité a échoué. Réessaie plus tard.',
    'Sekureca kontrolo malsukcesis. Reprovu poste.',
  ],
  'Připojení k ověřovací službě selhalo. Zkontroluj internet.': [
    'Could not connect to the authentication service. Check your internet connection.',
    'Keine Verbindung zum Anmeldedienst. Prüfe deine Internetverbindung.',
    'Nie udało się połączyć z usługą uwierzytelniania. Sprawdź internet.',
    'Pripojenie k overovacej službe zlyhalo. Skontroluj internet.',
    'Не вдалося підключитися до служби автентифікації. Перевір інтернет.',
    'Không thể kết nối dịch vụ xác thực. Hãy kiểm tra kết nối internet.',
    'Impossibile connettersi al servizio di autenticazione. Controlla la connessione internet.',
    'Connexion au service d’authentification impossible. Vérifie ta connexion internet.',
    'Ne eblis konekti al la aŭtentikiga servo. Kontrolu vian retkonekton.',
  ],
  'Předchozí požadavek se ještě zpracovává. Počkej prosím.': [
    'The previous request is still being processed. Please wait.',
    'Die vorherige Anfrage wird noch verarbeitet. Bitte warte.',
    'Poprzednie żądanie jest nadal przetwarzane. Poczekaj.',
    'Predchádzajúca požiadavka sa ešte spracúva. Prosím, počkaj.',
    'Попередній запит ще обробляється. Зачекай, будь ласка.',
    'Yêu cầu trước vẫn đang được xử lý. Vui lòng đợi.',
    'La richiesta precedente è ancora in elaborazione. Attendi.',
    'La demande précédente est toujours en cours. Merci de patienter.',
    'La antaŭa peto ankoraŭ estas traktata. Bonvolu atendi.',
  ],
  'Výsledek registrace zatím není potvrzený. Zkontroluj přihlášení nebo obnov heslo.': [
    'Registration has not been confirmed yet. Check sign-in or reset your password.',
    'Die Registrierung ist noch nicht bestätigt. Prüfe die Anmeldung oder setze dein Passwort zurück.',
    'Rejestracja nie została jeszcze potwierdzona. Sprawdź logowanie lub zresetuj hasło.',
    'Výsledok registrácie zatiaľ nie je potvrdený. Skontroluj prihlásenie alebo obnov heslo.',
    'Реєстрацію ще не підтверджено. Перевір вхід або скинь пароль.',
    'Chưa xác nhận được kết quả đăng ký. Hãy kiểm tra đăng nhập hoặc đặt lại mật khẩu.',
    'La registrazione non è ancora confermata. Verifica l’accesso o reimposta la password.',
    'L’inscription n’est pas encore confirmée. Vérifie la connexion ou réinitialise ton mot de passe.',
    'La registriĝo ankoraŭ ne estas konfirmita. Kontrolu ensaluton aŭ restarigu la pasvorton.',
  ],
};

String? authProtectionTranslation(String language, String key) {
  final index = const [
    'en',
    'de',
    'pl',
    'sk',
    'uk',
    'vi',
    'it',
    'fr',
    'eo',
  ].indexOf(language);
  return index < 0 ? null : authProtectionTranslations[key]?[index];
}
