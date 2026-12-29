part of '../main.dart';

Stream<AccountRole> _watchAccountRole(String userId) {
  final key = liveDataKey(('accountRole', FirebaseFirestore.instance, userId));
  return liveStreams.watch(
    key,
    () => _loadAccountRole(userId),
    isCurrent: () => FirebaseAuth.instance.currentUser?.uid == key.$1,
  );
}

Stream<AccountRole> _loadAccountRole(String userId) => Stream.multi((events) {
  final db = FirebaseFirestore.instance;
  StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>? legacy;
  var hadRole = false;

  void stopLegacy() {
    final old = legacy;
    legacy = null;
    unawaited(old?.cancel());
  }

  final roles = db
      .collection('accountRoles')
      .doc(userId)
      .liveSnapshots()
      .listen(
        (snapshot) {
          if (snapshot.exists) {
            stopLegacy();
            final data = snapshot.data();
            final role = AccountRole.fromData(data);
            final level = data?['level'];
            // A role label alone is insufficient for staff access in Rules.
            final invalid =
                data?['accountStatus'] == 'deleted' ||
                (role.isAtLeast(AccountRole.moderator) &&
                    (level is! int || level != role.level));
            hadRole = !invalid && role.isAtLeast(AccountRole.moderator);
            events.add(invalid ? AccountRole.user : role);
            return;
          }

          // Retire canonical access before looking up the legacy fallback.
          if (legacy != null) return;
          if (hadRole) events.add(AccountRole.user);
          hadRole = false;
          legacy = db
              .collection('moderators')
              .doc(userId)
              .liveSnapshots(includeMetadataChanges: true)
              .listen(
                (doc) {
                  final enabled =
                      doc.exists && doc.data()?['accountStatus'] != 'deleted';
                  events.add(
                    enabled ? AccountRole.moderator : AccountRole.user,
                  );
                  // Only old moderator accounts need an ongoing fallback listener.
                  if (!enabled && !doc.metadata.isFromCache) stopLegacy();
                },
                onError: events.addError,
                onDone: events.close,
              );
        },
        onError: events.addError,
        onDone: events.close,
      );
  events.onCancel = () {
    stopLegacy();
    return roles.cancel();
  };
});
