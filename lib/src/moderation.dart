part of '../main.dart';

class ModerationPage extends StatelessWidget {
  const ModerationPage({super.key});
  @override
  Widget build(BuildContext context) =>
      _StaffRoleGate(builder: (role) => _ModerationContent(role: role));
}

class _ModerationContent extends StatelessWidget {
  const _ModerationContent({required this.role});

  final AccountRole role;

  @override
  Widget build(BuildContext context) {
    final canVerifyBusiness = role.isAtLeast(AccountRole.administrator);
    if (_useServerModerationQueue) {
      return DefaultTabController(
        length: canVerifyBusiness ? 3 : 2,
        child: Scaffold(
          appBar: AppBar(
            title: Text(tr(context, 'Moderace')),
            bottom: TabBar(
              tabs: [
                Tab(text: tr(context, 'Hlášení')),
                Tab(text: tr(context, 'Postihy')),
                if (canVerifyBusiness)
                  Tab(text: tr(context, 'Business žádosti')),
              ],
            ),
          ),
          body: TabBarView(
            children: [
              _ServerStaffReports(role: role),
              const _SanctionHistoryList(),
              if (canVerifyBusiness) const _BusinessApplicationList(),
            ],
          ),
        ),
      );
    }
    return DefaultTabController(
      length: canVerifyBusiness ? 5 : 4,
      child: Scaffold(
        appBar: AppBar(
          title: Text(tr(context, 'Moderace')),
          bottom: TabBar(
            isScrollable: true,
            tabs: [
              Tab(text: tr(context, 'Shouty')),
              Tab(text: tr(context, 'Komentáře')),
              Tab(text: tr(context, 'Soukromé')),
              Tab(text: tr(context, 'Postihy')),
              if (canVerifyBusiness) Tab(text: tr(context, 'Business žádosti')),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            _ReportList(collection: 'reports', role: role),
            _ReportList(collection: 'commentReports', role: role),
            const _PrivateReplyReportList(),
            const _SanctionHistoryList(),
            if (canVerifyBusiness) const _BusinessApplicationList(),
          ],
        ),
      ),
    );
  }
}

class _BusinessApplicationList extends StatefulWidget {
  const _BusinessApplicationList();
  @override
  State<_BusinessApplicationList> createState() =>
      _BusinessApplicationListState();
}

class _BusinessApplicationListState extends State<_BusinessApplicationList> {
  int _view = 0;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      if (useServerBusinessReview)
        Padding(
          padding: const EdgeInsets.all(8),
          child: Wrap(
            spacing: 8,
            children: [
              for (final entry in [
                'Čekající žádosti',
                'Aktivní Business',
                'Pozastavené Business',
              ].asMap().entries)
                ChoiceChip(
                  label: Text(tr(context, entry.value)),
                  selected: _view == entry.key,
                  onSelected: (_) => setState(() => _view = entry.key),
                ),
            ],
          ),
        ),
      Expanded(
        child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: FirebaseFirestore.instance
              .collection('businessApplications')
              .where(
                'status',
                whereIn: useServerBusinessReview && _view > 0
                    ? [_view == 1 ? 'active' : 'suspended']
                    : const ['pending_email', 'checking'],
              )
              .limit(50)
              .liveSnapshots(),
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return Center(
                child: Text(tr(context, 'Žádosti se nepodařilo načíst.')),
              );
            }
            if (!snapshot.hasData) {
              return const ContentLoading();
            }
            final applications = snapshot.data!.docs;
            if (applications.isEmpty) {
              return Center(
                child: Text(tr(context, 'Žádné Business žádosti nečekají.')),
              );
            }
            return ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: applications.length,
              itemBuilder: (context, index) {
                final application = applications[index];
                final data = application.data();
                final awaitingEmailState = data['status'] == 'pending_email';
                return Card(
                  child: ListTile(
                    leading: const Icon(Icons.storefront_outlined),
                    title: Text(data['submittedCompanyName'] as String? ?? ''),
                    subtitle: Text(
                      '${awaitingEmailState ? '${tr(context, 'E-mail ještě není potvrzený nebo se jeho stav dosud nesynchronizoval.')}\n' : ''}'
                      '${data['registrationNumber'] ?? ''}\n'
                      '${data['initialLocationName'] ?? ''} • ${data['initialLocationAddress'] ?? ''}',
                    ),
                    isThreeLine: true,
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => showDialog<void>(
                      context: context,
                      builder: (_) =>
                          _BusinessApplicationDialog(application: application),
                    ),
                  ),
                );
              },
            );
          },
        ),
      ),
    ],
  );
}

class _BusinessApplicationDialog extends StatefulWidget {
  const _BusinessApplicationDialog({required this.application});

  final QueryDocumentSnapshot<Map<String, dynamic>> application;

  @override
  State<_BusinessApplicationDialog> createState() =>
      _BusinessApplicationDialogState();
}

