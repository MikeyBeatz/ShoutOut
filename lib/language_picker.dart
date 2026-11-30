import 'package:flutter/material.dart';
import 'app_locale.dart';
import 'l10n/app_localizations.dart';
import 'l10n/text.dart';

Future<String?> showLanguagePicker(
  BuildContext context,
) => showModalBottomSheet<String>(
  context: context,
  isScrollControlled: true,
  builder: (context) => Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
    child: SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight:
              (MediaQuery.sizeOf(context).height -
                  MediaQuery.viewInsetsOf(context).bottom) *
              .8,
        ),
        child: ListView(
          shrinkWrap: true,
          children: [
            ListTile(
              title: Text(
                AppLocalizations.of(context)!.language,
                style: Theme.of(context).textTheme.titleLarge,
              ),
            ),
            for (final language in languageNames.entries)
              ListTile(
                key: ValueKey('language-${language.key}'),
                title: Text(language.value),
                subtitle: Text(language.key.toUpperCase()),
                trailing:
                    Localizations.localeOf(context).languageCode == language.key
                    ? const Icon(Icons.check)
                    : null,
                onTap: () => Navigator.pop(context, language.key),
              ),
          ],
        ),
      ),
    ),
  ),
);

class LanguageButton extends StatelessWidget {
  const LanguageButton({super.key, this.foregroundColor, this.controller});
  final Color? foregroundColor;
  final AppLocaleController? controller;

  @override
  Widget build(BuildContext context) => TextButton.icon(
    key: const ValueKey('language-picker'),
    style: TextButton.styleFrom(foregroundColor: foregroundColor),
    icon: const Icon(Icons.language),
    label: Text(
      languageNames[Localizations.localeOf(context).languageCode] ?? 'Language',
    ),
    onPressed: () async {
      final language = await showLanguagePicker(context);
      if (language == null) return;
      final saved = await (controller ?? appLocale).select(language);
      if (!saved && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr(context, 'Volbu jazyka se nepodařilo uložit do zařízení.'),
            ),
          ),
        );
      }
    },
  );
}
