part of '../main.dart';

class NotificationBellButton extends StatelessWidget {
  const NotificationBellButton({
    super.key,
    required this.onPressed,
    this.floating = false,
  });

  final VoidCallback onPressed;
  final bool floating;

  @override
  Widget build(BuildContext context) {
    if (Firebase.apps.isEmpty) {
      return NotificationButton(
        onPressed: onPressed,
        floating: floating,
        unread: 0,
      );
    }
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return const SizedBox.shrink();
    final stream = FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('notifications')
        .orderBy('createdAt', descending: true)
        .limit(50)
        .liveSnapshots();
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: stream,
      builder: (context, snapshot) {
        final unread =
            snapshot.data?.docs
                .where((document) => document.data()['readAt'] == null)
                .length ??
            0;
        return NotificationButton(
          onPressed: onPressed,
          floating: floating,
          unread: unread,
        );
      },
    );
  }
}

class NotificationButton extends StatelessWidget {
  const NotificationButton({
    super.key,
    required this.onPressed,
    required this.unread,
    this.floating = false,
  });
  final VoidCallback onPressed;
  final int unread;
  final bool floating;

  @override
  Widget build(BuildContext context) {
    if (floating) {
      return FeedActionBadge(
        count: unread,
        child: FloatingActionButton.small(
          key: const ValueKey('feed-notifications'),
          heroTag: 'feed-notifications',
          tooltip: tr(context, 'Oznámení'),
          onPressed: onPressed,
          child: const Icon(Icons.notifications_none_rounded),
        ),
      );
    }
    final icon = Badge.count(
      count: unread,
      isLabelVisible: unread > 0,
      child: Icon(Icons.notifications_none_rounded, color: Colors.white),
    );
    return IconButton(
      tooltip: tr(context, 'Oznámení'),
      onPressed: onPressed,
      icon: icon,
    );
  }
}

class NotificationsPage extends StatefulWidget {
  const NotificationsPage({
    super.key,
    required this.onSave,
    required this.onReaction,
  });

  final ValueChanged<Shout> onSave;
  final Future<void> Function(Shout shout, {required bool like}) onReaction;

  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends State<NotificationsPage> {
  final _openings = NotificationOpenings();

  CollectionReference<Map<String, dynamic>> get _reference {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    return FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('notifications');
  }

  Future<void> _markAllRead(
    List<QueryDocumentSnapshot<Map<String, dynamic>>> documents,
  ) async {
    final unread = documents.where((doc) => doc.data()['readAt'] == null);
    if (unread.isEmpty) return;
    final batch = FirebaseFirestore.instance.batch();
    for (final document in unread) {
      batch.update(document.reference, {
        'readAt': FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tr(context, 'Oznámení'))),
    body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _reference
          .orderBy('createdAt', descending: true)
          .limit(50)
          .liveSnapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Center(
            child: Text(tr(context, 'Oznámení se nepodařilo načíst.')),
          );
        }
        if (!snapshot.hasData) {
          return const ContentLoading();
        }
        final documents = snapshot.data!.docs;
        if (documents.isEmpty) {
          return _NotificationsEmptyState();
        }
        final hasUnread = documents.any((doc) => doc.data()['readAt'] == null);
        return Column(
          children: [
            if (hasUnread)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: () => _markAllRead(documents),
                  icon: const Icon(Icons.done_all),
                  label: Text(tr(context, 'Označit vše jako přečtené')),
                ),
              ),
            Expanded(
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
                itemCount: documents.length,
                separatorBuilder: (_, _) => const SizedBox(height: 6),
                itemBuilder: (context, index) => NotificationTile(
                  key: ValueKey(documents[index].reference.path),
                  openings: _openings,
                  source: NotificationSource(
                    documents[index],
                    useLifecycleSources: _useLifecycleSources,
                  ),
                  currentViewer: () => (
                    FirebaseAuth.instance.currentUser?.uid,
                    feedAccess.identityEpoch,
                  ),
                  onSave: widget.onSave,
                  onReaction: widget.onReaction,
                ),
              ),
            ),
          ],
        );
      },
    ),
  );
}

