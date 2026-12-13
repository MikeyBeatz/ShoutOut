import 'l10n/text.dart';
import 'package:flutter/material.dart';
import 'business_identity_text.dart';
import 'business_review_guidance.dart';

String businessDecisionLabel(String action) => switch (action) {
  'approve' => 'Schválit a aktivovat',
  'reject' => 'Zamítnout žádost',
  'suspend' => 'Pozastavit Business účet',
  'reactivate' => 'Znovu aktivovat',
  _ => 'Odeslat opravenou žádost',
};

class BusinessReviewDialog extends StatefulWidget {
  const BusinessReviewDialog({
    super.key,
    required this.applicationId,
    required this.decisions,
    required this.submit,
    required this.isCurrent,
    required this.hasPending,
    this.initialReason = '',
    this.initialDecision,
    this.companyName,
    this.identityClaimsEnabled = false,
  });
  final String applicationId, initialReason;
  final List<String> decisions;
  final String? initialDecision;
  final String? companyName;
  final bool identityClaimsEnabled;
  final Future<void> Function(String decision, String reason) submit;
  final bool Function() isCurrent, hasPending;
  @override
  State<BusinessReviewDialog> createState() => _BusinessReviewDialogState();
}

class _BusinessReviewDialogState extends State<BusinessReviewDialog> {
  late final _reason = TextEditingController(text: widget.initialReason);
  late String _decision = widget.initialDecision ?? widget.decisions.first;
  bool _busy = false, _pending = false;
  String? _error;
  @override
  void initState() {
    super.initState();
    _pending = widget.hasPending();
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !widget.isCurrent()) return;
    if (['reject', 'suspend'].contains(_decision) &&
        _reason.text.trim().isEmpty) {
      setState(() => _error = 'Uveď konkrétní důvod rozhodnutí.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.submit(_decision, _reason.text.trim());
      if (mounted) Navigator.pop(context, widget.isCurrent());
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _pending = widget.hasPending();
          _error =
              businessIdentityFailureText(
                error,
                Localizations.localeOf(context).languageCode,
                enabled: widget.identityClaimsEnabled,
              ) ??
              (_pending
                  ? 'Výsledek zatím není potvrzený. Zopakuj původní požadavek.'
                  : 'Rozhodnutí se nepodařilo uložit. Obnov stav žádosti a zkus to znovu.');
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      title: Text(tr(context, 'Business rozhodnutí')),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(widget.companyName ?? widget.applicationId),
            const SizedBox(height: 12),
            if (widget.decisions.any((decision) => decision != 'resubmit')) ...[
              const BusinessReviewGuidance(),
              const SizedBox(height: 12),
            ],
            DropdownButtonFormField<String>(
              isExpanded: true,
              isDense: false,
              itemHeight: null,
              initialValue: _decision,
              items: widget.decisions
                  .map(
                    (v) => DropdownMenuItem(
                      value: v,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Text(tr(context, businessDecisionLabel(v))),
                      ),
                    ),
                  )
                  .toList(),
              onChanged: _busy || _pending
                  ? null
                  : (v) {
                      if (v != null) setState(() => _decision = v);
                    },
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _reason,
              enabled: !_busy && !_pending,
              maxLength: 500,
              maxLines: 3,
              decoration: InputDecoration(
                floatingLabelBehavior: FloatingLabelBehavior.always,
                errorMaxLines: 5,
                helperMaxLines: 5,
                labelText: tr(context, 'Důvod rozhodnutí'),
              ),
            ),
            if (_error != null) Text(tr(context, _error!)),
            if (_busy) const LinearProgressIndicator(),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context, false),
          child: Text(tr(context, 'Zpět')),
        ),
        FilledButton(
          onPressed: _busy ? null : _submit,
          child: Text(
            _pending
                ? tr(context, 'Zopakovat původní požadavek')
                : tr(context, 'Uložit rozhodnutí'),
          ),
        ),
      ],
    ),
  );
}
