import 'l10n/text.dart';
import 'package:flutter/material.dart';

class ModerationSanctionReasonField extends StatelessWidget {
  const ModerationSanctionReasonField({
    super.key,
    required this.controller,
    this.enabled = true,
    this.revocation = false,
  });

  final TextEditingController controller;
  final bool enabled, revocation;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      Text(
        tr(
          context,
          'Důvod může číst i dotčený uživatel. Neuváděj totožnost oznamovatele ani interní poznámky.',
        ),
      ),
      const SizedBox(height: 8),
      TextField(
        controller: controller,
        enabled: enabled,
        maxLength: 500,
        maxLines: 3,
        decoration: InputDecoration(
          floatingLabelBehavior: FloatingLabelBehavior.always,
          label: Text(
            revocation
                ? tr(context, 'Důvod zrušení')
                : tr(context, 'Důvod postihu'),
            softWrap: true,
          ),
        ),
      ),
    ],
  );
}

/// Keeps the decision visible while the server confirms it. An uncertain
/// request locks its original reason/action and offers an explicit retry.
class ModerationSanctionDialog extends StatefulWidget {
  const ModerationSanctionDialog({
    super.key,
    required this.title,
    required this.userId,
    required this.actions,
    required this.label,
    required this.initialReason,
    required this.isCurrent,
    required this.hasPending,
    required this.onSubmit,
    this.initialAction,
    this.previousCount,
  });
  final String title, userId, initialReason;
  final List<String> actions;
  final String Function(String) label;
  final String? initialAction;
  final int? previousCount;
  final bool Function() isCurrent, hasPending;
  final Future<void> Function(String, String) onSubmit;

  @override
  State<ModerationSanctionDialog> createState() =>
      _ModerationSanctionDialogState();
}

class _ModerationSanctionDialogState extends State<ModerationSanctionDialog> {
  late final TextEditingController _reason;
  late String _action;
  bool _busy = false;
  String? _error;
  @override
  void initState() {
    super.initState();
    // Only the original frozen request can supply a reason for a retry.
    _reason = TextEditingController(
      text: widget.hasPending() ? widget.initialReason : '',
    );
    _action = widget.initialAction ?? widget.actions.first;
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !widget.isCurrent()) return;
    final reason = _reason.text.trim();
    if (reason.isEmpty || reason.runes.length > 500) {
      setState(() => _error = 'Vyplň konkrétní důvod, nejvýše 500 znaků.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.onSubmit(_action, reason);
      if (mounted && ModalRoute.of(context)?.isCurrent == true) {
        Navigator.pop(context, widget.isCurrent());
      }
    } catch (_) {
      if (!mounted) return;
      if (!widget.isCurrent()) {
        if (ModalRoute.of(context)?.isCurrent == true) {
          Navigator.pop(context, false);
        }
        return;
      }
      setState(() {
        _busy = false;
        _error = widget.hasPending()
            ? 'Výsledek se nepodařilo potvrdit. Zopakuj původní rozhodnutí.'
            : 'Rozhodnutí se nepodařilo uložit. Ověř oprávnění a zkus to znovu.';
      });
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      title: Text(tr(context, widget.title)),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              trArgs(context, 'Uživatel: {value0}', {'value0': widget.userId}),
            ),
            if (widget.previousCount != null)
              Text(
                trArgs(context, 'Dřívější postihy: {value0}', {
                  'value0': widget.previousCount,
                }),
              ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              isExpanded: true,
              isDense: false,
              itemHeight: null,
              initialValue: _action,
              decoration: InputDecoration(
                floatingLabelBehavior: FloatingLabelBehavior.always,
                errorMaxLines: 5,
                helperMaxLines: 5,
                labelText: tr(context, 'Rozhodnutí'),
              ),
              items: [
                for (final action in widget.actions)
                  DropdownMenuItem(
                    value: action,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Text(tr(context, widget.label(action))),
                    ),
                  ),
              ],
              onChanged:
                  _busy || widget.hasPending() || widget.actions.length == 1
                  ? null
                  : (value) {
                      if (value != null) setState(() => _action = value);
                    },
            ),
            const SizedBox(height: 12),
            ModerationSanctionReasonField(
              controller: _reason,
              enabled: !_busy && !widget.hasPending(),
              revocation: _action == 'revoke',
            ),
            if (_error != null)
              Text(
                tr(context, _error!),
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context, false),
          child: Text(tr(context, 'Zrušit')),
        ),
        FilledButton.icon(
          onPressed: _busy ? null : _submit,
          icon: _busy
              ? const SizedBox.square(
                  dimension: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.check),
          label: Text(
            widget.hasPending()
                ? tr(context, 'Zopakovat původní rozhodnutí')
                : tr(context, 'Potvrdit rozhodnutí'),
          ),
        ),
      ],
    ),
  );
}
