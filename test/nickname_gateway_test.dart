import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/nickname_gateway.dart';
import 'package:shoutout/nickname_validation.dart';
import 'package:shoutout/nickname_text.dart';

void main() {
  Map<String, dynamic> response(
    Map<String, dynamic> p, [
    String key = 'serverkey',
  ]) => {
    'mode': p['mode'],
    'nickname': p['nickname'],
    'nicknameLower': key,
    'normalizationVersion': nicknameNormalizationVersion,
  };
  test(
    'shared Unicode fixtures keep displayed names intact and accept server keys on native Dart',
    () async {
      final fixture =
          jsonDecode(
                File('test/fixtures/nickname_unicode.json').readAsStringSync(),
              )
              as Map;
      expect(fixture['version'], nicknameNormalizationVersion);
      for (final row in fixture['cases'] as List) {
        final name = row[0] as String, key = row[1] as String;
        expect(isValidNickname(name), isTrue, reason: name);
        final g = NicknameGateway(
          currentUserId: () => 'owner',
          issuedAt: (_) async => DateTime.utc(2026, 12, 18),
          send: (p) async {
            expect(p['nickname'], name);
            expect(p.containsKey('nicknameLower'), isFalse);
            return response(p, key);
          },
        );
        await g.save('owner', {'mode': 'rename', 'nickname': name});
        expect(g.pending('owner', 'rename'), isNull);
      }
    },
  );
  test(
    'unclear result freezes the original key/body, deduplicates parallel retry and rejects edits',
    () async {
      final calls = <Map<String, dynamic>>[];
      var lost = true;
      final gate = Completer<void>();
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (p) async {
          calls.add(p);
          if (lost) {
            throw FirebaseFunctionsException(
              code: 'unavailable',
              message: 'connection-lost',
            );
          }
          await gate.future;
          return response(p);
        },
      );
      final body = {'mode': 'rename', 'nickname': 'Žluťoučký'};
      await expectLater(
        g.save('owner', body),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(g.pending('owner', 'rename'), isNotNull);
      await expectLater(
        g.save('owner', {'mode': 'rename', 'nickname': 'Changed'}),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      lost = false;
      final first = g.save('owner', body), second = g.save('owner', body);
      expect(identical(first, second), isTrue);
      gate.complete();
      await first;
      expect(calls.length, 2);
      expect(calls[0], calls[1]);
      expect(g.pending('owner', 'rename'), isNull);
    },
  );
  test(
    'malformed successful response stays pending and definitive collision permits correction',
    () async {
      var malformed = true;
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (p) async {
          if (malformed) return {'wrong': true};
          throw FirebaseFunctionsException(
            code: 'already-exists',
            message: 'nickname-taken',
          );
        },
      );
      final body = {'mode': 'rename', 'nickname': 'BeforeName'};
      await expectLater(
        g.save('owner', body),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(g.pending('owner', 'rename'), isNotNull);
      malformed = false;
      await expectLater(
        g.save('owner', body),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(g.pending('owner', 'rename'), isNull);
    },
  );
  test(
    'account switch cancels old view ownership and cannot clear another incarnation pending request',
    () async {
      String? uid = 'first';
      final ack = Completer<Map<String, dynamic>>();
      final g = NicknameGateway(
        currentUserId: () => uid,
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (_) => ack.future,
      );
      final old = g.save('first', {'mode': 'rename', 'nickname': 'FirstName'});
      final rejection = expectLater(
        old,
        throwsA(isA<FirebaseFunctionsException>()),
      );
      await Future<void>.delayed(Duration.zero);
      uid = 'second';
      g.retainViewer(uid);
      ack.complete({
        'mode': 'rename',
        'nickname': 'FirstName',
        'nicknameLower': 'firstname',
        'normalizationVersion': nicknameNormalizationVersion,
      });
      await rejection;
      expect(g.pending('second', 'rename'), isNull);
      await expectLater(
        g.save('first', {'mode': 'rename', 'nickname': 'WrongUid'}),
        throwsA(isA<FirebaseFunctionsException>()),
      );
    },
  );
  test(
    'create freezes nested profile data and keeps a retry available after closing/reopening a view',
    () async {
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (_) async => throw FirebaseFunctionsException(
          code: 'unavailable',
          message: 'connection-lost',
        ),
      );
      final initial = {'language': 'cs'};
      await expectLater(
        g.save('owner', {
          'mode': 'create',
          'nickname': 'Reader',
          'initialProfile': initial,
        }),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      initial['language'] = 'eo';
      final saved = g.pending('owner', 'create')!;
      expect((saved.body['initialProfile'] as Map)['language'], 'cs');
      expect(
        () => (saved.body['initialProfile'] as Map)['language'] = 'fr',
        throwsUnsupportedError,
      );
      expect(saved.attempt.exportBinding()['timedKey'], startsWith('op1_'));
      g.retainViewer(null);
      expect(g.pending('other', 'create'), isNull);
    },
  );
  test('retry explanation is available in all ten languages', () {
    for (final language in [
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
    ]) {
      expect(nicknamePendingText(language), isNotEmpty);
      expect(nicknameReloadText(language), isNotEmpty);
      expect(
        registrationCancellationText(language, completed: true),
        isNotEmpty,
      );
      expect(
        registrationCancellationText(language, completed: false),
        isNotEmpty,
      );
    }
  });

  test(
    'unclear cancellation never deletes Auth; confirmed retry uses the same request first',
    () async {
      final calls = <Map<String, dynamic>>[];
      var lost = true, deleted = 0;
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (p) async {
          calls.add(p);
          if (lost) {
            throw FirebaseFunctionsException(
              code: 'unavailable',
              message: 'lost',
            );
          }
          return {
            'mode': 'cancel-registration',
            'ready': true,
            'authCreatedAtMillis': 123,
          };
        },
      );
      Future<void> cancel() => cancelNicknameRegistration(
        gateway: g,
        uid: 'owner',
        authCreatedAtMillis: 123,
        stillSameAccount: () => true,
        deleteAuth: () async {
          deleted++;
        },
      );
      await expectLater(cancel(), throwsA(isA<FirebaseFunctionsException>()));
      expect(deleted, 0);
      expect(g.pending('owner', 'cancel-registration'), isNotNull);
      lost = false;
      await cancel();
      expect(deleted, 1);
      expect(calls[0], calls[1]);
      expect(
        calls[0].keys,
        unorderedEquals([
          'mode',
          'expectedAuthCreatedAtMillis',
          'expectedUserId',
          'idempotencyKey',
        ]),
      );
      expect(g.pending('owner', 'cancel-registration'), isNull);
    },
  );

  test(
    'bad cancellation acknowledgement and changed account both stop Auth deletion',
    () async {
      for (final result in [
        <String, dynamic>{},
        {
          'mode': 'cancel-registration',
          'ready': true,
          'authCreatedAtMillis': 456,
        },
      ]) {
        var deleted = false;
        final g = NicknameGateway(
          currentUserId: () => 'owner',
          issuedAt: (_) async => DateTime.utc(2026, 12, 18),
          send: (_) async => result,
        );
        await expectLater(
          cancelNicknameRegistration(
            gateway: g,
            uid: 'owner',
            authCreatedAtMillis: 123,
            stillSameAccount: () => true,
            deleteAuth: () async {
              deleted = true;
            },
          ),
          throwsA(isA<FirebaseFunctionsException>()),
        );
        expect(deleted, false);
      }
      var deleted = false;
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (_) async => {
          'mode': 'cancel-registration',
          'ready': true,
          'authCreatedAtMillis': 123,
        },
      );
      await expectLater(
        cancelNicknameRegistration(
          gateway: g,
          uid: 'owner',
          authCreatedAtMillis: 123,
          stillSameAccount: () => false,
          deleteAuth: () async {
            deleted = true;
          },
        ),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(deleted, false);
    },
  );

  test(
    'completed registration rejection never calls Auth deletion or direct fallback',
    () async {
      var deleted = false;
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (_) async {
          throw FirebaseFunctionsException(
            code: 'failed-precondition',
            message: 'nickname-registration-already-completed',
          );
        },
      );
      await expectLater(
        cancelNicknameRegistration(
          gateway: g,
          uid: 'owner',
          authCreatedAtMillis: 123,
          stillSameAccount: () => true,
          deleteAuth: () async {
            deleted = true;
          },
        ),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(deleted, false);
      expect(g.pending('owner', 'cancel-registration'), isNull);
    },
  );

  test(
    'failed Auth deletion can prepare again; preparation success is required on every retry',
    () async {
      var prepared = 0, deletes = 0;
      final g = NicknameGateway(
        currentUserId: () => 'owner',
        issuedAt: (_) async => DateTime.utc(2026, 12, 18),
        send: (_) async {
          prepared++;
          return {
            'mode': 'cancel-registration',
            'ready': true,
            'authCreatedAtMillis': 123,
          };
        },
      );
      Future<void> cancel() => cancelNicknameRegistration(
        gateway: g,
        uid: 'owner',
        authCreatedAtMillis: 123,
        stillSameAccount: () => true,
        deleteAuth: () async {
          expect(prepared, deletes + 1);
          if (++deletes == 1) throw StateError('Auth transport lost');
        },
      );
      await expectLater(cancel(), throwsStateError);
      await cancel();
      expect(prepared, 2);
      expect(deletes, 2);
    },
  );
}
