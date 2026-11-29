import 'package:flutter/material.dart';
import 'geography.dart';
import 'geography_link.dart';

class GeographyAttribution extends StatelessWidget {
  const GeographyAttribution({super.key, required this.geography, this.onOpen});
  final ShoutGeography geography;
  final ValueChanged<String>? onOpen;

  @override
  Widget build(BuildContext context) {
    if (geography.provider != 'geoapify') return const SizedBox.shrink();
    return Wrap(
      spacing: 4,
      children: [
        for (final entry in const {
          'geoapify': 'Geoapify',
          'openstreetmap': '© OpenStreetMap',
        }.entries)
          TextButton(
            key: ValueKey('geography-source-${entry.key}'),
            style: TextButton.styleFrom(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              minimumSize: const Size(0, 28),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              textStyle: Theme.of(context).textTheme.labelSmall,
            ),
            onPressed: onOpen != null || geographyLinksSupported
                ? () => (onOpen ?? openGeographyAttribution)(entry.key)
                : null,
            child: Text(entry.value),
          ),
      ],
    );
  }
}
