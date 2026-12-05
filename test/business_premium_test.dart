import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:shoutout/business_premium_client.dart';
import 'package:shoutout/business_premium_admin.dart';
import 'package:shoutout/help_content.dart';
import 'package:shoutout/business_premium_controls.dart';
import 'package:shoutout/business_premium_text.dart';
import 'package:shoutout/business_review_gateway.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/web_environment.dart';

void main() {
  test(
    'premium defaults off and requires explicit DEV server publication/review/App Check',
    () {
      final config =
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(WebEnvironment.fromJson(config).serverBusinessPremium, isFalse);
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverBusinessPremium': true,
        }).serverBusinessPremium,
        isTrue,
      );
      for (final patch in [
        {'serverBusinessPremium': 'true'},
        {'serverBusinessPremium': true, 'serverShoutCreation': false},
        {'serverBusinessPremium': true, 'serverBusinessReview': false},
        {'serverBusinessPremium': true, 'appCheckSiteKey': null},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...config, ...patch}),
          throwsStateError,
        );
      }
    },
  );
  test(
    'missing and revoked entitlements are locked; wrong identity and malformed states fail closed',
    () {
      expect(BusinessPremiumState.parse(null, 'u').active, isFalse);
      final good = <String, dynamic>{
        'schemaVersion': 1,
        'userId': 'u',
        'active': true,
        'revision': 1,
        'updatedAt': Timestamp.now(),
        'profileCreateTime': Timestamp.now(),
      };
      expect(BusinessPremiumState.parse(good, 'u').active, isTrue);
      expect(
        BusinessPremiumState.parse({...good, 'active': false}, 'u').active,
        isFalse,
      );
      for (final patch in [
        {'active': 'true'},
        {'userId': 'other'},
        {'revision': 0},
        {'updatedAt': 'today'},
        {'extra': true},
      ]) {
        expect(
          () => BusinessPremiumState.parse({...good, ...patch}, 'u'),
          throwsStateError,
        );
      }
    },
  );
  test(
    'every new text is supplied in all ten supported languages and real HTTP error forms map narrowly',
    () {
      expect(
        premiumLanguages.toSet(),
        AppLocalizations.supportedLocales.map((l) => l.languageCode).toSet(),
      );
      for (final values in premiumMessages.values) {
        expect(values.length, 10);
        expect(values, everyElement(isNotEmpty));
      }
      for (final language in premiumLanguages) {
        final expected = premiumText('required', language);
        for (final message in [
          'business-premium-required',
          'business-premium-required [403]',
        ]) {
          expect(
            businessPremiumFailureText(
              FirebaseFunctionsException(
                code: 'permission-denied',
                message: message,
              ),
              language,
            ),
            expected,
          );
        }
        expect(
          businessPremiumFailureText(
            FirebaseFunctionsException(
              code: 'permission-denied',
              message: 'business-premium-required [500]',
            ),
            language,
          ),
          isNull,
        );
      }
    },
  );
  BusinessReviewGateway gateway(
    String? Function() viewer,
    Future<void> Function(BusinessReviewRequest) send,
  ) => BusinessReviewGateway(
    currentUserId: viewer,
    send: send,
    targetField: 'businessId',
    newKey: () => 'key',
    validateDecision: (p) =>
        p['active'] is bool &&
        p.keys.every((k) => ['active', 'expectedRevision'].contains(k)),
  );
  test(
    'ambiguous grants retain the exact request, refuse a replacement, and clear after retry',
    () async {
      final sent = <BusinessReviewRequest>[];
      var fail = true;
      final g = gateway(() => 'admin', (r) async {
        sent.add(r);
        if (fail) {
          throw FirebaseFunctionsException(
            code: 'unavailable',
            message: 'lost',
          );
        }
      });
      await expectLater(
        g.execute(
          userId: 'admin',
          applicationId: 'business',
          payload: {'active': true, 'expectedRevision': 0},
        ),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      final pending = g.pending('admin', 'business')!;
      expect(pending.toPayload()['businessId'], 'business');
      expect(pending.toPayload().containsKey('applicationId'), isFalse);
      await expectLater(
        g.execute(
          userId: 'admin',
          applicationId: 'business',
          payload: {'active': false, 'expectedRevision': 1},
        ),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      expect(sent.length, 1);
      fail = false;
      await g.retry(pending);
      expect(identical(sent[0], sent[1]), isTrue);
      expect(g.pending('admin', 'business'), isNull);
    },
  );
  test(
    'in-flight deduplication and account epoch prevent old decisions from completing in a new account',
    () async {
      String? uid = 'admin';
      final waiting = Completer<void>();
      var sends = 0;
      final g = gateway(() => uid, (r) {
        sends++;
        return waiting.future;
      });
      final first = g.execute(
        userId: 'admin',
        applicationId: 'business',
        payload: {'active': true, 'expectedRevision': 0},
      );
      final second = g.execute(
        userId: 'admin',
        applicationId: 'business',
        payload: {'active': true, 'expectedRevision': 0},
      );
      expect(identical(first, second), isTrue);
      expect(sends, 1);
      final check = expectLater(
        first,
        throwsA(isA<FirebaseFunctionsException>()),
      );
      uid = 'other';
      g.retainViewer(uid);
      waiting.complete();
      await check;
      expect(g.pending('admin', 'business'), isNull);
    },
  );
  testWidgets(
    'premium choices fit narrow screens with large text in all ten languages and both themes',
    (tester) async {
      tester.view.physicalSize = const Size(320, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      for (final language in premiumLanguages) {
        for (final brightness in [Brightness.light, Brightness.dark]) {
          for (final available in [true, false]) {
            await tester.pumpWidget(
              MaterialApp(
                locale: Locale(language),
                supportedLocales: AppLocalizations.supportedLocales,
                localizationsDelegates: appLocalizationDelegates,
                theme: ThemeData(brightness: brightness),
                builder: (context, child) => MediaQuery(
                  data: MediaQuery.of(
                    context,
                  ).copyWith(textScaler: const TextScaler.linear(2)),
                  child: child!,
                ),
                home: Scaffold(
                  body: SingleChildScrollView(
                    child: BusinessPremiumControls(
                      key: ValueKey('$language-$brightness-$available'),
                      available: available,
                      loaded: true,
                      failed: false,
                      busy: false,
                      extended: true,
                      days: 3,
                      promoted: true,
                      onExtended: (_) {},
                      onPromoted: (_) {},
                      onDays: (_) {},
                      durationLabel: (d) => '$d',
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(
              find.text(premiumText('features', language)),
              findsOneWidget,
            );
            expect(find.byType(CheckboxListTile), findsNothing);
            await tester.tap(find.text(premiumText('features', language)));
            await tester.pumpAndSettle();
            expect(
              find.byType(CheckboxListTile),
              available ? findsNWidgets(2) : findsNothing,
            );
            final context = tester.element(
              find.byType(BusinessPremiumControls),
            );
            final help = helpTopics(context, businessPremium: true);
            expect(help.length, 8);
            expect(help[2].body, premiumText('helpCreate', language));
            expect(help[7].body, premiumText('helpBusiness', language));
            expect(
              tester.takeException(),
              isNull,
              reason: '$language $brightness available=$available',
            );
          }
        }
      }
    },
  );
  for (final theme in [Brightness.light, Brightness.dark]) {
    testWidgets(
      'admin retries the same decision even when its status stream temporarily fails ($theme)',
      (tester) async {
        final states = StreamController<BusinessPremiumState>();
        addTearDown(states.close);
        final sent = <BusinessReviewRequest>[];
        var fail = true;
        final g = gateway(() => 'admin', (r) async {
          sent.add(r);
          if (fail) {
            throw FirebaseFunctionsException(
              code: 'unavailable',
              message: 'lost',
            );
          }
        });
        await tester.pumpWidget(
          MaterialApp(
            locale: const Locale('cs'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: appLocalizationDelegates,
            theme: ThemeData(brightness: theme),
            home: Scaffold(
              body: BusinessPremiumAdminPanel(
                businessId: 'business',
                states: states.stream,
                client: g,
                currentUserId: () => 'admin',
              ),
            ),
          ),
        );
        states.add(const BusinessPremiumState(false, 0));
        await tester.pumpAndSettle();
        await tester.tap(find.text(premiumText('enable', 'cs')));
        await tester.pumpAndSettle();
        expect(sent.single.payload, {'active': true, 'expectedRevision': 0});
        states.addError(StateError('temporary read failure'));
        await tester.pumpAndSettle();
        expect(find.text(premiumText('retry', 'cs')), findsOneWidget);
        fail = false;
        await tester.tap(find.text(premiumText('retry', 'cs')));
        await tester.pumpAndSettle();
        expect(sent.length, 2);
        expect(identical(sent[0], sent[1]), isTrue);
        expect(g.pending('admin', 'business'), isNull);
      },
    );
    testWidgets(
      'locked/loading/error cards cannot select premium and active card exposes exactly two options ($theme)',
      (tester) async {
        var actions = 0;
        Widget app({
          bool active = false,
          bool loaded = true,
          bool failed = false,
          bool extended = false,
        }) => MaterialApp(
          locale: const Locale('cs'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: appLocalizationDelegates,
          theme: ThemeData(brightness: theme),
          home: Scaffold(
            body: SingleChildScrollView(
              child: BusinessPremiumControls(
                available: active,
                loaded: loaded,
                failed: failed,
                busy: false,
                extended: extended,
                days: 3,
                promoted: false,
                onExtended: (_) => actions++,
                onPromoted: (_) => actions++,
                onDays: (_) => actions++,
                durationLabel: (d) => '$d dní',
              ),
            ),
          ),
        );
        for (final state in [
          (false, true, false),
          (true, false, false),
          (true, true, true),
        ]) {
          await tester.pumpWidget(
            app(active: state.$1, loaded: state.$2, failed: state.$3),
          );
          await tester.pumpAndSettle();
          expect(
            tester.widget<ExpansionTile>(find.byType(ExpansionTile)).enabled,
            isFalse,
          );
          await tester.tap(find.text(premiumText('features', 'cs')));
          await tester.pumpAndSettle();
          expect(find.byType(CheckboxListTile), findsNothing);
        }
        expect(actions, 0);
        await tester.pumpWidget(app(active: true, extended: true));
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNothing);
        await tester.tap(find.text(premiumText('features', 'cs')));
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNWidgets(2));
        expect(
          tester
              .widget<DropdownButtonFormField<int>>(
                find.byType(DropdownButtonFormField<int>),
              )
              .onChanged,
          isNotNull,
        );
        await tester.tap(find.text(premiumText('promote', 'cs')));
        expect(actions, 1);
        expect(tester.takeException(), isNull);
      },
    );
    testWidgets(
      'collapsed premium card preserves draft, busy state and revocation boundary ($theme)',
      (tester) async {
        var extended = false,
            promoted = false,
            available = true,
            busy = false,
            days = 3;
        late StateSetter update;
        Widget app() => MaterialApp(
          locale: const Locale('cs'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: appLocalizationDelegates,
          theme: ThemeData(brightness: theme),
          home: Scaffold(
            body: SingleChildScrollView(
              child: StatefulBuilder(
                builder: (context, set) {
                  update = set;
                  return BusinessPremiumControls(
                    available: available,
                    loaded: true,
                    failed: false,
                    busy: busy,
                    extended: extended,
                    days: days,
                    promoted: promoted,
                    onExtended: (v) => set(() => extended = v),
                    onPromoted: (v) => set(() => promoted = v),
                    onDays: (v) => set(() => days = v),
                    durationLabel: (d) => '$d dní',
                  );
                },
              ),
            ),
          ),
        );
        await tester.pumpWidget(app());
        await tester.pumpAndSettle();
        final heading = find.text(premiumText('features', 'cs'));
        expect(find.byType(CheckboxListTile), findsNothing);
        await tester.tap(heading);
        await tester.pumpAndSettle();
        await tester.tap(find.text(premiumText('extend', 'cs')));
        await tester.pumpAndSettle();
        await tester.tap(find.text('3 dní'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('7 dní').last);
        await tester.pumpAndSettle();
        await tester.tap(find.text(premiumText('promote', 'cs')));
        await tester.pumpAndSettle();
        expect((extended, days, promoted), (true, 7, true));
        await tester.tap(heading);
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNothing);
        expect((extended, days, promoted), (true, 7, true));
        await tester.tap(heading);
        await tester.pumpAndSettle();
        expect(find.text('7 dní'), findsOneWidget);
        expect(
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .every((w) => w.value == true),
          isTrue,
        );
        update(() => busy = true);
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNWidgets(2));
        expect(
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .every((w) => w.onChanged == null),
          isTrue,
        );
        update(() {
          busy = false;
          available = false;
        });
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNothing);
        await tester.tap(heading);
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNothing);
        update(() => available = true);
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNothing);
        // Reopening a new form starts closed even with a restored draft.
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpWidget(app());
        await tester.pumpAndSettle();
        expect(find.byType(CheckboxListTile), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  }
}