class _BusinessApplicationDialogState
    extends State<_BusinessApplicationDialog> {
  bool _busy = false;
  String? _error;

  @override
  Widget build(BuildContext context) {
    final data = widget.application.data();
    final readyForReview = data['status'] == 'checking';
    Widget row(String label, Object? value) => Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Align(
        alignment: Alignment.centerLeft,
        child: Text('${tr(context, label)}: ${value ?? ''}'),
      ),
    );
    return AlertDialog(
      title: Text(tr(context, 'Ověřit Business účet')),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (useBusinessIdentityClaims)
              Text(
                businessIdentityText(
                  'original',
                  Localizations.localeOf(context).languageCode,
                ),
              ),
            row('Firma', data['submittedCompanyName']),
            row('Země', data['countryCode']),
            row('Registrační číslo', data['registrationNumber']),
            row('Sídlo', data['submittedAddress']),
            row(
              'Město a PSČ',
              '${data['submittedCity'] ?? ''} ${data['submittedPostalCode'] ?? ''}',
            ),
            row('Kontaktní e-mail', data['contactEmail']),
            if (useServerBusinessReview) ...[
              row('Stav žádosti', data['status']),
              if ((data['reviewReason'] as String? ?? '').isNotEmpty)
                row('Důvod posledního rozhodnutí', data['reviewReason']),
            ],
            row(
              'Stav e-mailu',
              readyForReview ||
                      useServerBusinessReview && data['emailVerifiedAt'] != null
                  ? tr(context, 'potvrzený')
                  : tr(context, 'nepotvrzený nebo dosud nesynchronizovaný'),
            ),
            const Divider(),
            row('Pobočka', data['initialLocationName']),
            row('Adresa pobočky', data['initialLocationAddress']),
            if (useBusinessIdentityClaims &&
                ['active', 'suspended'].contains(data['status']))
              BusinessIdentityAdminPanel(
                key: ValueKey('identity-${widget.application.id}'),
                businessId: widget.application.id,
                allowCorrections: useBusinessIdentityCorrections,
              ),
            if (useBusinessPremium &&
                ['active', 'suspended'].contains(data['status']))
              if (useBusinessBranchPremium)
                BusinessBranchPremiumAdminPanel(
                  key: ValueKey(widget.application.id),
                  businessId: widget.application.id,
                )
              else
                BusinessPremiumAdminPanel(businessId: widget.application.id),
            if (_error != null) DialogFailure(_error!),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: Text(tr(context, 'Zavřít')),
        ),
        if (!readyForReview && !useServerBusinessReview)
          OutlinedButton.icon(
            onPressed: _busy ? null : _confirmEmailManually,
            icon: const Icon(Icons.mark_email_read_outlined),
            label: Text(tr(context, 'Potvrdit stav e-mailu ručně')),
          ),
        if (useServerBusinessReview)
          FilledButton.icon(
            onPressed: _busy ? null : _decideOnServer,
            icon: const Icon(Icons.rule_outlined),
            label: Text(tr(context, 'Rozhodnout')),
          )
        else
          FilledButton.icon(
            onPressed: _busy || !readyForReview ? null : _activate,
            icon: _busy
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.verified_outlined),
            label: Text(
              readyForReview
                  ? tr(context, 'Schválit a aktivovat')
                  : tr(context, 'Čeká na potvrzení e-mailu'),
            ),
          ),
      ],
    );
  }

  Future<void> _confirmEmailManually() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr(context, 'Nouzové ruční potvrzení')),
        content: Text(
          tr(
            context,
            'Použij pouze tehdy, když jsi samostatně ověřil/a, že kontaktní e-mail patří žadateli. Operace se zapíše do žádosti. Pokud Firebase e-mail skutečně potvrzený není, uživatel se bez nového odkazu do aplikace nedostane.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(tr(context, 'Zrušit')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(tr(context, 'Potvrdit ručně')),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.application.reference.update({
        'status': 'checking',
        'emailVerificationMethod': 'manual_admin',
        'emailVerifiedBy': FirebaseAuth.instance.currentUser!.uid,
        'emailVerifiedAt': FieldValue.serverTimestamp(),
      });
      if (mounted) Navigator.pop(context);
    } on FirebaseException {
      if (mounted) {
        setState(() {
          _error = tr(context, 'Ruční potvrzení se nepodařilo.');
          _busy = false;
        });
      }
    }
  }

  Future<void> _decideOnServer() async {
    final actor = FirebaseAuth.instance.currentUser?.uid;
    if (actor == null) return;
    final id = widget.application.id, data = widget.application.data();
    final pending = businessReviewClient.pending(actor, id);
    final choices = pending != null
        ? [pending.payload['decision'] as String]
        : switch (data['status']) {
            'active' => ['suspend'],
            'suspended' => ['reactivate'],
            'pending_email' || 'checking' => ['approve', 'reject'],
            _ => <String>[],
          };
    if (choices.isEmpty) return;
    setState(() => _busy = true);
    final completed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => BusinessReviewDialog(
        applicationId: id,
        identityClaimsEnabled:
            WebEnvironment.current.serverBusinessIdentityClaims,
        companyName: data['submittedCompanyName'] as String?,
        decisions: choices,
        initialDecision: pending?.payload['decision'] as String?,
        initialReason: pending?.payload['note'] as String? ?? '',
        isCurrent: () => FirebaseAuth.instance.currentUser?.uid == actor,
        hasPending: () => businessReviewClient.pending(actor, id) != null,
        submit: (decision, note) {
          final retry = businessReviewClient.pending(actor, id);
          return retry != null
              ? businessReviewClient.retry(retry)
              : businessReviewClient.execute(
                  userId: actor,
                  applicationId: id,
                  payload: {
                    'decision': decision,
                    'expectedRevision': data['revision'] as int? ?? 0,
                    'note': note,
                  },
                );
        },
      ),
    );
    if (!mounted) return;
    if (completed == true && FirebaseAuth.instance.currentUser?.uid == actor) {
      Navigator.pop(context);
    } else {
      setState(() => _busy = false);
    }
  }

  Future<void> _activate() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr(context, 'Potvrdit aktivaci?')),
        content: Text(
          tr(
            context,
            'Potvrzuješ, že jsi zkontroloval/a firmu i adresu první pobočky.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(tr(context, 'Zrušit')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(tr(context, 'Aktivovat')),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final data = widget.application.data();
    final uid = widget.application.id;
    final adminUid = FirebaseAuth.instance.currentUser!.uid;
    final firestore = FirebaseFirestore.instance;
    final batch = firestore.batch();
    final role = firestore.collection('accountRoles').doc(uid);
    final profile = firestore.collection('businessProfiles').doc(uid);
    final location = profile.collection('locations').doc('initial');
    final audit = firestore.collection('businessActivationAudits').doc();
    final timestamp = FieldValue.serverTimestamp();
    batch.set(role, {
      'role': 'business',
      'level': 2,
      'assignedBy': adminUid,
      'moderationScope': const {
        'global': false,
        'countries': <String>[],
        'subdivisions': <String>[],
      },
      'createdAt': timestamp,
    });
    batch.set(profile, {
      'displayName': data['submittedCompanyName'],
      'officialName': data['submittedCompanyName'],
      'registrationNumber': data['registrationNumber'],
      'vatId': '',
      'countryCode': data['countryCode'],
      'registryAddress': data['submittedAddress'],
      'billingCity': data['submittedCity'],
      'billingPostalCode': data['submittedPostalCode'],
      'billingEmail': data['contactEmail'],
      'status': 'active',
      'activationMethod': 'manual_admin',
      'emailVerifiedAt': data['emailVerifiedAt'],
      'createdAt': timestamp,
      'updatedAt': timestamp,
    });
    batch.set(location, {
      'displayName': data['initialLocationName'],
      'address': data['initialLocationAddress'],
      'active': true,
      'deleted': false,
      'geocodingStatus': 'verified',
      'location': data['initialLocation'],
      'geohash': data['initialLocationGeohash'],
      'providerPlaceId': data['initialLocationProviderPlaceId'],
      'countryCode': data['initialLocationCountryCode'],
      'createdAt': timestamp,
      'updatedAt': timestamp,
    });
    batch.update(widget.application.reference, {
      'status': 'active',
      'activationMethod': 'manual_admin',
      'activatedBy': adminUid,
      'activatedAt': timestamp,
    });
    batch.set(audit, {
      'applicationId': uid,
      'administratorId': adminUid,
      'action': 'activate',
      'createdAt': timestamp,
    });
    try {
      await batch.commit();
      if (mounted) Navigator.pop(context);
    } on FirebaseException {
      if (mounted) {
        setState(() {
          _error = tr(context, 'Aktivace se nepodařila.');
          _busy = false;
        });
      }
    }
  }
}

