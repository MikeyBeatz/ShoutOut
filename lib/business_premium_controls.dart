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
    this.locationSelected = true,
    this.branchScoped = false,
  });
  final bool available, loaded, failed, busy, extended, promoted;
  final bool locationSelected;
  final bool branchScoped;
  final int days;
  final ValueChanged<bool> onExtended, onPromoted;
  final ValueChanged<int> onDays;
  final String Function(int days) durationLabel;
  @override
  Widget build(BuildContext context) {
    final entitled = locationSelected && available && loaded && !failed;
    final enabled = entitled && !busy;
    return Card(
      color: enabled
          ? null
          : Theme.of(context).colorScheme.surfaceContainerHighest,
      child: ExpansionTile(
        // A new form starts closed. Losing eligibility also closes immediately;
        // busy/rebuilds keep the current expansion and caller-owned draft.
        key: ValueKey(entitled),
        enabled: enabled,
        initiallyExpanded: false,
        tilePadding: const EdgeInsets.all(12),
        childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        shape: const Border(),
        collapsedShape: const Border(),
        title: Text(
          premiumTr(context, branchScoped ? 'branchFeatures' : 'features'),
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
            color: enabled
                ? null
                : Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        subtitle: !locationSelected || !loaded || failed || !available
            ? Text(
                premiumTr(
                  context,
                  !locationSelected
                      ? 'selectBranch'
                      : failed
                      ? 'unavailable'
                      : !loaded
                      ? 'loading'
                      : branchScoped
                      ? 'branchLocked'
                      : 'locked',
                ),
              )
            : null,
        children: [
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
                  DropdownMenuItem(value: day, child: Text(durationLabel(day))),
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
    );
  }
}
