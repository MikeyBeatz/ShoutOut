import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';
import 'package:shoutout/main.dart' show NotificationEventCard;

void main() {
  const cases = [
    ('reaction', 'like', Icons.thumb_up_outlined),
    ('reaction', 'dislike', Icons.thumb_down_outlined),
    ('comment', null, Icons.chat_bubble_outline),
    ('commentReaction', 'like', Icons.thumb_up_outlined),
    ('commentReaction', 'dislike', Icons.thumb_down_outlined),
    ('reply', null, Icons.reply),
    ('privateReply', null, Icons.lock_outline),
  ];

  for (final locale in AppLocalizations.supportedLocales) {
    testWidgets('inbox keeps old titles private in ${locale.languageCode}', (
      tester,
    ) async {
      const legacy = 'Old private title';
      var taps = 0;
      for (final count in [1, 3]) {
        for (final (kind, reaction, icon) in cases) {
          Future<String> render({required bool old}) async {
            await tester.pumpWidget(
              MaterialApp(
                locale: locale,
                supportedLocales: AppLocalizations.supportedLocales,
                localizationsDelegates: appLocalizationDelegates,
                home: Scaffold(
                  body: SizedBox(
                    width: 320,
                    child: NotificationEventCard(
                      actor: 'Alice',
                      data: {
                        'kind': kind,
                        'reactionType': reaction,
                        'eventCount': count,
                        'targetShoutId': 'example',
                        if (old) 'targetTitle': legacy,
                        if (old) 'readAt': 1,
                      },
                      onTap: () => taps++,
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(find.byIcon(icon), findsOneWidget);
            expect(
              find.byIcon(Icons.circle),
              old ? findsNothing : findsOneWidget,
            );
            final tile = tester.widget<ListTile>(find.byType(ListTile));
            return (tile.title! as Text).data!;
          }

          final message = await render(old: false);
          expect(message, contains(count == 1 ? 'Alice' : '3'));
          expect(await render(old: true), message, reason: kind);
          expect(find.textContaining(legacy), findsNothing);
          await tester.tap(find.byType(ListTile));
        }
      }
      expect(taps, cases.length * 2);
    });
  }
}