class _PrivateReplyReportList extends StatelessWidget {
  const _PrivateReplyReportList();

  @override
  Widget build(BuildContext context) =>
      StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance
            .collection('privateReplyReports')
            .where('status', isEqualTo: 'open')
            .limit(_moderationPageSize)
            .liveSnapshots(),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Center(
              child: Text(tr(context, 'Hlášení se nepodařilo načíst.')),
            );
          }
          if (!snapshot.hasData) {
            return const ContentLoading();
          }
          final reports = snapshot.data!.docs;
          if (reports.isEmpty) {
            return Center(child: Text(tr(context, 'Žádná otevřená hlášení.')));
          }
          return ListView.builder(
            padding: const EdgeInsets.all(12),
            itemCount: reports.length,
            itemBuilder: (context, index) {
              final report = reports[index];
              final data = report.data();
              final session = _StaffSession();
              final actor = session.currentUserId();
              return Card(
                color: const Color(0xFFFFF4E5),
                child: ListTile(
                  leading: const Icon(Icons.priority_high_rounded),
                  title: Text(data['reason'] as String? ?? ''),
                  subtitle: Text(
                    '${tr(context, 'Soukromá odpověď')}: ${data['text'] ?? ''}',
                  ),
                  trailing: PrivateReportActionMenu(
                    key: ValueKey((actor, report.id)),
                    isCurrent: () =>
                        actor != null && session.currentUserId() == actor,
                    hasPendingRemoval: () =>
                        _pendingPrivateReportRemoval(report.id) != null,
                    resolveLabel: tr(context, 'Označit jako vyřešené'),
                    removeLabel: tr(context, 'Skrýt obsah bez postihu'),
                    pendingDecision: () => !_useServerContentReportDecisions
                        ? null
                        : _pendingContentReportDecision(
                            _contentReportTarget('privateReplyReports', data),
                          )?.decision,
                    onError: (error) {
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(
                            _serverWriteFailureText(
                              context,
                              error,
                              fallback: 'Rozhodnutí se nepodařilo uložit.',
                            ),
                          ),
                        ),
                      );
                    },
                    onDecision: (action) async {
                      if (actor == null || session.currentUserId() != actor) {
                        throw FirebaseFunctionsException(
                          code: 'unauthenticated',
                          message: 'The signed-in account changed.',
                        );
                      }
                      if (_pendingPrivateReportRemoval(report.id) != null &&
                          action != 'remove') {
                        throw FirebaseFunctionsException(
                          code: 'already-exists',
                          message: 'Retry the original pending decision first.',
                        );
                      }
                      if (_useServerContentReportDecisions) {
                        final target = _contentReportTarget(
                          'privateReplyReports',
                          data,
                        );
                        final pending = _pendingContentReportDecision(target);
                        if (pending != null && action != pending.decision) {
                          throw FirebaseFunctionsException(
                            code: 'already-exists',
                            message:
                                'Retry the original pending decision first.',
                          );
                        }
                        if (action == 'resolve') {
                          await _decideContentReports(target, [
                            report.id,
                          ], 'resolve');
                          return;
                        }
                      }
                      if (action == 'remove') {
                        if (_useServerPrivateReportRemoval) {
                          await _removeReportedPrivateReply(report.id);
                          return;
                        }
                        await FirebaseFirestore.instance
                            .collection('shouts')
                            .doc(data['shoutId'] as String)
                            .collection('privateReplies')
                            .doc(data['privateReplyId'] as String)
                            .delete();
                        if (session.currentUserId() != actor) return;
                      }
                      await report.reference.update({
                        'status': 'resolved',
                        'resolvedAt': FieldValue.serverTimestamp(),
                      });
                    },
                  ),
                ),
              );
            },
          );
        },
      );
}

