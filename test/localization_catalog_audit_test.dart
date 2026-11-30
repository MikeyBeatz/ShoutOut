import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/archive_capture.dart';
import 'package:shoutout/l10n/additional_translations.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/business_text.dart';
import 'package:shoutout/l10n/count_text.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/main.dart' show localizedDurationLabel;

import '../tools/localization_audit.dart';

void main() {
  test('all static UI keys have translations and preserve placeholders', () {
    final report = auditLocalizations(Directory.current.path);
    expect(report['issues'], isEmpty);
    expect(report['staticReferences'] as int, greaterThan(700));
    // Dynamic keys remain visible for the documented manual source review.
    expect(report['dynamicReferences'], isNotEmpty);
  });

  for (final locale in AppLocalizations.supportedLocales) {
    testWidgets('runtime helpers and counts in ${locale.languageCode}', (
      tester,
    ) async {
      late BuildContext context;
      await tester.pumpWidget(
        MaterialApp(
          locale: locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: appLocalizationDelegates,
          home: Builder(
            builder: (value) {
              context = value;
              return const SizedBox();
            },
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      for (final key in additionalTranslations.keys) {
        final actual = tr(context, key);
        expect(actual, isNotEmpty, reason: '${locale.languageCode}: $key');
        if (additionalTranslation(locale.languageCode, key) != null) {
          expect(
            actual,
            additionalTranslation(locale.languageCode, key),
            reason: key,
          );
        }
      }
      const sentence = 'Účet je zablokován';
      expect(tr(context, sentence) == sentence, locale.languageCode == 'cs');
      expect(
        businessTr(context, 'Zamítnout žádost') == 'Zamítnout žádost',
        locale.languageCode == 'cs',
      );
      final inserted = trArgs(context, 'Celkem {value0} hlášení', {
        'value0': '<raw {value1}>',
      });
      expect(inserted, contains('<raw {value1}>'));
      expect(inserted, isNot(contains('{value0}')));
      for (final days in [1, 2, 5, 12, 22]) {
        expect(
          localizedDurationLabel(context, Duration(days: days)),
          '$days ${durationDayUnit(locale.languageCode, days)}',
        );
      }
      expect(
        localizedDurationLabel(context, const Duration(hours: 25)),
        startsWith('1 ${durationDayUnit(locale.languageCode, 1)} 1 '),
      );
      const archive = ArchiveCaptureInfo(mode: 'atomic-write');
      if (locale.languageCode != 'cs') {
        expect(archive.label(locale.languageCode), isNot(archive.label('cs')));
        expect(
          archive.dateLabel(locale.languageCode),
          isNot(archive.dateLabel('cs')),
        );
      }
    });
  }

  test('Slavic few, many and Ukrainian one forms use the count', () {
    for (final count in [2, 3, 4]) {
      expect(
        notificationCountText(
          'cs',
          count,
          'comment',
          many: 'uživatelů komentovalo tvůj Shout',
        ),
        '$count uživatelé komentovali tvůj Shout',
      );
      expect(
        notificationCountText('sk', count, 'reply', many: 'many'),
        '$count používatelia odpovedali na tvoj komentár',
      );
    }
    for (final count in [5, 12, 22]) {
      expect(
        notificationCountText(
          'cs',
          count,
          'comment',
          many: 'uživatelů komentovalo tvůj Shout',
        ),
        '$count uživatelů komentovalo tvůj Shout',
      );
    }
    expect(
      notificationCountText(
        'pl',
        22,
        'privateReply',
        many: 'użytkowników wysłało Ci prywatne odpowiedzi',
      ),
      '22 użytkowników wysłało Ci prywatne odpowiedzi',
    );
    expect(
      notificationCountText('pl', 12, 'privateReply', many: 'many'),
      '12 many',
    );
    expect(
      notificationCountText('uk', 21, 'reaction', many: 'many'),
      '21 користувач вподобав ваш Shout',
    );
    expect(
      notificationCountText(
        'uk',
        22,
        'commentReaction',
        dislike: true,
        many: 'many',
      ),
      '22 користувачі поставили дизлайк вашому коментарю',
    );
    expect(
      notificationCountText(
        'en',
        22,
        'comment',
        many: 'users commented on your Shout',
      ),
      '22 users commented on your Shout',
    );
    expect(durationDayUnit('cs', 1), 'den');
    expect(durationDayUnit('cs', 2), 'dny');
    expect(durationDayUnit('cs', 5), 'dní');
    expect(durationDayUnit('sk', 1), 'deň');
    expect(durationDayUnit('sk', 2), 'dni');
    expect(durationDayUnit('pl', 1), 'dzień');
  });
}
