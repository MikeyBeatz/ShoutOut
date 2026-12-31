import 'package:cloud_firestore/cloud_firestore.dart';

enum LimitedWriteIssue {
  accountChanged,
  invalidReport,
  targetUnavailable,
  reportCooldown,
  reportDailyLimit,
  logLimit,
  invalidRate,
}

class LimitedWriteFailure implements Exception {
  const LimitedWriteFailure(this.issue);
  final LimitedWriteIssue issue;
}

abstract interface class LimitedWriteTransaction {
  Future<Map<String, dynamic>?> read(String path);
  void set(String path, Map<String, dynamic> data);
}

abstract interface class LimitedWriteStore {
  Future<void> run(Future<void> Function(LimitedWriteTransaction) action);
  String newLogId();
}

class FirestoreLimitedWriteStore implements LimitedWriteStore {
  FirestoreLimitedWriteStore(this.firestore);
  final FirebaseFirestore firestore;

  @override
  String newLogId() => firestore.collection('clientErrorLogs').doc().id;

  @override
  Future<void> run(Future<void> Function(LimitedWriteTransaction) action) =>
      firestore.runTransaction((tx) => action(_FirestoreWrite(firestore, tx)));
}

class _FirestoreWrite implements LimitedWriteTransaction {
  _FirestoreWrite(this.db, this.tx);
  final FirebaseFirestore db;
  final Transaction tx;
  @override
  Future<Map<String, dynamic>?> read(String path) async =>
      (await tx.get(db.doc(path))).data();
  @override
  void set(String path, Map<String, dynamic> data) =>
      tx.set(db.doc(path), data);
}

/// Direct writes keep their existing schemas and are accepted only together
/// with a matching Rules-validated reservation. Rules own the actual clock.
class LimitedWrites {
  LimitedWrites({
    required this.store,
    required this.currentUserId,
    DateTime Function()? clock,
  }) : clock = clock ?? (() => DateTime.now().toUtc());

  final LimitedWriteStore store;
  final String? Function() currentUserId;
  final DateTime Function() clock;

  void _identity(String uid) {
    if (uid.isEmpty || currentUserId() != uid) {
      throw const LimitedWriteFailure(LimitedWriteIssue.accountChanged);
    }
  }

  Map<String, dynamic> _rate(
    Map<String, dynamic>? old,
    String event,
    DateTime now, {
    required bool report,
  }) {
    if (old != null &&
        (old['lastAt'] is! Timestamp ||
            old['windowStartedAt'] is! Timestamp ||
            old['count'] is! int ||
            (old['count'] as int) < 1)) {
      throw const LimitedWriteFailure(LimitedWriteIssue.invalidRate);
    }
    final window = report ? const Duration(days: 1) : const Duration(hours: 1);
    final cooldown = report
        ? const Duration(minutes: 1)
        : const Duration(seconds: 1);
    final start = (old?['windowStartedAt'] as Timestamp?)?.toDate();
    final reset = start == null || !now.isBefore(start.add(window));
    final count = reset ? 1 : (old!['count'] as int) + 1;
    if (count > (report ? 20 : 120)) {
      throw LimitedWriteFailure(
        report
            ? LimitedWriteIssue.reportDailyLimit
            : LimitedWriteIssue.logLimit,
      );
    }
    final last = (old?['lastAt'] as Timestamp?)?.toDate();
    if (last != null && now.isBefore(last.add(cooldown))) {
      throw LimitedWriteFailure(
        report ? LimitedWriteIssue.reportCooldown : LimitedWriteIssue.logLimit,
      );
    }
    return {
      'lastAt': FieldValue.serverTimestamp(),
      'lastEventId': event,
      'windowStartedAt': reset
          ? FieldValue.serverTimestamp()
          : old!['windowStartedAt'],
      'count': count,
    };
  }