class _ReportList extends StatelessWidget {
  const _ReportList({required this.collection, required this.role});
  final String collection;
  final AccountRole role;
  @override
  Widget build(
    BuildContext context,
  ) => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: FirebaseFirestore.instance
        .collection(collection)
        .where('status', isEqualTo: 'open')
        .limit(_moderationPageSize)
        .liveSnapshots(),
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return Center(
          child: Text(tr(context, 'Hlášení se nepodařilo načíst.')),
        );
      }
      if (!snapshot.hasData) {
        return const ContentLoading();
      }
      final reports = snapshot.data!.docs;
      if (reports.isEmpty) {
        return Center(child: Text(tr(context, 'Žádná otevřená hlášení.')));
      }
      return ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: reports.length,
        itemBuilder: (context, index) {
          final report = reports[index];
          final data = report.data();
          final session = _StaffSession();
          final actor = session.currentUserId();
          final target =
              (_useServerContentReportDecisions ||
                  _useServerPublicReportRemoval ||
                  _useServerContentSanctions)
              ? _contentReportTarget(collection, data)
              : null;
          return Card(
            child: ListTile(
              title: Text(data['reason'] as String? ?? ''),
              subtitle: Text(
                '${tr(context, 'Nahlásil/a')}: ${data['reporterId'] ?? ''}\n'
                'Kliknutím zobrazíte obsah a podrobnosti.',
              ),
              isThreeLine: true,
              onTap: () => showDialog<void>(
                context: context,
                builder: (_) =>
                    _ReportDetailDialog(report: report, collection: collection),
              ),
              trailing: ReportDecisionActionMenu(
                key: ValueKey((actor, report.id)),
                isCurrent: () =>
                    actor != null && session.currentUserId() == actor,
                pendingAction: () => target == null
                    ? null
                    : _pendingContentReportDecision(target)?.decision ??
                          _pendingContentSanction(target)?.payload['decision']
                              as String?,
                onError: (error) {
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          _serverWriteFailureText(
                            context,
                            error,
                            fallback: 'Rozhodnutí se nepodařilo uložit.',
                          ),
                        ),
                      ),
                    );
                  }
                },
                onDecision: (action) async {
                  if (actor == null || session.currentUserId() != actor) return;
                  await _act(
                    context,
                    report,
                    action,
                    relatedReports: target == null
                        ? [report]
                        : reports
                              .where(
                                (r) =>
                                    _contentReportTarget(
                                      collection,
                                      r.data(),
                                    ) ==
                                    target,
                              )
                              .toList(),
                  );
                },
                items: () => [
                  PopupMenuItem(
                    value: 'resolve',
                    child: Text(tr(context, 'Označit jako vyřešené')),
                  ),
                  PopupMenuItem(
                    value: 'remove',
                    child: Text(tr(context, 'Odstranit z veřejnosti')),
                  ),
                  PopupMenuItem(
                    value: 'warning',
                    child: Text(tr(context, 'Udělit varování')),
                  ),
                  const PopupMenuDivider(),
                  PopupMenuItem(
                    value: 'restrict1d',
                    child: Text(tr(context, 'Omezit tvorbu na 1 den')),
                  ),
                  PopupMenuItem(
                    value: 'restrict7d',
                    child: Text(tr(context, 'Omezit tvorbu na 7 dnů')),
                  ),
                  PopupMenuItem(
                    value: 'restrict30d',
                    child: Text(tr(context, 'Omezit tvorbu na 30 dnů')),
                  ),
                  const PopupMenuDivider(),
                  PopupMenuItem(
                    value: 'ban1d',
                    child: Text(tr(context, 'Ban na 1 den')),
                  ),
                  PopupMenuItem(
                    value: 'ban7d',
                    child: Text(tr(context, 'Ban na 7 dnů')),
                  ),
                  PopupMenuItem(
                    value: 'ban30d',
                    child: Text(tr(context, 'Ban na 30 dnů')),
                  ),
                  if (role.isAtLeast(AccountRole.seniorModerator))
                    PopupMenuItem(
                      value: 'ban90d',
                      child: Text(tr(context, 'Ban na 90 dnů')),
                    ),
                  if (role.isAtLeast(AccountRole.seniorModerator))
                    PopupMenuItem(
                      value: 'banPermanent',
                      child: Text(tr(context, 'Trvalý ban')),
                    ),
                ],
              ),
            ),
          );
        },
      );
    },
  );

  Future<bool> _act(
    BuildContext context,
    QueryDocumentSnapshot<Map<String, dynamic>> report,
    String action, {
    List<QueryDocumentSnapshot<Map<String, dynamic>>>? relatedReports,
  }) async {
    final data = report.data();
    final session = _StaffSession();
    final actor = session.currentUserId();
    if (actor == null) return false;
    final sanctionTarget = _contentReportTarget(collection, data);
    _checkPendingContentSanction(sanctionTarget, action);
    if (_useServerContentSanctions &&
        moderationSanctionActions.contains(action)) {
      return _sanctionReportedContent(
        context,
        role: role,
        target: sanctionTarget,
        reportIds: (relatedReports ?? [report]).map((r) => r.id).toList(),
        sourceReportId: report.id,
        reportedPrivateAuthorId: data['authorId'] as String?,
        action: action,
      );
    }
    if (_useServerContentReportDecisions || _useServerPublicReportRemoval) {
      final decisionTarget = _contentReportTarget(collection, data);
      final pending = _pendingContentReportDecision(decisionTarget);
      if (pending != null && action != pending.decision) {
        throw FirebaseFunctionsException(
          code: 'already-exists',
          message: 'Retry the original pending decision first.',
        );
      }
      if (usesServerContentReportDecision(
        decision: action,
        targetType: decisionTarget.type,
        decisionsEnabled: _useServerContentReportDecisions,
        publicRemovalEnabled: _useServerPublicReportRemoval,
      )) {
        await _decideContentReports(
          decisionTarget,
          (relatedReports ?? [report]).map((r) => r.id).toList(),
          action,
        );
        return true;
      }
    }
    final shoutRef = FirebaseFirestore.instance
        .collection('shouts')
        .doc(data['shoutId'] as String);
    final target = collection == 'reports'
        ? shoutRef
        : shoutRef.collection('comments').doc(data['commentId'] as String);
    final targetSnapshot = await target.get();
    if (!context.mounted || session.currentUserId() != actor) return false;
    final authorId = targetSnapshot.data()?['authorId'] as String?;
    if (action == 'remove' && targetSnapshot.exists) {
      if (collection == 'reports') {
        await _deleteShoutContent(target.id);
      } else {
        await _deleteCommentWithCounter(target);
      }
    }
    if (authorId != null &&
        (action == 'warning' ||
            action.startsWith('restrict') ||
            action.startsWith('ban'))) {
      if (!context.mounted || session.currentUserId() != actor) return false;
      final reason = await _confirmSanction(
        context: context,
        userId: authorId,
        action: action,
      );
      if (reason == null || session.currentUserId() != actor) return false;
      await _recordSanction(
        report: report,
        userId: authorId,
        reason: reason,
        action: action,
        sourceContentType: collection == 'reports' ? 'shout' : 'comment',
        sourceContentId: target.id,
        contentSnapshot: {
          ...?targetSnapshot.data(),
          if (collection == 'commentReports')
            'shoutId': data['shoutId'] as String,
        },
      );
      return true;
    }
    if (session.currentUserId() != actor) return false;
    await report.reference.update({
      'status': 'resolved',
      'resolvedAt': FieldValue.serverTimestamp(),
    });
    return true;
  }

  Future<String?> _confirmSanction({
    required BuildContext context,
    required String userId,
    required String action,
  }) async {
    final session = _StaffSession();
    final actor = session.currentUserId();
    if (actor == null) return null;
    bool isCurrent() => session.currentUserId() == actor;
    final previous = await FirebaseFirestore.instance
        .collection('sanctions')
        .where('userId', isEqualTo: userId)
        .limit(_moderationPageSize)
        .get();
    if (!context.mounted || !isCurrent()) return null;
    String? reason;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => ModerationSanctionDialog(
        title: 'Potvrdit postih',
        userId: userId,
        previousCount: previous.size,
        actions: [action],
        label: _sanctionActionLabel,
        initialReason: '',
        isCurrent: isCurrent,
        hasPending: () => false,
        onSubmit: (_, value) async {
          reason = value;
        },
      ),
    );
    return confirmed == true && isCurrent() ? reason : null;
  }

  Future<void> _recordSanction({
    required QueryDocumentSnapshot<Map<String, dynamic>> report,
    required String userId,
    required String reason,
    required String action,
    required String sourceContentType,
    required String sourceContentId,
    required Map<String, dynamic> contentSnapshot,
  }) async {
    final firestore = FirebaseFirestore.instance;
    final session = _StaffSession();
    final moderatorId = session.currentUserId();
    if (moderatorId == null) throw _ModerationDecisionCancelled();
    final previous = await firestore
        .collection('sanctions')
        .where('userId', isEqualTo: userId)
        .limit(_moderationPageSize)
        .get();
    if (session.currentUserId() != moderatorId) {
      throw _ModerationDecisionCancelled();
    }
    final sanctionRef = firestore.collection('sanctions').doc();
    final now = DateTime.now();
    final days = switch (action) {
      'restrict1d' || 'ban1d' => 1,
      'restrict7d' || 'ban7d' => 7,
      'restrict30d' || 'ban30d' => 30,
      'ban90d' => 90,
      _ => null,
    };
    final type = action == 'warning'
        ? 'warning'
        : action.startsWith('restrict')
        ? 'contentRestriction'
        : 'accountBan';
    final permanent = action == 'banPermanent';
    final expiresAt = days == null
        ? null
        : Timestamp.fromDate(now.add(Duration(days: days)));
    final purgeAt = permanent
        ? Timestamp.fromDate(DateTime(9999, 12, 31))
        : Timestamp.fromDate(
            (expiresAt?.toDate() ?? now).add(
              Duration(
                days: type == 'warning'
                    ? 180
                    : type == 'accountBan'
                    ? 730
                    : 365,
              ),
            ),
          );
    final batch = firestore.batch();

    batch.set(sanctionRef, {
      'userId': userId,
      'type': type,
      'reason': reason,
      'createdAt': FieldValue.serverTimestamp(),
      'expiresAt': expiresAt,
      'permanent': permanent,
      'moderatorId': moderatorId,
      'status': 'active',
      'sourceReportId': report.id,
      'previousSanctionsCount': previous.size,
      'purgeAt': purgeAt,
      'sourceType': 'report',
      'sourceContentType': sourceContentType,
      'sourceContentId': sourceContentId,
      'contentSnapshot': contentSnapshot,
    });

    if (type == 'warning') {
      batch.set(firestore.collection('warnings').doc(), {
        'userId': userId,
        'reason': reason,
        'createdAt': FieldValue.serverTimestamp(),
        'moderatorId': moderatorId,
        'sanctionId': sanctionRef.id,
      });
    } else {
      final activeCollection = type == 'accountBan'
          ? 'bans'
          : 'contentRestrictions';
      batch.set(firestore.collection(activeCollection).doc(userId), {
        'userId': userId,
        'reason': reason,
        'createdAt': FieldValue.serverTimestamp(),
        'expiresAt': expiresAt,
        'moderatorId': moderatorId,
        'sanctionId': sanctionRef.id,
      });
    }
    batch.update(report.reference, {
      'status': 'resolved',
      'resolvedAt': FieldValue.serverTimestamp(),
    });
    await batch.commit();
  }
}

