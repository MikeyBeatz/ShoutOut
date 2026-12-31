import 'package:firebase_core/firebase_core.dart';

enum BugReportImageResult { attached, missing, unconfirmed }

// Do not wait indefinitely for verification or an offline Firestore update.
const _verificationTimeout = Duration(seconds: 15);

/// Run only after the text has been committed. Storage can finish a write
/// even if the client loses its response. Never delete on an ambiguous error.
Future<BugReportImageResult> attachBugReportImage({
  required bool Function() current,
  required Future<void> Function() upload,
  required Future<bool> Function() matchesMetadata,
  required Future<void> Function() clearMetadata,
}) async {
  if (!current()) return BugReportImageResult.unconfirmed;
  try {
    await upload();
    return BugReportImageResult.attached;
  } catch (_) {
    if (!current()) return BugReportImageResult.unconfirmed;
  }
  try {
    return await matchesMetadata().timeout(_verificationTimeout)
        ? BugReportImageResult.attached
        : BugReportImageResult.unconfirmed;
  } on FirebaseException catch (error) {
    if ((error.code == 'object-not-found' ||
            error.code == 'storage/object-not-found') &&
        current()) {
      try {
        await clearMetadata().timeout(_verificationTimeout);
        return BugReportImageResult.missing;
      } catch (_) {
        // The server can reconcile an attachment whose status is unknown.
      }
    }
  } catch (_) {
    // Keep the original file reference on any inconclusive read.
  }
  return BugReportImageResult.unconfirmed;
}
