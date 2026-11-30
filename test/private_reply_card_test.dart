import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/private_reply_card.dart';
import 'package:shoutout/private_reply_delete_button.dart';
import 'package:shoutout/public_profile.dart';

const previewKey = ValueKey('private-reply-preview');

ThemeData replyTheme(Brightness brightness) => ThemeData(
  useMaterial3: true,
  fontFamily: 'Urbanist',
  colorScheme: brightness == Brightness.dark
      ? const ColorScheme.dark(
          primary: Color(0xFF76D5E0),
          primaryContainer: Color(0xFF07515D),
          onPrimaryContainer: Color(0xFFC2F2F5),
          outlineVariant: Color(0xFF35484D),
          surface: Color(0xFF162126),
          onSurface: Color(0xFFE1E9EB),
        )
      : const ColorScheme.light(
          primary: Color(0xFF0A6371),
          primaryContainer: Color(0xFFDDF5F6),
          onPrimaryContainer: Color(0xFF074B57),
          outlineVariant: Color(0xFFE3EEEE),
          surface: Colors.white,
          onSurface: Color(0xFF1F2933),
        ),
);

Widget view({
  Brightness brightness = Brightness.light,
  bool own = false,
  bool recipient = true,
  bool open = true,
  double scale = 1,
  String label = 'Soukromá odpověď',
  VoidCallback? onReply,
  VoidCallback? onReport,
  Future<void> Function()? onDelete,
  Widget Function(Widget)? availability,
}) => MaterialApp(
  theme: replyTheme(brightness),
  builder: (context, child) => MediaQuery(
    data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
    child: child!,
  ),
  home: Scaffold(
    body: SingleChildScrollView(
      child: Center(
        child: SizedBox(
          width: 360,
          child: RepaintBoundary(
            key: previewKey,
            child: PrivateReplyCard(
              label: label,
              isOwn: own,
              isRecipient: recipient,
              interactionsOpen: open,
              author: const Row(
                children: [
                  CircleAvatar(radius: 15, child: Icon(Icons.person_outline)),
                  SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      'Bright_Otter_182',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
              content: const Text('Testovací soukromá odpověď.'),
              replyTooltip: 'Soukromě',
              reportTooltip: 'Nahlásit',
              onReply: onReply ?? () {},
              onReport: onReport ?? () {},
              replyAvailability: availability,
              deleteButton: PrivateReplyDeleteButton(
                key: const ValueKey('delete'),
                tooltip: 'Smazat',
                isCurrent: () => true,
                onDelete: onDelete ?? () async {},
                onError: (error) => fail('Unexpected deletion error: $error'),
              ),
            ),
          ),
        ),
      ),
    ),
  ),
);

Future<void> renderPreview(WidgetTester tester, String name) async {
  final directory = Platform.environment['PRIVATE_REPLY_RENDER_DIR'];
  if (directory == null) return;
  await tester.runAsync(() async {
    final boundary = tester.renderObject<RenderRepaintBoundary>(
      find.byKey(previewKey),
    );
    final image = await boundary.toImage(pixelRatio: 2);
    try {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      await Directory(directory).create(recursive: true);
      await File(
        '$directory/$name.png',
      ).writeAsBytes(bytes!.buffer.asUint8List());
    } finally {
      image.dispose();
    }
  });
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    if (Platform.environment['PRIVATE_REPLY_RENDER_DIR'] == null) return;
    for (final entry in {
      'Urbanist': 'assets/fonts/Urbanist-Medium.ttf',
      'MaterialIcons': 'fonts/MaterialIcons-Regular.otf',
    }.entries) {
      await (FontLoader(
        entry.key,
      )..addFont(rootBundle.load(entry.value))).load();
    }
  });

  for (final brightness in Brightness.values) {
    testWidgets(
      '${brightness.name}: readable card and matching action layout',
      (tester) async {
        var replies = 0, reports = 0;
        await tester.pumpWidget(
          view(
            brightness: brightness,
            onReply: () => replies++,
            onReport: () => reports++,
          ),
        );
        final text = find.text('Testovací soukromá odpověď.');
        final colors = Theme.of(tester.element(text)).colorScheme;
        final foreground = DefaultTextStyle.of(
          tester.element(text),
        ).style.color!;
        final background =
            tester
                    .widget<Container>(
                      find.ancestor(
                        of: text,
                        matching: find
                            .byWidgetPredicate(
                              (w) =>
                                  w is Container &&
                                  w.decoration is BoxDecoration,
                            )
                            .first,
                      ),
                    )
                    .decoration!
                as BoxDecoration;
        expect(background.color, colors.primaryContainer);
        expect(foreground, colors.onPrimaryContainer);
        final a = foreground.computeLuminance(),
            b = background.color!.computeLuminance();
        expect(
          (math.max(a, b) + .05) / (math.min(a, b) + .05),
          greaterThan(4.5),
        );
        final reply = find.byTooltip('Soukromě'),
            report = find.byTooltip('Nahlásit');
        expect(
          tester.getRect(reply).left,
          greaterThan(tester.getRect(text).center.dx),
        );
        expect(tester.getRect(reply).top, tester.getRect(report).top);
        expect(
          tester.getRect(reply).left,
          lessThan(tester.getRect(report).left),
        );
        expect(find.byType(TextButton), findsNothing);
        expect(find.byTooltip('Smazat'), findsNothing);
        await renderPreview(tester, '${brightness.name}-received');
        await tester.tap(reply);
        await tester.tap(report);
        expect([replies, reports], [1, 1]);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('${brightness.name}: own expired reply still allows deletion', (
      tester,
    ) async {
      var deletes = 0;
      await tester.pumpWidget(
        view(
          brightness: brightness,
          own: true,
          recipient: false,
          open: false,
          onDelete: () async => deletes++,
        ),
      );
      expect(find.byTooltip('Soukromě'), findsNothing);
      expect(find.byTooltip('Nahlásit'), findsNothing);
      await renderPreview(tester, '${brightness.name}-own');
      await tester.tap(find.byTooltip('Smazat'));
      await tester.pumpAndSettle();
      expect(deletes, 1);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('theme change updates existing text, badge and button colors', (
    tester,
  ) async {
    await tester.pumpWidget(view());
    final text = find.text('Testovací soukromá odpověď.');
    final light = DefaultTextStyle.of(tester.element(text)).style.color;
    await tester.pumpWidget(view(brightness: Brightness.dark));
    await tester.pumpAndSettle();
    final colors = Theme.of(tester.element(text)).colorScheme;
    expect(DefaultTextStyle.of(tester.element(text)).style.color, isNot(light));
    expect(
      DefaultTextStyle.of(tester.element(text)).style.color,
      colors.onPrimaryContainer,
    );
    final actionStyle = IconButtonTheme.of(
      tester.element(find.byTooltip('Soukromě')),
    ).style!;
    expect(actionStyle.foregroundColor!.resolve({}), colors.onPrimaryContainer);
  });

  testWidgets('expiration disables reply but reporting stays available', (
    tester,
  ) async {
    var replies = 0, reports = 0;
    await tester.pumpWidget(
      view(onReply: () => replies++, onReport: () => reports++),
    );
    await tester.tap(find.byTooltip('Soukromě'));
    await tester.pumpWidget(
      view(open: false, onReply: () => replies++, onReport: () => reports++),
    );
    expect(
      tester
          .widget<IconButton>(
            find.widgetWithIcon(IconButton, Icons.lock_outline),
          )
          .onPressed,
      isNull,
    );
    await tester.tap(find.byTooltip('Soukromě'));
    await tester.tap(find.byTooltip('Nahlásit'));
    expect([replies, reports], [1, 1]);
  });

  testWidgets('author availability wrapper still controls private replies', (
    tester,
  ) async {
    var replies = 0, reports = 0;
    final profiles = StreamController<Map<String, dynamic>?>();
    addTearDown(profiles.close);
    await tester.pumpWidget(
      view(
        onReply: () => replies++,
        onReport: () => reports++,
        availability: (child) => AvailableAccountAction(
          userId: 'author',
          profileData: profiles.stream,
          child: child,
        ),
      ),
    );
    profiles.add({'nickname': 'Author', 'accountStatus': 'active'});
    await tester.pump();
    await tester.tap(find.byTooltip('Soukromě'));
    profiles.add({'accountStatus': 'deleted'});
    await tester.pump();
    expect(find.byTooltip('Soukromě'), findsNothing);
    await tester.tap(find.byTooltip('Nahlásit'));
    expect([replies, reports], [1, 1]);
  });

  testWidgets(
    'only recipients see reporting; own content has no reply action',
    (tester) async {
      await tester.pumpWidget(view(recipient: false));
      expect(find.byTooltip('Nahlásit'), findsNothing);
      await tester.pumpWidget(view(own: true, recipient: true));
      expect(find.byTooltip('Soukromě'), findsNothing);
      expect(find.byTooltip('Nahlásit'), findsOneWidget);
      expect(find.byTooltip('Smazat'), findsOneWidget);
    },
  );

  testWidgets('narrow view and large text retain labeled usable actions', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var reports = 0;
    await tester.pumpWidget(
      view(
        scale: 2,
        label: 'Private reply / Soukromá odpověď',
        onReport: () => reports++,
      ),
    );
    expect(tester.takeException(), isNull);
    await tester.tap(find.byTooltip('Nahlásit'));
    expect(reports, 1);
  });

  testWidgets(
    'theme change preserves pending deletion without a second request',
    (tester) async {
      final done = Completer<void>();
      var deletes = 0;
      Future<void> remove() {
        deletes++;
        return done.future;
      }

      await tester.pumpWidget(
        view(own: true, recipient: false, onDelete: remove),
      );
      await tester.tap(find.byTooltip('Smazat'));
      await tester.pump();
      await tester.pumpWidget(
        view(
          brightness: Brightness.dark,
          own: true,
          recipient: false,
          onDelete: remove,
        ),
      );
      await tester.pump();
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await tester.tap(find.byTooltip('Smazat'));
      expect(deletes, 1);
      done.complete();
      await tester.pumpAndSettle();
      expect(find.byType(CircularProgressIndicator), findsNothing);
    },
  );
}
