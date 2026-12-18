import 'package:cloud_functions/cloud_functions.dart';

/// A failed/uncertain profile lookup never selects the incomplete-account path.
/// The server checks absence again atomically with the deletion intent.
Future<void> runLegalAccountDeletion({
  required String userId,
  required bool serverNickname,
  required String? Function() currentUserId,
  required Future<bool> Function() profileExists,
  required Future<void> Function() incomplete,
  required Future<void> Function() regular,
}) async {
  void guard() {
    if (currentUserId() != userId) {
      throw FirebaseFunctionsException(
        code: 'unauthenticated',
        message: 'The signed-in account changed.',
      );
    }
  }

  guard();
  if (!serverNickname) {
    await regular();
    return;
  }
  final exists = await profileExists();
  guard();
  if (exists) {
    await regular();
  } else {
    await incomplete();
  }
}
