import 'dart:collection';
import 'dart:convert';
import 'dart:math';

import 'package:cloud_functions/cloud_functions.dart';

import 'reaction_gateway.dart';
import 'timed_operation_gateway.dart';

const moderationSanctionActions = [
  'warning',
  'restrict1d',
  'restrict7d',
  'restrict30d',
  'restrict90d',
  'ban1d',
  'ban7d',
  'ban30d',
  'ban90d',
  'banPermanent',
];

/// A reported private reply is reviewed from its report snapshot. Only the
/// callable may load the actual foreign conversation and validate its author.
class ModerationSanctionSubject {
  const ModerationSanctionSubject(this.authorId, this.createdAtMillis);

  final String authorId;
  final int? createdAtMillis;
}

Future<ModerationSanctionSubject> loadModerationSanctionSubject({
  required String targetType,
  required bool fromReport,
  required Future<ModerationSanctionSubject> Function() loadSource,
  String? reportedPrivateAuthorId,
}) async {
  final privateReport = fromReport && targetType == 'privateReply';
  final subject = privateReport
      ? ModerationSanctionSubject(reportedPrivateAuthorId ?? '', null)
      : await loadSource();
  if (!RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(subject.authorId) ||
      (!privateReport &&
          (subject.createdAtMillis == null || subject.createdAtMillis! <= 0))) {
    throw FirebaseFunctionsException(
      code: 'failed-precondition',
      message: 'The sanction target is unavailable or ambiguous.',
    );
  }
  return subject;
}

class ModerationSanctionRequest {
  ModerationSanctionRequest({
    required this.userId,
    required this.scope,
    required this.operation,
    required Map<String, dynamic> payload,
    required this.idempotencyKey,
  }) : payload = Map.unmodifiable({
         ...payload,
         if (payload['reportIds'] is List)
           'reportIds': List.unmodifiable(payload['reportIds'] as List),
       });

  final String userId, scope, operation, idempotencyKey;
  final Map<String, dynamic> payload;
  final timedAttempt = TimedOperationAttempt();
  Future<void>? _running;

  Map<String, dynamic> toPayload() => {
    ...payload,
    'expectedUserId': userId,
    'idempotencyKey': idempotencyKey,
  };
}

/// One uncertain decision owns its target until confirmed or definitively denied.
/// Report decisions, direct decisions and their retries share the same scope.
class ModerationSanctionGateway {
  ModerationSanctionGateway({
    required this.currentUserId,
    required this.send,
    String Function()? newKey,
  }) : newKey = newKey ?? _key;

  final String? Function() currentUserId;
  final Future<void> Function(ModerationSanctionRequest) send;
  final String Function() newKey;
  final _pending = <(String, String), ModerationSanctionRequest>{};

  bool hasPendingFor(String uid) => _pending.keys.any((key) => key.$1 == uid);

  Iterable<Future<void>> runningFor(String uid) => _pending.entries
      .where((entry) => entry.key.$1 == uid)
      .map((entry) => entry.value._running)
      .whereType<Future<void>>();

  void forgetUser(String uid) {
    _pending.removeWhere((key, request) {
      if (key.$1 != uid) return false;
      request.timedAttempt.invalidate();
      return true;
    });
  }

  static String contentScope(String type, String shoutId, String? targetId) =>
      'content:$type:$shoutId:${targetId ?? ''}';
  static String revocationScope(String sanctionId) => 'revoke:$sanctionId';
  ModerationSanctionRequest? pending(String userId, String scope) =>
      _pending[(userId, scope)];

  static String _key() {
    final random = Random.secure();
    return List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
  }

  static Map<String, dynamic> _canonical(Map<String, dynamic> input) {
    final result = SplayTreeMap<String, dynamic>.from(input);
    if (result['reportIds'] is List) {
      result['reportIds'] = List<String>.from(result['reportIds'] as List)
        ..sort();
    }
    if (result['note'] is String) {
      result['note'] = (result['note'] as String).trim();
    }
    return result;
  }

  Future<void> execute({
    required String userId,
    required String scope,
    required String operation,
    required Map<String, dynamic> payload,
  }) {
    final key = (userId, scope);
    if (currentUserId() != userId) {
      forgetUser(userId);
      return Future.error(_changed());
    }
    if (!['sanctionContent', 'revokeSanction'].contains(operation) ||
        payload.containsKey('expectedUserId') ||
        payload.containsKey('idempotencyKey') ||
        payload['note'] is! String ||
        (payload['note'] as String).trim().isEmpty ||
        (payload['note'] as String).runes.length > 500) {
      return Future.error(
        _error('invalid-argument', 'Invalid sanction request.'),
      );
    }
    final frozen = _canonical(payload), previous = _pending[key];
    if (previous != null &&
        (previous.operation != operation ||
            jsonEncode(_canonical(previous.payload)) != jsonEncode(frozen))) {
      return Future.error(
        _error('already-exists', 'Retry the original pending decision first.'),
      );
    }
    final request = _pending.putIfAbsent(
      key,
      () => ModerationSanctionRequest(
        userId: userId,
        scope: scope,
        operation: operation,
        payload: frozen,
        idempotencyKey: newKey(),
      ),
    );
    return request._running ??= _attempt(
      key,
      request,
    ).whenComplete(() => request._running = null);
  }

  Future<void> retry(ModerationSanctionRequest request) {
    if (!identical(pending(request.userId, request.scope), request)) {
      return Future.error(_changed());
    }
    return execute(
      userId: request.userId,
      scope: request.scope,
      operation: request.operation,
      payload: request.payload,
    );
  }

  Future<void> _attempt(
    (String, String) key,
    ModerationSanctionRequest request,
  ) async {
    try {
      await send(request);
      if (currentUserId() != key.$1) throw _changed();
    } catch (error) {
      if (!identical(_pending[key], request)) throw _changed();
      if (isDefinitiveReactionFailure(error)) _pending.remove(key);
      rethrow;
    }
    if (!identical(_pending[key], request)) throw _changed();
    _pending.remove(key);
  }

  static FirebaseFunctionsException _changed() =>
      _error('unauthenticated', 'The signed-in account changed.');

  static FirebaseFunctionsException _error(String code, String message) =>
      FirebaseFunctionsException(code: code, message: message);
}
