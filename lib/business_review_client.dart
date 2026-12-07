import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'business_review_gateway.dart';
import 'timed_operation_gateway.dart';
import 'web_environment.dart';

bool get useServerBusinessReview =>
    kIsWeb && WebEnvironment.current.serverBusinessReview;
bool get useBusinessIdentityCorrections =>
    kIsWeb && WebEnvironment.current.serverBusinessIdentityCorrections;
bool get useBusinessIdentityClaims =>
    kIsWeb && WebEnvironment.current.serverBusinessIdentityClaims;
final _businessTimedGateway = TimedOperationGateway(
  currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
  issuedAt: (uid) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || user.uid != uid) {
      throw FirebaseFunctionsException(
        code: 'unauthenticated',
        message: 'The signed-in account changed.',
      );
    }
    final metadata = await user.getIdTokenResult().timeout(
      const Duration(seconds: 20),
    );
    final issuedAt = metadata.issuedAtTime;
    if (issuedAt == null) {
      throw FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'operation-clock-unavailable',
      );
    }
    return issuedAt;
  },
  send: (operation, payload) async {
    await FirebaseFunctions.instanceFor(
      region: 'europe-west3',
    ).httpsCallable(operation).call(payload);
  },
);
final businessReviewClient = BusinessReviewGateway(
  currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
  send: (request) => _businessTimedGateway.call(
    attempt: request.timedAttempt,
    userId: request.userId,
    operation: 'reviewBusinessApplication',
    payload: request.toPayload(),
  ),
);

bool validBusinessIdentityCorrectionPayload(Map<String, dynamic> p) =>
    p.keys.every(
      (k) => [
        'officialName',
        'countryCode',
        'registrationNumber',
        'note',
        'expectedRevision',
        'expectedOrigin',
      ].contains(k),
    ) &&
    [
      'officialName',
      'countryCode',
      'registrationNumber',
      'note',
    ].every((k) => p[k] is String && (p[k] as String).trim().isNotEmpty) &&
    p['expectedOrigin'] is List &&
    (p['expectedOrigin'] as List).length == 6 &&
    (p['expectedOrigin'] as List).every((v) => v is int);

final businessIdentityCorrectionClient = BusinessReviewGateway(
  currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
  targetField: 'businessId',
  validateDecision: validBusinessIdentityCorrectionPayload,
  send: (request) => _businessTimedGateway.call(
    attempt: request.timedAttempt,
    userId: request.userId,
    operation: 'correctBusinessIdentity',
    payload: request.toPayload(),
  ),
);
