import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'business_identity_text.dart';
import 'business_review_client.dart';
import 'business_review_gateway.dart';
import 'l10n/business_text.dart';
import 'l10n/text.dart';

List<int>? businessIdentityOrigin(Map<String, dynamic>? profile) {
  final binding = profile?['identityBinding'];
  if (binding is! Map ||
      binding['schemaVersion'] != 1 ||
      binding['key'] is! String ||
      !RegExp(r'^[a-f0-9]{64}$').hasMatch(binding['key'] as String)) {
    return null;
  }
  final stamps = [
    profile?['identityProfileCreateTime'],
    binding['applicationCreateTime'],
    binding['authCreatedAt'],
  ];
  if (stamps.any((v) => v is! Timestamp)) return null;
  return [
    for (final value in stamps.cast<Timestamp>()) ...[
      value.seconds,
      value.nanoseconds,
    ],
  ];
}

class BusinessIdentityAdminPanel extends StatefulWidget {
  const BusinessIdentityAdminPanel({
    super.key,
    required this.businessId,
    this.states,
    this.client,
    this.currentUserId,
    this.allowCorrections = true,
  });
  final String businessId;
  final Stream<Map<String, dynamic>?>? states;
  final BusinessReviewGateway? client;
  final String? Function()? currentUserId;
  final bool allowCorrections;
  @override
  State<BusinessIdentityAdminPanel> createState() =>
      _BusinessIdentityAdminPanelState();
}

class _BusinessIdentityAdminPanelState
    extends State<BusinessIdentityAdminPanel> {
  late final _states =
      widget.states ??
      FirebaseFirestore.instance
          .doc('businessProfiles/${widget.businessId}')
          .snapshots(includeMetadataChanges: true)
          .where((s) => !s.metadata.isFromCache && !s.metadata.hasPendingWrites)
          .map((s) => s.data());
  late final _client = widget.client ?? businessIdentityCorrectionClient;
  @override
  Widget build(BuildContext context) => StreamBuilder<Map<String, dynamic>?>(
    stream: _states,
    builder: (context, snapshot) {
      final p = snapshot.data,
          origin = businessIdentityOrigin(p),
          revision = p?['identityRevision'] ?? 0;
      final ready =
          !snapshot.hasError &&
          origin != null &&
          revision is int &&
          revision >= 0 &&
          ['active', 'suspended'].contains(p?['status']) &&
          [
            'officialName',
            'countryCode',
            'registrationNumber',
          ].every((k) => p?[k] is String);
      final loading =
          snapshot.connectionState == ConnectionState.waiting &&
          !snapshot.hasError;
      final actor = widget.currentUserId == null
          ? FirebaseAuth.instance.currentUser?.uid
          : widget.currentUserId!();
      final language = Localizations.localeOf(context).languageCode;
      final pending = actor == null
          ? null
          : _client.pending(actor, widget.businessId);
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(businessIdentityText('current', language)),
              if (ready)
                Text(
                  '${p!['officialName']}\n${p['countryCode']} / ${p['registrationNumber']}',
                )
              else if (loading)
                const LinearProgressIndicator()
              else
                Text(businessIdentityText('unavailable', language)),
              if (widget.allowCorrections)
                OutlinedButton.icon(
                  icon: const Icon(Icons.edit_outlined),
                  label: Text(businessIdentityText('edit', language)),
                  onPressed: actor == null || !ready && pending == null
                      ? null
                      : () => showDialog<bool>(
                          context: context,
                          barrierDismissible: false,
                          builder: (_) => BusinessIdentityCorrectionDialog(
                            initial:
                                pending?.payload ??
                                {
                                  'officialName': p!['officialName'],
                                  'countryCode': p['countryCode'],
                                  'registrationNumber': p['registrationNumber'],
                                  'note': '',
                                  'expectedRevision': revision,
                                  'expectedOrigin': origin,
                                },
                            isCurrent: () =>
                                (widget.currentUserId == null
                                    ? FirebaseAuth.instance.currentUser?.uid
                                    : widget.currentUserId!()) ==
                                actor,
                            hasPending: () =>
                                _client.pending(actor, widget.businessId) !=
                                null,
                            submit: (payload) {
                              final retry = _client.pending(
                                actor,
                                widget.businessId,
                              );
                              return retry != null
                                  ? _client.retry(retry)
                                  : _client.execute(
                                      userId: actor,
                                      applicationId: widget.businessId,
                                      payload: payload,
                                    );
                            },
                          ),
                        ),
                ),
            ],
          ),
        ),
      );
    },
  );
}

