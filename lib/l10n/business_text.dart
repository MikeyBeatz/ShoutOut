import 'additional_translations.dart';
import 'package:flutter/widgets.dart';

import 'text.dart';

String businessTr(BuildContext context, String cs) {
  final language = Localizations.localeOf(context).languageCode;
  return additionalTranslation(language, cs) ??
      _translations[cs]?[language] ??
      tr(context, cs);
}

const _translations = <String, Map<String, String>>{
  "Pokyny k posouzení": {
    'en': "Review guidance",
    'de': "Hinweise zur Prüfung",
    'pl': "Wskazówki dotyczące oceny",
    'sk': "Pokyny na posúdenie",
    'uk': "Вказівки щодо розгляду",
    'vi': "Hướng dẫn xét duyệt",
  },
  "Zkontroluj úplnost a soulad údajů. Chybnou nebo neúplnou žádost zamítni s důvodem pro opravu.": {
    'en':
        "Check that the details are complete and consistent. Reject an incorrect or incomplete application with a reason so it can be corrected.",
    'de':
        "Prüfe, ob die Angaben vollständig und stimmig sind. Lehne fehlerhafte oder unvollständige Anträge mit einer Begründung zur Korrektur ab.",
    'pl':
        "Sprawdź kompletność i zgodność danych. Odrzuć błędny lub niepełny wniosek z uzasadnieniem, aby można go było poprawić.",
    'sk':
        "Skontroluj úplnosť a súlad údajov. Chybnú alebo neúplnú žiadosť zamietni s dôvodom na opravu.",
    'uk':
        "Перевір повноту й узгодженість даних. Відхили неправильну або неповну заявку з поясненням для виправлення.",
    'vi':
        "Kiểm tra thông tin đầy đủ và nhất quán. Từ chối đơn sai hoặc thiếu thông tin kèm lý do để người đăng ký sửa lại.",
  },
  "Duplicitní účet neschvaluj. Spor řeš ručně; aktivní účet můžeš pozastavit s důvodem.": {
    'en':
        "Do not approve a duplicate account. Resolve disputes manually; you can suspend an active account with a reason.",
    'de':
        "Genehmige kein doppeltes Konto. Kläre Streitfälle manuell; ein aktives Konto kannst du mit Begründung aussetzen.",
    'pl':
        "Nie zatwierdzaj zduplikowanego konta. Spory rozstrzygaj ręcznie; aktywne konto możesz zawiesić z uzasadnieniem.",
    'sk':
        "Duplicitný účet neschvaľuj. Spor rieš ručne; aktívny účet môžeš pozastaviť s dôvodom.",
    'uk':
        "Не схвалюй дублікат облікового запису. Вирішуй спори вручну; активний обліковий запис можна призупинити із зазначенням причини.",
    'vi':
        "Không phê duyệt tài khoản trùng lặp. Giải quyết tranh chấp thủ công; bạn có thể tạm ngưng tài khoản đang hoạt động kèm lý do.",
  },
  "Firma si volí adresu nebo oblast sama. Fyzickou přítomnost na adrese neověřujeme.": {
    'en':
        "The business chooses its own address or service area. We do not verify physical presence at the address.",
    'de':
        "Das Unternehmen wählt seine Adresse oder sein Tätigkeitsgebiet selbst. Wir prüfen keine physische Anwesenheit an der Adresse.",
    'pl':
        "Firma sama wybiera adres lub obszar działania. Nie weryfikujemy fizycznej obecności pod wskazanym adresem.",
    'sk':
        "Firma si volí adresu alebo oblasť sama. Fyzickú prítomnosť na adrese neoverujeme.",
    'uk':
        "Компанія сама обирає адресу або територію роботи. Ми не перевіряємо фізичну присутність за адресою.",
    'vi':
        "Doanh nghiệp tự chọn địa chỉ hoặc khu vực hoạt động. Chúng tôi không xác minh sự hiện diện thực tế tại địa chỉ đó.",
  },
  'Pobočku se nepodařilo uložit. Zkontrolujte oprávnění účtu a připojení.': {
    'en':
        'The branch could not be saved. Check account permissions and your connection.',
    'de':
        'Die Filiale konnte nicht gespeichert werden. Prüfe die Kontoberechtigungen und deine Verbindung.',
    'pl':
        'Nie udało się zapisać oddziału. Sprawdź uprawnienia konta i połączenie.',
    'sk':
        'Pobočku sa nepodarilo uložiť. Skontrolujte oprávnenia účtu a pripojenie.',
    'uk':
        'Не вдалося зберегти філію. Перевірте дозволи облікового запису та підключення.',
    'vi': 'Không thể lưu chi nhánh. Hãy kiểm tra quyền tài khoản và kết nối.',
  },
  'Nahrát vlastní logo': {
    'en': 'Upload custom logo',
    'de': 'Eigenes Logo hochladen',
    'pl': 'Prześlij własne logo',
    'sk': 'Nahrať vlastné logo',
    'uk': 'Завантажити власний логотип',
    'vi': 'Tải logo riêng lên',
  },
  'Výběr obrázku se nepodařilo otevřít.': {
    'en': 'The image picker could not be opened.',
    'de': 'Die Bildauswahl konnte nicht geöffnet werden.',
    'pl': 'Nie udało się otworzyć wyboru obrazu.',
    'sk': 'Výber obrázka sa nepodarilo otvoriť.',
    'uk': 'Не вдалося відкрити вибір зображення.',
    'vi': 'Không thể mở trình chọn hình ảnh.',
  },
  'Business logo bylo uložené.': {
    'en': 'The business logo was saved.',
    'de': 'Das Unternehmenslogo wurde gespeichert.',
    'pl': 'Logo firmy zostało zapisane.',
    'sk': 'Firemné logo bolo uložené.',
    'uk': 'Логотип компанії збережено.',
    'vi': 'Logo doanh nghiệp đã được lưu.',
  },
  'Logo se nepodařilo uložit kvůli oprávnění účtu.': {
    'en': 'The logo could not be saved because of account permissions.',
    'de':
        'Das Logo konnte wegen der Kontoberechtigungen nicht gespeichert werden.',
    'pl': 'Nie udało się zapisać logo z powodu uprawnień konta.',
    'sk': 'Logo sa nepodarilo uložiť pre oprávnenia účtu.',
    'uk': 'Не вдалося зберегти логотип через дозволи облікового запису.',
    'vi': 'Không thể lưu logo do quyền của tài khoản.',
  },
  'Logo se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.': {
    'en': 'The logo could not be saved. Check your connection and try again.',
    'de':
        'Das Logo konnte nicht gespeichert werden. Prüfe deine Verbindung und versuche es erneut.',
    'pl': 'Nie udało się zapisać logo. Sprawdź połączenie i spróbuj ponownie.',
    'sk': 'Logo sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
    'uk':
        'Не вдалося зберегти логотип. Перевірте підключення та повторіть спробу.',
    'vi': 'Không thể lưu logo. Hãy kiểm tra kết nối và thử lại.',
  },
  'Vlastní logo připravujeme. Zatím můžeš použít některý z našich avatarů.': {
    'en':
        'Custom logos are coming soon. For now, you can use one of our avatars.',
    'de':
        'Eigene Logos sind in Vorbereitung. Bis dahin kannst du einen unserer Avatare verwenden.',
    'pl':
        'Własne logo będzie dostępne wkrótce. Na razie możesz użyć jednego z naszych awatarów.',
    'sk':
        'Vlastné logo pripravujeme. Zatiaľ môžeš použiť niektorého z našich avatarov.',
    'uk':
        'Ми готуємо власні логотипи. Поки що ви можете скористатися одним із наших аватарів.',
    'vi':
        'Logo riêng sẽ sớm ra mắt. Hiện tại bạn có thể dùng một trong các hình đại diện của chúng tôi.',
  },
  'Upravit business logo': {
    'en': 'Edit business logo',
    'de': 'Unternehmenslogo bearbeiten',
    'pl': 'Edytuj logo firmy',
    'sk': 'Upraviť firemné logo',
    'uk': 'Редагувати логотип компанії',
    'vi': 'Chỉnh sửa logo doanh nghiệp',
  },
  'Posuň a přibliž obrázek tak, aby důležitá část zůstala uvnitř kruhu.': {
    'en':
        'Move and zoom the image so the important part stays inside the circle.',
    'de':
        'Verschiebe und vergrößere das Bild, sodass der wichtige Teil im Kreis bleibt.',
    'pl':
        'Przesuń i powiększ obraz, aby ważna część pozostała wewnątrz okręgu.',
    'sk': 'Posuň a priblíž obrázok tak, aby dôležitá časť zostala v kruhu.',
    'uk':
        'Перемістіть і масштабуйте зображення, щоб важлива частина залишилася в колі.',
    'vi': 'Di chuyển và thu phóng ảnh để phần quan trọng nằm trong vòng tròn.',
  },
  'Obnovit výřez': {
    'en': 'Reset crop',
    'de': 'Ausschnitt zurücksetzen',
    'pl': 'Zresetuj kadr',
    'sk': 'Obnoviť výrez',
    'uk': 'Скинути кадрування',
    'vi': 'Đặt lại vùng cắt',
  },
  'Připravuji…': {
    'en': 'Preparing…',
    'de': 'Wird vorbereitet…',
    'pl': 'Przygotowywanie…',
    'sk': 'Pripravujem…',
    'uk': 'Підготовка…',
    'vi': 'Đang chuẩn bị…',
  },
  'Použít výřez': {
    'en': 'Use crop',
    'de': 'Ausschnitt verwenden',
    'pl': 'Użyj kadru',
    'sk': 'Použiť výrez',
    'uk': 'Використати кадрування',
    'vi': 'Dùng vùng cắt',
  },
  'Výsledkem je nový obrázek 512 × 512 px. Původní metadata ani části mimo výřez se neukládají.': {
    'en':
        'The result is a new 512 × 512 px image. Original metadata and areas outside the crop are not saved.',
    'de':
        'Das Ergebnis ist ein neues Bild mit 512 × 512 px. Ursprüngliche Metadaten und Bereiche außerhalb des Ausschnitts werden nicht gespeichert.',
    'pl':
        'Wynikiem jest nowy obraz 512 × 512 px. Oryginalne metadane i obszary poza kadrem nie są zapisywane.',
    'sk':
        'Výsledkom je nový obrázok 512 × 512 px. Pôvodné metadáta ani časti mimo výrezu sa neukladajú.',
    'uk':
        'Результатом є нове зображення 512 × 512 пікселів. Початкові метадані та ділянки поза кадром не зберігаються.',
    'vi':
        'Kết quả là ảnh mới 512 × 512 px. Siêu dữ liệu gốc và phần ngoài vùng cắt không được lưu.',
  },
  'Použij obrázek JPG, PNG nebo WebP.': {
    'en': 'Use a JPG, PNG or WebP image.',
    'de': 'Verwende ein JPG-, PNG- oder WebP-Bild.',
    'pl': 'Użyj obrazu JPG, PNG lub WebP.',
    'sk': 'Použi obrázok JPG, PNG alebo WebP.',
    'uk': 'Використайте зображення JPG, PNG або WebP.',
    'vi': 'Hãy dùng ảnh JPG, PNG hoặc WebP.',
  },
  'Obrázek musí mít alespoň 512 × 512 pixelů.': {
    'en': 'The image must be at least 512 × 512 pixels.',
    'de': 'Das Bild muss mindestens 512 × 512 Pixel groß sein.',
    'pl': 'Obraz musi mieć co najmniej 512 × 512 pikseli.',
    'sk': 'Obrázok musí mať aspoň 512 × 512 pixelov.',
    'uk': 'Зображення має бути щонайменше 512 × 512 пікселів.',
    'vi': 'Ảnh phải có kích thước ít nhất 512 × 512 pixel.',
  },
  'Obrázek může mít nejvýše 10 MB.': {
    'en': 'The image can be at most 10 MB.',
    'de': 'Das Bild darf höchstens 10 MB groß sein.',
    'pl': 'Obraz może mieć maksymalnie 10 MB.',
    'sk': 'Obrázok môže mať najviac 10 MB.',
    'uk': 'Розмір зображення не може перевищувати 10 МБ.',
    'vi': 'Ảnh có dung lượng tối đa 10 MB.',
  },
  'Obrázek se nepodařilo načíst.': {
    'en': 'The image could not be loaded.',
    'de': 'Das Bild konnte nicht geladen werden.',
    'pl': 'Nie udało się wczytać obrazu.',
    'sk': 'Obrázok sa nepodarilo načítať.',
    'uk': 'Не вдалося завантажити зображення.',
    'vi': 'Không thể tải ảnh.',
  },
  'Výřez se nepodařilo připravit.': {
    'en': 'The crop could not be prepared.',
    'de': 'Der Ausschnitt konnte nicht erstellt werden.',
    'pl': 'Nie udało się przygotować kadru.',
    'sk': 'Výrez sa nepodarilo pripraviť.',
    'uk': 'Не вдалося підготувати кадрування.',
    'vi': 'Không thể chuẩn bị vùng cắt.',
  },
  'Business žádost čeká na ověření': {
    'en': 'Business application pending verification',
    'de': 'Unternehmensantrag wartet auf Prüfung',
    'pl': 'Wniosek firmowy oczekuje na weryfikację',
    'sk': 'Firemná žiadosť čaká na overenie',
    'uk': 'Заявка бізнесу очікує на перевірку',
    'vi': 'Hồ sơ doanh nghiệp đang chờ xác minh',
  },
  'Kontaktní e-mail je potvrzený. Údaje firmy a první pobočku nyní ověřujeme.': {
    'en':
        'The contact email is confirmed. We are now verifying the company details and first branch.',
    'de':
        'Die Kontakt-E-Mail ist bestätigt. Wir prüfen nun die Unternehmensdaten und die erste Filiale.',
    'pl':
        'E-mail kontaktowy został potwierdzony. Weryfikujemy teraz dane firmy i pierwszy oddział.',
    'sk':
        'Kontaktný e-mail je potvrdený. Teraz overujeme údaje firmy a prvú pobočku.',
    'uk':
        'Контактну електронну адресу підтверджено. Тепер ми перевіряємо дані компанії та першу філію.',
    'vi':
        'Email liên hệ đã được xác nhận. Chúng tôi đang xác minh thông tin doanh nghiệp và chi nhánh đầu tiên.',
  },
  'Business žádost byla zamítnuta': {
    'en': 'Business application rejected',
    'de': 'Unternehmensantrag abgelehnt',
    'pl': 'Wniosek firmowy został odrzucony',
    'sk': 'Firemná žiadosť bola zamietnutá',
    'uk': 'Заявку бізнесу відхилено',
    'vi': 'Hồ sơ doanh nghiệp bị từ chối',
  },
  'Žádost nyní nelze aktivovat. Pokud potřebuješ vysvětlení, kontaktuj podporu.': {
    'en':
        'The application cannot be activated now. Contact support if you need an explanation.',
    'de':
        'Der Antrag kann derzeit nicht aktiviert werden. Kontaktiere den Support, wenn du eine Erklärung benötigst.',
    'pl':
        'Wniosku nie można teraz aktywować. Jeśli potrzebujesz wyjaśnienia, skontaktuj się z pomocą.',
    'sk':
        'Žiadosť teraz nemožno aktivovať. Ak potrebuješ vysvetlenie, kontaktuj podporu.',
    'uk':
        'Заявку зараз неможливо активувати. Якщо потрібне пояснення, зверніться до підтримки.',
    'vi':
        'Hiện chưa thể kích hoạt hồ sơ. Hãy liên hệ hỗ trợ nếu bạn cần giải thích.',
  },
  'Business účet je pozastavený': {
    'en': 'Business account suspended',
    'de': 'Unternehmenskonto gesperrt',
    'pl': 'Konto firmowe zostało zawieszone',
    'sk': 'Firemný účet je pozastavený',
    'uk': 'Бізнес-акаунт призупинено',
    'vi': 'Tài khoản doanh nghiệp bị tạm ngưng',
  },
  'Business funkce jsou dočasně nedostupné. Pro další informace kontaktuj podporu.': {
    'en':
        'Business features are temporarily unavailable. Contact support for more information.',
    'de':
        'Business-Funktionen sind vorübergehend nicht verfügbar. Kontaktiere den Support für weitere Informationen.',
    'pl':
        'Funkcje firmowe są tymczasowo niedostępne. Skontaktuj się z pomocą, aby uzyskać więcej informacji.',
    'sk':
        'Firemné funkcie sú dočasne nedostupné. Ďalšie informácie získaš od podpory.',
    'uk':
        'Бізнес-функції тимчасово недоступні. Для отримання додаткової інформації зверніться до підтримки.',
    'vi':
        'Các tính năng doanh nghiệp tạm thời không khả dụng. Hãy liên hệ hỗ trợ để biết thêm thông tin.',
  },
  'Stav žádosti se nepodařilo načíst': {
    'en': 'Could not load application status',
    'de': 'Antragsstatus konnte nicht geladen werden',
    'pl': 'Nie udało się wczytać stanu wniosku',
    'sk': 'Stav žiadosti sa nepodarilo načítať',
    'uk': 'Не вдалося завантажити статус заявки',
    'vi': 'Không thể tải trạng thái hồ sơ',
  },
  'Zkontroluj připojení a zkus stav načíst znovu.': {
    'en': 'Check your connection and try loading the status again.',
    'de': 'Prüfe deine Verbindung und lade den Status erneut.',
    'pl': 'Sprawdź połączenie i spróbuj ponownie wczytać stan.',
    'sk': 'Skontroluj pripojenie a skús stav načítať znova.',
    'uk': 'Перевірте з’єднання та спробуйте завантажити статус ще раз.',
    'vi': 'Hãy kiểm tra kết nối và thử tải lại trạng thái.',
  },
  'Zkontrolovat stav znovu': {
    'en': 'Check status again',
    'de': 'Status erneut prüfen',
    'pl': 'Sprawdź stan ponownie',
    'sk': 'Skontrolovať stav znova',
    'uk': 'Перевірити статус ще раз',
    'vi': 'Kiểm tra lại trạng thái',
  },
  'Stav žádosti se nepodařilo načíst. Zkus to prosím znovu.': {
    'en': 'Could not load the application status. Please try again.',
    'de':
        'Der Antragsstatus konnte nicht geladen werden. Bitte versuche es erneut.',
    'pl': 'Nie udało się wczytać stanu wniosku. Spróbuj ponownie.',
    'sk': 'Stav žiadosti sa nepodarilo načítať. Skús to znova.',
    'uk': 'Не вдалося завантажити статус заявки. Спробуйте ще раз.',
    'vi': 'Không thể tải trạng thái hồ sơ. Vui lòng thử lại.',
  },
  'Vytvářím účet…': {
    'en': 'Creating account…',
    'de': 'Konto wird erstellt…',
    'pl': 'Tworzenie konta…',
    'sk': 'Vytváram účet…',
    'uk': 'Створення акаунта…',
    'vi': 'Đang tạo tài khoản…',
  },
  'Dokončuji registraci…': {
    'en': 'Finishing registration…',
    'de': 'Registrierung wird abgeschlossen…',
    'pl': 'Kończenie rejestracji…',
    'sk': 'Dokončujem registráciu…',
    'uk': 'Завершення реєстрації…',
    'vi': 'Đang hoàn tất đăng ký…',
  },
  'PSČ': {
    'en': 'Postal code',
    'de': 'Postleitzahl',
    'pl': 'Kod pocztowy',
    'sk': 'PSČ',
    'uk': 'Поштовий індекс',
    'vi': 'Mã bưu chính',
  },
  'Přidat': {
    'en': 'Add',
    'de': 'Hinzufügen',
    'pl': 'Dodaj',
    'sk': 'Pridať',
    'uk': 'Додати',
    'vi': 'Thêm',
  },
  'Pobočka': {
    'en': 'Branch',
    'de': 'Filiale',
    'pl': 'Oddział',
    'sk': 'Pobočka',
    'uk': 'Філія',
    'vi': 'Chi nhánh',
  },
  'Až 48 hodin': {
    'en': 'Up to 48 hours',
    'de': 'Bis zu 48 Stunden',
    'pl': 'Do 48 godzin',
    'sk': 'Až 48 hodín',
    'uk': 'До 48 годин',
    'vi': 'Tối đa 48 giờ',
  },
  'Prodlouží výběr platnosti Shoutu až na 48 hodin.': {
    'en': 'Extends the Shout duration selection up to 48 hours.',
    'de': 'Erweitert die Shout-Laufzeit auf bis zu 48 Stunden.',
    'pl': 'Rozszerza wybór czasu trwania Shoutu do 48 godzin.',
    'sk': 'Rozšíri výber platnosti Shoutu až na 48 hodín.',
    'uk': 'Розширює вибір тривалості Shout до 48 годин.',
    'vi': 'Mở rộng thời lượng Shout lên tối đa 48 giờ.',
  },
  'Business profil': {
    'en': 'Business profile',
    'de': 'Unternehmensprofil',
    'pl': 'Profil firmowy',
    'sk': 'Firemný profil',
    'uk': 'Бізнес-профіль',
    'vi': 'Hồ sơ doanh nghiệp',
  },
  'Veřejný název a fakturační údaje': {
    'en': 'Public name and billing details',
    'de': 'Öffentlicher Name und Rechnungsdaten',
    'pl': 'Nazwa publiczna i dane rozliczeniowe',
    'sk': 'Verejný názov a fakturačné údaje',
    'uk': 'Публічна назва та платіжні дані',
    'vi': 'Tên công khai và thông tin thanh toán',
  },
  'Pobočky': {
    'en': 'Branches',
    'de': 'Filialen',
    'pl': 'Oddziały',
    'sk': 'Pobočky',
    'uk': 'Філії',
    'vi': 'Chi nhánh',
  },
  'Adresy používané při publikování Shoutů': {
    'en': 'Addresses used when publishing Shouts',
    'de': 'Adressen zum Veröffentlichen von Shouts',
    'pl': 'Adresy używane przy publikowaniu Shoutów',
    'sk': 'Adresy používané pri publikovaní Shoutov',
    'uk': 'Адреси для публікації Shout',
    'vi': 'Địa chỉ dùng khi đăng Shout',
  },
  'Nákupy a faktury': {
    'en': 'Purchases and invoices',
    'de': 'Käufe und Rechnungen',
    'pl': 'Zakupy i faktury',
    'sk': 'Nákupy a faktúry',
    'uk': 'Покупки та рахунки',
    'vi': 'Mua hàng và hóa đơn',
  },
  'Doklady vystavené na firmu': {
    'en': 'Documents issued to the company',
    'de': 'Auf das Unternehmen ausgestellte Belege',
    'pl': 'Dokumenty wystawione na firmę',
    'sk': 'Doklady vystavené na firmu',
    'uk': 'Документи, виставлені на компанію',
    'vi': 'Chứng từ xuất cho công ty',
  },
  'Zatím zde nejsou žádné nákupy ani faktury.': {
    'en': 'There are no purchases or invoices yet.',
    'de': 'Es gibt noch keine Käufe oder Rechnungen.',
    'pl': 'Nie ma jeszcze żadnych zakupów ani faktur.',
    'sk': 'Zatiaľ tu nie sú žiadne nákupy ani faktúry.',
    'uk': 'Поки що немає покупок або рахунків.',
    'vi': 'Chưa có giao dịch mua hoặc hóa đơn nào.',
  },
  'Upravit údaje': {
    'en': 'Edit details',
    'de': 'Daten bearbeiten',
    'pl': 'Edytuj dane',
    'sk': 'Upraviť údaje',
    'uk': 'Редагувати дані',
    'vi': 'Chỉnh sửa thông tin',
  },
  'Veřejný název': {
    'en': 'Public name',
    'de': 'Öffentlicher Name',
    'pl': 'Nazwa publiczna',
    'sk': 'Verejný názov',
    'uk': 'Публічна назва',
    'vi': 'Tên công khai',
  },
  'Registrační číslo / IČO': {
    'en': 'Registration number',
    'de': 'Registrierungsnummer',
    'pl': 'Numer rejestracyjny',
    'sk': 'Registračné číslo / IČO',
    'uk': 'Реєстраційний номер',
    'vi': 'Mã số đăng ký',
  },
  'Fakturační adresa': {
    'en': 'Billing address',
    'de': 'Rechnungsadresse',
    'pl': 'Adres rozliczeniowy',
    'sk': 'Fakturačná adresa',
    'uk': 'Платіжна адреса',
    'vi': 'Địa chỉ thanh toán',
  },
  'Fakturační e-mail': {
    'en': 'Billing email',
    'de': 'Rechnungs-E-Mail',
    'pl': 'E-mail do faktur',
    'sk': 'Fakturačný e-mail',
    'uk': 'Електронна пошта для рахунків',
    'vi': 'Email nhận hóa đơn',
  },
  'Přidat pobočku': {
    'en': 'Add branch',
    'de': 'Filiale hinzufügen',
    'pl': 'Dodaj oddział',
    'sk': 'Pridať pobočku',
    'uk': 'Додати філію',
    'vi': 'Thêm chi nhánh',
  },
  'Název pobočky': {
    'en': 'Branch name',
    'de': 'Name der Filiale',
    'pl': 'Nazwa oddziału',
    'sk': 'Názov pobočky',
    'uk': 'Назва філії',
    'vi': 'Tên chi nhánh',
  },
  'Adresa pobočky': {
    'en': 'Branch address',
    'de': 'Adresse der Filiale',
    'pl': 'Adres oddziału',
    'sk': 'Adresa pobočky',
    'uk': 'Адреса філії',
    'vi': 'Địa chỉ chi nhánh',
  },
  'Pobočka je aktivní': {
    'en': 'Branch is active',
    'de': 'Filiale ist aktiv',
    'pl': 'Oddział jest aktywny',
    'sk': 'Pobočka je aktívna',
    'uk': 'Філія активна',
    'vi': 'Chi nhánh đang hoạt động',
  },
  'Uložit změny': {
    'en': 'Save changes',
    'de': 'Änderungen speichern',
    'pl': 'Zapisz zmiany',
    'sk': 'Uložiť zmeny',
    'uk': 'Зберегти зміни',
    'vi': 'Lưu thay đổi',
  },
  'Smazat pobočku?': {
    'en': 'Delete branch?',
    'de': 'Filiale löschen?',
    'pl': 'Usunąć oddział?',
    'sk': 'Odstrániť pobočku?',
    'uk': 'Видалити філію?',
    'vi': 'Xóa chi nhánh?',
  },
  'Upravit business profil': {
    'en': 'Edit business profile',
    'de': 'Unternehmensprofil bearbeiten',
    'pl': 'Edytuj profil firmowy',
    'sk': 'Upraviť firemný profil',
    'uk': 'Редагувати бізнес-профіль',
    'vi': 'Chỉnh sửa hồ sơ doanh nghiệp',
  },
  'Business profil ještě nebyl dokončen. Údaje se doplní po ověření registrační žádosti.': {
    'en':
        'The business profile is not complete yet. Details will be added after the application is verified.',
    'de':
        'Das Unternehmensprofil ist noch nicht vollständig. Die Daten werden nach Prüfung des Antrags ergänzt.',
    'pl':
        'Profil firmowy nie jest jeszcze ukończony. Dane pojawią się po weryfikacji wniosku.',
    'sk':
        'Firemný profil ešte nie je dokončený. Údaje sa doplnia po overení žiadosti.',
    'uk':
        'Бізнес-профіль ще не завершено. Дані буде додано після перевірки заявки.',
    'vi':
        'Hồ sơ doanh nghiệp chưa hoàn tất. Thông tin sẽ được thêm sau khi xác minh đơn đăng ký.',
  },
  "Oficiální název, zemi a registrační číslo může opravit administrátor.": {
    'en':
        "An administrator can correct the official name, country and registration number.",
    'de':
        "Ein Administrator kann den offiziellen Namen, das Land und die Registrierungsnummer korrigieren.",
    'pl':
        "Administrator może poprawić oficjalną nazwę, kraj i numer rejestracyjny.",
    'sk':
        "Oficiálny názov, krajinu a registračné číslo môže opraviť administrátor.",
    'uk':
        "Адміністратор може виправити офіційну назву, країну та реєстраційний номер.",
    'vi': "Quản trị viên có thể sửa tên chính thức, quốc gia và mã số đăng ký.",
  },
  'Pobočky se nepodařilo načíst.': {
    'en': 'Branches could not be loaded.',
    'de': 'Filialen konnten nicht geladen werden.',
    'pl': 'Nie udało się wczytać oddziałów.',
    'sk': 'Pobočky sa nepodarilo načítať.',
    'uk': 'Не вдалося завантажити філії.',
    'vi': 'Không thể tải danh sách chi nhánh.',
  },
  'Zatím nemáte žádnou pobočku. Přidejte ji tlačítkem +.': {
    'en': 'You have no branches yet. Add one with the + button.',
    'de': 'Sie haben noch keine Filiale. Fügen Sie eine mit + hinzu.',
    'pl': 'Nie masz jeszcze oddziału. Dodaj go przyciskiem +.',
    'sk': 'Zatiaľ nemáte žiadnu pobočku. Pridajte ju tlačidlom +.',
    'uk': 'У вас ще немає філій. Додайте філію кнопкою +.',
    'vi': 'Bạn chưa có chi nhánh. Hãy thêm bằng nút +.',
  },
  'Pozastavená pobočka se nenabízí při tvorbě Shoutu.': {
    'en': 'A paused branch is not offered when creating a Shout.',
    'de':
        'Eine pausierte Filiale wird beim Erstellen eines Shouts nicht angeboten.',
    'pl': 'Wstrzymany oddział nie jest dostępny podczas tworzenia Shoutu.',
    'sk': 'Pozastavená pobočka sa neponúka pri tvorbe Shoutu.',
    'uk': 'Призупинена філія не відображається під час створення Shout.',
    'vi': 'Chi nhánh tạm dừng sẽ không xuất hiện khi tạo Shout.',
  },
  'Změny pobočky byly uloženy.': {
    'en': 'Branch changes were saved.',
    'de': 'Änderungen der Filiale wurden gespeichert.',
    'pl': 'Zmiany oddziału zostały zapisane.',
    'sk': 'Zmeny pobočky boli uložené.',
    'uk': 'Зміни філії збережено.',
    'vi': 'Đã lưu thay đổi chi nhánh.',
  },
  'Pobočka zmizí z nabídky. Starší Shouty zůstanou zachované.': {
    'en':
        'The branch will disappear from the list. Older Shouts will be preserved.',
    'de':
        'Die Filiale verschwindet aus der Auswahl. Ältere Shouts bleiben erhalten.',
    'pl': 'Oddział zniknie z listy. Starsze Shouty pozostaną zachowane.',
    'sk': 'Pobočka zmizne z ponuky. Staršie Shouty zostanú zachované.',
    'uk': 'Філія зникне зі списку. Старі Shout залишаться.',
    'vi':
        'Chi nhánh sẽ biến mất khỏi danh sách. Các Shout cũ vẫn được giữ lại.',
  },
  "Žádost posoudí administrátor. Stav a případný důvod rozhodnutí uvidíš v aplikaci.": {
    'en':
        "An administrator will review your application. You can see its status and any decision reason in the app.",
    'de':
        "Ein Administrator prüft deinen Antrag. Den Status und eine mögliche Begründung der Entscheidung findest du in der App.",
    'pl':
        "Administrator rozpatrzy wniosek. Jego status i ewentualne uzasadnienie decyzji zobaczysz w aplikacji.",
    'sk':
        "Žiadosť posúdi administrátor. Stav a prípadný dôvod rozhodnutia uvidíš v aplikácii.",
    'uk':
        "Адміністратор розгляне заявку. Її статус і можливу причину рішення ти побачиш у застосунку.",
    'vi':
        "Quản trị viên sẽ xem xét đơn đăng ký. Bạn có thể xem trạng thái và lý do quyết định, nếu có, trong ứng dụng.",
  },
  'Vytvoř profil své firmy a oslov lidi ve svém okolí.': {
    'en': 'Create your company profile and reach people nearby.',
    'de':
        'Erstellen Sie Ihr Unternehmensprofil und erreichen Sie Menschen in Ihrer Nähe.',
    'pl': 'Utwórz profil firmy i docieraj do osób w pobliżu.',
    'sk': 'Vytvorte profil firmy a oslovte ľudí vo svojom okolí.',
    'uk': 'Створіть профіль компанії та звертайтеся до людей поблизу.',
    'vi': 'Tạo hồ sơ công ty và tiếp cận mọi người ở gần.',
  },
  'Business účet se nepodařilo vytvořit. Zkus to znovu.': {
    'en': 'The business account could not be created. Try again.',
    'de':
        'Das Unternehmenskonto konnte nicht erstellt werden. Versuchen Sie es erneut.',
    'pl': 'Nie udało się utworzyć konta firmowego. Spróbuj ponownie.',
    'sk': 'Firemný účet sa nepodarilo vytvoriť. Skúste to znova.',
    'uk': 'Не вдалося створити бізнес-акаунт. Спробуйте ще раз.',
    'vi': 'Không thể tạo tài khoản doanh nghiệp. Hãy thử lại.',
  },
  'Registrace trvá příliš dlouho. Zkontroluj připojení.': {
    'en': 'Registration is taking too long. Check your connection.',
    'de': 'Die Registrierung dauert zu lange. Prüfen Sie Ihre Verbindung.',
    'pl': 'Rejestracja trwa zbyt długo. Sprawdź połączenie.',
    'sk': 'Registrácia trvá príliš dlho. Skontrolujte pripojenie.',
    'uk': 'Реєстрація триває надто довго. Перевірте з’єднання.',
    'vi': 'Đăng ký mất quá nhiều thời gian. Hãy kiểm tra kết nối.',
  },
  'Registrační nebo daňové číslo firmy': {
    'en': 'Company registration or tax number',
    'de': 'Unternehmens- oder Steuernummer',
    'pl': 'Numer rejestracyjny lub podatkowy firmy',
    'sk': 'Registračné alebo daňové číslo firmy',
    'uk': 'Реєстраційний або податковий номер компанії',
    'vi': 'Mã số đăng ký hoặc mã số thuế',
  },
  'Hledat zemi': {
    'en': 'Search country',
    'de': 'Land suchen',
    'pl': 'Szukaj kraju',
    'sk': 'Hľadať krajinu',
    'uk': 'Пошук країни',
    'vi': 'Tìm quốc gia',
  },
  'Zadej registrační číslo firmy.': {
    'en': 'Enter the company registration number.',
    'de': 'Geben Sie die Registrierungsnummer des Unternehmens ein.',
    'pl': 'Wpisz numer rejestracyjny firmy.',
    'sk': 'Zadajte registračné číslo firmy.',
    'uk': 'Введіть реєстраційний номер компанії.',
    'vi': 'Nhập mã số đăng ký công ty.',
  },
  'České IČO musí mít 8 číslic.': {
    'en': 'A Czech company ID must have 8 digits.',
    'de': 'Eine tschechische IČO muss 8 Ziffern haben.',
    'pl': 'Czeski numer IČO musi mieć 8 cyfr.',
    'sk': 'České IČO musí mať 8 číslic.',
    'uk': 'Чеський IČO повинен містити 8 цифр.',
    'vi': 'Mã IČO của Séc phải có 8 chữ số.',
  },
  'Italská Partita IVA musí mít 11 číslic.': {
    'en': 'An Italian Partita IVA must have 11 digits.',
    'de': 'Eine italienische Partita IVA muss 11 Ziffern haben.',
    'pl': 'Włoska Partita IVA musi mieć 11 cyfr.',
    'sk': 'Talianska Partita IVA musí mať 11 číslic.',
    'uk': 'Італійський Partita IVA повинен містити 11 цифр.',
    'vi': 'Partita IVA của Ý phải có 11 chữ số.',
  },
  'Slovenský identifikátor musí mít 8 až 12 číslic.': {
    'en': 'A Slovak identifier must have 8 to 12 digits.',
    'de': 'Eine slowakische Kennung muss 8 bis 12 Ziffern haben.',
    'pl': 'Słowacki identyfikator musi mieć od 8 do 12 cyfr.',
    'sk': 'Slovenský identifikátor musí mať 8 až 12 číslic.',
    'uk': 'Словацький ідентифікатор повинен містити від 8 до 12 цифр.',
    'vi': 'Mã định danh Slovakia phải có từ 8 đến 12 chữ số.',
  },
  'Polský NIP/KRS musí mít 10 až 14 číslic.': {
    'en': 'A Polish NIP/KRS must have 10 to 14 digits.',
    'de': 'Eine polnische NIP/KRS muss 10 bis 14 Ziffern haben.',
    'pl': 'Polski NIP/KRS musi mieć od 10 do 14 cyfr.',
    'sk': 'Poľský NIP/KRS musí mať 10 až 14 číslic.',
    'uk': 'Польський NIP/KRS повинен містити від 10 до 14 цифр.',
    'vi': 'NIP/KRS của Ba Lan phải có từ 10 đến 14 chữ số.',
  },
  'V případě potíží kontaktujte podporu:': {
    'en': 'If you have any problems, contact support:',
    'de': 'Bei Problemen wenden Sie sich an den Support:',
    'pl': 'W razie problemów skontaktuj się z pomocą:',
    'sk': 'V prípade problémov kontaktujte podporu:',
    'uk': 'У разі проблем зверніться до служби підтримки:',
    'vi': 'Nếu gặp sự cố, hãy liên hệ hỗ trợ:',
  },
  'Žádost se nepodařilo uložit. Kontaktujte podporu:': {
    'en': 'The application could not be saved. Contact support:',
    'de':
        'Der Antrag konnte nicht gespeichert werden. Kontaktieren Sie den Support:',
    'pl': 'Nie udało się zapisać wniosku. Skontaktuj się z pomocą:',
    'sk': 'Žiadosť sa nepodarilo uložiť. Kontaktujte podporu:',
    'uk': 'Не вдалося зберегти заявку. Зверніться до служби підтримки:',
    'vi': 'Không thể lưu đơn đăng ký. Hãy liên hệ hỗ trợ:',
  },
  'Business registrace': {
    'en': 'Business registration',
    'de': 'Unternehmensregistrierung',
    'pl': 'Rejestracja firmy',
    'sk': 'Registrácia firmy',
    'uk': 'Реєстрація бізнесу',
    'vi': 'Đăng ký doanh nghiệp',
  },
  'Údaje společnosti': {
    'en': 'Company details',
    'de': 'Unternehmensangaben',
    'pl': 'Dane firmy',
    'sk': 'Údaje spoločnosti',
    'uk': 'Дані компанії',
    'vi': 'Thông tin công ty',
  },
  'Země registrace': {
    'en': 'Country of registration',
    'de': 'Registrierungsland',
    'pl': 'Kraj rejestracji',
    'sk': 'Krajina registrácie',
    'uk': 'Країна реєстрації',
    'vi': 'Quốc gia đăng ký',
  },
  'Oficiální název firmy': {
    'en': 'Official company name',
    'de': 'Offizieller Firmenname',
    'pl': 'Oficjalna nazwa firmy',
    'sk': 'Oficiálny názov firmy',
    'uk': 'Офіційна назва компанії',
    'vi': 'Tên pháp lý của công ty',
  },
  'Fakturační adresa / sídlo firmy': {
    'en': 'Billing address / registered office',
    'de': 'Rechnungsadresse / Firmensitz',
    'pl': 'Adres rozliczeniowy / siedziba',
    'sk': 'Fakturačná adresa / sídlo firmy',
    'uk': 'Платіжна адреса / юридична адреса',
    'vi': 'Địa chỉ thanh toán / trụ sở',
  },
  'Město': {
    'en': 'City',
    'de': 'Stadt',
    'pl': 'Miasto',
    'sk': 'Mesto',
    'uk': 'Місто',
    'vi': 'Thành phố',
  },
  'Pobočka/provozovna': {
    'en': 'Branch / business location',
    'de': 'Filiale / Betriebsstätte',
    'pl': 'Oddział / lokal',
    'sk': 'Pobočka / prevádzka',
    'uk': 'Філія / місце діяльності',
    'vi': 'Chi nhánh / địa điểm kinh doanh',
  },
  'Tato poloha se použije pro Shouty. Může se shodovat se sídlem firmy.': {
    'en':
        'This location is used for Shouts. It may match the registered office.',
    'de':
        'Dieser Standort wird für Shouts verwendet. Er darf dem Firmensitz entsprechen.',
    'pl':
        'Ta lokalizacja będzie używana dla Shoutów. Może być taka sama jak siedziba.',
    'sk':
        'Táto poloha sa použije pre Shouty. Môže byť rovnaká ako sídlo firmy.',
    'uk':
        'Це місце використовуватиметься для Shout. Воно може збігатися з юридичною адресою.',
    'vi': 'Địa điểm này được dùng cho Shout và có thể trùng với trụ sở.',
  },
  'Název pobočky/provozovny': {
    'en': 'Branch / location name',
    'de': 'Name der Filiale / Betriebsstätte',
    'pl': 'Nazwa oddziału / lokalu',
    'sk': 'Názov pobočky / prevádzky',
    'uk': 'Назва філії / місця діяльності',
    'vi': 'Tên chi nhánh / địa điểm',
  },
  'Adresa pobočky/provozovny': {
    'en': 'Branch / location address',
    'de': 'Adresse der Filiale / Betriebsstätte',
    'pl': 'Adres oddziału / lokalu',
    'sk': 'Adresa pobočky / prevádzky',
    'uk': 'Адреса філії / місця діяльності',
    'vi': 'Địa chỉ chi nhánh / địa điểm',
  },
  'Přihlašovací údaje': {
    'en': 'Sign-in details',
    'de': 'Anmeldedaten',
    'pl': 'Dane logowania',
    'sk': 'Prihlasovacie údaje',
    'uk': 'Дані для входу',
    'vi': 'Thông tin đăng nhập',
  },
  'Kontaktní e-mail': {
    'en': 'Contact email',
    'de': 'Kontakt-E-Mail',
    'pl': 'E-mail kontaktowy',
    'sk': 'Kontaktný e-mail',
    'uk': 'Контактна електронна пошта',
    'vi': 'Email liên hệ',
  },
  'Vytvořit business účet': {
    'en': 'Create business account',
    'de': 'Unternehmenskonto erstellen',
    'pl': 'Utwórz konto firmowe',
    'sk': 'Vytvoriť firemný účet',
    'uk': 'Створити бізнес-акаунт',
    'vi': 'Tạo tài khoản doanh nghiệp',
  },
  'Toto pole je povinné.': {
    'en': 'This field is required.',
    'de': 'Dieses Feld ist erforderlich.',
    'pl': 'To pole jest wymagane.',
    'sk': 'Toto pole je povinné.',
    'uk': 'Це поле обов’язкове.',
    'vi': 'Trường này là bắt buộc.',
  },
  'Vyberte adresu pobočky/provozovny z nabídky.': {
    'en': 'Select the branch address from the suggestions.',
    'de': 'Wählen Sie die Adresse der Betriebsstätte aus den Vorschlägen.',
    'pl': 'Wybierz adres oddziału z podpowiedzi.',
    'sk': 'Vyberte adresu pobočky z ponuky.',
    'uk': 'Виберіть адресу філії з підказок.',
    'vi': 'Chọn địa chỉ chi nhánh từ danh sách gợi ý.',
  },
  'Propagace': {
    'en': 'Promotion',
    'de': 'Werbung',
    'pl': 'Promocja',
    'sk': 'Propagácia',
    'uk': 'Просування',
    'vi': 'Quảng bá',
  },
  'Běžný': {
    'en': 'Standard',
    'de': 'Standard',
    'pl': 'Zwykły',
    'sk': 'Bežný',
    'uk': 'Звичайний',
    'vi': 'Thường',
  },
  'Zvýraznit': {
    'en': 'Highlight',
    'de': 'Hervorheben',
    'pl': 'Wyróżnij',
    'sk': 'Zvýrazniť',
    'uk': 'Виділити',
    'vi': 'Làm nổi bật',
  },
  'Okénko': {
    'en': 'Promo',
    'de': 'Anzeige',
    'pl': 'Okienko',
    'sk': 'Okienko',
    'uk': 'Вікно',
    'vi': 'Ô quảng bá',
  },
  'Standardní zobrazení ve feedu.': {
    'en': 'Standard display in the feed.',
    'de': 'Standardanzeige im Feed.',
    'pl': 'Standardowe wyświetlanie w aktualnościach.',
    'sk': 'Štandardné zobrazenie vo feede.',
    'uk': 'Стандартне відображення у стрічці.',
    'vi': 'Hiển thị tiêu chuẩn trong bảng tin.',
  },
  'Celá karta bude ve feedu vizuálně zvýrazněná.': {
    'en': 'The full card will be visually highlighted in the feed.',
    'de': 'Die vollständige Karte wird im Feed hervorgehoben.',
    'pl': 'Pełna karta zostanie wyróżniona w aktualnościach.',
    'sk': 'Celá karta bude vo feede vizuálne zvýraznená.',
    'uk': 'Повна картка буде візуально виділена у стрічці.',
    'vi': 'Toàn bộ thẻ sẽ được làm nổi bật trong bảng tin.',
  },
  'Ve feedu se zobrazí kompaktní okénko; celý Shout se otevře po kliknutí.': {
    'en': 'A compact promo appears in the feed; tap it to open the full Shout.',
    'de':
        'Im Feed erscheint eine kompakte Anzeige; Tippen öffnet den ganzen Shout.',
    'pl':
        'W aktualnościach pojawi się małe okienko; dotknij, aby otworzyć cały Shout.',
    'sk':
        'Vo feede sa zobrazí kompaktné okienko; kliknutím otvoríš celý Shout.',
    'uk':
        'У стрічці з’явиться компактне вікно; натисни, щоб відкрити весь Shout.',
    'vi': 'Một ô quảng bá nhỏ xuất hiện; chạm để mở toàn bộ Shout.',
  },
  'Zvýrazněný Shout': {
    'en': 'Highlighted Shout',
    'de': 'Hervorgehobener Shout',
    'pl': 'Wyróżniony Shout',
    'sk': 'Zvýraznený Shout',
    'uk': 'Виділений Shout',
    'vi': 'Shout nổi bật',
  },
  'Propagováno': {
    'en': 'Promoted',
    'de': 'Gesponsert',
    'pl': 'Promowane',
    'sk': 'Propagované',
    'uk': 'Просувається',
    'vi': 'Được quảng bá',
  },
  'Vzdálenost od podniku: {distance}': {
    'en': 'Distance from the business: {distance}',
    'de': 'Entfernung zum Unternehmen: {distance}',
    'pl': 'Odległość od firmy: {distance}',
    'sk': 'Vzdialenosť od podniku: {distance}',
    'uk': 'Відстань до закладу: {distance}',
    'vi': 'Khoảng cách đến doanh nghiệp: {distance}',
  },
  'Zvýraznit Shout': {
    'en': 'Highlight Shout',
    'de': 'Shout hervorheben',
    'pl': 'Wyróżnij Shout',
    'sk': 'Zvýrazniť Shout',
    'uk': 'Виділити Shout',
    'vi': 'Làm nổi bật Shout',
  },
  'Propagační okénko': {
    'en': 'Promo window',
    'de': 'Werbefenster',
    'pl': 'Okienko promocyjne',
    'sk': 'Propagačné okienko',
    'uk': 'Промо-вікно',
    'vi': 'Ô quảng bá',
  },
  'Na více než 24 hodin': {
    'en': 'Longer than 24 hours',
    'de': 'Länger als 24 Stunden',
    'pl': 'Dłużej niż 24 godziny',
    'sk': 'Na viac ako 24 hodín',
    'uk': 'Більше ніж на 24 години',
    'vi': 'Lâu hơn 24 giờ',
  },
  'Po 24 hodinách pokračuje výběr po celých dnech až na 7 dní.': {
    'en': 'After 24 hours, choose whole days up to 7 days.',
    'de': 'Nach 24 Stunden erfolgt die Auswahl tageweise bis zu 7 Tagen.',
    'pl': 'Po 24 godzinach wybierz pełne dni, maksymalnie 7 dni.',
    'sk': 'Po 24 hodinách pokračuje výber po celých dňoch až na 7 dní.',
    'uk': 'Після 24 годин вибір іде повними днями до 7 днів.',
    'vi': 'Sau 24 giờ, chọn theo ngày trọn vẹn, tối đa 7 ngày.',
  },
  'Historie prémiových funkcí Shoutů': {
    'en': 'History of premium Shout features',
    'de': 'Verlauf der Premium-Funktionen für Shouts',
    'pl': 'Historia funkcji premium Shoutów',
    'sk': 'História prémiových funkcií Shoutov',
    'uk': 'Історія преміум-функцій Shout',
    'vi': 'Lịch sử tính năng Shout cao cấp',
  },
  'Zatím zde nejsou žádné propagované Shouty.': {
    'en': 'There are no promoted Shouts yet.',
    'de': 'Es gibt noch keine beworbenen Shouts.',
    'pl': 'Nie ma jeszcze promowanych Shoutów.',
    'sk': 'Zatiaľ tu nie sú žiadne propagované Shouty.',
    'uk': 'Тут ще немає просуваних Shout.',
    'vi': 'Chưa có Shout nào được quảng bá.',
  },
  'Zvýraznění': {
    'en': 'Highlight',
    'de': 'Hervorhebung',
    'pl': 'Wyróżnienie',
    'sk': 'Zvýraznenie',
    'uk': 'Виділення',
    'vi': 'Làm nổi bật',
  },
  'Více než 24 hodin': {
    'en': 'Longer than 24 hours',
    'de': 'Länger als 24 Stunden',
    'pl': 'Ponad 24 godziny',
    'sk': 'Viac ako 24 hodín',
    'uk': 'Понад 24 години',
    'vi': 'Hơn 24 giờ',
  },
  'Cena': {
    'en': 'Price',
    'de': 'Preis',
    'pl': 'Cena',
    'sk': 'Cena',
    'uk': 'Ціна',
    'vi': 'Giá',
  },
  'Nyní zdarma': {
    'en': 'Free for now',
    'de': 'Derzeit kostenlos',
    'pl': 'Teraz bezpłatnie',
    'sk': 'Teraz zadarmo',
    'uk': 'Наразі безкоштовно',
    'vi': 'Hiện đang miễn phí',
  },
  'Unikátní dosah': {
    'en': 'Unique reach',
    'de': 'Einzigartige Reichweite',
    'pl': 'Unikalny zasięg',
    'sk': 'Unikátny dosah',
    'uk': 'Унікальне охоплення',
    'vi': 'Phạm vi tiếp cận duy nhất',
  },
  'Zobrazení': {
    'en': 'Impressions',
    'de': 'Impressionen',
    'pl': 'Wyświetlenia',
    'sk': 'Zobrazenia',
    'uk': 'Покази',
    'vi': 'Lượt hiển thị',
  },
  'Rozkliknutí': {
    'en': 'Clicks',
    'de': 'Klicks',
    'pl': 'Kliknięcia',
    'sk': 'Rozkliknutia',
    'uk': 'Переходи',
    'vi': 'Lượt nhấp',
  },
  'Míra prokliku': {
    'en': 'Click-through rate',
    'de': 'Klickrate',
    'pl': 'Współczynnik kliknięć',
    'sk': 'Miera prekliku',
    'uk': 'Показник кліків',
    'vi': 'Tỷ lệ nhấp',
  },
  'Statistiky budou dostupné po zapojení serverového měření.': {
    'en':
        'Statistics will be available after server-side measurement is enabled.',
    'de': 'Statistiken folgen mit der serverseitigen Messung.',
    'pl': 'Statystyki będą dostępne po włączeniu pomiaru serwerowego.',
    'sk': 'Štatistiky budú dostupné po zapojení serverového merania.',
    'uk': 'Статистика з’явиться після підключення серверного вимірювання.',
    'vi': 'Số liệu thống kê sẽ có sau khi bật đo lường phía máy chủ.',
  },
};
