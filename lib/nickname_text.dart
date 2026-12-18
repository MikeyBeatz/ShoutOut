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
