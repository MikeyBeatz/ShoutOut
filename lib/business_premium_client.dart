import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';
import 'business_review_gateway.dart';
import 'timed_operation_gateway.dart';
import 'web_environment.dart';
import 'business_premium_text.dart';

bool get useBusinessPremium =>
    kIsWeb && WebEnvironment.current.serverBusinessPremium;
bool get useBusinessBranchPremium =>
    kIsWeb && WebEnvironment.current.serverBusinessBranchPremium;
String? businessPremiumFailureText(Object error, String language) {
  if (error is! FirebaseFunctionsException) {
    return null;
  }
  if (error.code == 'permission-denied' &&
      [
        'business-premium-required',
        'business-premium-required [403]',
      ].contains(error.message)) {
    return premiumText('required', language);
  }
  if (error.code == 'invalid-argument' &&
      [
        'business-promotion-options-changed',
        'shout-duration-policy-changed',
        'business-promotion-options-changed [400]',
        'shout-duration-policy-changed [400]',
      ].contains(error.message)) {
    return premiumText('refresh', language);
  }
  return null;
}

String businessPremiumDocument(String uid, {String? locationId}) =>
    locationId == null
    ? 'businessProfiles/$uid/entitlements/premium'
    : 'businessProfiles/$uid/locations/$locationId/entitlements/premium';

class BusinessPremiumState {
  const BusinessPremiumState(this.active, this.revision);
  final bool active;
  final int revision;
  factory BusinessPremiumState.parse(
    Map<String, dynamic>? data,
    String uid, {
    String? locationId,
  }) {
    if (data == null) return const BusinessPremiumState(false, 0);
    if (data['schemaVersion'] != 1 ||
        data['userId'] != uid ||
        data['active'] is! bool ||
        data['revision'] is! int ||
        (data['revision'] as int) < 1 ||
        (data['revision'] as int) > 9007199254740991 ||
        data['updatedAt'] is! Timestamp ||
        data['profileCreateTime'] is! Timestamp ||
        locationId != null &&
            (data['businessLocationId'] != locationId ||
                data['locationCreateTime'] is! Timestamp) ||
        data.keys.any(
          (k) => ![
            'schemaVersion',
            'userId',
            'active',
            'revision',
            'updatedAt',
            'profileCreateTime',
            if (locationId != null) 'businessLocationId',
            if (locationId != null) 'locationCreateTime',
          ].contains(k),
        )) {
      throw StateError('Invalid premium state');
    }
    return BusinessPremiumState(
      data['active'] as bool,
      data['revision'] as int,
    );
  }
}

final _timed = TimedOperationGateway(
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
    if (metadata.issuedAtTime == null) {
      throw FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'operation-clock-unavailable',
      );
    }
    return metadata.issuedAtTime!;
  },
  send: (op, body) async {
    await FirebaseFunctions.instanceFor(
      region: 'europe-west3',
    ).httpsCallable(op).call(body);
  },
);
final businessPremiumClient = BusinessReviewGateway(
  currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
  targetField: 'businessId',
  validateDecision: (p) =>
      p['active'] is bool &&
      p.keys.every((k) => ['active', 'expectedRevision'].contains(k)),
  send: (request) => _timed.call(
    attempt: request.timedAttempt,
    userId: request.userId,
    operation: 'setBusinessPremium',
    payload: request.toPayload(),
  ),
);

final businessBranchPremiumClient = BusinessReviewGateway(
  currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
  targetField: 'businessId',
  validateDecision: (p) =>
      p['active'] is bool &&
      p['businessLocationId'] is String &&
      RegExp(
        r'^[A-Za-z0-9_-]{1,128}$',
      ).hasMatch(p['businessLocationId'] as String) &&
      p.keys.every(
        (k) => ['active', 'expectedRevision', 'businessLocationId'].contains(k),
      ),
  send: (request) => _timed.call(
    attempt: request.timedAttempt,
    userId: request.userId,
    operation: 'setBusinessPremium',
    payload: request.toPayload(),
  ),
);