  Future<void> reportAccount(String uid, String targetId, String reason) async {
    _identity(uid);
    final text = reason.trim();
    if (targetId.isEmpty ||
        targetId.contains('/') ||
        targetId == uid ||
        text.length < 3 ||
        text.length > 300) {
      throw const LimitedWriteFailure(LimitedWriteIssue.invalidReport);
    }
    final id =
        '${uid}_$targetId'; // Existing deterministic ID; never mint a retry ID.
    await store.run((tx) async {
      _identity(uid);
      final target = await tx.read('publicProfiles/$targetId');
      final path = 'rateLimits/$uid/actions/report';
      final old = await tx.read(path);
      _identity(uid);
      if (target == null || target['accountStatus'] == 'deleted') {
        throw const LimitedWriteFailure(LimitedWriteIssue.targetUnavailable);
      }
      tx.set(path, _rate(old, 'account_$id', clock(), report: true));
      tx.set('accountReports/$id', {
        'reporterId': uid,
        'targetUserId': targetId,
        'reason': text,
        'status': 'open',
        'createdAt': FieldValue.serverTimestamp(),
      });
    });
    _identity(uid);
  }

  /// The ID is retained by the form. A matching reservation proves that the
  /// atomic write committed, even if its acknowledgement was lost.
  Future<void> reportBug(
    String uid,
    String id,
    String description, {
    String? imageType,
    int? imageSize,
  }) async {
    _identity(uid);
    final text = description.trim();
    final length = text.runes.length;
    if (!RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(id) ||
        length < 10 ||
        length > 1000 ||
        (imageType == null
            ? imageSize != null
            : !{'image/png', 'image/jpeg', 'image/webp'}.contains(imageType) ||
                  imageSize == null ||
                  imageSize <= 0 ||
                  imageSize > 2 * 1024 * 1024)) {
      throw const LimitedWriteFailure(LimitedWriteIssue.invalidReport);
    }
    final ratePath = 'rateLimits/$uid/actions/report';
    final event = 'bug_$id';
    try {
      await store.run((tx) async {
        _identity(uid);
        final rate = await tx.read(ratePath);
        _identity(uid);
        if (rate?['lastEventId'] == event) return;
        final now = clock();
        tx.set(ratePath, _rate(rate, event, now, report: true));
        tx.set('bugReports/$id', {
          'userId': uid,
          'description': text,
          'createdAt': FieldValue.serverTimestamp(),
          'expiresAt': Timestamp.fromDate(now.add(const Duration(days: 60))),
          'status': 'open',
          'screenshotPath': imageType == null
              ? null
              : 'bugReports/$uid/$id/screenshot',
          'screenshotContentType': imageType,
          'screenshotSize': imageSize,
        });
      });
    } on LimitedWriteFailure {
      rethrow;
    } catch (_) {
      // The author cannot read support documents. Reconcile only the last
      // event on their own rate record, without reserving another slot.
      _identity(uid);
      var confirmed = false;
      await store.run((tx) async {
        _identity(uid);
        confirmed = (await tx.read(ratePath))?['lastEventId'] == event;
      });
      if (!confirmed) rethrow;
    }
    _identity(uid);
  }

  /// Diagnostics are best effort and must never recurse or replace an error.
  Future<void> recordError(String uid, String action, Object error) async {
    try {
      _identity(uid);
      final id = store.newLogId();
      final code = error is FirebaseException
          ? error.code
          : error is StateError
          ? error.message.toString()
          : error.runtimeType.toString();
      String bounded(String text, int max) =>
          text.substring(0, text.length.clamp(0, max));
      await store.run((tx) async {
        _identity(uid);
        final path = 'rateLimits/$uid/actions/clientError';
        final old = await tx.read(path);
        _identity(uid);
        final now = clock();
        tx.set(path, _rate(old, id, now, report: false));
        tx.set('clientErrorLogs/$id', {
          'userId': uid,
          'action': bounded(action, 80),
          'code': bounded(code, 120),
          'message': bounded(error.toString(), 500),
          'createdAt': FieldValue.serverTimestamp(),
          'expiresAt': Timestamp.fromDate(now.add(const Duration(days: 60))),
        });
      });
    } catch (_) {
      // Includes an ambiguous acknowledgement. Do not retry with another ID.
    }
  }
}
