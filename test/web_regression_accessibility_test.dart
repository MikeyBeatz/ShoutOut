import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/business_identity_admin.dart';
import 'package:shoutout/business_premium_admin.dart';
import 'package:shoutout/business_premium_client.dart';
import 'package:shoutout/business_review_gateway.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/business_text.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/staff_navigation.dart';

import 'mobile_accessibility_test.dart' as shipped;

const labels = {
  'officialName': 'Oficiální název firmy',
  'countryCode': 'Země',
  'registrationNumber': 'Registrační číslo / IČO',
  'note': 'Důvod rozhodnutí',
};
Map<String, dynamic> initial() => {
  'officialName': 'Synthetic Company',
  'countryCode': 'CZ',
  'registrationNumber': '00123456',
  'note': '',
  'expectedRevision': 2,
  'expectedOrigin': [1000, 123, 900, 456, 800, 0],
};
Finder field(String key) => find.byKey(ValueKey(key));
bool focused(WidgetTester tester, String key) => tester
    .widget<EditableText>(
      find.descendant(of: field(key), matching: find.byType(EditableText)),
    )
    .focusNode
    .hasFocus;
Widget dialogHost(WidgetBuilder dialog) => Builder(
  builder: (context) => Scaffold(
    body: Center(
      child: FilledButton(
        key: const ValueKey('open-dialog'),
        onPressed: () => showDialog<void>(context: context, builder: dialog),
        child: const Text('Local test'),
      ),
    ),
  ),
);

double contrast(Color foreground, Color background) {
  final a = Color.alphaBlend(foreground, background).computeLuminance();
  final b = background.computeLuminance();
  return a > b ? (a + .05) / (b + .05) : (b + .05) / (a + .05);
}