class _ReportTargetDetails {
  const _ReportTargetDetails({
    required this.shout,
    required this.targetData,
    this.focusCommentId,
    this.focusCommentCreatedAt,
    this.archived = false,
    this.parentData,
    this.privacyRedacted = false,
    this.capture,
  });

  final Shout? shout;
  final Map<String, dynamic>? targetData;
  final String? focusCommentId;
  final Timestamp? focusCommentCreatedAt;
  final bool archived;
  final Map<String, dynamic>? parentData;
  final bool privacyRedacted;
  final ArchiveCaptureInfo? capture;
}

class _ReportDetailDialog extends StatefulWidget {
  const _ReportDetailDialog({
    required this.report,
    required this.collection,
    this.decisionBuilder,
  });

  final QueryDocumentSnapshot<Map<String, dynamic>> report;
  final String collection;
  final WidgetBuilder? decisionBuilder;

  @override
  State<_ReportDetailDialog> createState() => _ReportDetailDialogState();
}

class _ReportDetailDialogState extends State<_ReportDetailDialog> {
  final _session = _StaffSession();
  late Future<_ReportTargetDetails> _data = _load();

  @override
  void didUpdateWidget(covariant _ReportDetailDialog oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.report != widget.report ||
        oldWidget.collection != widget.collection) {
      _data = _load();
    }
  }

  Future<_ReportTargetDetails> _load() async {
    final uid = _session.currentUserId();
    if (uid == null) throw StateError('Sign-in required');
    void checkAccess() {
      if (!mounted || _session.currentUserId() != uid) {
        throw StateError('Moderation access changed');
      }
    }

    final data = widget.report.data();
    if (_useLifecycleSources) {
      final type = switch (widget.collection) {
        'reports' => 'shout',
        'commentReports' => 'comment',
        'privateReplyReports' => 'privateReply',
        _ => throw StateError('Unsupported content report'),
      };
      final response =
          await FirebaseFunctions.instanceFor(
            region: 'europe-west3',
          ).httpsCallable('getLifecycleReportEvidence').call({
            'reportId': widget.report.id,
            'targetType': type,
            'expectedUserId': uid,
          });
      checkAccess();
      return _ReportTargetDetails(
        shout: null,
        targetData: decodeArchivedCommentTarget(response.data),
        archived: true,
        capture: ArchiveCaptureInfo.decode(response.data),
        privacyRedacted:
            response.data is Map &&
            (response.data as Map)['privacyRedacted'] == true,
        parentData:
            response.data is Map && (response.data as Map)['parentData'] is Map
            ? decodeArchivedCommentTarget({
                'archived': true,
                'targetData': (response.data as Map)['parentData'],
              })
            : null,
      );
    }
    final shoutDocument = await FirebaseFirestore.instance
        .collection('shouts')
        .doc(data['shoutId'] as String)
        .get();
    checkAccess();
    if (!shoutDocument.exists && widget.collection == 'reports') {
      throw StateError('shout-not-found');
    }
    Map<String, dynamic>? targetData = shoutDocument.data();
    String? focusCommentId;
    Timestamp? focusCommentCreatedAt;
    if (widget.collection == 'commentReports') {
      final commentDocument = await shoutDocument.reference
          .collection('comments')
          .doc(data['commentId'] as String)
          .get();
      checkAccess();
      targetData = commentDocument.data();
      if (targetData == null &&
          kIsWeb &&
          WebEnvironment.current.serverArchivedReportLookup) {
        final response =
            await FirebaseFunctions.instanceFor(region: 'europe-west3')
                .httpsCallable('getArchivedCommentReportTarget')
                .call({'reportId': widget.report.id});
        checkAccess();
        targetData = decodeArchivedCommentTarget(response.data);
      } else {
        focusCommentId = commentDocument.id;
        focusCommentCreatedAt = targetData?['createdAt'] as Timestamp?;
      }
    } else if (widget.collection == 'privateReplyReports') {
      // Private replies are not readable by unrelated moderators. The report
      // contains the immutable text and author snapshot needed for review.
      targetData = data;
      focusCommentId = data['parentCommentId'] as String?;
      if (focusCommentId != null) {
        final parentComment = await shoutDocument.reference
            .collection('comments')
            .doc(focusCommentId)
            .get();
        checkAccess();
        focusCommentCreatedAt =
            parentComment.data()?['createdAt'] as Timestamp?;
      }
    }
    return _ReportTargetDetails(
      shout: shoutDocument.exists ? Shout.fromDocument(shoutDocument) : null,
      targetData: targetData,
      focusCommentId: focusCommentId,
      focusCommentCreatedAt: focusCommentCreatedAt,
    );
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(
      widget.collection == 'commentReports'
          ? tr(context, 'Detail komentáře')
          : tr(context, 'Detail Shoutu'),
    ),
    content: SizedBox(
      width: 560,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Flexible(
            child: FutureBuilder<_ReportTargetDetails>(
              future: _data,
              builder: (context, snapshot) {
                // A new future can retain the previous report while waiting.
                if (snapshot.connectionState != ConnectionState.done) {
                  return const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(child: CircularProgressIndicator()),
                  );
                }
                if (snapshot.hasError || !snapshot.hasData) {
                  return Text(
                    tr(
                      context,
                      'Původní obsah už není dostupný. Hlášení lze stále uzavřít.',
                    ),
                  );
                }
                final details = snapshot.data!;
                final target = details.targetData;
                final createdAt = (target?['createdAt'] as Timestamp?)
                    ?.toDate();
                final reportData = widget.report.data();
                final region = details.archived
                    ? archivedReportRegionLabel(
                        reportData,
                        hasShoutContext:
                            widget.collection == 'reports' ||
                            details.parentData != null,
                      )
                    : details.shout?.geography.regionLabel ?? '';
                return SingleChildScrollView(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (details.archived)
                        _ReportDetailRow(
                          label: 'Podklad',
                          value: (details.capture ?? const ArchiveCaptureInfo())
                              .label(
                                Localizations.localeOf(context).languageCode,
                                privacyRedacted: details.privacyRedacted,
                              ),
                        ),
                      if (details.capture?.capturedAtMillis != null)
                        _ReportDetailRow(
                          label: details.capture!.dateLabel(
                            Localizations.localeOf(context).languageCode,
                          ),
                          value: MaterialLocalizations.of(context)
                              .formatMediumDate(
                                DateTime.fromMillisecondsSinceEpoch(
                                  details.capture!.capturedAtMillis!,
                                ),
                              ),
                        ),
                      if (details.parentData != null) ...[
                        _ReportDetailRow(
                          label: 'Původní Shout',
                          value: details.parentData!['title'] as String? ?? '',
                        ),
                        _ReportDetailRow(
                          label: 'Kontext',
                          value: details.parentData!['text'] as String? ?? '',
                        ),
                      ],
                      if (target?['title'] is String)
                        _ReportDetailRow(
                          label: 'Nadpis',
                          value: target!['title'] as String,
                        ),
                      _ReportDetailRow(
                        label: 'Obsah',
                        value:
                            target?['text'] as String? ??
                            tr(context, 'Obsah byl odstraněn.'),
                      ),
                      _ReportDetailRow(
                        label: 'Autor',
                        value:
                            '${target?['authorNickname'] ?? tr(context, 'Neznámý')} (${target?['authorId'] ?? 'bez ID'})',
                      ),
                      if (createdAt != null)
                        _ReportDetailRow(
                          label: 'Vytvořeno',
                          value:
                              '${MaterialLocalizations.of(context).formatMediumDate(createdAt)} '
                              '${MaterialLocalizations.of(context).formatTimeOfDay(TimeOfDay.fromDateTime(createdAt))}',
                        ),
                      _ReportDetailRow(
                        label: 'Důvod hlášení',
                        value: reportData['reason'] as String? ?? '',
                      ),
                      _ReportDetailRow(
                        label: 'Nahlásil',
                        value: reportData['reporterId'] as String? ?? '',
                      ),
                      _ReportDetailRow(
                        label: 'Region',
                        value: region.isEmpty
                            ? tr(context, 'Region není doplněný')
                            : region,
                      ),
                      if (details.shout != null)
                        GeographyAttribution(
                          geography: details.shout!.geography,
                        ),
                    ],
                  ),
                );
              },
            ),
          ),
          if (widget.decisionBuilder != null) ...[
            const Divider(height: 28),
            widget.decisionBuilder!(context),
          ],
        ],
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: Text(tr(context, 'Zavřít')),
      ),
      FutureBuilder<_ReportTargetDetails>(
        future: _data,
        builder: (context, snapshot) => FilledButton.icon(
          onPressed: snapshot.data?.shout != null
              ? () {
                  final shout = snapshot.data!.shout!;
                  Navigator.pop(context);
                  Navigator.push(
                    context,
                    MaterialPageRoute<void>(
                      builder: (_) => ShoutDetailPage(
                        shout: shout,
                        onSave: () {},
                        onReaction: (_) async {},
                        focusCommentId: snapshot.data!.focusCommentId,
                        focusCommentCreatedAt:
                            snapshot.data!.focusCommentCreatedAt,
                      ),
                    ),
                  );
                }
              : null,
          icon: const Icon(Icons.open_in_new),
          label: Text(
            widget.collection == 'commentReports' &&
                    snapshot.data?.focusCommentId != null
                ? tr(context, 'Otevřít u komentáře')
                : widget.collection == 'privateReplyReports'
                ? tr(context, 'Otevřít související místo')
                : tr(context, 'Otevřít celý Shout'),
          ),
        ),
      ),
    ],
  );
}