class _NotificationsEmptyState extends StatelessWidget {
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.notifications_none_rounded,
            size: 48,
            color: Theme.of(context).colorScheme.outline,
          ),
          const SizedBox(height: 12),
          Text(
            tr(context, 'Zatím nemáš žádná oznámení.'),
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleMedium,
          ),
        ],
      ),
    ),
  );
}

typedef NotificationRead = Future<Map<String, dynamic>?> Function(String path);

class NotificationSource {
  NotificationSource(this._document, {required bool useLifecycleSources})
    : _transactional = useLifecycleSources;

  final QueryDocumentSnapshot<Map<String, dynamic>> _document;
  final bool _transactional;
  FirebaseFirestore get _store => _document.reference.firestore;
  String get id => _document.id;
  String? get ownerId => _document.reference.parent.parent?.id;
  Map<String, dynamic> get data => _document.data();

  Future<void> markRead() =>
      _document.reference.update({'readAt': FieldValue.serverTimestamp()});

  Future<T> readTarget<T>(Future<T> Function(NotificationRead read) load) {
    if (!_transactional) {
      return load((path) async => (await _store.doc(path).get()).data());
    }
    // A server-only get can reuse an earlier Listen RPC's request time.
    // Check the Shout and optional comment in one fresh transaction.
    return _store.runTransaction((tx) {
      return load((path) async {
        final snapshot = await tx.get(_store.doc(path));
        if (snapshot.metadata.isFromCache ||
            snapshot.metadata.hasPendingWrites) {
          throw StateError('Unconfirmed notification target');
        }
        return snapshot.data();
      });
    }, maxAttempts: 1);
  }

  Future<void> loadViewerState(Shout shout, String uid) async {
    final ref = _store.collection('shouts').doc(shout.id);
    final results = await Future.wait([
      ref.collection('saves').doc(uid).get(),
      ref.collection('reactions').doc(uid).get(),
    ]);
    shout.isSaved = results[0].exists;
    final reactionType = results[1].data()?['type'] as String?;
    shout.isLiked = reactionType == 'like';
    shout.isDisliked = reactionType == 'dislike';
  }
}

/// Survives inbox snapshot updates, including the write to readAt.
/// Only the most recently selected item may open a route or report an error.
class NotificationOpenings {
  final _pending = <(String, int, String), bool Function()>{};
  bool Function()? _selected;

  Future<void> _open(
    (String, int, String) item,
    bool Function() alive,
    Future<void> Function(bool Function() selected) load,
  ) async {
    final previous = _pending[item];
    if (previous != null && previous()) {
      _selected = previous;
      return;
    }
    _selected = _pending[item] = alive;
    try {
      await load(() => identical(_selected, alive));
    } finally {
      if (identical(_pending[item], alive)) _pending.remove(item);
      if (identical(_selected, alive)) _selected = null;
    }
  }
}

class NotificationTile extends StatelessWidget {
  const NotificationTile({
    super.key,
    required this.openings,
    required this.source,
    required this.currentViewer,
    required this.onSave,
    required this.onReaction,
  });

  final NotificationOpenings openings;
  final NotificationSource source;
  final (String?, int) Function() currentViewer;
  final ValueChanged<Shout> onSave;
  final Future<void> Function(Shout shout, {required bool like}) onReaction;

  Future<void> _openTarget(BuildContext context) async {
    final viewer = currentViewer();
    final uid = viewer.$1;
    if (uid == null || source.ownerId != uid) return;
    final route = ModalRoute.of(context);
    bool alive() => context.mounted && currentViewer() == viewer;
    await openings._open((uid, viewer.$2, source.id), alive, (selected) {
      return _loadTarget(
        context,
        uid,
        alive,
        () => selected() && route?.isCurrent != false,
      );
    });
  }

