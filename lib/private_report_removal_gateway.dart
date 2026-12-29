import 'dart:math';

import 'package:cloud_functions/cloud_functions.dart';

import 'reaction_gateway.dart';
import 'timed_operation_gateway.dart';

class PrivateReportRemovalRequest {
  PrivateReportRemovalRequest({
    required this.userId,
    required this.reportId,
    required this.note,
    required this.idempotencyKey,
  });

  final String userId, reportId, note, idempotencyKey;
  final timedAttempt = TimedOperationAttempt();
  Future<void>? _running;

  Map<String, dynamic> toPayload() => {
    'expectedUserId': userId,
    'reportId': reportId,
    'note': note,
    'idempotencyKey': idempotencyKey,
  };
}

/// One immutable decision per account/report, retained across dismissed dialogs.
/// An uncertain result must be retried before another decision can be submitted.
class PrivateReportRemovalGateway {
  PrivateReportRemovalGateway({
    required this.send,
    required this.currentUserId,
    String Function()? newKey,
  }) : newKey = newKey ?? _randomKey;

  final Future<void> Function(PrivateReportRemovalRequest) send;
  final String? Function() currentUserId;
  final String Function() newKey;
  final _pending = <(String, String), PrivateReportRemovalRequest>{};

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

  PrivateReportRemovalRequest? pending(String userId, String reportId) =>
      _pending[(userId, reportId)];

  static String _randomKey() {
    final random = Random.secure();
    return List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
  }

  Future<void> remove({
    required String userId,
    required String reportId,
    required String note,
  }) {
    final scope = (userId, reportId);
    if (currentUserId() != userId) {
      forgetUser(userId);
      return Future.error(_changed());
    }
    final previous = _pending[scope];
    if (previous != null && previous.note != note.trim()) {
      return Future.error(
        FirebaseFunctionsException(
          code: 'already-exists',
          message: 'Retry the original pending decision first.',
        ),
      );
    }
    final request = _pending.putIfAbsent(
      scope,
      () => PrivateReportRemovalRequest(
        userId: userId,
        reportId: reportId,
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
    (String, String) scope,
    PrivateReportRemovalRequest request,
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