class BusinessIdentityCorrectionDialog extends StatefulWidget {
  const BusinessIdentityCorrectionDialog({
    super.key,
    required this.initial,
    required this.submit,
    required this.isCurrent,
    required this.hasPending,
  });
  final Map<String, dynamic> initial;
  final Future<void> Function(Map<String, dynamic>) submit;
  final bool Function() isCurrent, hasPending;
  @override
  State<BusinessIdentityCorrectionDialog> createState() =>
      _BusinessIdentityCorrectionDialogState();
}

class _BusinessIdentityCorrectionDialogState
    extends State<BusinessIdentityCorrectionDialog> {
  final _form = GlobalKey<FormState>();
  late final _controllers = {
    for (final k in [
      'officialName',
      'countryCode',
      'registrationNumber',
      'note',
    ])
      k: TextEditingController(text: widget.initial[k] as String? ?? ''),
  };
  bool _busy = false;
  late bool _pending = widget.hasPending();
  String? _error;
  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (_busy || !widget.isCurrent() || !_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.submit({
        ...widget.initial,
        for (final entry in _controllers.entries)
          entry.key: entry.value.text.trim(),
      });
      if (mounted) Navigator.pop(context, widget.isCurrent());
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _pending = widget.hasPending();
          final language = Localizations.localeOf(context).languageCode;
          _error =
              businessIdentityFailureText(error, language, enabled: true) ??
              (_pending
                  ? tr(
                      context,
                      'Výsledek zatím není potvrzený. Zopakuj původní požadavek.',
                    )
                  : businessIdentityText('failed', language));
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = Localizations.localeOf(context).languageCode;
    return PopScope(
      canPop: !_busy,
      child: AlertDialog(
        scrollable: true,
        title: Text(businessIdentityText('edit', language)),
        content: SingleChildScrollView(
          child: Form(
            key: _form,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(businessIdentityText('preserved', language)),
                for (final entry in {
                  'officialName': 'Oficiální název firmy',
                  'countryCode': 'Země',
                  'registrationNumber': 'Registrační číslo / IČO',
                  'note': 'Důvod rozhodnutí',
                }.entries)
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      ExcludeSemantics(
                        child: Text(
                          businessTr(context, entry.value),
                          style: Theme.of(context).textTheme.labelLarge,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Semantics(
                        label: businessTr(context, entry.value),
                        child: TextFormField(
                          key: ValueKey(entry.key),
                          controller: _controllers[entry.key],
                          enabled: !_busy && !_pending,
                          maxLength: switch (entry.key) {
                            'officialName' => 160,
                            'countryCode' => 5,
                            'registrationNumber' => 40,
                            _ => 500,
                          },
                          maxLines: entry.key == 'note' ? 3 : 1,
                          decoration: const InputDecoration(errorMaxLines: 5),
                          validator: (v) => v == null || v.trim().isEmpty
                              ? tr(context, 'Toto pole je povinné.')
                              : null,
                        ),
                      ),
                    ],
                  ),
                if (_error != null)
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      _error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
                if (_busy) const LinearProgressIndicator(),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: _busy ? null : () => Navigator.pop(context),
            child: Text(tr(context, 'Zpět')),
          ),
          FilledButton(
            onPressed: _busy ? null : _save,
            child: Text(
              tr(context, _pending ? 'Zopakovat původní požadavek' : 'Uložit'),
            ),
          ),
        ],
      ),
    );
  }
}
