import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/limited_writes.dart';

class _SensitiveError implements Exception {
  bool formatted = false;
  @override
  String toString() {
    formatted = true;
    return 'synthetic secret';
  }
}

class MemoryStore implements LimitedWriteStore, LimitedWriteTransaction {
  final rows = <String, Map<String, dynamic>>{};
  final pending = <String, Map<String, dynamic>>{};
  int ids = 0;
  DateTime now = DateTime.utc(2026, 12, 14);
  Future<void> Function(String)? onRead;
  bool loseAck = false;
  bool fail = false;
  @override
  String newLogId() => 'log-${++ids}';
  @override
  Future<Map<String, dynamic>?> read(String path) async {
    await onRead?.call(path);
    return rows[path];
  }

  @override
  void set(String path, Map<String, dynamic> data) => pending[path] = data;
  @override
  Future<void> run(
    Future<void> Function(LimitedWriteTransaction) action,
  ) async {
    pending.clear();
    await action(this);
    if (fail ||
        pending.keys.any(
          (p) =>
              (p.startsWith('accountReports/') ||
                  p.startsWith('bugReports/')) &&
              rows.containsKey(p),
        )) {
      throw FirebaseException(
        plugin: 'cloud_firestore',
        code: 'permission-denied',
      );
    }
    for (final entry in pending.entries) {
      rows[entry.key] = entry.value.map(
        (k, v) => MapEntry(k, v is FieldValue ? Timestamp.fromDate(now) : v),
      );
    }
    if (loseAck) {
      loseAck = false;
      throw TimeoutException('lost ack');
    }
  }
}

