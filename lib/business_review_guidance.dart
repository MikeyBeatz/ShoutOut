import 'package:flutter/material.dart';

import 'l10n/business_text.dart';

const businessReviewGuidanceMessages = [
  'Zkontroluj úplnost a soulad údajů. Chybnou nebo neúplnou žádost zamítni s důvodem pro opravu.',
  'Duplicitní účet neschvaluj. Spor řeš ručně; aktivní účet můžeš pozastavit s důvodem.',
  'Firma si volí adresu nebo oblast sama. Fyzickou přítomnost na adrese neověřujeme.',
];

/// Read-only help for the existing administrator decisions, without an extra gate.
class BusinessReviewGuidance extends StatelessWidget {
  const BusinessReviewGuidance({super.key});

  @override
  Widget build(BuildContext context) => Card(
    margin: EdgeInsets.zero,
    child: ExpansionTile(
      leading: const Icon(Icons.info_outline),
      title: Text(businessTr(context, 'Pokyny k posouzení')),
      childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final message in businessReviewGuidanceMessages)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(businessTr(context, message)),
          ),
      ],
    ),
  );
}
