import 'dart:math';

import 'package:cloud_functions/cloud_functions.dart';

import 'reaction_gateway.dart';
import 'timed_operation_gateway.dart';

typedef ContentReportTarget = ({String type, String shoutId, String? targetId});

bool usesServerContentReportDecision({
  required String decision,
  required String targetType,
  required bool decisionsEnabled,
  required bool publicRemovalEnabled,
}) =>
    (decisionsEnabled &&
        ['shout', 'comment', 'privateReply'].contains(targetType) &&
        ['approve', 'escalate', 'resolve'].contains(decision)) ||
    (publicRemovalEnabled &&
        ['shout', 'comment'].contains(targetType) &&
        decision == 'remove');

class ContentReportDecisionRequest {
  ContentReportDecisionRequest({
    required this.userId,
    required this.target,
    required List<String> reportIds,
    required this.decision,
    required this.note,
    required this.idempotencyKey,
  }) : reportIds = List.unmodifiable([...reportIds]..sort());

  final String userId, decision, note, idempotencyKey;
  final ContentReportTarget target;
  final List<String> reportIds;
  final timedAttempt = TimedOperationAttempt();
  Future<void>? _running;

  String get operation => decision == 'remove'
      ? 'removeReportedPublicContent'
      : 'decideContentReports';

  Map<String, dynamic> toPayload() => {
    'expectedUserId': userId,
    'targetType': target.type,
    'shoutId': target.shoutId,
    if (target.targetId != null) 'targetId': target.targetId,
    'reportIds': reportIds,
    'decision': decision,
    'note': note,
    'idempotencyKey': idempotencyKey,
  };
}

/// Freeze a complete decision for the target, including the original report IDs.
/// A refreshed list must not silently turn an uncertain request into a new one.
class ContentReportDecisionGateway {
  ContentReportDecisionGateway({
    required this.send,
    required this.currentUserId,
    String Function()? newKey,
  }) : newKey = newKey ?? _randomKey;

  final Future<void> Function(ContentReportDecisionRequest) send;
  final String? Function() currentUserId;
  final String Function() newKey;
  final _pending =
      <(String, ContentReportTarget), ContentReportDecisionRequest>{};

  bool hasPendingFor(String uid) => _pending.keys.any((key) => key.$1 == uid);

  Iterable<Future<void>> runningFor(String uid) => _pending.entries
      .where((entry) => entry.key.$1 == uid)
      .map((entry) => entry.value._running)
      .whereType<Future<void>>();

  void forgetUser(String uid) {
    _pending.removeWhere((scope, request) {
      if (scope.$1 != uid) return false;
      request.timedAttempt.invalidate();
      return true;
    });
  }

  ContentReportDecisionRequest? pending(
    String userId,
    ContentReportTarget target,
  ) => _pending[(userId, target)];

  static String _randomKey() {
    final random = Random.secure();
    return List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
  }

  Future<void> decide({
    required String userId,
    required ContentReportTarget target,
    required List<String> reportIds,
    required String decision,
    required String note,
  }) {
    final scope = (userId, target);
    if (currentUserId() != userId) {
      forgetUser(userId);
      return Future.error(_changed());
    }
    final ids = [...reportIds]..sort();
    if (ids.isEmpty ||
        ids.length > 50 ||
        ids.toSet().length != ids.length ||
        !(['approve', 'escalate', 'resolve'].contains(decision) ||
            decision == 'remove' &&
                ['shout', 'comment'].contains(target.type))) {
      return Future.error(
        FirebaseFunctionsException(
          code: 'invalid-argument',
          message: 'Invalid report decision.',
        ),
      );
    }
    final previous = _pending[scope];
    if (previous != null &&
        (previous.decision != decision ||
            previous.note != note.trim() ||
            previous.reportIds.length != ids.length ||
            !Iterable.generate(
              ids.length,
            ).every((i) => previous.reportIds[i] == ids[i]))) {
      return Future.error(
        FirebaseFunctionsException(
          code: 'already-exists',
          message: 'Retry the original pending decision first.',
        ),
      );
    }
    final request = _pending.putIfAbsent(
      scope,
      () => ContentReportDecisionRequest(
        userId: userId,
        target: target,
        reportIds: ids,
        decision: decision,
        note: note.trim(),
        idempotencyKey: newKey(),
      ),
    );
    return request._running ??= _attempt(
      scope,
      request,
    ).whenComplete(() => request._running = null);
  }

  Future<void> _attempt(
    (String, ContentReportTarget) scope,
    ContentReportDecisionRequest request,
  ) async {
    try {
      await send(request);
      if (currentUserId() != scope.$1) throw _changed();
    } catch (error) {
      if (!identical(_pending[scope], request)) throw _changed();
      if (isDefinitiveReactionFailure(error)) _pending.remove(scope);
      rethrow;
    }
    if (!identical(_pending[scope], request)) throw _changed();
    _pending.remove(scope);
  }

  static FirebaseFunctionsException _changed() => FirebaseFunctionsException(
    code: 'unauthenticated',
    message: 'The signed-in account changed.',
  );
}