  Future<void> _loadTarget(
    BuildContext context,
    String uid,
    bool Function() alive,
    bool Function() selected,
  ) async {
    bool current() => alive() && selected();
    final data = source.data;
    String? transactionFailureCode;
    var markingRead = data['readAt'] == null;
    late final Shout shout;
    late final Timestamp? focusCommentCreatedAt;
    final Object? focusCommentId = data['targetCommentId'];
    try {
      if (markingRead) {
        await source.markRead();
        markingRead = false;
      }
      if (!context.mounted || !current()) return;
      final shoutId = data['targetShoutId'];
      if (shoutId is! String ||
          shoutId.trim().isEmpty ||
          shoutId.contains('/') ||
          (focusCommentId != null &&
              (focusCommentId is! String ||
                  focusCommentId.trim().isEmpty ||
                  focusCommentId.contains('/')))) {
        _showUnavailable(context);
        return;
      }
      final path = 'shouts/$shoutId';
      Future<(Shout, Timestamp?)?> load(NotificationRead read) async {
        try {
          final fields = await read(path);
          // A → B → A may reselect this lookup before the transaction commits.
          // Changing the selection must not turn a valid result into "missing".
          if (!alive() || fields == null) return null;
          final parent = Shout.fromData(shoutId, fields);
          if (!parent.isActive) return null;
          if (focusCommentId == null) return (parent, null);
          final comment = await read('$path/comments/$focusCommentId');
          return (parent, comment?['createdAt'] as Timestamp?);
        } on FirebaseException catch (error) {
          // FlutterFire Web can wrap a failed callback in a JS Error.
          // Keep the typed code here, but still abort the transaction.
          transactionFailureCode = error.code;
          rethrow;
        }
      }

      final target = await source.readTarget(load);
      if (!current() || !context.mounted) return;
      if (target == null || !target.$1.isActive) {
        _showUnavailable(context);
        return;
      }
      (shout, focusCommentCreatedAt) = target;
      await source.loadViewerState(shout, uid);
      if (!context.mounted || !current()) return;

      if (!shout.isActive) {
        _showUnavailable(context);
        return;
      }
    } catch (error) {
      if (!context.mounted || !current()) return;
      final code = transactionFailureCode ?? liveDataFailureCode(error);
      if (!markingRead &&
          (code == 'permission-denied' || code == 'not-found')) {
        _showUnavailable(context);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr(context, 'Shout se nepodařilo otevřít. Zkus to znovu.'),
            ),
          ),
        );
      }
      return;
    }

    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ShoutDetailPage(
          shout: shout,
          onSave: () => onSave(shout),
          onReaction: (like) => onReaction(shout, like: like),
          focusCommentId: focusCommentCreatedAt == null
              ? null
              : focusCommentId as String?,
          focusCommentCreatedAt: focusCommentCreatedAt,
        ),
      ),
    );
  }

  void _showUnavailable(BuildContext context) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(tr(context, 'Tento Shout už není dostupný.'))),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = source.data;
    final fallback = data['actorNickname'] as String? ?? tr(context, 'Někdo');
    final actorId = data['actorId'] as String? ?? '';
    NotificationEventCard card(String actor) => NotificationEventCard(
      data: data,
      actor: actor,
      onTap: () => _openTarget(context),
    );
    if (actorId.isNotEmpty &&
        ((data['eventCount'] as int? ?? 1) <= 1 ||
            data['kind'] == 'followedShout')) {
      return PublicIdentityBuilder(
        userId: actorId,
        fallbackNickname: fallback,
        fallbackAvatarStyle: AvatarStyle.fallback,
        builder: (context, identity) =>
            card(identity.isDeleted ? identity.nickname : fallback),
      );
    }
    return card(fallback);
  }
}

class NotificationEventCard extends StatelessWidget {
  const NotificationEventCard({
    super.key,
    required this.actor,
    required this.data,
    required this.onTap,
  });