class _ReportDetailRow extends StatelessWidget {
  const _ReportDetailRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(tr(context, label), style: Theme.of(context).textTheme.labelLarge),
        const SizedBox(height: 3),
        SelectableText(value),
      ],
    ),
  );
}

String _sanctionActionLabel(String action) => switch (action) {
  'warning' => 'Varování',
  'restrict1d' => 'Omezení tvorby na 1 den',
  'restrict7d' => 'Omezení tvorby na 7 dnů',
  'restrict30d' => 'Omezení tvorby na 30 dnů',
  'restrict90d' => 'Omezení tvorby na 90 dnů',
  'ban1d' => 'Ban na 1 den',
  'ban7d' => 'Ban na 7 dnů',
  'ban30d' => 'Ban na 30 dnů',
  'ban90d' => 'Ban na 90 dnů',
  'banPermanent' => 'Trvalý ban',
  _ => action,
};

Future<void> _showDirectModerationDialog(
  BuildContext context, {
  required AccountRole role,
  required String userId,
  required String sourceContentType,
  required String sourceContentId,
  required Map<String, dynamic> contentSnapshot,
}) async {
  // Shout and comment menus are outside the staff workspace.
  final session = _StaffSession();
  final actor = session.currentUserId();
  if (actor == null || !role.isAtLeast(AccountRole.moderator)) return;
  final leave = context
      .findAncestorStateOfType<_ShoutOutAppState>()!
      ._staff
      .enter(actor, initial: role);
  try {
    await _runDirectModerationDialog(
      context,
      role: role,
      userId: userId,
      sourceContentType: sourceContentType,
      sourceContentId: sourceContentId,
      contentSnapshot: contentSnapshot,
      isCurrent: () => session.currentUserId() == actor,
    );
  } finally {
    leave();
  }
}

