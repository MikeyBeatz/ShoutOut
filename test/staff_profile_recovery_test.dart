import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_entry.dart';
import 'package:shoutout/app_locale.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';

const uid = 'test-viewer';

class _Metadata extends Fake implements SnapshotMetadata {
  _Metadata(this.isFromCache, this.hasPendingWrites);
  @override
  final bool isFromCache;
  @override
  final bool hasPendingWrites;
}

class _Profile {
  _Profile({
    bool cache = false,
    bool pending = false,
    this.id = uid,
    this.exists = true,
  }) : metadata = _Metadata(cache, pending);
  final String id;
  final bool exists;
  final SnapshotMetadata metadata;
}

void main() {
  late StreamController<_Profile> changes;
  late Completer<_Profile> server;
  late AppLocaleController locale;
  late int reads;
  late bool current;

  void start() {
    feedAccess.retainIdentity(uid);
    changes = StreamController<_Profile>.broadcast();
    server = Completer<_Profile>();
    locale = AppLocaleController(write: (_) async {});
    current = true;
    reads = 0;
  }

  tearDown(() async {
    feedAccess.retainIdentity(null);
    locale.dispose();
    await changes.close();
  });

  Stream<_Profile> retry() => recoverStaffProfile(
    matchesViewer: (doc) => doc.id == uid,
    confirmed: (doc) => confirmedProfile(doc.metadata),
    live: changes.stream,
    readServer: () {
      reads++;
      return server.future;
    },
    isCurrent: () => current,
  );

  Widget app() => ValueListenableBuilder<Locale?>(
    valueListenable: locale,
    builder: (_, selected, child) => MaterialApp(
      locale: selected,
      localizationsDelegates: appLocalizationDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: AccountEntryStream<_Profile>(
        check: AccountCheck.profile,
        stream: changes.stream,
        reconnect: retry,
        isCurrent: () => current,
        signOut: () => fail('unexpected sign out'),
        builder: (_, snapshot, waiting) {
          final doc = snapshot.data;
          if (doc == null || !doc.exists) return waiting;
          return FeedAccessBoundary(
            access: feedAccess,
            uid: uid,
            profileConfirmed: confirmedProfile(doc.metadata),
            waiting: waiting,
            child: const Text('staff'),
          );
        },
      ),
    ),
  );

  Future<void> tick(WidgetTester tester, [int seconds = 0]) async {
    await tester.pump(Duration(seconds: seconds));
    await tester.pump();
    await tester.pump();
  }

  testWidgets('a stalled watch after a language write can use server proof', (
    tester,
  ) async {
    start();
    await locale.select('cs');
    await tester.pumpWidget(app());
    await tick(tester);
    changes.add(_Profile(pending: true));
    await tick(tester);
    await locale.select('en');
    await tick(tester);
    await tick(tester, 3);
    changes.add(_Profile(cache: true));
    await tick(tester);
    expect(feedAccess.value, isNull);
    server.complete(_Profile());
    await tick(tester);
    expect(find.text('staff'), findsOneWidget);
    expect(reads, 1);
  });

  for (final code in languageNames.keys) {
    for (final seconds in [0, 1, 4]) {
      testWidgets(
        'enter during $code write, acknowledgement after ${seconds}s',
        (tester) async {
          start();
          tester.view.devicePixelRatio = 1;
          tester.view.physicalSize = const Size(360, 740);
          addTearDown(tester.view.reset);
          final previous = code == 'cs' ? 'fr' : 'cs';
          await locale.select(previous);
          final write = Completer<void>();
          final selected = locale.selectForProfile(
            code,
            isCurrent: () => current,
            update: (value) {
              expect(value, code);
              return write.future;
            },
          );
          await tester.pumpWidget(app());
          await tick(tester);
          changes.add(_Profile(pending: true));
          await tick(tester);
          expect(feedAccess.value, isNull);
          expect(locale.value, Locale(previous));
          await tick(tester, seconds);
          if (seconds >= 3) {
            // The server can confirm the profile while the SDK is still
            // waiting for this device's language write to be acknowledged.
            expect(reads, 1);
            server.complete(_Profile());
            await tick(tester);
            expect(find.text('staff'), findsOneWidget);
          }
          write.complete();
          await tick(tester);
          expect(await selected, isTrue);
          changes.add(_Profile());
          await tester.pumpAndSettle();
          await tick(tester, 12);
          expect(find.text('staff'), findsOneWidget);
          expect(
            Localizations.localeOf(
              tester.element(find.text('staff')),
            ).languageCode,
            code,
          );
          expect(reads, seconds >= 3 ? 1 : 0);
        },
      );
    }
  }

  for (final invalid in [
    'cached',
    'pending',
    'missing',
    'wrong user',
    'failed',
  ]) {
    testWidgets(
      '$invalid direct result cannot admit, late listener can recover',
      (tester) async {
        start();
        await tester.pumpWidget(app());
        await tick(tester);
        await tick(tester, 3);
        if (invalid == 'failed') {
          server.completeError(StateError('private'));
        } else {
          server.complete(
            _Profile(
              cache: invalid == 'cached',
              pending: invalid == 'pending',
              exists: invalid != 'missing',
              id: invalid == 'wrong user' ? 'wrong' : uid,
            ),
          );
        }
        await tick(tester);
        await tick(tester, 7);
        expect(find.text('P1'), findsOneWidget);
        expect(feedAccess.value, isNull);
        expect(reads, 1);
        changes.add(_Profile());
        await tester.pumpAndSettle();
        expect(find.text('staff'), findsOneWidget);
      },
    );
  }

  testWidgets(
    'a manual retry does not admit the late response to the first read',
    (tester) async {
      start();
      await tester.pumpWidget(app());
      await tick(tester);
      await tick(tester, 3);
      final old = server;
      await tick(tester, 7);
      server = Completer<_Profile>();
      await tester.tap(find.byType(FilledButton));
      await tick(tester);
      expect(reads, 2);
      old.complete(_Profile());
      await tick(tester);
      expect(feedAccess.value, isNull);
      server.complete(_Profile());
      await tester.pumpAndSettle();
      expect(find.text('staff'), findsOneWidget);
    },
  );

  for (final signal in [
    'removed',
    'new profile',
    'denied',
    'exit',
    'account changed',
  ]) {
    test('server read cannot supersede $signal', () async {
      start();
      final events = <_Profile>[];
      final errors = <Object>[];
      final sub = retry().listen(events.add, onError: errors.add);
      final latest = _Profile(exists: signal != 'removed');
      switch (signal) {
        case 'removed':
        case 'new profile':
          changes.add(latest);
        case 'denied':
          changes.addError(StateError('denied'));
        case 'exit':
          await sub.cancel();
        case 'account changed':
          current = false;
      }
      await Future<void>.delayed(Duration.zero);
      server.complete(_Profile());
      await Future<void>.delayed(Duration.zero);
      expect(
        events,
        signal == 'removed' || signal == 'new profile' ? [latest] : isEmpty,
      );
      expect(errors, signal == 'denied' ? hasLength(1) : isEmpty);
      await sub.cancel();
      expect(changes.hasListener, isFalse);
    });
  }

  test(
    'cache replay cannot undo a verified profile, confirmed removal wins',
    () async {
      start();
      final events = <_Profile>[];
      final sub = retry().listen(events.add);
      final direct = _Profile(), deleted = _Profile(exists: false);
      server.complete(direct);
      await Future<void>.delayed(Duration.zero);
      changes.add(_Profile(cache: true));
      changes.add(_Profile(pending: true));
      changes.add(deleted);
      await Future<void>.delayed(Duration.zero);
      expect(events, [direct, deleted]);
      await sub.cancel();
    },
  );

  test(
    'late language write cannot replace another choice or a new login',
    () async {
      start();
      final first = Completer<void>(), second = Completer<void>();
      final old = locale.selectForProfile(
        'en',
        isCurrent: () => current,
        update: (_) => first.future,
      );
      final latest = locale.selectForProfile(
        'fr',
        isCurrent: () => current,
        update: (_) => second.future,
      );
      second.complete();
      expect(await latest, isTrue);
      first.complete();
      expect(await old, isNull);
      final epoch = feedAccess.identityEpoch;
      final account = Completer<void>();
      final stale = locale.selectForProfile(
        'en',
        isCurrent: () => epoch == feedAccess.identityEpoch,
        update: (_) => account.future,
      );
      feedAccess.retainIdentity(null);
      feedAccess.retainIdentity(uid);
      account.complete();
      expect(await stale, isNull);
      expect(locale.value, const Locale('fr'));
      await expectLater(
        locale.selectForProfile(
          'en',
          isCurrent: () => current,
          update: (_) async => throw StateError('failed'),
        ),
        throwsStateError,
      );
      expect(locale.value, const Locale('fr'));
    },
  );
}
