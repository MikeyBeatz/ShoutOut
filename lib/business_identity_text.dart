import 'package:cloud_functions/cloud_functions.dart';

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
