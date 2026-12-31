import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/bug_report_submission.dart';

void main() {
  var current = true;
  final calls = <String>[];
  setUp(() {
    current = true;
    calls.clear();
  });
  Future<BugReportImageResult> submit({
    bool ack = false,
    bool matches = true,
    String? lookupError,
    bool failCleanup = false,
    bool changeUser = false,
  }) => attachBugReportImage(
    current: () => current,
    upload: () async {
      calls.add('upload');
      if (!ack) throw TimeoutException('upload outcome unknown');
    },
    matchesMetadata: () async {
      calls.add('verify');
      if (changeUser) current = false;
      if (lookupError != null) {
        throw FirebaseException(plugin: 'firebase_storage', code: lookupError);
      }
      return matches;
    },
    clearMetadata: () async {
      calls.add('clear');
      if (failCleanup) throw StateError('cleanup failed');
    },
  );

  test('confirmed upload needs no extra read', () async {
    expect(await submit(ack: true), BugReportImageResult.attached);
    expect(calls, ['upload']);
  });
  test('lost response with matching file retains the attachment', () async {
    expect(await submit(), BugReportImageResult.attached);
    expect(calls, ['upload', 'verify']);
  });
  test('clear the reference only after confirmed absence', () async {
    expect(
      await submit(lookupError: 'object-not-found'),
      BugReportImageResult.missing,
    );
    expect(calls, ['upload', 'verify', 'clear']);
  });
  test('unavailable or conflicting metadata preserves the reference', () async {
    expect(
      await submit(lookupError: 'unauthorized'),
      BugReportImageResult.unconfirmed,
    );
    expect(await submit(matches: false), BugReportImageResult.unconfirmed);
    expect(calls, ['upload', 'verify', 'upload', 'verify']);
  });
  test('cleanup failure leaves the report sent without retrying', () async {
    expect(
      await submit(lookupError: 'storage/object-not-found', failCleanup: true),
      BugReportImageResult.unconfirmed,
    );
    expect(calls, ['upload', 'verify', 'clear']);
  });
  testWidgets('an offline attachment check cannot hold the form indefinitely', (
    tester,
  ) async {
    final pending = Completer<bool>();
    final result = attachBugReportImage(
      current: () => true,
      upload: () async => throw TimeoutException('lost acknowledgement'),
      matchesMetadata: () => pending.future,
      clearMetadata: () async => calls.add('clear'),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 15));
    expect(await result, BugReportImageResult.unconfirmed);
    pending.completeError(
      FirebaseException(plugin: 'firebase_storage', code: 'object-not-found'),
    );
    await tester.pump();
    expect(calls, isEmpty);
  });
  test(
    'previous account cannot clear metadata or start another upload',
    () async {
      expect(
        await submit(lookupError: 'object-not-found', changeUser: true),
        BugReportImageResult.unconfirmed,
      );
      expect(await submit(), BugReportImageResult.unconfirmed);
      expect(calls, ['upload', 'verify']);
    },
  );
}