void main() {
  late MemoryStore store;
  late LimitedWrites writes;
  String? uid;
  setUp(() {
    uid = 'writer';
    store = MemoryStore()
      ..rows['publicProfiles/target'] = {'nickname': 'Target'};
    writes = LimitedWrites(
      store: store,
      currentUserId: () => uid,
      clock: () => store.now,
    );
  });
  Map<String, dynamic> rate({
    int count = 1,
    Duration age = const Duration(minutes: 2),
    Duration start = const Duration(minutes: 3),
  }) => {
    'lastAt': Timestamp.fromDate(store.now.subtract(age)),
    'windowStartedAt': Timestamp.fromDate(store.now.subtract(start)),
    'count': count,
    'lastEventId': 'earlier',
  };
  Matcher issue(LimitedWriteIssue value) =>
      isA<LimitedWriteFailure>().having((e) => e.issue, 'issue', value);

  test(
    'report payload and matching shared reservation use existing deterministic ID',
    () async {
      await writes.reportAccount('writer', 'target', '  Spam  ');
      expect(store.rows['accountReports/writer_target']!['reason'], 'Spam');
      expect(
        store.rows['rateLimits/writer/actions/report']!['lastEventId'],
        'account_writer_target',
      );
      expect(store.rows['rateLimits/writer/actions/report']!['count'], 1);
    },
  );
  test(
    'missing/deleted target and invalid draft never reserve quota',
    () async {
      for (final target in ['missing', 'writer', 'bad/path']) {
        await expectLater(
          writes.reportAccount('writer', target, 'Reason'),
          throwsA(isA<LimitedWriteFailure>()),
        );
      }
      store.rows['publicProfiles/target'] = {'accountStatus': 'deleted'};
      await expectLater(
        writes.reportAccount('writer', 'target', 'Reason'),
        throwsA(issue(LimitedWriteIssue.targetUnavailable)),
      );
      await expectLater(
        writes.reportAccount('writer', 'target', 'a'),
        throwsA(issue(LimitedWriteIssue.invalidReport)),
      );
      expect(
        store.rows.keys.where((k) => k.startsWith('rateLimits/')),
        isEmpty,
      );
    },
  );
  test(
    'shared report cooldown and daily quota preserve the draft and database',
    () async {
      store.rows['rateLimits/writer/actions/report'] = rate(
        age: const Duration(seconds: 59),
      );
      await expectLater(
        writes.reportAccount('writer', 'target', 'Reason'),
        throwsA(issue(LimitedWriteIssue.reportCooldown)),
      );
      store.rows['rateLimits/writer/actions/report'] = rate(count: 20);
      await expectLater(
        writes.reportAccount('writer', 'target', 'Reason'),
        throwsA(issue(LimitedWriteIssue.reportDailyLimit)),
      );
      expect(store.rows.containsKey('accountReports/writer_target'), isFalse);
      expect(store.rows['rateLimits/writer/actions/report']!['count'], 20);
    },
  );
  test('report window resets at 24h and minute boundary is accepted', () async {
    store.rows['rateLimits/writer/actions/report'] = rate(
      count: 20,
      age: const Duration(minutes: 1),
      start: const Duration(days: 1),
    );
    await writes.reportAccount('writer', 'target', 'Reason');
    expect(store.rows['rateLimits/writer/actions/report']!['count'], 1);
  });
  test(
    'account changes before request and during a read stop writes',
    () async {
      uid = 'other';
      await expectLater(
        writes.reportAccount('writer', 'target', 'Reason'),
        throwsA(issue(LimitedWriteIssue.accountChanged)),
      );
      uid = 'writer';
      store.onRead = (_) async {
        uid = 'other';
      };
      await expectLater(
        writes.reportAccount('writer', 'target', 'Reason'),
        throwsA(issue(LimitedWriteIssue.accountChanged)),
      );
      expect(store.rows.length, 1);
    },
  );
  test(
    'lost acknowledgement does not mint another report ID or charge another reservation',
    () async {
      store.loseAck = true;
      await expectLater(
        writes.reportAccount('writer', 'target', 'Original'),
        throwsA(isA<TimeoutException>()),
      );
      store.now = store.now.add(const Duration(minutes: 2));
      await expectLater(
        writes.reportAccount('writer', 'target', 'Original'),
        throwsA(isA<FirebaseException>()),
      );
      expect(store.rows.keys.where((k) => k.startsWith('accountReports/')), [
        'accountReports/writer_target',
      ]);
      expect(store.rows['rateLimits/writer/actions/report']!['count'], 1);
    },
  );
  group('support reports', () {
    const ratePath = 'rateLimits/writer/actions/report';
    const reportPath = 'bugReports/fixture';
    Future<void> send() => writes.reportBug(
      'writer',
      'fixture',
      'Sample report',
      imageType: 'image/png',
      imageSize: 64,
    );
    test(
      'lost acknowledgement and retry consume a single reservation',
      () async {
        store.loseAck = true;
        final submittedAt = store.now;
        await send();
        store.now = store.now.add(const Duration(minutes: 2));
        await send();
        expect(store.rows[ratePath]!['count'], 1);
        expect(store.rows[ratePath]!['lastEventId'], 'bug_fixture');
        expect(store.rows[reportPath], {
          'userId': 'writer',
          'description': 'Sample report',
          'status': 'open',
          'createdAt': Timestamp.fromDate(submittedAt),
          'expiresAt': Timestamp.fromDate(
            submittedAt.add(const Duration(days: 60)),
          ),
          'screenshotPath': 'bugReports/writer/fixture/screenshot',
          'screenshotContentType': 'image/png',
          'screenshotSize': 64,
        });
      },
    );
    test('an intervening report cannot confirm an earlier attempt', () async {
      await send();
      store.now = store.now.add(const Duration(minutes: 2));
      await writes.reportAccount('writer', 'target', 'Example');
      store.now = store.now.add(const Duration(minutes: 2));
      await expectLater(send(), throwsA(isA<FirebaseException>()));
      expect(store.rows[ratePath]!['count'], 2);
      expect(store.rows[ratePath]!['lastEventId'], 'account_writer_target');
      expect(store.rows.keys.where((key) => key.startsWith('bugReports/')), [
        reportPath,
      ]);
    });
    test('an account change during a rate read prevents commit', () async {
      store.onRead = (_) async {
        uid = 'different';
      };
      await expectLater(
        send(),
        throwsA(issue(LimitedWriteIssue.accountChanged)),
      );
      expect(store.rows.containsKey(ratePath), isFalse);
      expect(store.rows.containsKey(reportPath), isFalse);
    });
    test(
      'quota and attachment boundaries hold without partial writes',
      () async {
        await expectLater(
          writes.reportBug(
            'writer',
            'bad',
            'Sample report',
            imageType: 'image/png',
            imageSize: 2097153,
          ),
          throwsA(issue(LimitedWriteIssue.invalidReport)),
        );
        expect(store.rows.containsKey(ratePath), isFalse);
        store.rows[ratePath] = rate(count: 20);
        await expectLater(
          send(),
          throwsA(issue(LimitedWriteIssue.reportDailyLimit)),
        );
        expect(store.rows.containsKey(reportPath), isFalse);
        store.now = store.now.add(const Duration(days: 1));
        await writes.reportBug('writer', 'fixture', 'Text only report');
        final textOnly = store.rows[reportPath]!;
        expect(textOnly['screenshotPath'], isNull);
        expect(textOnly['screenshotContentType'], isNull);
        expect(textOnly['screenshotSize'], isNull);
      },
    );
  });
  test('malformed rate state fails closed', () async {
    store.rows['rateLimits/writer/actions/report'] = {'count': 0};
    await expectLater(
      writes.reportAccount('writer', 'target', 'Reason'),
      throwsA(issue(LimitedWriteIssue.invalidRate)),
    );
    expect(store.rows.containsKey('accountReports/writer_target'), isFalse);
  });
  test(
    'logs use a separate quota and fixed fields, preserving report exhaustion',
    () async {
      store.rows['rateLimits/writer/actions/report'] = rate(count: 20);
      await writes.recordError('writer', 'x' * 100, StateError('e' * 700));
      expect(store.rows['clientErrorLogs/log-1'], {
        'userId': 'writer',
        'action': 'unknown',
        'code': 'unknown',
        'message': '',
        'createdAt': Timestamp.fromDate(store.now),
        'expiresAt': Timestamp.fromDate(
          store.now.add(const Duration(days: 60)),
        ),
      });
      expect(
        store.rows['rateLimits/writer/actions/clientError']!['lastEventId'],
        'log-1',
      );
      expect(store.rows['rateLimits/writer/actions/report']!['count'], 20);
    },
  );
  test(
    'diagnostics never format exceptions or keep user-controlled text',
    () async {
      final sensitive = _SensitiveError();
      final cases = <Object, String>{
        sensitive: 'unknown',
        StateError('rate-shout-cooldown'): 'rate-shout-cooldown',
        StateError('location-permissionDeniedForever'):
            'location-permissionDeniedForever',
        StateError('location-permissionDeniedForever '): 'unknown',
        StateError('ignored@example.test'): 'unknown',
        FirebaseException(
          plugin: 'test',
          code: 'permission-denied',
          message: 'private',
        ): 'permission-denied',
        FirebaseException(plugin: 'test', code: 'network-request-failed'):
            'unknown',
        FirebaseException(plugin: 'test', code: 'syntheticUserId123'):
            'unknown',
        FirebaseException(plugin: 'test', code: 'permission-denied\n'):
            'unknown',
      };
      for (final entry in cases.entries) {
        await writes.recordError('writer', 'publish_shout', entry.key);
        final log = store.rows['clientErrorLogs/log-${store.ids}']!;
        expect(log['action'], 'publish_shout');
        expect(log['code'], entry.value);
        expect(log['message'], isEmpty);
        store.now = store.now.add(const Duration(seconds: 1));
      }
      expect(sensitive.formatted, isFalse);
    },
  );
  test(
    'logout or account switch before or during a diagnostic costs no quota',
    () async {
      for (final changed in ['other', null]) {
        uid = changed;
        await writes.recordError(
          'writer',
          'publish_shout',
          StateError('denied'),
        );
        uid = 'writer';
        store.onRead = (_) async {
          uid = changed;
        };
        await writes.recordError(
          'writer',
          'publish_shout',
          StateError('denied'),
        );
      }
      expect(store.rows.keys, ['publicProfiles/target']);
      expect(store.pending, isEmpty);
    },
  );
  test(
    'logs at quota or cooldown are silently dropped without writes',
    () async {
      for (final old in [rate(count: 120), rate(age: Duration.zero)]) {
        store.rows['rateLimits/writer/actions/clientError'] = old;
        await writes.recordError('writer', 'action', StateError('original'));
        expect(
          store.rows.keys.where((k) => k.startsWith('clientErrorLogs/')),
          isEmpty,
        );
      }
    },
  );
  test(
    'log hour resets; failed transport and account changes never escape logging',
    () async {
      store.rows['rateLimits/writer/actions/clientError'] = rate(
        count: 120,
        start: const Duration(hours: 1),
      );
      await writes.recordError('writer', 'action', StateError('first'));
      expect(store.rows['rateLimits/writer/actions/clientError']!['count'], 1);
      store.fail = true;
      store.now = store.now.add(const Duration(seconds: 2));
      await writes.recordError('writer', 'action', StateError('second'));
      uid = 'other';
      await writes.recordError('writer', 'action', StateError('third'));
      expect(
        store.rows.keys.where((k) => k.startsWith('clientErrorLogs/')).length,
        1,
      );
    },
  );
}
