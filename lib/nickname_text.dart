String registrationCancellationText(
  String language, {
  required bool completed,
}) =>
    (completed
        ? const {
            'cs':
                'Účet už není nedokončenou registrací. Obnov aplikaci a použij běžné smazání účtu.',
            'en':
                'The account is no longer an incomplete registration. Reload the app and use regular account deletion.',
            'de':
                'Das Konto ist keine unvollständige Registrierung mehr. Lade die App neu und nutze die reguläre Kontolöschung.',
            'pl':
                'Konto nie jest już niedokończoną rejestracją. Odśwież aplikację i użyj zwykłego usuwania konta.',
            'sk':
                'Účet už nie je nedokončenou registráciou. Obnov aplikáciu a použi bežné zmazanie účtu.',
            'uk':
                'Обліковий запис уже не є незавершеною реєстрацією. Оновіть застосунок і скористайтеся звичайним видаленням.',
            'vi':
                'Tài khoản không còn là đăng ký chưa hoàn tất. Hãy tải lại ứng dụng và dùng chức năng xóa tài khoản thông thường.',
            'it':
                'L’account non è più una registrazione incompleta. Ricarica l’app e usa la normale eliminazione dell’account.',
            'fr':
                'Le compte n’est plus une inscription incomplète. Recharge l’application et utilise la suppression habituelle du compte.',
            'eo':
                'La konto ne plu estas nefinita registriĝo. Reŝargu la aplikaĵon kaj uzu la ordinaran kontoforigon.',
          }
        : const {
            'cs':
                'Zrušení registrace není potvrzené. Zkus zrušení znovu; účet zatím nemažeme.',
            'en':
                'Registration cancellation is unconfirmed. Retry cancellation; the account has not been deleted.',
            'de':
                'Der Registrierungsabbruch ist nicht bestätigt. Versuche ihn erneut; das Konto wurde nicht gelöscht.',
            'pl':
                'Anulowanie rejestracji nie zostało potwierdzone. Spróbuj ponownie; konto nie zostało usunięte.',
            'sk':
                'Zrušenie registrácie nie je potvrdené. Skús ho znova; účet zatiaľ nemažeme.',
            'uk':
                'Скасування реєстрації не підтверджено. Повторіть спробу; обліковий запис не видалено.',
            'vi':
                'Việc hủy đăng ký chưa được xác nhận. Hãy thử hủy lại; tài khoản chưa bị xóa.',
            'it':
                'L’annullamento della registrazione non è confermato. Riprova; l’account non è stato eliminato.',
            'fr':
                'L’annulation de l’inscription n’est pas confirmée. Réessaie ; le compte n’a pas été supprimé.',
            'eo':
                'La nuligo de registriĝo ne estas konfirmita. Provu denove; la konto ne estis forigita.',
          })[language] ??
    (completed
        ? 'Reload the app and use regular account deletion.'
        : 'Cancellation is unconfirmed. Retry cancellation.');

String nicknamePendingText(String language) =>
    const {
      'cs':
          'Výsledek není potvrzený. Opakuj stejný požadavek tlačítkem Uložit.',
      'en': 'The result is unconfirmed. Retry the same request with Save.',
      'de':
          'Das Ergebnis ist unbestätigt. Wiederhole dieselbe Anfrage mit Speichern.',
      'pl':
          'Wynik nie został potwierdzony. Ponów to samo żądanie przyciskiem Zapisz.',
      'sk':
          'Výsledok nie je potvrdený. Zopakuj rovnakú požiadavku tlačidlom Uložiť.',
      'uk':
          'Результат не підтверджено. Повторіть той самий запит кнопкою «Зберегти».',
      'vi': 'Kết quả chưa được xác nhận. Nhấn Lưu để thử lại cùng yêu cầu.',
      'it':
          'Il risultato non è confermato. Riprova la stessa richiesta con Salva.',
      'fr':
          'Le résultat n’est pas confirmé. Réessaie la même demande avec Enregistrer.',
      'eo':
          'La rezulto ne estas konfirmita. Ripetu la saman peton per Konservi.',
    }[language] ??
    'The result is unconfirmed. Retry the same request with Save.';

String nicknameReloadText(String language) =>
    const {
      'cs': 'Změnu teď nelze uložit. Obnov aplikaci a zkus to znovu.',
      'en': 'The change cannot be saved now. Reload the app and try again.',
      'de':
          'Die Änderung kann jetzt nicht gespeichert werden. Lade die App neu und versuche es erneut.',
      'pl':
          'Nie można teraz zapisać zmiany. Odśwież aplikację i spróbuj ponownie.',
      'sk': 'Zmenu teraz nemožno uložiť. Obnov aplikáciu a skús to znova.',
      'uk':
          'Зараз не вдається зберегти зміну. Оновіть застосунок і спробуйте ще раз.',
      'vi': 'Hiện chưa thể lưu thay đổi. Hãy tải lại ứng dụng rồi thử lại.',
      'it':
          'Ora non è possibile salvare la modifica. Ricarica l’app e riprova.',
      'fr':
          'Impossible d’enregistrer la modification pour le moment. Recharge l’application et réessaie.',
      'eo':
          'La ŝanĝo nun ne povas esti konservita. Reŝargu la aplikaĵon kaj reprovu.',
    }[language] ??
    'The change cannot be saved now. Reload the app and try again.';
