part of '../main.dart';

class _StaffUserSearch extends StatefulWidget {
  const _StaffUserSearch({required this.role});

  final AccountRole role;

  @override
  State<_StaffUserSearch> createState() => _StaffUserSearchState();
}

class _StaffUserSearchState extends State<_StaffUserSearch> {
  final _controller = TextEditingController();
  final _session = _StaffSession();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    final page = ModalRoute.of(context);
    bool current() =>
        page?.isActive == true && _session.currentUserId() != null;
    final input = _controller.text.trim();
    if (input.isEmpty || _loading || !current()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final firestore = FirebaseFirestore.instance;
      var userId = input;
      var profile = await firestore.collection('users').doc(userId).get();
      if (!mounted || !current()) return;
      if (!profile.exists) {
        final nickname = await firestore
            .collection('nicknames')
            .doc(input.toLowerCase())
            .get();
        if (!mounted || !current()) return;
        final resolvedUserId = nickname.data()?['uid'] as String?;
        if (resolvedUserId != null) {
          userId = resolvedUserId;
          profile = await firestore.collection('users').doc(userId).get();
          if (!mounted || !current()) return;
        }
      }
      if (!profile.exists) {
        throw StateError('Uživatel nebyl nalezen.');
      }
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => _StaffUserDetail(userId: userId, role: widget.role),
        ),
      );
    } on FirebaseException {
      if (mounted && current()) {
        setState(() => _error = 'Vyhledávání se nepodařilo.');
      }
    } on StateError catch (error) {
      if (mounted && current()) setState(() => _error = error.message);
    } finally {
      if (mounted && current()) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(24),
    children: [
      Text(
        tr(context, 'Vyhledat uživatele'),
        style: Theme.of(context).textTheme.headlineMedium,
      ),
      const SizedBox(height: 8),
      Text(tr(context, 'Zadejte přesné UID nebo přesnou přezdívku.')),
      const SizedBox(height: 20),
      ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 620),
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _controller,
                onSubmitted: (_) => _search(),
                decoration: InputDecoration(
                  labelText: tr(context, 'UID nebo přezdívka'),
                  prefixIcon: Icon(Icons.search),
                ),
              ),
            ),
            const SizedBox(width: 12),
            FilledButton.icon(
              onPressed: _loading ? null : _search,
              icon: _loading
                  ? const SizedBox.square(
                      dimension: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.search),
              label: Text(tr(context, 'Vyhledat')),
            ),
          ],
        ),
      ),
      if (_error != null) ...[
        const SizedBox(height: 12),
        Text(
          tr(context, _error!),
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
      ],
    ],
  );
}

class _StaffUserDetail extends StatefulWidget {
  const _StaffUserDetail({required this.userId, required this.role});

  final String userId;
  final AccountRole role;

  @override
  State<_StaffUserDetail> createState() => _StaffUserDetailState();
}

class _StaffUserDetailState extends State<_StaffUserDetail> {
  final _session = _StaffSession();
  late Future<_StaffUserData> _data = _load();
  int _historyReload = 0;

