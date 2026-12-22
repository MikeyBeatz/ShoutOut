part of '../main.dart';

class _StaffArchive extends StatefulWidget {
  const _StaffArchive({this.selection, this.caseReference});
  final Map<String, dynamic>? selection;
  final String? caseReference;
  @override
  State<_StaffArchive> createState() => _StaffArchiveState();
}

class _StaffArchiveState extends State<_StaffArchive> {
  final _contact = TextEditingController(), _case = TextEditingController();
  late final ArchiveIdentityController _controller;
  StreamSubscription<User?>? _authScope;
  StreamSubscription<AccountRole>? _roleScope;
  bool _scopeClosed = false;
  String _type = 'email';
  @override
  void initState() {
    super.initState();
    _case.text = widget.caseReference ?? '';
    final uid = FirebaseAuth.instance.currentUser!.uid;
    _controller = ArchiveIdentityController(
      userId: uid,
      currentUserId: () => FirebaseAuth.instance.currentUser?.uid,
      send: (data) async => (await FirebaseFunctions.instanceFor(
        region: 'europe-west3',
      ).httpsCallable('getArchiveIdentityPage').call<Object?>(data)).data,
    );
    void closeScope() {
      if (!mounted || _scopeClosed) return;
      _scopeClosed = true;
      _contact.clear();
      _case.clear();
      _controller.invalidate();
    }

    _authScope = FirebaseAuth.instance.userChanges().listen((user) {
      if (user?.uid != uid) closeScope();
    });
    _roleScope = _watchAccountRole(uid).listen((role) {
      if (!role.isAtLeast(AccountRole.administrator)) closeScope();
    }, onError: (Object _) => closeScope());
    if (widget.selection != null) {
      unawaited(
        _controller.open({...widget.selection!, 'caseReference': _case.text}),
      );
    }
  }

  @override
  void dispose() {
    unawaited(_authScope?.cancel());
    unawaited(_roleScope?.cancel());
    _controller.dispose();
    _contact.dispose();
    _case.dispose();
    super.dispose();
  }

  void _open(Map<String, dynamic> selection) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(tr(context, 'Neveřejný archiv'))),
          body: _StaffArchive(selection: selection, caseReference: _case.text),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _controller,
    builder: (context, _) {
      if (_scopeClosed ||
          FirebaseAuth.instance.currentUser?.uid != _controller.userId) {
        return const SizedBox.shrink();
      }
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            tr(
              context,
              'Doložené kontaktní vazby nejsou důkazem totožnosti. Nezachycenou minulost ani definitivně smazaný obsah nelze dohledat. Každý přístup se audituje.',
            ),
          ),
          Text(
            tr(
              context,
              'Seznam obsahuje jen archivní záznamy s doloženou vazbou na konkrétní účet; starší dosud nepřevedené záznamy mohou chybět.',
            ),
          ),
          if (widget.selection == null) ...[
            TextField(
              controller: _case,
              maxLength: 200,
              decoration: InputDecoration(
                labelText: tr(
                  context,
                  'Identifikátor případu (bez osobních údajů)',
                ),
              ),
            ),
            DropdownButton<String>(
              value: _type,
              items: [
                DropdownMenuItem(
                  value: 'email',
                  child: Text(tr(context, 'E-mail')),
                ),
                DropdownMenuItem(
                  value: 'phone',
                  child: Text(tr(context, 'Telefon včetně + a předvolby')),
                ),
              ],
              onChanged: _controller.loading
                  ? null
                  : (v) => setState(() => _type = v!),
            ),
            TextField(
              controller: _contact,
              maxLength: 320,
              decoration: InputDecoration(
                labelText: tr(context, 'Přesný ověřený kontakt'),
              ),
            ),
            FilledButton(
              onPressed: _controller.loading
                  ? null
                  : () {
                      if (_case.text.trim().isEmpty ||
                          _contact.text.trim().isEmpty) {
                        return;
                      }
                      unawaited(
                        _controller.open({
                          'action': 'lookup',
                          'type': _type,
                          'value': _contact.text.trim(),
                          'caseReference': _case.text.trim(),
                        }),
                      );
                    },
              child: Text(tr(context, 'Dohledat účty')),
            ),
          ],
          if (_controller.loading)
            if (widget.selection != null &&
                _controller.items.isEmpty &&
                _controller.next == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: ContentLoading(),
              )
            else
              const LinearProgressIndicator(),
          if (_controller.expired)
            Text(
              tr(context, 'Platnost načteného archivního podkladu skončila.'),
            ),
          if (_controller.failed)
            TextButton(
              onPressed: _controller.loading ? null : _controller.retry,
              child: Text(
                tr(context, 'Archiv se nepodařilo načíst. Zkusit znovu'),
              ),
            ),
          for (final row in _controller.items) _row(row),
          if (_controller.next != null)
            Align(
              alignment: Alignment.center,
              child: OutlinedButton(
                onPressed: _controller.loading ? null : _controller.more,
                child: Text(tr(context, 'Načíst další')),
              ),
            ),
        ],
      );
    },
  );
  Widget _row(Map<String, dynamic> row) {
    final selection = widget.selection;
    if (selection == null) {
      return ListTile(
        title: Text(row['userId'] as String? ?? ''),
        subtitle: Text(
          trArgs(context, 'Doloženo: {value0}', {
            'value0': _date(row['observedAtMillis']),
          }),
        ),
        trailing: const Icon(Icons.chevron_right),
        onTap: () =>
            _open({'action': 'shouts', 'accountKey': row['accountKey']}),
      );
    }
    if (row['content'] is Map) {
      final content = row['content'] as Map;
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                tr(context, 'Archivní podklad'),
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              Text(
                trArgs(
                  context,
                  'Publikováno: {value0}\nZachyceno: {value1}\nVýmaz: {value2}',
                  {
                    'value0': _date(row['createdAtMillis']),
                    'value1': _date(row['capturedAtMillis']),
                    'value2': _date(row['retainUntilMillis']),
                  },
                ),
              ),
              if (row['captureMode'] == 'transition')
                Text(tr(context, 'Pozdější doložený záchyt původního obsahu.')),
              if (row['privacyRedacted'] == true)
                Text(tr(context, 'Osobní reference byly odstraněny.')),
              if (content['title'] is String)
                SelectableText(content['title'] as String),
              SelectableText(content['text'] as String? ?? ''),
              Text(
                trArgs(context, 'Autor: {value0}', {
                  'value0': content['authorId'] ?? '',
                }),
              ),
              if (row['kind'] == 'shout')
                TextButton(
                  onPressed: () => _open({
                    'action': 'comments',
                    'accountKey': selection['accountKey'],
                    'archiveKey': row['archiveKey'],
                  }),
                  child: Text(tr(context, 'Veřejné komentáře')),
                ),
            ],
          ),
        ),
      );
    }
    return ListTile(
      title: Text(
        '${row['kind'] == 'shout' ? 'Shout' : tr(context, 'Komentář')} — ${_date(row['createdAtMillis'])}',
      ),
      subtitle: Text(row['threadId'] as String? ?? ''),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => _open({
        'action': 'detail',
        'accountKey': selection['accountKey'],
        'archiveKey': row['archiveKey'],
        if (selection['action'] == 'comments')
          'threadArchiveKey': selection['archiveKey'],
      }),
    );
  }

  String _date(Object? value) => value is num
      ? DateTime.fromMillisecondsSinceEpoch(value.toInt()).toLocal().toString()
      : tr(context, 'Neznámé');
}
