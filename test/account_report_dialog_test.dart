import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_report_dialog.dart';
import 'package:shoutout/account_report_text.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/limited_writes.dart';

void main() {
  Future<void> open(
    WidgetTester tester,
    Future<void> Function(String) send, {
    String language = 'cs',
    Brightness brightness = Brightness.light,
    double scale = 1,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: Locale(language),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: appLocalizationDelegates,
        theme: ThemeData(brightness: brightness, useMaterial3: true),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => showDialog<bool>(
                context: context,
                barrierDismissible: false,
                builder: (_) => AccountReportDialog(send: send),
              ),
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
  }

  const reason = ValueKey('account-report-reason'),
      sendKey = ValueKey('account-report-send');
  testWidgets(
    'pending send prevents duplicates, keeps draft on ambiguous failure, and retries original text',
    (tester) async {
      final calls = <String>[];
      final pending = Completer<void>();
      await open(tester, (v) {
        calls.add(v);
        return calls.length == 1 ? pending.future : Future.value();
      });
      await tester.enterText(find.byKey(reason), 'Original reason');
      await tester.tap(find.byKey(sendKey));
      await tester.pump();
      expect(
        tester.widget<FilledButton>(find.byKey(sendKey)).onPressed,
        isNull,
      );
      expect(calls, ['Original reason']);
      pending.completeError(TimeoutException('unknown'));
      await tester.pumpAndSettle();
      expect(find.text('Original reason'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('account-report-error')),
        findsOneWidget,
      );
      await tester.tap(find.byKey(sendKey));
      await tester.pumpAndSettle();
      expect(calls, ['Original reason', 'Original reason']);
      expect(find.byType(AccountReportDialog), findsNothing);
    },
  );
  for (final language in accountReportLanguages) {
    for (final brightness in Brightness.values) {
      testWidgets(
        '$language $brightness shows a localized limit and keeps a compact draft usable',
        (tester) async {
          tester.view.physicalSize = const Size(320, 700);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          await open(
            tester,
            (_) async => throw const LimitedWriteFailure(
              LimitedWriteIssue.reportDailyLimit,
            ),
            language: language,
            brightness: brightness,
            scale: 2,
          );
          await tester.enterText(find.byKey(reason), 'Preserved reason');
          await tester.tap(find.byKey(sendKey));
          await tester.pumpAndSettle();
          expect(
            find.text(accountReportText('daily', language)),
            findsOneWidget,
          );
          expect(find.text('Preserved reason'), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );
    }
  }
  testWidgets('invalid short reason never sends', (tester) async {
    var sent = 0;
    await open(tester, (_) async {
      sent++;
    });
    await tester.enterText(find.byKey(reason), 'a');
    await tester.tap(find.byKey(sendKey));
    await tester.pumpAndSettle();
    expect(sent, 0);
    expect(find.text(accountReportText('invalid', 'cs')), findsOneWidget);
  });
  test(
    'all error messages have distinct translations in all ten supported languages',
    () {
      for (final values in accountReportMessages.values) {
        expect(values.length, accountReportLanguages.length);
        expect(values.every((v) => v.trim().isNotEmpty), isTrue);
        expect(values.toSet().length, accountReportLanguages.length);
      }
    },
  );
}
