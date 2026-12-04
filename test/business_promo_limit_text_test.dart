import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/operation_text.dart';
import 'package:shoutout/publication_attempt.dart';
import 'package:shoutout/timed_operation_gateway.dart';

void main() {
  FirebaseFunctionsException refusal([
    String message = 'business-promo-active-limit [429]',
  ]) =>
      FirebaseFunctionsException(code: 'resource-exhausted', message: message);

  test(
    'the exact promo refusal is understandable in all ten app languages',
    () {
      final error = refusal();
      final messages = [
        for (final locale in AppLocalizations.supportedLocales)
          businessPromoLimitText(error, locale.languageCode),
      ];
      expect(messages.length, 10);
      expect(messages, everyElement(isNotNull));
      expect(messages.toSet().length, 10);
      for (final message in messages) {
        expect(message, contains('2'));
        expect(message, isNot(contains('business-promo-active-limit')));
      }
      expect(
        businessPromoLimitText(error, 'en'),
        contains('across all locations'),
      );
      expect(businessPromoLimitText(error, 'cs'), contains('všemi pobočkami'));
      expect(
        businessPromoLimitText(error, 'unknown'),
        businessPromoLimitText(error, 'cs'),
      );
      for (final locale in AppLocalizations.supportedLocales) {
        final bare = businessPromoLimitText(
          refusal('business-promo-active-limit'),
          locale.languageCode,
        );
        expect(businessPromoLimitText(error, locale.languageCode), bare);
        expect(bare, isNot(contains('[429]')));
      }
    },
  );

  test(
    'unrelated quotas and permissions retain their existing error handling',
    () {
      for (final error in [
        FirebaseFunctionsException(
          code: 'resource-exhausted',
          message: 'rate-shout-daily-limit',
        ),
        FirebaseFunctionsException(code: 'resource-exhausted', message: ''),
        for (final message in [
          'rate-shout-daily-limit [429]',
          'business-promo-active-limit [500]',
          'business-promo-active-limit [403]',
          'prefix business-promo-active-limit [429]',
          'business-promo-active-limit [429] suffix',
        ])
          FirebaseFunctionsException(
            code: 'resource-exhausted',
            message: message,
          ),
        FirebaseFunctionsException(
          code: 'permission-denied',
          message: 'business-promo-active-limit',
        ),
        FirebaseFunctionsException(
          code: 'unavailable',
          message: 'business-promo-active-limit',
        ),
        StateError('business-promo-active-limit'),
        null,
      ]) {
        expect(businessPromoLimitText(error, 'cs'), isNull);
      }
    },
  );

  test(
    'showing the refusal preserves the draft and its immutable retry request',
    () async {
      final publication = PublicationAttempt(clock: () => DateTime.utc(2026));
      final draft = <Object?>[
        'Draft title',
        'Draft text',
        ['Dotaz'],
        120,
        'branch-a',
        true,
        true,
        false,
      ];
      final key = publication.keyFor(draft), attempt = publication.timedAttempt;
      final original = List<Object?>.of(draft), sent = <Map<String, dynamic>>[];
      var clockReads = 0;
      final gateway = TimedOperationGateway(
        currentUserId: () => 'business',
        issuedAt: (_) async {
          clockReads++;
          return DateTime.utc(2026);
        },
        newNonce: () => 'a' * 32,
        send: (_, payload) async {
          sent.add(payload);
          if (sent.length == 1) throw refusal();
        },
      );
      Future<void> publish() => gateway.call(
        attempt: publication.timedAttempt,
        userId: 'business',
        operation: 'createShout',
        payload: {
          'idempotencyKey': publication.keyFor(draft),
          'title': draft[0],
          'text': draft[1],
          'categories': draft[2],
          'businessLocationId': draft[4],
          'businessHighlighted': draft[5],
          'businessSpotlight': draft[6],
        },
      );
      try {
        await publish();
        fail('The first publication must be rejected');
      } on FirebaseFunctionsException catch (error) {
        final binding = attempt.exportBinding();
        expect(businessPromoLimitText(error, 'en'), contains('2 Shouts'));
        expect(attempt.exportBinding(), binding);
      }
      expect(draft, original);
      expect(publication.keyFor(draft), key);
      expect(identical(publication.timedAttempt, attempt), isTrue);
      await publish();
      expect(sent, hasLength(2));
      expect(sent[1], sent[0]);
      expect(clockReads, 1);
      expect(
        publication.keyFor([...draft.take(5), false, false, false]),
        isNot(key),
      );
    },
  );
}
