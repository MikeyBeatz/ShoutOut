import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

/// Keeps the same field and autofill hints when switching password visibility.
class PasswordFocusNode extends FocusNode {
  bool _reconnecting = false;
  bool get reconnecting => _reconnecting;

  void toggleVisibility(TextEditingController controller, VoidCallback update) {
    if (!kIsWeb || !hasPrimaryFocus) {
      update();
      return;
    }

    // Flutter Web can move the active input to a new autofill form after
    // updateConfig. A synchronous blur then detaches it during placement.
    // Close the connection before rebuilding and open it with the new config.
    final scope = enclosingScope;
    final selection = controller.selection;
    _reconnecting = true;
    unfocus();
    update();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _reconnecting = false;
      if (scope == null ||
          scope != enclosingScope ||
          !scope.hasPrimaryFocus ||
          !canRequestFocus) {
        return;
      }
      requestFocus();
      // Desktop inputs can select all on refocus. Restore the original caret
      // after the focus listeners have run, unless the user moved elsewhere.
      scheduleMicrotask(() {
        if (hasPrimaryFocus &&
            selection.isValid &&
            selection.end <= controller.text.length) {
          controller.selection = selection;
        }
      });
    });
  }
}
