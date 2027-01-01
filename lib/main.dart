import 'geography_attribution.dart';
import 'dart:async';

import 'live_data.dart';
import 'location_acquisition.dart';

import 'package:flutter/cupertino.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

import 'auth_gate.dart';
import 'auth_protection.dart'
    show accountAuthFailureMessage, authVerificationMessage;
import 'app_check_bootstrap.dart';
import 'app_check_bootstrap_stub.dart'
    if (dart.library.js_interop) 'app_check_bootstrap_web.dart';
import 'account_entry.dart' show AccountLoadingPage;
import 'loading_logo.dart' show ContentLoading;
import 'account_deletion.dart';
import 'account_deletion_attempt.dart';
import 'deletion_write_policy.dart';
import 'account_role.dart';
import 'address_autocomplete.dart';
import 'staff_address_search.dart';
import 'moderation_queue_client.dart';
import 'moderation_queue_view.dart';
import 'moderation_case_decision_panel.dart';
import 'staff_history_pager.dart';
import 'staff_navigation.dart';
import 'bug_report_inbox.dart';
import 'technical_log_page.dart';
import 'geography.dart';
import 'help_content.dart';
import 'interactive_tutorial.dart';
import 'app_locale.dart';
import 'language_picker.dart';
import 'l10n/delegates.dart';
import 'l10n/count_text.dart';
import 'l10n/vietnamese_countries.dart';
import 'app_theme.dart';
import 'avatar_style.dart';
import 'firebase_options.dart';
import 'firestore_transport_stub.dart'
    if (dart.library.js_interop) 'firestore_transport_web.dart';
import 'web_environment.dart';
import 'lifecycle_client_policy.dart';
import 'archive_identity_client.dart';
import 'archive_identity_policy.dart';
import 'read_sync_gateway.dart';
import 'read_sync_controller.dart';
import 'easter_egg_game.dart';
import 'legal.dart';
import 'public_profile.dart';
import 'business_logo_image.dart';
import 'profile_tile_layout.dart';
import 'l10n/app_localizations.dart';
import 'l10n/text.dart';
import 'l10n/business_text.dart';
import 'l10n/bug_report_text.dart';
import 'l10n/operation_text.dart';
import 'nickname_validation.dart';
import 'nickname_client.dart';
import 'nickname_gateway.dart' show NicknameGateway;
import 'dialog_feedback.dart';
import 'nickname_text.dart';
import 'registration_timing.dart';
import 'publication_attempt.dart';
import 'published_feed.dart';
import 'published_feed_text.dart';
import 'reaction_gateway.dart';
import 'save_gateway.dart';
import 'report_gateway.dart';
import 'account_report_dialog.dart';
import 'limited_writes.dart';
import 'comment_deletion_gateway.dart';
import 'private_reply_deletion_gateway.dart';
import 'private_report_removal_gateway.dart';
import 'private_report_action_menu.dart';
import 'content_report_decision_gateway.dart';
import 'moderation_sanction_gateway.dart';
import 'moderation_sanction_dialog.dart';
import 'staff_user_enforcement.dart';
import 'business_access_scope.dart';
import 'business_review_client.dart';
import 'business_premium_client.dart';
import 'business_branch_premium_selection.dart';
import 'business_premium_controls.dart';
import 'business_premium_admin.dart';
import 'business_identity_admin.dart';
import 'business_identity_text.dart';
import 'business_premium_text.dart';
import 'business_logo_gateway.dart';
import 'business_logo_platform.dart';
import 'business_logo_session.dart';
import 'bug_report_submission.dart';
import 'account_report_text.dart' show accountReportFailureText;
import 'business_review_dialog.dart';
import 'report_decision_action_menu.dart';
import 'private_reply_delete_button.dart';
import 'private_reply_card.dart';
import 'shout_deletion_gateway.dart';
import 'timed_operation_gateway.dart';
import 'archived_comment_target.dart';
import 'archive_capture.dart';
import 'live_shout_state.dart';
import 'interaction_feedback.dart';
import 'interaction_feedback_widgets.dart';
import 'feed_session.dart';
import 'feed_access.dart';
import 'feed_subscriptions.dart';
import 'feed_distance.dart';
import 'feed_distance_setting.dart';
import 'feed_page_gateway.dart';
import 'feed_delta_runtime.dart';
import 'feed_news_runtime.dart';
import 'feed_news_binding.dart';
import 'feed_movement_controller.dart';
import 'feed_movement_view.dart';
import 'own_shouts_gateway.dart';
import 'lifecycle_source_gateway.dart';
import 'saved_shouts_gateway.dart';
import 'shout_interaction_gate.dart';
import 'read_state_platform.dart' show browserReportsOffline;
import 'read_state_store.dart';
import 'read_tracking_controller.dart';
import 'read_tracking_widgets.dart';
import 'visible_page_activity.dart';

