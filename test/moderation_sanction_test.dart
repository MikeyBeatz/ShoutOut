import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/moderation_sanction_gateway.dart';
import 'package:shoutout/moderation_sanction_dialog.dart';
import 'package:shoutout/timed_operation_gateway.dart';
import 'package:shoutout/web_environment.dart';

Map<String, dynamic> payload() => {
  'mode': 'report',
  'expectedTargetUserId': 'author',
  'targetType': 'comment',
  'shoutId': 'root',
  'targetId': 'child',
  'reportIds': ['b', 'a'],
  'sourceReportId': 'b',
  'decision': 'warning',
  'note': ' Concrete reason ',
};
const scope = 'content:comment:root:child';
Matcher code(String expected) =>
    isA<FirebaseFunctionsException>().having((e) => e.code, 'code', expected);

void main() {
  test(
    'private report uses its snapshot without reading a foreign conversation',
    () async {
      var reads = 0;
      final subject = await loadModerationSanctionSubject(
        targetType: 'privateReply',
        fromReport: true,
        reportedPrivateAuthorId: 'reported-author',
        loadSource: () async {
          reads++;
          throw StateError('private-conversation-must-not-be-read');
        },
      );
      expect(subject.authorId, 'reported-author');
      expect(subject.createdAtMillis, isNull);
      expect(reads, 0);
    },
  );
  test(
    'missing or malformed private report identity fails without widening private reads',
    () async {
      for (final author in [null, '', 'foreign/path']) {
        var reads = 0;
        await expectLater(
          loadModerationSanctionSubject(
            targetType: 'privateReply',
            fromReport: true,
            reportedPrivateAuthorId: author,
            loadSource: () async {
              reads++;
              throw StateError('must-not-read');
            },
          ),
          throwsA(code('failed-precondition')),
        );
        expect(reads, 0);
      }
    },
  );
  test(
    'public reports and direct observations load the actual subject once',
    () async {
      for (final target in ['shout', 'comment', 'privateReply']) {
        for (final fromReport in [false, true]) {
          if (target == 'privateReply' && fromReport) continue;
          var reads = 0;
          final subject = await loadModerationSanctionSubject(
            targetType: target,
            fromReport: fromReport,
            reportedPrivateAuthorId: 'unused-client-hint',
            loadSource: () async {
              reads++;
              return const ModerationSanctionSubject('actual-author', 1234);
            },
          );
          expect(subject.authorId, 'actual-author');
          expect(subject.createdAtMillis, 1234);
          expect(reads, 1);
        }
      }
    },
  );
  test(
    'unavailable public subjects and revoked access propagate before any sanction request',
    () async {
      await expectLater(
        loadModerationSanctionSubject(
          targetType: 'comment',
          fromReport: true,
          loadSource: () async => const ModerationSanctionSubject('', null),
        ),
        throwsA(code('failed-precondition')),
      );
      await expectLater(
        loadModerationSanctionSubject(
          targetType: 'comment',
          fromReport: true,
          loadSource: () async => throw FirebaseFunctionsException(
            code: 'permission-denied',
            message: 'Access revoked',
          ),
        ),
        throwsA(code('permission-denied')),
      );
    },
  );
  test(
    'one target coalesces double clicks and deeply freezes report identities',
    () async {
      final done = Completer<void>(), sent = <ModerationSanctionRequest>[];
      final gateway = ModerationSanctionGateway(
        currentUserId: () => 'mod',
        newKey: () => 'logical',
        send: (r) {
          sent.add(r);
          return done.future;
        },
      );
      final original = payload();
      final one = gateway.execute(
        userId: 'mod',
        scope: scope,
        operation: 'sanctionContent',
        payload: original,
      );
      (original['reportIds'] as List)[0] = 'changed';
      original['note'] = 'Changed reason';
      final two = gateway.execute(
        userId: 'mod',
        scope: scope,
        operation: 'sanctionContent',
        payload: payload(),
      );
      expect(sent, hasLength(1));
      expect(identical(one, two), true);
      expect(sent.single.toPayload()['reportIds'], ['a', 'b']);
      expect(sent.single.payload['note'], 'Concrete reason');
      expect(
        () => sent.single.payload['note'] = 'mutated',
        throwsUnsupportedError,
      );
      expect(
        () => (sent.single.payload['reportIds'] as List)[0] = 'mutated',
        throwsUnsupportedError,
      );
      done.complete();
      await Future.wait([one, two]);
      expect(gateway.pending('mod', scope), null);
    },
  );
  test(
    'lost response keeps the same request, key and timed attempt; changed action and reason are blocked',
    () async {
      final sent = <ModerationSanctionRequest>[];
      final gateway = ModerationSanctionGateway(
        currentUserId: () => 'mod',
        send: (r) async {
          sent.add(r);
          if (sent.length == 1) {
            throw FirebaseFunctionsException(
              code: 'unavailable',
              message: 'Lost response',
            );
          }
        },
      );
      await expectLater(
        gateway.execute(
          userId: 'mod',
          scope: scope,
          operation: 'sanctionContent',
          payload: payload(),
        ),
        throwsA(code('unavailable')),
      );
      final pending = gateway.pending('mod', scope)!;
      for (final patch in [
        {'decision': 'ban1d'},
        {'note': 'Different'},
        {
          'reportIds': ['a'],
        },
      ]) {
        await expectLater(
          gateway.execute(
            userId: 'mod',
            scope: scope,
            operation: 'sanctionContent',
            payload: {...payload(), ...patch},
          ),
          throwsA(code('already-exists')),
        );
      }
      await gateway.retry(pending);
      expect(sent, hasLength(2));
      expect(identical(sent[0], sent[1]), true);
      expect(identical(sent[0].timedAttempt, sent[1].timedAttempt), true);
      expect(gateway.pending('mod', scope), null);
    },
  );
  test(
    'definitive rejection clears pending work, and account changes cannot report success or reuse another account request',
    () async {
      var user = 'mod';
      final done = Completer<void>();
      var rejected = true;
      final gateway = ModerationSanctionGateway(
        currentUserId: () => user,
        send: (_) async {
          if (rejected) {
            throw FirebaseFunctionsException(
              code: 'permission-denied',
              message: 'Denied',
            );
          }
          await done.future;
        },
      );
      await expectLater(
        gateway.execute(
          userId: 'mod',
          scope: scope,
          operation: 'sanctionContent',
          payload: payload(),
        ),
        throwsA(code('permission-denied')),
      );
      expect(gateway.pending('mod', scope), null);
      rejected = false;
      final flight = gateway.execute(
        userId: 'mod',
        scope: scope,
        operation: 'sanctionContent',
        payload: payload(),
      );
      final assertion = expectLater(flight, throwsA(code('unauthenticated')));
      user = 'another';
      done.complete();
      await assertion;
      expect(gateway.pending('mod', scope), null);
      await expectLater(
        gateway.execute(
          userId: 'mod',
          scope: scope,
          operation: 'sanctionContent',
          payload: payload(),
        ),
        throwsA(code('unauthenticated')),
      );
    },
  );
  test(
    'role loss retires both a sanction and revocation awaiting Auth time',
    () async {
      final time = Completer<DateTime>();
      var sends = 0;
      final timed = TimedOperationGateway(
        currentUserId: () => 'mod',
        issuedAt: (_) => time.future,
        send: (_, _) async {
          sends++;
        },
      );
      final gateway = ModerationSanctionGateway(
        currentUserId: () => 'mod',
        send: (r) => timed.call(
          attempt: r.timedAttempt,
          userId: r.userId,
          operation: r.operation,
          payload: r.toPayload(),
        ),
      );
      final revokeScope = ModerationSanctionGateway.revocationScope('decision');
      final rejected = throwsA(code('unauthenticated'));
      final sanction = expectLater(
        gateway.execute(
          userId: 'mod',
          scope: scope,
          operation: 'sanctionContent',
          payload: payload(),
        ),
        rejected,
      );
      final revoke = expectLater(
        gateway.execute(
          userId: 'mod',
          scope: revokeScope,
          operation: 'revokeSanction',
          payload: {'sanctionId': 'decision', 'note': 'Synthetic'},
        ),
        rejected,
      );
      final old = gateway.pending('mod', scope)!;
      gateway.forgetUser('mod');
      expect(gateway.pending('mod', scope), isNull);
      expect(gateway.pending('mod', revokeScope), isNull);
      time.complete(DateTime.utc(2026));
      await Future.wait([sanction, revoke]);
      await expectLater(gateway.retry(old), rejected);
      expect(sends, 0);
    },
  );
  test(
    'late sanction rejection cannot clear or retry a newer request',
    () async {
      final old = Completer<void>(), fresh = Completer<void>();
      var calls = 0;
      final gateway = ModerationSanctionGateway(
        currentUserId: () => 'mod',
        send: (_) => ++calls == 1 ? old.future : fresh.future,
      );
      Future<void> submit() => gateway.execute(
        userId: 'mod',
        scope: scope,
        operation: 'sanctionContent',
        payload: payload(),
      );
      final rejected = throwsA(code('unauthenticated'));
      final first = expectLater(submit(), rejected);
      final retired = gateway.pending('mod', scope)!;
      gateway.forgetUser('mod');
      final second = submit();
      final current = gateway.pending('mod', scope)!;
      expect(current, isNot(same(retired)));
      old.completeError(
        FirebaseFunctionsException(
          code: 'permission-denied',
          message: 'Synthetic',
        ),
      );
      await first;
      await expectLater(gateway.retry(retired), rejected);
      expect(gateway.retry(current), same(second));
      fresh.complete();
      await second;
      expect(calls, 2);
      expect(gateway.pending('mod', scope), isNull);
    },
  );
  test(
    'account scopes and revocations remain separate and invalid input never sends',
    () async {
      var sends = 0;
      final gateway = ModerationSanctionGateway(
        currentUserId: () => 'mod',
        send: (_) async {
          sends++;
        },
      );
      for (final patch in [
        {'note': ''},
        {'note': 'x' * 501},
        {'expectedUserId': 'other'},
        {'idempotencyKey': 'forged'},
      ]) {
        await expectLater(
          gateway.execute(
            userId: 'mod',
            scope: scope,
            operation: 'sanctionContent',
            payload: {...payload(), ...patch},
          ),
          throwsA(code('invalid-argument')),
        );
      }
      expect(sends, 0);
      await gateway.execute(
        userId: 'mod',
        scope: ModerationSanctionGateway.revocationScope('decision'),
        operation: 'revokeSanction',
        payload: {'sanctionId': 'decision', 'note': 'Reviewed'},
      );
      expect(sends, 1);
    },
  );
  test(
    'server sanction flag is enabled only in DEV and strictly requires App Check',
    () {
      for (final environment in ['dev', 'prod']) {
        final json =
            jsonDecode(File('config/$environment.json').readAsStringSync())
                as Map<String, dynamic>;
        expect(
          WebEnvironment.fromJson(json).serverContentSanctions,
          environment == 'dev',
        );
        for (final invalid in [null, 'true', 1]) {
          expect(
            () => WebEnvironment.fromJson({
              ...json,
              'serverContentSanctions': invalid,
            }),
            throwsStateError,
          );
        }
        expect(
          () => WebEnvironment.fromJson({
            ...json,
            'serverContentSanctions': true,
            'appCheckSiteKey': null,
          }),
          throwsStateError,
        );
      }
    },
  );

  Future<void> open(
    WidgetTester tester, {
    required Future<void> Function(String, String) submit,
    required bool Function() pending,
    bool Function()? current,
    String reason = 'Concrete reason',
    String initialReason = '',
    bool revoke = false,
    void Function(bool?)? result,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                final value = await showDialog<bool>(
                  context: context,
                  barrierDismissible: false,
                  builder: (_) => ModerationSanctionDialog(
                    title: revoke ? 'Zrušit postih' : 'Potvrdit postih',
                    userId: 'author',
                    actions: [revoke ? 'revoke' : 'warning'],
                    label: (_) => revoke ? 'Zrušit aktivní postih' : 'Varování',
                    initialReason: initialReason,
                    isCurrent: current ?? () => true,
                    hasPending: pending,
                    onSubmit: submit,
                  ),
                );
                result?.call(value);
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    if (reason.isNotEmpty && !pending()) {
      await tester.enterText(find.byType(TextField), reason);
      await tester.pumpAndSettle();
    }
  }

  testWidgets('a pending revocation keeps its user-readable reason locked', (
    tester,
  ) async {
    final submitted = <String>[];
    await open(
      tester,
      revoke: true,
      initialReason: 'Original reason',
      pending: () => true,
      submit: (action, reason) async => submitted.add('$action/$reason'),
    );
    expect(find.text('Reason for revocation'), findsOneWidget);
    expect(find.textContaining('reporter’s identity'), findsOneWidget);
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.enabled, isFalse);
    expect(field.controller!.text, 'Original reason');
    await tester.tap(find.text('Retry original decision'));
    await tester.pumpAndSettle();
    expect(submitted, ['revoke/Original reason']);
  });

  testWidgets(
    'confirmation remains busy and blocks cancellation until the result arrives',
    (tester) async {
      final done = Completer<void>();
      bool? result;
      await open(
        tester,
        submit: (_, _) => done.future,
        pending: () => false,
        result: (v) => result = v,
      );
      await tester.tap(find.text('Confirm decision'));
      await tester.pump();
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).enabled, false);
      expect(
        tester
            .widget<TextButton>(find.widgetWithText(TextButton, 'Cancel'))
            .onPressed,
        null,
      );
      done.complete();
      await tester.pumpAndSettle();
      expect(result, true);
      expect(find.byType(ModerationSanctionDialog), findsNothing);
    },
  );
  testWidgets(
    'unknown result freezes reason and retries the actual original gateway request',
    (tester) async {
      final sent = <ModerationSanctionRequest>[];
      final gateway = ModerationSanctionGateway(
        currentUserId: () => 'mod',
        send: (r) async {
          sent.add(r);
          if (sent.length == 1) {
            throw FirebaseFunctionsException(
              code: 'unavailable',
              message: 'Lost response',
            );
          }
        },
      );
      await open(
        tester,
        pending: () => gateway.pending('mod', scope) != null,
        submit: (action, reason) => gateway.execute(
          userId: 'mod',
          scope: scope,
          operation: 'sanctionContent',
          payload: {...payload(), 'decision': action, 'note': reason},
        ),
      );
      await tester.tap(find.text('Confirm decision'));
      await tester.pumpAndSettle();
      expect(find.text('Retry original decision'), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).enabled, false);
      await tester.tap(find.text('Retry original decision'));
      await tester.pumpAndSettle();
      expect(sent, hasLength(2));
      expect(identical(sent[0], sent[1]), true);
      expect(find.byType(ModerationSanctionDialog), findsNothing);
    },
  );
  testWidgets('empty reason and explicit cancellation never submit', (
    tester,
  ) async {
    var sends = 0;
    bool? result;
    await open(
      tester,
      reason: '',
      initialReason: 'Synthetic report details',
      pending: () => false,
      submit: (_, _) async {
        sends++;
      },
      result: (v) => result = v,
    );
    expect(find.text('Reason for sanction'), findsOneWidget);
    expect(find.textContaining('reporter’s identity'), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      isEmpty,
    );
    await tester.tap(find.text('Confirm decision'));
    await tester.pumpAndSettle();
    expect(sends, 0);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(result, false);
    expect(sends, 0);
  });
  testWidgets(
    'account change during completion cannot return a successful decision',
    (tester) async {
      var current = true;
      final done = Completer<void>();
      bool? result;
      await open(
        tester,
        pending: () => false,
        current: () => current,
        submit: (_, _) => done.future,
        result: (v) => result = v,
      );
      await tester.tap(find.text('Confirm decision'));
      await tester.pump();
      current = false;
      done.complete();
      await tester.pumpAndSettle();
      expect(result, false);
    },
  );
}
