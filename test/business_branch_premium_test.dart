import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/business_branch_premium_selection.dart';
import 'package:shoutout/business_premium_admin.dart';
import 'package:shoutout/business_premium_client.dart';
import 'package:shoutout/business_premium_controls.dart';
import 'package:shoutout/business_premium_text.dart';
import 'package:shoutout/business_review_gateway.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/web_environment.dart';

void main() {
  test(
    'branch entitlement has no global fallback and validates branch identity',
    () {
      final at = Timestamp.now();
      final data = <String, dynamic>{
        'schemaVersion': 1,
        'userId': 'u',
        'businessLocationId': 'one',
        'active': true,
        'revision': 1,
        'updatedAt': at,
        'profileCreateTime': at,
        'locationCreateTime': at,
      };
      expect(
        businessPremiumDocument('u', locationId: 'one'),
        'businessProfiles/u/locations/one/entitlements/premium',
      );
      expect(
        BusinessPremiumState.parse(null, 'u', locationId: 'one').active,
        isFalse,
      );
      expect(
        BusinessPremiumState.parse(data, 'u', locationId: 'one').active,
        isTrue,
      );
      for (final patch in [
        {'businessLocationId': 'two'},
        {'userId': 'other'},
        {'locationCreateTime': null},
        {'extra': true},
      ]) {
        expect(
          () => BusinessPremiumState.parse(
            {...data, ...patch},
            'u',
            locationId: 'one',
          ),
          throwsStateError,
        );
      }
      expect(() => BusinessPremiumState.parse(data, 'u'), throwsStateError);
    },
  );

  test(
    'branch client defaults off and requires the complete existing premium path',
    () {
      final config =
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(
        WebEnvironment.fromJson(config).serverBusinessBranchPremium,
        isFalse,
      );
      expect(
        WebEnvironment.fromJson({
          ...config,
          'serverBusinessPremium': true,
          'serverBusinessBranchPremium': true,
        }).serverBusinessBranchPremium,
        isTrue,
      );
      for (final patch in [
        {'serverBusinessBranchPremium': 'yes'},
        {'serverBusinessBranchPremium': true, 'serverBusinessPremium': false},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...config, ...patch}),
          throwsStateError,
        );
      }
    },
  );

  test(
    'branch switches clear eligibility immediately; stale errors, account changes and disposal cannot grant it',
    () async {
      var uid = 'u';
      final one = StreamController<BusinessPremiumState>(sync: true),
          two = StreamController<BusinessPremiumState>(sync: true);
      final selection = BranchPremiumSelection(
        userId: 'u',
        currentUserId: () => uid,
        watch: (id) => id == 'one' ? one.stream : two.stream,
      );
      selection.select('one');
      one.add(const BusinessPremiumState(true, 1));
      expect(selection.available, isTrue);
      selection.select('two');
      expect(selection.available, isFalse);
      expect(selection.loaded, isFalse);
      one.add(const BusinessPremiumState(true, 2));
      expect(selection.available, isFalse);
      two.addError(StateError('offline'));
      expect(selection.failed, isTrue);
      expect(selection.available, isFalse);
      two.add(const BusinessPremiumState(false, 1));
      expect(selection.failed, isFalse);
      expect(selection.loaded, isTrue);
      uid = 'other';
      two.add(const BusinessPremiumState(true, 2));
      expect(selection.available, isFalse);
      selection.dispose();
      two.add(const BusinessPremiumState(true, 3));
      await one.close();
      await two.close();
    },
  );

  testWidgets(
    'a pending decision for branch A cannot be retried from branch B',
    (tester) async {
      final sent = <BusinessReviewRequest>[];
      final gateway = BusinessReviewGateway(
        currentUserId: () => 'admin',
        targetField: 'businessId',
        validateDecision: (_) => true,
        send: (r) async {
          sent.add(r);
          throw FirebaseFunctionsException(
            code: 'unavailable',
            message: 'offline',
          );
        },
      );
      await expectLater(
        gateway.execute(
          userId: 'admin',
          applicationId: 'business',
          payload: {
            'businessLocationId': 'one',
            'active': true,
            'expectedRevision': 0,
          },
        ),
        throwsA(isA<FirebaseFunctionsException>()),
      );
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('cs'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: appLocalizationDelegates,
          home: Scaffold(
            body: BusinessPremiumAdminPanel(
              businessId: 'business',
              locationId: 'two',
              states: Stream.value(const BusinessPremiumState(false, 0)),
              client: gateway,
              currentUserId: () => 'admin',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text(premiumText('otherBranchPending', 'cs')),
        findsOneWidget,
      );
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
      expect(sent, hasLength(1));
      expect(sent.single.payload['businessLocationId'], 'one');
      expect(gateway.pending('admin', 'business'), isNotNull);
    },
  );

  testWidgets(
    'other branch unlocks after pending decision completes without reopening the admin',
    (tester) async {
      final gate = Completer<void>();
      final gateway = BusinessReviewGateway(
        currentUserId: () => 'admin',
        targetField: 'businessId',
        validateDecision: (_) => true,
        send: (_) => gate.future,
      );
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('cs'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: appLocalizationDelegates,
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, update) => Column(
                children: [
                  for (final id in ['one', 'two'])
                    BusinessPremiumAdminPanel(
                      key: ValueKey(id),
                      businessId: 'business',
                      locationId: id,
                      states: Stream.value(
                        const BusinessPremiumState(false, 0),
                      ),
                      client: gateway,
                      currentUserId: () => 'admin',
                      onPendingChanged: () => update(() {}),
                    ),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final first = find.descendant(
        of: find.byKey(const ValueKey('one')),
        matching: find.byType(FilledButton),
      );
      final second = find.descendant(
        of: find.byKey(const ValueKey('two')),
        matching: find.byType(FilledButton),
      );
      expect(tester.widget<FilledButton>(second).onPressed, isNotNull);
      await tester.tap(first);
      await tester.pump();
      expect(tester.widget<FilledButton>(second).onPressed, isNull);
      expect(
        gateway.pending('admin', 'business')!.payload['businessLocationId'],
        'one',
      );
      gate.complete();
      await tester.pumpAndSettle();
      expect(gateway.pending('admin', 'business'), isNull);
      expect(tester.widget<FilledButton>(second).onPressed, isNotNull);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'branch selection gate is readable and disables premium in both themes and all languages',
    (tester) async {
      tester.view.resetPhysicalSize();
      tester.view.physicalSize = const Size(640, 1440);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      for (final locale in AppLocalizations.supportedLocales) {
        for (final theme in Brightness.values) {
          await tester.pumpWidget(
            MaterialApp(
              locale: locale,
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: appLocalizationDelegates,
              theme: ThemeData(brightness: theme),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(
                  context,
                ).copyWith(textScaler: const TextScaler.linear(2)),
                child: child!,
              ),
              home: Scaffold(
                body: SingleChildScrollView(
                  child: BusinessPremiumControls(
                    locationSelected: false,
                    available: true,
                    loaded: true,
                    failed: false,
                    busy: false,
                    extended: false,
                    days: 3,
                    promoted: false,
                    onExtended: (_) => fail('disabled'),
                    onDays: (_) => fail('disabled'),
                    onPromoted: (_) => fail('disabled'),
                    durationLabel: (d) => '$d',
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(
            find.text(premiumText('selectBranch', locale.languageCode)),
            findsOneWidget,
          );
          expect(
            tester.widget<ExpansionTile>(find.byType(ExpansionTile)).enabled,
            isFalse,
          );
          expect(tester.takeException(), isNull);
        }
      }
    },
  );
}