  final String actor;
  final Map<String, dynamic> data;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kind = data['kind'] as String? ?? '';
    final reactionType = data['reactionType'] as String?;
    final count = data['eventCount'] as int? ?? 1;
    // Older inbox documents can contain a title long after access ended.
    // Only the freshly authorized detail may show the content.
    final createdAt = (data['createdAt'] as Timestamp?)?.toDate().toLocal();
    final read = data['readAt'] != null;
    final (icon, message) = switch (kind) {
      'reaction' => (
        reactionType == 'dislike'
            ? Icons.thumb_down_outlined
            : Icons.thumb_up_outlined,
        count > 1
            ? '${notificationCountText(Localizations.localeOf(context).languageCode, count, kind, many: tr(context, reactionType == 'dislike' ? 'uživatelů dalo dislike tvému Shoutu' : 'uživatelů dalo like tvému Shoutu'), dislike: reactionType == 'dislike')}.'
            : '$actor ${tr(context, reactionType == 'dislike' ? 'dal dislike tvému Shoutu' : 'dal like tvému Shoutu')}.',
      ),
      'comment' => (
        Icons.chat_bubble_outline,
        count > 1
            ? '${notificationCountText(Localizations.localeOf(context).languageCode, count, kind, many: tr(context, 'uživatelů komentovalo tvůj Shout'), dislike: reactionType == 'dislike')}.'
            : '$actor ${tr(context, 'okomentoval tvůj Shout')}.',
      ),
      'commentReaction' => (
        reactionType == 'dislike'
            ? Icons.thumb_down_outlined
            : Icons.thumb_up_outlined,
        count > 1
            ? '${notificationCountText(Localizations.localeOf(context).languageCode, count, kind, many: tr(context, reactionType == 'dislike' ? 'uživatelů dalo dislike tvému komentáři' : 'uživatelů dalo like tvému komentáři'), dislike: reactionType == 'dislike')}.'
            : '$actor ${tr(context, reactionType == 'dislike' ? 'dal dislike tvému komentáři' : 'dal like tvému komentáři')}.',
      ),
      'reply' => (
        Icons.reply,
        count > 1
            ? '${notificationCountText(Localizations.localeOf(context).languageCode, count, kind, many: tr(context, 'uživatelů odpovědělo na tvůj komentář'), dislike: reactionType == 'dislike')}.'
            : '$actor ${tr(context, 'odpověděl na tvůj komentář')}.',
      ),
      'privateReply' => (
        Icons.lock_outline,
        count > 1
            ? '${notificationCountText(Localizations.localeOf(context).languageCode, count, kind, many: tr(context, 'uživatelů ti poslalo soukromou odpověď'), dislike: reactionType == 'dislike')}.'
            : '$actor ${tr(context, 'ti poslal soukromou odpověď')}.',
      ),
      'followedShout' => (
        Icons.person_outline,
        '$actor ${tr(context, 'zveřejnil nový Shout.')}',
      ),
      _ => (Icons.notifications_outlined, tr(context, 'Nové oznámení')),
    };
    final material = MaterialLocalizations.of(context);
    final time = createdAt == null
        ? null
        : '${material.formatMediumDate(createdAt)} · '
              '${material.formatTimeOfDay(TimeOfDay.fromDateTime(createdAt))}';
    return Card(
      color: read ? null : Theme.of(context).colorScheme.primaryContainer,
      child: ListTile(
        leading: Icon(icon),
        title: Text(message),
        subtitle: time == null ? null : Text(time),
        trailing: read
            ? null
            : Icon(
                Icons.circle,
                size: 10,
                color: Theme.of(context).colorScheme.primary,
              ),
        onTap: onTap,
      ),
    );
  }
}

class BugReportPage extends StatefulWidget {
  const BugReportPage({super.key});

  @override
  State<BugReportPage> createState() => _BugReportPageState();
}

