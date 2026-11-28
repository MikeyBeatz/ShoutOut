import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/avatar_style.dart';
import 'package:shoutout/business_logo_byte_cache.dart';
import 'package:shoutout/business_logo_image.dart';
import 'package:shoutout/public_profile.dart';
import 'package:shoutout/main.dart' show ProfileHeader;

final png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
);

Future<void> pumpUntil(WidgetTester tester, bool Function() ready) async {
  for (var n = 0; n < 100; n++) {
    await tester.pump();
    if (ready()) return;
    // A web image completion can be queued in the test's fake async zone.
    // Awaiting precacheImage inside runAsync deadlocks that queue; let the
    // browser complete its work and explicitly pump the next test frame.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 10)),
    );
  }
  fail('Logo did not reach the expected frame within 100 pumps');
}

Future<void> logoFrame(WidgetTester tester) => pumpUntil(
  tester,
  () => find
      .byType(RawImage)
      .evaluate()
      .any((element) => (element.widget as RawImage).image != null),
);

void main() {
  for (final brightness in Brightness.values) {
    testWidgets('cold, warm, error and retry replace the avatar in $brightness', (
      tester,
    ) async {
      const path = 'businessLogos/owner/logo-1.png';
      final cache = BusinessLogoByteCache()
        ..retainViewer('app/project', 'viewer');
      var pending = Completer<Uint8List?>(), calls = 0;
      final theme = ThemeData(brightness: brightness);
      Widget view() => MaterialApp(
        theme: theme,
        home: Scaffold(
          body: Center(
            child: BusinessLogoImage(
              requestKey: 1,
              radius: 34,
              initialBytes: cache.peek(path, 1),
              load: () => cache.load(
                path: path,
                version: 1,
                download: () {
                  calls++;
                  return pending.future;
                },
              ),
              invalidate: () => cache.forget(path, 1),
            ),
          ),
        ),
      );
      await tester.pumpWidget(view());
      expect(find.byType(AvatarImage), findsNothing);
      expect(find.byType(Image), findsNothing);
      expect(
        tester.getSize(find.byType(IdentityAvatarPlaceholder)),
        const Size(68, 68),
      );
      final surface = tester.widget<ColoredBox>(
        find.descendant(
          of: find.byType(IdentityAvatarPlaceholder),
          matching: find.byType(ColoredBox),
        ),
      );
      expect(surface.color, theme.colorScheme.surfaceContainerHighest);
      pending.completeError(StateError('offline'));
      await tester.pumpAndSettle();
      expect(find.byType(IconButton), findsOneWidget);
      expect(find.byType(AvatarImage), findsNothing);
      expect(cache.peek(path, 1), isNull);
      pending = Completer<Uint8List?>();
      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pump();
      expect(find.byType(IconButton), findsNothing);
      expect(calls, 2);
      pending.complete(png);
      await tester.pump();
      await logoFrame(tester);
      expect(find.byType(RawImage), findsOneWidget);
      expect(find.byType(IdentityAvatarPlaceholder), findsNothing);
      expect(cache.peek(path, 1), same(png));
      // Closing/reopening a view reuses successful bytes, without another read.
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(view());
      expect(find.byType(IdentityAvatarPlaceholder), findsNothing);
      await tester.pumpAndSettle();
      expect(calls, 2);
      expect(find.byType(AvatarImage), findsNothing);
    });
  }

  testWidgets(
    'replacement fences old bytes and late completion, removal restores the explicit avatar',
    (tester) async {
      final a = Completer<Uint8List?>(), b = Completer<Uint8List?>();
      Widget view(Object id, Future<Uint8List?> Function() load) => MaterialApp(
        home: Scaffold(
          body: BusinessLogoImage(
            requestKey: id,
            radius: 24,
            load: load,
            invalidate: () {},
          ),
        ),
      );
      await tester.pumpWidget(view('a', () => a.future));
      await tester.pumpWidget(view('b', () => b.future));
      a.complete(png);
      await tester.pumpAndSettle();
      expect(find.byType(Image), findsNothing);
      b.complete(png);
      await tester.pump();
      await logoFrame(tester);
      expect(find.byType(RawImage), findsOneWidget);
      final next = Completer<Uint8List?>();
      await tester.pumpWidget(view('c', () => next.future));
      expect(find.byType(RawImage), findsNothing);
      expect(find.byType(IdentityAvatarPlaceholder), findsOneWidget);
      await tester.pumpWidget(
        const MaterialApp(
          home: PublicIdentityAvatar(
            identity: PublicIdentity(
              nickname: 'Owner',
              avatarStyle: AvatarStyle.fallback,
            ),
            radius: 24,
          ),
        ),
      );
      expect(find.byType(AvatarImage), findsOneWidget);
      next.complete(png);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('invalid image bytes show a neutral retry, never an old avatar', (
    tester,
  ) async {
    var attempts = 0, invalidated = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: BusinessLogoImage(
          requestKey: 1,
          radius: 24,
          invalidate: () => invalidated++,
          load: () async =>
              ++attempts == 1 ? Uint8List.fromList([1, 2, 3]) : png,
        ),
      ),
    );
    await tester.pump();
    await pumpUntil(
      tester,
      () => find.byIcon(Icons.refresh).evaluate().isNotEmpty,
    );
    expect(find.byIcon(Icons.refresh), findsOneWidget);
    expect(find.byType(AvatarImage), findsNothing);
    await tester.tap(find.byIcon(Icons.refresh));
    await tester.pump();
    await logoFrame(tester);
    expect(invalidated, 1);
    expect(attempts, 2);
    expect(find.byType(RawImage), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'initial public profile is neutral until its avatar mode is known',
    (tester) async {
      final profiles = StreamController<Map<String, dynamic>?>.broadcast();
      Widget view(String uid) => MaterialApp(
        home: PublicIdentityBuilder(
          userId: uid,
          profileData: profiles.stream,
          fallbackNickname: 'Old',
          fallbackAvatarStyle: AvatarStyle.fallback,
          builder: (_, identity) =>
              PublicIdentityAvatar(identity: identity, radius: 24),
        ),
      );
      await tester.pumpWidget(view('owner'));
      expect(find.byType(AvatarImage), findsNothing);
      expect(find.byType(IdentityAvatarPlaceholder), findsOneWidget);
      profiles.add({'nickname': 'Current', 'avatarId': 'otter'});
      await tester.pumpAndSettle();
      expect(find.byType(AvatarImage), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await profiles.close();
    },
  );
  testWidgets(
    'profile header never paints the old avatar before profile metadata',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ProfileHeader(
              nickname: 'Loading',
              avatarId: 'otter',
              avatarStyle: null,
              createdAt: null,
            ),
          ),
        ),
      );
      expect(find.byType(AvatarImage), findsNothing);
      expect(find.byType(IdentityAvatarPlaceholder), findsOneWidget);
    },
  );
}
