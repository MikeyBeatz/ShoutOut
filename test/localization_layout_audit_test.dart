import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/avatar_style.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/l10n/business_text.dart';
import 'package:shoutout/legal.dart';
import 'package:shoutout/business_review_dialog.dart';
import 'package:shoutout/moderation_sanction_dialog.dart';
import 'package:shoutout/private_reply_card.dart';
import 'package:shoutout/public_profile.dart';
import 'package:shoutout/staff_user_enforcement.dart';
import 'package:shoutout/moderation_queue_client.dart';
import 'package:shoutout/moderation_queue_view.dart';
import 'package:shoutout/moderation_case_decision_panel.dart';
import 'moderation_queue_client_test.dart' as queue_fixture;

typedef Scene = Widget Function(BuildContext context);
final now = DateTime(2026, 11, 30, 12);
final shout = Shout(
  id: 'local-audit',
  author: 'A deliberately long public nickname',
  title: 'Synthetic local typography sample',
  text:
      'A long sample paragraph for checking wrapping and preserving all of the displayed content across narrow viewports. No real content is used in this local audit.',
  categories: ['Dotaz', 'Událost'],
  distanceKm: 1.2,
  createdAt: now,
  expiresAt: DateTime.now().add(const Duration(hours: 24)),
  likes: 120,
  comments: 31,
  saves: 42,
);
final caseClient = ModerationCaseDecisionClient(
  currentUserId: () => 'audit',
  issuedAt: (_) async => DateTime.utc(2026),
  newNonce: () => 'b' * 32,
  send: (_, _) async => {'status': 'complete'},
);
final queue = ModerationQueueController(
  currentUserId: () => 'audit',
  send: (_, _) async => queue_fixture.page([1, 2]),
);
final scenes = <String, Scene>{
  'moderation-queue': (_) => Scaffold(
    body: ModerationQueueView(controller: queue, onOpen: (_) async {}),
  ),
  'moderation-case': (c) => Scaffold(
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: ModerationCaseDecisionPanel(
        record: ModerationCaseRecord.fromJson(queue_fixture.row(1)),
        isSenior: true,
        currentUserId: () => 'audit',
        client: caseClient,
        failureText: (_, _) => 'Synthetic failure',
        onComplete: () {},
        decisionItems: (_) => [
          DropdownMenuItem(
            value: 'resolve',
            child: Text(tr(c, 'Označit jako vyřešené')),
          ),
          DropdownMenuItem(value: 'ban7', child: Text(tr(c, 'Ban na 7 dnů'))),
        ],
      ),
    ),
  ),
  'login': (_) => const SignInPage(),
  'onboarding': (_) => const OnboardingHelpPage(),
  'profile-user': (_) => Scaffold(
    body: ProfileContent(
      userId: 'fixture',
      profile: const {
        'nickname': 'Synthetic profile',
        'avatarId': 'fox',
        'avatarBackgroundStart': 'teal',
        'avatarBackgroundEnd': 'navy',
      },
      roleStream: Stream.value(AccountRole.user),
      onSignOut: () {},
    ),
  ),
  'profile-business': (_) => Scaffold(
    body: ProfileContent(
      userId: 'fixture',
      profile: const {
        'nickname': 'Synthetic Business',
        'avatarId': 'fox',
        'avatarBackgroundStart': 'teal',
        'avatarBackgroundEnd': 'navy',
      },
      roleStream: Stream.value(AccountRole.business),
      onSignOut: () {},
    ),
  ),
  'settings': (_) => const SystemSettingsPage(userId: 'fixture'),
  'help': (_) => const HelpPage(),
  'community': (_) => const CommunityRulesPage(),
  'terms': (_) => const LegalDocumentPage(type: LegalDocumentType.terms),
  'privacy': (_) => const LegalDocumentPage(type: LegalDocumentType.privacy),
  'business': (_) => const BusinessPage(userId: 'fixture'),
  'password': (_) =>
      const Scaffold(body: Center(child: ChangePasswordDialog())),
  'business-review': (_) => Scaffold(
    body: Center(
      child: BusinessReviewDialog(
        applicationId: 'fixture',
        companyName: 'Synthetic Business',
        decisions: const ['approve', 'reject', 'suspend', 'reactivate'],
        submit: (_, _) async {},
        isCurrent: () => true,
        hasPending: () => false,
      ),
    ),
  ),
  'sanction': (c) => Scaffold(
    body: Center(
      child: ModerationSanctionDialog(
        title: tr(c, 'Potvrdit postih'),
        userId: 'fixture',
        actions: const ['warning', 'ban7'],
        label: (v) =>
            tr(c, v == 'warning' ? 'Udělit varování' : 'Ban na 7 dnů'),
        initialReason: '',
        isCurrent: () => true,
        hasPending: () => false,
        onSubmit: (_, _) async {},
      ),
    ),
  ),
  'feed-empty': (_) => Scaffold(
    body: FeedPage(
      shouts: const [],
      isLoading: false,
      onSave: (_) {},
      onReaction: (_, {required like}) async {},
      onNotifications: () {},
      filters: FeedFilters(),
      followedUserIds: const {},
      showNotifications: false,
    ),
  ),
  'card': (_) => Scaffold(
    body: SingleChildScrollView(
      child: ShoutCard(
        shout: shout,
        onSave: () {},
        onReaction: (_) async {},
        showFullContent: true,
        openOnTap: false,
      ),
    ),
  ),
  'private-reply': (c) => Scaffold(
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: PrivateReplyCard(
        label: tr(c, 'Soukromá odpověď'),
        author: const PublicProfileCard(
          identity: PublicIdentity(
            nickname: 'Synthetic long author nickname',
            avatarStyle: AvatarStyle.fallback,
          ),
        ),
        content: const Text(
          'Synthetic local private reply sample. No real messages are loaded.',
        ),
        isOwn: false,
        isRecipient: true,
        interactionsOpen: true,
        replyTooltip: tr(c, 'Odpovědět soukromě'),
        reportTooltip: tr(c, 'Nahlásit'),
        onReply: () {},
        onReport: () {},
      ),
    ),
  ),
  'enforcement': (_) => Scaffold(
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: StaffEnforcementSummary(
        state: StaffEnforcementState(
          ban: {
            'active': true,
            'expiresAt': DateTime(2099),
            'sanctionId': 'fixture',
          },
          restriction: null,
          now: now,
        ),
      ),
    ),
  ),
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await queue.refresh();
    await (FontLoader('Roboto')..addFont(
          File(
            'test/fixtures/fonts/Roboto-Regular.ttf',
          ).readAsBytes().then((b) => ByteData.sublistView(b)),
        ))
        .load();
    await (FontLoader(
      'Urbanist',
    )..addFont(rootBundle.load('assets/fonts/Urbanist-Medium.ttf'))).load();
    await (FontLoader(
      'MaterialIcons',
    )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
  });
  tearDownAll(queue.dispose);
  testWidgets('ten-language responsive layout matrix', (tester) async {
    final rows = <Map<String, Object?>>[], samples = <Map<String, Object?>>[];
    final original = FlutterError.onError;
    final errors = <String>[];
    addTearDown(() => FlutterError.onError = original);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    try {
      for (final locale in AppLocalizations.supportedLocales) {
        for (final brightness in Brightness.values) {
          for (final width in [320.0, 840.0]) {
            for (final scale in [1.0, 2.0]) {
              for (final scene in scenes.entries) {
                errors.clear();
                FlutterError.onError = (d) => errors.add(d.toString());
                tester.view.physicalSize = Size(width, 740);
                final capture = GlobalKey();
                late BuildContext sceneContext;
                await tester.pumpWidget(
                  RepaintBoundary(
                    key: capture,
                    child: MaterialApp(
                      debugShowCheckedModeBanner: false,
                      locale: locale,
                      supportedLocales: AppLocalizations.supportedLocales,
                      localizationsDelegates: appLocalizationDelegates,
                      theme: ThemeData(
                        useMaterial3: true,
                        fontFamily: 'Roboto',
                        colorScheme: ColorScheme.fromSeed(
                          seedColor: const Color(0xff0a6371),
                          brightness: brightness,
                        ),
                      ),
                      builder: (c, child) => MediaQuery(
                        data: MediaQuery.of(
                          c,
                        ).copyWith(textScaler: TextScaler.linear(scale)),
                        child: child!,
                      ),
                      home: Builder(
                        builder: (c) {
                          sceneContext = c;
                          return scene.value(c);
                        },
                      ),
                    ),
                  ),
                );
                await tester.pump();
                await tester.pump();
                await tester.pump(const Duration(milliseconds: 80));
                final id =
                    '${locale.languageCode}-${brightness.name}-${width.toInt()}-${scale.toInt()}-${scene.key}';
                final clipped = <String>[];
                for (final e in find.byType(RichText).evaluate()) {
                  final render = e.renderObject;
                  if (render is RenderParagraph && render.didExceedMaxLines) {
                    clipped.add(render.text.toPlainText());
                  }
                }
                rows.add({
                  'id': id,
                  'language': locale.languageCode,
                  'scene': scene.key,
                  'width': width,
                  'scale': scale,
                  'brightness': brightness.name,
                  'errors': List.of(errors),
                  'clipped': clipped,
                });
                if (scene.key == 'profile-user' &&
                    width == 320 &&
                    scale == 1 &&
                    brightness == Brightness.light) {
                  samples.add({
                    'language': locale.languageCode,
                    'ban': tr(sceneContext, 'Účet je zablokován'),
                    'review': businessTr(sceneContext, 'Zamítnout žádost'),
                  });
                }
                if (Platform.environment['LOCALIZATION_AUDIT_IMAGES'] == '1' &&
                    const {
                      'fr-light-320-1-business-review',
                      'de-light-320-2-onboarding',
                      'fr-light-320-2-profile-user',
                      'uk-dark-320-2-password',
                      'vi-light-320-2-moderation-queue',
                      'eo-light-320-2-moderation-case',
                      'it-dark-320-1-login',
                      'en-light-840-1-profile-business',
                    }.contains(id)) {
                  await tester.runAsync(() async {
                    final b = capture.currentContext?.findRenderObject();
                    if (b is RenderRepaintBoundary && !b.debugNeedsPaint) {
                      final image = await b.toImage();
                      final bytes = await image.toByteData(
                        format: ui.ImageByteFormat.png,
                      );
                      image.dispose();
                      await Directory(
                        'build/layout-audit-images',
                      ).create(recursive: true);
                      await File(
                        'build/layout-audit-images/$id.png',
                      ).writeAsBytes(bytes!.buffer.asUint8List());
                    }
                  });
                }
                await tester.pumpWidget(const SizedBox());
                await tester.pump();
              }
            }
          }
        }
      }
    } finally {
      FlutterError.onError = original;
    }
    await tester.runAsync(() async {
      await File('build/layout-audit.json').writeAsString(
        const JsonEncoder.withIndent('  ').convert({
          'source': Platform.environment['GITHUB_SHA'] ?? 'working-tree',
          'rows': rows,
          'translationSamples': samples,
        }),
      );
    });
    final failures = rows
        .where((r) => (r['errors'] as List).isNotEmpty)
        .toList();
    debugPrint(
      jsonEncode({
        'cases': rows.length,
        'failureCases': failures.length,
        'clippedCases': rows
            .where((r) => (r['clipped'] as List).isNotEmpty)
            .length,
      }),
    );
    expect(
      failures.map((r) => r['id']),
      isEmpty,
      reason: 'See build/layout-audit.json.',
    );
    expect(
      rows
          .where((r) => r['scene'] == 'password')
          .expand((r) => r['clipped'] as List),
      isEmpty,
      reason: 'Password field labels must remain fully readable.',
    );
  });
}
