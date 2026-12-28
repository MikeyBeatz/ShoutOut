import 'dart:async';

import 'package:flutter/material.dart';

/// One transient message for the whole app, including sheets and dialogs.
/// A new action must keep its own callback, even when its label is unchanged.
class AppFeedbackMessenger extends ScaffoldMessenger {
  const AppFeedbackMessenger({super.key, required super.child, this.onShown});

  final ValueChanged<Future<Object?>>? onShown;

  @override
  ScaffoldMessengerState createState() => _AppFeedbackMessengerState();
}

class _AppFeedbackMessengerState extends ScaffoldMessengerState {
  ScaffoldFeatureController<SnackBar, SnackBarClosedReason>? _active;
  String? _message;

  void _shown(Future<Object?> closed) {
    (widget as AppFeedbackMessenger).onShown?.call(closed);
  }

  @override
  void removeCurrentSnackBar({
    SnackBarClosedReason reason = SnackBarClosedReason.remove,
  }) {
    // An explicit removal can be followed by the same message synchronously.
    _active = null;
    _message = null;
    super.removeCurrentSnackBar(reason: reason);
  }

  @override
  ScaffoldFeatureController<SnackBar, SnackBarClosedReason> showSnackBar(
    SnackBar snackBar, {
    AnimationStyle? snackBarAnimationStyle,
  }) {
    final message = switch (snackBar) {
      SnackBar(action: null, content: Text(:final data)) => data,
      _ => null,
    };
    final active = _active;
    if (active != null && message != null && message == _message) {
      return active;
    }

    // Close the previous controller before Flutter can queue a successor.
    // Each distinct overlay must have a matching close for read tracking.
    removeCurrentSnackBar();
    final next = super.showSnackBar(
      snackBar,
      snackBarAnimationStyle: snackBarAnimationStyle,
    );
    _active = next;
    _message = message;
    _shown(next.closed);
    unawaited(
      next.closed.then((_) {
        if (identical(_active, next)) {
          _active = null;
          _message = null;
        }
      }),
    );
    return next;
  }

  @override
  ScaffoldFeatureController<MaterialBanner, MaterialBannerClosedReason>
  showMaterialBanner(MaterialBanner materialBanner) {
    final result = super.showMaterialBanner(materialBanner);
    _shown(result.closed);
    return result;
  }
}

/// The top-level Scaffold paints the existing messenger's notifications after
/// the Navigator (including its modal barriers). Keep the original MediaQuery
/// and full viewport for pages and dialogs, which handle their own keyboard.
class AppFeedbackHost extends StatelessWidget {
  const AppFeedbackHost({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final theme = Theme.of(context);
    final foreground = theme.colorScheme.onPrimaryContainer;
    // Close-button tooltips need an Overlay outside the page navigator.
    return SnackBarTheme(
      data: theme.snackBarTheme.copyWith(
        backgroundColor: theme.colorScheme.primaryContainer,
        contentTextStyle: theme.textTheme.bodyMedium?.copyWith(
          color: foreground,
        ),
        actionTextColor: foreground,
        closeIconColor: foreground,
      ),
      child: Overlay.wrap(
        child: Scaffold(
          backgroundColor: Colors.transparent,
          resizeToAvoidBottomInset: false,
          extendBody: true,
          bottomNavigationBar: media.viewInsets.bottom > 0
              ? SizedBox(height: media.viewInsets.bottom)
              : null,
          body: MediaQuery(data: media, child: child),
        ),
      ),
    );
  }
}

/// A persistent message in the active dialog. Bring it into view even if the
/// keyboard or large text has made the dialog scrollable.
class DialogFailure extends StatefulWidget {
  const DialogFailure(this.message, {super.key});
  final String message;

  @override
  State<DialogFailure> createState() => _DialogFailureState();
}

class _DialogFailureState extends State<DialogFailure> {
  @override
  void initState() {
    super.initState();
    _reveal();
  }

  @override
  void didUpdateWidget(DialogFailure oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.message != oldWidget.message) _reveal();
  }

  void _reveal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || ModalRoute.isCurrentOf(context) == false) return;
      Scrollable.ensureVisible(
        context,
        alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
      );
    });
  }

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Text(
        widget.message,
        style: TextStyle(color: Theme.of(context).colorScheme.error),
      ),
    ),
  );
}