part 'src/create_shout.dart';
part 'src/comments.dart';
part 'src/account_roles.dart';
part 'src/business.dart';
part 'src/feed.dart';
part 'src/spatial_feed.dart';
part 'src/own_shouts.dart';
part 'src/lifecycle_sources.dart';
part 'src/staff_archive.dart';
part 'src/saved_shouts.dart';
part 'src/following.dart';
part 'src/firestore_security.dart';
part 'src/home.dart';
part 'src/moderation.dart';
part 'src/moderation_sanctions.dart';
part 'src/private_replies.dart';
part 'src/profile.dart';
part 'src/profile_support.dart';
part 'src/profile_settings.dart';
part 'src/saved.dart';
part 'src/staff_workspace.dart';
part 'src/staff_users.dart';
part 'src/staff_shouts.dart';
part 'src/staff_reports.dart';
part 'src/moderation_queue.dart';
part 'src/shout_cards.dart';
part 'src/shout_detail.dart';
part 'src/shout_model.dart';
part 'src/shout_live_data.dart';

const _shoutPrimary = Color(0xFF0A6371);
const _shoutPrimaryDark = Color(0xFF074B57);
const _shoutAccent = Color(0xFF0E8EA0);
const _shoutAccentLight = Color(0xFFDDF5F6);
const _shoutBackground = Color(0xFFFAFDFD);
const _shoutBrowserBackground = Color(0xFFEEF8F8);
const _shoutBrowserBackgroundDark = Color(0xFF091519);
const _shoutSurface = Color(0xFFFFFFFF);
const _shoutBorder = Color(0xFFE3EEEE);
const _shoutText = Color(0xFF1F2933);

const _shoutSecondaryText = Color(0xFF60717B);

ButtonStyle _keyboardOutline(Color color) => ButtonStyle(
  side: WidgetStateProperty.resolveWith((states) {
    if (!states.contains(WidgetState.focused) ||
        states.contains(WidgetState.disabled) ||
        FocusManager.instance.highlightMode != FocusHighlightMode.traditional) {
      return null;
    }
    return BorderSide(
      color: color,
      width: 3,
      strokeAlign: BorderSide.strokeAlignOutside,
    );
  }),
);

final _lightOutline = _keyboardOutline(_shoutText);
final _darkOutline = _keyboardOutline(const Color(0xFFE1E9EB));

