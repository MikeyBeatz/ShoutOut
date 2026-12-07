import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/business_identity_admin.dart';
import 'package:shoutout/business_identity_text.dart';
import 'package:shoutout/business_review_client.dart';
import 'package:shoutout/business_review_gateway.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/web_environment.dart';

Map<String, dynamic> profile() => {
  'status': 'active',
  'officialName': 'Original Company',
  'countryCode': 'CZ',
  'registrationNumber': '00123456',
  'identityProfileCreateTime': Timestamp(1000, 123),
  'identityBinding': {
    'schemaVersion': 1,
    'key': 'a' * 64,
    'applicationCreateTime': Timestamp(900, 456),
    'authCreatedAt': Timestamp(800, 0),
  },
};
Map<String, dynamic> payload() => {
  'officialName': 'Corrected Company',
  'countryCode': 'CZ',
  'registrationNumber': '00123456',
  'note': 'Documented correction',
  'expectedRevision': 0,
  'expectedOrigin': businessIdentityOrigin(profile()),
};
void main() {
  test(
    'correction flag is strict, defaults off and requires identity claims',
    () {
      final dev =
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(
        WebEnvironment.fromJson(dev).serverBusinessIdentityCorrections,
        false,
      );
      expect(
        WebEnvironment.fromJson({
          ...dev,
          'serverBusinessIdentityClaims': true,
          'serverBusinessIdentityCorrections': true,
        }).serverBusinessIdentityCorrections,
        true,
      );
      for (final patch in [
        {'serverBusinessIdentityCorrections': null},
        {'serverBusinessIdentityCorrections': 'true'},
        {'serverBusinessIdentityCorrections': true},
      ]) {
        expect(
          () => WebEnvironment.fromJson({...dev, ...patch}),
          throwsStateError,
        );
      }
    },
  );
  test(
    'origin includes nanoseconds of profile, application and Auth and invalid states cannot construct a request',
    () {
      expect(businessIdentityOrigin(profile()), [1000, 123, 900, 456, 800, 0]);
      expect(
        businessIdentityOrigin({
          ...profile(),
          'identityProfileCreateTime': null,
        }),
        null,
      );
      expect(
        businessIdentityOrigin({
          ...profile(),
          'identityBinding': {'schemaVersion': 1, 'key': 'wrong'},
        }),
        null,
      );
      expect(validBusinessIdentityCorrectionPayload(payload()), true);
      expect(
        validBusinessIdentityCorrectionPayload({...payload(), 'note': ''}),
        false,
      );
      expect(
        validBusinessIdentityCorrectionPayload({
          ...payload(),
          'expectedOrigin': [1, 2],
        }),
        false,
      );
      expect(
        validBusinessIdentityCorrectionPayload({...payload(), 'role': 'owner'}),
        false,
      );
    },
  );
  test(
    'unknown correction preserves immutable values and origin for exact retry, and account change clears it',
    () async {
      var viewer = 'admin';
      final sent = <BusinessReviewRequest>[];
      final gateway = BusinessReviewGateway(
        currentUserId: () => viewer,
        targetField: 'businessId',
        validateDecision: validBusinessIdentityCorrectionPayload,
        newKey: () => 'fixed',
        send: (r) async {
          sent.add(r);
          if (sent.length == 1) throw TimeoutException('lost reply');
        },
      );
      final input = payload();
      await expectLater(
        gateway.execute(
          userId: 'admin',
          applicationId: 'business',
          payload: input,
        ),
        throwsA(isA<TimeoutException>()),
      );
      input['officialName'] = 'Changed external draft';
      (input['expectedOrigin'] as List<int>)[0] = 77;
      final pending = gateway.pending('admin', 'business')!;
      await gateway.retry(pending);
      expect(identical(sent[0], sent[1]), true);
      expect(sent.last.payload['officialName'], 'Corrected Company');
      expect(sent.last.toPayload()['businessId'], 'business');
      expect(sent.last.payload['expectedOrigin'], [
        1000,
        123,
        900,
        456,
        800,
        0,
      ]);
      viewer = 'other';
      expect(gateway.pending('admin', 'business'), null);
    },
  );
  testWidgets(
    'reason is mandatory, pending correction freezes fields and sign-out prevents submission',
    (tester) async {
      var calls = 0, current = true, pending = false;
      await tester.pumpWidget(
        MaterialApp(
          home: BusinessIdentityCorrectionDialog(
            initial: {...payload(), 'note': ''},
            isCurrent: () => current,
            hasPending: () => pending,
            submit: (_) async {
              calls++;
              pending = true;
              throw TimeoutException('lost response');
            },
          ),
        ),
      );
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      expect(calls, 0);
      await tester.enterText(
        find.byKey(const ValueKey('note')),
        'Documented correction',
      );
      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();
      expect(calls, 1);
      for (final field in tester.widgetList<TextFormField>(
        find.byType(TextFormField),
      )) {
        expect(field.enabled, false);
      }
      current = false;
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      expect(calls, 1);
    },
  );
  testWidgets(
    'current official data and its enabled correction are distinct from an unprepared legacy state',
    (tester) async {
      final gateway = BusinessReviewGateway(
        currentUserId: () => 'admin',
        targetField: 'businessId',
        validateDecision: validBusinessIdentityCorrectionPayload,
        send: (_) async {},
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: BusinessIdentityAdminPanel(
              businessId: 'business',
              states: Stream.value(profile()),
              client: gateway,
              currentUserId: () => 'admin',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('Original Company'), findsOneWidget);
      expect(
        tester.widget<OutlinedButton>(find.byType(OutlinedButton)).onPressed,
        isNotNull,
      );
      await tester.tap(find.byType(OutlinedButton));
      await tester.pumpAndSettle();
      expect(find.byType(BusinessIdentityCorrectionDialog), findsOneWidget);
      Navigator.of(
        tester.element(find.byType(BusinessIdentityCorrectionDialog)),
      ).pop();
      await tester.pumpAndSettle();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: BusinessIdentityAdminPanel(
              key: const ValueKey('legacy'),
              businessId: 'legacy',
              states: Stream.value({'status': 'active'}),
              client: gateway,
              currentUserId: () => 'admin',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        tester.widget<OutlinedButton>(find.byType(OutlinedButton)).onPressed,
        null,
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: BusinessIdentityAdminPanel(
              key: const ValueKey('rollback'),
              businessId: 'business',
              states: Stream.value(profile()),
              client: gateway,
              currentUserId: () => 'admin',
              allowCorrections: false,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('Original Company'), findsOneWidget);
      expect(find.byType(OutlinedButton), findsNothing);
    },
  );
  testWidgets(
    'correction dialog and collision remain usable at 320px and 2x text in ten languages and both themes',
    (tester) async {
      tester.view.physicalSize = const Size(320, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final error = FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'business-identity-in-use [400]',
      );
      for (final locale in AppLocalizations.supportedLocales) {
        for (final brightness in Brightness.values) {
          await tester.pumpWidget(
            MaterialApp(
              key: ValueKey('${locale.languageCode}-$brightness'),
              locale: locale,
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: appLocalizationDelegates,
              theme: ThemeData(brightness: brightness),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(
                  context,
                ).copyWith(textScaler: const TextScaler.linear(2)),
                child: child!,
              ),
              home: BusinessIdentityCorrectionDialog(
                initial: payload(),
                isCurrent: () => true,
                hasPending: () => false,
                submit: (_) async => throw error,
              ),
            ),
          );
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.byType(FilledButton));
          await tester.tap(find.byType(FilledButton));
          await tester.pumpAndSettle();
          expect(
            find.text(
              businessIdentityFailureText(
                error,
                locale.languageCode,
                enabled: true,
              )!,
            ),
            findsOneWidget,
          );
          expect(
            tester.takeException(),
            null,
            reason: '${locale.languageCode}-$brightness',
          );
        }
      }
    },
  );
}