  Future<_StaffUserData> _load() async {
    final page = ModalRoute.of(context);
    final revision = _historyReload;
    void checkAccess() {
      if (!mounted ||
          page?.isActive != true ||
          revision != _historyReload ||
          _session.currentUserId() == null) {
        throw StateError('Moderation access changed');
      }
    }

    checkAccess();
    final firestore = FirebaseFirestore.instance;
    if (_useServerModerationQueue) {
      final rows = await Future.wait([
        firestore.collection('users').doc(widget.userId).get(),
        firestore.collection('accountRoles').doc(widget.userId).get(),
        firestore.collection('bans').doc(widget.userId).get(),
        firestore.collection('contentRestrictions').doc(widget.userId).get(),
      ]);
      checkAccess();
      final ban = rows[2].data(), restriction = rows[3].data();
      final ids = {
        for (final pointer in [ban, restriction])
          if (pointer?['sanctionId'] is String)
            pointer!['sanctionId'] as String,
      };
      final revocations = <String, Map<String, dynamic>>{};
      for (final id in ids) {
        final r = await firestore
            .collection('sanctionRevocations')
            .doc(id)
            .get();
        checkAccess();
        if (r.exists) revocations[id] = r.data()!;
      }
      return _StaffUserData(
        profile: rows[0].data(),
        role: AccountRole.fromData(rows[1].data()),
        ban: ban,
        restriction: restriction,
        sanctions: const [],
        revocations: revocations,
      );
    }
    final results = await Future.wait([
      firestore.collection('users').doc(widget.userId).get(),
      firestore.collection('accountRoles').doc(widget.userId).get(),
      firestore.collection('bans').doc(widget.userId).get(),
      firestore.collection('contentRestrictions').doc(widget.userId).get(),
      firestore
          .collection('sanctions')
          .where('userId', isEqualTo: widget.userId)
          .limit(_moderationPageSize)
          .get(),
      firestore
          .collection('sanctionRevocations')
          .where('userId', isEqualTo: widget.userId)
          .limit(_moderationPageSize)
          .get(),
    ]);
    checkAccess();
    final revocations = {
      for (final document
          in (results[5] as QuerySnapshot<Map<String, dynamic>>).docs)
        document.id: document.data(),
    };
    final ban = (results[2] as DocumentSnapshot<Map<String, dynamic>>).data();
    final restriction = (results[3] as DocumentSnapshot<Map<String, dynamic>>)
        .data();
    final now = DateTime.now();
    final sanctions = await loadStaffSanctionHistory(
      initial: (results[4] as QuerySnapshot<Map<String, dynamic>>).docs.map(
        (document) => StaffSanctionRecord(
          id: document.id,
          data: document.data(),
          revocation: revocations[document.id],
        ),
      ),
      enforcement: StaffEnforcementState(
        ban: ban,
        restriction: restriction,
        revocations: revocations,
        now: now,
      ),
      userId: widget.userId,
      limit: _moderationPageSize,
      now: now,
      loadMissing: (id) async {
        checkAccess();
        final document = await firestore.collection('sanctions').doc(id).get();
        checkAccess();
        final data = document.data();
        return data == null
            ? null
            : StaffSanctionRecord(
                id: document.id,
                data: data,
                revocation: revocations[document.id],
              );
      },
    );
    checkAccess();
    return _StaffUserData(
      profile: (results[0] as DocumentSnapshot<Map<String, dynamic>>).data(),
      role: AccountRole.fromData(
        (results[1] as DocumentSnapshot<Map<String, dynamic>>).data(),
      ),
      ban: ban,
      restriction: restriction,
      sanctions: sanctions,
      revocations: revocations,
    );
  }

  void _reload() {
    if (!mounted ||
        _session.currentUserId() == null ||
        ModalRoute.of(context)?.isActive != true) {
      return;
    }
    setState(() {
      _historyReload++;
      _data = _load();
    });
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tr(context, 'Detail uživatele'))),
    body: FutureBuilder<_StaffUserData>(
      future: _data,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Center(
            child: Text(tr(context, 'Detail se nepodařilo načíst.')),
          );
        }
        if (!snapshot.hasData) {
          return const ContentLoading();
        }
        final data = snapshot.data!;
        final enforcement = StaffEnforcementState(
          ban: data.ban,
          restriction: data.restriction,
          revocations: data.revocations,
          now: DateTime.now(),
        );
        if (_useServerModerationQueue) {
          return _PagedStaffSanctions(
            key: ValueKey('${widget.userId}:$_historyReload'),
            role: widget.role,
            userId: widget.userId,
            enforcement: enforcement,
            onRevoked: _reload,
            currentSanctionIds: {
              if (data.ban?['sanctionId'] is String)
                data.ban!['sanctionId'] as String,
              if (data.restriction?['sanctionId'] is String)
                data.restriction!['sanctionId'] as String,
            },
            header: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  data.profile?['nickname'] as String? ?? widget.userId,
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                Text(
                  trArgs(context, 'UID: {value0}', {'value0': widget.userId}),
                ),
                Text(
                  trArgs(context, 'Role: {value0}', {
                    'value0': staffRoleLabel(context, data.role),
                  }),
                ),
                const SizedBox(height: 20),
                StaffEnforcementSummary(state: enforcement),
                const SizedBox(height: 20),
                Text(
                  tr(context, 'Historie postihů'),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ],
            ),
          );
        }
        return ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              data.profile?['nickname'] as String? ?? widget.userId,
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            Text(trArgs(context, 'UID: {value0}', {'value0': widget.userId})),
            Text(
              trArgs(context, 'Role: {value0}', {
                'value0': staffRoleLabel(context, data.role),
              }),
            ),
            const SizedBox(height: 20),
            StaffEnforcementSummary(state: enforcement),
            const SizedBox(height: 20),
            Text(
              trArgs(context, 'Historie postihů ({value0})', {
                'value0': data.sanctions.length,
              }),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            if (data.sanctions.isEmpty)
              Text(tr(context, 'Uživatel nemá zaznamenané postihy.')),
            for (final sanction in data.sanctions)
              _UserSanctionCard(
                sanction: sanction,
                currentRole: widget.role,
                activeSanctionIds: enforcement.activeSanctionIds,
                currentSanctionIds: {
                  if (data.ban?['sanctionId'] is String)
                    data.ban!['sanctionId'] as String,
                  if (data.restriction?['sanctionId'] is String)
                    data.restriction!['sanctionId'] as String,
                },
                onRevoked: _reload,
              ),
          ],
        );
      },
    ),
  );
}