class _BugReportPageState extends State<BugReportPage> {
  static const _imageAttachmentsEnabled = true;
  static const _maximumImageBytes = 2 * 1024 * 1024;
  final _viewer = Firebase.apps.isEmpty
      ? null
      : FirebaseAuth.instance.currentUser?.uid;
  final _epoch = feedAccess.identityEpoch;
  final _description = TextEditingController();
  XFile? _image;
  Uint8List? _imageBytes;
  String? _imageType;
  String? _error;
  String? _pendingReportId;
  String? _writeError;
  bool _confirmed = false;
  bool _sending = false;
  double? _progress;

  bool get _current =>
      mounted &&
      _viewer != null &&
      _epoch == feedAccess.identityEpoch &&
      FirebaseAuth.instance.currentUser?.uid == _viewer;

  bool get _canEdit => !_sending && _pendingReportId == null;

  @override
  void dispose() {
    _description.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    if (!_current || !_canEdit) return;
    final image = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 1920,
      imageQuality: 85,
    );
    if (image == null || !_current || !_canEdit) return;
    final bytes = await image.readAsBytes();
    if (!_current || !_canEdit) return;
    final type = image.mimeType ?? _imageTypeFromName(image.name);
    if (bytes.isEmpty ||
        !{'image/jpeg', 'image/png', 'image/webp'}.contains(type)) {
      setState(() => _error = 'Použij obrázek JPG, PNG nebo WebP.');
      return;
    }
    if (bytes.length > _maximumImageBytes) {
      setState(() => _error = 'Obrázek může mít nejvýše 2 MB.');
      return;
    }
    setState(() {
      _image = image;
      _imageBytes = bytes;
      _imageType = type;
      _error = null;
      _confirmed = false;
    });
  }

  Future<void> _submit() async {
    if (_sending || !_current) return;
    final uid = _viewer!;
    final description = _description.text.trim();
    if (description.runes.length < 10) {
      setState(() => _error = 'Popiš chybu alespoň 10 znaky.');
      return;
    }
    if (_image != null && !_confirmed) {
      setState(() => _error = 'Před přiložením obrázku potvrď jeho obsah.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
      _writeError = null;
    });
    final firestore = FirebaseFirestore.instance;
    final report = firestore.collection('bugReports').doc(_pendingReportId);
    final bytes = _imageBytes;
    final type = _imageType;
    try {
      await LimitedWrites(
        store: FirestoreLimitedWriteStore(firestore),
        currentUserId: () => _current ? uid : null,
      ).reportBug(
        uid,
        report.id,
        description,
        imageType: type,
        imageSize: bytes?.length,
      );
    } catch (error) {
      if (!mounted || !_current) return;
      final language = Localizations.localeOf(context).languageCode;
      setState(() {
        _sending = false;
        // Keep the exact payload and key across ambiguous acknowledgements.
        if (error is! LimitedWriteFailure) _pendingReportId = report.id;
        if (error is LimitedWriteFailure &&
            error.issue == LimitedWriteIssue.invalidReport) {
          _error = 'Hlášení se nepodařilo odeslat.';
        } else {
          _writeError = accountReportFailureText(error, language);
        }
      });
      return;
    }
    if (!_current) return;
    final outcome = bytes == null
        ? null
        : await _attach(report, uid, bytes, type!);
    if (!mounted || !_current) return;
    final route = ModalRoute.of(context);
    if (route == null || !route.isActive) return;
    final message = switch (outcome) {
      BugReportImageResult.missing => 'Hlášení bylo odesláno bez obrázku.',
      BugReportImageResult.unconfirmed =>
        'Hlášení bylo odesláno. Přiložení obrázku se nepodařilo ověřit.',
      _ => 'Hlášení chyby bylo odesláno.',
    };
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(bugReportTr(context, message))));
    // Completing a covered form must not close a newer dialog or expose
    // a submitted form for another send when that dialog is dismissed.
    final navigator = Navigator.of(context);
    if (route.isCurrent) {
      navigator.pop();
    } else {
      navigator.removeRoute(route);
    }
  }

  Future<BugReportImageResult> _attach(
    DocumentReference<Map<String, dynamic>> report,
    String uid,
    Uint8List bytes,
    String type,
  ) {
    final path = 'bugReports/$uid/${report.id}/screenshot';
    return attachBugReportImage(
      current: () => _current,
      upload: () async {
        final task = FirebaseStorage.instance
            .ref(path)
            .putData(
              bytes,
              SettableMetadata(
                contentType: type,
                cacheControl: 'private, no-store',
              ),
            );
        final progress = task.snapshotEvents.listen((snapshot) {
          if (_current && snapshot.totalBytes > 0) {
            setState(
              () => _progress = snapshot.bytesTransferred / snapshot.totalBytes,
            );
          }
        }, onError: (Object _) {}); // The task itself reports upload failure.
        try {
          await task;
        } finally {
          await progress.cancel();
        }
      },
      matchesMetadata: () async {
        final metadata = await FirebaseStorage.instance.ref(path).getMetadata();
        return metadata.fullPath == path &&
            metadata.contentType == type &&
            metadata.size == bytes.length;
      },
      clearMetadata: () => report.update({
        'screenshotPath': null,
        'screenshotContentType': null,
        'screenshotSize': null,
      }),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(bugReportTr(context, 'Nahlásit chybu'))),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TextField(
          controller: _description,
          minLines: 5,
          maxLines: 10,
          maxLength: 1000,
          enabled: _canEdit,
          onChanged: (_) {
            if (_writeError != null) setState(() => _writeError = null);
          },
          decoration: InputDecoration(
            labelText: bugReportTr(context, 'Co se stalo?'),
            hintText: bugReportTr(
              context,
              'Popiš postup, očekávaný výsledek a co se zobrazilo místo něj.',
            ),
            alignLabelWithHint: true,
          ),
        ),
        const SizedBox(height: 12),
        if (_imageAttachmentsEnabled && _imageBytes == null)
          OutlinedButton.icon(
            onPressed: _canEdit ? _pickImage : null,
            icon: const Icon(Icons.add_photo_alternate_outlined),
            label: Text(bugReportTr(context, 'Přidat obrázek')),
          )
        else if (_imageAttachmentsEnabled) ...[
          ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: Image.memory(_imageBytes!, height: 220, fit: BoxFit.contain),
          ),
          TextButton.icon(
            onPressed: !_canEdit
                ? null
                : () => setState(() {
                    _image = null;
                    _imageBytes = null;
                    _imageType = null;
                    _confirmed = false;
                  }),
            icon: const Icon(Icons.delete_outline),
            label: Text(bugReportTr(context, 'Odebrat obrázek')),
          ),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            value: _confirmed,
            onChanged: !_canEdit
                ? null
                : (value) => setState(() => _confirmed = value ?? false),
            title: Text(
              bugReportTr(
                context,
                'Zkontroloval/a jsem, že obrázek neobsahuje hesla ani zbytečné osobní údaje.',
              ),
            ),
            controlAffinity: ListTileControlAffinity.leading,
          ),
        ],
        if (_imageAttachmentsEnabled)
          Text(
            bugReportTr(
              context,
              'JPG, PNG nebo WebP do 2 MB. Hlášení a obrázek jsou dostupné nejvýše 60 dní. Po vypršení platnosti je automaticky mažeme.',
            ),
          )
        else
          Text(
            bugReportTr(
              context,
              'Přiložení obrázku připravujeme. Textové hlášení můžeš odeslat už nyní.',
            ),
          ),
        if (_progress != null) ...[
          const SizedBox(height: 12),
          LinearProgressIndicator(value: _progress),
        ],
        if (_error != null || _writeError != null) ...[
          const SizedBox(height: 12),
          Text(
            _error != null ? bugReportTr(context, _error!) : _writeError!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ],
        const SizedBox(height: 20),
        FilledButton.icon(
          onPressed: _sending ? null : _submit,
          icon: const Icon(Icons.send_outlined),
          label: Text(
            bugReportTr(context, _sending ? 'Odesílám…' : 'Odeslat hlášení'),
          ),
        ),
      ],
    ),
  );
}

String? _imageTypeFromName(String name) {
  final lower = name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}