Future<void> _runDirectModerationDialog(
  BuildContext context, {
  required AccountRole role,
  required String userId,
  required String sourceContentType,
  required String sourceContentId,
  required Map<String, dynamic> contentSnapshot,
  required bool Function() isCurrent,
}) async {
  if (_useServerContentSanctions) {
    try {
      final completed = await _showServerContentSanction(
        context,
        role: role,
        target: (
          type: sourceContentType,
          shoutId: sourceContentType == 'shout'
              ? sourceContentId
              : contentSnapshot['shoutId'] as String,
          targetId: sourceContentType == 'shout' ? null : sourceContentId,
        ),
        expectedTargetUserId: userId,
        expectedCreatedAt: (contentSnapshot['createdAt'] as Timestamp?)
            ?.millisecondsSinceEpoch,
      );
      if (completed && context.mounted && isCurrent()) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(tr(context, 'Postih byl zaznamenán.'))),
        );
      }
    } on FirebaseException catch (error) {
      if (context.mounted && isCurrent()) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _serverWriteFailureText(
                context,
                error,
                fallback: 'Postih se nepodařilo uložit.',
              ),
            ),
          ),
        );
      }
    }
    return;
  }
  final previous = await FirebaseFirestore.instance
      .collection('sanctions')
      .where('userId', isEqualTo: userId)
      .limit(_moderationPageSize)
      .get();
  if (!context.mounted || !isCurrent()) {
    return;
  }
  final actions = <String>[
    'warning',
    'restrict1d',
    'restrict7d',
    'restrict30d',
    'ban1d',
    'ban7d',
    'ban30d',
    if (role.isAtLeast(AccountRole.seniorModerator)) 'ban90d',
    if (role.isAtLeast(AccountRole.seniorModerator)) 'banPermanent',
  ];
  var action = actions.first;
  final reasonController = TextEditingController();
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (dialogContext) => StatefulBuilder(
      builder: (context, setDialogState) => AlertDialog(
        title: Text(tr(context, 'Moderovat obsah')),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                trArgs(context, 'Předchozí postihy uživatele: {value0}', {
                  'value0': previous.size,
                }),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                isExpanded: true,
                isDense: false,
                itemHeight: null,
                initialValue: action,
                decoration: InputDecoration(
                  labelText: tr(context, 'Druh postihu'),
                ),
                items: actions
                    .map(
                      (value) => DropdownMenuItem(
                        value: value,
                        child: Text(tr(context, _sanctionActionLabel(value))),
                      ),
                    )
                    .toList(),
                onChanged: (value) {
                  if (value != null) setDialogState(() => action = value);
                },
              ),
              const SizedBox(height: 12),
              ModerationSanctionReasonField(controller: reasonController),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(tr(context, 'Zrušit')),
          ),
          FilledButton(
            onPressed: () {
              if (reasonController.text.trim().isNotEmpty) {
                Navigator.pop(dialogContext, true);
              }
            },
            child: Text(tr(context, 'Potvrdit postih')),
          ),
        ],
      ),
    ),
  );
  final reason = reasonController.text.trim();
  reasonController.dispose();
  if (confirmed != true || reason.isEmpty || !context.mounted || !isCurrent()) {
    return;
  }
  try {
    await _recordDirectSanction(
      userId: userId,
      reason: reason,
      action: action,
      previousSanctionsCount: previous.size,
      sourceContentType: sourceContentType,
      sourceContentId: sourceContentId,
      contentSnapshot: contentSnapshot,
    );
    if (context.mounted && isCurrent()) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tr(context, 'Postih byl zaznamenán.'))),
      );
    }
  } on FirebaseException {
    if (context.mounted && isCurrent()) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tr(context, 'Postih se nepodařilo uložit.'))),
      );
    }
  }
}

