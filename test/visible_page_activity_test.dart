import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/visible_page_activity.dart';

void main() {
  testWidgets('web focus changes do not restart visible page work', (
    tester,
  ) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final visible = ValueNotifier(true);
    final activity = VisiblePageActivity(isWeb: true, visibility: visible);
    final changes = <bool>[];
    activity.addListener(() => changes.add(activity.value));
    expect(activity.value, isTrue);
    for (var i = 0; i < 10; i++) {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      expect(activity.value, isTrue);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    }
    expect(changes, isEmpty);

    visible.value = false;
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    expect(changes, [false]);
    visible.value = true; // DOM alone cannot override a paused/hidden engine.
    expect(activity.value, isFalse);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    expect(changes, [false, true]);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    expect(changes, [false, true]);
    activity.dispose();
    visible.value = false;
    expect(changes, [false, true]);
    visible.dispose();
  });

  testWidgets('native inactive and paused states stay suspended', (
    tester,
  ) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final visible = ValueNotifier(true);
    final activity = VisiblePageActivity(isWeb: false, visibility: visible);
    expect(activity.value, isTrue);
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.detached,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
      expect(activity.value, isFalse, reason: state.name);
    }
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    expect(activity.value, isTrue);
    activity.dispose();
    visible.dispose();
  });
}
