import 'package:firebase_core/firebase_core.dart';

// Keep in sync with functions/technical_logs.js and the Firestore write rules.
// The same vocabulary is used both before a write and when displaying a page.
const technicalLogActions = {'publish_shout', 'unknown'};
const technicalLogCodes = {
  'unknown',
  'permission-denied',
  'unauthenticated',
  'invalid-argument',
  'failed-precondition',
  'resource-exhausted',
  'already-exists',
  'not-found',
  'aborted',
  'unavailable',
  'deadline-exceeded',
  'internal',
  'cancelled',
  'data-loss',
  'business-location-required',
  'business-location-unavailable',
  'rate-shout-cooldown',
  'rate-shout-daily-limit',
  'rate-shout-branch-cooldown',
  'rate-shout-branch-daily-limit',
  'location-servicesDisabled',
  'location-permissionDenied',
  'location-permissionDeniedForever',
  'location-timedOut',
  'location-unavailable',
};

String technicalLogCode(Object error) {
  final code = switch (error) {
    FirebaseException() => error.code,
    StateError() => error.message,
    _ => null,
  };
  return code != null && technicalLogCodes.contains(code) ? code : 'unknown';
}

// These additional Firebase codes can help diagnose a local failure but are
// never part of a clientErrorLogs write.
String dataDiagnosticCode(FirebaseException error) {
  const extra = {'network-request-failed', 'out-of-range', 'unimplemented'};
  final code = error.code;
  return extra.contains(code) || technicalLogCodes.contains(code)
      ? code
      : 'unknown';
}