Future<void> _recordDirectSanction({
  required String userId,
  required String reason,
  required String action,
  required int previousSanctionsCount,
  required String sourceContentType,
  required String sourceContentId,
  required Map<String, dynamic> contentSnapshot,
}) async {
  final firestore = FirebaseFirestore.instance;
  final moderatorId = FirebaseAuth.instance.currentUser!.uid;
  final sanctionRef = firestore.collection('sanctions').doc();
  final now = DateTime.now();
  final days = switch (action) {
    'restrict1d' || 'ban1d' => 1,
    'restrict7d' || 'ban7d' => 7,
    'restrict30d' || 'ban30d' => 30,
    'ban90d' => 90,
    _ => null,
  };
  final type = action == 'warning'
      ? 'warning'
      : action.startsWith('restrict')
      ? 'contentRestriction'
      : 'accountBan';
  final permanent = action == 'banPermanent';
  final expiresAt = days == null
      ? null
      : Timestamp.fromDate(now.add(Duration(days: days)));
  final retentionDays = type == 'warning'
      ? 180
      : type == 'accountBan'
      ? 730
      : 365;
  final purgeAt = permanent
      ? Timestamp.fromDate(DateTime(9999, 12, 31))
      : Timestamp.fromDate(
          (expiresAt?.toDate() ?? now).add(Duration(days: retentionDays)),
        );
  final batch = firestore.batch();
  batch.set(sanctionRef, {
    'userId': userId,
    'type': type,
    'reason': reason,
    'createdAt': FieldValue.serverTimestamp(),
    'expiresAt': expiresAt,
    'permanent': permanent,
    'moderatorId': moderatorId,
    'status': 'active',
    'sourceReportId': '',
    'previousSanctionsCount': previousSanctionsCount,
    'purgeAt': purgeAt,
    'sourceType': 'moderatorObservation',
    'sourceContentType': sourceContentType,
    'sourceContentId': sourceContentId,
    'contentSnapshot': contentSnapshot,
  });
  if (type == 'warning') {
    batch.set(firestore.collection('warnings').doc(), {
      'userId': userId,
      'reason': reason,
      'createdAt': FieldValue.serverTimestamp(),
      'moderatorId': moderatorId,
      'sanctionId': sanctionRef.id,
    });
  } else {
    final activeCollection = type == 'accountBan'
        ? 'bans'
        : 'contentRestrictions';
    batch.set(firestore.collection(activeCollection).doc(userId), {
      'userId': userId,
      'reason': reason,
      'createdAt': FieldValue.serverTimestamp(),
      'expiresAt': expiresAt,
      'moderatorId': moderatorId,
      'sanctionId': sanctionRef.id,
    });
  }
  await batch.commit();
}

class _SanctionHistoryList extends StatelessWidget {
  const _SanctionHistoryList();

  @override
  Widget build(BuildContext context) => _useServerModerationQueue
      ? const _PagedGlobalStaffSanctions()
      : StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: FirebaseFirestore.instance
              .collection('sanctions')
              .orderBy('createdAt', descending: true)
              .limit(_moderationPageSize)
              .liveSnapshots(),
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return Center(
                child: Text(tr(context, 'Postihy se nepodařilo načíst.')),
              );
            }
            if (!snapshot.hasData) {
              return const ContentLoading();
            }
            final sanctions = snapshot.data!.docs;
            if (sanctions.isEmpty) {
              return Center(
                child: Text(tr(context, 'Zatím nejsou zaznamenané postihy.')),
              );
            }
            return ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: sanctions.length,
              itemBuilder: (context, index) {
                final sanction = sanctions[index];
                final data = sanction.data();
                final expiresAt = (data['expiresAt'] as Timestamp?)?.toDate();
                final type = switch (data['type']) {
                  'warning' => 'Varování',
                  'contentRestriction' => 'Omezení tvorby',
                  'accountBan' =>
                    data['permanent'] == true ? 'Trvalý ban' : 'Dočasný ban',
                  _ => data['type']?.toString() ?? 'Postih',
                };
                final validity = data['permanent'] == true
                    ? 'trvale'
                    : expiresAt == null
                    ? tr(context, 'bez časového omezení')
                    : 'do ${MaterialLocalizations.of(context).formatMediumDate(expiresAt)}';
                return Card(
                  child: ListTile(
                    leading: Icon(
                      data['type'] == 'accountBan'
                          ? Icons.block
                          : data['type'] == 'contentRestriction'
                          ? Icons.edit_off_outlined
                          : Icons.warning_amber_outlined,
                    ),
                    title: Text('$type – $validity'),
                    subtitle: Text(
                      'Uživatel: ${data['userId'] ?? ''}\n'
                      '${data['reason'] ?? ''}\n'
                      'Předchozí postihy: ${data['previousSanctionsCount'] ?? 0}',
                    ),
                    isThreeLine: true,
                  ),
                );
              },
            );
          },
        );
}

class WarningHistoryPage extends StatelessWidget {
  const WarningHistoryPage({super.key, required this.userId});
  final String userId;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tr(context, 'Moje varování'))),
    body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance
          .collection('warnings')
          .where('userId', isEqualTo: userId)
          .limit(_moderationPageSize)
          .liveSnapshots(),
      builder: (context, snapshot) {
        if (!snapshot.hasData) {
          return const ContentLoading();
        }
        final warnings = snapshot.data!.docs;
        if (warnings.isEmpty) {
          return Center(child: Text(tr(context, 'Nemáš žádná varování.')));
        }
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: warnings.length,
          itemBuilder: (context, index) {
            final warning = warnings[index].data();
            return Card(
              child: ListTile(
                leading: const Icon(Icons.warning_amber_outlined),
                title: Text(warning['reason'] as String? ?? ''),
                subtitle: Text(tr(context, 'Varování od moderace')),
              ),
            );
          },
        );
      },
    ),
  );
}
