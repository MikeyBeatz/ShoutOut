import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import 'auth_protection.dart';
import 'l10n/text.dart';
import 'nickname_client.dart';
import 'nickname_text.dart';

/// Every cancellation checks the password before its own cleanup. An Auth
/// rejection during cleanup must not tell the user to change a valid password.
Future<bool> cancelRegistrationWithFeedback(
  BuildContext context,
  User user,
  String password, {
  required Future<void> Function() cancel,
}) async {
  var checkingPassword = true;
  try {
    await user.reauthenticateWithCredential(
      EmailAuthProvider.credential(email: user.email!, password: password),
    );
    checkingPassword = false;
    await cancel();
    return true;
  } on FirebaseAuthException catch (error) {
    if (context.mounted) {
      showRegistrationCancellationFailure(
        context,
        error,
        checkingPassword: checkingPassword,
      );
    }
  } on FirebaseFunctionsException catch (error) {
    if (context.mounted) showRegistrationCancellationFailure(context, error);
  }
  return false;
}

void showRegistrationCancellationFailure(
  BuildContext context,
  Object error, {
  bool checkingPassword = false,
}) {
  final key = error is FirebaseAuthException
      ? accountAuthFailureMessage(error, checkingPassword: checkingPassword)
      : null;
  final message = key != null
      ? tr(context, key)
      : registrationCancellationText(
          Localizations.localeOf(context).languageCode,
          completed:
              nicknameFailureReason(error) ==
              'nickname-registration-already-completed',
        );
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}