class _UserSanctionCard extends StatelessWidget {
  const _UserSanctionCard({
    required this.sanction,
    required this.currentRole,
    required this.activeSanctionIds,
    required this.currentSanctionIds,
    required this.onRevoked,
  });

  final StaffSanctionRecord sanction;
  final AccountRole currentRole;
  final Set<String> activeSanctionIds;
  final Set<String> currentSanctionIds;
  final VoidCallback onRevoked;

  @override
  Widget build(BuildContext context) {
    final data = sanction.data;
    final session = _StaffSession();
    final currentUserId = session.currentUserId();
    if (currentUserId == null) return const SizedBox.shrink();
    final canRevoke =
        sanction.revocation == null &&
        currentSanctionIds.contains(sanction.id) &&
        (currentRole.isAtLeast(AccountRole.seniorModerator) ||
            (data['moderatorId'] == currentUserId &&
                data['permanent'] == false));
    return StaffSanctionHistoryCard(
      record: sanction,
      active: sanction.active(activeSanctionIds, DateTime.now()),
      sourceText: _snapshotText(context, data['contentSnapshot']),
      revokeButton: canRevoke
          ? OutlinedButton.icon(
              onPressed: () => _revoke(context, session),
              icon: const Icon(Icons.undo),
              label: Text(tr(context, 'Zrušit postih')),
            )
          : null,
    );
  }

  Future<void> _revoke(BuildContext context, _StaffSession session) async {
    final page = ModalRoute.of(context);
    final actor = session.currentUserId();
    if (actor == null || page == null || !page.isActive) return;
    bool current() => page.isActive && session.currentUserId() == actor;
    if (_useServerContentSanctions) {
      final completed = await _showServerSanctionRevocation(
        context,
        sanction.id,
        sanction.data['userId'] as String,
      );
      if (completed && context.mounted && current()) onRevoked();
      return;
    }
    final reasonController = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(tr(context, 'Zrušit postih')),
        content: SingleChildScrollView(
          child: ModerationSanctionReasonField(
            controller: reasonController,
            revocation: true,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(tr(context, 'Zpět')),
          ),
          FilledButton(
            onPressed: () {
              if (reasonController.text.trim().isNotEmpty) {
                Navigator.pop(dialogContext, true);
              }
            },
            child: Text(tr(context, 'Potvrdit zrušení')),
          ),
        ],
      ),
    );
    final reason = reasonController.text.trim();
    reasonController.dispose();
    if (confirmed != true || reason.isEmpty || !context.mounted || !current()) {
      return;
    }
    final data = sanction.data;
    final firestore = FirebaseFirestore.instance;
    final batch = firestore.batch();
    batch.set(firestore.collection('sanctionRevocations').doc(sanction.id), {
      'userId': data['userId'],
      'sanctionId': sanction.id,
      'originalType': data['type'],
      'reason': reason,
      'createdAt': FieldValue.serverTimestamp(),
      'revokedBy': actor,
      'purgeAt': data['purgeAt'],
    });
    final activeCollection = data['type'] == 'accountBan'
        ? 'bans'
        : 'contentRestrictions';
    batch.delete(firestore.collection(activeCollection).doc(data['userId']));
    try {
      await batch.commit();
      if (context.mounted && current()) onRevoked();
    } on FirebaseException {
      if (context.mounted && current()) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(tr(context, 'Postih se nepodařilo zrušit.'))),
        );
      }
    }
  }
}

class _StaffUserData {
  const _StaffUserData({
    required this.profile,
    required this.role,
    required this.ban,
    required this.restriction,
    required this.sanctions,
    required this.revocations,
  });

  final Map<String, dynamic>? profile;
  final AccountRole role;
  final Map<String, dynamic>? ban;
  final Map<String, dynamic>? restriction;
  final List<StaffSanctionRecord> sanctions;
  final Map<String, Map<String, dynamic>> revocations;
}

String _snapshotText(BuildContext context, Object? snapshot) {
  if (snapshot is! Map) return tr(context, 'Snímek obsahu není dostupný.');
  final title = snapshot['title']?.toString();
  final text = snapshot['text']?.toString() ?? '';
  return title == null
      ? '${tr(context, 'Obsah')}: $text'
      : '${tr(context, 'Nadpis')}: $title\n${tr(context, 'Obsah')}: $text';
}
