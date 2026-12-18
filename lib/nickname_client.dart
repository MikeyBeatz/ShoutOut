import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'nickname_gateway.dart';
import 'web_environment.dart';

bool get useServerNickname => kIsWeb && WebEnvironment.current.serverNickname;
final nicknameGateway = NicknameGateway(
  currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
  issuedAt: (uid) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || user.uid != uid) {
      throw FirebaseFunctionsException(
        code: 'unauthenticated',
        message: 'The signed-in account changed.',
      );
    }
    final result = await user.getIdTokenResult().timeout(
      const Duration(seconds: 20),
    );
    if (result.issuedAtTime == null) {
      throw FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'operation-clock-unavailable',
      );
    }
    return result.issuedAtTime!;
  },
  send: (payload) async {
    final response = await FirebaseFunctions.instanceFor(
      region: 'europe-west3',
    ).httpsCallable('setNickname').call(payload);
    if (response.data is! Map) {
      throw FirebaseFunctionsException(
        code: 'data-loss',
        message: 'nickname-response-invalid',
      );
    }
    return Map<String, dynamic>.from(response.data as Map);
  },
);

String? nicknameFailureReason(Object error) {
  if (error is! FirebaseFunctionsException) return null;
  return error.message?.replaceFirst(
    RegExp(r' \[(400|401|403|409|412)\]$'),
    '',
  );
}
