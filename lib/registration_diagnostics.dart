import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'auth_protection.dart';
import 'web_environment.dart';

enum RegistrationDiagnosticSource { personal, business }

/// A configured DEV web may print fixed technical labels, never provider text.
void logRegistrationGuardFailure({
  required RegistrationDiagnosticSource source,
  required String code,
  String? technicalMessage,
}) {
  const configured = String.fromEnvironment('SHOUTOUT_CONFIG');
  if (!kIsWeb || configured.isEmpty || !useAuthProtectionClient) return;
  if (WebEnvironment.current.name != 'dev') return;
  debugPrint(
    'Registration request failed: ${jsonEncode({'source': source.name, ...registrationGuardDiagnosticSummary(code, technicalMessage)})}',
  );
}
