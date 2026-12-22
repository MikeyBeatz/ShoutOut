import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/staff_navigation.dart';

const _home = ValueKey('guarded-home');

Widget _app({bool deepLink = false, bool standalone = false}) {
  Widget staff(BuildContext context) => StaffNavigation(
    role: AccountRole.administrator,
    archiveEnabled: true,
    pageBuilder: (section, open) => Text(section.name),
  );

  Widget home(BuildContext context) => Scaffold(
    key: _home,
    body: FilledButton(
      onPressed: () => Navigator.pushNamed(context, '/admin'),
      child: const Text('Enter'),
    ),
  );

  return MaterialApp(
    initialRoute: deepLink || standalone ? '/admin' : '/',
    routes: {'/': home, '/admin': staff},
    onGenerateInitialRoutes: standalone
        ? (name) => [
            MaterialPageRoute<void>(
              settings: RouteSettings(name: name),
              builder: staff,
            ),
          ]
        : null,
  );
}

Future<void> _exit(WidgetTester tester, {required bool wide}) async {
  if (!wide) {
    await tester.tap(find.byType(EndDrawerButton));
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsOneWidget);
  }
  final exit = find.byIcon(Icons.campaign_outlined);
  await tester.ensureVisible(exit);
  await tester.pumpAndSettle();
  await tester.tap(exit);
  await tester.pumpAndSettle();
  expect(find.byType(StaffNavigation, skipOffstage: false), findsNothing);
  expect(find.byKey(_home, skipOffstage: false), findsOneWidget);
  expect(Navigator.canPop(tester.element(find.byKey(_home))), isFalse);
}

void main() {
  for (final wide in [false, true]) {
    testWidgets(
      'repeated staff exits keep one original home via ${wide ? "toolbar" : "drawer"}',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = Size(wide ? 1280 : 360, 640);
        addTearDown(tester.view.reset);
        await tester.pumpWidget(_app());
        await tester.pumpAndSettle();
        final home = tester.element(find.byKey(_home));
        for (var cycle = 0; cycle < 3; cycle++) {
          await tester.tap(find.text('Enter'));
          await tester.pumpAndSettle();
          if (cycle == 1) {
            // The role error screen retries by replacing only /admin.
            Navigator.pushReplacementNamed(
              tester.element(find.byType(StaffNavigation)),
              '/admin',
            );
            await tester.pumpAndSettle();
          }
          await _exit(tester, wide: wide);
          expect(tester.element(find.byKey(_home)), same(home));
        }
      },
    );
  }

  testWidgets('a deep link returns to the generated root route', (
    tester,
  ) async {
    await tester.pumpWidget(_app(deepLink: true));
    await tester.pumpAndSettle();
    final home = tester.element(find.byKey(_home, skipOffstage: false));
    await _exit(tester, wide: false);
    expect(tester.element(find.byKey(_home)), same(home));
  });

  testWidgets('a standalone admin route creates one home on exit', (
    tester,
  ) async {
    await tester.pumpWidget(_app(standalone: true));
    await tester.pumpAndSettle();
    expect(find.byKey(_home, skipOffstage: false), findsNothing);
    await _exit(tester, wide: false);
  });
}
