import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/operation_text.dart';
import 'package:shoutout/publication_attempt.dart';
import 'package:shoutout/timed_operation_gateway.dart';

void main() {
  for (final reason in [
    'rate-shout-cooldown',
    'rate-shout-branch-cooldown',
    'rate-shout-branch-daily-limit',
    'rate-shout-daily-limit',
  ]) {
    test(
      '$reason is recognizable bare, wrapped and after the Home conversion',
      () {
        for (final message in [reason, '$reason [429]']) {
          final error = FirebaseFunctionsException(
            code: 'resource-exhausted',
            message: message,
          );
          expect(publicationRateFailureCode(error), reason);
          final messages = [
            for (final locale in AppLocalizations.supportedLocales)
              publicationRateLimitText(error, locale.languageCode),
          ];
          expect(messages, everyElement(isNotNull));
          expect(messages.toSet(), hasLength(10));
          expect(
            publicationRateLimitText(StateError(reason), 'cs'),
            messages.first,
          );
          expect(publicationRateLimitText(error, 'unknown'), messages.first);
          expect(messages, everyElement(isNot(contains('rate-shout'))));
        }
      },
    );
  }
  test('unrelated errors are never relabeled as publication spacing', () {
    for (final error in [
      FirebaseFunctionsException(
        code: 'permission-denied',
        message: 'rate-shout-branch-cooldown',
      ),
      for (final message in [
        'prefix rate-shout-cooldown [429]',
        'rate-shout-cooldown [403]',
        'rate-shout-cooldown trailing',
        'business-promo-active-limit [429]',
      ])
        FirebaseFunctionsException(
          code: 'resource-exhausted',
          message: message,
        ),
      StateError('unavailable'),
      null,
    ]) {
      expect(publicationRateFailureCode(error), isNull);
      expect(publicationRateLimitText(error, 'cs'), isNull);
    }
    expect(
      publicationRateLimitText(StateError('rate-shout-branch-cooldown'), 'cs'),
      contains('pobočky'),
    );
    expect(
      publicationRateLimitText(
        StateError('rate-shout-cooldown'),
        'cs',
        legacyBusiness: true,
      ),
      contains('sekundu'),
    );
  });
  test(
    'a refused attempt retains its branch, draft, timestamp and request identity for retry',
    () async {
      final publication = PublicationAttempt(clock: () => DateTime.utc(2026));
      final draft = <Object?>[
        'Title',
        'Text',
        ['Dotaz'],
        4320,
        'branch-two',
        true,
        true,
        true,
      ];
      final original = List<Object?>.of(draft),
          key = publication.keyFor(draft),
          attempt = publication.timedAttempt;
      final sent = <Map<String, dynamic>>[];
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
          if (sent.length == 1) {
            throw FirebaseFunctionsException(
              code: 'resource-exhausted',
              message: 'rate-shout-branch-cooldown [429]',
            );
          }
        },
      );
      Future<void> publish() => gateway.call(
        attempt: publication.timedAttempt,
        userId: 'business',
        operation: 'createShout',
        payload: {
          'idempotencyKey': publication.keyFor(draft),
          'businessLocationId': draft[4],
          'title': draft[0],
          'text': draft[1],
        },
      );
      try {
        await publish();
        fail('Expected refusal');
      } on FirebaseFunctionsException catch (error) {
        expect(publicationRateLimitText(error, 'cs'), contains('pobočky'));
      }
      expect(draft, original);
      expect(publication.keyFor(draft), key);
      expect(identical(publication.timedAttempt, attempt), isTrue);
      await publish();
      expect(sent[1], sent[0]);
      expect(clockReads, 1);
    },
  );
}
