import 'package:flutter/material.dart';

/// The top-level Scaffold paints the existing messenger's notifications after
/// the Navigator (including its modal barriers). Keep the original MediaQuery
/// and full viewport for pages and dialogs, which handle their own keyboard.
class AppFeedbackHost extends StatelessWidget {
  const AppFeedbackHost({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    // Close-button tooltips need an Overlay outside the page navigator.
    return Overlay.wrap(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        resizeToAvoidBottomInset: false,
        extendBody: true,
        bottomNavigationBar: media.viewInsets.bottom > 0
            ? SizedBox(height: media.viewInsets.bottom)
            : null,
        body: MediaQuery(data: media, child: child),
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
