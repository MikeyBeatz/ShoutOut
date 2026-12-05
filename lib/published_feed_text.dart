import 'package:flutter/widgets.dart';

const publishedFeedLabels = <String, String>{
  'cs': 'Právě publikováno',
  'en': 'Just published',
  'de': 'Gerade veröffentlicht',
  'pl': 'Właśnie opublikowano',
  'sk': 'Práve publikované',
  'uk': 'Щойно опубліковано',
  'vi': 'Vừa đăng',
  'it': 'Appena pubblicato',
  'fr': 'Vient d’être publié',
  'eo': 'Ĵus publikigita',
};

String publishedFeedLabel(BuildContext context) =>
    publishedFeedLabels[Localizations.localeOf(context).languageCode] ??
    publishedFeedLabels['cs']!;
