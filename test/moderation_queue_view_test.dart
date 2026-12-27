import 'dart:async';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/loading_logo.dart';
import 'package:shoutout/moderation_queue_client.dart';
import 'package:shoutout/moderation_queue_view.dart';
import 'package:shoutout/moderation_case_decision_panel.dart';
import 'moderation_queue_client_test.dart' as fixture;

void main() {
  testWidgets(
    'queue uses the logo only for the first page and keeps filters visible',
    (tester) async {
      var response = Completer<Map<String, dynamic>>();
      final controller = ModerationQueueController(
        currentUserId: () => 'a',
        send: (_, _) => response.future,
      )..refresh();
      addTearDown(controller.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ModerationQueueView(
              controller: controller,
              locationFilter: const Text('Area'),
              onOpen: (_) async {},
            ),
          ),
        ),
      );
      expect(find.text('Area'), findsOneWidget);
      expect(find.byType(LoadingLogo), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);
      expect(find.text('No open reports.'), findsNothing);

      response.complete(fixture.page([], 1));
      await tester.pumpAndSettle();
      response = Completer<Map<String, dynamic>>();
      await tester.tap(find.text('Load more'));
      await tester.pump();
      expect(find.byType(LoadingLogo), findsNothing);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);

      response.complete(fixture.page([1], 2));
      await tester.pumpAndSettle();
      response = Completer<Map<String, dynamic>>();
      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pump();
      expect(find.text('Synthetic'), findsOneWidget);
      expect(find.byType(LoadingLogo), findsNothing);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);

      response.completeError(StateError('offline'));
      await tester.pumpAndSettle();
      expect(find.text('Reports could not be loaded.'), findsOneWidget);
      expect(find.text('Synthetic'), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);
      response = Completer<Map<String, dynamic>>();
      await tester.tap(find.byType(ChoiceChip).at(1));
      await tester.pump();
      expect(find.byType(LoadingLogo), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);
      response.complete(fixture.page([]));
      await tester.pumpAndSettle();
      expect(find.byType(LoadingLogo), findsNothing);
    },
  );

  testWidgets(
    'a partly escalated case can finish its original decision without offering another effect',
    (tester) async {
      var completed = 0;
      final data = fixture.row(1)
        ..addAll({
          'pendingCount': 3,
          'openCount': 1,
          'escalatedCount': 2,
          'appliedDecision': 'escalate',
        });
      final client = ModerationCaseDecisionClient(
        currentUserId: () => 'a',
        issuedAt: (_) async => DateTime.utc(2026),
        newNonce: () => 'b' * 32,
        send: (_, payload) async {
          expect(payload['decision'], 'escalate');
          return {'status': 'complete'};
        },
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ModerationCaseDecisionPanel(
              record: ModerationCaseRecord.fromJson(data),
              isSenior: false,
              currentUserId: () => 'a',
              client: client,
              failureText: (_, _) => 'Synthetic failure',
              onComplete: () => completed++,
              decisionItems: (_) => const [],
            ),
          ),
        ),
      );
      expect(find.byType(DropdownButtonFormField<String>), findsNothing);
      expect(find.text('Original decision'), findsOneWidget);
      await tester.tap(find.text('Continue decision'));
      await tester.pumpAndSettle();
      expect(completed, 1);
      expect(tester.takeException(), null);
    },
  );
  testWidgets(
    'case footer follows all50 cards, append preserves position and open errors stay handled',
    (tester) async {
      var calls = 0;
      final controller = ModerationQueueController(
        currentUserId: () => 'a',
        send: (_, p) async {
          calls++;
          return p['cursor'] == null
              ? fixture.page(List.generate(50, (n) => n + 1), 1)
              : fixture.page([51]);
        },
      );
      await controller.refresh();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ModerationQueueView(
              controller: controller,
              onOpen: (_) async => throw StateError('Synthetic open failure'),
            ),
          ),
        ),
      );
      expect(find.text('Load more'), findsNothing);
      await tester.drag(find.byType(ListView), const Offset(0, -20000));
      await tester.pumpAndSettle();
      final position = tester
          .state<ScrollableState>(find.byType(Scrollable))
          .position;
      final before = position.pixels;
      await tester.tap(find.text('Load more'));
      await tester.pumpAndSettle();
      expect(calls, 2);
      expect(position.pixels, before);
      expect(controller.items.length, 51);
      await tester.tap(find.byType(ListTile).last);
      await tester.pumpAndSettle();
      expect(find.text('The case could not be opened.'), findsOneWidget);
      expect(tester.takeException(), null);
      await tester.pumpWidget(const SizedBox());
      controller.dispose();
    },
  );

  testWidgets(
    'sanction validates reason, confirms once and retries one frozen intent with progress',
    (tester) async {
      var starts = 0, completed = 0;
      var uid = 'a';
      final step = Completer<Map<String, dynamic>>();
      final payloads = <Map<String, dynamic>>[];
      final client = ModerationCaseDecisionClient(
        currentUserId: () => uid,
        issuedAt: (_) async => DateTime.utc(2026),
        newNonce: () => 'b' * 32,
        send: (operation, payload) async {
          if (operation == 'startModerationCaseDecision') {
            payloads.add(Map.from(payload));
            if (++starts == 1) {
              throw FirebaseFunctionsException(
                code: 'unavailable',
                message: 'Synthetic',
              );
            }
            return {'status': 'processing', 'jobId': 'c' * 64};
          }
          return step.future;
        },
      );
      Widget panel() => MaterialApp(
        home: Scaffold(
          body: ModerationCaseDecisionPanel(
            record: ModerationCaseRecord.fromJson(fixture.row(1)),
            isSenior: true,
            currentUserId: () => uid,
            client: client,
            failureText: (_, _) => 'Synthetic failure',
            onComplete: () => completed++,
            decisionItems: (_) => const [
              DropdownMenuItem(value: 'approve', child: Text('Approve')),
              DropdownMenuItem(value: 'warning', child: Text('Varování')),
            ],
          ),
        ),
      );
      await tester.pumpWidget(panel());
      Future<void> select(String label) async {
        await tester.tap(find.byType(DropdownButtonFormField<String>));
        await tester.pumpAndSettle();
        await tester.tap(find.text(label).last);
        await tester.pumpAndSettle();
      }

      final field = find.byType(TextField);
      String draft() => tester.widget<TextField>(field).controller!.text;
      await select('Approve');
      expect(find.text('Internal note'), findsOneWidget);
      await tester.enterText(field, 'Internal details');
      await select('Varování');
      expect(draft(), isEmpty);
      expect(find.text('Reason for sanction'), findsOneWidget);
      expect(find.textContaining('reporter’s identity'), findsOneWidget);
      await tester.tap(find.text('Save decision'));
      await tester.pumpAndSettle();
      expect(find.text('Enter a reason for the sanction.'), findsOneWidget);
      expect(starts, 0);
      await tester.enterText(field, 'Synthetic reason');
      await select('Approve');
      expect(draft(), 'Internal details');
      expect(find.text('Enter a reason for the sanction.'), findsNothing);
      await select('Varování');
      expect(draft(), 'Synthetic reason');
      await tester.tap(find.text('Save decision'));
      await tester.pumpAndSettle();
      expect(find.text('Confirm sanction'), findsOneWidget);
      await tester.tap(find.text('Confirm decision'));
      await tester.pumpAndSettle();
      expect(find.text('Synthetic failure'), findsOneWidget);
      expect(payloads.single['note'], 'Synthetic reason');
      expect(payloads.single.values, isNot(contains('Internal details')));
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(panel());
      expect(draft(), 'Synthetic reason');
      expect(tester.widget<TextField>(field).enabled, isFalse);
      expect(find.text('Reason for sanction'), findsOneWidget);
      uid = 'other';
      await tester.tap(find.text('Continue decision'));
      await tester.pumpWidget(panel());
      expect(field, findsNothing);
      expect(starts, 1);
      uid = 'a';
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(panel());
      await tester.tap(find.text('Continue decision'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 20));
      expect(find.text('Confirm sanction'), findsNothing);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(payloads[0], payloads[1]);
      step.complete({'status': 'complete'});
      await tester.pumpAndSettle();
      expect(completed, 1);
      expect(starts, 2);
      expect(tester.takeException(), null);
    },
  );
}
