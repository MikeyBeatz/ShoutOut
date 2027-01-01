import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_auth_platform_interface/firebase_auth_platform_interface.dart'
    as auth;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/auth_protection.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/main.dart' show ChangePasswordDialog;
import 'package:shoutout/nickname_text.dart';
import 'package:shoutout/registration_cancellation.dart';

class _Factor extends auth.MultiFactorPlatform {
  _Factor(super.auth);
}

class _Credential extends auth.UserCredentialPlatform {
  _Credential({required super.auth, required super.user});
}

class _Auth extends auth.FirebaseAuthPlatform {
  late _User user;
  @override
  _User get currentUser => user;
  @override
  _Auth delegateFor({required FirebaseApp app}) => this;
  @override
  _Auth setInitialValues({
    auth.InternalUserDetails? currentUser,
    String? languageCode,
  }) => this;
}

class _User extends auth.UserPlatform {
  _User(this.instance)
    : super(
        instance,
        _Factor(instance),
        auth.InternalUserDetails(
          userInfo: auth.InternalUserInfo(
            uid: 'local',
            email: 'test@example.invalid',
            isAnonymous: false,
            isEmailVerified: false,
          ),
          providerData: [
            {
              'uid': 'local',
              'providerId': 'password',
              'isAnonymous': false,
              'isEmailVerified': false,
            },
          ],
        ),
      );
  final _Auth instance;
  String? reauthError;
  late String updateError;
  int attempts = 0;
  int updates = 0;

  @override
  Future<auth.UserCredentialPlatform> reauthenticateWithCredential(
    AuthCredential credential,
  ) async {
    attempts++;
    final code = reauthError;
    if (code != null) {
      throw FirebaseAuthException(code: code, message: 'private SDK detail');
    }
    return _Credential(auth: instance, user: this);
  }

  @override
  Future<void> updatePassword(String newPassword) async {
    updates++;
    throw FirebaseAuthException(
      code: updateError,
      message: 'private SDK detail',
    );
  }
}

Widget _app(Widget home, {Locale locale = const Locale('cs')}) => MaterialApp(
  locale: locale,
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: appLocalizationDelegates,
  home: home,
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final client = _Auth();
  setUpAll(() async {
    setupFirebaseCoreMocks();
    await Firebase.initializeApp();
    auth.FirebaseAuthPlatform.instance = client;
  });
  setUp(() => client.user = _User(client));

  for (final (code, expected) in [
    ('invalid-app-credential', authVerificationMessage),
    ('invalid-credential', 'Heslo není správné.'),
    ('other', registrationCancellationText('cs', completed: false)),
  ]) {
    testWidgets('Unverified cancellation explains $code without retry', (
      tester,
    ) async {
      client.currentUser.reauthError = code;
      await tester.pumpWidget(
        _app(VerifyEmailPage(user: FirebaseAuth.instance.currentUser!)),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Zrušit registraci a začít znovu'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'test-password');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Zrušit registraci'));
      await tester.pumpAndSettle();
      expect(client.currentUser.attempts, 1);
      expect(find.byType(VerifyEmailPage), findsOneWidget);
      expect(find.textContaining('private SDK detail'), findsNothing);
      expect(find.text(expected), findsOneWidget);
    });
  }

  for (final (reauth, code, expected) in [
    (true, 'auth/invalid-app-credential', authVerificationMessage),
    (false, 'invalid-app-credential', authVerificationMessage),
    (true, 'wrong-password', 'Heslo není správné.'),
    (false, 'weak-password', 'Zvol silnější heslo.'),
    (
      false,
      'invalid-credential',
      'Akci se nepodařilo dokončit. Zkus to znovu.',
    ),
    (true, 'unknown', 'Akci se nepodařilo dokončit. Zkus to znovu.'),
  ]) {
    testWidgets('Password change reauth=$reauth explains $code inline', (
      tester,
    ) async {
      final user = client.currentUser
        ..reauthError = reauth ? code : null
        ..updateError = code;
      await tester.pumpWidget(
        _app(const Scaffold(body: ChangePasswordDialog())),
      );
      await tester.pumpAndSettle();
      for (var index = 0; index < 3; index++) {
        await tester.enterText(
          find.byType(TextField).at(index),
          index == 0 ? 'current-password' : 'new-password',
        );
      }
      await tester.tap(find.text('Uložit'));
      await tester.pumpAndSettle();
      expect(user.attempts, 1);
      expect(user.updates, reauth ? 0 : 1);
      expect(find.byType(ChangePasswordDialog), findsOneWidget);
      expect(find.textContaining('private SDK detail'), findsNothing);
      expect(find.text(expected), findsOneWidget);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).enabled,
        isTrue,
      );
    });
  }

  for (final (error, expected) in [
    (
      FirebaseAuthException(code: 'auth/invalid-app-credential'),
      authVerificationMessage,
    ),
    (
      FirebaseAuthException(code: 'invalid-credential'),
      registrationCancellationText('cs', completed: false),
    ),
    (
      FirebaseFunctionsException(
        code: 'failed-precondition',
        message: 'nickname-registration-already-completed [400]',
      ),
      registrationCancellationText('cs', completed: true),
    ),
  ]) {
    testWidgets('Cancellation after reauth preserves $expected', (
      tester,
    ) async {
      await tester.pumpWidget(_app(const Scaffold()));
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(Scaffold));
      var attempts = 0;
      final cancelled = await cancelRegistrationWithFeedback(
        context,
        FirebaseAuth.instance.currentUser!,
        'test-password',
        cancel: () async {
          attempts++;
          throw error;
        },
      );
      await tester.pumpAndSettle();
      expect(cancelled, isFalse);
      expect(client.currentUser.attempts, 1);
      expect(attempts, 1);
      expect(find.text(expected), findsOneWidget);
    });
  }

  testWidgets('Account feedback uses existing translations in every locale', (
    tester,
  ) async {
    for (final locale in AppLocalizations.supportedLocales) {
      await tester.pumpWidget(_app(const Scaffold(), locale: locale));
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(Scaffold));
      for (final key in [
        authVerificationMessage,
        'Heslo není správné.',
        'Zvol silnější heslo.',
        'Akci se nepodařilo dokončit. Zkus to znovu.',
      ]) {
        final text = tr(context, key);
        expect(text, isNotEmpty);
        if (locale.languageCode != 'cs') {
          expect(text, isNot(key), reason: locale.toString());
        }
      }
    }
  });
}
