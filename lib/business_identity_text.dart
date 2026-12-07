import 'package:cloud_functions/cloud_functions.dart';

String businessIdentityText(String key, String language) {
  const languages = [
    'cs',
    'en',
    'de',
    'pl',
    'sk',
    'uk',
    'vi',
    'it',
    'fr',
    'eo',
  ];
  final index = languages.indexOf(language);
  return _identityText[key]![index < 0 ? 0 : index];
}

const _identityText = {
  'edit': [
    'Opravit oficiální údaje firmy',
    'Correct official company details',
    'Offizielle Firmendaten korrigieren',
    'Popraw oficjalne dane firmy',
    'Opraviť oficiálne údaje firmy',
    'Виправити офіційні дані компанії',
    'Sửa thông tin chính thức của doanh nghiệp',
    'Correggi i dati ufficiali dell’azienda',
    'Corriger les informations officielles',
    'Korekti oficialajn firmaajn datumojn',
  ],
  'current': [
    'Současné oficiální údaje',
    'Current official details',
    'Aktuelle offizielle Daten',
    'Aktualne oficjalne dane',
    'Súčasné oficiálne údaje',
    'Поточні офіційні дані',
    'Thông tin chính thức hiện tại',
    'Dati ufficiali attuali',
    'Informations officielles actuelles',
    'Aktualaj oficialaj datumoj',
  ],
  'original': [
    'Původní žádost',
    'Original application',
    'Ursprünglicher Antrag',
    'Pierwotny wniosek',
    'Pôvodná žiadosť',
    'Початкова заявка',
    'Đơn đăng ký ban đầu',
    'Richiesta originale',
    'Demande initiale',
    'Origina peto',
  ],
  'preserved': [
    'Původní žádost, obsah, pobočky a prémium zůstanou zachované.',
    'The original application, content, branches and premium are preserved.',
    'Ursprünglicher Antrag, Inhalte, Filialen und Premium bleiben erhalten.',
    'Pierwotny wniosek, treści, oddziały i premium zostaną zachowane.',
    'Pôvodná žiadosť, obsah, pobočky a prémium zostanú zachované.',
    'Початкову заявку, вміст, філії та преміум буде збережено.',
    'Đơn ban đầu, nội dung, chi nhánh và quyền premium được giữ nguyên.',
    'La richiesta originale, i contenuti, le filiali e premium restano invariati.',
    'La demande initiale, les contenus, les établissements et le premium sont conservés.',
    'La origina peto, enhavo, filioj kaj premiumo restos konservitaj.',
  ],
  'unavailable': [
    'Identitu firmy se nepodařilo načíst nebo ještě není připravená k opravě.',
    'The company identity could not be loaded or is not ready for correction.',
    'Die Firmenidentität konnte nicht geladen werden oder ist noch nicht zur Korrektur bereit.',
    'Nie można wczytać tożsamości firmy lub nie jest gotowa do poprawy.',
    'Identitu firmy sa nepodarilo načítať alebo ešte nie je pripravená na opravu.',
    'Не вдалося завантажити дані компанії або вони ще не готові до виправлення.',
    'Không tải được thông tin doanh nghiệp hoặc chưa sẵn sàng để sửa.',
    'Impossibile caricare l’identità aziendale o non è ancora pronta per la correzione.',
    'L’identité de l’entreprise ne peut pas être chargée ou corrigée pour le moment.',
    'Ne eblis ŝargi la firmaidentecon aŭ ĝi ankoraŭ ne estas preta por korekto.',
  ],
  'failed': [
    'Opravu se nepodařilo uložit. Obnov stav firmy a zkontroluj údaje.',
    'The correction could not be saved. Refresh the company state and check the details.',
    'Die Korrektur konnte nicht gespeichert werden. Aktualisiere den Firmenstatus und prüfe die Daten.',
    'Nie udało się zapisać poprawki. Odśwież stan firmy i sprawdź dane.',
    'Opravu sa nepodarilo uložiť. Obnov stav firmy a skontroluj údaje.',
    'Не вдалося зберегти виправлення. Оновіть стан компанії та перевірте дані.',
    'Không lưu được thay đổi. Hãy tải lại trạng thái doanh nghiệp và kiểm tra thông tin.',
    'Impossibile salvare la correzione. Aggiorna lo stato dell’azienda e verifica i dati.',
    'La correction n’a pas pu être enregistrée. Actualisez l’entreprise et vérifiez les données.',
    'Ne eblis konservi la korekton. Aktualigu la staton de la firmao kaj kontrolu la datumojn.',
  ],
};

/// Local opt-in only. Does not reveal the account holding the identity.
String? businessIdentityFailureText(
  Object error,
  String language, {
  bool enabled = false,
}) {
  if (!enabled ||
      error is! FirebaseFunctionsException ||
      error.code != 'failed-precondition' ||
      !{
        'business-identity-in-use',
        'business-identity-in-use [400]',
      }.contains(error.message)) {
    return null;
  }
  return _collision[language] ?? _collision['cs'];
}

const _collision = {
  'cs':
      'Pro tuto zemi a registrační číslo již existuje Business účet. Duplicitu musí vyřešit administrátor; žádost zůstala beze změny.',
  'en':
      'A Business account already exists for this country and registration number. An administrator must resolve the duplicate; the application is unchanged.',
  'de':
      'Für dieses Land und diese Registrierungsnummer besteht bereits ein Business-Konto. Ein Administrator muss das Duplikat klären; der Antrag bleibt unverändert.',
  'pl':
      'Dla tego kraju i numeru rejestracyjnego istnieje już konto Business. Duplikat musi rozstrzygnąć administrator; wniosek nie został zmieniony.',
  'sk':
      'Pre túto krajinu a registračné číslo už existuje Business účet. Duplicitu musí vyriešiť administrátor; žiadosť zostala nezmenená.',
  'uk':
      'Для цієї країни та реєстраційного номера вже існує обліковий запис Business. Дублікат має розглянути адміністратор; заявку не змінено.',
  'vi':
      'Đã có tài khoản Business cho quốc gia và mã đăng ký này. Quản trị viên phải xử lý bản trùng; đơn đăng ký không thay đổi.',
  'it':
      'Esiste già un account Business per questo paese e numero di registrazione. Un amministratore deve risolvere il duplicato; la richiesta è invariata.',
  'fr':
      'Un compte Business existe déjà pour ce pays et ce numéro d’immatriculation. Un administrateur doit résoudre le doublon ; la demande reste inchangée.',
  'eo':
      'Jam ekzistas Business-konto por ĉi tiu lando kaj registra numero. Administranto devas solvi la duoblaĵon; la peto restas senŝanĝa.',
};
