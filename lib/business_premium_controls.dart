import 'package:flutter/material.dart';
import 'business_premium_text.dart';

/// Presentation only. Server authorization remains decisive at publication.
class BusinessPremiumControls extends StatelessWidget {
  const BusinessPremiumControls({
    super.key,
    required this.available,
    required this.loaded,
    required this.failed,
    required this.busy,
    required this.extended,
    required this.days,
    required this.promoted,
    required this.onExtended,
    required this.onDays,
    required this.onPromoted,
    required this.durationLabel,
  });
  final bool available, loaded, failed, busy, extended, promoted;
  final int days;
  final ValueChanged<bool> onExtended, onPromoted;
  final ValueChanged<int> onDays;
  final String Function(int days) durationLabel;
  @override
  Widget build(BuildContext context) {
    final enabled = available && loaded && !failed && !busy;
    return Card(
      color: enabled
          ? null
          : Theme.of(context).colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              premiumTr(context, 'features'),
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                color: enabled
                    ? null
                    : Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            if (!loaded || failed || !available)
              Text(
                premiumTr(
                  context,
                  failed
                      ? 'unavailable'
                      : !loaded
                      ? 'loading'
                      : 'locked',
                ),
              ),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(premiumTr(context, 'extend')),
              value: extended,
              onChanged: enabled ? (v) => onExtended(v ?? false) : null,
            ),
            if (extended)
              DropdownButtonFormField<int>(
                initialValue: days,
                isExpanded: true,
                items: [
                  for (final day in [3, 4, 5, 6, 7])
                    DropdownMenuItem(
                      value: day,
                      child: Text(durationLabel(day)),
                    ),
                ],
                onChanged: enabled
                    ? (v) {
                        if (v != null) {
                          onDays(v);
                        }
                      }
                    : null,
              ),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(premiumTr(context, 'promote')),
              subtitle: Text(premiumTr(context, 'placement')),
              value: promoted,
              onChanged: enabled ? (v) => onPromoted(v ?? false) : null,
            ),
          ],
        ),
      ),
    );
  }
}
