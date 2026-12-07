import 'dart:convert';
import 'dart:io';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/business_identity_text.dart';
import 'package:shoutout/business_review_dialog.dart';
import 'package:shoutout/business_review_gateway.dart';
import 'package:shoutout/web_environment.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';

void main() {
  testWidgets(
    'collision wraps on a narrow phone with large text in ten languages and both themes',
    (tester) async {
      tester.view.physicalSize = const Size(320, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final error = FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'business-identity-in-use',
      );
      for (final locale in AppLocalizations.supportedLocales) {
        for (final brightness in Brightness.values) {
          late BuildContext dialogContext;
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
              home: Builder(
                builder: (context) {
                  dialogContext = context;
                  return BusinessReviewDialog(
                    applicationId: 'target',
                    decisions: const ['approve'],
                    identityClaimsEnabled: true,
                    submit: (_, _) async => throw error,
                    isCurrent: () => true,
                    hasPending: () => false,
                  );
                },
              ),
            ),
          );
          await tester.pumpAndSettle();
          final save = find.text(tr(dialogContext, 'Uložit rozhodnutí'));
          await tester.ensureVisible(save);
          await tester.tap(save);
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
  test(
    'identity flag defaults off, rejects loose values and requires DEV managed review',
    () {
      final dev =
          jsonDecode(File('config/dev.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(WebEnvironment.fromJson(dev).serverBusinessIdentityClaims, false);
      expect(
        WebEnvironment.fromJson({
          ...dev,
          'serverBusinessIdentityClaims': true,
        }).serverBusinessIdentityClaims,
        true,
      );
      for (final value in [null, 'true', 1]) {
        expect(
          () => WebEnvironment.fromJson({
            ...dev,
            'serverBusinessIdentityClaims': value,
          }),
          throwsStateError,
        );
      }
      expect(
        () => WebEnvironment.fromJson({
          ...dev,
          'serverBusinessReview': false,
          'serverBusinessIdentityClaims': true,
        }),
        throwsStateError,
      );
      final prod =
          jsonDecode(File('config/prod.json').readAsStringSync())
              as Map<String, dynamic>;
      expect(
        () => WebEnvironment.fromJson({
          ...prod,
          'serverBusinessIdentityClaims': true,
        }),
        throwsStateError,
      );
    },
  );
  test(
    'collision has a specific opt-in message in all ten languages; unrelated errors keep their meaning',
    () {
      for (final message in [
        'business-identity-in-use',
        'business-identity-in-use [400]',
      ]) {
        final error = FirebaseFunctionsException(
          code: 'failed-precondition',
          message: message,
        );
        expect(businessIdentityFailureText(error, 'cs'), null);
        for (final language in [
          'cs',
          'en',
          'de',
          'pl',
          'sk',
          'uk',
          'vi',
          'it',
          'fr',
          'eo',
        ]) {
          final text = businessIdentityFailureText(
            error,
            language,
            enabled: true,
          );
          expect(text, isNotEmpty);
          if (language != 'cs') {
            expect(
              text,
              isNot(businessIdentityFailureText(error, 'cs', enabled: true)),
            );
          }
        }
      }
      for (final error in [
        FirebaseFunctionsException(
          code: 'unknown',
          message: 'business-identity-in-use',
        ),
        FirebaseFunctionsException(
          code: 'failed-precondition',
          message: 'other',
        ),
      ]) {
        expect(businessIdentityFailureText(error, 'en', enabled: true), null);
      }
    },
  );
  testWidgets(
    'definitive collision releases pending request, keeps dialog input and shows useful message',
    (tester) async {
      final error = FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'business-identity-in-use [400]',
      );
      final gateway = BusinessReviewGateway(
        currentUserId: () => 'admin',
        send: (_) async => throw error,
      );
      await tester.pumpWidget(
        MaterialApp(
          home: BusinessReviewDialog(
            applicationId: 'target',
            decisions: const ['approve'],
            identityClaimsEnabled: true,
            initialReason: 'Keep my note',
            isCurrent: () => true,
            hasPending: () => gateway.pending('admin', 'target') != null,
            submit: (decision, reason) => gateway.execute(
              userId: 'admin',
              applicationId: 'target',
              payload: {
                'decision': decision,
                'note': reason,
                'expectedRevision': 0,
              },
            ),
          ),
        ),
      );
      await tester.tap(find.text('Save decision'));
      await tester.pumpAndSettle();
      expect(
        find.text(businessIdentityFailureText(error, 'en', enabled: true)!),
        findsOneWidget,
      );
      expect(find.text('Keep my note'), findsOneWidget);
      expect(gateway.pending('admin', 'target'), null);
      expect(find.byType(BusinessReviewDialog), findsOneWidget);
    },
  );
}