// The screenshot guideline partitions antialiased pixels by their average
// lightness. On Linux a short 14px label can select two background/edge colours
// instead of the actual foreground. Check the rendered text styles against
// their actual Material surfaces, including alpha and elevation tint, instead.
void expectTextContrast(WidgetTester tester, String scene) {
  var checked = 0;
  for (final finder in [find.byType(RichText), find.byType(EditableText)]) {
    for (final element in finder.hitTestable().evaluate()) {
      var disabled = false;
      Material? surface;
      element.visitAncestorElements((ancestor) {
        final widget = ancestor.widget;
        if (widget is ButtonStyleButton && widget.onPressed == null ||
            widget is TextField && widget.enabled == false) {
          disabled = true;
        }
        if (surface == null &&
            widget is Material &&
            widget.type != MaterialType.transparency &&
            widget.color != null &&
            widget.color!.a == 1) {
          surface = widget;
        }
        return true;
      });
      if (disabled) continue;
      final widget = element.widget;
      final style = widget is EditableText
          ? widget.style
          : ((widget as RichText).text as TextSpan).style!;
      expect(style.color, isNotNull, reason: scene);
      expect(surface, isNotNull, reason: scene);
      final background = ElevationOverlay.applySurfaceTint(
        surface!.color!,
        surface!.surfaceTintColor,
        surface!.elevation,
      );
      expect(
        contrast(style.color!, background),
        greaterThanOrEqualTo(4.5),
        reason:
            '$scene: ${widget is RichText ? widget.text.toPlainText() : 'input'}',
      );
      checked++;
    }
  }
  expect(checked, greaterThan(0), reason: scene);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    await (FontLoader('Roboto')..addFont(
          File(
            'test/fixtures/fonts/Roboto-Regular.ttf',
          ).readAsBytes().then(ByteData.sublistView),
        ))
        .load();
    await (FontLoader(
      'Urbanist',
    )..addFont(rootBundle.load('assets/fonts/Urbanist-Medium.ttf'))).load();
    await (FontLoader(
      'MaterialIcons',
    )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load();
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Widget workspace(
    Locale locale,
    Brightness brightness,
    double scale, {
    AccountRole role = AccountRole.administrator,
    bool archive = true,
  }) => shipped.app(
    (_) => Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 840),
        child: StaffNavigation(
          role: role,
          archiveEnabled: archive,
          technicalLogsEnabled: true,
          pageBuilder: (section, open) =>
              Center(child: Text('page-${section.name}')),
        ),
      ),
    ),
    locale,
    brightness,
    scale,
  );

  testWidgets(
    'phone staff menu has separate scrollable rows in every language and theme',
    (tester) async {
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      for (final locale in AppLocalizations.supportedLocales) {
        for (final brightness in Brightness.values) {
          await tester.pumpWidget(workspace(locale, brightness, 1.8));
          await tester.pumpAndSettle();
          final context = tester.element(find.byType(StaffNavigation));
          expect(find.byType(NavigationBar), findsNothing);
          expect(find.text(tr(context, 'Přehled')), findsOneWidget);
          await tester.tap(find.byType(EndDrawerButton));
          await tester.pumpAndSettle();
          expect(find.text(tr(context, 'Administrátor')), findsOneWidget);
          double previousBottom = double.negativeInfinity;
          for (final section in StaffSection.values) {
            final tile = find.widgetWithText(
              ListTile,
              tr(context, section.label),
            );
            final rect = tester.getRect(tile);
            expect(rect.height, greaterThanOrEqualTo(48));
            expect(rect.top, greaterThanOrEqualTo(previousBottom));
            expect(
              tester.widget<ListTile>(tile).selected,
              section == StaffSection.overview,
            );
            previousBottom = rect.bottom;
          }
          final archive = find.widgetWithText(
            ListTile,
            tr(context, 'Neveřejný archiv'),
          );
          await tester.ensureVisible(archive);
          await tester.pumpAndSettle();
          await tester.tap(archive);
          await tester.pumpAndSettle();
          expect(find.byType(Drawer), findsNothing);
          expect(find.text('page-archive'), findsOneWidget);
          expect(find.text(tr(context, 'Neveřejný archiv')), findsOneWidget);
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox.shrink());
        }
      }
    },
  );

  testWidgets(
    'closing the menu preserves the route and the back arrow exits staff',
    (tester) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        shipped.app(
          (context) => Scaffold(
            body: FilledButton(
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute<void>(
                  builder: (_) => StaffNavigation(
                    role: AccountRole.seniorModerator,
                    archiveEnabled: true,
                    pageBuilder: (section, open) =>
                        Center(child: Text('page-${section.name}')),
                  ),
                ),
              ),
              child: const Text('Enter'),
            ),
          ),
          const Locale('fr'),
          Brightness.light,
          1,
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Enter'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(EndDrawerButton));
      await tester.pumpAndSettle();
      expect(find.byIcon(StaffSection.business.icon), findsNothing);
      await tester.tap(find.byIcon(StaffSection.reports.icon));
      await tester.pumpAndSettle();
      expect(find.text('page-reports'), findsOneWidget);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Enter'), findsOneWidget);
    },
  );

  testWidgets(
    'French staff header, navigation and permissions survive resizing and role changes',
    (tester) async {
      tester.view.physicalSize = const Size(1100, 620);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const fr = Locale('fr');
      await tester.pumpWidget(workspace(fr, Brightness.dark, 1));
      await tester.pumpAndSettle();
      expect(find.text('ShoutOut – Vue d’ensemble'), findsOneWidget);
      expect(find.text('Administrateur'), findsOneWidget);
      final business = find.text('Vérification Business');
      await tester.ensureVisible(business);
      await tester.pumpAndSettle();
      await tester.tap(business);
      await tester.pumpAndSettle();
      expect(find.text('ShoutOut – Vérification Business'), findsOneWidget);
      tester.view.physicalSize = const Size(375, 640);
      await tester.pumpAndSettle();
      expect(find.text('page-business'), findsOneWidget);
      await tester.tap(find.byType(EndDrawerButton));
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<ListTile>(
              find.widgetWithText(ListTile, 'Vérification Business'),
            )
            .selected,
        isTrue,
      );
      await tester.pumpWidget(
        workspace(fr, Brightness.dark, 1, archive: false),
      );
      await tester.pumpAndSettle();
      expect(find.byIcon(StaffSection.archive.icon), findsNothing);
      expect(find.byIcon(StaffSection.business.icon), findsOneWidget);
      await tester.pumpWidget(
        workspace(fr, Brightness.dark, 1, role: AccountRole.moderator),
      );
      await tester.pumpAndSettle();
      expect(find.byIcon(StaffSection.business.icon), findsNothing);
      expect(find.byIcon(StaffSection.archive.icon), findsNothing);
      expect(find.text('Modérateur'), findsOneWidget);
      await tester.tap(find.byType(CloseButton));
      await tester.pumpAndSettle();
      expect(find.text('page-overview'), findsOneWidget);
      expect(find.text('page-business', skipOffstage: false), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  for (final brightness in Brightness.values) {
    testWidgets(
      'French Business confirmation shows a high contrast keyboard outline on Shift+Tab ($brightness)',
      (tester) async {
        tester.view.physicalSize = const Size(840, 740);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(
          shipped.app(
            (_) => dialogHost(
              (_) => BusinessIdentityCorrectionDialog(
                initial: initial(),
                isCurrent: () => true,
                hasPending: () => false,
                submit: (_) async => fail('navigation must not submit'),
              ),
            ),
            const Locale('fr'),
            brightness,
            1,
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey('open-dialog')));
        await tester.pumpAndSettle();
        final dialog = find.byType(BusinessIdentityCorrectionDialog);
        BorderSide outline(Type button) {
          final control = find.descendant(
            of: dialog,
            matching: find.byType(button),
          );
          final material = find
              .descendant(of: control, matching: find.byType(Material))
              .first;
          return (tester.widget<Material>(material).shape! as OutlinedBorder)
              .side;
        }

        Future<void> reverse() async {
          await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
          await tester.pumpAndSettle();
        }

        expect(outline(FilledButton).width, lessThan(3));
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        expect(focused(tester, 'officialName'), isTrue);
        await reverse();
        final side = outline(FilledButton);
        expect(side.width, 3);
        final background = tester
            .widget<Material>(
              find
                  .descendant(of: dialog, matching: find.byType(Material))
                  .first,
            )
            .color!;
        expect(contrast(side.color, background), greaterThanOrEqualTo(3));
        await reverse();
        expect(outline(FilledButton).width, lessThan(3));
        expect(outline(TextButton).width, 3);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'actual admin themes keep field labels readable and controls accessible across locales, scaling and keyboard',
    (tester) async {
      expect(contrast(Colors.black, Colors.white), 21);
      expect(contrast(Colors.white, Colors.white), 1);
      final semantics = tester.ensureSemantics();
      addTearDown(tester.view.reset);
      tester.view.devicePixelRatio = 1;
      final rows = <Map<String, Object?>>[];
      var sends = 0;
      try {
        for (final locale in AppLocalizations.supportedLocales) {
          for (final brightness in Brightness.values) {
            for (final width in [320.0, 840.0]) {
              for (final scale in [1.0, 2.0]) {
                for (final keyboard in [0.0, 300.0]) {
                  tester.view.physicalSize = Size(width, 740);
                  tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
                  final id =
                      '${locale.languageCode}/${brightness.name}/$width/$scale/$keyboard';
                  final boundary = GlobalKey();
                  await tester.pumpWidget(
                    RepaintBoundary(
                      key: boundary,
                      child: shipped.app(
                        (_) => dialogHost(
                          (_) => BusinessIdentityCorrectionDialog(
                            initial: initial(),
                            isCurrent: () => true,
                            hasPending: () => false,
                            submit: (_) async => sends++,
                          ),
                        ),
                        locale,
                        brightness,
                        scale,
                      ),
                    ),
                  );
                  await tester.pumpAndSettle();
                  await tester.tap(find.byKey(const ValueKey('open-dialog')));
                  await tester.pumpAndSettle();
                  for (final entry in labels.entries) {
                    final label = businessTr(
                      tester.element(field(entry.key)),
                      entry.value,
                    );
                    final labelFinder = find.text(label);
                    expect(labelFinder, findsOneWidget, reason: id);
                    await tester.ensureVisible(labelFinder);
                    await tester.pumpAndSettle();
                    final render = tester.renderObject<RenderParagraph>(
                      find.descendant(
                        of: labelFinder,
                        matching: find.byType(RichText),
                      ),
                    );
                    expect(
                      render.didExceedMaxLines,
                      isFalse,
                      reason: '$id/$label',
                    );
                    final data = tester
                        .getSemantics(field(entry.key))
                        .getSemanticsData();
                    expect(data.label, contains(label), reason: '$id/$label');
                    expect(data.flagsCollection.isTextField, isTrue);
                    expect(data.flagsCollection.isEnabled, ui.Tristate.isTrue);
                  }
                  expectTextContrast(tester, id);
                  for (final guideline in [
                    androidTapTargetGuideline,
                    labeledTapTargetGuideline,
                  ]) {
                    final result = await guideline.evaluate(tester);
                    expect(
                      result.passed,
                      isTrue,
                      reason: '$id: ${result.reason}',
                    );
                  }
                  expect(tester.takeException(), isNull, reason: id);
                  rows.add({'scene': 'identity', 'case': id, 'passed': true});
                  if (Platform.environment['WEB_REGRESSION_IMAGES'] == '1' &&
                      locale.languageCode == 'fr' &&
                      width == 320 &&
                      scale == 2 &&
                      keyboard == 300) {
                    await tester.runAsync(() async {
                      final render =
                          boundary.currentContext!.findRenderObject()
                              as RenderRepaintBoundary;
                      final image = await render.toImage();
                      final bytes = await image.toByteData(
                        format: ui.ImageByteFormat.png,
                      );
                      image.dispose();
                      await Directory(
                        'build/web-regression',
                      ).create(recursive: true);
                      await File(
                        'build/web-regression/identity-${brightness.name}.png',
                      ).writeAsBytes(bytes!.buffer.asUint8List());
                    });
                  }
                  await tester.pumpWidget(const SizedBox());
                  await tester.pump();
                }
              }
              for (final active in [false, true]) {
                tester.view.physicalSize = Size(width, 740);
                tester.view.viewInsets = FakeViewPadding.zero;
                await tester.pumpWidget(
                  shipped.app(
                    (_) => Scaffold(
                      body: SingleChildScrollView(
                        child: BusinessPremiumAdminPanel(
                          businessId: 'fixture',
                          locationId: 'branch',
                          states: Stream.value(BusinessPremiumState(active, 2)),
                          currentUserId: () => 'admin',
                          client: BusinessReviewGateway(
                            currentUserId: () => 'admin',
                            send: (_) async => sends++,
                          ),
                        ),
                      ),
                    ),
                    locale,
                    brightness,
                    2,
                  ),
                );
                await tester.pumpAndSettle();
                final id =
                    '${locale.languageCode}/${brightness.name}/$width/$active';
                expectTextContrast(tester, id);
                for (final guideline in [
                  androidTapTargetGuideline,
                  labeledTapTargetGuideline,
                ]) {
                  final result = await guideline.evaluate(tester);
                  expect(
                    result.passed,
                    isTrue,
                    reason: '$id: ${result.reason}',
                  );
                }
                expect(tester.takeException(), isNull, reason: id);
                rows.add({
                  'scene': 'branch-premium',
                  'case': id,
                  'passed': true,
                });
                await tester.pumpWidget(const SizedBox());
                await tester.pump();
              }
            }
          }
        }
      } finally {
        semantics.dispose();
      }
      expect(sends, 0);
      await tester.runAsync(() async {
        await Directory('build/web-regression').create(recursive: true);
        await File('build/web-regression/accessibility.json').writeAsString(
          const JsonEncoder.withIndent(
            '  ',
          ).convert({'cases': rows.length, 'rows': rows, 'cloudSends': sends}),
        );
      });
    },
  );

  testWidgets(
    'dialog keyboard order, validation, busy dismissal and pending retry preserve the original values',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        tester.view.physicalSize = const Size(840, 740);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var pending = false;
        final first = Completer<void>(), sent = <Map<String, dynamic>>[];
        await tester.pumpWidget(
          shipped.app(
            (_) => dialogHost(
              (_) => BusinessIdentityCorrectionDialog(
                initial: initial(),
                isCurrent: () => true,
                hasPending: () => pending,
                submit: (value) {
                  sent.add(Map.of(value));
                  pending = true;
                  return sent.length == 1 ? first.future : Future.value();
                },
              ),
            ),
            const Locale('fr'),
            Brightness.dark,
            1,
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey('open-dialog')));
        await tester.pumpAndSettle();
        for (final key in labels.keys) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          expect(focused(tester, key), isTrue, reason: key);
        }
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
        await tester.pump();
        expect(focused(tester, 'registrationNumber'), isTrue);
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.sendKeyEvent(LogicalKeyboardKey.tab); // Back.
        await tester.sendKeyEvent(LogicalKeyboardKey.tab); // Save.
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pump();
        expect(sent, isEmpty);
        final context = tester.element(field('note'));
        expect(find.text(tr(context, 'Toto pole je povinné.')), findsOneWidget);
        await tester.enterText(field('note'), '  Documented correction  ');
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pump();
        expect(sent, hasLength(1));
        await tester.sendKeyEvent(LogicalKeyboardKey.escape);
        await tester.pump();
        expect(find.byType(BusinessIdentityCorrectionDialog), findsOneWidget);
        expect(
          tester
              .widgetList<TextFormField>(find.byType(TextFormField))
              .every((f) => f.enabled == false),
          isTrue,
        );
        for (final entry in labels.entries) {
          final data = tester.getSemantics(field(entry.key)).getSemanticsData();
          expect(data.label, contains(businessTr(context, entry.value)));
          expect(data.flagsCollection.isEnabled, ui.Tristate.isFalse);
        }
        first.completeError(TimeoutException('owned local transport'));
        await tester.pumpAndSettle();
        final error = find.text(
          tr(
            context,
            'Výsledek zatím není potvrzený. Zopakuj původní požadavek.',
          ),
        );
        expect(error, findsOneWidget);
        expect(
          tester
              .getSemantics(error)
              .getSemanticsData()
              .flagsCollection
              .isLiveRegion,
          isTrue,
        );
        final retry = find.widgetWithText(
          FilledButton,
          tr(context, 'Zopakovat původní požadavek'),
        );
        await tester.ensureVisible(retry);
        // Busy buttons leave focus traversal; reach the enabled retry again.
        for (
          var n = 0;
          n < 8 &&
              tester
                      .getSemantics(retry)
                      .getSemanticsData()
                      .flagsCollection
                      .isFocused !=
                  ui.Tristate.isTrue;
          n++
        ) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
        }
        expect(
          tester
              .getSemantics(retry)
              .getSemanticsData()
              .flagsCollection
              .isFocused,
          ui.Tristate.isTrue,
        );
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();
        expect(sent, hasLength(2));
        expect(sent[1], sent[0]);
        expect(sent[0], {...initial(), 'note': 'Documented correction'});
        expect(find.byType(BusinessIdentityCorrectionDialog), findsNothing);
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets('Escape closes an idle dialog without submitting', (
    tester,
  ) async {
    var sends = 0;
    await tester.pumpWidget(
      shipped.app(
        (_) => dialogHost(
          (_) => BusinessIdentityCorrectionDialog(
            initial: initial(),
            isCurrent: () => true,
            hasPending: () => false,
            submit: (_) async => sends++,
          ),
        ),
        const Locale('cs'),
        Brightness.light,
        1,
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('open-dialog')));
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(find.byType(BusinessIdentityCorrectionDialog), findsNothing);
    expect(sends, 0);
  });

  testWidgets(
    'premium admin keyboard action cannot duplicate an in-flight request and reuses an uncertain one',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        final sent = <BusinessReviewRequest>[], first = Completer<void>();
        final client = BusinessReviewGateway(
          currentUserId: () => 'admin',
          targetField: 'businessId',
          validateDecision: (_) => true,
          newKey: () => 'owned-key',
          send: (request) {
            sent.add(request);
            return sent.length == 1 ? first.future : Future.value();
          },
        );
        await tester.pumpWidget(
          shipped.app(
            (_) => Scaffold(
              body: BusinessPremiumAdminPanel(
                businessId: 'fixture',
                locationId: 'branch',
                states: Stream.value(const BusinessPremiumState(false, 2)),
                currentUserId: () => 'admin',
                client: client,
              ),
            ),
            const Locale('fr'),
            Brightness.light,
            1,
          ),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pump();
        expect(sent, hasLength(1));
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pump();
        expect(sent, hasLength(1));
        first.completeError(TimeoutException('owned local transport'));
        await tester.pumpAndSettle();
        final action = find.byType(FilledButton);
        for (
          var n = 0;
          n < 8 &&
              tester
                      .getSemantics(action)
                      .getSemanticsData()
                      .flagsCollection
                      .isFocused !=
                  ui.Tristate.isTrue;
          n++
        ) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
        }
        expect(
          tester
              .getSemantics(action)
              .getSemanticsData()
              .flagsCollection
              .isFocused,
          ui.Tristate.isTrue,
        );
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();
        expect(sent, hasLength(2));
        expect(identical(sent[0], sent[1]), isTrue);
        expect(sent[0].payload, {
          'businessLocationId': 'branch',
          'active': true,
          'expectedRevision': 2,
        });
      } finally {
        semantics.dispose();
      }
    },
  );
}
