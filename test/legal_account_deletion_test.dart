import 'package:flutter_test/flutter_test.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:shoutout/legal_account_deletion.dart';

void main() {
  test(
    'disabled candidate retains regular deletion without a profile lookup',
    () async {
      var regular = 0;
      await runLegalAccountDeletion(
        userId: 'owner',
        serverNickname: false,
        currentUserId: () => 'owner',
        profileExists: () async => throw StateError('unexpected lookup'),
        incomplete: () async => fail('unexpected incomplete'),
        regular: () async {
          regular++;
        },
      );
      expect(regular, 1);
    },
  );
  test(
    'server-confirmed presence selects exactly the existing regular or incomplete flow',
    () async {
      for (final exists in [false, true]) {
        final calls = <String>[];
        await runLegalAccountDeletion(
          userId: 'owner',
          serverNickname: true,
          currentUserId: () => 'owner',
          profileExists: () async => exists,
          incomplete: () async {
            calls.add('incomplete');
          },
          regular: () async {
            calls.add('regular');
          },
        );
        expect(calls, [exists ? 'regular' : 'incomplete']);
      }
    },
  );
  test(
    'failed lookup and account switch never trigger either destructive flow',
    () async {
      var uid = 'owner', calls = 0;
      Future<void> run(Future<bool> Function() lookup) =>
          runLegalAccountDeletion(
            userId: 'owner',
            serverNickname: true,
            currentUserId: () => uid,
            profileExists: lookup,
            incomplete: () async {
              calls++;
            },
            regular: () async {
              calls++;
            },
          );
      await expectLater(
        run(() async => throw StateError('transport lost')),
        throwsStateError,
      );
      await expectLater(
        run(() async {
          uid = 'other';
          return false;
        }),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(calls, 0);
    },
  );
  test(
    'profile completed after lookup is rejected by server without automatic regular-delete fallback',
    () async {
      var regular = 0;
      await expectLater(
        runLegalAccountDeletion(
          userId: 'owner',
          serverNickname: true,
          currentUserId: () => 'owner',
          profileExists: () async => false,
          incomplete: () async => throw FirebaseFunctionsException(
            code: 'failed-precondition',
            message: 'nickname-registration-already-completed',
          ),
          regular: () async {
            regular++;
          },
        ),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(regular, 0);
    },
  );
}
