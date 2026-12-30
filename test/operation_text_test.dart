import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/operation_text.dart';

void main() {
  const reason = 'Content creation is temporarily restricted.';
  FirebaseFunctionsException denied(String message) =>
      FirebaseFunctionsException(code: 'permission-denied', message: message);

  test('content restrictions are localized with and without HTTP 403', () {
    final bare = denied(reason);
    final wrapped = denied('$reason [403]');
    final messages = {
      for (final locale in AppLocalizations.supportedLocales)
        locale.languageCode: contentCreationRestrictionText(
          bare,
          locale.languageCode,
        ),
    };
    expect(messages.values, everyElement(contains('Shout')));
    expect(messages.values.toSet(), hasLength(10));
    expect(
      messages['cs'],
      'Tvorba Shoutů, komentářů a soukromých odpovědí je dočasně omezená.',
    );
    expect(messages['en'], contains('comments and private replies'));
    expect(contentCreationRestrictionText(bare, 'unknown'), messages['cs']);
    for (final entry in messages.entries) {
      expect(contentCreationRestrictionText(wrapped, entry.key), entry.value);
    }
  });

  test('other refusals are never reported as content restrictions', () {
    for (final error in [
      denied('The account is not allowed to perform this action.'),
      denied('business-premium-required [403]'),
      denied(''),
      denied('Content creation is temporarily restricted'),
      denied('prefix $reason'),
      denied('$reason [403] suffix'),
      denied('$reason [429]'),
      FirebaseFunctionsException(code: 'unavailable', message: reason),
      FirebaseFunctionsException(
        code: 'failed-precondition',
        message: '$reason [403]',
      ),
      FirebaseException(
        plugin: 'cloud_firestore',
        code: 'permission-denied',
        message: reason,
      ),
      StateError(reason),
      null,
    ]) {
      expect(contentCreationRestrictionText(error, 'cs'), isNull);
    }
  });

  test(
    'expired attempts have recovery instructions in all seven supported languages',
    () {
      final error = FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'operation-expired',
      );
      final messages = [
        for (final language in ['cs', 'en', 'de', 'pl', 'sk', 'uk', 'vi'])
          expiredOperationText(error, language),
      ];
      expect(messages, everyElement(isNotNull));
      expect(messages.toSet().length, 7);
      expect(expiredOperationText(error, 'en'), contains('Reload the app'));
      expect(expiredOperationText(error, 'unknown'), messages.first);
    },
  );

  test(
    'upgrade refusal has the same recovery hint and unrelated failures retain their existing messages',
    () {
      expect(
        expiredOperationText(
          FirebaseFunctionsException(
            code: 'failed-precondition',
            message: 'operation-key-upgrade-required',
          ),
          'cs',
        ),
        contains('Obnov aplikaci'),
      );
      expect(
        expiredOperationText(
          FirebaseFunctionsException(code: 'unavailable', message: 'offline'),
          'cs',
        ),
        isNull,
      );
      expect(
        expiredOperationText(StateError('operation-expired'), 'cs'),
        isNull,
      );
      expect(expiredOperationText(null, 'cs'), isNull);
    },
  );
}