// Identity is retired at the source of the Auth stream, before the next
// listener callback or widget frame. A returning UID must be admitted again.
String? _admittedUserId() {
  final uid = FirebaseAuth.instance.currentUser?.uid;
  return uid == feedAccess.value ? uid : null;
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    yield const LicenseEntryWithLineBreaks([
      'Unicode CLDR',
    ], cldrCountryDataLicense);
  });
  await appLocale.restore();
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  final web = kIsWeb ? WebEnvironment.current : null;
  final ready = await startWithAppCheck(
    protectedSiteKey: web != null && web.registrationProtectionClient
        ? web.appCheckSiteKey!
        : null,
    prepare: prepareWebAppCheck,
    initialize: () async {
      await Firebase.initializeApp(
        options: web?.firebaseOptions ?? DefaultFirebaseOptions.currentPlatform,
      );
      if (web == null) return;
      final transport = webFirestoreSettings;
      if (transport != null) FirebaseFirestore.instance.settings = transport;
      final siteKey = web.appCheckSiteKey;
      if (siteKey != null) {
        await FirebaseAppCheck.instance.activate(
          providerWeb: ReCaptchaEnterpriseProvider(siteKey),
        );
      }
    },
  );
  if (!ready) {
    runApp(const AppCheckStartupFailure());
    return;
  }
  if (!kIsWeb) {
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        await FirebaseAppCheck.instance.activate(
          providerAndroid: kDebugMode
              ? const AndroidDebugProvider()
              : const AndroidPlayIntegrityProvider(),
        );
      case TargetPlatform.iOS:
        await FirebaseAppCheck.instance.activate(
          providerApple: kDebugMode
              ? const AppleDebugProvider()
              : const AppleAppAttestWithDeviceCheckFallbackProvider(),
        );
      default:
        break;
    }
  }
  if (_useServerBusinessLogo) businessLogoSession = _businessLogos;
  readSessions.configure(
    kIsWeb && WebEnvironment.current.localReadTracking
        ? Firebase.app().options.projectId
        : null,
    transport: kIsWeb && WebEnvironment.current.serverReadSynchronization
        ? (scope, store, onMerged) {
            final gateway = ReadSyncGateway(
              scope: scope,
              currentUserId: _admittedUserId,
              invoke: (name, data) async =>
                  (await FirebaseFunctions.instanceFor(region: 'europe-west3')
                          .httpsCallable(
                            name,
                            options: HttpsCallableOptions(
                              timeout: const Duration(seconds: 45),
                            ),
                          )
                          .call<Object?>(data))
                      .data,
            );
            return ReadSyncController(
              scope: scope,
              store: store,
              currentScope: () => readSessions.value?.scope,
              upload: gateway.upload,
              download: gateway.download,
              onMerged: onMerged,
            );
          }
        : null,
  );
  runApp(const ShoutOutApp());
}

