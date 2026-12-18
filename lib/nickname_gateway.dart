import 'dart:convert';
import 'dart:math';
import 'package:cloud_functions/cloud_functions.dart';
import 'reaction_gateway.dart';
import 'timed_operation_gateway.dart';

const nicknameNormalizationVersion = 'web-u17-v1';

class NicknamePending {
  NicknamePending(this.uid, Map<String, dynamic> body) : body = _freeze(body);
  static Map<String, dynamic> _freeze(Map<String, dynamic> body) {
    final copy = jsonDecode(jsonEncode(body)) as Map<String, dynamic>;
    if (copy['initialProfile'] case final Map<String, dynamic> initial) {
      copy['initialProfile'] = Map<String, dynamic>.unmodifiable(initial);
    }
    return Map<String, dynamic>.unmodifiable(copy);
  }

  final String uid;
  final Map<String, dynamic> body;
  final String logicalKey = List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  final attempt = TimedOperationAttempt();
}

/// Each view keeps its original immutable request after an unclear result.
/// No fallback to a direct write and no automatic network retry.
class NicknameGateway {
  NicknameGateway({
    required this.currentUserId,
    required this.issuedAt,
    required this.send,
  });
  final String? Function() currentUserId;
  final Future<DateTime> Function(String) issuedAt;
  final Future<Map<String, dynamic>> Function(Map<String, dynamic>) send;
  final _pending = <(String, String), NicknamePending>{};
  final _running = <(String, String), Future<void>>{};
  String? _viewer;
  int _generation = 0;

  void retainViewer(String? uid) {
    if (_viewer == uid) return;
    _viewer = uid;
    _generation++;
    _pending.clear();
    _running.clear();
  }

  NicknamePending? pending(String uid, String mode) {
    retainViewer(currentUserId());
    return uid == _viewer ? _pending[(uid, mode)] : null;
  }

  Future<void> save(String uid, Map<String, dynamic> body) {
    retainViewer(currentUserId());
    if (uid != _viewer) return Future.error(_changed());
    final mode = body['mode'];
    final cancellation = mode == 'cancel-registration';
    if (!['create', 'rename', 'cancel-registration'].contains(mode) ||
        (cancellation
            ? body.length != 2 || body['expectedAuthCreatedAtMillis'] is! int
            : body['nickname'] is! String) ||
        body.containsKey('idempotencyKey') ||
        body.containsKey('expectedUserId')) {
      return Future.error(
        FirebaseFunctionsException(
          code: 'invalid-argument',
          message: 'nickname-request-invalid',
        ),
      );
    }
    final key = (uid, mode as String);
    final previous = _pending[key];
    if (previous != null && jsonEncode(previous.body) != jsonEncode(body)) {
      return Future.error(
        FirebaseFunctionsException(
          code: 'aborted',
          message: 'nickname-pending-input-changed',
        ),
      );
    }
    if (_running[key] case final running?) return running;
    final request = _pending.putIfAbsent(key, () => NicknamePending(uid, body));
    final generation = _generation;
    late final Future<void> flight;
    flight = _execute(request, generation).whenComplete(() {
      if (identical(_running[key], flight)) _running.remove(key);
    });
    _running[key] = flight;
    return flight;
  }

  Future<void> _execute(NicknamePending request, int generation) async {
    final key = (request.uid, request.body['mode'] as String);
    try {
      final gateway = TimedOperationGateway(
        currentUserId: currentUserId,
        issuedAt: issuedAt,
        send: (_, payload) async {
          final result = await send(payload);
          if (currentUserId() != request.uid || generation != _generation) {
            throw _changed();
          }
          final cancellation = request.body['mode'] == 'cancel-registration';
          final validCancellation =
              result.length == 3 &&
              result['mode'] == 'cancel-registration' &&
              result['ready'] == true &&
              result['authCreatedAtMillis'] ==
                  request.body['expectedAuthCreatedAtMillis'];
          if (cancellation
              ? !validCancellation
              : (result.length != 4 ||
                    result['mode'] != request.body['mode'] ||
                    result['nickname'] != request.body['nickname'] ||
                    result['normalizationVersion'] !=
                        nicknameNormalizationVersion ||
                    result['nicknameLower'] is! String ||
                    (result['nicknameLower'] as String).isEmpty ||
                    (result['nicknameLower'] as String).length > 96 ||
                    (result['nicknameLower'] as String).contains('/'))) {
            throw FirebaseFunctionsException(
              code: 'data-loss',
              message: 'nickname-response-invalid',
            );
          }
        },
      );
      await gateway.call(
        userId: request.uid,
        operation: 'setNickname',
        payload: {...request.body, 'idempotencyKey': request.logicalKey},
        attempt: request.attempt,
      );
      if (currentUserId() != request.uid || generation != _generation) {
        throw _changed();
      }
      if (identical(_pending[key], request)) _pending.remove(key);
    } catch (error) {
      if (isDefinitiveReactionFailure(error) &&
          identical(_pending[key], request)) {
        _pending.remove(key);
      }
      rethrow;
    }
  }

  static FirebaseFunctionsException _changed() => FirebaseFunctionsException(
    code: 'unauthenticated',
    message: 'The signed-in account changed.',
  );
}

/// No Auth deletion follows an unconfirmed preparation or an account change.
Future<void> cancelNicknameRegistration({
  required NicknameGateway gateway,
  required String uid,
  required int authCreatedAtMillis,
  required bool Function() stillSameAccount,
  required Future<void> Function() deleteAuth,
}) async {
  await gateway.save(uid, {
    'mode': 'cancel-registration',
    'expectedAuthCreatedAtMillis': authCreatedAtMillis,
  });
  if (!stillSameAccount()) throw NicknameGateway._changed();
  await deleteAuth();
}
