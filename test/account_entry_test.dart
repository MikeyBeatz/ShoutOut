import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_entry.dart';
import 'package:shoutout/account_deletion.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/loading_logo.dart';
import 'account_deletion_gate_test.dart' show TestUser, status;

void main() {
  const uid = 'sample';
  late StreamController<bool> shared, fresh;
  late int refreshes, signOuts;
  late bool current;

  setUp(() {
    feedAccess.retainIdentity(uid);
    shared = StreamController<bool>.broadcast();
    fresh = StreamController<bool>.broadcast();
    refreshes = signOuts = 0;
    current = true;
  });
  tearDown(() async {
    feedAccess.retainIdentity(null);
    await shared.close();
    await fresh.close();
  });

  Widget profile(String lang, {String viewer = uid, bool staff = true}) =>
      MaterialApp(
        locale: Locale(lang),
        localizationsDelegates: appLocalizationDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: AccountEntryStream<bool>(
          key: ValueKey(viewer),
          check: AccountCheck.profile,
          autoReconnect: staff,
          stream: shared.stream,
          isCurrent: () => current,
          reconnect: () {
            refreshes++;
            return fresh.stream;
          },
          signOut: () => signOuts++,
          builder: (context, snapshot, waiting) => snapshot.hasData
              ? FeedAccessBoundary(
                  access: feedAccess,
                  uid: viewer,
                  profileConfirmed: snapshot.data!,
                  waiting: waiting,
                  child: Text('admitted-$viewer'),
                )
              : waiting,
        ),
      );

  Future<void> tick(WidgetTester tester, [int seconds = 0]) async {
    await tester.pump(Duration(seconds: seconds));
    await tester.pump();
  }

  testWidgets(
    'home stays subscribed through the timeout and accepts a late confirmation',
    (tester) async {
      await tester.pumpWidget(profile('en', staff: false));
      shared.add(false);
      await tick(tester);
      await tick(tester, 3);
      expect(refreshes, 0);
      expect(find.text('Log out'), findsNothing);
      await tick(tester, 6);
      expect(refreshes, 0);
      expect(find.text('P1'), findsOneWidget);
      expect(find.text('Log out'), findsOneWidget);
      expect(feedAccess.value, isNull);
      shared.add(true);
      await tester.pumpAndSettle();
      expect(find.text('admitted-$uid'), findsOneWidget);
      expect(find.text('Log out'), findsNothing);
      expect(signOuts, 0);
    },
  );

  testWidgets('an actual failure immediately offers a way out', (tester) async {
    await tester.pumpWidget(profile('en', staff: false));
    await tick(tester);
    shared.addError(StateError('offline'));
    await tick(tester);
    expect(find.byType(LoadingLogo), findsNothing);
    expect(find.byType(FilledButton), findsOneWidget);
    await tester.tap(find.text('Log out'));
    expect(signOuts, 1);
    expect(refreshes, 0);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  for (final language in ['en', 'fr']) {
    testWidgets(
      'a pending profile after switching to $language recovers without going back',
      (tester) async {
        await tester.pumpWidget(profile('cs'));
        await tick(tester);
        expect(shared.hasListener, isTrue);
        shared.add(false);
        await tick(tester);
        await tester.pumpWidget(profile(language));
        await tick(tester, 3);
        expect(refreshes, 1);
        expect(shared.hasListener, isFalse);
        expect(fresh.hasListener, isTrue);
        expect(feedAccess.value, isNull);
        fresh.add(false);
        await tick(tester);
        expect(feedAccess.value, isNull);
        fresh.add(true);
        await tester.pumpAndSettle();
        expect(find.text('admitted-$uid'), findsOneWidget);
        expect(feedAccess.value, uid);
        fresh.add(false);
        await tick(tester, 15);
        expect(find.text('admitted-$uid'), findsOneWidget);
        expect(refreshes, 1);
        expect(signOuts, 0);
      },
    );
  }

  testWidgets('no reattach on a fast response and no timer after leaving', (
    tester,
  ) async {
    await tester.pumpWidget(profile('fr'));
    await tick(tester);
    expect(shared.hasListener, isTrue);
    shared.add(true);
    await tester.pumpAndSettle();
    await tick(tester, 10);
    expect(refreshes, 0);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(profile('en'));
    await tick(tester, 1);
    await tester.pumpWidget(const SizedBox.shrink());
    await tick(tester, 10);
    expect(refreshes, 0);
    expect(shared.hasListener, isFalse);
  });

  testWidgets(
    'hidden mobile page waits until visible and retries once, explicit retry is bounded',
    (tester) async {
      tester.view.physicalSize = const Size(320, 480);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      addTearDown(
        () => tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        ),
      );
      await tester.pumpWidget(profile('en'));
      await tick(tester);
      expect(find.byType(LoadingLogo), findsOneWidget);
      expect(find.text('Log out'), findsNothing);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      await tick(tester, 15);
      expect(refreshes, 0);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tick(tester, 3);
      expect(find.text('Log out'), findsNothing);
      expect(find.text('Checking your account…').hitTestable(), findsOneWidget);
      await tick(tester, 6);
      await tick(tester, 30);
      expect(refreshes, 1);
      expect(find.text('P1'), findsOneWidget);
      expect(find.byType(LoadingLogo), findsNothing);
      expect(find.text('Log out'), findsOneWidget);
      final button = tester.widget<FilledButton>(find.byType(FilledButton));
      button.onPressed!();
      button.onPressed!();
      await tick(tester);
      expect(refreshes, 2);
      expect(find.text('P1'), findsNothing);
      expect(find.text('Log out'), findsNothing);
      await tick(tester, 7);
      expect(refreshes, 2);
      expect(find.text('P1'), findsOneWidget);
      expect(feedAccess.value, isNull);
      fresh.add(true);
      await tester.pumpAndSettle();
      expect(find.text('admitted-$uid'), findsOneWidget);
    },
  );

  testWidgets('a superseded account cannot retry or admit a late response', (
    tester,
  ) async {
    await tester.pumpWidget(profile('en'));
    await tick(tester);
    expect(shared.hasListener, isTrue);
    shared.addError(StateError('private diagnostic'));
    await tick(tester);
    expect(find.text('P1'), findsOneWidget);
    expect(find.textContaining('private'), findsNothing);
    final retry = tester
        .widget<FilledButton>(find.byType(FilledButton))
        .onPressed!;
    current = false;
    feedAccess.retainIdentity('other');
    retry();
    expect(refreshes, 0);
    await tester.pumpWidget(profile('fr', viewer: 'other'));
    retry();
    fresh.add(true);
    await tick(tester);
    expect(feedAccess.value, isNull);
    expect(refreshes, 0);
    expect(signOuts, 0);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'admin cannot pass D1 with a cached absence, pending write or known deletion',
    (tester) async {
      final source = StreamController<AccountDeletionStatus>.broadcast();
      await tester.pumpWidget(
        MaterialApp(
          home: DeletionRequestGate(
            user: TestUser(uid),
            staffEntry: true,
            requestStream: source.stream,
            child: const Text('admin'),
          ),
        ),
      );
      source.add(status(uid, null, cached: true));
      await tick(tester, 3);
      source.add(status(uid, null, pendingWrites: true));
      await tick(tester, 6);
      expect(find.text('D1'), findsOneWidget);
      expect(find.text('admin'), findsNothing);
      final retry = find.byType(FilledButton);
      expect(
        find.text(tr(tester.element(retry), 'Zkusit znovu')),
        findsOneWidget,
      );
      await tester.tap(retry);
      await tick(tester);
      source.add(status('wrong', null));
      await tick(tester);
      expect(find.text('admin'), findsNothing);
      source.add(status(uid, {'status': 'pending'}, cached: true));
      await tick(tester);
      source.addError(StateError('offline'));
      await tick(tester, 12);
      expect(find.text('Continue deleting the account'), findsOneWidget);
      expect(find.text('admin'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      await source.close();
    },
  );
}
