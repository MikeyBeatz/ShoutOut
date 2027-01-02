import 'package:firebase_core/firebase_core.dart';

import 'auth_protection.dart';
import 'technical_log_policy.dart';

/// Console diagnostics contain codes only, never error messages or payloads.
String accountDeletionDiagnosticCode(Object error) {
  if (error is FirebaseException) {
    const plugins = {
      'firebase_auth',
      'cloud_firestore',
      'cloud_functions',
      'firebase_app_check',
      'firebase_functions',
    };
    final plugin = plugins.contains(error.plugin) ? error.plugin : 'unknown';
    final code = plugin == 'firebase_auth'
        ? authDiagnosticCode(error.code) ?? 'unknown'
        : dataDiagnosticCode(error);
    return 'firebase/$plugin/$code';
  }
  if (error is StateError) {
    const known = {
      'invalid-account-deletion-finalization',
      'unconfirmed-account-deletion-request',
      'invalid-account-deletion-request',
      'invalid-account-deletion-confirmation',
      'account-deletion-preparation-required',
      'account-email-required',
      'operation-clock-unavailable',
    };
    final message = error.message;
    if (known.contains(message)) return 'state/$message';
    return 'state/unknown';
  }
  return 'unknown';
}