// Startup can fail before FirebaseAuth exists. Keep retry independent of
// account listeners, navigation and analytics until the provider is ready.
class AppCheckStartupFailure extends StatelessWidget {
  const AppCheckStartupFailure({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
    themeMode: appThemeMode.value,
    theme: ThemeData(colorSchemeSeed: _shoutPrimary),
    darkTheme: ThemeData(
      colorSchemeSeed: _shoutPrimary,
      brightness: Brightness.dark,
    ),
    locale: appLocale.value,
    localizationsDelegates: appLocalizationDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Builder(
              builder: (context) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    tr(context, authVerificationMessage),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: retryWebStartup,
                    child: Text(tr(context, 'Zkusit znovu')),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class ShoutOutApp extends StatefulWidget {
  const ShoutOutApp({super.key});

  @override
  State<ShoutOutApp> createState() => _ShoutOutAppState();
}

class _ShoutOutAppState extends State<ShoutOutApp> {
  late final _staff = _StaffRoleMonitor(_resetNavigation);
  late final StreamSubscription<User?> _users;
  String? _viewer;
  var _navigation = ReadNavigationObserver();

  @override
  void initState() {
    super.initState();
    _viewer = FirebaseAuth.instance.currentUser?.uid;
    _users = watchAppUser().listen(
      (user) => _changeViewer(user?.uid),
      onError: (Object _) => _changeViewer(null),
    );
  }

  void _changeViewer(String? next) {
    final previous = _viewer;
    _viewer = next;
    // First sign-in can still be completing a Business application. A token
    // refresh, verification or reauthentication is not a new account either.
    if (previous == null || previous == next) return;
    _staff.forget(previous);
    appLocale.signedOut();
    _resetNavigation();
  }

  void _resetNavigation() {
    // Replace the entire stack and its messenger, even for non-poppable
    // dialogs. Updating AuthGate alone only changes the page underneath.
    setState(() => _navigation = ReadNavigationObserver());
  }

  @override
  void dispose() {
    unawaited(_users.cancel());
    final uid = _viewer;
    if (uid != null) _staff.forget(uid);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      ShoutOutView(key: ObjectKey(_navigation), navigation: _navigation);
}

class ShoutOutView extends StatelessWidget {
  const ShoutOutView({super.key, this.navigation});
  final ReadNavigationObserver? navigation;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Locale?>(
      valueListenable: appLocale,
      builder: (context, locale, _) => ValueListenableBuilder<ThemeMode>(
        valueListenable: appThemeMode,
        builder: (context, themeMode, _) => MaterialApp(
          navigatorObservers: [
            if (readSessions.configured && navigation != null) navigation!,
          ],
          debugShowCheckedModeBanner: false,
          builder: (context, child) => LayoutBuilder(
            builder: (context, constraints) {
              final appWidth = constraints.maxWidth > 840
                  ? 840.0
                  : constraints.maxWidth;
              final browserBackground =
                  Theme.of(context).brightness == Brightness.dark
                  ? _shoutBrowserBackgroundDark
                  : _shoutBrowserBackground;
              final host = AppFeedbackHost(child: child!);
              return ColoredBox(
                color: browserBackground,
                child: Align(
                  alignment: Alignment.topCenter,
                  child: SizedBox(
                    width: appWidth,
                    height: constraints.maxHeight,
                    child: readSessions.configured
                        ? ReadTrackingRoot(
                            sessions: readSessions,
                            navigation: navigation,
                            child: host,
                          )
                        : AppFeedbackMessenger(child: host),
                  ),
                ),
              );
            },
          ),
          locale: locale,
          onGenerateTitle: (context) => AppLocalizations.of(context)!.appTitle,
          localizationsDelegates: appLocalizationDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          theme: ThemeData(
            filledButtonTheme: FilledButtonThemeData(style: _lightOutline),
            outlinedButtonTheme: OutlinedButtonThemeData(style: _lightOutline),
            textButtonTheme: TextButtonThemeData(style: _lightOutline),
            elevatedButtonTheme: ElevatedButtonThemeData(style: _lightOutline),
            colorScheme: const ColorScheme.light(
              primary: _shoutPrimary,
              onPrimary: Colors.white,
              primaryContainer: _shoutAccentLight,
              onPrimaryContainer: _shoutPrimaryDark,
              secondary: _shoutAccent,
              onSecondary: Colors.white,
              secondaryContainer: Color(0xFFEEF8F8),
              onSecondaryContainer: _shoutPrimaryDark,
              tertiary: _shoutPrimary,
              onTertiary: Colors.white,
              error: Color(0xFFC11224),
              onError: Colors.white,
              // Keep feed refresh notices independent of field errors.
              errorContainer: Color(0xFFB3261E),
              surface: _shoutSurface,
              onSurface: _shoutText,
              onSurfaceVariant: _shoutSecondaryText,
              outline: Color(0xFFCDE7E7),
              outlineVariant: _shoutBorder,
            ),
            useMaterial3: true,
            scaffoldBackgroundColor: _shoutBackground,
            dividerColor: const Color(0xFFE6F1F1),
            cardTheme: CardThemeData(
              color: _shoutSurface,
              elevation: 1,
              shadowColor: const Color(0x0D000000),
              surfaceTintColor: Colors.transparent,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(22),
                side: const BorderSide(color: Color(0xFFE4F1F2)),
              ),
            ),
            floatingActionButtonTheme: const FloatingActionButtonThemeData(
              backgroundColor: _shoutAccent,
              foregroundColor: Colors.white,
              elevation: 5,
              focusElevation: 6,
              hoverElevation: 6,
            ),
            navigationBarTheme: NavigationBarThemeData(
              height: 64,
              backgroundColor: _shoutSurface,
              elevation: 0,
              indicatorColor: _shoutAccentLight,
              surfaceTintColor: Colors.transparent,
              iconTheme: WidgetStateProperty.resolveWith(
                (states) => IconThemeData(
                  color: states.contains(WidgetState.selected)
                      ? _shoutPrimary
                      : const Color(0xFF8A9AA3),
                ),
              ),
              labelTextStyle: WidgetStateProperty.resolveWith(
                (states) => TextStyle(
                  color: states.contains(WidgetState.selected)
                      ? _shoutPrimary
                      : _shoutSecondaryText,
                  fontSize: 11,
                  fontWeight: states.contains(WidgetState.selected)
                      ? FontWeight.w700
                      : FontWeight.w500,
                ),
              ),
            ),
            inputDecorationTheme: InputDecorationTheme(
              filled: true,
              fillColor: _shoutSurface,
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(color: Color(0xFFCDE7E7)),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(color: _shoutAccent, width: 1.5),
              ),
            ),
            appBarTheme: const AppBarTheme(
              backgroundColor: _shoutBackground,
              foregroundColor: _shoutText,
              elevation: 0,
              scrolledUnderElevation: 0,
              surfaceTintColor: Colors.transparent,
            ),
          ),
          darkTheme: ThemeData(
            filledButtonTheme: FilledButtonThemeData(style: _darkOutline),
            outlinedButtonTheme: OutlinedButtonThemeData(style: _darkOutline),
            textButtonTheme: TextButtonThemeData(style: _darkOutline),
            elevatedButtonTheme: ElevatedButtonThemeData(style: _darkOutline),
            colorScheme: const ColorScheme.dark(
              primary: Color(0xFF76D5E0),
              onPrimary: Color(0xFF00363D),
              primaryContainer: Color(0xFF07515D),
              onPrimaryContainer: Color(0xFFC2F2F5),
              secondary: Color(0xFF69CBD6),
              onSecondary: Color(0xFF00363D),
              secondaryContainer: Color(0xFF164A52),
              onSecondaryContainer: Color(0xFFBCEBF0),
              tertiary: Color(0xFF76D5E0),
              onTertiary: Color(0xFF00363D),
              error: Color(0xFFFF7078),
              onError: Color(0xFF690005),
              errorContainer: Color(0xFFFFB4AB),
              surface: Color(0xFF162126),
              onSurface: Color(0xFFE1E9EB),
              onSurfaceVariant: Color(0xFFB7C8CC),
              outline: Color(0xFF82959A),
              outlineVariant: Color(0xFF35484D),
            ),
            useMaterial3: true,
            scaffoldBackgroundColor: const Color(0xFF0E171B),
            dividerColor: const Color(0xFF2A3C41),
            cardTheme: CardThemeData(
              color: const Color(0xFF162126),
              elevation: 1,
              shadowColor: Colors.black38,
              surfaceTintColor: Colors.transparent,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(22),
                side: const BorderSide(color: Color(0xFF2A3C41)),
              ),
            ),
            navigationBarTheme: const NavigationBarThemeData(
              height: 64,
              backgroundColor: Color(0xFF162126),
              indicatorColor: Color(0xFF164A52),
              surfaceTintColor: Colors.transparent,
            ),
            inputDecorationTheme: InputDecorationTheme(
              filled: true,
              fillColor: const Color(0xFF162126),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(color: Color(0xFF35484D)),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(
                  color: Color(0xFF69CBD6),
                  width: 1.5,
                ),
              ),
            ),
            appBarTheme: const AppBarTheme(
              backgroundColor: Color(0xFF0E171B),
              foregroundColor: Color(0xFFE1E9EB),
              elevation: 0,
              scrolledUnderElevation: 0,
              surfaceTintColor: Colors.transparent,
            ),
          ),
          themeMode: themeMode,
          home: const AuthGate(signedInChild: ShoutOutHome()),
          routes: {
            '/admin': (_) => const AuthGate(
              staffEntry: true,
              signedInChild: StaffWorkspace(),
            ),
          },
        ),
      ),
    );
  }
}

// Feature declarations are organized in the part files above.
