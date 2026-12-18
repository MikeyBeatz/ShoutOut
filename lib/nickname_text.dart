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
