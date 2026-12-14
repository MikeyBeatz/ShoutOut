import 'package:flutter/material.dart';
import 'account_report_text.dart';
import 'l10n/text.dart';

class AccountReportDialog extends StatefulWidget {
  const AccountReportDialog({super.key, required this.send});
  final Future<void> Function(String reason) send;
  @override
  State<AccountReportDialog> createState() => _AccountReportDialogState();
}

class _AccountReportDialogState extends State<AccountReportDialog> {
  final _reason = TextEditingController();
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final value = _reason.text.trim();
    final language = Localizations.localeOf(context).languageCode;
    if (value.length < 3 || value.length > 300) {
      setState(() => _error = accountReportText('invalid', language));
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.send(value);
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = accountReportFailureText(error, language);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_sending,
    child: AlertDialog(
      title: Text(tr(context, 'Nahlásit účet')),
      scrollable: true,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            key: const ValueKey('account-report-reason'),
            controller: _reason,
            enabled: !_sending,
            maxLength: 300,
            maxLines: 4,
            decoration: InputDecoration(labelText: tr(context, 'Důvod')),
          ),
          if (_error != null)
            Semantics(
              liveRegion: true,
              child: Text(
                _error!,
                key: const ValueKey('account-report-error'),
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _sending ? null : () => Navigator.pop(context, false),
          child: Text(tr(context, 'Zrušit')),
        ),
        FilledButton(
          key: const ValueKey('account-report-send'),
          onPressed: _sending ? null : _submit,
          child: _sending
              ? SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Theme.of(context).colorScheme.onSurface,
                  ),
                )
              : Text(tr(context, 'Nahlásit')),
        ),
      ],
    ),
  );
}
