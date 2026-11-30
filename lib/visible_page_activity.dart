import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import 'read_state_platform.dart';

/// Loading a visible web page does not require keyboard focus. Reading does:
/// ReadTrackedContent keeps its separate focus and one-second exposure checks.
/// Notify only on actual visibility transitions, never on a web focus change.
class VisiblePageActivity extends ValueNotifier<bool>
    with WidgetsBindingObserver {
  VisiblePageActivity({this.isWeb = kIsWeb, ValueListenable<bool>? visibility})
    : _visibility = visibility ?? browserPageVisibility,
      super(false) {
    _update();
    _visibility.addListener(_update);
    WidgetsBinding.instance.addObserver(this);
  }

  final bool isWeb;
  final ValueListenable<bool> _visibility;

  void _update() {
    final state = WidgetsBinding.instance.lifecycleState;
    value =
        _visibility.value &&
        (state == null ||
            state == AppLifecycleState.resumed ||
            isWeb && state == AppLifecycleState.inactive);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) => _update();

  @override
  void dispose() {
    _visibility.removeListener(_update);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }
}
