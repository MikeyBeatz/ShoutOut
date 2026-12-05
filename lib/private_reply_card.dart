import 'package:flutter/material.dart';

/// Presentation only. Identity, availability and server operations stay with
/// the caller; the existing ownership/recipient conditions are preserved here.
class PrivateReplyCard extends StatelessWidget {
  const PrivateReplyCard({
    super.key,
    required this.label,
    required this.author,
    required this.content,
    required this.isOwn,
    required this.isRecipient,
    required this.interactionsOpen,
    required this.replyTooltip,
    required this.reportTooltip,
    required this.onReply,
    required this.onReport,
    this.deleteButton,
    this.replyAvailability,
  });

  final String label;
  final Widget author;
  final Widget content;
  final bool isOwn;
  final bool isRecipient;
  final bool interactionsOpen;
  final String replyTooltip;
  final String reportTooltip;
  final VoidCallback onReply;
  final VoidCallback onReport;
  final Widget? deleteButton;
  final Widget Function(Widget child)? replyAvailability;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final reply = IconButton(
      tooltip: replyTooltip,
      visualDensity: VisualDensity.standard,
      onPressed: interactionsOpen ? onReply : null,
      icon: const Icon(Icons.lock_outline, size: 20),
    );
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
      decoration: BoxDecoration(
        color: colors.primaryContainer,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: DefaultTextStyle.merge(
        style: TextStyle(color: colors.onPrimaryContainer),
        child: IconButtonTheme(
          data: IconButtonThemeData(
            style: (IconButtonTheme.of(context).style ?? const ButtonStyle())
                .merge(
                  IconButton.styleFrom(
                    foregroundColor: colors.onPrimaryContainer,
                  ),
                ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(
                    Icons.lock_outline,
                    color: colors.onPrimaryContainer,
                    size: 16,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      label,
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 12,
                      ),
                    ),
                  ),
                  if (isOwn && deleteButton != null) deleteButton!,
                ],
              ),
              author,
              const SizedBox(height: 8),
              content,
              if (!isOwn || isRecipient) ...[
                const SizedBox(height: 4),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: Wrap(
                    alignment: WrapAlignment.end,
                    children: [
                      if (!isOwn) replyAvailability?.call(reply) ?? reply,
                      if (isRecipient)
                        IconButton(
                          tooltip: reportTooltip,
                          visualDensity: VisualDensity.standard,
                          onPressed: onReport,
                          icon: const Icon(Icons.flag_outlined, size: 20),
                        ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
