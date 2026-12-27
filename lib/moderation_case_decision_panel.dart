import 'l10n/text.dart';
import 'package:flutter/material.dart';
import 'moderation_queue_client.dart';
import 'moderation_sanction_dialog.dart';
import 'moderation_sanction_gateway.dart';

class ModerationCaseDecisionPanel extends StatefulWidget {
  const ModerationCaseDecisionPanel({
    super.key,
    required this.record,
    required this.isSenior,
    required this.client,
    required this.currentUserId,
    required this.decisionItems,
    required this.failureText,
    required this.onComplete,
  });
  final ModerationCaseRecord record;
  final bool isSenior;
  final ModerationCaseDecisionClient client;
  final String? Function() currentUserId;
  final List<DropdownMenuItem<String>> Function(String?) decisionItems;
  final String Function(BuildContext, Object) failureText;
  final VoidCallback onComplete;
  @override
  State<ModerationCaseDecisionPanel> createState() =>
      _ModerationCaseDecisionPanelState();
}

class _ModerationCaseDecisionPanelState
    extends State<ModerationCaseDecisionPanel> {
  final _internalNote = TextEditingController();
  final _reason = TextEditingController();
  late final String? _actor;
  String? _decision, _error;
  bool _saving = false;
  int _processed = 0, _total = 0;
  @override
  void initState() {
    super.initState();
    final uid = widget.currentUserId();
    _actor = uid;
    if (uid == null) return;
    final pending = widget.client.pendingDecision(
      uid,
      widget.record.caseId,
      incarnation: widget.record.incarnation,
    );
    _decision = widget.record.appliedDecision ?? pending;
    if (pending != null && pending == _decision) {
      final draft = moderationSanctionActions.contains(pending)
          ? _reason
          : _internalNote;
      draft.text =
          widget.client.pendingNote(
            uid,
            widget.record.caseId,
            incarnation: widget.record.incarnation,
          ) ??
          '';
    }
  }

  @override
  void dispose() {
    _internalNote.dispose();
    _reason.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final uid = widget.currentUserId();
    if (_saving || uid == null || uid != _actor) return;
    final continuing = widget.record.activeJobId != null;
    final decision = _decision;
    if (!continuing && decision == null) return;
    final pending = widget.client.pendingDecision(
      uid,
      widget.record.caseId,
      incarnation: widget.record.incarnation,
    );
    final sanction = moderationSanctionActions.contains(decision);
    final note = sanction ? _reason.text : _internalNote.text;
    if (!continuing &&
        pending == null &&
        widget.record.appliedDecision == null &&
        sanction) {
      if (note.trim().isEmpty) {
        setState(() => _error = 'Vyplň důvod postihu.');
        return;
      }
      final confirmation = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(tr(context, 'Potvrdit postih')),
          content: Text(
            tr(
              context,
              'Potvrdit zvolený postih autora tohoto nahlášeného obsahu?',
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(tr(context, 'Zrušit')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(tr(context, 'Potvrdit rozhodnutí')),
            ),
          ],
        ),
      );
      if (confirmation != true || !mounted || widget.currentUserId() != uid) {
        return;
      }
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    void progress(int count, int total) {
      if (mounted && widget.currentUserId() == uid) {
        setState(() {
          _processed = count;
          _total = total;
        });
      }
    }

    try {
      if (continuing) {
        await widget.client.resume(
          userId: uid,
          jobId: widget.record.activeJobId!,
          caseId: widget.record.caseId,
          incarnation: widget.record.incarnation,
          onProgress: progress,
        );
      } else {
        await widget.client.decide(
          userId: uid,
          record: widget.record,
          decision: decision!,
          note: widget.record.appliedDecision != null && pending == null
              ? 'Dokončení původního rozhodnutí.'
              : note,
          onProgress: progress,
        );
      }
      if (mounted && widget.currentUserId() == uid) {
        setState(() => _saving = false);
        widget.onComplete();
      }
    } catch (e) {
      if (mounted && widget.currentUserId() == uid) {
        setState(() {
          _saving = false;
          _error = widget.failureText(context, e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final record = widget.record;
    final uid = widget.currentUserId();
    if (uid == null || uid != _actor) return const SizedBox.shrink();
    final pending = widget.client.pendingDecision(
      uid,
      record.caseId,
      incarnation: record.incarnation,
    );
    final recovery = record.appliedDecision != null,
        continuing = record.activeJobId != null;
    if (record.escalatedCount > 0 &&
        !widget.isSenior &&
        !continuing &&
        !recovery &&
        pending == null) {
      return Text(tr(context, 'Tento případ vyžaduje senior moderátora.'));
    }
    final selected = widget
        .decisionItems(_decision)
        .where((item) => item.value == _decision)
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          trArgs(context, 'Celkem {value0} hlášení', {
            'value0': record.pendingCount,
          }),
        ),
        if (continuing || recovery)
          Text(
            tr(
              context,
              'Pokračuje se pouze v původním rozhodnutí; postih se neopakuje.',
            ),
          ),
        if (!continuing && (recovery || pending != null))
          InputDecorator(
            decoration: InputDecoration(labelText: tr(context, 'Rozhodnutí')),
            child: selected.isEmpty
                ? Text(tr(context, 'Původní rozhodnutí'))
                : selected.first.child,
          ),
        if (!continuing && !recovery && pending == null)
          DropdownButtonFormField<String>(
            isExpanded: true,
            isDense: false,
            itemHeight: null,
            initialValue: _decision,
            decoration: InputDecoration(labelText: tr(context, 'Rozhodnutí')),
            items: widget.decisionItems(_decision),
            onChanged: _saving || recovery || pending != null
                ? null
                : (value) => setState(() {
                    _decision = value;
                    _error = null;
                  }),
          ),
        if (!continuing && !recovery)
          if (moderationSanctionActions.contains(_decision))
            ModerationSanctionReasonField(
              controller: _reason,
              enabled: !_saving && pending == null,
            )
          else
            TextField(
              controller: _internalNote,
              enabled: !_saving && pending == null,
              maxLength: 500,
              maxLines: 2,
              decoration: InputDecoration(
                floatingLabelBehavior: FloatingLabelBehavior.always,
                label: Text(tr(context, 'Interní poznámka'), softWrap: true),
              ),
            ),
        if (_saving) ...[
          const LinearProgressIndicator(),
          Text(
            _total > 0
                ? trArgs(context, 'Vyřizuji {value0} z {value1} hlášení…', {
                    'value0': _processed,
                    'value1': _total,
                  })
                : tr(context, 'Připravuji rozhodnutí…'),
          ),
        ],
        if (_error != null)
          Text(
            tr(context, _error!),
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(
            onPressed: _saving || (!continuing && _decision == null)
                ? null
                : _submit,
            icon: const Icon(Icons.check),
            label: Text(
              continuing || recovery || pending != null
                  ? tr(context, 'Pokračovat v rozhodnutí')
                  : tr(context, 'Uložit rozhodnutí'),
            ),
          ),
        ),
      ],
    );
  }
}
